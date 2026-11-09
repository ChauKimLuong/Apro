import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { lockFormTemplate } from '../database/lock-form-template';
import { Prisma } from '../generated/prisma/client';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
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

@Injectable()
export class RequestsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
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

  listDrafts(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const drafts = await tx.request.findMany({
          where: { requesterAssignmentId: actorAssignmentId, status: 'DRAFT' },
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

  findDraft(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const draft = await tx.request.findFirst({
          where: {
            id,
            requesterAssignmentId: actorAssignmentId,
            status: 'DRAFT',
          },
          select: {
            id: true,
            status: true,
            templateVersion: true,
            draftVersion: true,
            formData: true,
            createdAt: true,
          },
        });
        if (!draft) return { kind: 'not_found' } as const;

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
        return {
          kind: 'found',
          draft,
          canEdit: grants.length > 0,
          canSubmit,
        } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  createDraft(
    input: CreateRequestDraftDto,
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
          select: {
            id: true,
            version: true,
            currentRevision: {
              select: {
                name: true,
                fields: {
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    id: true,
                    key: true,
                    label: true,
                    type: true,
                    isRequired: true,
                    sortOrder: true,
                    options: true,
                  },
                },
              },
            },
          },
        });
        if (!template) return { kind: 'template_not_found' } as const;
        if (template.version !== input.templateVersion) {
          return { kind: 'version_changed' } as const;
        }

        const draft = await tx.request.create({
          data: {
            formTemplateId: template.id,
            templateVersion: template.version,
            requesterAssignmentId: actorAssignmentId,
            formData: {
              template: {
                id: template.id,
                version: template.version,
                name: template.currentRevision.name,
                fields: template.currentRevision.fields.map(
                  ({ sortOrder, ...field }) => ({ ...field, order: sortOrder }),
                ),
              },
              values: {},
            },
          },
        });

        const canSubmit = await this.canSubmitDraft(
          userId,
          actorAssignmentId,
          tx,
        );
        return { kind: 'created', draft, canSubmit } as const;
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
                fields: {
                  select: { key: true, label: true, type: true, options: true },
                },
              },
            },
          },
        });
        if (!draft) return { kind: 'not_found' } as const;
        if (draft.status !== 'DRAFT') return { kind: 'not_editable' } as const;
        if (draft.draftVersion !== input.expectedDraftVersion) {
          return { kind: 'stale' } as const;
        }

        const { values, errors } = validateDraftValues(
          draft.templateRevision.fields,
          input.values,
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        const formData = draft.formData;
        if (!isJsonObject(formData)) {
          throw new Error('Request formData must be an object');
        }

        const [saved] = await tx.request.updateManyAndReturn({
          where: {
            ...owner,
            status: 'DRAFT',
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
    expectedDraftVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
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
            formTemplateId: true,
            templateVersion: true,
            templateRevision: {
              select: {
                fields: {
                  select: {
                    key: true,
                    label: true,
                    type: true,
                    options: true,
                    isRequired: true,
                  },
                },
              },
            },
          },
        });
        if (!draft) return { kind: 'not_found' } as const;
        if (draft.status !== 'DRAFT') return { kind: 'not_editable' } as const;
        if (draft.draftVersion !== expectedDraftVersion)
          return { kind: 'stale' } as const;

        const formData = draft.formData;
        if (!isJsonObject(formData) || !isJsonObject(formData.values)) {
          throw new Error('Invalid stored request values');
        }
        const errors = validateSubmissionValues(
          draft.templateRevision.fields,
          formData.values,
        );
        if (errors.length) return { kind: 'invalid_values', errors } as const;

        const template = await lockFormTemplate(tx, draft.formTemplateId);
        if (
          !template ||
          template.status !== 'ACTIVE' ||
          !template.targetUnitActive
        ) {
          return { kind: 'template_unavailable' } as const;
        }
        const units = await this.authorization.listAssignmentUnitAncestors(
          actorAssignmentId,
          tx,
          userId,
        );
        if (
          !units.some(({ id }) => id === template.targetOrganizationalUnitId)
        ) {
          return { kind: 'outside_template_scope' } as const;
        }
        if (template.version !== draft.templateVersion) {
          return { kind: 'template_changed' } as const;
        }

        // ReadCommitted sees the workflow committed by the previous holder of the template lock.
        const workflow = await tx.workflow.findFirst({
          where: {
            formTemplateId: draft.formTemplateId,
            templateVersion: draft.templateVersion,
            status: 'ACTIVE',
            steps: { some: {} },
          },
          select: { id: true },
        });
        if (!workflow) return { kind: 'workflow_unavailable' } as const;

        const [submitted] = await tx.request.updateManyAndReturn({
          where: {
            ...owner,
            status: 'DRAFT',
            draftVersion: expectedDraftVersion,
          },
          data: {
            status: 'PENDING',
            workflowId: workflow.id,
            submittedAt: new Date(),
          },
        });

        if (!submitted) return { kind: 'stale' } as const;
        return { kind: 'submitted', request: submitted } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
