import { delegationSelect, mayActForOwner } from './delegation-policy';
import { DelegationsService } from './delegations.service';
import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';

type TaskReference = { id: string; requestId: string };
type Clock = () => Date;
const batchSize = 100;

@Injectable()
export class ApprovalDeadlinesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly delegations: DelegationsService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  async run(clock: Clock = () => new Date()) {
    await this.delegations.run(clock());
    let lastId: string | undefined;
    while (true) {
      const at = clock();
      const candidates: TaskReference[] =
        await this.database.approvalTask.findMany({
          where: {
            ...(lastId && { id: { gt: lastId } }),
            status: 'PENDING',
            stepRun: { status: 'RUNNING', request: { status: 'PENDING' } },
            OR: [
              {
                remindAt: { lte: at },
                dueAt: { gt: at },
                notifications: { none: { type: 'APPROVAL_REMINDER' } },
              },
              {
                dueAt: { lte: at },
                stepRun: { step: { escalationAssignmentId: { not: null } } },
                notifications: { none: { type: 'APPROVAL_OVERDUE' } },
              },
            ],
          },
          select: { id: true, requestId: true },
          orderBy: { id: 'asc' },
          take: batchSize,
        });
      for (const candidate of candidates) {
        await this.notifyTask(candidate, clock);
        lastId = candidate.id;
      }
      if (candidates.length < batchSize) return;
    }
  }

  private async notifyTask(candidate: TaskReference, clock: Clock) {
    await this.database.$transaction(
      async (tx) => {
        if (!(await lockRequest(tx, candidate.requestId))) return;

        const task = await tx.approvalTask.findFirst({
          where: {
            ...candidate,
            status: 'PENDING',
            stepRun: { status: 'RUNNING', request: { status: 'PENDING' } },
          },
          select: {
            dueAt: true,
            remindAt: true,
            assigneeAssignmentId: true,
            assigneeUserId: true,
            delegation: { select: delegationSelect },
            stepRun: {
              select: {
                request: {
                  select: {
                    requester: { select: { organizationalUnitId: true } },
                  },
                },
                step: {
                  select: {
                    name: true,
                    escalationAssignment: {
                      select: { id: true, userId: true },
                    },
                  },
                },
              },
            },
          },
        });
        if (!task?.dueAt) return;

        const at = clock();
        const overdue = task.dueAt <= at;
        if (!overdue && (!task.remindAt || task.remindAt > at)) return;

        const { request, step } = task.stepRun;
        const recipient = overdue
          ? step.escalationAssignment
          : { id: task.assigneeAssignmentId, userId: task.assigneeUserId };
        if (!recipient) return;

        const allowed =
          !overdue && task.delegation
            ? await mayActForOwner(
                tx,
                this.authorization,
                task.delegation,
                request.requester.organizationalUnitId,
              )
            : await this.authorization.hasPermissionForUnit(
                recipient.userId,
                recipient.id,
                'REQUEST_APPROVE',
                request.requester.organizationalUnitId,
                tx,
              );
        if (!allowed) return;

        await tx.notification.createMany({
          data: [
            {
              requestId: candidate.requestId,
              approvalTaskId: candidate.id,
              recipientAssignmentId: recipient.id,
              type: overdue ? 'APPROVAL_OVERDUE' : 'APPROVAL_REMINDER',
              title: overdue
                ? 'Nhiệm vụ duyệt đã quá hạn'
                : 'Nhiệm vụ duyệt sắp đến hạn',
              message: `Bước “${step.name}” còn nhiệm vụ chờ xử lý.`,
              createdAt: at,
            },
          ],
          skipDuplicates: true,
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
