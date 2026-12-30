import { policy } from '../common/workday';
import {
  readLeaveDaysConfig,
  countLeaveDays,
} from '../common/forms/leave-days';
import type { SimulateWorkflowDto } from './dto/simulate-workflow.dto';
import { WorkflowApproverResolver } from '../workflow-execution/workflow-approver-resolver';
import { evaluateWorkflowConditions } from './workflow-conditions';
import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { lockFormTemplate } from '../database/lock-form-template';
import { Prisma } from '../generated/prisma/client';
import type { CreateWorkflowStepDto } from './dto/create-workflow-step.dto';
import { readApproverRules, type ApproverRule } from './workflow-approvers';
import type { UpdateWorkflowConditionsDto } from './dto/update-workflow-conditions.dto';
import {
  readWorkflowConditions,
  workflowConditionFields,
} from './workflow-conditions';
import type { CreateWorkflowDto } from './dto/create-workflow.dto';
import type { ReorderWorkflowStepsDto } from './dto/reorder-workflow-steps.dto';

function isConditionalFirstStep(step: {
  stepIndex: number;
  conditions: Prisma.JsonValue;
}) {
  return step.stepIndex === 1 && step.conditions !== null;
}

const stepWorkflowSelect = {
  status: true,
  templateRevision: {
    select: { template: { select: { targetOrganizationalUnitId: true } } },
  },
} satisfies Prisma.WorkflowSelect;

const workflowWithConditionFields = {
  ...stepWorkflowSelect,
  templateRevision: {
    select: {
      ...stepWorkflowSelect.templateRevision.select,
      leaveDaysConfig: true,
      fields: { select: { key: true, type: true, options: true } },
    },
  },
} satisfies Prisma.WorkflowSelect;

type StepWorkflow = Prisma.WorkflowGetPayload<{
  select: typeof stepWorkflowSelect;
}>;
type StepInput = Pick<CreateWorkflowStepDto, 'name' | 'mode'> &
  Pick<
    Prisma.WorkflowStepUncheckedCreateInput,
    'slaMinutes' | 'remindBeforeMinutes' | 'escalationAssignmentId'
  > & { approverRules: ApproverRule[] };

export type StepOrderChange =
  { reorder: ReorderWorkflowStepsDto } | { deleteId: string };

function matchesOrder(steps: { id: string }[], ids: string[]) {
  return (
    steps.length === ids.length &&
    steps.every(({ id }, index) => id === ids[index])
  );
}

async function rewriteStepOrder(
  tx: Prisma.TransactionClient,
  workflowId: string,
  steps: { stepIndex: number }[],
  order: string[],
) {
  if (order.length === 0) return;
  const offset = Math.max(...steps.map(({ stepIndex }) => stepIndex));
  // Move every existing index clear of the final range before assigning the new order.
  await tx.workflowStep.updateMany({
    where: { workflowId },
    data: { stepIndex: { increment: offset } },
  });
  for (const [index, id] of order.entries()) {
    await tx.workflowStep.update({
      where: { id_workflowId: { id, workflowId } },
      data: { stepIndex: index + 1 },
    });
  }
}

async function areAssignmentsActive(
  tx: Prisma.TransactionClient,
  assignmentIds: string[],
) {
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

async function checkApproverReferences(
  tx: Prisma.TransactionClient,
  rules: ApproverRule[],
) {
  const assignmentIds = rules.flatMap((rule) =>
    rule.type === 'ASSIGNMENT'
      ? [rule.assignmentId]
      : rule.type === 'DIRECT_MANAGER' && rule.fallbackAssignmentId
        ? [rule.fallbackAssignmentId]
        : [],
  );
  if (
    assignmentIds.length &&
    !(await areAssignmentsActive(tx, [...new Set(assignmentIds)]))
  )
    return 'invalid-approver';
  const positionIds = rules.flatMap((rule) =>
    rule.type === 'POSITION' ? [rule.positionId] : [],
  );
  if (positionIds.length) {
    const count = await tx.position.count({
      where: { id: { in: positionIds }, status: 'ACTIVE' },
    });
    if (count !== positionIds.length) return 'invalid-selector';
  }
  const roleIds = rules.flatMap((rule) =>
    rule.type === 'ROLE' ? [rule.roleId] : [],
  );
  if (roleIds.length) {
    const count = await tx.systemRole.count({
      where: { id: { in: roleIds }, isActive: true },
    });
    if (count !== roleIds.length) return 'invalid-selector';
  }
  return 'valid';
}

async function createNextDraft(
  tx: Prisma.TransactionClient,
  formTemplateId: string,
  templateVersion: number,
) {
  const revision = { formTemplateId, templateVersion };
  const { _max } = await tx.workflow.aggregate({
    where: revision,
    _max: { version: true },
  });
  return tx.workflow.create({
    data: { ...revision, version: (_max.version ?? 0) + 1 },
  });
}

@Injectable()
export class WorkflowsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly resolver: WorkflowApproverResolver,
    private readonly authorization: AuthorizationRepository,
  ) {}

  listRoleOptions(userId: string, assignmentId: string) {
    return this.database.$transaction(async (tx) => {
      const grants = await this.authorization.findAssignmentPermissionScopes(
        userId,
        assignmentId,
        'WORKFLOW_UPDATE',
        tx,
      );
      if (!grants.length) return null;
      return tx.systemRole.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
    });
  }

  listByTemplate(
    formTemplateId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const template = await tx.formTemplate.findFirst({
          where: { id: formTemplateId, deletedAt: null },
          select: {
            targetOrganizationalUnitId: true,
            version: true,
            status: true,
          },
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
            steps: { orderBy: { stepIndex: 'asc' } },
            templateRevision: { select: { name: true } },
          },
        });
        return {
          kind: 'found',
          data,
          template: { version: template.version, status: template.status },
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  simulate(
    id: string,
    input: SimulateWorkflowDto,
    userId: string,
    actor: string,
    preview = false,
  ) {
    return this.database.$transaction(
      async (tx) => {
        let duplicate = false;
        const selectPreview = async () => {
          const units = await this.authorization.listAssignmentUnitAncestors(
            actor,
            tx,
            userId,
          );
          if (
            !(
              await this.authorization.findAssignmentPermissionScopes(
                userId,
                actor,
                'REQUEST_CREATE',
                tx,
              )
            ).length
          )
            return { kind: 'forbidden' } as const;
          const form = await tx.formTemplate.findFirst({
            where: {
              id,
              status: 'ACTIVE',
              deletedAt: null,
              targetOrganizationalUnitId: { in: units.map((u) => u.id) },
            },
            select: { version: true },
          });
          if (!form) return { kind: 'not-found' } as const;
          const scope = { formTemplateId: id, templateVersion: form.version };
          const flow = await tx.workflow.findFirst({
            where: { ...scope, status: 'ACTIVE' },
            select: { id: true },
          });
          if (!flow) return { kind: 'not-found' } as const;
          duplicate = !!(await tx.request.findFirst({
            where: {
              ...scope,
              requesterAssignmentId: actor,
              status: 'PENDING',
              formData: {
                path: ['values'],
                equals: JSON.parse(
                  JSON.stringify(input.values),
                ) as Prisma.InputJsonValue,
              },
            },
            select: { id: true },
          }));
          id = flow.id;
        };
        if (preview) {
          const denied = await selectPreview();
          if (denied) return denied;
        }
        const workflow = await tx.workflow.findUnique({
          where: { id },
          select: {
            ...workflowWithConditionFields,
            steps: { orderBy: { stepIndex: 'asc' } },
          },
        });
        if (!workflow) return { kind: 'not-found' } as const;
        const unit =
          workflow.templateRevision.template.targetOrganizationalUnitId;
        const validatePermissions = async () => {
          for (const permission of [
            'WORKFLOW_VIEW',
            'WORKFLOW_UPDATE',
            'ORGANIZATION_VIEW',
          ] as const) {
            if (
              !(await this.authorization.hasPermissionForUnit(
                userId,
                actor,
                permission,
                unit,
                tx,
              ))
            )
              return { kind: 'forbidden' } as const;
          }
        };
        if (!preview) {
          const denied = await validatePermissions();
          if (denied) return denied;
        }
        const at = new Date();
        const requester = await tx.employeeAssignment.findFirst({
          where: {
            id: input.requesterAssignmentId,
            user: { status: 'ACTIVE' },
            startedAt: { lte: at },
            OR: [{ endedAt: null }, { endedAt: { gt: at } }],
          },
          select: { id: true },
        });
        if (!requester) return { kind: 'not-found' } as const;
        const config = readLeaveDaysConfig(
          workflow.templateRevision.leaveDaysConfig,
        );
        if (preview && config)
          input.values['@leaveDays'] = countLeaveDays(
            input.values[config.startFieldKey],
            input.values[config.endFieldKey],
            await policy(tx),
          );
        const fields = workflowConditionFields(workflow.templateRevision);
        const simulateStep = async (step: (typeof workflow.steps)[number]) => {
          if (isConditionalFirstStep(step)) {
            return {
              id: step.id,
              name: step.name,
              error:
                'Bước đầu tiên phải luôn chạy. Vui lòng bỏ điều kiện ở bước này.',
              assignees: [],
              condition: { matched: false, conditions: [] },
            };
          }
          // Only disclose missing field keys for the sender's preview, never rule values.
          const parsed =
            preview && step.conditions !== null
              ? readWorkflowConditions(step.conditions, fields)
              : null;
          const missing =
            parsed?.kind === 'valid'
              ? [
                  ...new Set(
                    parsed.conditions
                      .map((c) => c.fieldKey)
                      .filter(
                        (key) =>
                          input.values[key] == null || input.values[key] === '',
                      ),
                  ),
                ]
              : [];
          const result = evaluateWorkflowConditions(
            step.conditions,
            step.conditionMode,
            fields,
            input.values,
          );
          const rules = readApproverRules(step.approverRules);
          const matched =
            result.kind === 'evaluated' && result.matched !== false;
          let error: string | null = null;
          let assignees: { name: string }[] = [];
          if (result.kind === 'invalid')
            error = 'Thiếu dữ liệu thử hoặc điều kiện không hợp lệ.';
          else if (rules.kind !== 'valid')
            error = 'Quy tắc duyệt không hợp lệ.';
          else if (matched) {
            const resolution = await this.resolver.resolve(
              tx,
              rules.rules,
              step.mode,
              requester.id,
              at,
            );
            if (resolution.blocked)
              error = resolution.issues.join(' ') || 'Chưa tìm đủ người duyệt.';
            const users = await tx.user.findMany({
              where: { id: { in: resolution.assignees.map((a) => a.userId) } },
              select: { fullName: true, employeeCode: true },
            });
            assignees = users.map((u) => ({
              name: preview ? u.fullName : u.fullName + ' · ' + u.employeeCode,
            }));
          }
          return {
            id: step.id,
            name: step.name,
            error,
            assignees,
            condition: {
              matched,
              conditions: [],
              ...(missing.length && !matched ? { missing } : {}),
            },
          };
        };
        const steps = [];
        for (const step of workflow.steps) steps.push(await simulateStep(step));
        return {
          kind: 'found',
          data: {
            ...(preview ? { duplicate } : {}),
            valid: steps.length > 0 && steps.every((s) => !s.error),
            steps,
          },
        } as const;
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
                leaveDaysConfig: true,
                template: {
                  select: {
                    code: true,
                    targetOrganizationalUnitId: true,
                    version: true,
                    status: true,
                  },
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

        const approvers = await checkApproverReferences(
          tx,
          input.approverRules,
        );
        if (approvers !== 'valid') return { kind: approvers } as const;
        if (
          input.escalationAssignmentId &&
          !(await areAssignmentsActive(tx, [input.escalationAssignmentId]))
        ) {
          return { kind: 'invalid-escalation' } as const;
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

        if (changes.approverRules) {
          const approvers = await checkApproverReferences(
            tx,
            changes.approverRules,
          );
          if (approvers !== 'valid') return { kind: approvers } as const;
        }
        if (
          changes.escalationAssignmentId &&
          !(await areAssignmentsActive(tx, [changes.escalationAssignmentId]))
        ) {
          return { kind: 'invalid-escalation' } as const;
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

  updateConditions(
    workflowId: string,
    stepId: string,
    input: UpdateWorkflowConditionsDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const key = { id: stepId, workflowId };
        const step = await tx.workflowStep.findUnique({
          where: { id_workflowId: key },
          select: {
            stepIndex: true,
            workflow: { select: workflowWithConditionFields },
          },
        });
        if (!step) return { kind: 'not-found' } as const;

        const access = await this.stepWriteAccess(
          tx,
          step.workflow,
          userId,
          actorAssignmentId,
        );
        if (access !== 'allowed') return { kind: access } as const;

        let changes: Prisma.WorkflowStepUpdateInput;
        if (input.conditions === null) {
          changes = { conditionMode: 'ALL', conditions: Prisma.DbNull };
        } else {
          if (step.stepIndex === 1)
            return { kind: 'conditional-first' } as const;
          const parsed = readWorkflowConditions(
            input.conditions,
            workflowConditionFields(step.workflow.templateRevision),
          );
          if (parsed.kind === 'invalid') return parsed;
          changes = {
            conditionMode: input.conditionMode,
            conditions: parsed.conditions,
          };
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

  changeStepOrder(
    workflowId: string,
    input: StepOrderChange,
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

        const steps = await tx.workflowStep.findMany({
          where: { workflowId },
          orderBy: { stepIndex: 'asc' },
        });
        const byId = new Map(steps.map((step) => [step.id, step]));
        let order: string[];
        if ('reorder' in input) {
          const { expectedStepIds, stepIds } = input.reorder;
          if (
            !matchesOrder(steps, expectedStepIds) ||
            stepIds.length !== steps.length ||
            stepIds.some((id) => !byId.has(id))
          ) {
            return { kind: 'order-changed' } as const;
          }
          if (matchesOrder(steps, stepIds))
            return { kind: 'changed', steps } as const;
          order = stepIds;
        } else {
          if (!byId.has(input.deleteId))
            return { kind: 'step-not-found' } as const;
          order = steps
            .map(({ id }) => id)
            .filter((id) => id !== input.deleteId);
        }

        const first = byId.get(order[0]);
        if (first && first.conditions !== null)
          return { kind: 'conditional-first' } as const;

        if ('deleteId' in input) {
          await tx.workflowStep.delete({
            where: { id_workflowId: { id: input.deleteId, workflowId } },
          });
        }
        await rewriteStepOrder(tx, workflowId, steps, order);
        const saved = await tx.workflowStep.findMany({
          where: { workflowId },
          orderBy: { stepIndex: 'asc' },
        });
        return { kind: 'changed', steps: saved } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  activate(workflowId: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const workflow = await tx.workflow.findUnique({
          where: { id: workflowId },
          include: {
            steps: { orderBy: { stepIndex: 'asc' } },
            templateRevision: workflowWithConditionFields.templateRevision,
          },
        });
        if (!workflow) return { kind: 'not-found' } as const;

        const { steps, templateRevision, ...data } = workflow;
        const conditionFields = workflowConditionFields(templateRevision);
        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'WORKFLOW_MANAGE',
          templateRevision.template.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;

        const template = await lockFormTemplate(tx, workflow.formTemplateId);
        if (
          !template ||
          template.status !== 'ACTIVE' ||
          !template.targetUnitActive ||
          template.version !== workflow.templateVersion
        ) {
          return { kind: 'template-changed' } as const;
        }
        if (workflow.status === 'ACTIVE')
          return { kind: 'active', data } as const;
        if (steps.length === 0) return { kind: 'empty' } as const;

        for (const [index, step] of steps.entries()) {
          if (isConditionalFirstStep(step)) {
            return { kind: 'conditional-first' } as const;
          }
          const approvers = readApproverRules(step.approverRules);
          if (
            step.stepIndex !== index + 1 ||
            approvers.kind !== 'valid' ||
            (step.conditions !== null &&
              readWorkflowConditions(step.conditions, conditionFields).kind !==
                'valid')
          ) {
            return { kind: 'invalid-step', stepIndex: step.stepIndex } as const;
          }
          if (
            (await checkApproverReferences(tx, approvers.rules)) !== 'valid'
          ) {
            return {
              kind: 'invalid-approvers',
              stepIndex: step.stepIndex,
            } as const;
          }
        }

        const previous = await tx.workflow.updateManyAndReturn({
          where: { formTemplateId: workflow.formTemplateId, status: 'ACTIVE' },
          data: { status: 'INACTIVE' },
          select: { id: true, templateVersion: true, version: true },
        });
        const saved = await tx.workflow.update({
          where: { id: workflowId },
          data: { status: 'ACTIVE' },
        });

        const occurredAt = new Date();
        await tx.auditLog.createMany({
          data: [
            ...previous.map((item) => ({
              workflowId: item.id,
              actorAssignmentId,
              eventType: 'WORKFLOW_STATUS_CHANGED' as const,
              occurredAt,
              details: {
                status: 'INACTIVE',
                previousStatus: 'ACTIVE',
                templateVersion: item.templateVersion,
                version: item.version,
              },
            })),
            {
              workflowId,
              actorAssignmentId,
              eventType: 'WORKFLOW_STATUS_CHANGED',
              occurredAt,
              details: {
                status: 'ACTIVE',
                previousStatus: workflow.status,
                templateVersion: saved.templateVersion,
                version: saved.version,
              },
            },
          ],
        });
        return { kind: 'active', data: saved } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  copyActiveDraft(
    workflowId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const source = await tx.workflow.findUnique({
          where: { id: workflowId },
          select: {
            status: true,
            formTemplateId: true,
            templateVersion: true,
            templateRevision: {
              select: {
                template: {
                  select: {
                    status: true,
                    version: true,
                    targetOrganizationalUnitId: true,
                    deletedAt: true,
                  },
                },
              },
            },
            steps: {
              orderBy: { stepIndex: 'asc' },
              select: {
                stepIndex: true,
                name: true,
                mode: true,
                approverRules: true,
                conditionMode: true,
                conditions: true,
                slaMinutes: true,
                remindBeforeMinutes: true,
                escalationAssignmentId: true,
              },
            },
          },
        });
        if (!source) return { kind: 'not-found' } as const;

        const { template } = source.templateRevision;
        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'WORKFLOW_UPDATE',
          template.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;
        if (source.status !== 'ACTIVE') return { kind: 'not-active' } as const;
        if (
          template.deletedAt ||
          template.status !== 'ACTIVE' ||
          template.version !== source.templateVersion
        ) {
          return { kind: 'template-changed' } as const;
        }
        if (!source.steps.length) return { kind: 'empty-source' } as const;

        const workflow = await createNextDraft(
          tx,
          source.formTemplateId,
          source.templateVersion,
        );
        await tx.workflowStep.createMany({
          data: source.steps.map((step) => ({
            ...step,
            workflowId: workflow.id,
            approverRules: step.approverRules ?? Prisma.JsonNull,
            conditions: step.conditions ?? Prisma.DbNull,
          })),
        });
        return { kind: 'created', workflow } as const;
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

        const workflow = await createNextDraft(
          tx,
          template.id,
          input.templateVersion,
        );

        return { kind: 'created', workflow } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
