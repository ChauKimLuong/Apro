import { StorageService } from '../common/files/storage.service';
import { checkStorage } from './storage';
import { policy } from '../common/workday';
import { historyFields } from '../workflow-execution/delegation-policy';
import type { ListAuditDto } from './dto/list-audit.dto';
import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import {
  attachmentFingerprintSelect,
  draftAttachmentSelection,
  matchesAttachments,
  submissionAttachmentSelection,
  type PreparedAttachment,
} from '../common/files/request-attachment';
import { validateSubmittedFormDateRanges } from '../common/forms/form-date-ranges';
import {
  formDateRanges,
  readLeaveDaysConfig,
  submittedLeaveDays,
} from '../common/forms/leave-days';
import { DatabaseService } from '../database/database.service';
import { lockFormTemplate } from '../database/lock-form-template';
import { Prisma } from '../generated/prisma/client';
import { approvalAssigneeSelect } from '../workflow-execution/approval-assignee';
import { WorkflowExecutionService } from '../workflow-execution/workflow-execution.service';
import type { CancelRequestDto } from './dto/cancel-request.dto';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import type { SubmitNewRequestDto } from './dto/submit-new-request.dto';
import type { SubmitRequestDraftDto } from './dto/submit-request-draft.dto';
import type { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import {
  validateDraftValues,
  validateSubmissionValues,
} from './request-draft-values';

function isJsonObject(
  value: Prisma.JsonValue | undefined,
): value is Prisma.JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type TemplateKey = Pick<
  CreateRequestDraftDto,
  'formTemplateId' | 'templateVersion'
>;

const requestTemplateSelect = {
  id: true,
  version: true,
  currentRevision: {
    select: {
      name: true,
      description: true,
      printConfig: true,
      leaveDaysConfig: true,
      fields: {
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          key: true,
          label: true,
          type: true,
          isRequired: true,
          fullWidth: true,
          min: true,
          max: true,
          sortOrder: true,
          options: true,
        },
      },
    },
  },
} satisfies Prisma.FormTemplateSelect;

// Capture the active assignment for each submission independently of editable fields.
async function requesterSnapshot(tx: Prisma.TransactionClient, id: string) {
  const { user, position, organizationalUnit } =
    await tx.employeeAssignment.findUniqueOrThrow({
      where: { id },
      select: {
        user: { select: { fullName: true, employeeCode: true } },
        position: { select: { name: true } },
        organizationalUnit: { select: { name: true } },
      },
    });
  return {
    ...user,
    unitName: organizationalUnit.name,
    positionName: position.name,
  };
}

function requestFormData(
  template: Prisma.FormTemplateGetPayload<{
    select: typeof requestTemplateSelect;
  }>,
  values: Prisma.InputJsonObject,
) {
  const leaveDaysConfig = readLeaveDaysConfig(
    template.currentRevision.leaveDaysConfig,
  );
  return {
    template: {
      id: template.id,
      version: template.version,
      name: template.currentRevision.name,
      description: template.currentRevision.description,
      printConfig: template.currentRevision.printConfig,
      ...(leaveDaysConfig && { leaveDaysConfig }),
      fields: template.currentRevision.fields.map(
        ({ sortOrder, ...field }) => ({ ...field, order: sortOrder }),
      ),
    },
    values,
  };
}

function matchesValues(
  stored: Prisma.JsonObject,
  submitted: Record<string, unknown>,
) {
  const entries = Object.entries(submitted);
  return (
    Object.keys(stored).length === entries.length &&
    entries.every(
      ([key, value]) => Object.hasOwn(stored, key) && stored[key] === value,
    )
  );
}

@Injectable()
export class RequestsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
    private readonly execution: WorkflowExecutionService,
  ) {}

  private async canSubmitDraft(
    userId: string,
    actorAssignmentId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const grants = await this.authorization.findAssignmentPermissionScopes(
      userId,
      actorAssignmentId,
      'REQUEST_SUBMIT',
      tx,
    );
    return grants.length > 0;
  }

  private async canCancelRequest(
    userId: string,
    actorAssignmentId: string,
    tx: Prisma.TransactionClient,
  ) {
    const grants = await this.authorization.findAssignmentPermissionScopes(
      userId,
      actorAssignmentId,
      'REQUEST_CANCEL',
      tx,
    );
    return grants.length > 0;
  }

  private async submissionTemplateError(
    template: Awaited<ReturnType<typeof lockFormTemplate>> | undefined,
    input: TemplateKey,
    userId: string,
    actorAssignmentId: string,
    tx: Prisma.TransactionClient,
  ) {
    if (
      !template ||
      template.status !== 'ACTIVE' ||
      !template.targetUnitActive
    ) {
      return 'template_unavailable' as const;
    }
    const units = await this.authorization.listAssignmentUnitAncestors(
      actorAssignmentId,
      tx,
      userId,
    );
    if (!units.some(({ id }) => id === template.targetOrganizationalUnitId)) {
      return 'outside_template_scope' as const;
    }
    return template.version !== input.templateVersion
      ? ('template_changed' as const)
      : null;
  }

  private findSubmissionWorkflow(
    tx: Prisma.TransactionClient,
    input: TemplateKey,
  ) {
    // Callers hold the template lock and read the workflow committed by its previous holder.
    return tx.workflow.findFirst({
      where: {
        formTemplateId: input.formTemplateId,
        templateVersion: input.templateVersion,
        status: 'ACTIVE',
        steps: { some: {} },
      },
      select: { id: true },
    });
  }

  listDrafts(
    userId: string,
    actorAssignmentId: string,
    includeCancelled = false,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const drafts = await tx.request.findMany({
          where: {
            requesterAssignmentId: actorAssignmentId,
            submittedAt: null,
            status: includeCancelled ? { in: ['DRAFT', 'CANCELLED'] } : 'DRAFT',
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            status: true,
            templateVersion: true,
            draftVersion: true,
            createdAt: true,
            templateRevision: { select: { name: true } },
          },
        });

        return { kind: 'found', drafts } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  findDraft(
    id: string,
    userId: string,
    actorAssignmentId: string,
    includeCancelled = false,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const match = await tx.request.findFirst({
          where: {
            id,
            requesterAssignmentId: actorAssignmentId,
            // Submitted cancellations use the immutable submission history instead.
            OR: [
              { status: { in: ['DRAFT', 'NEEDS_REVISION'] } },
              ...(includeCancelled
                ? [{ status: 'CANCELLED' as const, submittedAt: null }]
                : []),
            ],
          },
          select: {
            id: true,
            formTemplateId: true,
            status: true,
            templateVersion: true,
            draftVersion: true,
            currentRound: true,
            formData: true,
            createdAt: true,
            attachments: draftAttachmentSelection,
            templateRevision: {
              select: {
                leaveDaysConfig: true,
                fields: {
                  where: { type: 'DATE' },
                  select: { key: true, label: true, type: true },
                },
              },
            },
          },
        });
        if (!match) return { kind: 'not_found' } as const;
        const { templateRevision, attachments, formTemplateId, ...draft } =
          match;

        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'REQUEST_CREATE',
          tx,
        );

        const canSubmit = await this.canSubmitDraft(
          userId,
          actorAssignmentId,
          tx,
        );
        const canCancel = await this.canCancelRequest(
          userId,
          actorAssignmentId,
          tx,
        );
        return {
          kind: 'found',
          draft: { ...draft, ...(attachments.length && { attachments }) },
          canEdit: draft.status !== 'CANCELLED' && grants.length > 0,
          canSubmit:
            draft.status !== 'CANCELLED' &&
            canSubmit &&
            (draft.status === 'NEEDS_REVISION' ||
              !!(await this.findSubmissionWorkflow(tx, {
                formTemplateId,
                templateVersion: draft.templateVersion,
              }))),
          canCancel: draft.status === 'DRAFT' && canCancel,
          revisionReason: await this.findRevisionReason(tx, draft),
          dateRanges: formDateRanges(
            templateRevision.fields,
            readLeaveDaysConfig(templateRevision.leaveDaysConfig),
          ),
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  listSubmitted(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const items = await tx.request.findMany({
          where: {
            requesterAssignmentId: actorAssignmentId,
            submittedAt: { not: null },
          },
          orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            status: true,
            templateVersion: true,
            submittedAt: true,
            decidedAt: true,
            formData: true,
            stepRuns: {
              where: { status: 'RUNNING' },
              select: {
                step: { select: { name: true } },
                tasks: {
                  where: { status: 'PENDING' },
                  select: {
                    assignee: {
                      select: { user: { select: { fullName: true } } },
                    },
                  },
                },
              },
            },
            templateRevision: { select: { name: true } },
          },
        });

        return { kind: 'found', items } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  findSubmitted(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const match = await tx.request.findFirst({
          where: {
            id,
            requesterAssignmentId: actorAssignmentId,
            submittedAt: { not: null },
          },
          select: {
            id: true,
            status: true,
            templateVersion: true,
            submittedAt: true,
            decidedAt: true,
            currentRound: true,
            formData: true,
            workflow: { select: { id: true, version: true } },
            templateRevision: {
              select: {
                leaveDaysConfig: true,
                fields: {
                  where: { type: 'DATE' },
                  select: { key: true, label: true, type: true },
                },
              },
            },
          },
        });

        if (!match) return { kind: 'not_found' } as const;
        const { templateRevision, ...request } = match;
        const canCancel =
          request.status === 'PENDING' &&
          (await this.canCancelRequest(userId, actorAssignmentId, tx));
        const stepRun = await this.execution.findLatestStep(tx, request.id);
        const needsRevision = request.status === 'NEEDS_REVISION';
        const submission = await tx.requestSubmission.findUniqueOrThrow({
          where: {
            requestId_round: { requestId: id, round: request.currentRound },
          },
          select: {
            formData: true,
            attachments: submissionAttachmentSelection,
          },
        });
        const { formData } = submission;
        const attachments = submission.attachments.map(
          ({ attachment }) => attachment,
        );
        const canRevise =
          needsRevision &&
          ((
            await this.authorization.findAssignmentPermissionScopes(
              userId,
              actorAssignmentId,
              'REQUEST_CREATE',
              tx,
            )
          ).length > 0 ||
            (await this.canSubmitDraft(userId, actorAssignmentId, tx)));
        return {
          kind: 'found',
          request: {
            ...request,
            formData,
            ...(attachments.length && { attachments }),
          },
          dateRangeErrors: validateSubmittedFormDateRanges(
            templateRevision.fields,
            formData,
            formDateRanges(
              templateRevision.fields,
              readLeaveDaysConfig(templateRevision.leaveDaysConfig),
            ),
          ),
          canCancel,
          stepRun,
          canRevise,
          revisionReason: await this.findRevisionReason(tx, request),
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async findRevisionReason(
    tx: Prisma.TransactionClient,
    {
      id,
      status,
      currentRound,
    }: { id: string; status: string; currentRound: number },
  ) {
    if (status !== 'NEEDS_REVISION') return null;
    const task = await tx.approvalTask.findFirst({
      where: {
        requestId: id,
        status: 'REVISION_REQUESTED',
        stepRun: { round: currentRound },
      },
      select: { decisionComment: true },
    });
    return task?.decisionComment ?? null;
  }

  findSubmission(
    id: string,
    round: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        if (
          !(await this.authorization.isActiveAssignmentForUser(
            userId,
            actorAssignmentId,
            tx,
          ))
        )
          return { kind: 'forbidden' } as const;
        const submission = await tx.requestSubmission.findFirst({
          where: {
            requestId: id,
            round,
            request: { requesterAssignmentId: actorAssignmentId },
          },
          select: {
            round: true,
            submittedAt: true,
            formData: true,
            attachments: submissionAttachmentSelection,
          },
        });
        if (!submission) return { kind: 'not_found' } as const;
        const { attachments, ...roundSnapshot } = submission;
        return {
          kind: 'found',
          submission: {
            ...roundSnapshot,
            ...(attachments.length && {
              attachments: attachments.map(({ attachment }) => attachment),
            }),
          },
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  findProgress(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const request = await tx.request.findFirst({
          where: {
            id,
            requesterAssignmentId: actorAssignmentId,
            submittedAt: { not: null },
          },
          select: {
            id: true,
            status: true,
            submittedAt: true,
            decidedAt: true,
            currentRound: true,
            submissions: {
              orderBy: { round: 'desc' },
              select: { round: true, submittedAt: true },
            },
            workflow: {
              select: {
                version: true,
                steps: {
                  orderBy: { stepIndex: 'asc' },
                  select: { id: true, stepIndex: true, name: true, mode: true },
                },
              },
            },
            stepRuns: {
              select: {
                workflowStepId: true,
                round: true,
                status: true,
                conditionMatched: true,
                blockedReason: true,
                enteredAt: true,
                completedAt: true,
                tasks: {
                  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                  select: {
                    status: true,
                    decidedAt: true,
                    decisionComment: true,
                    feedback: true,
                    ...historyFields,
                    assignee: { select: approvalAssigneeSelect },
                  },
                },
              },
            },
          },
        });

        if (!request) return { kind: 'not_found' } as const;
        return { kind: 'found', request } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  listAudit(query: ListAuditDto, userId: string, assignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          assignmentId,
          'AUDIT_LOG_VIEW',
          tx,
        );
        if (!grants.length) return null;
        const { event, requestId, page } = query;
        const pageSize = 10;
        const where: Prisma.AuditLogWhereInput = { eventType: event };
        if (query.actor?.trim())
          where.actor = {
            user: {
              fullName: { contains: query.actor.trim(), mode: 'insensitive' },
            },
          };
        if (query.day) {
          const start = new Date(query.day + 'T00:00:00+07:00');
          where.occurredAt = {
            gte: start,
            lt: new Date(start.getTime() + 86400000),
          };
        }
        if (requestId) {
          const prefix = requestId.slice(3);
          where.requestId = /^YC-/i.test(requestId)
            ? {
                gte: prefix + '-0000-0000-0000-000000000000',
                lte: prefix + '-ffff-ffff-ffff-ffffffffffff',
              }
            : requestId;
        }
        if (!grants.some((g) => g.scopeType === 'GLOBAL')) {
          const units = await tx.organizationalUnit.findMany({
            select: { id: true, parentId: true },
          });
          const allowed = new Set(
            grants
              .filter((g) => g.scopeType === 'ORGANIZATIONAL_UNIT')
              .map((g) => g.employeeAssignment.organizationalUnitId),
          );
          const includeDescendants = () => {
            const children = new Map<string, string[]>();
            for (const { id, parentId } of units)
              if (parentId) {
                const group = children.get(parentId) ?? [];
                group.push(id);
                children.set(parentId, group);
              }
            for (const id of allowed)
              for (const child of children.get(id) ?? []) allowed.add(child);
            return { in: [...allowed] };
          };
          const inScope = includeDescendants();
          const template = { targetOrganizationalUnitId: inScope };
          where.OR = [
            { request: { requester: { organizationalUnitId: inScope } } },
            { requestId: null, workflowId: null, formTemplate: template },
            { requestId: null, workflow: { templateRevision: { template } } },
          ];
        }
        if (query.search?.trim()) {
          const term = query.search
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .toLowerCase()
            .replaceAll('đ', 'd')
            .replace(/\s+/g, ' ')
            .trim();
          // Fold Vietnamese accents without requiring a PostgreSQL extension.
          const names = await tx.$queryRaw<{ name: string }[]>`
            SELECT DISTINCT name FROM form_template_revisions
            WHERE strpos(regexp_replace(translate(regexp_replace(normalize(name, NFD),
              '[\u0300-\u036f]', '', 'g'), 'ĐđABCDEFGHIJKLMNOPQRSTUVWXYZ',
              'ddabcdefghijklmnopqrstuvwxyz'), '\\s+', ' ', 'g'), ${term}) > 0
          `;
          const revision = { name: { in: names.map((row) => row.name) } };
          // AND keeps the existing scope OR intact, including on CSV exports.
          where.AND = {
            OR: [
              { request: { templateRevision: revision } },
              { workflow: { templateRevision: revision } },
              { formTemplate: { currentRevision: revision } },
            ],
          };
        }
        const total = await tx.auditLog.count({ where });
        const logs = await tx.auditLog.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            requestId: true,
            eventType: true,
            occurredAt: true,
            details: true,
            actor: { select: { user: { select: { fullName: true } } } },
            request: {
              select: {
                requesterAssignmentId: true,
                templateRevision: { select: { name: true } },
              },
            },
            workflow: {
              select: { templateRevision: { select: { name: true } } },
            },
            formTemplate: {
              select: { currentRevision: { select: { name: true } } },
            },
          },
        });
        return { logs, total, page, pageSize };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  findAuditLogs(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'AUDIT_LOG_VIEW',
          tx,
        );
        if (grants.length === 0) return { kind: 'forbidden' } as const;

        // A short reference is only for lookup. Keep the UUID for all authorisation and actions.
        const prefix = id.startsWith('YC-') ? id.slice(3) : null;
        const matches = await tx.request.findMany({
          take: 2,
          where: {
            id: prefix
              ? {
                  gte: prefix + '-0000-0000-0000-000000000000',
                  lte: prefix + '-ffff-ffff-ffff-ffffffffffff',
                }
              : id,
            submittedAt: { not: null },
          },
          select: {
            id: true,
            requesterAssignmentId: true,
            templateVersion: true,
            templateRevision: { select: { name: true } },
            workflow: { select: { version: true } },
          },
        });
        if (matches.length !== 1) return { kind: 'not_found' } as const;
        const [request] = matches;
        if (!grants.some(({ scopeType }) => scopeType === 'GLOBAL')) {
          const ancestors =
            await this.authorization.listAssignmentUnitAncestors(
              request.requesterAssignmentId,
              tx,
            );
          const unitIds = new Set(ancestors.map(({ id }) => id));
          const withinScope = grants.some(
            ({ scopeType, employeeAssignment }) =>
              scopeType === 'ORGANIZATIONAL_UNIT' &&
              unitIds.has(employeeAssignment.organizationalUnitId),
          );
          if (!withinScope) return { kind: 'not_found' } as const;
        }

        const logs = await tx.auditLog.findMany({
          where: { requestId: request.id },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            approvalTaskId: true,
            details: true,
            actorAssignmentId: true,
            eventType: true,
            occurredAt: true,
            actor: { select: { user: { select: { fullName: true } } } },
          },
        });

        return {
          kind: 'found',
          logs,
          request: {
            id: request.id,
            templateName: request.templateRevision.name,
            templateVersion: request.templateVersion,
            workflowVersion: request.workflow?.version ?? null,
          },
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async findCreatableTemplate(
    tx: Prisma.TransactionClient,
    input: TemplateKey,
    userId: string,
    actorAssignmentId: string,
  ) {
    // A template applies to its target unit and all units below it.
    const units = await this.authorization.listAssignmentUnitAncestors(
      actorAssignmentId,
      tx,
      userId,
    );
    if (units.length === 0) return { kind: 'forbidden' } as const;

    const template = await tx.formTemplate.findFirst({
      where: {
        id: input.formTemplateId,
        status: 'ACTIVE',
        deletedAt: null,
        targetOrganizationalUnitId: { in: units.map(({ id }) => id) },
      },
      select: requestTemplateSelect,
    });
    if (!template) return { kind: 'template_not_found' } as const;
    if (template.version !== input.templateVersion) {
      return { kind: 'version_changed' } as const;
    }
    return { kind: 'found', template } as const;
  }

  findAiFillTemplate(
    input: TemplateKey & { requestId?: string },
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'REQUEST_CREATE',
          tx,
        );
        if (grants.length === 0) return { kind: 'forbidden' } as const;

        if (input.requestId) {
          const draft = await tx.request.findFirst({
            where: {
              id: input.requestId,
              requesterAssignmentId: actorAssignmentId,
              status: { in: ['DRAFT', 'NEEDS_REVISION'] },
              formTemplateId: input.formTemplateId,
              templateVersion: input.templateVersion,
            },
            select: { templateRevision: requestTemplateSelect.currentRevision },
          });
          return draft
            ? ({ kind: 'found', revision: draft.templateRevision } as const)
            : ({ kind: 'draft_not_found' } as const);
        }

        const result = await this.findCreatableTemplate(
          tx,
          input,
          userId,
          actorAssignmentId,
        );
        return result.kind === 'found'
          ? ({
              kind: 'found',
              revision: result.template.currentRevision,
            } as const)
          : result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  createDraft(
    input: CreateRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
    files: PreparedAttachment[] = [],
  ) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'REQUEST_CREATE',
          tx,
        );
        if (grants.length === 0) return { kind: 'forbidden' } as const;

        const result = await this.findCreatableTemplate(
          tx,
          input,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        const { template } = result;

        const { values, errors } = validateDraftValues(
          template.currentRevision.fields,
          input.values ?? {},
          readLeaveDaysConfig(template.currentRevision.leaveDaysConfig),
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        await checkStorage(tx, actorAssignmentId, files);
        const storedFiles = await StorageService.storeAttachments(tx, files);
        const draft = await tx.request.create({
          data: {
            formTemplateId: template.id,
            templateVersion: template.version,
            requesterAssignmentId: actorAssignmentId,
            formData: requestFormData(template, values),
            ...(files.length && {
              attachments: {
                createMany: {
                  data: storedFiles.map((file) => ({
                    ...file,
                    uploadedByAssignmentId: actorAssignmentId,
                  })),
                },
              },
            }),
          },
          include: { attachments: draftAttachmentSelection },
        });

        const canSubmit = await this.canSubmitDraft(
          userId,
          actorAssignmentId,
          tx,
        );
        const canCancel = await this.canCancelRequest(
          userId,
          actorAssignmentId,
          tx,
        );
        const { attachments, ...record } = draft;
        return {
          kind: 'created',
          draft: { ...record, ...(attachments.length && { attachments }) },
          canSubmit,
          canCancel,
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  saveDraft(
    id: string,
    input: UpdateRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'REQUEST_CREATE',
          tx,
        );
        if (grants.length === 0) return { kind: 'forbidden' } as const;

        const owner = { id, requesterAssignmentId: actorAssignmentId };
        const draft = await tx.request.findFirst({
          where: owner,
          select: {
            status: true,
            draftVersion: true,
            formData: true,
            templateRevision: {
              select: {
                leaveDaysConfig: true,
                fields: {
                  select: {
                    key: true,
                    label: true,
                    type: true,
                    options: true,
                    min: true,
                    max: true,
                  },
                },
              },
            },
          },
        });
        if (!draft) return { kind: 'not_found' } as const;
        if (draft.status !== 'DRAFT' && draft.status !== 'NEEDS_REVISION')
          return { kind: 'not_editable' } as const;
        if (draft.draftVersion !== input.expectedDraftVersion) {
          return { kind: 'stale' } as const;
        }

        const { values, errors } = validateDraftValues(
          draft.templateRevision.fields,
          input.values,
          readLeaveDaysConfig(draft.templateRevision.leaveDaysConfig),
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        const formData = draft.formData;
        if (!isJsonObject(formData)) {
          throw new Error('Request formData must be an object');
        }

        const [saved] = await tx.request.updateManyAndReturn({
          where: {
            ...owner,
            status: draft.status,
            draftVersion: input.expectedDraftVersion,
          },
          data: {
            formData: { ...formData, values },
            draftVersion: { increment: 1 },
          },
        });

        return saved
          ? ({ kind: 'saved', request: saved } as const)
          : ({ kind: 'stale' } as const);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  submitDraft(
    id: string,
    input: SubmitRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const { expectedDraftVersion } = input;
    return this.database.$transaction(
      async (tx) => {
        const canSubmit = await this.canSubmitDraft(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canSubmit) return { kind: 'forbidden' } as const;

        const owner = { id, requesterAssignmentId: actorAssignmentId };
        const draft = await tx.request.findFirst({
          where: owner,
          select: {
            status: true,
            draftVersion: true,
            formData: true,
            workflowId: true,
            currentRound: true,
            formTemplateId: true,
            templateVersion: true,
            templateRevision: {
              select: {
                leaveDaysConfig: true,
                fields: {
                  select: {
                    key: true,
                    label: true,
                    type: true,
                    options: true,
                    min: true,
                    max: true,
                    isRequired: true,
                  },
                },
              },
            },
          },
        });
        if (!draft) return { kind: 'not_found' } as const;
        if (draft.status !== 'DRAFT' && draft.status !== 'NEEDS_REVISION')
          return { kind: 'not_editable' } as const;
        if (draft.draftVersion !== expectedDraftVersion)
          return { kind: 'stale' } as const;

        const formData = draft.formData;
        if (!isJsonObject(formData) || !isJsonObject(formData.values)) {
          throw new Error('Invalid stored request values');
        }
        const leaveDaysConfig = readLeaveDaysConfig(
          draft.templateRevision.leaveDaysConfig,
        );
        const { values, errors } = validateSubmissionValues(
          draft.templateRevision.fields,
          input.values ?? formData.values,
          leaveDaysConfig,
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        const resubmitting = draft.status === 'NEEDS_REVISION';
        let workflowId = draft.workflowId;
        if (!resubmitting) {
          const template = await lockFormTemplate(tx, draft.formTemplateId);
          const templateError = await this.submissionTemplateError(
            template,
            draft,
            userId,
            actorAssignmentId,
            tx,
          );
          if (templateError) return { kind: templateError };
          workflowId =
            (await this.findSubmissionWorkflow(tx, draft))?.id ?? null;
        }
        if (!workflowId) return { kind: 'workflow_unavailable' } as const;

        const submittedAt = new Date();
        const [submitted] = await tx.request.updateManyAndReturn({
          where: {
            ...owner,
            status: draft.status,
            draftVersion: expectedDraftVersion,
          },
          data: {
            status: 'PENDING',
            workflowId,
            currentRound: { increment: 1 },
            submittedAt,
            formData: {
              ...formData,
              requesterSnapshot: await requesterSnapshot(tx, actorAssignmentId),
              values,
              ...submittedLeaveDays(leaveDaysConfig, values, await policy(tx)),
            },
          },
        });

        if (!submitted) return { kind: 'stale' } as const;
        const stepRun = await this.startSubmissionRound(
          tx,
          submitted,
          workflowId,
          submittedAt,
        );
        if (resubmitting) {
          await tx.auditLog.create({
            data: {
              requestId: submitted.id,
              actorAssignmentId,
              eventType: 'REQUEST_RESUBMITTED',
              details: { round: submitted.currentRound },
              occurredAt: submittedAt,
            },
          });
        }
        return { kind: 'submitted', request: submitted, stepRun } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async startSubmissionRound(
    tx: Prisma.TransactionClient,
    request: {
      id: string;
      currentRound: number;
      requesterAssignmentId: string;
      formData: Prisma.JsonValue;
    },
    workflowId: string,
    submittedAt: Date,
  ) {
    if (!isJsonObject(request.formData))
      throw new Error('Invalid submitted form snapshot');
    await tx.requestSubmission.create({
      data: {
        requestId: request.id,
        round: request.currentRound,
        submittedAt,
        formData: request.formData,
      },
    });
    const activeFiles = await tx.requestAttachment.findMany({
      where: { requestId: request.id, archivedAt: null },
      select: { id: true },
    });
    if (activeFiles.length) {
      await tx.submissionAttachment.createMany({
        data: activeFiles.map(({ id }) => ({
          requestId: request.id,
          round: request.currentRound,
          attachmentId: id,
        })),
      });
    }
    return this.execution.startFirstStep(tx, {
      requestId: request.id,
      workflowId,
      round: request.currentRound,
      requesterAssignmentId: request.requesterAssignmentId,
      at: submittedAt,
    });
  }

  retryApproval(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(async (tx) => {
      if (!(await this.canSubmitDraft(userId, actorAssignmentId, tx)))
        return { kind: 'forbidden' } as const;
      // Serialize retries and cancellation while keeping the pinned workflow.
      await tx.$queryRaw`SELECT id FROM requests WHERE id=${id}::uuid AND requester_assignment_id=${actorAssignmentId}::uuid FOR UPDATE`;
      const row = await tx.request.findFirst({
        where: { id, requesterAssignmentId: actorAssignmentId },
        select: { status: true, workflowId: true, currentRound: true },
      });
      if (!row) return { kind: 'not_found' } as const;
      if (row.status !== 'PENDING' || !row.workflowId || !row.currentRound)
        return { kind: 'conflict' } as const;
      const submission = await tx.requestSubmission.findFirst({
        where: { requestId: id, round: row.currentRound },
        select: { round: true },
      });
      if (!submission) return { kind: 'conflict' } as const;
      const stepRun = await this.execution.retry(tx, {
        requestId: id,
        requesterAssignmentId: actorAssignmentId,
        workflowId: row.workflowId,
        round: row.currentRound,
        at: new Date(),
      });
      return { kind: 'retried', stepRun } as const;
    });
  }

  cancelRequest(
    id: string,
    expectedStatus: CancelRequestDto['expectedStatus'],
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        if (!(await this.canCancelRequest(userId, actorAssignmentId, tx))) {
          return { kind: 'forbidden' } as const;
        }

        const owner = { id, requesterAssignmentId: actorAssignmentId };
        const select = { id: true, status: true, submittedAt: true } as const;
        const [cancelled] = await tx.request.updateManyAndReturn({
          where: { ...owner, status: expectedStatus },
          data: { status: 'CANCELLED' },
          select,
        });
        if (cancelled) {
          if (expectedStatus === 'PENDING') {
            await this.execution.cancel(tx, id, new Date());
          }
          return { kind: 'cancelled', request: cancelled } as const;
        }

        const request = await tx.request.findFirst({ where: owner, select });
        if (!request) return { kind: 'not_found' } as const;

        const wasSubmitted = request.submittedAt !== null;
        if (
          request.status === 'CANCELLED' &&
          wasSubmitted === (expectedStatus === 'PENDING')
        ) {
          return { kind: 'cancelled', request } as const;
        }

        return { kind: 'conflict' } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  submitNewRequest(
    input: SubmitNewRequestDto,
    userId: string,
    actorAssignmentId: string,
    files: PreparedAttachment[] = [],
  ) {
    return this.database.$transaction(
      async (tx) => {
        if (!(await this.canSubmitDraft(userId, actorAssignmentId, tx))) {
          return { kind: 'forbidden' } as const;
        }

        const template = await lockFormTemplate(tx, input.formTemplateId);
        // A stable ID lets the client recover a successful submit after an interrupted response.
        const replaySubmission = async (requestId: string) => {
          const existing = await tx.request.findFirst({
            where: {
              id: requestId,
              requesterAssignmentId: actorAssignmentId,
            },
          });
          if (existing) {
            const { formData } = existing;
            if (
              existing.status === 'PENDING' &&
              existing.currentRound === 1 &&
              existing.formTemplateId === input.formTemplateId.toLowerCase() &&
              existing.templateVersion === input.templateVersion &&
              isJsonObject(formData) &&
              isJsonObject(formData.values) &&
              matchesValues(formData.values, input.values)
            ) {
              const links = await tx.submissionAttachment.findMany({
                where: { requestId: existing.id, round: 1 },
                select: { attachment: { select: attachmentFingerprintSelect } },
              });
              if (
                !matchesAttachments(
                  links.map(({ attachment }) => attachment),
                  files,
                )
              ) {
                return { kind: 'submission_conflict' } as const;
              }
              const stepRun = await this.execution.findLatestStep(
                tx,
                existing.id,
              );
              return { kind: 'submitted', request: existing, stepRun } as const;
            }
            return { kind: 'submission_conflict' } as const;
          }
        };
        if (input.requestId) {
          const replay = await replaySubmission(input.requestId);
          if (replay) return replay;
        }

        const templateError = await this.submissionTemplateError(
          template,
          input,
          userId,
          actorAssignmentId,
          tx,
        );
        if (templateError) return { kind: templateError };

        const publication = await tx.formTemplate.findUniqueOrThrow({
          where: { id: input.formTemplateId },
          select: requestTemplateSelect,
        });
        const leaveDaysConfig = readLeaveDaysConfig(
          publication.currentRevision.leaveDaysConfig,
        );
        const { values, errors } = validateSubmissionValues(
          publication.currentRevision.fields,
          input.values,
          leaveDaysConfig,
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        const workflow = await this.findSubmissionWorkflow(tx, input);
        if (!workflow) return { kind: 'workflow_unavailable' } as const;

        const submittedAt = new Date();
        await checkStorage(tx, actorAssignmentId, files);
        const storedFiles = await StorageService.storeAttachments(tx, files);
        const request = await tx.request.create({
          data: {
            ...(input.requestId ? { id: input.requestId } : {}),
            formTemplateId: publication.id,
            templateVersion: publication.version,
            requesterAssignmentId: actorAssignmentId,
            status: 'PENDING',
            workflowId: workflow.id,
            currentRound: 1,
            createdAt: submittedAt,
            submittedAt,
            formData: {
              ...requestFormData(publication, values),
              requesterSnapshot: await requesterSnapshot(tx, actorAssignmentId),
              ...submittedLeaveDays(leaveDaysConfig, values, await policy(tx)),
            },
            ...(files.length && {
              attachments: {
                createMany: {
                  data: storedFiles.map((file) => ({
                    ...file,
                    uploadedByAssignmentId: actorAssignmentId,
                  })),
                },
              },
            }),
          },
        });
        const stepRun = await this.startSubmissionRound(
          tx,
          request,
          workflow.id,
          submittedAt,
        );
        return { kind: 'submitted', request, stepRun } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
