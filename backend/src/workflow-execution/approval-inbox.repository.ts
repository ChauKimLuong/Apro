import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';

const approvalRequesterSelect = {
  user: { select: { fullName: true } },
  organizationalUnit: { select: { name: true } },
} satisfies Prisma.EmployeeAssignmentSelect;

const approvalInboxSelect = {
  id: true,
  requestId: true,
  dueAt: true,
  stepRun: {
    select: {
      step: { select: { stepIndex: true, name: true } },
      request: {
        select: {
          submittedAt: true,
          templateRevision: { select: { name: true } },
          requester: { select: approvalRequesterSelect },
        },
      },
    },
  },
} satisfies Prisma.ApprovalTaskSelect;

const approvalTaskDetailSelect = {
  id: true,
  requestId: true,
  status: true,
  createdAt: true,
  dueAt: true,
  stepRun: {
    select: {
      status: true,
      step: { select: { id: true, stepIndex: true, name: true, mode: true } },
      request: {
        select: {
          id: true,
          status: true,
          templateVersion: true,
          submittedAt: true,
          formData: true,
          requester: { select: approvalRequesterSelect },
        },
      },
    },
  },
} satisfies Prisma.ApprovalTaskSelect;

@Injectable()
export class ApprovalInboxRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  private async assignedTaskScope(
    tx: Prisma.TransactionClient,
    userId: string,
    actorAssignmentId: string,
  ): Promise<Prisma.ApprovalTaskWhereInput | null> {
    const grants = await this.authorization.findAssignmentPermissionScopes(
      userId,
      actorAssignmentId,
      'REQUEST_APPROVE',
      tx,
    );
    const [grant] = grants;
    if (!grant) return null;

    const requesterScope = grants.some(
      ({ scopeType }) => scopeType === 'GLOBAL',
    )
      ? {}
      : {
          organizationalUnitId: {
            in: await collectOrganizationalBranchIds(
              tx,
              grant.employeeAssignment.organizationalUnitId,
            ),
          },
        };

    return {
      assigneeAssignmentId: actorAssignmentId,
      assigneeUserId: userId,
      stepRun: { request: { requester: requesterScope } },
    };
  }

  list(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const scope = await this.assignedTaskScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!scope) return null;

        return tx.approvalTask.findMany({
          where: {
            AND: [
              scope,
              {
                status: 'PENDING',
                stepRun: { status: 'RUNNING', request: { status: 'PENDING' } },
              },
            ],
          },
          orderBy: [
            { dueAt: { sort: 'asc', nulls: 'last' } },
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
          select: approvalInboxSelect,
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  getDetail(taskId: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const scope = await this.assignedTaskScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!scope) return { kind: 'forbidden' } as const;

        const task = await tx.approvalTask.findFirst({
          where: { ...scope, id: taskId },
          select: approvalTaskDetailSelect,
        });
        return task
          ? ({ kind: 'found', task } as const)
          : ({ kind: 'not_found' } as const);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
