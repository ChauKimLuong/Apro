import {policy,deadline} from '../common/workday';
import { DelegationsService } from './delegations.service';
import { ConflictException, Injectable } from '@nestjs/common';
import { leaveDaysKey } from '../common/forms/leave-days';
import type { Prisma, WorkflowStep } from '../generated/prisma/client';
import { readApproverRules } from '../workflows/workflow-approvers';
import {
  evaluateWorkflowConditions,
  workflowConditionFields,
} from '../workflows/workflow-conditions';
import {
  approvalAssigneeSelect,
  formatApprovalAssignee,
} from './approval-assignee';
import { WorkflowApproverResolver } from './workflow-approver-resolver';

const stepRunSummary = {
  id: true,
  status: true,
  blockedReason: true,
  step: { select: { name: true, stepIndex: true } },
  tasks: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      assigneeAssignmentId: true,
      status: true,
      decidedAt: true,
      assignee: { select: approvalAssigneeSelect },
    },
  },
} satisfies Prisma.WorkflowStepRunSelect;

function summarizeStepRun(
  run: Prisma.WorkflowStepRunGetPayload<{ select: typeof stepRunSummary }>,
) {
  return {
    id: run.id,
    status: run.status,
    blockedReason: run.blockedReason,
    stepIndex: run.step.stepIndex,
    stepName: run.step.name,
    taskCount: run.tasks.length,
    assignees: run.tasks.map(({ assignee, status, decidedAt }) => ({
      ...formatApprovalAssignee(assignee),
      status,
      decidedAt,
    })),
  };
}

type OpenStepInput = {
  requestId: string;
  workflowId: string;
  round: number;
  requesterAssignmentId: string;
  at: Date;
};

function readSnapshotValues(
  formData: Prisma.JsonValue,
): Record<string, unknown> {
  if (formData && typeof formData === 'object' && !Array.isArray(formData)) {
    const { values, computed } = formData;
    if (values && typeof values === 'object' && !Array.isArray(values)) {
      const leaveDays =
        computed && typeof computed === 'object' && !Array.isArray(computed)
          ? computed.leaveDays
          : undefined;
      return { ...values, [leaveDaysKey]: leaveDays };
    }
  }
  throw new Error('Workflow execution requires submitted form values');
}

@Injectable()
export class WorkflowExecutionService {
  constructor(
    private readonly approvers: WorkflowApproverResolver,
    private readonly delegations: DelegationsService,
  ) {}

  async startFirstStep(tx: Prisma.TransactionClient, input: OpenStepInput) {
    const step = await tx.workflowStep.findUnique({
      where: {
        workflowId_stepIndex: { workflowId: input.workflowId, stepIndex: 1 },
      },
    });
    if (!step || step.conditions !== null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'WORKFLOW_FIRST_STEP_UNAVAILABLE',
        message: 'Bước duyệt đầu tiên chưa được cấu hình hợp lệ.',
      });
    }
    return this.openStep(tx, step, null, input);
  }

  async retry(tx: Prisma.TransactionClient, input: OpenStepInput) {
    const run = await tx.workflowStepRun.findFirst({
      where: { requestId: input.requestId, round: input.round },
      orderBy: { step: { stepIndex: 'desc' } },
      include: { step: true, _count: { select: { tasks: true } } },
    });
    if (!run) return this.startFirstStep(tx, input);
    if (run.status !== 'BLOCKED' || run._count.tasks !== 0) {
      throw new ConflictException(
        'Bước này không cần chạy lại. Hãy tải lại yêu cầu.',
      );
    }
    return this.openStep(tx, run.step, run.conditionMatched, input, run.id);
  }

  private async openStep(
    tx: Prisma.TransactionClient,
    step: WorkflowStep,
    conditionMatched: boolean | null,
    { requestId, workflowId, round, requesterAssignmentId, at }: OpenStepInput,
    blockedRunId?: string,
  ) {
    const parsed = readApproverRules(step.approverRules);
    if (parsed.kind !== 'valid') {
      throw new ConflictException({
        statusCode: 409,
        code: 'WORKFLOW_APPROVER_RULES_INVALID',
        message: 'Cấu hình người duyệt của bước đầu tiên không hợp lệ.',
      });
    }

    const result = await this.approvers.resolve(
      tx,
      parsed.rules,
      step.mode,
      requesterAssignmentId,
      at,
    );
    // Roll back the submission including attachments and round changes.
    if (result.blocked && (step.stepIndex === 1 || blockedRunId)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'NO_ELIGIBLE_APPROVER',
        message:
          'Chưa đủ người duyệt phù hợp cho bước “' +
          step.name +
          '”. Hãy liên hệ quản trị viên kiểm tra quy trình và quyền duyệt.',
      });
    }
    const dueAt =
      step.slaMinutes === null
        ? null
        : deadline(at,step.slaMinutes,await policy(tx));
    const remindAt =
      dueAt && step.remindBeforeMinutes !== null
        ? new Date(dueAt.getTime() - step.remindBeforeMinutes * 60_000)
        : null;

    const tasks = result.blocked
      ? undefined
      : {
          create: result.assignees.map(({ id, userId }) => ({
            assigneeAssignmentId: id,
            assigneeUserId: userId,
            status: 'PENDING' as const,
            createdAt: at,
            dueAt,
            remindAt,
          })),
        };
    let run = blockedRunId
      ? await tx.workflowStepRun.update({
          where: { id: blockedRunId, status: 'BLOCKED' },
          data: { status: 'RUNNING', blockedReason: null, tasks },
          select: stepRunSummary,
        })
      : await tx.workflowStepRun.create({
          data: {
            requestId,
            workflowId,
            round,
            workflowStepId: step.id,
            enteredAt: at,
            conditionMatched,
            status: result.blocked ? 'BLOCKED' : 'RUNNING',
            blockedReason: result.blocked ? 'NO_ELIGIBLE_APPROVER' : null,
            tasks,
          },
          select: stepRunSummary,
        });
    if (run.tasks.length > 0) {
      if (await this.delegations.transfer(tx, run.id, at)) {
        run = await tx.workflowStepRun.findUniqueOrThrow({
          where: { id: run.id },
          select: stepRunSummary,
        });
      }
      await tx.notification.createMany({
        data: run.tasks.map((task) => ({
          requestId,
          approvalTaskId: task.id,
          recipientAssignmentId: task.assigneeAssignmentId,
          type: 'APPROVAL_REQUIRED',
          title: 'Có đơn cần duyệt',
          message: `Bạn được giao duyệt ở bước “${step.name}”.`,
          createdAt: at,
        })),
        skipDuplicates: true,
      });
    }
    return summarizeStepRun(run);
  }

  async completeApprovedStep(
    tx: Prisma.TransactionClient,
    stepRunId: string,
    at: Date,
  ) {
    const run = await tx.workflowStepRun.findUniqueOrThrow({
      where: { id: stepRunId },
      select: {
        workflowId: true,
        round: true,
        step: { select: { stepIndex: true, mode: true } },
        submission: { select: { formData: true } },
        request: {
          select: {
            id: true,
            requesterAssignmentId: true,
            templateRevision: {
              select: {
                leaveDaysConfig: true,
                fields: { select: { key: true, type: true, options: true } },
              },
            },
          },
        },
      },
    });
    await tx.workflowStepRun.update({
      where: { id: stepRunId },
      data: { status: 'APPROVED', completedAt: at },
    });
    if (run.step.mode === 'ANY') {
      await tx.approvalTask.updateMany({
        where: { stepRunId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
    }

    const { request, workflowId, round } = run;
    const steps = await tx.workflowStep.findMany({
      where: { workflowId, stepIndex: { gt: run.step.stepIndex } },
      orderBy: { stepIndex: 'asc' },
    });
    const input = {
      requestId: request.id,
      workflowId,
      round,
      requesterAssignmentId: request.requesterAssignmentId,
      at,
    };
    const values = readSnapshotValues(run.submission.formData);
    const fields = workflowConditionFields(request.templateRevision);
    for (const step of steps) {
      const condition = evaluateWorkflowConditions(
        step.conditions,
        step.conditionMode,
        fields,
        values,
      );
      if (condition.kind === 'invalid') {
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_STEP_CONDITIONS_INVALID',
          message:
            'Điều kiện của bước duyệt tiếp theo chưa được cấu hình hợp lệ.',
        });
      }
      if (condition.matched !== false) {
        await this.openStep(tx, step, condition.matched, input);
        return;
      }

      await tx.workflowStepRun.create({
        data: {
          requestId: request.id,
          workflowId,
          round,
          workflowStepId: step.id,
          status: 'SKIPPED',
          conditionMatched: false,
          enteredAt: at,
          completedAt: at,
        },
      });
    }

    await this.finishRequest(tx, request.id, 'APPROVED', at);
  }

  async completeRejectedStep(
    tx: Prisma.TransactionClient,
    stepRunId: string,
    requestId: string,
    at: Date,
  ) {
    await tx.workflowStepRun.update({
      where: { id: stepRunId },
      data: { status: 'REJECTED', completedAt: at },
    });
    await tx.approvalTask.updateMany({
      where: { stepRunId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    await this.finishRequest(tx, requestId, 'REJECTED', at);
  }

  async requestRevision(
    tx: Prisma.TransactionClient,
    {
      id: approvalTaskId,
      stepRunId,
      requestId,
    }: { id: string; stepRunId: string; requestId: string },
    at: Date,
  ) {
    await tx.workflowStepRun.update({
      where: { id: stepRunId },
      data: { status: 'REVISION_REQUESTED', completedAt: at },
    });
    await tx.approvalTask.updateMany({
      where: { stepRunId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    const { requesterAssignmentId, templateRevision } = await tx.request.update(
      {
        where: { id: requestId, status: 'PENDING' },
        data: { status: 'NEEDS_REVISION', draftVersion: { increment: 1 } },
        select: {
          requesterAssignmentId: true,
          templateRevision: { select: { name: true } },
        },
      },
    );
    await tx.notification.create({
      data: {
        requestId,
        approvalTaskId,
        recipientAssignmentId: requesterAssignmentId,
        type: 'REQUEST_REVISION_REQUESTED',
        title: 'Đơn cần bổ sung',
        message: `Đơn “${templateRevision.name}” cần bổ sung. Mở đơn để xem yêu cầu và gửi lại.`,
        createdAt: at,
      },
    });
  }

  private async finishRequest(
    tx: Prisma.TransactionClient,
    requestId: string,
    outcome: 'APPROVED' | 'REJECTED',
    at: Date,
  ) {
    const { requesterAssignmentId, templateRevision } = await tx.request.update(
      {
        where: { id: requestId, status: 'PENDING' },
        data: { status: outcome, decidedAt: at },
        select: {
          requesterAssignmentId: true,
          templateRevision: { select: { name: true } },
        },
      },
    );

    const approved = outcome === 'APPROVED';
    const title = approved ? 'Đơn đã được duyệt' : 'Đơn đã bị từ chối';
    await tx.notification.createMany({
      data: [
        {
          requestId,
          recipientAssignmentId: requesterAssignmentId,
          type: approved ? 'REQUEST_APPROVED' : 'REQUEST_REJECTED',
          title,
          message: `Đơn “${templateRevision.name}” của bạn ${
            approved ? 'đã được duyệt' : 'đã bị từ chối'
          }.`,
          createdAt: at,
        },
      ],
      skipDuplicates: true,
    });
  }

  async findLatestStep(tx: Prisma.TransactionClient, requestId: string) {
    const run = await tx.workflowStepRun.findFirst({
      where: { requestId },
      orderBy: [{ round: 'desc' }, { step: { stepIndex: 'desc' } }],
      select: stepRunSummary,
    });
    return run ? summarizeStepRun(run) : null;
  }

  async cancel(
    tx: Prisma.TransactionClient,
    requestId: string,
    completedAt: Date,
  ) {
    await tx.workflowStepRun.updateMany({
      where: { requestId, status: { in: ['RUNNING', 'BLOCKED'] } },
      data: { status: 'CANCELLED', completedAt },
    });
    await tx.approvalTask.updateMany({
      where: { requestId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  }
}
