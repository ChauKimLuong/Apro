import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { Prisma } from '../generated/prisma/client';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import type { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import { validateDraftValues } from './request-draft-values';

@Injectable()
export class RequestsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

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

        return { kind: 'found', draft, canEdit: grants.length > 0 } as const;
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

        return { kind: 'created', draft } as const;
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
        if (
          formData === null ||
          typeof formData !== 'object' ||
          Array.isArray(formData)
        ) {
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
}
