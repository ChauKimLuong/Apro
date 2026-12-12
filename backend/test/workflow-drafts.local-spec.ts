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
const managerStep = {
  name: 'Quản lý trực tiếp duyệt',
  mode: 'ALL',
  approverRules: [{ type: 'DIRECT_MANAGER' }],
};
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
        code: 'TEST_WORKFLOW_MANAGER',
        name: 'Workflow drafts test manager',
        rolePermissions: {
          create: [
            { permission: { connect: { code: 'WORKFLOW_UPDATE' } } },
            { permission: { connect: { code: 'WORKFLOW_VIEW' } } },
            { permission: { connect: { code: 'WORKFLOW_MANAGE' } } },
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

  it('provides only active role names and IDs to workflow editors', async () => {
    const path = workflowsPath + '/role-options';
    const result = await agents.quang
      .get(path)
      .set(assignmentHeader, assignments.quang)
      .expect(200);
    expect(result.body).toEqual({
      data: await database.systemRole.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    });
    await agents.ha.get(path).set(assignmentHeader, assignments.ha).expect(403);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      await database.$transaction(async (tx) => {
        const ids = { in: templateIds };
        await tx.auditLog.deleteMany({
          where: { workflow: { formTemplateId: ids } },
        });
        await tx.workflowStep.deleteMany({
          where: { workflow: { formTemplateId: ids } },
        });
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

  function addStep(
    account: Account,
    workflowId: string,
    input: Record<string, unknown> = managerStep,
  ) {
    return agents[account]
      .post(`${workflowsPath}/${workflowId}/steps`)
      .set(assignmentHeader, assignments[account])
      .send(input);
  }

  function updateStep(
    account: Account,
    workflowId: string,
    stepId: string,
    input: Record<string, unknown>,
  ) {
    return agents[account]
      .patch(`${workflowsPath}/${workflowId}/steps/${stepId}`)
      .set(assignmentHeader, assignments[account])
      .send(input);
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
    const departmentStep = await addStep('quang', departmentWorkflowId).expect(
      201,
    );
    await updateStep(
      'quang',
      departmentWorkflowId,
      (departmentStep.body as CreatedResource).data.id,
      {
        name: 'Trưởng phòng duyệt',
      },
    ).expect(200);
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
    await addStep('quang', companyWorkflowId)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'MISSING_PERMISSION' });
      });
    const companyStep = await addStep('an', companyWorkflowId).expect(201);
    await updateStep(
      'quang',
      companyWorkflowId,
      (companyStep.body as CreatedResource).data.id,
      {
        name: 'Sửa ngoài phạm vi',
      },
    )
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'MISSING_PERMISSION' });
      });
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
    await addStep('an', oldWorkflowId).expect(201);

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
    await activateWorkflow('an', oldWorkflowId)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
        });
      });
    await addStep('an', newWorkflowId).expect(201);
    await activateWorkflow('an', newWorkflowId).expect(200);

    await listWorkflows('an', id)
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          template: { version: 4, status: 'ACTIVE' },
          data: [
            { id: newWorkflowId, templateVersion: 4, version: 1 },
            { id: oldWorkflowId, templateVersion: 3, version: 1 },
          ],
        });
      });
    await getWorkflow('an', oldWorkflowId)
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: {
            templateVersion: 3,
            templateRevision: {
              name: 'Đề nghị mua thiết bị',
              template: { version: 4, status: 'ACTIVE' },
              fields,
            },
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
    await listWorkflows('an', id).expect(200, {
      data: [],
      template: { version: 1, status: 'ACTIVE' },
    });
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

  async function createCompanyWorkflow() {
    const id = await createTemplate();
    await publish(id).expect(200);
    const response = await createWorkflow('an', id, 1).expect(201);
    return (response.body as CreatedResource).data.id;
  }

  function activateWorkflow(account: Account, id: string) {
    return agents[account]
      .patch(`${workflowsPath}/${id}/activate`)
      .set(assignmentHeader, assignments[account]);
  }

  function copyActiveWorkflow(account: Account, id: string) {
    return agents[account]
      .post(`${workflowsPath}/${id}/drafts`)
      .set(assignmentHeader, assignments[account]);
  }

  describe('copying an active workflow', () => {
    it('copies all step configuration to the next draft and keeps the active version available', async () => {
      const firstId = await createCompanyWorkflow();
      const first = await database.workflow.findUniqueOrThrow({
        where: { id: firstId },
      });
      await addStep('an', firstId).expect(201);
      const cfo = await addStep('an', firstId, {
        ...managerStep,
        name: 'CFO duyệt',
        approverRules: [
          {
            type: 'POSITION',
            positionId: '40000000-0000-4000-8000-000000000102',
          },
        ],
      }).expect(201);
      const cfoId = (cfo.body as CreatedResource).data.id;
      await agents.an
        .put(`${workflowsPath}/${firstId}/steps/${cfoId}/conditions`)
        .set(assignmentHeader, assignments.an)
        .send({
          conditionMode: 'ANY',
          conditions: [
            { fieldKey: 'amount', operator: 'GTE', value: 20000000 },
          ],
        })
        .expect(200);
      await database.workflowStep.update({
        where: { id: cfoId },
        data: {
          slaMinutes: 120,
          remindBeforeMinutes: 30,
          escalationAssignmentId: assignments.an,
        },
      });
      await activateWorkflow('an', firstId).expect(200);
      await createWorkflow('an', first.formTemplateId, 1).expect(201);
      await copyActiveWorkflow('quang', firstId).expect(403);

      const copied = await copyActiveWorkflow('an', firstId)
        .expect(201)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'WORKFLOW_EDIT_DRAFT_CREATED',
            data: {
              formTemplateId: first.formTemplateId,
              templateVersion: 1,
              version: 3,
              status: 'DRAFT',
            },
          });
        });
      const draftId = (copied.body as CreatedResource).data.id;
      const readSteps = (workflowId: string) =>
        database.workflowStep.findMany({
          where: { workflowId },
          orderBy: { stepIndex: 'asc' },
        });
      const original = await readSteps(firstId);
      const draft = await readSteps(draftId);
      expect(draft).toHaveLength(2);
      for (const [index, step] of draft.entries()) {
        expect(step.id).not.toBe(original[index].id);
        expect(step).toEqual({
          ...original[index],
          id: step.id,
          workflowId: draftId,
        });
      }
      await updateStep('an', draftId, draft[1].id, {
        name: 'CFO rà chi phí',
      }).expect(200);
      expect(await readSteps(firstId)).toEqual(original);
      expect(
        await database.workflow.findUniqueOrThrow({
          where: { id: firstId },
          select: { status: true },
        }),
      ).toEqual({ status: 'ACTIVE' });

      await activateWorkflow('an', draftId).expect(200);
      expect(
        await database.workflow.findUniqueOrThrow({
          where: { id: firstId },
          select: { status: true },
        }),
      ).toEqual({ status: 'INACTIVE' });
    });

    it('rejects copying a workflow that has not been activated', async () => {
      const workflowId = await createCompanyWorkflow();
      await addStep('an', workflowId).expect(201);
      await copyActiveWorkflow('an', workflowId)
        .expect(409)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'WORKFLOW_SOURCE_NOT_ACTIVE' });
        });
      await copyActiveWorkflow('an', randomUUID()).expect(404);
    });
  });

  describe('workflow activation', () => {
    it('requires valid steps and activates one workflow per template, with idempotent audit logs', async () => {
      const firstId = await createCompanyWorkflow();
      const first = await database.workflow.findUniqueOrThrow({
        where: { id: firstId },
      });
      await activateWorkflow('an', firstId)
        .expect(409)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'WORKFLOW_EMPTY' });
        });

      await addStep('an', firstId).expect(201);
      await activateWorkflow('quang', firstId).expect(403);
      await activateWorkflow('an', firstId).expect(200);
      await activateWorkflow('an', firstId).expect(200);
      expect(
        await database.auditLog.count({ where: { workflowId: firstId } }),
      ).toBe(1);

      const second = await createWorkflow('an', first.formTemplateId, 1).expect(
        201,
      );
      const secondId = (second.body as CreatedResource).data.id;
      await addStep('an', secondId).expect(201);
      const cfo = await addStep('an', secondId, {
        ...managerStep,
        name: 'CFO duyệt',
        approverRules: [
          {
            type: 'POSITION',
            positionId: '40000000-0000-4000-8000-000000000102',
          },
        ],
      }).expect(201);
      const cfoId = (cfo.body as CreatedResource).data.id;
      await agents.an
        .put(`${workflowsPath}/${secondId}/steps/${cfoId}/conditions`)
        .set(assignmentHeader, assignments.an)
        .send({
          conditionMode: 'ALL',
          conditions: [
            { fieldKey: 'amount', operator: 'GTE', value: 20000000 },
          ],
        })
        .expect(200);
      await activateWorkflow('an', secondId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: { id: secondId, status: 'ACTIVE' },
          });
        });

      expect(
        await database.workflow.findMany({
          where: { formTemplateId: first.formTemplateId },
          orderBy: { version: 'asc' },
          select: { id: true, status: true },
        }),
      ).toEqual([
        { id: firstId, status: 'INACTIVE' },
        { id: secondId, status: 'ACTIVE' },
      ]);
      const audit = await database.auditLog.findMany({
        where: {
          workflowId: { in: [firstId, secondId] },
          eventType: 'WORKFLOW_STATUS_CHANGED',
        },
        select: { workflowId: true, actorAssignmentId: true, details: true },
      });
      expect(audit).toHaveLength(3);
      const changedStatus = (id: string, status: 'ACTIVE' | 'INACTIVE') =>
        audit.find(
          (entry) =>
            entry.workflowId === id &&
            typeof entry.details === 'object' &&
            entry.details !== null &&
            'status' in entry.details &&
            entry.details.status === status,
        );
      expect(changedStatus(firstId, 'INACTIVE')).toMatchObject({
        actorAssignmentId: assignments.an,
        details: { previousStatus: 'ACTIVE', status: 'INACTIVE' },
      });
      expect(changedStatus(secondId, 'ACTIVE')).toMatchObject({
        actorAssignmentId: assignments.an,
        details: { previousStatus: 'DRAFT', status: 'ACTIVE' },
      });
      await addStep('an', secondId).expect(409);
    });

    it('rejects activation of an old form revision and replaces an old active workflow when switching revisions', async () => {
      const firstId = await createCompanyWorkflow();
      await addStep('an', firstId).expect(201);
      await activateWorkflow('an', firstId).expect(200);
      const first = await database.workflow.findUniqueOrThrow({
        where: { id: firstId },
      });
      const path = workingPath(first.formTemplateId);
      await agents.an
        .post(path)
        .set(assignmentHeader, assignments.an)
        .send({ expectedBaseVersion: 1 })
        .expect(201);
      await agents.an
        .put(path)
        .set(assignmentHeader, assignments.an)
        .send({ expectedVersion: 1, name: 'Biểu mẫu mới', fields })
        .expect(200);
      await agents.an
        .post(`${path}/publish`)
        .set(assignmentHeader, assignments.an)
        .send({ expectedVersion: 2 })
        .expect(200);
      await activateWorkflow('an', firstId)
        .expect(409)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
          });
        });

      await copyActiveWorkflow('an', firstId)
        .expect(409)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
          });
        });
      const next = await createWorkflow('an', first.formTemplateId, 2).expect(
        201,
      );
      const nextId = (next.body as CreatedResource).data.id;
      await addStep('an', nextId).expect(201);
      await activateWorkflow('an', nextId).expect(200);
      const active = await database.workflow.findMany({
        where: { formTemplateId: first.formTemplateId, status: 'ACTIVE' },
        select: { id: true, templateVersion: true },
      });
      expect(active).toEqual([{ id: nextId, templateVersion: 2 }]);
    });

    it('keeps one active workflow when two versions are activated concurrently', async () => {
      const firstId = await createCompanyWorkflow();
      const first = await database.workflow.findUniqueOrThrow({
        where: { id: firstId },
      });
      const next = await createWorkflow('an', first.formTemplateId, 1).expect(
        201,
      );
      const nextId = (next.body as CreatedResource).data.id;
      await addStep('an', firstId).expect(201);
      await addStep('an', nextId).expect(201);
      const replies = await Promise.all([
        activateWorkflow('an', firstId),
        activateWorkflow('an', nextId),
      ]);
      expect(replies.some(({ status }) => status === 200)).toBe(true);
      for (const { status } of replies) expect([200, 409]).toContain(status);
      expect(
        await database.workflow.count({
          where: { formTemplateId: first.formTemplateId, status: 'ACTIVE' },
        }),
      ).toBe(1);
    });
  });

  describe('workflow steps', () => {
    it('stores typed conditions on the pinned revision and keeps the first step unconditional', async () => {
      const workflowId = await createCompanyWorkflow();
      const first = await addStep('an', workflowId).expect(201);
      const second = await addStep('an', workflowId, {
        ...managerStep,
        name: 'CFO duyệt',
      }).expect(201);
      const firstId = (first.body as CreatedResource).data.id;
      const secondId = (second.body as CreatedResource).data.id;
      const savedWorkflow = await database.workflow.findUniqueOrThrow({
        where: { id: workflowId },
      });
      const currentDraft = workingPath(savedWorkflow.formTemplateId);
      await agents.an
        .post(currentDraft)
        .set(assignmentHeader, assignments.an)
        .send({ expectedBaseVersion: 1 })
        .expect(201);
      await agents.an
        .put(currentDraft)
        .set(assignmentHeader, assignments.an)
        .send({
          expectedVersion: 1,
          name: 'Bản 2',
          fields: [{ key: 'vendor', type: 'TEXT', label: 'Nhà cung cấp' }],
        })
        .expect(200);
      await agents.an
        .post(`${currentDraft}/publish`)
        .set(assignmentHeader, assignments.an)
        .send({ expectedVersion: 2 })
        .expect(200);

      const change = (
        stepId: string,
        conditions: unknown,
        account: Account = 'an',
      ) =>
        agents[account]
          .put(`${workflowsPath}/${workflowId}/steps/${stepId}/conditions`)
          .set(assignmentHeader, assignments[account])
          .send({ conditionMode: 'ALL', conditions });

      const conditions = [
        { fieldKey: 'amount', operator: 'GTE', value: 20000000 },
      ];
      await change(firstId, conditions).expect(400);
      await change(secondId, conditions, 'quang').expect(403);
      await change(secondId, [
        { fieldKey: 'amount', operator: 'GTE', value: '20000000' },
      ]).expect(400);
      await change(secondId, [
        { fieldKey: 'vendor', operator: 'EQ', value: 'A' },
      ]).expect(400);
      await change(secondId, conditions)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: { conditions, conditionMode: 'ALL' },
          });
        });
      await getWorkflow('an', workflowId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: {
              templateVersion: 1,
              steps: [
                { id: firstId, conditions: null },
                { id: secondId, conditions },
              ],
            },
          });
        });
      await agents.an
        .patch(`${workflowsPath}/${workflowId}/steps/order`)
        .set(assignmentHeader, assignments.an)
        .send({
          expectedStepIds: [firstId, secondId],
          stepIds: [secondId, firstId],
        })
        .expect(409);
      await agents.an
        .delete(`${workflowsPath}/${workflowId}/steps/${firstId}`)
        .set(assignmentHeader, assignments.an)
        .expect(409);

      await change(secondId, null)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ data: { conditions: null } });
        });
    });

    it('accepts manager level, position and role selectors and rejects unknown or ambiguous references', async () => {
      const workflowId = await createCompanyWorkflow();
      const approach = [
        { type: 'MANAGER_LEVEL', level: 2 },
        {
          type: 'POSITION',
          positionId: '40000000-0000-4000-8000-000000000102',
        },
        { type: 'ROLE', roleId: scopedRoleId },
      ];
      const created = await addStep('an', workflowId, {
        ...managerStep,
        approverRules: approach,
      })
        .expect(201)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ data: { approverRules: approach } });
        });
      const stepId = (created.body as CreatedResource).data.id;
      await updateStep('an', workflowId, stepId, {
        approverRules: [{ type: 'ROLE', roleId: randomUUID() }],
      })
        .expect(400)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'INVALID_WORKFLOW_APPROVER_REFERENCE',
          });
        });
      await updateStep('an', workflowId, stepId, {
        approverRules: [{ type: 'POSITION', positionId: randomUUID() }],
      }).expect(400);
      await updateStep('an', workflowId, stepId, {
        approverRules: [
          { type: 'MANAGER_LEVEL', level: 2, roleId: scopedRoleId },
        ],
      }).expect(400);
      await updateStep('an', workflowId, stepId, {
        approverRules: [{ type: 'MANAGER_LEVEL', level: 0 }],
      }).expect(400);
      await updateStep('an', workflowId, stepId, {
        approverRules: [{ type: 'MANAGER_LEVEL', level: 3 }],
      })
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: { approverRules: [{ type: 'MANAGER_LEVEL', level: 3 }] },
          });
        });
    });

    it('reorders every step atomically, rejects stale order, and compacts the list after delete', async () => {
      const workflowId = await createCompanyWorkflow();
      const ids: string[] = [];
      for (const name of [
        'Xác nhận nhu cầu',
        'Kiểm tra chi phí',
        'Duyệt cuối',
      ]) {
        const created = await addStep('an', workflowId, {
          ...managerStep,
          name,
        }).expect(201);
        ids.push((created.body as CreatedResource).data.id);
      }
      const [first, second, third] = ids;
      const order = [third, first, second];
      const reorder = () =>
        agents.an
          .patch(`${workflowsPath}/${workflowId}/steps/order`)
          .set(assignmentHeader, assignments.an)
          .send({ expectedStepIds: ids, stepIds: order });
      await reorder()
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: order.map((id, index) => ({ id, stepIndex: index + 1 })),
          });
        });
      await reorder().expect(409);
      await agents.quang
        .delete(`${workflowsPath}/${workflowId}/steps/${first}`)
        .set(assignmentHeader, assignments.quang)
        .expect(403);
      await agents.an
        .delete(`${workflowsPath}/${workflowId}/steps/${first}`)
        .set(assignmentHeader, assignments.an)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: [
              { id: third, stepIndex: 1 },
              { id: second, stepIndex: 2 },
            ],
          });
        });
      await agents.an
        .delete(`${workflowsPath}/${workflowId}/steps/${first}`)
        .set(assignmentHeader, assignments.an)
        .expect(404);
    });

    it('updates only the submitted fields of step 2 and preserves workflow and step order', async () => {
      const workflowId = await createCompanyWorkflow();
      const first = await addStep('an', workflowId).expect(201);
      const second = await addStep('an', workflowId, {
        ...managerStep,
        name: 'Kế toán duyệt',
      }).expect(201);
      const firstId = (first.body as CreatedResource).data.id;
      const secondId = (second.body as CreatedResource).data.id;

      await updateStep('an', workflowId, secondId, {
        name: '  CFO duyệt chi phí  ',
      })
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'WORKFLOW_STEP_UPDATED',
            data: {
              id: secondId,
              workflowId,
              stepIndex: 2,
              name: 'CFO duyệt chi phí',
              mode: 'ALL',
              approverRules: managerStep.approverRules,
            },
          });
        });

      const approverRules = [
        { type: 'ASSIGNMENT', assignmentId: assignments.ha },
      ];
      await updateStep('an', workflowId, secondId, {
        mode: 'ANY',
        approverRules,
      })
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: {
              id: secondId,
              stepIndex: 2,
              name: 'CFO duyệt chi phí',
              mode: 'ANY',
              approverRules,
            },
          });
        });

      await getWorkflow('an', workflowId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: {
              steps: [
                { id: firstId, stepIndex: 1, ...managerStep },
                {
                  id: secondId,
                  stepIndex: 2,
                  name: 'CFO duyệt chi phí',
                  mode: 'ANY',
                  approverRules,
                },
              ],
            },
          });
        });
    });

    it('rejects an empty patch, null, or a step belonging to another workflow', async () => {
      const workflowId = await createCompanyWorkflow();
      const otherWorkflowId = await createCompanyWorkflow();
      const created = await addStep('an', workflowId).expect(201);
      const stepId = (created.body as CreatedResource).data.id;

      await updateStep('an', workflowId, stepId, {})
        .expect(400)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'WORKFLOW_STEP_NO_CHANGES' });
        });
      for (const field of ['name', 'mode', 'approverRules']) {
        await updateStep('an', workflowId, stepId, { [field]: null }).expect(
          400,
        );
      }
      await updateStep('an', workflowId, stepId, { stepIndex: 3 }).expect(400);
      await updateStep('an', otherWorkflowId, stepId, { name: 'Sửa nhầm bước' })
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'WORKFLOW_STEP_NOT_FOUND' });
        });
      expect(
        await database.workflowStep.findUniqueOrThrow({
          where: { id: stepId },
        }),
      ).toMatchObject({ ...managerStep, stepIndex: 1 });
    });

    it('appends two steps per workflow and returns them in order from the detail API', async () => {
      const workflowId = await createCompanyWorkflow();
      await getWorkflow('an', workflowId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ data: { steps: [] } });
        });

      const first = await addStep('an', workflowId, {
        ...managerStep,
        name: '  Quản lý trực tiếp duyệt  ',
      }).expect(201);
      expect(first.body).toMatchObject({
        code: 'WORKFLOW_STEP_CREATED',
        data: {
          ...managerStep,
          workflowId,
          stepIndex: 1,
          conditionMode: 'ALL',
          conditions: null,
        },
      });

      const secondStep = {
        name: 'Kế toán duyệt',
        mode: 'ANY',
        approverRules: [{ type: 'ASSIGNMENT', assignmentId: assignments.ha }],
      };
      const second = await addStep('an', workflowId, secondStep).expect(201);
      expect(second.body).toMatchObject({
        data: { ...secondStep, workflowId, stepIndex: 2 },
      });

      await getWorkflow('an', workflowId)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: {
              steps: [
                {
                  id: (first.body as CreatedResource).data.id,
                  ...managerStep,
                  stepIndex: 1,
                },
                {
                  id: (second.body as CreatedResource).data.id,
                  ...secondStep,
                  stepIndex: 2,
                },
              ],
            },
          });
        });
    });

    it('rejects an expired assignee and ambiguous or repeated approver rules', async () => {
      const workflowId = await createCompanyWorkflow();
      const assignment = await database.employeeAssignment.findUniqueOrThrow({
        where: { id: assignments.ha },
        select: { userId: true, organizationalUnitId: true, positionId: true },
      });
      const expired = await database.employeeAssignment.create({
        data: {
          ...assignment,
          type: 'CONCURRENT',
          startedAt: new Date('2024-01-01T00:00:00Z'),
          endedAt: new Date('2024-02-01T00:00:00Z'),
        },
        select: { id: true },
      });
      try {
        const expiredRules = [{ type: 'ASSIGNMENT', assignmentId: expired.id }];
        const editingWorkflowId = await createCompanyWorkflow();
        const existing = await addStep('an', editingWorkflowId).expect(201);
        const existingStepId = (existing.body as CreatedResource).data.id;
        await updateStep('an', editingWorkflowId, existingStepId, {
          approverRules: expiredRules,
        })
          .expect(400)
          .expect(({ body }: { body: unknown }) => {
            expect(body).toMatchObject({
              code: 'INVALID_WORKFLOW_APPROVER_ASSIGNMENT',
            });
          });
        await addStep('an', workflowId, {
          ...managerStep,
          approverRules: expiredRules,
        })
          .expect(400)
          .expect(({ body }: { body: unknown }) => {
            expect(body).toMatchObject({
              code: 'INVALID_WORKFLOW_APPROVER_ASSIGNMENT',
            });
          });
      } finally {
        await database.employeeAssignment.delete({ where: { id: expired.id } });
      }

      await addStep('an', workflowId, {
        ...managerStep,
        approverRules: [{ type: 'ASSIGNMENT' }],
      }).expect(400);
      await addStep('an', workflowId, {
        ...managerStep,
        approverRules: [
          { type: 'DIRECT_MANAGER', assignmentId: assignments.ha },
        ],
      })
        .expect(400)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'INVALID_WORKFLOW_APPROVER_RULE',
          });
        });
      await addStep('an', workflowId, {
        ...managerStep,
        approverRules: [
          managerStep.approverRules[0],
          managerStep.approverRules[0],
        ],
      })
        .expect(400)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'DUPLICATE_WORKFLOW_APPROVER_RULE',
          });
        });
      expect(await database.workflowStep.count({ where: { workflowId } })).toBe(
        0,
      );
    });

    it('rejects edits after a workflow leaves draft status', async () => {
      const workflowId = await createCompanyWorkflow();
      const created = await addStep('an', workflowId).expect(201);
      const stepId = (created.body as CreatedResource).data.id;
      for (const status of ['ACTIVE', 'INACTIVE'] as const) {
        await database.workflow.update({
          where: { id: workflowId },
          data: { status },
        });
        await updateStep('an', workflowId, stepId, {
          name: 'Sửa sau kích hoạt',
        })
          .expect(409)
          .expect(({ body }: { body: unknown }) => {
            expect(body).toMatchObject({ code: 'WORKFLOW_NOT_DRAFT' });
          });
        await addStep('an', workflowId)
          .expect(409)
          .expect(({ body }: { body: unknown }) => {
            expect(body).toMatchObject({ code: 'WORKFLOW_NOT_DRAFT' });
          });
      }
      expect(await database.workflowStep.count({ where: { workflowId } })).toBe(
        1,
      );
    });

    it('keeps step indexes consecutive when two requests append at once', async () => {
      const workflowId = await createCompanyWorkflow();
      const responses = await Promise.all([
        addStep('an', workflowId),
        addStep('an', workflowId, { ...managerStep, name: 'Xác nhận chi phí' }),
      ]);
      for (const response of responses) {
        expect([201, 409]).toContain(response.status);
      }
      const created = responses.filter(({ status }) => status === 201).length;
      expect(created).toBeGreaterThan(0);
      const steps = await database.workflowStep.findMany({
        where: { workflowId },
        orderBy: { stepIndex: 'asc' },
        select: { stepIndex: true },
      });
      expect(steps.map(({ stepIndex }) => stepIndex)).toEqual(
        created === 1 ? [1] : [1, 2],
      );
    });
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
