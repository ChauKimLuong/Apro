import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import type {
  ApproverRule,
  CreateWorkflowStepDto,
} from './dto/create-workflow-step.dto';
import type { CreateWorkflowDto } from './dto/create-workflow.dto';

const stepWorkflowSelect = {
  status: true,
  templateRevision: {
    select: { template: { select: { targetOrganizationalUnitId: true } } },
  },
} satisfies Prisma.WorkflowSelect;

type StepWorkflow = Prisma.WorkflowGetPayload<{
  select: typeof stepWorkflowSelect;
}>;
type StepInput = Pick<CreateWorkflowStepDto, 'name' | 'mode'> & {
  approverRules: ApproverRule[];
};

async function areApproverAssignmentsActive(
  tx: Prisma.TransactionClient,
  rules: ApproverRule[],
) {
  const assignmentIds = rules.flatMap((rule) =>
    rule.type === 'ASSIGNMENT' ? [rule.assignmentId] : [],
  );
  if (assignmentIds.length === 0) return true;

  const now = new Date();
  const count = await tx.employeeAssignment.count({
    where: {
      id: { in: assignmentIds },
      startedAt: { lte: now },
      OR: [{ endedAt: null }, { endedAt: { gt: now } }],
      user: { status: 'ACTIVE' },
      organizationalUnit: { status: 'ACTIVE' },
      position: { status: 'ACTIVE' },
    },
  });
  return count === assignmentIds.length;
}

@Injectable()
export class WorkflowsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  listByTemplate(
    formTemplateId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const template = await tx.formTemplate.findFirst({
          where: { id: formTemplateId, deletedAt: null },
          select: { targetOrganizationalUnitId: true },
        });
        if (!template) return { kind: 'not-found' } as const;

        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'WORKFLOW_VIEW',
          template.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;

        const data = await tx.workflow.findMany({
          where: { formTemplateId },
          orderBy: [{ templateVersion: 'desc' }, { version: 'desc' }],
          select: {
            id: true,
            templateVersion: true,
            version: true,
            status: true,
            createdAt: true,
            templateRevision: { select: { name: true } },
          },
        });
        return { kind: 'found', data } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findDetail(workflowId: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const workflow = await tx.workflow.findUnique({
          where: { id: workflowId },
          include: {
            steps: { orderBy: { stepIndex: 'asc' } },
            templateRevision: {
              select: {
                name: true,
                template: {
                  select: { code: true, targetOrganizationalUnitId: true },
                },
                fields: {
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    key: true,
                    label: true,
                    type: true,
                    isRequired: true,
                    options: true,
                  },
                },
              },
            },
          },
        });
        if (!workflow) return { kind: 'not-found' } as const;

        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'WORKFLOW_VIEW',
          workflow.templateRevision.template.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;

        return { kind: 'found', data: workflow } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async stepWriteAccess(
    tx: Prisma.TransactionClient,
    workflow: StepWorkflow,
    userId: string,
    actorAssignmentId: string,
  ) {
    const allowed = await this.authorization.hasPermissionForUnit(
      userId,
      actorAssignmentId,
      'WORKFLOW_UPDATE',
      workflow.templateRevision.template.targetOrganizationalUnitId,
      tx,
    );
    if (!allowed) return 'forbidden';
    return workflow.status === 'DRAFT' ? 'allowed' : 'not-draft';
  }

  addStep(
    workflowId: string,
    input: StepInput,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const workflow = await tx.workflow.findUnique({
          where: { id: workflowId },
          select: stepWorkflowSelect,
        });
        if (!workflow) return { kind: 'not-found' } as const;

        const access = await this.stepWriteAccess(
          tx,
          workflow,
          userId,
          actorAssignmentId,
        );
        if (access !== 'allowed') return { kind: access } as const;

        if (!(await areApproverAssignmentsActive(tx, input.approverRules))) {
          return { kind: 'invalid-approver' } as const;
        }

        const { _max } = await tx.workflowStep.aggregate({
          where: { workflowId },
          _max: { stepIndex: true },
        });
        const step = await tx.workflowStep.create({
          data: {
            ...input,
            workflowId,
            stepIndex: (_max.stepIndex ?? 0) + 1,
          },
        });
        return { kind: 'created', step } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  updateStep(
    workflowId: string,
    stepId: string,
    changes: Partial<StepInput>,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const key = { id: stepId, workflowId };
        const step = await tx.workflowStep.findUnique({
          where: { id_workflowId: key },
          select: { workflow: { select: stepWorkflowSelect } },
        });
        if (!step) return { kind: 'not-found' } as const;

        const access = await this.stepWriteAccess(
          tx,
          step.workflow,
          userId,
          actorAssignmentId,
        );
        if (access !== 'allowed') return { kind: access } as const;

        if (
          changes.approverRules !== undefined &&
          !(await areApproverAssignmentsActive(tx, changes.approverRules))
        ) {
          return { kind: 'invalid-approver' } as const;
        }

        const saved = await tx.workflowStep.update({
          where: { id_workflowId: key },
          data: changes,
        });
        return { kind: 'updated', step: saved } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  createDraft(
    input: CreateWorkflowDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const template = await tx.formTemplate.findFirst({
          where: { id: input.formTemplateId, deletedAt: null },
          select: {
            id: true,
            version: true,
            status: true,
            targetOrganizationalUnitId: true,
          },
        });
        if (!template) return { kind: 'not-found' } as const;

        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'WORKFLOW_UPDATE',
          template.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;

        if (
          template.status !== 'ACTIVE' ||
          template.version !== input.templateVersion
        ) {
          return { kind: 'template-changed' } as const;
        }

        const revision = {
          formTemplateId: template.id,
          templateVersion: input.templateVersion,
        };
        const { _max } = await tx.workflow.aggregate({
          where: revision,
          _max: { version: true },
        });
        const workflow = await tx.workflow.create({
          data: { ...revision, version: (_max.version ?? 0) + 1 },
        });

        return { kind: 'created', workflow } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
