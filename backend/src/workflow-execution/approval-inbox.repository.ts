import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';
import type { Prisma } from '../generated/prisma/client';
import { WorkflowExecutionService } from './workflow-execution.service';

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
  stepRunId: true,
  status: true,
  createdAt: true,
  dueAt: true,
  actorAssignmentId: true,
  decisionComment: true,
  decidedAt: true,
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
          decidedAt: true,
          formData: true,
          requester: { select: approvalRequesterSelect },
        },
      },
    },
  },
} satisfies Prisma.ApprovalTaskSelect;

export type ApprovalTaskDetailRecord = Prisma.ApprovalTaskGetPayload<{
  select: typeof approvalTaskDetailSelect;
}>;

export function isPendingApproval(task: ApprovalTaskDetailRecord) {
  return (
    task.status === 'PENDING' &&
    task.stepRun.status === 'RUNNING' &&
    task.stepRun.request.status === 'PENDING'
  );
}

@Injectable()
export class ApprovalInboxRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
    private readonly execution: WorkflowExecutionService,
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

  approve(
    taskId: string,
    comment: string | null,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const initialScope = await this.assignedTaskScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!initialScope) return { kind: 'forbidden' } as const;
        const target = await tx.approvalTask.findFirst({
          where: { ...initialScope, id: taskId },
          select: { requestId: true },
        });
        if (!target || !(await lockRequest(tx, target.requestId)))
          return { kind: 'not_found' } as const;

        const scope = await this.assignedTaskScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!scope) return { kind: 'forbidden' } as const;
        const task = await tx.approvalTask.findFirst({
          where: { ...scope, id: taskId, requestId: target.requestId },
          select: approvalTaskDetailSelect,
        });
        if (!task) return { kind: 'not_found' } as const;

        if (
          task.status === 'APPROVED' &&
          task.actorAssignmentId === actorAssignmentId &&
          task.decisionComment === comment
        ) {
          const currentStep = await this.execution.findLatestStep(
            tx,
            task.requestId,
          );
          return { kind: 'approved', task, currentStep } as const;
        }
        if (!isPendingApproval(task)) return { kind: 'conflict' } as const;

        const at = new Date();
        const updated = await tx.approvalTask.updateMany({
          where: { id: taskId, status: 'PENDING' },
          data: {
            status: 'APPROVED',
            actorAssignmentId,
            decisionComment: comment,
            decidedAt: at,
          },
        });
        if (updated.count !== 1) return { kind: 'conflict' } as const;

        const stepFinished =
          task.stepRun.step.mode === 'ANY' ||
          (await tx.approvalTask.count({
            where: { stepRunId: task.stepRunId, status: { not: 'APPROVED' } },
          })) === 0;
        if (stepFinished)
          await this.execution.completeApprovedStep(tx, task.stepRunId, at);

        const approved = await tx.approvalTask.findUniqueOrThrow({
          where: { id: taskId },
          select: approvalTaskDetailSelect,
        });
        const currentStep = await this.execution.findLatestStep(
          tx,
          task.requestId,
        );
        return { kind: 'approved', task: approved, currentStep } as const;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
