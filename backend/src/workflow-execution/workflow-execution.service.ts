import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { readApproverRules } from '../workflows/workflow-approvers';
import { WorkflowApproverResolver } from './workflow-approver-resolver';

const stepRunSummary = {
  id: true,
  status: true,
  blockedReason: true,
  step: { select: { name: true, stepIndex: true } },
  _count: { select: { tasks: true } },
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
    taskCount: run._count.tasks,
  };
}

@Injectable()
export class WorkflowExecutionService {
  constructor(private readonly approvers: WorkflowApproverResolver) {}

  async startFirstStep(
    tx: Prisma.TransactionClient,
    {
      requestId,
      workflowId,
      requesterAssignmentId,
      at,
    }: {
      requestId: string;
      workflowId: string;
      requesterAssignmentId: string;
      at: Date;
    },
  ) {
    const step = await tx.workflowStep.findUnique({
      where: { workflowId_stepIndex: { workflowId, stepIndex: 1 } },
    });
    if (!step || step.conditions !== null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'WORKFLOW_FIRST_STEP_UNAVAILABLE',
        message: 'Bước duyệt đầu tiên chưa được cấu hình hợp lệ.',
      });
    }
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
    const dueAt =
      step.slaMinutes === null
        ? null
        : new Date(at.getTime() + step.slaMinutes * 60_000);
    const remindAt =
      dueAt && step.remindBeforeMinutes !== null
        ? new Date(dueAt.getTime() - step.remindBeforeMinutes * 60_000)
        : null;

    const run = await tx.workflowStepRun.create({
      data: {
        requestId,
        workflowId,
        workflowStepId: step.id,
        enteredAt: at,
        status: result.blocked ? 'BLOCKED' : 'RUNNING',
        blockedReason: result.blocked ? 'NO_ELIGIBLE_APPROVER' : null,
        tasks: result.blocked
          ? undefined
          : {
              create: result.assignees.map(({ id, userId }) => ({
                assigneeAssignmentId: id,
                assigneeUserId: userId,
                status: 'PENDING',
                createdAt: at,
                dueAt,
                remindAt,
              })),
            },
      },
      select: stepRunSummary,
    });
    return summarizeStepRun(run);
  }

  async findLatestStep(tx: Prisma.TransactionClient, requestId: string) {
    const run = await tx.workflowStepRun.findFirst({
      where: { requestId },
      orderBy: { step: { stepIndex: 'desc' } },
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
