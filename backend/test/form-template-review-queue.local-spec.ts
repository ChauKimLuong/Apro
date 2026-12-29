import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';
import type { CreateFormTemplateDto } from '../src/form-templates/dto/create-form-template.dto';
import type { UpdateFormTemplateDraftDto } from '../src/form-templates/dto/update-form-template-draft.dto';

const header = 'X-Employee-Assignment-Id';
const templatesPath = '/form-templates';
const activePath = `${templatesPath}/active`;
const managePath = `${templatesPath}/manage`;
const managedHistoryPath = (id: string) => `${managePath}/${id}/history`;
const managedRevisionsPath = (id: string) => `${managePath}/${id}/revisions`;
const workingDraftPath = (id: string) => `${managePath}/${id}/working-draft`;
const queuePath = `${templatesPath}/review-queue`;
const targetUnitsPath = `${templatesPath}/target-units`;
const draftPath = (id: string) => `${templatesPath}/drafts/${id}`;
const fields = [{ key: 'purpose', label: 'Mục đích', type: 'TEXT' }];
const units = {
  company: '30000000-0000-4000-8000-000000000101',
  division: '30000000-0000-4000-8000-000000000102',
  department: '30000000-0000-4000-8000-000000000103',
  otherCompany: '30000000-0000-4000-8000-000000000001',
};

const assignments = {
  an: '20000000-0000-4000-8000-000000000101',
  quang: '20000000-0000-4000-8000-000000000103',
  dung: '20000000-0000-4000-8000-000000000104',
  ha: '20000000-0000-4000-8000-000000000105',
  chi: '20000000-0000-4000-8000-000000000106',
  member: '20000000-0000-4000-8000-000000000002',
};

type Agent = ReturnType<typeof request.agent>;
type Draft = { id: string; version: number };
type SubmittedDraft = Draft & { submittedAt: string };
type ActiveTemplate = Draft & {
  name: string;
  fieldCount: number;
  reviewedAt: string | null;
  targetOrganizationalUnit: { id: string };
};

// Run on a separate local DB after migrate deploy and seed-provisioning.cjs.
// npm run test:e2e -- --runInBand --testRegex=form-template-review-queue.local-spec.ts
describe('Form template review queue (local e2e)', () => {
  let app: INestApplication<App>;
  let database: DatabaseService;
  const agents = {} as Record<keyof typeof assignments, Agent>;
  const draftIds: string[] = [];
  let fixture: { roleIds: string[]; secondaryId: string } | undefined;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const config = module.get(ConfigService);
    const host = new URL(config.getOrThrow<string>('DATABASE_URL')).hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) {
      await module.close();
      throw new Error('Use a separate local database for this test.');
    }

    database = module.get(DatabaseService);
    app = module.createNestApplication();
    app.useLogger(false);
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0, '127.0.0.1');

    const password = config.getOrThrow<string>('SEED_PROVISIONING_PASSWORD');
    for (const account of Object.keys(assignments) as Array<
      keyof typeof assignments
    >) {
      const agent = request.agent(app.getHttpServer());
      await agent
        .post('/auth/login')
        .send({ email: `${account}@example.test`, password })
        .expect(200);
      agents[account] = agent;
    }

    fixture = await database.$transaction(async (tx) => {
      const author = await tx.systemRole.create({
        data: {
          code: 'AUDITOR',
          name: 'Review queue test author',
          rolePermissions: {
            create: [{ permission: { connect: { code: 'FORM_UPDATE' } } }],
          },
        },
      });
      const reviewer = await tx.systemRole.create({
        data: {
          code: 'APPROVER',
          name: 'Review queue test reviewer',
          rolePermissions: {
            create: { permission: { connect: { code: 'FORM_REVIEW' } } },
          },
        },
      });
      const manager = await tx.employeeAssignment.findUniqueOrThrow({
        where: { id: assignments.dung },
        select: { userId: true, organizationalUnitId: true },
      });
      const oneDay = 24 * 60 * 60 * 1000;
      const validFrom = new Date(Date.now() - 2 * oneDay);
      const secondary = await tx.employeeAssignment.create({
        data: {
          ...manager,
          positionId: '40000000-0000-4000-8000-000000000105',
          managerAssignmentId: assignments.dung,
          startedAt: validFrom,
          type: 'CONCURRENT',
        },
      });

      await tx.roleAssignment.createMany({
        data: [
          ...[assignments.ha, assignments.member, secondary.id].map(
            (employeeAssignmentId) => ({
              employeeAssignmentId,
              systemRoleId: author.id,
              scopeType: 'ORGANIZATIONAL_UNIT' as const,
              validFrom,
            }),
          ),
          ...[assignments.dung, assignments.quang, assignments.chi].map(
            (employeeAssignmentId) => ({
              employeeAssignmentId,
              systemRoleId: reviewer.id,
              scopeType: 'ORGANIZATIONAL_UNIT' as const,
              validFrom,
            }),
          ),
          {
            employeeAssignmentId: assignments.member,
            systemRoleId: reviewer.id,
            scopeType: 'ORGANIZATIONAL_UNIT',
            validFrom,
            validUntil: new Date(Date.now() - oneDay),
          },
        ],
      });
      return { roleIds: [author.id, reviewer.id], secondaryId: secondary.id };
    });
  }, 15000);

  afterAll(async () => {
    if (!app) return;
    try {
      await database.$transaction(async (tx) => {
        const forms = { in: draftIds };
        await tx.formTemplateWorkingDraft.deleteMany({
          where: { formTemplateId: forms },
        });
        await tx.auditLog.deleteMany({ where: { formTemplateId: forms } });
        await tx.formField.deleteMany({ where: { formTemplateId: forms } });
        await tx.formTemplateRevision.deleteMany({
          where: { formTemplateId: forms },
        });
        await tx.formTemplate.deleteMany({ where: { id: forms } });

        if (fixture) {
          const systemRoleId = { in: fixture.roleIds };
          await tx.roleAssignment.deleteMany({ where: { systemRoleId } });
          await tx.rolePermission.deleteMany({ where: { systemRoleId } });
          await tx.systemRole.deleteMany({ where: { id: systemRoleId } });
          await tx.employeeAssignment.delete({
            where: { id: fixture.secondaryId },
          });
        }
      });
      await Promise.all(
        Object.values(agents).map((agent) => agent.post('/auth/logout')),
      );
    } finally {
      await app.close();
    }
  });

  async function createDraft(
    agent: Agent,
    assignmentId: string,
    draftFields = fields,
    targetOrganizationalUnitId?: string,
  ) {
    const code = `QUEUE_${randomUUID().replaceAll('-', '').toUpperCase()}`;
    const response = await agent
      .post(templatesPath)
      .set(header, assignmentId)
      .send({
        code,
        name: `Mẫu ${code}`,
        fields: draftFields,
        targetOrganizationalUnitId,
      })
      .expect(201);
    const { id, version } = (response.body as { data: Draft }).data;
    draftIds.push(id);
    return { id, version };
  }

  function submit(agent: Agent, assignmentId: string, draft: Draft) {
    return agent
      .post(`${draftPath(draft.id)}/submit`)
      .set(header, assignmentId)
      .send({ expectedVersion: draft.version });
  }

  async function queueIds(agent: Agent, assignmentId: string) {
    const response = await agent
      .get(queuePath)
      .set(header, assignmentId)
      .expect(200);
    return (response.body as { data: Draft[] }).data.map(({ id }) => id);
  }

  async function sendForReview(
    agent = agents.ha,
    assignmentId = assignments.ha,
    targetOrganizationalUnitId?: string,
  ) {
    const draft = await createDraft(
      agent,
      assignmentId,
      fields,
      targetOrganizationalUnitId,
    );
    const response = await submit(agent, assignmentId, draft).expect(200);
    return (response.body as { data: SubmittedDraft }).data;
  }

  function review(
    agent: Agent,
    assignmentId: string,
    draft: SubmittedDraft,
    decision: 'APPROVE' | 'RETURN' = 'APPROVE',
    comment?: string,
  ) {
    return agent
      .post(`${templatesPath}/${draft.id}/review`)
      .set(header, assignmentId)
      .send({
        decision,
        expectedVersion: draft.version,
        expectedSubmittedAt: draft.submittedAt,
        comment,
      });
  }

  describe('draft deletion', () => {
    it('lets the author delete a returned draft and preserves its review history', async () => {
      const draft = await sendForReview();
      const path = draftPath(draft.id);
      const remove = (agent: Agent, actor: string, version: number) =>
        agent
          .delete(path)
          .query({ expectedVersion: version })
          .set(header, actor);

      await request(app.getHttpServer())
        .delete(path)
        .query({ expectedVersion: draft.version })
        .expect(401);
      await remove(agents.ha, assignments.ha, draft.version).expect(409);
      await review(
        agents.dung,
        assignments.dung,
        draft,
        'RETURN',
        'Bổ sung mục đích.',
      ).expect(200);
      await remove(agents.an, assignments.an, draft.version).expect(404);
      await remove(agents.ha, assignments.ha, draft.version + 1).expect(409);
      await remove(agents.ha, assignments.ha, draft.version)
        .expect(200)
        .expect({
          code: 'FORM_TEMPLATE_DRAFT_DELETED',
          message: 'Đã xóa bản nháp.',
        });

      await agents.ha.get(path).set(header, assignments.ha).expect(404);
      await agents.ha
        .put(path)
        .set(header, assignments.ha)
        .send({
          expectedVersion: draft.version,
          name: 'Sửa bản đã xóa',
          fields,
        })
        .expect(404);
      await submit(agents.ha, assignments.ha, draft).expect(404);
      await remove(agents.ha, assignments.ha, draft.version).expect(404);
      const list = await agents.ha
        .get(`${templatesPath}/drafts`)
        .set(header, assignments.ha)
        .expect(200);
      expect(
        (list.body as { data: Draft[] }).data.map(({ id }) => id),
      ).not.toContain(draft.id);
      expect(
        await database.auditLog.count({ where: { formTemplateId: draft.id } }),
      ).toBe(2);
    });

    it('discards only the working draft and keeps the published version and saved revision', async () => {
      const draft = await createDraft(agents.an, assignments.an);
      await agents.an
        .post(`${draftPath(draft.id)}/publish`)
        .set(header, assignments.an)
        .send({ expectedVersion: 1 })
        .expect(200);
      const active = () =>
        agents.an.get(`${activePath}/${draft.id}`).set(header, assignments.an);
      const before = (await active().expect(200)).body as {
        data: ActiveTemplate;
      };
      const path = workingDraftPath(draft.id);
      await agents.quang
        .delete(path)
        .query({ expectedVersion: 1 })
        .set(header, assignments.quang)
        .expect(403);
      await agents.an
        .delete(draftPath(draft.id))
        .query({ expectedVersion: 1 })
        .set(header, assignments.an)
        .expect(409);
      await agents.an
        .post(path)
        .set(header, assignments.an)
        .send({ expectedBaseVersion: 1 })
        .expect(201);

      const save = () =>
        agents.an
          .put(path)
          .set(header, assignments.an)
          .send({ expectedVersion: 1, name: 'Bản nháp phiên bản mới', fields });
      await save()
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ data: { version: 2 } });
        });
      const remove = (version: number) =>
        agents.an
          .delete(path)
          .query({ expectedVersion: version })
          .set(header, assignments.an);
      await remove(1).expect(409);
      await remove(2).expect(200);
      await agents.an.get(path).set(header, assignments.an).expect(404);
      expect((await active().expect(200)).body).toEqual(before);
      expect(
        await database.formTemplateRevision.count({
          where: { formTemplateId: draft.id, version: 2 },
        }),
      ).toBe(1);

      await agents.an
        .post(path)
        .set(header, assignments.an)
        .send({ expectedBaseVersion: 1 })
        .expect(201);
      await save()
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ data: { version: 3 } });
        });
      await agents.an
        .post(`${path}/submit`)
        .set(header, assignments.an)
        .send({ expectedVersion: 3 })
        .expect(200);
      await remove(3).expect(409);
    });
  });

  it('sends an unassigned draft, preserves its revision, and removes it from drafts', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    const response = await submit(agents.ha, assignments.ha, draft).expect(200);
    expect(response.body).toMatchObject({
      code: 'FORM_TEMPLATE_SUBMITTED',
      data: {
        ...draft,
        status: 'PENDING_REVIEW',
        reviewerAssignmentId: null,
      },
    });
    const { submittedAt } = (response.body as { data: { submittedAt: string } })
      .data;
    expect(Number.isNaN(Date.parse(submittedAt))).toBe(false);
    await expect(
      database.formTemplateRevision.count({
        where: { formTemplateId: draft.id },
      }),
    ).resolves.toBe(1);
    await agents.ha
      .get(draftPath(draft.id))
      .set(header, assignments.ha)
      .expect(404);
  });

  it('rejects an empty draft and leaves it editable', async () => {
    const draft = await createDraft(agents.ha, assignments.ha, []);
    const response = await submit(agents.ha, assignments.ha, draft).expect(400);
    expect(response.body).toMatchObject({ code: 'FORM_TEMPLATE_EMPTY_DRAFT' });
    await agents.ha
      .get(draftPath(draft.id))
      .set(header, assignments.ha)
      .expect(200);
  });

  it('requires a session and hides another assignment’s draft', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    await submit(
      request.agent(app.getHttpServer()),
      assignments.ha,
      draft,
    ).expect(401);
    const response = await submit(
      agents.member,
      assignments.member,
      draft,
    ).expect(404);
    expect(response.body).toMatchObject({
      code: 'FORM_TEMPLATE_DRAFT_NOT_FOUND',
    });
  });

  it('rejects a stale revision and reports the current version', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    await agents.ha
      .put(draftPath(draft.id))
      .set(header, assignments.ha)
      .send({ expectedVersion: draft.version, name: 'Tên đã sửa', fields })
      .expect(200);
    const response = await submit(agents.ha, assignments.ha, draft).expect(409);
    expect(response.body).toMatchObject({
      code: 'FORM_TEMPLATE_DRAFT_VERSION_CONFLICT',
      currentVersion: 2,
    });
  });

  it('allows exactly one of two concurrent submissions', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    const results = await Promise.all([
      submit(agents.ha, assignments.ha, draft),
      submit(agents.ha, assignments.ha, draft),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(results.find(({ status }) => status === 409)?.body).toMatchObject({
      code: 'FORM_TEMPLATE_DRAFT_CHANGED',
    });
  });

  it('filters by management chain and unit tree, while global reviewers see both branches', async () => {
    const inside = await createDraft(agents.ha, assignments.ha);
    const outside = await createDraft(agents.member, assignments.member);
    await submit(agents.ha, assignments.ha, inside).expect(200);
    await submit(agents.member, assignments.member, outside).expect(200);

    const dung = await queueIds(agents.dung, assignments.dung);
    expect(dung).toContain(inside.id);
    expect(dung).not.toContain(outside.id);
    expect(await queueIds(agents.quang, assignments.quang)).toContain(
      inside.id,
    );
    expect(await queueIds(agents.chi, assignments.chi)).not.toContain(
      inside.id,
    );
    expect(await queueIds(agents.an, assignments.an)).toEqual(
      expect.arrayContaining([inside.id, outside.id]),
    );
  });

  it('hides the reviewer’s own submission even across two of their assignments', async () => {
    const secondaryId = fixture!.secondaryId;
    const own = await createDraft(agents.dung, secondaryId);
    await submit(agents.dung, secondaryId, own).expect(200);
    expect(await queueIds(agents.dung, assignments.dung)).not.toContain(own.id);
    expect(await queueIds(agents.an, assignments.an)).toContain(own.id);
  });

  it('rejects missing, expired, and borrowed review grants', async () => {
    for (const [agent, assignmentId] of [
      [agents.ha, assignments.ha],
      [agents.member, assignments.member],
      [agents.ha, assignments.dung],
    ] as const) {
      const response = await agent
        .get(queuePath)
        .set(header, assignmentId)
        .expect(403);
      expect(response.body).toMatchObject({ code: 'MISSING_PERMISSION' });
    }
  });

  it('shows the submitted revision, approves within scope, and logs the sender and reviewer', async () => {
    const draft = await sendForReview();
    const detail = await agents.dung
      .get(`${queuePath}/${draft.id}`)
      .set(header, assignments.dung)
      .expect(200);
    expect(detail.body).toMatchObject({
      data: {
        id: draft.id,
        version: draft.version,
        submittedAt: draft.submittedAt,
        fields,
      },
    });

    const response = await review(agents.dung, assignments.dung, draft).expect(
      200,
    );
    expect(response.body).toMatchObject({
      code: 'FORM_TEMPLATE_APPROVED',
      data: {
        id: draft.id,
        version: draft.version,
        status: 'ACTIVE',
        reviewerAssignmentId: assignments.dung,
      },
    });
    const logs = await database.auditLog.findMany({
      where: { formTemplateId: draft.id },
      orderBy: { occurredAt: 'asc' },
    });
    expect(
      logs.map(({ eventType, actorAssignmentId }) => ({
        eventType,
        actorAssignmentId,
      })),
    ).toEqual([
      {
        eventType: 'FORM_TEMPLATE_SUBMITTED',
        actorAssignmentId: assignments.ha,
      },
      {
        eventType: 'FORM_TEMPLATE_APPROVED',
        actorAssignmentId: assignments.dung,
      },
    ]);
    expect(logs[1].details).toMatchObject({
      version: draft.version,
      submittedAt: draft.submittedAt,
    });
    expect(await queueIds(agents.dung, assignments.dung)).not.toContain(
      draft.id,
    );
  });

  it('requires a return comment and shows the trimmed feedback to the author', async () => {
    const draft = await sendForReview();
    await review(agents.an, assignments.an, draft, 'RETURN', '   ').expect(400);
    const response = await review(
      agents.an,
      assignments.an,
      draft,
      'RETURN',
      '  Bổ sung mục đích.  ',
    ).expect(200);
    expect(response.body).toMatchObject({
      code: 'FORM_TEMPLATE_RETURNED',
      data: {
        status: 'RETURNED',
        reviewerAssignmentId: assignments.an,
        reviewComment: 'Bổ sung mục đích.',
      },
    });
    const authorView = await agents.ha
      .get(draftPath(draft.id))
      .set(header, assignments.ha)
      .expect(200);
    expect(authorView.body).toMatchObject({
      data: { status: 'RETURNED', reviewComment: 'Bổ sung mục đích.' },
    });
    const log = await database.auditLog.findFirstOrThrow({
      where: { formTemplateId: draft.id, eventType: 'FORM_TEMPLATE_RETURNED' },
    });
    expect(log.details).toMatchObject({
      version: draft.version,
      comment: 'Bổ sung mục đích.',
    });
    await agents.member
      .get(draftPath(draft.id))
      .set(header, assignments.member)
      .expect(404);
  });

  it('lets the author revise and resubmit a returned form while rejecting an old review tab', async () => {
    const first = await sendForReview();
    const oldTab = await agents.dung
      .get(`${queuePath}/${first.id}`)
      .set(header, assignments.dung)
      .expect(200);
    const oldRevision = (oldTab.body as { data: SubmittedDraft }).data;
    const comment = 'Bổ sung thông tin thiết bị.';
    await review(
      agents.dung,
      assignments.dung,
      oldRevision,
      'RETURN',
      comment,
    ).expect(200);
    await submit(agents.ha, assignments.ha, first).expect(409);

    const changes = {
      expectedVersion: first.version,
      name: 'Đề nghị mua thiết bị đã sửa',
      fields: [
        ...fields,
        { key: 'equipment', label: 'Thiết bị', type: 'TEXT' },
      ],
    };
    await agents.member
      .put(draftPath(first.id))
      .set(header, assignments.member)
      .send(changes)
      .expect(404);
    const saved = await agents.ha
      .put(draftPath(first.id))
      .set(header, assignments.ha)
      .send(changes)
      .expect(200);
    expect(saved.body).toMatchObject({
      data: { status: 'DRAFT', version: 2, reviewComment: comment },
    });
    await expect(
      database.formTemplate.findUniqueOrThrow({ where: { id: first.id } }),
    ).resolves.toMatchObject({
      submittedAt: null,
      reviewedAt: null,
      reviewerAssignmentId: null,
    });

    const secondResponse = await submit(agents.ha, assignments.ha, {
      ...first,
      version: 2,
    }).expect(200);
    const second = (secondResponse.body as { data: SubmittedDraft }).data;
    expect(second).toMatchObject({ status: 'PENDING_REVIEW', version: 2 });
    expect(second.submittedAt).not.toBe(oldRevision.submittedAt);
    const stale = await review(
      agents.dung,
      assignments.dung,
      oldRevision,
    ).expect(409);
    expect(stale.body).toMatchObject({ code: 'FORM_TEMPLATE_REVIEW_CHANGED' });

    const queue = await agents.dung
      .get(queuePath)
      .set(header, assignments.dung)
      .expect(200);
    expect((queue.body as { data: Draft[] }).data).toContainEqual(
      expect.objectContaining({ id: second.id, version: 2 }),
    );
    const detail = await agents.dung
      .get(`${queuePath}/${second.id}`)
      .set(header, assignments.dung)
      .expect(200);
    expect(detail.body).toMatchObject({
      data: {
        version: 2,
        name: changes.name.toLocaleUpperCase('vi'),
        fields: [{ key: 'purpose' }, { key: 'equipment' }],
      },
    });
    const firstRevision = await database.formTemplateRevision.findUniqueOrThrow(
      {
        where: {
          formTemplateId_version: { formTemplateId: first.id, version: 1 },
        },
        select: { fields: { select: { key: true } } },
      },
    );
    expect(firstRevision.fields).toEqual([{ key: 'purpose' }]);
    await review(agents.dung, assignments.dung, second).expect(200);
    const audit = await database.auditLog.findMany({
      where: { formTemplateId: first.id },
      orderBy: { occurredAt: 'asc' },
      select: { eventType: true, details: true },
    });
    expect(audit).toMatchObject([
      { eventType: 'FORM_TEMPLATE_SUBMITTED', details: { version: 1 } },
      { eventType: 'FORM_TEMPLATE_RETURNED', details: { version: 1, comment } },
      { eventType: 'FORM_TEMPLATE_SUBMITTED', details: { version: 2 } },
      { eventType: 'FORM_TEMPLATE_APPROVED', details: { version: 2 } },
    ]);
  });

  it('blocks review detail and decisions outside scope and through another assignment of the same account', async () => {
    const draft = await sendForReview();
    await agents.chi
      .get(`${queuePath}/${draft.id}`)
      .set(header, assignments.chi)
      .expect(404);
    await review(agents.chi, assignments.chi, draft).expect(404);
    await review(agents.ha, assignments.ha, draft).expect(403);

    const own = await sendForReview(agents.dung, fixture!.secondaryId);
    await agents.dung
      .get(`${queuePath}/${own.id}`)
      .set(header, assignments.dung)
      .expect(404);
    await review(agents.dung, assignments.dung, own).expect(404);
    await agents.an
      .get(`${queuePath}/${own.id}`)
      .set(header, assignments.an)
      .expect(200);
  });

  it('rejects a decision from an old revision or submission round', async () => {
    const draft = await sendForReview();
    await review(agents.dung, assignments.dung, {
      ...draft,
      version: draft.version + 1,
    }).expect(409);
    await review(agents.dung, assignments.dung, {
      ...draft,
      submittedAt: '2026-10-28T07:00:00.000Z',
    }).expect(409);
    await agents.dung
      .get(`${queuePath}/${draft.id}`)
      .set(header, assignments.dung)
      .expect(200);
  });

  it('accepts one of two concurrent decisions and writes one decision log', async () => {
    const draft = await sendForReview();
    const responses = await Promise.all([
      review(agents.dung, assignments.dung, draft),
      review(agents.an, assignments.an, draft, 'RETURN', 'Bổ sung thông tin.'),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(responses.find(({ status }) => status === 409)?.body).toMatchObject({
      code: 'FORM_TEMPLATE_REVIEW_CHANGED',
    });
    await expect(
      database.auditLog.count({
        where: {
          formTemplateId: draft.id,
          eventType: { not: 'FORM_TEMPLATE_SUBMITTED' },
        },
      }),
    ).resolves.toBe(1);
  });

  it('rolls back the decision when PostgreSQL blocks the audit insert', async () => {
    const draft = await sendForReview();
    await database.$executeRaw`
      ALTER TABLE audit_logs ADD CONSTRAINT ck_test_review_log_rejection
      CHECK (details->>'comment' IS DISTINCT FROM 'ROLLBACK_REVIEW_TEST') NOT VALID
    `;
    try {
      await review(
        agents.dung,
        assignments.dung,
        draft,
        'RETURN',
        'ROLLBACK_REVIEW_TEST',
      ).expect(500);
      const row = await database.formTemplate.findUniqueOrThrow({
        where: { id: draft.id },
      });
      expect(row).toMatchObject({
        status: 'PENDING_REVIEW',
        reviewedAt: null,
        reviewerAssignmentId: null,
        reviewComment: null,
      });
      await expect(
        database.auditLog.count({ where: { formTemplateId: draft.id } }),
      ).resolves.toBe(1);
    } finally {
      await database.$executeRaw`ALTER TABLE audit_logs DROP CONSTRAINT ck_test_review_log_rejection`;
    }
  });

  it('lists the selected assignment’s active unit and ancestors in order', async () => {
    const response = await agents.ha
      .get(targetUnitsPath)
      .set(header, assignments.ha)
      .expect(200);
    const { data } = response.body as { data: Array<{ id: string }> };
    expect(data.map(({ id }) => id)).toEqual([
      units.department,
      units.division,
      units.company,
    ]);
    await agents.chi
      .get(targetUnitsPath)
      .set(header, assignments.chi)
      .expect(200);
  });

  it('allows an employee without a create grant to create and send, and rejects borrowed or ended assignments', async () => {
    const draft = await createDraft(agents.chi, assignments.chi);
    await submit(agents.chi, assignments.chi, draft).expect(200);
    await agents.chi
      .get(templatesPath + '/drafts')
      .set(header, assignments.ha)
      .expect(403);

    const secondaryId = fixture!.secondaryId;
    await database.employeeAssignment.update({
      where: { id: secondaryId },
      data: { endedAt: new Date() },
    });
    try {
      await agents.dung
        .get(targetUnitsPath)
        .set(header, secondaryId)
        .expect(403);
    } finally {
      await database.employeeAssignment.update({
        where: { id: secondaryId },
        data: { endedAt: null },
      });
    }
  });

  it('stores the selected root and rejects a target on another branch', async () => {
    for (const target of [
      units.department,
      units.division,
      units.company,
      undefined,
    ]) {
      const draft = await createDraft(
        agents.ha,
        assignments.ha,
        fields,
        target,
      );
      const response = await agents.ha
        .get(draftPath(draft.id))
        .set(header, assignments.ha)
        .expect(200);
      expect(response.body).toMatchObject({
        data: { targetOrganizationalUnitId: target ?? units.department },
      });
    }

    const response = await agents.ha
      .post(templatesPath)
      .set(header, assignments.ha)
      .send({
        code: `OTHER_BRANCH_${randomUUID().replaceAll('-', '').toUpperCase()}`,
        name: 'Mẫu khác nhánh',
        fields,
        targetOrganizationalUnitId: units.otherCompany,
      })
      .expect(400);
    expect(response.body).toMatchObject({
      code: 'INVALID_FORM_TEMPLATE_TARGET_UNIT',
    });
  });

  it('lets an author change the target when editing a draft and uses the saved target for review', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    const edit = (version: number, targetOrganizationalUnitId?: string) =>
      agents.ha.put(draftPath(draft.id)).set(header, assignments.ha).send({
        expectedVersion: version,
        name: 'Mẫu đổi phạm vi',
        fields,
        targetOrganizationalUnitId,
      });

    const invalid = await edit(draft.version, units.otherCompany).expect(400);
    expect(invalid.body).toMatchObject({
      code: 'INVALID_FORM_TEMPLATE_TARGET_UNIT',
    });
    const updated = await edit(draft.version, units.company).expect(200);
    expect(updated.body).toMatchObject({
      data: { version: 2, targetOrganizationalUnitId: units.company },
    });
    await edit(draft.version, units.division).expect(409);

    const legacy = await edit(2).expect(200);
    expect(legacy.body).toMatchObject({
      data: { version: 3, targetOrganizationalUnitId: units.company },
    });
    await submit(agents.ha, assignments.ha, { ...draft, version: 3 }).expect(
      200,
    );
    await edit(3, units.department).expect(404);
    expect(await queueIds(agents.dung, assignments.dung)).not.toContain(
      draft.id,
    );
    expect(await queueIds(agents.an, assignments.an)).toContain(draft.id);
  });

  it('only one concurrent edit can save a different target on the same revision', async () => {
    const draft = await createDraft(agents.ha, assignments.ha);
    const requests = [units.division, units.company].map(
      (targetOrganizationalUnitId) =>
        agents.ha.put(draftPath(draft.id)).set(header, assignments.ha).send({
          expectedVersion: draft.version,
          name: 'Mẫu chỉnh đồng thời',
          fields,
          targetOrganizationalUnitId,
        }),
    );
    const results = await Promise.all(requests);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const savedTarget =
      results[0].status === 200 ? units.division : units.company;
    const row = await database.formTemplate.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(row).toMatchObject({
      version: 2,
      targetOrganizationalUnitId: savedTarget,
    });
  });

  it('applies the review scope to the target even when the author reports to the reviewer', async () => {
    const department = await sendForReview();
    const division = await sendForReview(
      agents.ha,
      assignments.ha,
      units.division,
    );
    const company = await sendForReview(
      agents.ha,
      assignments.ha,
      units.company,
    );

    const dungQueue = await queueIds(agents.dung, assignments.dung);
    expect(dungQueue).toContain(department.id);
    expect(dungQueue).not.toContain(division.id);
    expect(dungQueue).not.toContain(company.id);
    const quangQueue = await queueIds(agents.quang, assignments.quang);
    expect(quangQueue).toContain(division.id);
    expect(quangQueue).not.toContain(company.id);

    await agents.dung
      .get(`${queuePath}/${company.id}`)
      .set(header, assignments.dung)
      .expect(404);
    await review(agents.dung, assignments.dung, company).expect(404);
    await review(agents.quang, assignments.quang, company).expect(404);
    await review(agents.quang, assignments.quang, division).expect(200);
    const response = await review(agents.an, assignments.an, company).expect(
      200,
    );
    expect(response.body).toMatchObject({
      data: { targetOrganizationalUnitId: units.company, status: 'ACTIVE' },
    });
    const log = await database.auditLog.findFirstOrThrow({
      where: {
        formTemplateId: company.id,
        eventType: 'FORM_TEMPLATE_APPROVED',
      },
    });
    expect(log.details).toMatchObject({
      targetOrganizationalUnitId: units.company,
    });
  });

  describe('template management', () => {
    let managerRoleId: string | undefined;

    beforeAll(async () => {
      const role = await database.systemRole.create({
        data: {
          code: 'TEST_TEMPLATE_MANAGER',
          name: 'Scoped template manager',
          rolePermissions: {
            create: { permission: { connect: { code: 'FORM_MANAGE' } } },
          },
          roleAssignments: {
            create: {
              employeeAssignmentId: assignments.quang,
              scopeType: 'ORGANIZATIONAL_UNIT',
              validFrom: new Date(),
            },
          },
        },
        select: { id: true },
      });
      managerRoleId = role.id;
    });

    afterAll(async () => {
      if (!managerRoleId) return;
      const where = { systemRoleId: managerRoleId };
      await database.$transaction([
        database.roleAssignment.deleteMany({ where }),
        database.rolePermission.deleteMany({ where }),
        database.systemRole.delete({ where: { id: managerRoleId } }),
      ]);
    });

    async function approved(
      targetOrganizationalUnitId: string = units.department,
    ) {
      const author =
        targetOrganizationalUnitId === units.otherCompany ? 'member' : 'ha';
      const draft = await sendForReview(
        agents[author],
        assignments[author],
        targetOrganizationalUnitId,
      );
      await review(agents.an, assignments.an, draft).expect(200);
      return draft;
    }

    function deactivate(agent: Agent, assignmentId: string, id: string) {
      return agent
        .patch(`${templatesPath}/${id}/deactivate`)
        .set(header, assignmentId);
    }

    function reactivate(agent: Agent, assignmentId: string, id: string) {
      return agent
        .patch(`${templatesPath}/${id}/reactivate`)
        .set(header, assignmentId);
    }

    async function managedTemplates(agent: Agent, assignmentId: string) {
      const response = await agent
        .get(managePath)
        .set(header, assignmentId)
        .expect(200);
      return (
        response.body as {
          data: Array<Draft & { status: 'ACTIVE' | 'INACTIVE' }>;
        }
      ).data;
    }

    it('shows An the processing history and keeps feedback on the old revision after later approval', async () => {
      const original = await sendForReview();
      const feedback = 'Bổ sung lý do mua thiết bị.';
      await review(
        agents.dung,
        assignments.dung,
        original,
        'RETURN',
        feedback,
      ).expect(200);

      const revisedName = 'Đề nghị mua thiết bị đã bổ sung lý do';
      await agents.ha
        .put(draftPath(original.id))
        .set(header, assignments.ha)
        .send({ expectedVersion: original.version, name: revisedName, fields })
        .expect(200);
      const submitted = await submit(agents.ha, assignments.ha, {
        id: original.id,
        version: 2,
      }).expect(200);
      await review(
        agents.an,
        assignments.an,
        (submitted.body as { data: SubmittedDraft }).data,
      ).expect(200);
      await deactivate(agents.quang, assignments.quang, original.id).expect(
        200,
      );

      const path = managedHistoryPath(original.id);
      const inactive = await agents.an
        .get(path)
        .set(header, assignments.an)
        .expect(200);
      expect(inactive.body).toMatchObject({
        data: {
          id: original.id,
          name: revisedName.toLocaleUpperCase('vi'),
          events: [
            {
              eventType: 'FORM_TEMPLATE_DEACTIVATED',
              actorName: 'Quang',
              version: 2,
              comment: null,
            },
            {
              eventType: 'FORM_TEMPLATE_APPROVED',
              actorName: 'An',
              version: 2,
              comment: null,
            },
            {
              eventType: 'FORM_TEMPLATE_SUBMITTED',
              actorName: 'Hà',
              version: 2,
              comment: null,
            },
            {
              eventType: 'FORM_TEMPLATE_RETURNED',
              actorName: 'Dũng',
              version: 1,
              comment: feedback,
            },
            {
              eventType: 'FORM_TEMPLATE_SUBMITTED',
              actorName: 'Hà',
              version: 1,
              comment: null,
            },
          ],
        },
      });
      await reactivate(agents.quang, assignments.quang, original.id).expect(
        200,
      );
      const restored = await agents.an
        .get(path)
        .set(header, assignments.an)
        .expect(200);
      const { events } = (
        restored.body as { data: { events: Array<{ occurredAt: string }> } }
      ).data;
      expect(events[0]).toMatchObject({
        eventType: 'FORM_TEMPLATE_REACTIVATED',
        actorName: 'Quang',
        version: 2,
      });
      expect(events.slice(1)).toEqual(
        (inactive.body as { data: { events: unknown[] } }).data.events,
      );
      const dates = events.map(({ occurredAt }) => Date.parse(occurredAt));
      expect(dates).toEqual([...dates].sort((left, right) => right - left));
    });

    it('keeps the approved version visible while Quang revises, and switches only to the exact revision An approves', async () => {
      const original = await approved();
      const path = workingDraftPath(original.id);
      const activeDetail = () =>
        agents.ha
          .get(`${activePath}/${original.id}`)
          .set(header, assignments.ha);
      const before = await activeDetail().expect(200);
      const start = await agents.quang
        .post(path)
        .set(header, assignments.quang)
        .send({ expectedBaseVersion: 1 })
        .expect(201);
      expect(start.body).toMatchObject({
        data: { baseVersion: 1, version: 1, status: 'DRAFT' },
      });
      await agents.quang.get(path).set(header, assignments.quang).expect(200);
      await agents.an.get(path).set(header, assignments.an).expect(403);
      await agents.chi
        .put(path)
        .set(header, assignments.chi)
        .send({ expectedVersion: 1, name: 'Mẫu', fields })
        .expect(403);
      await agents.quang
        .post(`${path}/submit`)
        .set(header, assignments.quang)
        .send({ expectedVersion: 1 })
        .expect(400);

      const save = (expectedVersion: number, name: string) =>
        agents.quang
          .put(path)
          .set(header, assignments.quang)
          .send({ expectedVersion, name, fields });
      const submitRevision = (expectedVersion: number) =>
        agents.quang
          .post(`${path}/submit`)
          .set(header, assignments.quang)
          .send({ expectedVersion });
      const v2 = await save(1, 'Bản sửa phiên bản 2').expect(200);
      expect(v2.body).toMatchObject({
        data: { version: 2, baseVersion: 1, status: 'DRAFT' },
      });
      expect((await activeDetail().expect(200)).body).toEqual(before.body);
      const firstSubmission = (await submitRevision(2).expect(200)).body as {
        data: SubmittedDraft;
      };
      expect((await activeDetail().expect(200)).body).toEqual(before.body);
      expect(await queueIds(agents.an, assignments.an)).toContain(original.id);
      expect(await queueIds(agents.quang, assignments.quang)).not.toContain(
        original.id,
      );
      expect(await queueIds(agents.dung, assignments.dung)).not.toContain(
        original.id,
      );
      await review(
        agents.quang,
        assignments.quang,
        firstSubmission.data,
      ).expect(404);
      await review(agents.dung, assignments.dung, firstSubmission.data).expect(
        404,
      );
      const pending = await agents.an
        .get(`${queuePath}/${original.id}`)
        .set(header, assignments.an)
        .expect(200);
      expect(pending.body).toMatchObject({
        data: { version: 2, baseVersion: 1, name: 'BẢN SỬA PHIÊN BẢN 2' },
      });

      await review(
        agents.an,
        assignments.an,
        firstSubmission.data,
        'RETURN',
        'Sửa thêm thông tin.',
      ).expect(200);
      const returned = await agents.quang
        .get(path)
        .set(header, assignments.quang)
        .expect(200);
      expect(returned.body).toMatchObject({
        data: { status: 'RETURNED', reviewComment: 'Sửa thêm thông tin.' },
      });
      expect((await activeDetail().expect(200)).body).toEqual(before.body);
      await save(2, 'Bản sửa phiên bản 3').expect(200);
      const secondSubmission = (await submitRevision(3).expect(200)).body as {
        data: SubmittedDraft;
      };
      await review(agents.an, assignments.an, firstSubmission.data).expect(409);
      expect((await activeDetail().expect(200)).body).toEqual(before.body);
      await review(agents.an, assignments.an, secondSubmission.data).expect(
        200,
      );

      expect((await activeDetail().expect(200)).body).toMatchObject({
        data: { version: 3, name: 'BẢN SỬA PHIÊN BẢN 3' },
      });
      await agents.quang.get(path).set(header, assignments.quang).expect(404);
      const old = await agents.an
        .get(`${managedRevisionsPath(original.id)}/1`)
        .set(header, assignments.an)
        .expect(200);
      expect(old.body).toMatchObject({
        data: { version: 1, currentVersion: 3 },
      });
      await expect(
        database.formTemplate.findUniqueOrThrow({ where: { id: original.id } }),
      ).resolves.toMatchObject({
        createdByAssignmentId: assignments.ha,
        reviewerAssignmentId: assignments.an,
      });
    });

    it('lets An publish version 4 directly after version 3 and writes a single publication event', async () => {
      const template = await createDraft(agents.an, assignments.an);
      const draftUrl = draftPath(template.id);
      const activeUrl = `${activePath}/${template.id}`;
      const revise = async (version: number) => {
        await agents.an
          .put(draftUrl)
          .set(header, assignments.an)
          .send({
            expectedVersion: version,
            name: `Đơn xin tăng lương - bản ${version + 1}`,
            fields,
          })
          .expect(200);
      };
      await revise(1);
      await revise(2);
      const initialDetail = await agents.an
        .get(draftUrl)
        .set(header, assignments.an)
        .expect(200);
      expect(initialDetail.body).toMatchObject({
        data: { version: 3, canPublish: true },
      });
      await agents.an
        .post(`${draftUrl}/publish`)
        .set(header, assignments.an)
        .send({ expectedVersion: 3 })
        .expect(200);

      const workingUrl = workingDraftPath(template.id);
      await agents.an
        .post(workingUrl)
        .set(header, assignments.an)
        .send({ expectedBaseVersion: 3 })
        .expect(201);
      const saved = await agents.an
        .put(workingUrl)
        .set(header, assignments.an)
        .send({
          expectedVersion: 3,
          name: 'Đơn xin tăng lương - bản 4',
          fields: [
            ...fields,
            { key: 'amount', label: 'Mức tăng', type: 'NUMBER' },
          ],
        })
        .expect(200);
      expect(saved.body).toMatchObject({
        data: { version: 4, canPublish: true },
      });
      const before = await agents.ha
        .get(activeUrl)
        .set(header, assignments.ha)
        .expect(200);
      expect(before.body).toMatchObject({
        data: { version: 3, fieldCount: 1 },
      });
      expect(await queueIds(agents.an, assignments.an)).not.toContain(
        template.id,
      );

      const publish = (expectedVersion: number) =>
        agents.an
          .post(`${workingUrl}/publish`)
          .set(header, assignments.an)
          .send({ expectedVersion });
      await publish(3).expect(409);
      const results = await Promise.all([publish(4), publish(4)]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(results.find(({ status }) => status === 200)?.body).toMatchObject({
        code: 'FORM_TEMPLATE_PUBLISHED',
        data: { version: 4, status: 'ACTIVE' },
      });
      const after = await agents.ha
        .get(activeUrl)
        .set(header, assignments.ha)
        .expect(200);
      expect(after.body).toMatchObject({ data: { version: 4, fieldCount: 2 } });
      await agents.an.get(workingUrl).set(header, assignments.an).expect(404);
      const events = await database.auditLog.findMany({
        where: {
          formTemplateId: template.id,
          eventType: 'FORM_TEMPLATE_PUBLISHED',
        },
        orderBy: { occurredAt: 'asc' },
      });
      expect(events).toMatchObject([
        { actorAssignmentId: assignments.an, details: { version: 3 } },
        {
          actorAssignmentId: assignments.an,
          details: { baseVersion: 3, version: 4 },
        },
      ]);
    });

    it('lets Quang publish within the review scope but denies company templates on both routes', async () => {
      const department = await createDraft(
        agents.quang,
        assignments.quang,
        fields,
        units.division,
      );
      await agents.quang
        .post(`${draftPath(department.id)}/publish`)
        .set(header, assignments.quang)
        .send({ expectedVersion: 1 })
        .expect(200);
      const initial = await createDraft(
        agents.quang,
        assignments.quang,
        fields,
        units.company,
      );
      const initialPath = draftPath(initial.id);
      const view = await agents.quang
        .get(initialPath)
        .set(header, assignments.quang)
        .expect(200);
      expect(view.body).toMatchObject({ data: { canPublish: false } });
      await agents.quang
        .post(`${initialPath}/publish`)
        .set(header, assignments.quang)
        .send({ expectedVersion: 1 })
        .expect(403);
      await submit(agents.quang, assignments.quang, initial).expect(200);

      const company = await approved(units.company);
      const grant = await database.roleAssignment.create({
        data: {
          employeeAssignmentId: assignments.quang,
          systemRoleId: managerRoleId!,
          scopeType: 'GLOBAL',
          validFrom: new Date(),
        },
      });
      try {
        const path = workingDraftPath(company.id);
        await agents.quang
          .post(path)
          .set(header, assignments.quang)
          .send({ expectedBaseVersion: 1 })
          .expect(201);
        const draft = await agents.quang
          .put(path)
          .set(header, assignments.quang)
          .send({ expectedVersion: 1, name: 'Bản sửa phạm vi công ty', fields })
          .expect(200);
        expect(draft.body).toMatchObject({
          data: { version: 2, canPublish: false },
        });
        const denied = await agents.quang
          .post(`${path}/publish`)
          .set(header, assignments.quang)
          .send({ expectedVersion: 2 })
          .expect(403);
        expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
        const active = await agents.ha
          .get(`${activePath}/${company.id}`)
          .set(header, assignments.ha)
          .expect(200);
        expect(active.body).toMatchObject({ data: { version: 1 } });
      } finally {
        await database.roleAssignment.delete({ where: { id: grant.id } });
      }
    });

    it('rejects direct publication of empty drafts and ones already waiting for review', async () => {
      const empty = await createDraft(agents.an, assignments.an, []);
      await agents.an
        .post(`${draftPath(empty.id)}/publish`)
        .set(header, assignments.an)
        .send({ expectedVersion: 1 })
        .expect(400);
      const template = await createDraft(agents.an, assignments.an);
      await submit(agents.an, assignments.an, template).expect(200);
      await agents.an
        .post(`${draftPath(template.id)}/publish`)
        .set(header, assignments.an)
        .send({ expectedVersion: 1 })
        .expect(409);
    });

    it('serializes concurrent opening and saving, and approval preserves inactive status', async () => {
      const original = await approved();
      const path = workingDraftPath(original.id);
      const start = () =>
        agents.quang
          .post(path)
          .set(header, assignments.quang)
          .send({ expectedBaseVersion: 1 });
      const openings = await Promise.all([start(), start()]);
      expect(openings.map(({ status }) => status).sort()).toEqual([201, 409]);

      const save = (name: string) =>
        agents.quang
          .put(path)
          .set(header, assignments.quang)
          .send({ expectedVersion: 1, name, fields });
      const savings = await Promise.all([
        save('Bản sửa ở tab 1'),
        save('Bản sửa ở tab 2'),
      ]);
      expect(savings.map(({ status }) => status).sort()).toEqual([200, 409]);
      const revisions = await database.formTemplateRevision.findMany({
        where: { formTemplateId: original.id },
        orderBy: { version: 'asc' },
      });
      expect(revisions.map(({ version }) => version)).toEqual([1, 2]);

      const response = await agents.quang
        .post(`${path}/submit`)
        .set(header, assignments.quang)
        .send({ expectedVersion: 2 })
        .expect(200);
      await deactivate(agents.an, assignments.an, original.id).expect(200);
      await review(
        agents.an,
        assignments.an,
        (response.body as { data: SubmittedDraft }).data,
      ).expect(200);
      const template = await database.formTemplate.findUniqueOrThrow({
        where: { id: original.id },
      });
      expect(template).toMatchObject({ status: 'INACTIVE', version: 2 });
      await agents.ha
        .get(`${activePath}/${original.id}`)
        .set(header, assignments.ha)
        .expect(404);
      await reactivate(agents.an, assignments.an, original.id).expect(200);
      const restored = await agents.ha
        .get(`${activePath}/${original.id}`)
        .set(header, assignments.ha)
        .expect(200);
      expect(restored.body).toMatchObject({ data: { version: 2 } });
    });

    it('lets An and Quang read the exact old and current revision bodies from the JSON sample', async () => {
      const sample = JSON.parse(
        readFileSync(
          join(__dirname, 'fixtures', 'form-template-purchase-revisions.json'),
          'utf8',
        ),
      ) as {
        createDraft: CreateFormTemplateDto;
        updateDraft: UpdateFormTemplateDraftDto;
      };
      const created = await agents.ha
        .post(templatesPath)
        .set(header, assignments.ha)
        .send(sample.createDraft)
        .expect(201);
      const draft = (created.body as { data: Draft }).data;
      draftIds.push(draft.id);
      expect(draft.version).toBe(1);

      const first = await submit(agents.ha, assignments.ha, draft).expect(200);
      await review(
        agents.dung,
        assignments.dung,
        (first.body as { data: SubmittedDraft }).data,
        'RETURN',
        'Bổ sung lựa chọn thiết bị.',
      ).expect(200);
      await agents.ha
        .put(draftPath(draft.id))
        .set(header, assignments.ha)
        .send(sample.updateDraft)
        .expect(200);
      const second = await submit(agents.ha, assignments.ha, {
        ...draft,
        version: 2,
      }).expect(200);
      await review(
        agents.an,
        assignments.an,
        (second.body as { data: SubmittedDraft }).data,
      ).expect(200);

      const path = managedRevisionsPath(draft.id);
      for (const viewer of ['an', 'quang'] as const) {
        const list = await agents[viewer]
          .get(path)
          .set(header, assignments[viewer])
          .expect(200);
        expect(list.body).toMatchObject({
          data: {
            id: draft.id,
            code: sample.createDraft.code,
            currentVersion: 2,
            revisions: [
              {
                version: 2,
                name: sample.updateDraft.name.toLocaleUpperCase('vi'),
                fieldCount: 2,
              },
              {
                version: 1,
                name: sample.createDraft.name.toLocaleUpperCase('vi'),
                fieldCount: 1,
              },
            ],
          },
        });
        const oldRevision = await agents[viewer]
          .get(`${path}/1`)
          .set(header, assignments[viewer])
          .expect(200);
        expect(oldRevision.body).toMatchObject({
          data: {
            id: draft.id,
            currentVersion: 2,
            version: 1,
            name: sample.createDraft.name.toLocaleUpperCase('vi'),
            fields: [
              { ...sample.createDraft.fields[0], sortOrder: 1, options: [] },
            ],
          },
        });
        const newRevision = await agents[viewer]
          .get(`${path}/2`)
          .set(header, assignments[viewer])
          .expect(200);
        expect(newRevision.body).toMatchObject({
          data: {
            id: draft.id,
            currentVersion: 2,
            version: 2,
            name: sample.updateDraft.name.toLocaleUpperCase('vi'),
            fields: sample.updateDraft.fields.map((field, index) => ({
              ...field,
              sortOrder: index + 1,
            })),
          },
        });
      }
      await deactivate(agents.an, assignments.an, draft.id).expect(200);
      await agents.quang
        .get(`${path}/1`)
        .set(header, assignments.quang)
        .expect(200);
      for (const endpoint of [path, `${path}/1`]) {
        const denied = await agents.chi
          .get(endpoint)
          .set(header, assignments.chi)
          .expect(403);
        expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
      }
    });

    it('hides out-of-scope revisions from Quang and rejects invalid revision numbers', async () => {
      const company = await approved(units.company);
      const department = await approved();
      const companyPath = managedRevisionsPath(company.id);
      const departmentPath = managedRevisionsPath(department.id);
      await agents.quang
        .get(companyPath)
        .set(header, assignments.quang)
        .expect(404);
      const forbiddenScope = await agents.quang
        .get(`${companyPath}/1`)
        .set(header, assignments.quang)
        .expect(404);
      const missing = await agents.quang
        .get(`${departmentPath}/2`)
        .set(header, assignments.quang)
        .expect(404);
      expect(forbiddenScope.body).toEqual(missing.body);
      expect(missing.body).toMatchObject({
        code: 'FORM_TEMPLATE_MANAGED_REVISION_NOT_FOUND',
      });
      await agents.chi
        .get(`${departmentPath}/1`)
        .set(header, assignments.quang)
        .expect(403);

      for (const version of ['0', '-1', '1.5', '2147483648']) {
        const invalid = await agents.an
          .get(`${departmentPath}/${version}`)
          .set(header, assignments.an)
          .expect(400);
        expect(invalid.body).toMatchObject({
          code: 'INVALID_FORM_TEMPLATE_VERSION',
        });
      }
      await request(app.getHttpServer())
        .get(`${departmentPath}/1`)
        .set(header, assignments.an)
        .expect(401);
    });

    it('lets Quang read managed department history and hides other scopes, with 403 for Chi', async () => {
      const department = await approved();
      const company = await approved(units.company);
      const outside = await approved(units.otherCompany);
      const path = managedHistoryPath(department.id);
      const own = await agents.quang
        .get(path)
        .set(header, assignments.quang)
        .expect(200);
      expect(own.body).toMatchObject({ data: { id: department.id } });

      const missing = await agents.quang
        .get(managedHistoryPath(randomUUID()))
        .set(header, assignments.quang)
        .expect(404);
      expect(missing.body).toMatchObject({
        code: 'FORM_TEMPLATE_MANAGED_NOT_FOUND',
      });
      for (const { id } of [company, outside]) {
        const hidden = await agents.quang
          .get(managedHistoryPath(id))
          .set(header, assignments.quang)
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      }
      await agents.an
        .get(managedHistoryPath(outside.id))
        .set(header, assignments.an)
        .expect(200);
      for (const actorId of [assignments.chi, assignments.quang]) {
        const denied = await agents.chi
          .get(path)
          .set(header, actorId)
          .expect(403);
        expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
      }
      await request(app.getHttpServer())
        .get(path)
        .set(header, assignments.an)
        .expect(401);
      await agents.an.get(path).expect(400);
      await agents.an
        .get(managedHistoryPath('invalid-id'))
        .set(header, assignments.an)
        .expect(400);
    });

    it('lists department templates for An and limits Quang to the division and its descendants', async () => {
      const department = await approved();
      const division = await approved(units.division);
      const company = await approved(units.company);
      const outside = await approved(units.otherCompany);
      const pending = await sendForReview();
      const draft = await createDraft(agents.ha, assignments.ha);
      const testIds = [
        department,
        division,
        company,
        outside,
        pending,
        draft,
      ].map(({ id }) => id);

      const global = await managedTemplates(agents.an, assignments.an);
      const globalIds = global
        .map(({ id }) => id)
        .filter((id) => testIds.includes(id));
      expect(globalIds.sort()).toEqual(
        [department.id, division.id, company.id, outside.id].sort(),
      );
      expect(global.find(({ id }) => id === department.id)).toMatchObject({
        status: 'ACTIVE',
        version: department.version,
        targetOrganizationalUnit: { id: units.department },
      });

      const scoped = await managedTemplates(agents.quang, assignments.quang);
      const scopedIds = scoped
        .map(({ id }) => id)
        .filter((id) => testIds.includes(id));
      expect(scopedIds.sort()).toEqual([department.id, division.id].sort());

      await deactivate(agents.quang, assignments.quang, department.id).expect(
        200,
      );
      const updated = await managedTemplates(agents.quang, assignments.quang);
      expect(updated.find(({ id }) => id === department.id)).toMatchObject({
        status: 'INACTIVE',
      });
      await agents.ha
        .get(`${activePath}/${department.id}`)
        .set(header, assignments.ha)
        .expect(404);
    });

    it('rejects Chi without FORM_MANAGE even if the selected header points to Quang’s assignment', async () => {
      await request(app.getHttpServer())
        .get(managePath)
        .set(header, assignments.an)
        .expect(401);
      await agents.an.get(managePath).expect(400);
      for (const actorId of [assignments.chi, assignments.quang]) {
        const denied = await agents.chi
          .get(managePath)
          .set(header, actorId)
          .expect(403);
        expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
      }
    });

    it('allows An to deactivate a department template and retains the revision with its audit history', async () => {
      const draft = await approved();
      const before = await agents.ha
        .get(activePath)
        .set(header, assignments.ha)
        .expect(200);
      expect(
        (before.body as { data: Draft[] }).data.map(({ id }) => id),
      ).toContain(draft.id);

      const response = await deactivate(
        agents.an,
        assignments.an,
        draft.id,
      ).expect(200);
      expect(response.body).toMatchObject({
        code: 'FORM_TEMPLATE_DEACTIVATED',
        data: { id: draft.id, version: draft.version, status: 'INACTIVE' },
      });
      const after = await agents.ha
        .get(activePath)
        .set(header, assignments.ha)
        .expect(200);
      expect(
        (after.body as { data: Draft[] }).data.map(({ id }) => id),
      ).not.toContain(draft.id);
      await agents.ha
        .get(`${activePath}/${draft.id}`)
        .set(header, assignments.ha)
        .expect(404);

      const stored = await database.formTemplate.findUniqueOrThrow({
        where: { id: draft.id },
        select: {
          reviewerAssignmentId: true,
          currentRevision: {
            select: { version: true, fields: { select: { key: true } } },
          },
          auditLogs: {
            select: { actorAssignmentId: true, eventType: true, details: true },
          },
        },
      });
      expect(stored.reviewerAssignmentId).toBe(assignments.an);
      expect(stored.currentRevision).toEqual({
        version: draft.version,
        fields: [{ key: 'purpose' }],
      });
      expect(stored.auditLogs.map(({ eventType }) => eventType).sort()).toEqual(
        [
          'FORM_TEMPLATE_APPROVED',
          'FORM_TEMPLATE_DEACTIVATED',
          'FORM_TEMPLATE_SUBMITTED',
        ],
      );
      expect(
        stored.auditLogs.find(
          ({ eventType }) => eventType === 'FORM_TEMPLATE_DEACTIVATED',
        ),
      ).toMatchObject({
        actorAssignmentId: assignments.an,
        details: {
          version: draft.version,
          targetOrganizationalUnitId: units.department,
        },
      });
    });

    it('applies FORM_MANAGE to Quang’s division and descendants only and exposes the current permission in detail', async () => {
      const division = await approved(units.division);
      const department = await approved();
      const company = await approved(units.company);
      const other = await approved(units.otherCompany);
      const path = `${activePath}/${division.id}`;

      const quangView = await agents.quang
        .get(path)
        .set(header, assignments.quang)
        .expect(200);
      const chiView = await agents.chi
        .get(path)
        .set(header, assignments.chi)
        .expect(200);
      expect(quangView.body).toMatchObject({ data: { canDeactivate: true } });
      expect(chiView.body).toMatchObject({ data: { canDeactivate: false } });
      await deactivate(agents.chi, assignments.chi, division.id).expect(403);
      await deactivate(agents.chi, assignments.quang, division.id).expect(403);
      for (const target of [company, other]) {
        const denied = await deactivate(
          agents.quang,
          assignments.quang,
          target.id,
        ).expect(403);
        expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
      }

      await deactivate(agents.quang, assignments.quang, division.id).expect(
        200,
      );
      await deactivate(agents.quang, assignments.quang, department.id).expect(
        200,
      );
    });

    it('records one deactivation when two requests race', async () => {
      const draft = await approved();
      const responses = await Promise.all([
        deactivate(agents.an, assignments.an, draft.id),
        deactivate(agents.quang, assignments.quang, draft.id),
      ]);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(
        responses.find(({ status }) => status === 409)?.body,
      ).toMatchObject({
        code: 'FORM_TEMPLATE_DEACTIVATION_CONFLICT',
      });
      await expect(
        database.auditLog.count({
          where: {
            formTemplateId: draft.id,
            eventType: 'FORM_TEMPLATE_DEACTIVATED',
          },
        }),
      ).resolves.toBe(1);
      await deactivate(agents.an, assignments.an, draft.id).expect(409);
    });

    it('restores the approved revision in Hà’s catalog when Quang reactivates a department template', async () => {
      const department = await approved();
      const division = await approved(units.division);
      const path = `${activePath}/${department.id}`;
      const openAsHa = () => agents.ha.get(path).set(header, assignments.ha);
      const before = await openAsHa().expect(200);
      await deactivate(agents.an, assignments.an, department.id).expect(200);
      await deactivate(agents.an, assignments.an, division.id).expect(200);
      await openAsHa().expect(404);

      const result = await reactivate(
        agents.quang,
        assignments.quang,
        department.id,
      ).expect(200);
      expect(result.body).toMatchObject({
        code: 'FORM_TEMPLATE_REACTIVATED',
        data: {
          id: department.id,
          status: 'ACTIVE',
          version: department.version,
        },
      });
      const restored = await openAsHa().expect(200);
      expect(restored.body).toEqual(before.body);
      const managed = await managedTemplates(agents.quang, assignments.quang);
      expect(managed.find(({ id }) => id === department.id)).toMatchObject({
        status: 'ACTIVE',
      });

      const audit = await database.auditLog.findFirstOrThrow({
        where: {
          formTemplateId: department.id,
          eventType: 'FORM_TEMPLATE_REACTIVATED',
        },
      });
      expect(audit).toMatchObject({
        actorAssignmentId: assignments.quang,
        details: {
          version: department.version,
          targetOrganizationalUnitId: units.department,
        },
      });
      await reactivate(agents.quang, assignments.quang, division.id).expect(
        200,
      );
    });

    it('rejects reactivation without FORM_MANAGE and outside Quang’s organizational scope', async () => {
      const division = await approved(units.division);
      const parent = await approved(units.company);
      const outside = await approved(units.otherCompany);
      for (const { id } of [division, parent, outside]) {
        await deactivate(agents.an, assignments.an, id).expect(200);
      }

      const denied = await reactivate(
        agents.chi,
        assignments.chi,
        division.id,
      ).expect(403);
      expect(denied.body).toMatchObject({ code: 'MISSING_PERMISSION' });
      await reactivate(agents.chi, assignments.quang, division.id).expect(403);
      for (const { id } of [parent, outside]) {
        await reactivate(agents.quang, assignments.quang, id).expect(403);
      }
      await reactivate(agents.an, assignments.an, outside.id).expect(200);
    });

    it('keeps the template inactive when its target unit is inactive', async () => {
      const draft = await approved();
      await deactivate(agents.an, assignments.an, draft.id).expect(200);
      const unit = { id: units.department };
      await database.organizationalUnit.update({
        where: unit,
        data: { status: 'INACTIVE' },
      });
      try {
        const response = await reactivate(
          agents.quang,
          assignments.quang,
          draft.id,
        ).expect(409);
        expect(response.body).toMatchObject({
          code: 'FORM_TEMPLATE_TARGET_UNIT_INACTIVE',
        });
        await expect(
          database.formTemplate.findUniqueOrThrow({ where: { id: draft.id } }),
        ).resolves.toMatchObject({ status: 'INACTIVE' });
        await expect(
          database.auditLog.count({
            where: {
              formTemplateId: draft.id,
              eventType: 'FORM_TEMPLATE_REACTIVATED',
            },
          }),
        ).resolves.toBe(0);
      } finally {
        await database.organizationalUnit.update({
          where: unit,
          data: { status: 'ACTIVE' },
        });
      }
    });

    it('records one reactivation when two requests race and rejects another activation', async () => {
      const draft = await approved();
      await deactivate(agents.an, assignments.an, draft.id).expect(200);
      const responses = await Promise.all([
        reactivate(agents.an, assignments.an, draft.id),
        reactivate(agents.quang, assignments.quang, draft.id),
      ]);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(
        responses.find(({ status }) => status === 409)?.body,
      ).toMatchObject({
        code: 'FORM_TEMPLATE_REACTIVATION_CONFLICT',
      });
      await reactivate(agents.an, assignments.an, draft.id).expect(409);
      await expect(
        database.auditLog.count({
          where: {
            formTemplateId: draft.id,
            eventType: 'FORM_TEMPLATE_REACTIVATED',
          },
        }),
      ).resolves.toBe(1);
    });

    it('rejects reactivation for an unknown ID or a template that is still a draft', async () => {
      const draft = await createDraft(agents.ha, assignments.ha);
      const path = `${templatesPath}/${draft.id}/reactivate`;
      await request(app.getHttpServer())
        .patch(path)
        .set(header, assignments.an)
        .expect(401);
      await agents.an.patch(path).expect(400);
      await reactivate(agents.an, assignments.an, randomUUID()).expect(404);
      await reactivate(agents.an, assignments.an, draft.id).expect(409);
    });

    it('rejects invalid requests and templates outside the active state', async () => {
      const draft = await createDraft(agents.ha, assignments.ha);
      const path = `${templatesPath}/${draft.id}/deactivate`;
      await request(app.getHttpServer())
        .patch(path)
        .set(header, assignments.an)
        .expect(401);
      await agents.an.patch(path).expect(400);
      await deactivate(agents.an, assignments.an, 'invalid-id').expect(400);
      await deactivate(agents.an, assignments.an, randomUUID()).expect(404);
      await deactivate(agents.an, assignments.an, draft.id).expect(409);
      await submit(agents.ha, assignments.ha, draft).expect(200);
      await deactivate(agents.an, assignments.an, draft.id).expect(409);
    });
  });

  describe('approved template catalog', () => {
    const active = {} as Record<
      'department' | 'division' | 'company' | 'otherCompany',
      string
    >;
    const excludedIds: string[] = [];
    const viewerAssignmentIds: string[] = [];
    let chiDepartment: string;
    let chiEnded: string;

    beforeAll(async () => {
      const current = await database.employeeAssignment.findUniqueOrThrow({
        where: { id: assignments.chi },
        select: { userId: true, positionId: true },
      });
      const oneDay = 24 * 60 * 60 * 1000;
      chiDepartment = randomUUID();
      chiEnded = randomUUID();
      await database.employeeAssignment.createMany({
        data: [
          { id: chiDepartment, startedAt: new Date(), endedAt: null },
          {
            id: chiEnded,
            startedAt: new Date(Date.now() - 2 * oneDay),
            endedAt: new Date(Date.now() - oneDay),
          },
        ].map((assignment) => ({
          ...current,
          ...assignment,
          organizationalUnitId: units.department,
          type: 'CONCURRENT' as const,
        })),
      });
      viewerAssignmentIds.push(chiDepartment, chiEnded);

      for (const scope of [
        'department',
        'division',
        'company',
        'otherCompany',
      ] as const) {
        const author = scope === 'otherCompany' ? 'member' : 'ha';
        const draft = await sendForReview(
          agents[author],
          assignments[author],
          units[scope],
        );
        await review(agents.an, assignments.an, draft).expect(200);
        active[scope] = draft.id;
      }

      const draft = await createDraft(agents.ha, assignments.ha);
      const waiting = await sendForReview();
      const returned = await sendForReview();
      await review(
        agents.an,
        assignments.an,
        returned,
        'RETURN',
        'Bổ sung nội dung.',
      ).expect(200);
      const inactive = await sendForReview();
      await review(agents.an, assignments.an, inactive).expect(200);
      await database.formTemplate.update({
        where: { id: inactive.id },
        data: { status: 'INACTIVE' },
      });
      excludedIds.push(
        draft.id,
        waiting.id,
        returned.id,
        inactive.id,
        active.otherCompany,
      );
    }, 15000);

    afterAll(async () => {
      if (viewerAssignmentIds.length) {
        await database.employeeAssignment.deleteMany({
          where: { id: { in: viewerAssignmentIds } },
        });
      }
    });

    async function catalog(agent: Agent, assignmentId: string) {
      const response = await agent
        .get(activePath)
        .set(header, assignmentId)
        .expect(200);
      return (response.body as { data: ActiveTemplate[] }).data;
    }

    it('lists active templates for Hà’s department and its ancestors, with current revision metadata', async () => {
      const templates = await catalog(agents.ha, assignments.ha);
      const ids = templates.map(({ id }) => id);
      expect(ids).toEqual(
        expect.arrayContaining([
          active.department,
          active.division,
          active.company,
        ]),
      );
      expect(ids.filter((id) => excludedIds.includes(id))).toEqual([]);
      const department = templates.find(({ id }) => id === active.department);
      expect(department).toMatchObject({
        version: 1,
        fieldCount: 1,
        targetOrganizationalUnit: { id: units.department },
      });
      expect(department?.name).toMatch(/^MẪU QUEUE_/);
      expect(Number.isNaN(Date.parse(department?.reviewedAt ?? ''))).toBe(
        false,
      );
    });

    it('lists division and company templates for Chi and uses the selected concurrent assignment on switch', async () => {
      const primary = await catalog(agents.chi, assignments.chi);
      const primaryIds = primary.map(({ id }) => id);
      expect(primaryIds).toEqual(
        expect.arrayContaining([active.division, active.company]),
      );
      expect(primaryIds).not.toContain(active.department);
      expect(primaryIds).not.toContain(active.otherCompany);

      const concurrent = await catalog(agents.chi, chiDepartment);
      expect(concurrent.map(({ id }) => id)).toEqual(
        expect.arrayContaining([
          active.department,
          active.division,
          active.company,
        ]),
      );
    });

    it('rejects missing sessions, invalid headers, and assignments not held by the viewer or ended', async () => {
      await request(app.getHttpServer())
        .get(activePath)
        .set(header, assignments.ha)
        .expect(401);
      await agents.ha.get(activePath).expect(400);
      await agents.ha.get(activePath).set(header, 'invalid-id').expect(400);
      for (const actorId of [assignments.ha, chiEnded]) {
        const denied = await agents.chi
          .get(activePath)
          .set(header, actorId)
          .expect(403);
        expect(denied.body).toMatchObject({
          code: 'FORM_TEMPLATE_ASSIGNMENT_FORBIDDEN',
        });
      }
    });

    it('opens the approved revision for Hà and for Chi only after switching to the department', async () => {
      const draft = await createDraft(agents.ha, assignments.ha);
      const revisedName = 'Đề nghị thiết bị phiên bản hai';
      await agents.ha
        .put(draftPath(draft.id))
        .set(header, assignments.ha)
        .send({
          expectedVersion: draft.version,
          name: revisedName,
          fields: [
            {
              key: 'equipment',
              label: 'Thiết bị',
              type: 'SELECT',
              isRequired: true,
              options: ['Laptop', 'Màn hình'],
            },
            ...fields,
          ],
        })
        .expect(200);
      const submitted = await submit(agents.ha, assignments.ha, {
        id: draft.id,
        version: 2,
      }).expect(200);
      await review(
        agents.an,
        assignments.an,
        (submitted.body as { data: SubmittedDraft }).data,
      ).expect(200);
      const path = `${activePath}/${draft.id}`;

      const ha = await agents.ha
        .get(path)
        .set(header, assignments.ha)
        .expect(200);
      expect(ha.body).toMatchObject({
        data: {
          id: draft.id,
          name: revisedName.toLocaleUpperCase('vi'),
          version: 2,
          fieldCount: 2,
          canCreateRequest: true,
          targetOrganizationalUnit: { id: units.department },
          fields: [
            {
              key: 'equipment',
              sortOrder: 1,
              isRequired: true,
              options: ['Laptop', 'Màn hình'],
            },
            { key: 'purpose', sortOrder: 2 },
          ],
        },
      });
      const outside = await agents.chi
        .get(path)
        .set(header, assignments.chi)
        .expect(404);
      expect(outside.body).toMatchObject({
        code: 'FORM_TEMPLATE_ACTIVE_NOT_FOUND',
      });
      const switched = await agents.chi
        .get(path)
        .set(header, chiDepartment)
        .expect(200);
      expect(switched.body).toEqual({
        data: {
          ...(ha.body as { data: ActiveTemplate }).data,
          canCreateRequest: false,
          canSubmitRequest: false,
        },
      });
      await agents.chi
        .get(`${activePath}/${active.company}`)
        .set(header, assignments.chi)
        .expect(200);
    });

    it('returns the same 404 for missing, outside-scope, and non-active templates', async () => {
      const missing = await agents.ha
        .get(`${activePath}/${randomUUID()}`)
        .set(header, assignments.ha)
        .expect(404);
      expect(missing.body).toMatchObject({
        code: 'FORM_TEMPLATE_ACTIVE_NOT_FOUND',
      });
      for (const id of excludedIds) {
        const hidden = await agents.ha
          .get(`${activePath}/${id}`)
          .set(header, assignments.ha)
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      }
    });

    it('validates session, template ID and assignment before returning active template details', async () => {
      const path = `${activePath}/${active.department}`;
      await request(app.getHttpServer())
        .get(path)
        .set(header, assignments.ha)
        .expect(401);
      await agents.ha.get(path).expect(400);
      const invalid = await agents.ha
        .get(`${activePath}/invalid-id`)
        .set(header, assignments.ha)
        .expect(400);
      expect(invalid.body).toMatchObject({ code: 'INVALID_FORM_TEMPLATE_ID' });
      for (const actorId of [assignments.ha, chiEnded]) {
        const denied = await agents.chi
          .get(path)
          .set(header, actorId)
          .expect(403);
        expect(denied.body).toMatchObject({
          code: 'FORM_TEMPLATE_ASSIGNMENT_FORBIDDEN',
        });
      }
    });
  });
});
