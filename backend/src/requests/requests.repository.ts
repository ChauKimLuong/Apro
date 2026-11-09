import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { Prisma } from '../generated/prisma/client';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';

@Injectable()
export class RequestsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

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
}
