import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';

const assignmentHeader = 'X-Employee-Assignment-Id';
const templatesPath = '/form-templates';
const workflowsPath = '/workflows';
const assignments = {
  an: '20000000-0000-4000-8000-000000000101',
  quang: '20000000-0000-4000-8000-000000000103',
  ha: '20000000-0000-4000-8000-000000000105',
};
const fields = [{ key: 'amount', label: 'Số tiền', type: 'NUMBER' }];
const draftPath = (id: string) => `${templatesPath}/drafts/${id}`;
const workingPath = (id: string) =>
  `${templatesPath}/manage/${id}/working-draft`;

type Account = keyof typeof assignments;
type Agent = ReturnType<typeof request.agent>;
type CreatedResource = { data: { id: string } };
type SubmittedTemplate = { data: { submittedAt: string } };

// Run on a separate local DB after migrate deploy and seed-provisioning.cjs.
// npm run test:e2e -- --runInBand --testRegex=workflow-drafts.local-spec.ts
describe('Workflow drafts (local e2e)', () => {
  let app: INestApplication<App>;
  let database: DatabaseService;
  const agents = {} as Record<Account, Agent>;
  const templateIds: string[] = [];
  let scopedRoleId: string | undefined;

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
    for (const account of Object.keys(assignments) as Account[]) {
      const agent = request.agent(app.getHttpServer());
      await agent
        .post('/auth/login')
        .send({ email: `${account}@example.test`, password })
        .expect(200);
      agents[account] = agent;
    }

    const scopedRole = await database.systemRole.create({
      data: {
        code: 'WORKFLOW_MANAGER',
        name: 'Workflow drafts test manager',
        rolePermissions: {
          create: [
            { permission: { connect: { code: 'WORKFLOW_UPDATE' } } },
            { permission: { connect: { code: 'WORKFLOW_VIEW' } } },
          ],
        },
        roleAssignments: {
          create: [
            {
              employeeAssignmentId: assignments.quang,
              scopeType: 'ORGANIZATIONAL_UNIT',
              validFrom: new Date(),
            },
          ],
        },
      },
    });
    scopedRoleId = scopedRole.id;
  }, 15000);

  afterAll(async () => {
    if (!app) return;
    try {
      await database.$transaction(async (tx) => {
        const ids = { in: templateIds };
        await tx.workflow.deleteMany({ where: { formTemplateId: ids } });
        await tx.formTemplateWorkingDraft.deleteMany({
          where: { formTemplateId: ids },
        });
        await tx.auditLog.deleteMany({ where: { formTemplateId: ids } });
        await tx.formField.deleteMany({ where: { formTemplateId: ids } });
        await tx.formTemplateRevision.deleteMany({
          where: { formTemplateId: ids },
        });
        await tx.formTemplate.deleteMany({ where: { id: ids } });
        if (scopedRoleId) {
          await tx.roleAssignment.deleteMany({
            where: { systemRoleId: scopedRoleId },
          });
          await tx.rolePermission.deleteMany({
            where: { systemRoleId: scopedRoleId },
          });
          await tx.systemRole.delete({ where: { id: scopedRoleId } });
        }
      });
      await Promise.all(
        Object.values(agents).map((agent) => agent.post('/auth/logout')),
      );
    } finally {
      await app.close();
    }
  });

  async function createTemplate(author: 'an' | 'ha' = 'an') {
    const response = await agents[author]
      .post(templatesPath)
      .set(assignmentHeader, assignments[author])
      .send({
        code: `WORKFLOW_${randomUUID().replaceAll('-', '').toUpperCase()}`,
        name: 'Đề nghị mua thiết bị',
        fields,
      })
      .expect(201);
    const { id } = (response.body as CreatedResource).data;
    templateIds.push(id);
    return id;
  }

  function publish(id: string, templateVersion = 1) {
    return agents.an
      .post(`${draftPath(id)}/publish`)
      .set(assignmentHeader, assignments.an)
      .send({ expectedVersion: templateVersion });
  }

  function createWorkflow(
    account: Account,
    formTemplateId: string,
    templateVersion: number,
    assignmentId = assignments[account],
  ) {
    return agents[account]
      .post(workflowsPath)
      .set(assignmentHeader, assignmentId)
      .send({ formTemplateId, templateVersion });
  }

  function listWorkflows(account: Account, formTemplateId: string) {
    return agents[account]
      .get(workflowsPath)
      .query({ formTemplateId })
      .set(assignmentHeader, assignments[account]);
  }

  function getWorkflow(account: Account, workflowId: string) {
    return agents[account]
      .get(`${workflowsPath}/${workflowId}`)
      .set(assignmentHeader, assignments[account]);
  }

  async function publishRevisionThree() {
    const id = await createTemplate();
    for (const expectedVersion of [1, 2]) {
      await agents.an
        .put(draftPath(id))
        .set(assignmentHeader, assignments.an)
        .send({ expectedVersion, name: 'Đề nghị mua thiết bị', fields })
        .expect(200);
    }
    await publish(id, 3).expect(200);
    return id;
  }

  it('lets An create, list, and open two workflows for the same template revision', async () => {
    const id = await publishRevisionThree();

    for (const version of [1, 2]) {
      await createWorkflow('an', id, 3)
        .expect(201)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'WORKFLOW_DRAFT_CREATED',
            data: {
              formTemplateId: id,
              templateVersion: 3,
              version,
              status: 'DRAFT',
            },
          });
        });
    }

    const list = await listWorkflows('an', id).expect(200);
    const { data } = list.body as {
      data: { id: string; version: number; templateVersion: number }[];
    };
    expect(
      data.map(({ templateVersion, version }) => [templateVersion, version]),
    ).toEqual([
      [3, 2],
      [3, 1],
    ]);
    for (const { id: workflowId, version } of data) {
      await getWorkflow('an', workflowId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: {
              id: workflowId,
              templateVersion: 3,
              version,
              status: 'DRAFT',
            },
          });
        });
    }
  });

  it('lets Quang use workflows in the child department and denies the parent company and another assignment', async () => {
    const departmentTemplate = await createTemplate('ha');
    const submitted = await agents.ha
      .post(`${draftPath(departmentTemplate)}/submit`)
      .set(assignmentHeader, assignments.ha)
      .send({ expectedVersion: 1 })
      .expect(200);
    await agents.an
      .post(`${templatesPath}/${departmentTemplate}/review`)
      .set(assignmentHeader, assignments.an)
      .send({
        decision: 'APPROVE',
        expectedVersion: 1,
        expectedSubmittedAt: (submitted.body as SubmittedTemplate).data
          .submittedAt,
      })
      .expect(200);
    const department = await createWorkflow(
      'quang',
      departmentTemplate,
      1,
    ).expect(201);
    const departmentWorkflowId = (department.body as CreatedResource).data.id;
    await listWorkflows('quang', departmentTemplate).expect(200);
    await getWorkflow('quang', departmentWorkflowId).expect(200);
    await listWorkflows('ha', departmentTemplate).expect(403);

    const companyTemplate = await createTemplate();
    await publish(companyTemplate).expect(200);
    const company = await createWorkflow('an', companyTemplate, 1).expect(201);
    const companyWorkflowId = (company.body as CreatedResource).data.id;
    for (const response of [
      listWorkflows('quang', companyTemplate),
      getWorkflow('quang', companyWorkflowId),
    ]) {
      await response.expect(403).expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'MISSING_PERMISSION' });
      });
    }
    await createWorkflow('quang', companyTemplate, 1).expect(403);
    await createWorkflow('quang', companyTemplate, 1, assignments.an).expect(
      403,
    );
    await createWorkflow('ha', departmentTemplate, 1).expect(403);
  });

  it('rejects a stale create request and reads the pinned fields after the template moves from revision 3 to 4', async () => {
    const id = await publishRevisionThree();
    const original = await createWorkflow('an', id, 3).expect(201);
    const oldWorkflowId = (original.body as CreatedResource).data.id;

    const working = workingPath(id);
    await agents.an
      .post(working)
      .set(assignmentHeader, assignments.an)
      .send({ expectedBaseVersion: 3 })
      .expect(201);
    const newFields = [{ key: 'vendor', label: 'Nhà cung cấp', type: 'TEXT' }];
    await agents.an
      .put(working)
      .set(assignmentHeader, assignments.an)
      .send({
        expectedVersion: 3,
        name: 'Đề nghị mua thiết bị phiên bản 4',
        fields: newFields,
      })
      .expect(200);
    await agents.an
      .post(`${working}/publish`)
      .set(assignmentHeader, assignments.an)
      .send({ expectedVersion: 4 })
      .expect(200);

    await createWorkflow('an', id, 3)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
        });
      });
    const next = await createWorkflow('an', id, 4)
      .expect(201)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: { templateVersion: 4, version: 1 },
        });
      });
    const newWorkflowId = (next.body as CreatedResource).data.id;

    await listWorkflows('an', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: [
            { id: newWorkflowId, templateVersion: 4, version: 1 },
            { id: oldWorkflowId, templateVersion: 3, version: 1 },
          ],
        });
      });
    await getWorkflow('an', oldWorkflowId)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: {
            templateVersion: 3,
            templateRevision: { name: 'Đề nghị mua thiết bị', fields },
          },
        });
      });
    await getWorkflow('an', newWorkflowId)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: {
            templateVersion: 4,
            templateRevision: {
              name: 'Đề nghị mua thiết bị phiên bản 4',
              fields: newFields,
            },
          },
        });
      });
  });

  it('returns an empty workflow list and reports read errors correctly', async () => {
    const id = await createTemplate();
    await publish(id).expect(200);

    const guest = request(app.getHttpServer());
    await guest.get(workflowsPath).query({ formTemplateId: id }).expect(401);
    await guest.get(`${workflowsPath}/${randomUUID()}`).expect(401);
    await listWorkflows('an', id).expect(200, { data: [] });
    await listWorkflows('an', 'invalid-id').expect(400);
    await getWorkflow('an', 'invalid-id').expect(400);
    await listWorkflows('an', randomUUID()).expect(404);
    await getWorkflow('an', randomUUID()).expect(404);
  });

  it('rejects missing sessions, invalid input, unknown templates and unpublished templates', async () => {
    const id = await createTemplate();
    await request(app.getHttpServer())
      .post(workflowsPath)
      .set(assignmentHeader, assignments.an)
      .send({ formTemplateId: id, templateVersion: 1 })
      .expect(401);
    await createWorkflow('an', id, 0).expect(400);
    await createWorkflow('an', randomUUID(), 1).expect(404);
    await createWorkflow('an', id, 1).expect(409);
  });

  it('keeps workflow version numbers unique when two requests arrive at once', async () => {
    const id = await createTemplate();
    await publish(id).expect(200);

    const responses = await Promise.all([
      createWorkflow('an', id, 1),
      createWorkflow('an', id, 1),
    ]);
    for (const response of responses) {
      expect([201, 409]).toContain(response.status);
    }
    const created = responses.filter(({ status }) => status === 201).length;
    expect(created).toBeGreaterThan(0);
    const saved = await database.workflow.findMany({
      where: { formTemplateId: id, templateVersion: 1 },
      orderBy: { version: 'asc' },
      select: { version: true },
    });
    expect(saved.map(({ version }) => version)).toEqual(
      created === 1 ? [1] : [1, 2],
    );
  });
});
