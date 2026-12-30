import { historyFields, mayActForOwner } from './delegation-policy';
import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import {
  attachmentDownloadSelect,
  submissionAttachmentSelection,
} from '../common/files/request-attachment';
import { validateSubmittedFormDateRanges } from '../common/forms/form-date-ranges';
import {
  formDateRanges,
  readLeaveDaysConfig,
} from '../common/forms/leave-days';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';
import type { Prisma } from '../generated/prisma/client';
import { WorkflowExecutionService } from './workflow-execution.service';

const approvalRequesterSelect = {
  user: { select: { fullName: true } },
  organizationalUnit: { select: { name: true } },
} satisfies Prisma.EmployeeAssignmentSelect;

const approvalInboxSelect = {
  ...historyFields,
  id: true,
  requestId: true,
  dueAt: true,
  status: true,
  decidedAt: true,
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
  ...historyFields,
  id: true,
  requestId: true,
  stepRunId: true,
  status: true,
  createdAt: true,
  dueAt: true,
  actorAssignmentId: true,
  decisionComment: true,
  feedback: true,
  decidedAt: true,
  stepRun: {
    select: {
      status: true,
      round: true,
      submission: {
        select: {
          formData: true,
          submittedAt: true,
          attachments: submissionAttachmentSelection,
        },
      },
      step: { select: { id: true, stepIndex: true, name: true, mode: true } },
      request: {
        select: {
          id: true,
          status: true,
          templateVersion: true,
          currentRound: true,
          decidedAt: true,
          templateRevision: {
            select: {
              leaveDaysConfig: true,
              fields: {
                where: { type: 'DATE' },
                select: { key: true, label: true, type: true },
              },
            },
          },
          requester: {
            select: {
              ...approvalRequesterSelect,
              organizationalUnitId: true,
              user: { select: { fullName: true, employeeCode: true } },
              position: { select: { name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ApprovalTaskSelect;

export type ApprovalTaskDetailRecord = Prisma.ApprovalTaskGetPayload<{
  select: typeof approvalTaskDetailSelect;
}>;

const auditEventForDecision = {
  APPROVED: 'APPROVAL_TASK_APPROVED',
  REJECTED: 'APPROVAL_TASK_REJECTED',
  REVISION_REQUESTED: 'APPROVAL_TASK_REVISION_REQUESTED',
} as const;

type TaskDecision = keyof typeof auditEventForDecision;

export function isPendingApproval(task: ApprovalTaskDetailRecord) {
  return (
    task.status === 'PENDING' &&
    task.stepRun.status === 'RUNNING' &&
    task.stepRun.request.status === 'PENDING' &&
    task.stepRun.round === task.stepRun.request.currentRound
  );
}

export function submittedDateRangeErrors(task: ApprovalTaskDetailRecord) {
  const { submission, request } = task.stepRun;
  return validateSubmittedFormDateRanges(
    request.templateRevision.fields,
    submission.formData,
    formDateRanges(
      request.templateRevision.fields,
      readLeaveDaysConfig(request.templateRevision.leaveDaysConfig),
    ),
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
    if (
      !grant &&
      !(await this.authorization.isActiveAssignmentForUser(
        userId,
        actorAssignmentId,
        tx,
      ))
    )
      return null;
    const delegated = await tx.approvalTask.findMany({
      where: {
        assigneeAssignmentId: actorAssignmentId,
        assigneeUserId: userId,
        delegation: { delegateId: actorAssignmentId },
        status: 'PENDING',
      },
      select: {
        id: true,
        status: true,
        delegation: historyFields.delegation,
        stepRun: {
          select: {
            request: {
              select: {
                requester: {
                  select: { userId: true, organizationalUnitId: true },
                },
              },
            },
          },
        },
      },
    });
    const ids: string[] = [];
    const decisions = new Map<string, boolean>();
    for (const item of delegated) {
      const requester = item.stepRun.request.requester;
      if (!item.delegation || requester.userId === userId) continue;
      const key = item.delegation.id + ':' + requester.organizationalUnitId;
      if (!decisions.has(key))
        decisions.set(
          key,
          await mayActForOwner(
            tx,
            this.authorization,
            item.delegation,
            requester.organizationalUnitId,
          ),
        );
      if (decisions.get(key)) ids.push(item.id);
    }
    const resolved: Prisma.ApprovalTaskWhereInput = {
      delegation: { delegateId: actorAssignmentId },
      actorAssignmentId,
      status: { in: ['APPROVED', 'REJECTED', 'REVISION_REQUESTED'] },
    };
    if (
      !grant &&
      !delegated.length &&
      !(await tx.approvalTask.findFirst({
        where: {
          ...resolved,
          assigneeAssignmentId: actorAssignmentId,
          assigneeUserId: userId,
        },
        select: { id: true },
      }))
    )
      return null;

    const requesterScope =
      !grant || grants.some(({ scopeType }) => scopeType === 'GLOBAL')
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
      OR: [
        { id: { in: ids } },
        resolved,
        ...(grant
          ? [
              {
                delegationId: null,
                stepRun: { request: { requester: requesterScope } },
              },
            ]
          : []),
      ],
    };
  }

  private hasRejectPermission(
    tx: Prisma.TransactionClient,
    task: ApprovalTaskDetailRecord,
    userId: string,
    actorAssignmentId: string,
  ) {
    if (task.delegation)
      return mayActForOwner(
        tx,
        this.authorization,
        task.delegation,
        task.stepRun.request.requester.organizationalUnitId,
        'REQUEST_REJECT',
      );
    return this.authorization.hasPermissionForUnit(
      userId,
      actorAssignmentId,
      'REQUEST_REJECT',
      task.stepRun.request.requester.organizationalUnitId,
      tx,
    );
  }

  list(userId: string, actorAssignmentId: string, handled = false) {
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
              handled
                ? {
                    actorAssignmentId,
                    status: {
                      in: ['APPROVED', 'REJECTED', 'REVISION_REQUESTED'],
                    },
                  }
                : {
                    status: 'PENDING',
                    stepRun: {
                      status: 'RUNNING',
                      request: { status: 'PENDING' },
                    },
                  },
            ],
          },
          orderBy: handled
            ? [{ decidedAt: 'desc' }, { id: 'desc' }]
            : [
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
        if (!task) return { kind: 'not_found' } as const;
        const canReject =
          isPendingApproval(task) &&
          (await this.hasRejectPermission(tx, task, userId, actorAssignmentId));
        return { kind: 'found', task, canReject } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findAttachment(
    taskId: string,
    attachmentId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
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
          select: {
            stepRun: {
              select: {
                submission: {
                  select: {
                    attachments: {
                      where: { attachmentId },
                      select: {
                        attachment: { select: attachmentDownloadSelect },
                      },
                    },
                  },
                },
              },
            },
          },
        });
        const file = task?.stepRun.submission.attachments[0]?.attachment;
        return file
          ? ({ kind: 'found', file } as const)
          : ({ kind: 'not_found' } as const);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  decideTask(
    taskId: string,
    decision: TaskDecision,
    comment: string | null,
    userId: string,
    actorAssignmentId: string,
    feedback: string | null = null,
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
          decision !== 'APPROVED' &&
          !(await this.hasRejectPermission(tx, task, userId, actorAssignmentId))
        ) {
          return { kind: 'reject_forbidden', decision } as const;
        }

        const isReplay = () =>
          task.stepRun.round === task.stepRun.request.currentRound &&
          task.status === decision &&
          task.actorAssignmentId === actorAssignmentId &&
          task.decisionComment === comment &&
          task.feedback === feedback;
        if (isReplay()) {
          const currentStep = await this.execution.findLatestStep(
            tx,
            task.requestId,
          );
          return { kind: 'decided', task, currentStep } as const;
        }
        if (!isPendingApproval(task)) return { kind: 'conflict' } as const;
        if (decision === 'APPROVED') {
          const errors = submittedDateRangeErrors(task);
          if (errors.length)
            return { kind: 'invalid_date_range', errors } as const;
        }

        const at = new Date();
        const updated = await tx.approvalTask.updateMany({
          where: {
            id: task.id,
            status: 'PENDING',
            assigneeAssignmentId: actorAssignmentId,
            assigneeUserId: userId,
          },
          data: {
            status: decision,
            actorAssignmentId,
            decisionComment: comment,
            feedback,
            decidedAt: at,
          },
        });
        if (updated.count !== 1) return { kind: 'conflict' } as const;

        await tx.auditLog.create({
          data: {
            requestId: task.requestId,
            approvalTaskId: task.id,
            actorAssignmentId,
            eventType: auditEventForDecision[decision],
            ...(task.delegation && {
              details: {
                ...(task.delegationSnapshot &&
                typeof task.delegationSnapshot === 'object' &&
                !Array.isArray(task.delegationSnapshot)
                  ? task.delegationSnapshot
                  : {}),
                delegationId: task.delegation.id,
                ownerAssignmentId: task.delegation.ownerId,
                delegateAssignmentId: actorAssignmentId,
                actingName: task.delegation.delegate.user.fullName,
                decision,
                comment: feedback ?? comment,
              },
            }),
            occurredAt: at,
          },
        });

        const advanceStep = async () => {
          if (decision === 'REVISION_REQUESTED') {
            await this.execution.requestRevision(tx, task, at);
          } else {
            const mode = task.stepRun.step.mode;
            const completesWithOneDecision =
              decision === 'APPROVED' ? mode === 'ANY' : mode === 'ALL';
            const stepFinished =
              completesWithOneDecision ||
              (await tx.approvalTask.count({
                where: { stepRunId: task.stepRunId, status: { not: decision } },
              })) === 0;
            if (stepFinished) {
              if (decision === 'APPROVED') {
                await this.execution.completeApprovedStep(
                  tx,
                  task.stepRunId,
                  at,
                );
              } else {
                await this.execution.completeRejectedStep(
                  tx,
                  task.stepRunId,
                  task.requestId,
                  at,
                );
              }
            }
          }
        };
        await advanceStep();

        const decided = await tx.approvalTask.findUniqueOrThrow({
          where: { id: taskId },
          select: approvalTaskDetailSelect,
        });
        const currentStep = await this.execution.findLatestStep(
          tx,
          task.requestId,
        );
        return { kind: 'decided', task: decided, currentStep } as const;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
