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
const accounts = {
  an: '20000000-0000-4000-8000-000000000101',
  ha: '20000000-0000-4000-8000-000000000105',
  chi: '20000000-0000-4000-8000-000000000106',
};
const companyId = '30000000-0000-4000-8000-000000000101';
const haSecondaryAssignmentId = randomUUID();
const otherBranchId = randomUUID();
const fields = [
  { key: 'reason', label: 'Lý do', type: 'TEXTAREA', isRequired: true },
  {
    key: 'priority',
    label: 'Mức ưu tiên',
    type: 'SELECT',
    options: ['Bình thường', 'Khẩn'],
  },
];
const firstName = 'Đề nghị điều chỉnh lương';
const requestsPath = '/requests';
const templatesPath = '/form-templates';

type Account = keyof typeof accounts;
type Agent = ReturnType<typeof request.agent>;
type CreatedTemplate = { data: { id: string } };
type CreatedDraft = { request: { id: string } };

// Run after migrate deploy and seed-provisioning.cjs on a separate local DB.
// npm run test:e2e -- --runInBand --testRegex=request-drafts.local-spec.ts
describe('Request drafts (local e2e)', () => {
  let app: INestApplication<App>;
  let database: DatabaseService;
  const agents: Partial<Record<Account, Agent>> = {};
  const templateIds: string[] = [];
  let companyTemplateId: string;
  let outsideTemplateId: string;
  let inactiveTemplateId: string;

  function agent(account: Account) {
    const session = agents[account];
    if (!session) throw new Error(`Missing session for ${account}`);
    return session;
  }

  async function publishCompanyTemplate(version: number) {
    const response = await agent('an')
      .post(templatesPath)
      .set(assignmentHeader, accounts.an)
      .send({
        code: `REQUEST_${randomUUID().replaceAll('-', '').toUpperCase()}`,
        name: firstName,
        targetOrganizationalUnitId: companyId,
        fields,
      })
      .expect(201);
    const { id } = (response.body as CreatedTemplate).data;
    templateIds.push(id);
    const path = `${templatesPath}/drafts/${id}`;
    for (
      let expectedVersion = 1;
      expectedVersion < version;
      expectedVersion++
    ) {
      await agent('an')
        .put(path)
        .set(assignmentHeader, accounts.an)
        .send({ expectedVersion, name: firstName, fields })
        .expect(200);
    }
    await agent('an')
      .post(`${path}/publish`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: version })
      .expect(200);
    return id;
  }

  function createDraft(
    account: Account,
    formTemplateId: string,
    templateVersion: number | string | boolean,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .post(requestsPath)
      .set(assignmentHeader, assignmentId)
      .send({ formTemplateId, templateVersion });
  }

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
    for (const account of Object.keys(accounts) as Account[]) {
      const session = request.agent(app.getHttpServer());
      await session
        .post('/auth/login')
        .send({ email: `${account}@example.test`, password })
        .expect(200);
      agents[account] = session;
    }

    await database.organizationalUnit.create({
      data: {
        id: otherBranchId,
        name: `Khối khác ${otherBranchId}`,
        type: 'DIVISION',
        parentId: companyId,
      },
    });
    const haPrimary = await database.employeeAssignment.findUniqueOrThrow({
      where: { id: accounts.ha },
      select: { userId: true, positionId: true },
    });
    await database.employeeAssignment.create({
      data: {
        id: haSecondaryAssignmentId,
        ...haPrimary,
        organizationalUnitId: otherBranchId,
        type: 'OFFICIAL',
        isPrimary: false,
        startedAt: new Date(),
      },
    });
    companyTemplateId = await publishCompanyTemplate(3);
    outsideTemplateId = await publishCompanyTemplate(1);
    // Place a published fixture in another branch to test request visibility.
    await database.formTemplate.update({
      where: { id: outsideTemplateId },
      data: { targetOrganizationalUnitId: otherBranchId },
    });
    inactiveTemplateId = await publishCompanyTemplate(1);
    await agent('an')
      .patch(`${templatesPath}/${inactiveTemplateId}/deactivate`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: 1 })
      .expect(200);
  }, 15_000);

  afterAll(async () => {
    if (!app) return;
    try {
      await database.$transaction(async (tx) => {
        const ids = { in: templateIds };
        await tx.request.deleteMany({ where: { formTemplateId: ids } });
        await tx.formTemplateWorkingDraft.deleteMany({
          where: { formTemplateId: ids },
        });
        await tx.auditLog.deleteMany({ where: { formTemplateId: ids } });
        await tx.formField.deleteMany({ where: { formTemplateId: ids } });
        await tx.formTemplateRevision.deleteMany({
          where: { formTemplateId: ids },
        });
        await tx.formTemplate.deleteMany({ where: { id: ids } });
        await tx.employeeAssignment.deleteMany({
          where: { id: haSecondaryAssignmentId },
        });
        await tx.organizationalUnit.deleteMany({
          where: { id: otherBranchId },
        });
      });
      await Promise.all(
        Object.values(agents).map((session) => session.post('/auth/logout')),
      );
    } finally {
      await app.close();
    }
  });

  it('returns 401 without a session', async () => {
    await request(app.getHttpServer())
      .post(requestsPath)
      .set(assignmentHeader, accounts.ha)
      .send({ formTemplateId: companyTemplateId, templateVersion: 3 })
      .expect(401);
  });

  it.each([
    ['chi', accounts.chi],
    ['ha', haSecondaryAssignmentId],
    ['ha', accounts.chi],
    ['chi', accounts.ha],
  ] as const)(
    'returns 403 for %s using assignment %s',
    async (account, assignmentId) => {
      await createDraft(account, companyTemplateId, 3, assignmentId)
        .expect(403)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'REQUEST_CREATE_FORBIDDEN' });
        });
    },
  );

  it.each(['3', true])('rejects %p as a version with 400', async (version) => {
    await createDraft('ha', companyTemplateId, version).expect(400);
  });

  it('returns 404 for templates outside the branch or no longer active', async () => {
    for (const id of [outsideTemplateId, inactiveTemplateId, randomUUID()]) {
      await createDraft('ha', id, 1)
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'ACTIVE_TEMPLATE_NOT_FOUND' });
        });
    }
  });

  it('creates a v3 company-wide draft without an active workflow and preserves its snapshot after v4', async () => {
    const formTemplateId = companyTemplateId;
    expect(await database.workflow.count({ where: { formTemplateId } })).toBe(
      0,
    );
    const created = await createDraft('ha', formTemplateId, 3)
      .expect(201)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          message: 'Đã tạo đơn nháp.',
          request: {
            status: 'DRAFT',
            requesterAssignmentId: accounts.ha,
            formTemplateId,
            templateVersion: 3,
            workflowId: null,
            submittedAt: null,
            formData: {
              template: {
                id: formTemplateId,
                version: 3,
                name: firstName,
                fields: [
                  { key: 'reason', order: 1, isRequired: true },
                  {
                    key: 'priority',
                    order: 2,
                    options: ['Bình thường', 'Khẩn'],
                  },
                ],
              },
              values: {},
            },
          },
        });
      });
    const { id } = (created.body as CreatedDraft).request;
    const original = await database.request.findUniqueOrThrow({
      where: { id },
    });

    const path = `${templatesPath}/manage/${formTemplateId}/working-draft`;
    await agent('an')
      .post(path)
      .set(assignmentHeader, accounts.an)
      .send({ expectedBaseVersion: 3 })
      .expect(201);
    await agent('an')
      .put(path)
      .set(assignmentHeader, accounts.an)
      .send({
        expectedVersion: 3,
        name: 'Đề nghị điều chỉnh lương phiên bản 4',
        fields: [{ key: 'amount', label: 'Mức đề xuất', type: 'NUMBER' }],
      })
      .expect(200);
    await agent('an')
      .post(`${path}/publish`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: 4 })
      .expect(200);

    await createDraft('ha', formTemplateId, 3)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'TEMPLATE_VERSION_CHANGED' });
      });
    expect(await database.request.count({ where: { formTemplateId } })).toBe(1);
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      original,
    );
    await createDraft('ha', formTemplateId, 4)
      .expect(201)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            templateVersion: 4,
            formData: { template: { version: 4, fields: [{ key: 'amount' }] } },
          },
        });
      });
  });
});
