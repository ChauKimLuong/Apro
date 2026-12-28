import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import {
  collectBranchIds,
  collectOrganizationalBranchIds,
} from '../authorization/organizational-branch';
import { readLeaveDaysConfig } from '../common/forms/leave-days';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import type { CreateFormTemplateDto } from './dto/create-form-template.dto';
import type { SaveFormTemplateWorkingDraftDto } from './dto/form-template-working-draft.dto';
import type { ReviewFormTemplateDto } from './dto/review-form-template.dto';
import type { UpdateFormTemplateDraftDto } from './dto/update-form-template-draft.dto';

const targetUnitSelect = {
  id: true,
  name: true,
  type: true,
} satisfies Prisma.OrganizationalUnitSelect;

const activeTemplateSelect = {
  id: true,
  code: true,
  version: true,
  reviewedAt: true,
  targetOrganizationalUnit: { select: targetUnitSelect },
} satisfies Prisma.FormTemplateSelect;

const draftSelect = {
  id: true,
  code: true,
  status: true,
  version: true,
  createdAt: true,
  targetOrganizationalUnitId: true,
  targetOrganizationalUnit: { select: targetUnitSelect },
} satisfies Prisma.FormTemplateSelect;

const formFieldSelect = {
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
} satisfies Prisma.FormFieldSelect;

const waitingForReview = {
  status: 'PENDING_REVIEW',
  reviewerAssignmentId: null,
} as const;

const workflowAvailability = {
  where: { status: 'ACTIVE' },
  select: { id: true },
  take: 1,
} as const;
const revisionSummary = {
  name: true,
  description: true,
  workflows: {
    ...workflowAvailability,
    select: {
      steps: { orderBy: { stepIndex: 'asc' }, take: 2, select: { name: true } },
    },
  },
  _count: { select: { fields: true } },
} as const;
const revisionDetailSelect = {
  description: true,
  printConfig: true,
  name: true,
  leaveDaysConfig: true,
  fields: { orderBy: { sortOrder: 'asc' }, select: formFieldSelect },
} satisfies Prisma.FormTemplateRevisionSelect;

const revisionMetadataSelect = {
  version: true,
  createdAt: true,
} satisfies Prisma.FormTemplateRevisionSelect;

const workingDraftSelect = {
  baseVersion: true,
  version: true,
  authorAssignmentId: true,
  status: true,
  submittedAt: true,
  reviewComment: true,
  revision: { select: revisionDetailSelect },
} satisfies Prisma.FormTemplateWorkingDraftSelect;

type WorkingDraft = Prisma.FormTemplateWorkingDraftGetPayload<{
  select: typeof workingDraftSelect;
}>;
type WorkingTemplate = Prisma.FormTemplateGetPayload<{
  select: typeof draftSelect;
}>;

function workingDraftData(template: WorkingTemplate, draft: WorkingDraft) {
  const { baseVersion, version, status, submittedAt, reviewComment, revision } =
    draft;
  return {
    ...template,
    baseVersion,
    version,
    status,
    submittedAt,
    reviewComment,
    ...revision,
    fieldCount: revision.fields.length,
  };
}

@Injectable()
export class FormTemplatesRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  listTargetUnits(actorAssignmentId: string) {
    return this.database.$transaction(
      (tx) =>
        this.authorization.listAssignmentUnitAncestors(actorAssignmentId, tx),
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async activeTemplateScope(
    tx: Prisma.TransactionClient,
    userId: string,
    actorAssignmentId: string,
  ): Promise<Prisma.FormTemplateWhereInput | null> {
    const units = await this.authorization.listAssignmentUnitAncestors(
      actorAssignmentId,
      tx,
      userId,
    );
    if (units.length === 0) return null;

    return {
      status: 'ACTIVE',
      targetOrganizationalUnitId: { in: units.map(({ id }) => id) },
    };
  }

  listActiveTemplates(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.activeTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return null;

        return tx.formTemplate.findMany({
          where,
          orderBy: [
            { reviewedAt: { sort: 'desc', nulls: 'last' } },
            { id: 'asc' },
          ],
          select: {
            ...activeTemplateSelect,
            currentRevision: {
              select: revisionSummary,
            },
          },
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async managedTemplateScope(
    tx: Prisma.TransactionClient,
    userId: string,
    actorAssignmentId: string,
  ): Promise<Prisma.FormTemplateWhereInput | null> {
    const grants = await this.authorization.findAssignmentPermissionScopes(
      userId,
      actorAssignmentId,
      'FORM_MANAGE',
      tx,
    );
    const [grant] = grants;
    if (!grant) return null;

    const where: Prisma.FormTemplateWhereInput = {
      status: { in: ['ACTIVE', 'INACTIVE'] },
    };
    if (!grants.some(({ scopeType }) => scopeType === 'GLOBAL')) {
      const unitIds = await collectOrganizationalBranchIds(
        tx,
        grant.employeeAssignment.organizationalUnitId,
      );
      where.targetOrganizationalUnitId = { in: unitIds };
    }
    return where;
  }

  listLibraryUsage(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const active = await this.activeTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!active) return null;
        const managed = await this.managedTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'FORM_STATS_VIEW',
          tx,
        );
        const showCounts = grants.some((grant) => grant.scopeType === 'GLOBAL');
        // Match the usage report across revisions. A resubmission is not a new request.
        const counts = await tx.request.groupBy({
          by: ['formTemplateId'],
          where: {
            templateRevision: {
              template: {
                deletedAt: null,
                OR: managed ? [active, managed] : [active],
              },
            },
            submissions: { some: { round: 1 } },
          },
          _count: { _all: true },
          orderBy: { _count: { formTemplateId: 'asc' } },
        });

        // Send only relative popularity to staff without reporting permission.
        // Unused templates have rank zero, ties share a rank.
        let previous = 0;
        let rank = 0;
        const items = counts.map(({ formTemplateId, _count }) => {
          if (_count._all !== previous) rank++;
          previous = _count._all;
          return {
            id: formTemplateId,
            rank,
            ...(showCounts && { uses: _count._all }),
          };
        });
        return { showCounts, items };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  listManagedTemplates(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.managedTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return null;

        return tx.formTemplate.findMany({
          where,
          orderBy: [
            { reviewedAt: { sort: 'desc', nulls: 'last' } },
            { id: 'asc' },
          ],
          select: {
            ...activeTemplateSelect,
            status: true,
            currentRevision: { select: revisionSummary },
            workingDraft: {
              select: {
                version: true,
                status: true,
                authorAssignmentId: true,
                reviewComment: true,
              },
            },
          },
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async findWorkingTemplate(
    tx: Prisma.TransactionClient,
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const template = await tx.formTemplate.findFirst({
      where: { id, status: { in: ['ACTIVE', 'INACTIVE'] } },
      select: { ...draftSelect, workingDraft: { select: workingDraftSelect } },
    });
    if (!template) return { kind: 'not-found' } as const;

    const allowed = await this.authorization.hasPermissionForUnit(
      userId,
      actorAssignmentId,
      'FORM_MANAGE',
      template.targetOrganizationalUnitId,
      tx,
    );
    if (!allowed) return { kind: 'forbidden' } as const;

    return { kind: 'found', template } as const;
  }

  private async findOwnedWorkingDraft(
    tx: Prisma.TransactionClient,
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.findWorkingTemplate(
      tx,
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind !== 'found') return result;
    const { workingDraft: draft, ...template } = result.template;
    if (!draft) return { kind: 'not-found' } as const;
    if (draft.authorAssignmentId !== actorAssignmentId)
      return { kind: 'forbidden' } as const;
    return { kind: 'found', draft, template } as const;
  }

  private canPublish(
    tx: Prisma.TransactionClient,
    userId: string,
    actorAssignmentId: string,
    targetOrganizationalUnitId: string,
  ) {
    return this.authorization.hasPermissionForUnit(
      userId,
      actorAssignmentId,
      'FORM_REVIEW',
      targetOrganizationalUnitId,
      tx,
    );
  }

  private async workingDraftView(
    tx: Prisma.TransactionClient,
    template: WorkingTemplate,
    draft: WorkingDraft,
    userId: string,
    actorAssignmentId: string,
  ) {
    const canPublish =
      draft.status === 'DRAFT' &&
      (await this.canPublish(
        tx,
        userId,
        actorAssignmentId,
        template.targetOrganizationalUnitId,
      ));
    return { ...workingDraftData(template, draft), canPublish };
  }

  startWorkingDraft(
    id: string,
    expectedBaseVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findWorkingTemplate(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        const { workingDraft: existing, ...template } = result.template;
        if (
          template.status !== 'ACTIVE' ||
          template.version !== expectedBaseVersion
        ) {
          return { kind: 'changed' } as const;
        }
        if (existing) return { kind: 'draft-exists' } as const;

        const draft = await tx.formTemplateWorkingDraft.create({
          data: {
            formTemplateId: id,
            baseVersion: template.version,
            version: template.version,
            authorAssignmentId: actorAssignmentId,
          },
          select: workingDraftSelect,
        });
        return {
          kind: 'ok',
          data: await this.workingDraftView(
            tx,
            template,
            draft,
            userId,
            actorAssignmentId,
          ),
        } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  getWorkingDraft(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findOwnedWorkingDraft(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        return {
          kind: 'ok',
          data: await this.workingDraftView(
            tx,
            result.template,
            result.draft,
            userId,
            actorAssignmentId,
          ),
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  deleteWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findOwnedWorkingDraft(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;

        const { count } = await tx.formTemplateWorkingDraft.deleteMany({
          where: {
            formTemplateId: id,
            authorAssignmentId: actorAssignmentId,
            version: expectedVersion,
            status: { in: ['DRAFT', 'RETURNED'] },
          },
        });
        return { kind: count === 1 ? 'deleted' : 'changed' } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  saveWorkingDraft(
    id: string,
    input: SaveFormTemplateWorkingDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findOwnedWorkingDraft(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        const { template, draft } = result;
        if (
          draft.status === 'PENDING_REVIEW' ||
          draft.version !== input.expectedVersion
        ) {
          return { kind: 'changed' } as const;
        }

        const latest = await tx.formTemplateRevision.findFirstOrThrow({
          where: { formTemplateId: id },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        if (latest.version >= 2_147_483_647)
          return { kind: 'version-limit' } as const;

        const version = latest.version + 1;
        await this.createRevision(
          tx,
          { id, version },
          {
            ...input,
            leaveDaysConfig:
              input.leaveDaysConfig === undefined
                ? readLeaveDaysConfig(draft.revision.leaveDaysConfig)
                : input.leaveDaysConfig,
          },
        );
        const saved = await tx.formTemplateWorkingDraft.update({
          where: { formTemplateId: id },
          data: { version, status: 'DRAFT', submittedAt: null },
          select: workingDraftSelect,
        });
        return {
          kind: 'ok',
          data: await this.workingDraftView(
            tx,
            template,
            saved,
            userId,
            actorAssignmentId,
          ),
        } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  submitWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findOwnedWorkingDraft(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        const { template, draft } = result;
        if (draft.status !== 'DRAFT' || draft.version !== expectedVersion)
          return { kind: 'changed' } as const;
        if (
          draft.version === draft.baseVersion ||
          !draft.revision.fields.length
        ) {
          return { kind: 'not-ready' } as const;
        }

        const submittedAt = new Date();
        const submitted = await tx.formTemplateWorkingDraft.update({
          where: { formTemplateId: id },
          data: { status: 'PENDING_REVIEW', submittedAt, reviewComment: null },
          select: workingDraftSelect,
        });
        await tx.auditLog.create({
          data: {
            formTemplateId: id,
            actorAssignmentId,
            eventType: 'FORM_TEMPLATE_SUBMITTED',
            occurredAt: submittedAt,
            details: {
              version: draft.version,
              baseVersion: draft.baseVersion,
              submittedAt: submittedAt.toISOString(),
              targetOrganizationalUnitId: template.targetOrganizationalUnitId,
            },
          },
        });
        return {
          kind: 'ok',
          data: { ...workingDraftData(template, submitted), canPublish: false },
        } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  publishWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const result = await this.findWorkingTemplate(
          tx,
          id,
          userId,
          actorAssignmentId,
        );
        if (result.kind !== 'found') return result;
        const { workingDraft: draft, ...template } = result.template;
        if (draft && draft.authorAssignmentId !== actorAssignmentId)
          return { kind: 'forbidden' } as const;
        if (
          !(await this.canPublish(
            tx,
            userId,
            actorAssignmentId,
            template.targetOrganizationalUnitId,
          ))
        ) {
          return { kind: 'forbidden' } as const;
        }
        if (
          !draft ||
          draft.status !== 'DRAFT' ||
          draft.version !== expectedVersion ||
          template.version !== draft.baseVersion
        ) {
          return { kind: 'changed' } as const;
        }
        if (
          draft.version === draft.baseVersion ||
          !draft.revision.fields.length
        )
          return { kind: 'not-ready' } as const;

        return this.publishRevision(
          tx,
          template,
          draft.version,
          actorAssignmentId,
        );
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async publishRevision(
    tx: Prisma.TransactionClient,
    template: WorkingTemplate,
    version: number,
    actorAssignmentId: string,
  ) {
    const initial = template.status === 'DRAFT';
    const publishedAt = new Date();
    const [published] = await tx.formTemplate.updateManyAndReturn({
      where: {
        id: template.id,
        version: template.version,
        status: template.status,
        deletedAt: null,
      },
      data: {
        version,
        status: initial ? 'ACTIVE' : template.status,
        reviewerAssignmentId: actorAssignmentId,
        submittedAt: publishedAt,
        reviewedAt: publishedAt,
        reviewComment: null,
      },
      select: { id: true, version: true, status: true },
    });
    if (!published) return { kind: 'changed' } as const;

    if (!initial)
      await tx.formTemplateWorkingDraft.delete({
        where: { formTemplateId: template.id },
      });
    await tx.auditLog.create({
      data: {
        formTemplateId: template.id,
        actorAssignmentId,
        occurredAt: publishedAt,
        eventType: 'FORM_TEMPLATE_PUBLISHED',
        details: {
          version,
          ...(!initial ? { baseVersion: template.version } : {}),
          targetOrganizationalUnitId: template.targetOrganizationalUnitId,
        },
      },
    });
    return { kind: 'published', data: published } as const;
  }

  findManagedTemplateHistory(
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.managedTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return { kind: 'forbidden' } as const;

        const template = await tx.formTemplate.findFirst({
          where: { ...where, id },
          select: {
            id: true,
            code: true,
            currentRevision: { select: { name: true } },
            auditLogs: {
              orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
              select: {
                id: true,
                eventType: true,
                occurredAt: true,
                details: true,
                actor: { select: { user: { select: { fullName: true } } } },
              },
            },
          },
        });
        if (!template) return { kind: 'not-found' } as const;

        return { kind: 'found', data: template } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findManagedTemplateRevisions(
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.managedTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return { kind: 'forbidden' } as const;

        const template = await tx.formTemplate.findFirst({
          where: { ...where, id },
          select: {
            id: true,
            code: true,
            version: true,
            revisions: {
              orderBy: { version: 'desc' },
              select: {
                ...revisionMetadataSelect,
                name: true,
                _count: { select: { fields: true } },
              },
            },
          },
        });
        if (!template) return { kind: 'not-found' } as const;
        return { kind: 'found', data: template } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findManagedTemplateRevision(
    id: string,
    version: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.managedTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return { kind: 'forbidden' } as const;

        const template = await tx.formTemplate.findFirst({
          where: { ...where, id },
          select: {
            id: true,
            code: true,
            version: true,
            revisions: {
              where: { version },
              take: 1,
              select: { ...revisionMetadataSelect, ...revisionDetailSelect },
            },
          },
        });
        const revision = template?.revisions[0];
        if (!template || !revision) return { kind: 'not-found' } as const;
        return {
          kind: 'found',
          data: {
            id: template.id,
            code: template.code,
            currentVersion: template.version,
            ...revision,
          },
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findActiveTemplate(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const where = await this.activeTemplateScope(
          tx,
          userId,
          actorAssignmentId,
        );
        if (!where) return { kind: 'forbidden' } as const;

        const template = await tx.formTemplate.findFirst({
          where: { ...where, id },
          select: {
            ...activeTemplateSelect,
            currentRevision: {
              select: {
                ...revisionDetailSelect,
                workflows: {
                  ...workflowAvailability,
                  select: {
                    steps: {
                      orderBy: { stepIndex: 'asc' },
                      select: { name: true, conditions: true },
                    },
                  },
                },
              },
            },
          },
        });
        if (!template) return { kind: 'not-found' } as const;

        const canDeactivate = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'FORM_MANAGE',
          template.targetOrganizationalUnit.id,
          tx,
        );
        const requestGrants =
          await this.authorization.findAssignmentPermissionScopes(
            userId,
            actorAssignmentId,
            'REQUEST_CREATE',
            tx,
          );
        const submitGrants =
          await this.authorization.findAssignmentPermissionScopes(
            userId,
            actorAssignmentId,
            'REQUEST_SUBMIT',
            tx,
          );
        return {
          kind: 'found',
          data: {
            ...template,
            canDeactivate,
            canCreateRequest: requestGrants.length > 0,
            canSubmitRequest:
              submitGrants.length > 0 &&
              template.currentRevision.workflows.length > 0,
          },
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  changeTemplateUsage(
    id: string,
    userId: string,
    actorAssignmentId: string,
    status: 'ACTIVE' | 'INACTIVE',
  ) {
    const reactivating = status === 'ACTIVE';

    return this.database.$transaction(
      async (tx) => {
        const target = await tx.formTemplate.findUnique({
          where: { id, deletedAt: null },
          select: {
            targetOrganizationalUnitId: true,
            targetOrganizationalUnit: { select: { status: true } },
          },
        });
        if (!target) return { kind: 'not-found' } as const;

        const allowed = await this.authorization.hasPermissionForUnit(
          userId,
          actorAssignmentId,
          'FORM_MANAGE',
          target.targetOrganizationalUnitId,
          tx,
        );
        if (!allowed) return { kind: 'forbidden' } as const;

        if (
          reactivating &&
          target.targetOrganizationalUnit.status !== 'ACTIVE'
        ) {
          return { kind: 'inactive-unit' } as const;
        }

        const [template] = await tx.formTemplate.updateManyAndReturn({
          where: { id, status: reactivating ? 'INACTIVE' : 'ACTIVE' },
          data: { status },
          select: { id: true, status: true, version: true },
        });
        if (!template) return { kind: 'conflict' } as const;

        await tx.auditLog.create({
          data: {
            formTemplateId: id,
            actorAssignmentId,
            eventType: reactivating
              ? 'FORM_TEMPLATE_REACTIVATED'
              : 'FORM_TEMPLATE_DEACTIVATED',
            details: {
              version: template.version,
              targetOrganizationalUnitId: target.targetOrganizationalUnitId,
            },
          },
        });

        return { kind: 'updated', data: template } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  listPresets() {
    return this.database.formPreset.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      select: {
        code: true,
        kind: true,
        name: true,
        description: true,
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
    });
  }

  listDrafts(createdByAssignmentId: string) {
    return this.database.formTemplate.findMany({
      where: {
        status: { in: ['DRAFT', 'RETURNED'] },
        createdByAssignmentId,
        deletedAt: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        ...draftSelect,
        reviewComment: true,
        currentRevision: {
          select: {
            name: true,
            _count: { select: { fields: true } },
          },
        },
      },
    });
  }

  findDraft(id: string, createdByAssignmentId: string, userId: string) {
    return this.database.$transaction(
      async (tx) => {
        const draft = await tx.formTemplate.findFirst({
          where: {
            id,
            status: { in: ['DRAFT', 'RETURNED'] },
            createdByAssignmentId,
            deletedAt: null,
          },
          select: {
            ...draftSelect,
            reviewComment: true,
            currentRevision: { select: revisionDetailSelect },
          },
        });
        if (!draft) return null;
        const canPublish =
          draft.status === 'DRAFT' &&
          (await this.canPublish(
            tx,
            userId,
            createdByAssignmentId,
            draft.targetOrganizationalUnitId,
          ));
        return { ...draft, canPublish };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async deleteInitialDraft(
    id: string,
    expectedVersion: number,
    createdByAssignmentId: string,
  ) {
    const owner = { id, createdByAssignmentId, deletedAt: null };
    const { count } = await this.database.formTemplate.updateMany({
      where: {
        ...owner,
        version: expectedVersion,
        status: { in: ['DRAFT', 'RETURNED'] },
      },
      data: { deletedAt: new Date() },
    });
    if (count === 1) return { kind: 'deleted' } as const;

    const existing = await this.database.formTemplate.findFirst({
      where: owner,
      select: { id: true },
    });
    return { kind: existing ? 'changed' : 'not-found' } as const;
  }

  publishInitialDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const template = await tx.formTemplate.findFirst({
          where: {
            id,
            createdByAssignmentId: actorAssignmentId,
            deletedAt: null,
          },
          select: {
            ...draftSelect,
            currentRevision: {
              select: { _count: { select: { fields: true } } },
            },
          },
        });
        if (!template) return { kind: 'not-found' } as const;
        if (
          !(await this.canPublish(
            tx,
            userId,
            actorAssignmentId,
            template.targetOrganizationalUnitId,
          ))
        ) {
          return { kind: 'forbidden' } as const;
        }
        if (template.status !== 'DRAFT' || template.version !== expectedVersion)
          return { kind: 'changed' } as const;
        if (template.currentRevision._count.fields === 0)
          return { kind: 'not-ready' } as const;

        return this.publishRevision(
          tx,
          template,
          template.version,
          actorAssignmentId,
        );
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async submitDraft(
    id: string,
    expectedVersion: number,
    actorAssignmentId: string,
  ) {
    const owner = {
      id,
      createdByAssignmentId: actorAssignmentId,
      deletedAt: null,
    };

    const submitted = await this.database.$transaction(async (tx) => {
      const submittedAt = new Date();
      const [template] = await tx.formTemplate.updateManyAndReturn({
        where: {
          ...owner,
          status: 'DRAFT',
          version: expectedVersion,
          currentRevision: { fields: { some: {} } },
        },
        data: {
          status: 'PENDING_REVIEW',
          submittedAt,
          reviewerAssignmentId: null,
          reviewedAt: null,
          reviewComment: null,
        },
        select: {
          ...draftSelect,
          reviewerAssignmentId: true,
          submittedAt: true,
        },
      });

      if (template) {
        await tx.auditLog.create({
          data: {
            formTemplateId: id,
            actorAssignmentId,
            eventType: 'FORM_TEMPLATE_SUBMITTED',
            occurredAt: submittedAt,
            details: {
              version: template.version,
              submittedAt: submittedAt.toISOString(),
              targetOrganizationalUnitId: template.targetOrganizationalUnitId,
            },
          },
        });
      }

      return template;
    });

    if (submitted) return { kind: 'submitted', data: submitted } as const;

    const current = await this.database.formTemplate.findFirst({
      where: owner,
      select: {
        status: true,
        version: true,
        currentRevision: { select: { _count: { select: { fields: true } } } },
      },
    });

    if (!current) return { kind: 'not-found' } as const;
    if (current.status !== 'DRAFT') return { kind: 'changed' } as const;
    if (current.version !== expectedVersion) {
      return {
        kind: 'version-conflict',
        currentVersion: current.version,
      } as const;
    }
    if (current.currentRevision._count.fields === 0) {
      return { kind: 'empty' } as const;
    }

    return { kind: 'changed' } as const;
  }

  private async reviewScopes(
    tx: Prisma.TransactionClient,
    userId: string,
    actorAssignmentId: string,
  ): Promise<{
    initial: Prisma.FormTemplateWhereInput;
    working: Prisma.FormTemplateWorkingDraftWhereInput;
  } | null> {
    const grants = await this.authorization.findAssignmentPermissionScopes(
      userId,
      actorAssignmentId,
      'FORM_REVIEW',
      tx,
    );
    const [grant] = grants;
    if (!grant) return null;

    const author: Prisma.EmployeeAssignmentWhereInput = {
      userId: { not: userId },
    };
    const template: Prisma.FormTemplateWhereInput = {};
    if (!grants.some(({ scopeType }) => scopeType === 'GLOBAL')) {
      const managedIds = await collectBranchIds(actorAssignmentId, (ids) =>
        tx.employeeAssignment.findMany({
          where: { managerAssignmentId: { in: ids } },
          select: { id: true },
        }),
      );
      const unitIds = await collectOrganizationalBranchIds(
        tx,
        grant.employeeAssignment.organizationalUnitId,
      );
      author.id = { in: managedIds };
      author.organizationalUnitId = { in: unitIds };
      template.targetOrganizationalUnitId = { in: unitIds };
    }

    return {
      initial: { ...template, creator: author },
      working: {
        template: { ...template, status: { in: ['ACTIVE', 'INACTIVE'] } },
        author,
      },
    };
  }

  listReviewQueue(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const scopes = await this.reviewScopes(tx, userId, actorAssignmentId);
        if (!scopes) return null;

        const templateSelect = {
          id: true,
          code: true,
          targetOrganizationalUnitId: true,
          targetOrganizationalUnit: { select: targetUnitSelect },
        } satisfies Prisma.FormTemplateSelect;
        const initial = await tx.formTemplate.findMany({
          where: { ...scopes.initial, ...waitingForReview },
          select: {
            ...templateSelect,
            version: true,
            submittedAt: true,
            currentRevision: {
              select: { name: true, _count: { select: { fields: true } } },
            },
          },
        });
        const working = await tx.formTemplateWorkingDraft.findMany({
          where: { ...scopes.working, status: 'PENDING_REVIEW' },
          select: {
            baseVersion: true,
            version: true,
            submittedAt: true,
            template: { select: templateSelect },
            revision: {
              select: { name: true, _count: { select: { fields: true } } },
            },
          },
        });
        return [
          ...initial,
          ...working.map(({ template, revision, ...item }) => ({
            ...template,
            ...item,
            currentRevision: revision,
          })),
        ].sort(
          (a, b) =>
            (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0) ||
            a.id.localeCompare(b.id),
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findReviewDraft(id: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const scopes = await this.reviewScopes(tx, userId, actorAssignmentId);
        if (!scopes) return { kind: 'forbidden' } as const;

        const draft = await tx.formTemplate.findFirst({
          where: { ...scopes.initial, ...waitingForReview, id },
          select: {
            ...draftSelect,
            submittedAt: true,
            currentRevision: { select: revisionDetailSelect },
          },
        });
        if (draft) return { kind: 'found', data: draft } as const;

        const working = await tx.formTemplateWorkingDraft.findFirst({
          where: {
            ...scopes.working,
            formTemplateId: id,
            status: 'PENDING_REVIEW',
          },
          select: { ...workingDraftSelect, template: { select: draftSelect } },
        });
        if (!working) return { kind: 'not-found' } as const;
        return {
          kind: 'found',
          data: {
            ...working.template,
            baseVersion: working.baseVersion,
            version: working.version,
            status: working.status,
            submittedAt: working.submittedAt,
            currentRevision: working.revision,
          },
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  reviewDraft(
    id: string,
    input: ReviewFormTemplateDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const scopes = await this.reviewScopes(tx, userId, actorAssignmentId);
        if (!scopes) return { kind: 'forbidden' } as const;

        const working = await tx.formTemplateWorkingDraft.findUnique({
          where: { formTemplateId: id },
          select: { formTemplateId: true },
        });
        if (working) {
          return this.reviewWorkingDraft(
            tx,
            id,
            input,
            actorAssignmentId,
            scopes.working,
          );
        }
        const scope = scopes.initial;

        const current = await tx.formTemplate.findFirst({
          where: { ...scope, id },
          select: {
            status: true,
            version: true,
            submittedAt: true,
            reviewerAssignmentId: true,
          },
        });

        if (!current?.submittedAt) return { kind: 'not-found' } as const;
        const submittedAt = current.submittedAt.toISOString();
        if (
          current.status !== waitingForReview.status ||
          current.reviewerAssignmentId !== null ||
          current.version !== input.expectedVersion ||
          submittedAt !== input.expectedSubmittedAt
        ) {
          return { kind: 'changed' } as const;
        }

        const approved = input.decision === 'APPROVE';
        const reviewedAt = new Date();
        const [reviewed] = await tx.formTemplate.updateManyAndReturn({
          where: {
            ...scope,
            ...waitingForReview,
            id,
            version: current.version,
            submittedAt: current.submittedAt,
          },
          data: {
            status: approved ? 'ACTIVE' : 'RETURNED',
            reviewerAssignmentId: actorAssignmentId,
            reviewedAt,
            reviewComment: input.comment ?? null,
          },
          select: {
            ...draftSelect,
            reviewerAssignmentId: true,
            reviewedAt: true,
            reviewComment: true,
          },
        });

        if (!reviewed) return { kind: 'changed' } as const;

        await tx.auditLog.create({
          data: {
            formTemplateId: id,
            actorAssignmentId,
            eventType: approved
              ? 'FORM_TEMPLATE_APPROVED'
              : 'FORM_TEMPLATE_RETURNED',
            occurredAt: reviewedAt,
            details: {
              version: reviewed.version,
              submittedAt,
              targetOrganizationalUnitId: reviewed.targetOrganizationalUnitId,
              comment: reviewed.reviewComment,
            },
          },
        });

        return { kind: 'reviewed', data: reviewed } as const;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async reviewWorkingDraft(
    tx: Prisma.TransactionClient,
    id: string,
    input: ReviewFormTemplateDto,
    actorAssignmentId: string,
    scope: Prisma.FormTemplateWorkingDraftWhereInput,
  ) {
    const draft = await tx.formTemplateWorkingDraft.findFirst({
      where: { ...scope, formTemplateId: id },
      select: {
        baseVersion: true,
        version: true,
        status: true,
        submittedAt: true,
        template: { select: draftSelect },
      },
    });
    if (!draft) return { kind: 'not-found' } as const;
    if (
      draft.status !== 'PENDING_REVIEW' ||
      draft.version !== input.expectedVersion ||
      draft.submittedAt?.toISOString() !== input.expectedSubmittedAt
    ) {
      return { kind: 'changed' } as const;
    }

    const approved = input.decision === 'APPROVE';
    const reviewedAt = new Date();
    const reviewComment = input.comment ?? null;
    if (approved) {
      const promoted = await tx.formTemplate.updateMany({
        where: {
          id,
          version: draft.baseVersion,
          status: { in: ['ACTIVE', 'INACTIVE'] },
        },
        data: {
          version: draft.version,
          reviewerAssignmentId: actorAssignmentId,
          submittedAt: draft.submittedAt,
          reviewedAt,
          reviewComment,
        },
      });
      if (promoted.count !== 1) return { kind: 'changed' } as const;
      await tx.formTemplateWorkingDraft.delete({
        where: { formTemplateId: id },
      });
    } else {
      await tx.formTemplateWorkingDraft.update({
        where: { formTemplateId: id },
        data: { status: 'RETURNED', reviewComment },
      });
    }

    await tx.auditLog.create({
      data: {
        formTemplateId: id,
        actorAssignmentId,
        eventType: approved
          ? 'FORM_TEMPLATE_APPROVED'
          : 'FORM_TEMPLATE_RETURNED',
        occurredAt: reviewedAt,
        details: {
          version: draft.version,
          baseVersion: draft.baseVersion,
          submittedAt: input.expectedSubmittedAt,
          targetOrganizationalUnitId: draft.template.targetOrganizationalUnitId,
          comment: reviewComment,
        },
      },
    });

    return {
      kind: 'reviewed',
      data: {
        ...draft.template,
        baseVersion: draft.baseVersion,
        version: draft.version,
        status: approved ? draft.template.status : 'RETURNED',
        reviewerAssignmentId: actorAssignmentId,
        reviewedAt,
        reviewComment,
      },
    } as const;
  }

  private createRevision(
    tx: Prisma.TransactionClient,
    template: { id: string; version: number },
    draft: Pick<
      CreateFormTemplateDto,
      'name' | 'fields' | 'leaveDaysConfig' | 'description' | 'printConfig'
    >,
  ) {
    const config = readLeaveDaysConfig(draft.leaveDaysConfig);
    if (
      draft.leaveDaysConfig &&
      (!config ||
        ![config.startFieldKey, config.endFieldKey].every((key) =>
          draft.fields.some(
            (field) =>
              field.key === key && field.type === 'DATE' && field.isRequired,
          ),
        ))
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_LEAVE_DAYS_FIELDS',
        message:
          'Chọn hai trường ngày khác nhau và đặt cả hai là bắt buộc để tính số ngày nghỉ.',
      });
    }
    return tx.formTemplateRevision.create({
      data: {
        formTemplateId: template.id,
        version: template.version,
        name: draft.name,
        description: draft.description,
        printConfig: draft.printConfig && { ...draft.printConfig },
        leaveDaysConfig: config,
        fields: {
          create: draft.fields.map((field, index) => ({
            key: field.key,
            label: field.label,
            type: field.type,
            isRequired: field.isRequired ?? false,
            fullWidth: field.fullWidth,
            min: field.min,
            max: field.max,
            sortOrder: index + 1,
            options: field.options ?? [],
          })),
        },
      },
      select: revisionDetailSelect,
    });
  }

  createDraft(draft: CreateFormTemplateDto, createdByAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const allowedUnits =
          await this.authorization.listAssignmentUnitAncestors(
            createdByAssignmentId,
            tx,
          );
        const targetId =
          draft.targetOrganizationalUnitId?.toLowerCase() ??
          allowedUnits[0]?.id;
        if (!targetId || !allowedUnits.some((unit) => unit.id === targetId))
          return null;

        const template = await tx.formTemplate.create({
          data: {
            code: draft.code,
            createdByAssignmentId,
            targetOrganizationalUnitId: targetId,
          },
          include: { targetOrganizationalUnit: { select: targetUnitSelect } },
        });

        const revision = await this.createRevision(tx, template, draft);
        return { ...template, ...revision };
      },
      { isolationLevel: 'Serializable' },
    );
  }

  updateDraft(
    id: string,
    draft: UpdateFormTemplateDraftDto,
    createdByAssignmentId: string,
    userId: string,
  ) {
    const scope = {
      id,
      createdByAssignmentId,
      deletedAt: null,
      status: { in: ['DRAFT', 'RETURNED'] },
    } satisfies Prisma.FormTemplateWhereInput;
    const targetId = draft.targetOrganizationalUnitId?.toLowerCase();

    return this.database.$transaction(
      async (tx) => {
        if (targetId) {
          const current = await tx.formTemplate.findFirst({
            where: scope,
            select: { version: true },
          });
          if (!current) return { kind: 'not-found' } as const;
          if (current.version !== draft.expectedVersion) {
            return {
              kind: 'version-conflict',
              currentVersion: current.version,
            } as const;
          }

          const units = await this.authorization.listAssignmentUnitAncestors(
            createdByAssignmentId,
            tx,
          );
          if (!units.some((unit) => unit.id === targetId)) {
            return { kind: 'invalid-target' } as const;
          }
        }

        const [template] = await tx.formTemplate.updateManyAndReturn({
          where: { ...scope, version: draft.expectedVersion },
          data: {
            status: 'DRAFT',
            version: { increment: 1 },
            targetOrganizationalUnitId: targetId,
            submittedAt: null,
            reviewerAssignmentId: null,
            reviewedAt: null,
          },
          select: { ...draftSelect, reviewComment: true },
        });

        if (!template) {
          const current = await tx.formTemplate.findFirst({
            where: scope,
            select: { version: true },
          });

          return current
            ? ({
                kind: 'version-conflict',
                currentVersion: current.version,
              } as const)
            : ({ kind: 'not-found' } as const);
        }

        const previous =
          draft.leaveDaysConfig === undefined
            ? await tx.formTemplateRevision.findUniqueOrThrow({
                where: {
                  formTemplateId_version: {
                    formTemplateId: id,
                    version: draft.expectedVersion,
                  },
                },
                select: { leaveDaysConfig: true },
              })
            : null;
        const revision = await this.createRevision(tx, template, {
          ...draft,
          leaveDaysConfig: previous
            ? readLeaveDaysConfig(previous.leaveDaysConfig)
            : draft.leaveDaysConfig,
        });
        const canPublish = await this.canPublish(
          tx,
          userId,
          createdByAssignmentId,
          template.targetOrganizationalUnitId,
        );

        return {
          kind: 'updated',
          data: { ...template, ...revision, canPublish },
        } as const;
      },
      { isolationLevel: targetId ? 'Serializable' : 'ReadCommitted' },
    );
  }
}
