import { expect } from '@jest/globals';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';
import { ApprovalDeadlinesService } from '../src/workflow-execution/approval-deadlines.service';
import { WorkflowExecutionService } from '../src/workflow-execution/workflow-execution.service';
import type { ApproverRule } from '../src/workflows/workflow-approvers';

const assignmentHeader = 'X-Employee-Assignment-Id';
const accounts = {
  an: '20000000-0000-4000-8000-000000000101',
  minh: '20000000-0000-4000-8000-000000000107',
  ha: '20000000-0000-4000-8000-000000000105',
  chi: '20000000-0000-4000-8000-000000000106',
  dung: '20000000-0000-4000-8000-000000000104',
  binh: '20000000-0000-4000-8000-000000000102',
  quang: '20000000-0000-4000-8000-000000000103',
};
const companyId = '30000000-0000-4000-8000-000000000101';
const dungAssignmentId = accounts.dung;
const quangAssignmentId = accounts.quang;
const binhAssignmentId = '20000000-0000-4000-8000-000000000102';
const cfoPositionId = '40000000-0000-4000-8000-000000000102';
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
const editableFields = [
  ...fields,
  { key: 'subject', label: 'Tiêu đề', type: 'TEXT' },
  { key: 'amount', label: 'Số tiền', type: 'NUMBER', isRequired: true },
  {
    key: 'has_attachment',
    label: 'Có đính kèm',
    type: 'CHECKBOX',
    isRequired: true,
  },
  { key: 'effective_date', label: 'Ngày hiệu lực', type: 'DATE' },
];
const firstName = 'Đề nghị điều chỉnh lương'.toLocaleUpperCase('vi-VN');
const requestsPath = '/requests';
const templatesPath = '/form-templates';
const workflowsPath = '/workflows';
const approvalTasksPath = '/approval-tasks';
const inboxPath = `${approvalTasksPath}/inbox`;
const readyValues = {
  reason: 'Điều chỉnh theo kỳ đánh giá',
  amount: 0,
  has_attachment: false,
};

type Account = keyof typeof accounts;
type Agent = ReturnType<typeof request.agent>;
type CreatedTemplate = { data: { id: string } };
type DraftResponse = { request: { id: string; draftVersion: number } };

function readBinary(
  response: request.Response,
  callback: (error: Error | null, body?: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.once('end', () => callback(null, Buffer.concat(chunks)));
  response.once('error', callback);
}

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
  let editableTemplateId: string;

  function agent(account: Account) {
    const session = agents[account];
    if (!session) throw new Error(`Missing session for ${account}`);
    return session;
  }

  async function publishCompanyTemplate(
    version: number,
    templateFields: typeof editableFields = fields,
    leaveDaysConfig?: {
      startFieldKey: string;
      endFieldKey: string;
      method: string;
    },
  ) {
    const response = await agent('an')
      .post(templatesPath)
      .set(assignmentHeader, accounts.an)
      .send({
        code: `REQUEST_${randomUUID().replaceAll('-', '').toUpperCase()}`,
        name: firstName.toLocaleLowerCase('vi-VN'),
        targetOrganizationalUnitId: companyId,
        fields: templateFields,
        leaveDaysConfig,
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
        .send({ expectedVersion, name: firstName, fields: templateFields })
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

  async function openEditableDraft() {
    const response = await createDraft('ha', editableTemplateId, 1).expect(201);
    return (response.body as DraftResponse).request;
  }

  function saveDraft(
    id: string,
    expectedDraftVersion: number,
    values: Record<string, unknown>,
    actorAssignmentId = accounts.ha,
  ) {
    return agent('ha')
      .patch(`${requestsPath}/${id}/draft`)
      .set(assignmentHeader, actorAssignmentId)
      .send({ expectedDraftVersion, values });
  }

  function listDrafts(account: Account, assignmentId = accounts[account]) {
    return agent(account)
      .get(`${requestsPath}/drafts`)
      .set(assignmentHeader, assignmentId);
  }

  function getDetail(id: string) {
    return agent('ha')
      .get(`${requestsPath}/${id}/detail`)
      .set(assignmentHeader, accounts.ha)
      .expect('Cache-Control', 'no-store')
      .expect(200);
  }

  function getDraft(
    account: Account,
    id: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get(`${requestsPath}/${id}/draft`)
      .set(assignmentHeader, assignmentId);
  }

  function listSubmitted(account: Account, assignmentId = accounts[account]) {
    return agent(account)
      .get(`${requestsPath}/submitted`)
      .set(assignmentHeader, assignmentId);
  }

  function getSubmitted(
    account: Account,
    id: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get(`${requestsPath}/${id}/submitted`)
      .set(assignmentHeader, assignmentId);
  }

  function getProgress(
    account: Account,
    id: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get(`${requestsPath}/${id}/progress`)
      .set(assignmentHeader, assignmentId);
  }

  function getRequestAuditLogs(
    account: Account,
    requestId: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get(`${requestsPath}/${requestId}/audit-logs`)
      .set(assignmentHeader, assignmentId);
  }

  function submitDraft(
    account: Account,
    id: string,
    expectedDraftVersion: number,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .post(`${requestsPath}/${id}/submit`)
      .set(assignmentHeader, assignmentId)
      .send({ expectedDraftVersion });
  }

  function cancelRequest(
    account: Account,
    id: string,
    expectedStatus: 'DRAFT' | 'PENDING',
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .patch(`${requestsPath}/${id}/cancel`)
      .set(assignmentHeader, assignmentId)
      .send({ expectedStatus });
  }

  function getApprovalTask(
    account: Account,
    taskId: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get(`${approvalTasksPath}/${taskId}`)
      .set(assignmentHeader, assignmentId);
  }

  function approveTask(
    account: Account,
    taskId: string,
    body: Record<string, unknown> = {},
  ) {
    return agent(account)
      .post(`${approvalTasksPath}/${taskId}/approve`)
      .set(assignmentHeader, accounts[account])
      .send(body);
  }

  function findTask(requestId: string, account: Account) {
    return database.approvalTask.findFirstOrThrow({
      where: { requestId, assigneeAssignmentId: accounts[account] },
    });
  }

  function rejectTask(
    account: Account,
    taskId: string,
    body: Record<string, unknown>,
  ) {
    return agent(account)
      .post(`${approvalTasksPath}/${taskId}/reject`)
      .set(assignmentHeader, accounts[account])
      .send(body);
  }

  function listResultNotifications(requestId: string) {
    return database.notification.findMany({
      where: { requestId, approvalTaskId: null },
    });
  }

  function listDeadlineNotifications(approvalTaskId: string) {
    return database.notification.findMany({
      where: {
        approvalTaskId,
        type: { in: ['APPROVAL_REMINDER', 'APPROVAL_OVERDUE'] },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  function listNotifications(
    account: Account,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .get('/notifications')
      .set(assignmentHeader, assignmentId);
  }

  function markNotificationRead(
    account: Account,
    notificationId: string,
    assignmentId = accounts[account],
  ) {
    return agent(account)
      .patch(`/notifications/${notificationId}/read`)
      .set(assignmentHeader, assignmentId);
  }

  async function activateWorkflow(
    formTemplateId: string,
    templateVersion: number,
    steps: Array<{
      name: string;
      mode: 'ALL' | 'ANY';
      approverRules: ApproverRule[];
      sla?: {
        slaMinutes: number;
        remindBeforeMinutes?: number;
        escalationAssignmentId?: string;
      };
      conditionConfig?: {
        conditionMode: 'ALL' | 'ANY';
        conditions: Array<{
          fieldKey: string;
          operator: string;
          value: unknown;
        }>;
      };
    }> = [
      {
        name: 'Quản lý trực tiếp duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
    ],
  ) {
    const response = await agent('an')
      .post(workflowsPath)
      .set(assignmentHeader, accounts.an)
      .send({ formTemplateId, templateVersion })
      .expect(201);
    const { id } = (response.body as CreatedTemplate).data;
    for (const { conditionConfig, ...step } of steps) {
      const added = await agent('an')
        .post(`${workflowsPath}/${id}/steps`)
        .set(assignmentHeader, accounts.an)
        .send(step)
        .expect(201);
      if (conditionConfig) {
        const stepId = (added.body as CreatedTemplate).data.id;
        await agent('an')
          .put(`${workflowsPath}/${id}/steps/${stepId}/conditions`)
          .set(assignmentHeader, accounts.an)
          .send(conditionConfig)
          .expect(200);
      }
    }
    await agent('an')
      .patch(`${workflowsPath}/${id}/activate`)
      .set(assignmentHeader, accounts.an)
      .expect(200);
    return id;
  }

  async function openReadyDraft(formTemplateId: string, templateVersion = 1) {
    const response = await createDraft(
      'ha',
      formTemplateId,
      templateVersion,
    ).expect(201);
    const { id, draftVersion } = (response.body as DraftResponse).request;
    const saved = await saveDraft(id, draftVersion, readyValues).expect(200);
    return (saved.body as DraftResponse).request;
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
    editableTemplateId = await publishCompanyTemplate(1, editableFields);
    await agent('an')
      .patch(`${templatesPath}/${inactiveTemplateId}/deactivate`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: 1 })
      .expect(200);
  }, 15_000);

  const delegationIds: string[] = [];
  afterAll(async () => {
    if (!app) return;
    try {
      await database.$transaction(async (tx) => {
        const ids = { in: templateIds };
        await tx.notification.deleteMany({
          where: { request: { formTemplateId: ids } },
        });
        await tx.auditLog.deleteMany({
          where: {
            OR: [
              { formTemplateId: ids },
              { workflow: { formTemplateId: ids } },
              { request: { formTemplateId: ids } },
            ],
          },
        });
        await tx.approvalTask.deleteMany({
          where: { stepRun: { request: { formTemplateId: ids } } },
        });
        await tx.approvalDelegation.deleteMany({
          where: { id: { in: delegationIds } },
        });
        await tx.workflowStepRun.deleteMany({
          where: { request: { formTemplateId: ids } },
        });
        await tx.submissionAttachment.deleteMany({
          where: { submission: { request: { formTemplateId: ids } } },
        });
        const attachments = await tx.requestAttachment.findMany({
          where: { request: { formTemplateId: ids } },
          select: { checksum: true },
        });
        await tx.requestAttachment.deleteMany({
          where: { request: { formTemplateId: ids } },
        });
        await tx.attachmentBlob.deleteMany({
          where: {
            checksum: { in: attachments.map((a) => a.checksum) },
            attachments: { none: {} },
          },
        });
        await tx.request.deleteMany({ where: { formTemplateId: ids } });
        await tx.workflowStep.deleteMany({
          where: { workflow: { formTemplateId: ids } },
        });
        await tx.workflow.deleteMany({ where: { formTemplateId: ids } });
        await tx.formTemplateWorkingDraft.deleteMany({
          where: { formTemplateId: ids },
        });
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

  it('requires a session and an active assignment owned by the notification reader', async () => {
    await request(app.getHttpServer())
      .get('/notifications')
      .set(assignmentHeader, accounts.ha)
      .expect(401);
    for (const call of [
      agent('ha').get('/notifications'),
      listNotifications('ha', 'khong-hop-le'),
    ]) {
      await call.expect(400).expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'ASSIGNMENT_CONTEXT_REQUIRED' });
      });
    }

    await listNotifications('chi', accounts.dung)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'NOTIFICATION_ASSIGNMENT_UNAVAILABLE',
        });
      });
    await database.employeeAssignment.update({
      where: { id: haSecondaryAssignmentId },
      data: { endedAt: new Date() },
    });
    try {
      await listNotifications('ha', haSecondaryAssignmentId).expect(403);
    } finally {
      await database.employeeAssignment.update({
        where: { id: haSecondaryAssignmentId },
        data: { endedAt: null },
      });
    }
  });

  it('lists the selected assignment notifications newest first and preserves readAt on repeated reads', async () => {
    const current = await listNotifications('ha').expect(200);
    const { unreadCount } = current.body as { unreadCount: number };
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const first = await openReadyDraft(formTemplateId);
    await submitDraft('ha', first.id, first.draftVersion).expect(200);
    await approveTask('dung', (await findTask(first.id, 'dung')).id).expect(
      200,
    );
    const [firstNotice] = await listResultNotifications(first.id);
    const readAt = new Date();
    await database.notification.update({
      where: { id: firstNotice.id },
      data: { readAt },
    });

    const second = await openReadyDraft(formTemplateId);
    await submitDraft('ha', second.id, second.draftVersion).expect(200);
    const secondTask = await findTask(second.id, 'dung');
    await rejectTask('dung', secondTask.id, {
      reason: 'Thiếu chứng từ',
    }).expect(200);
    const [secondNotice] = await listResultNotifications(second.id);

    const inbox = await listNotifications('ha')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const body = inbox.body as {
      data: Array<{ requestId: string }>;
      unreadCount: number;
    };
    const testRequestIds = new Set([first.id, second.id]);
    expect(body.unreadCount).toBe(unreadCount + 1);
    expect(
      body.data.filter(({ requestId }) => testRequestIds.has(requestId)),
    ).toMatchObject([
      {
        id: secondNotice.id,
        requestId: second.id,
        approvalTaskId: null,
        type: 'REQUEST_REJECTED',
        readAt: null,
      },
      {
        id: firstNotice.id,
        requestId: first.id,
        approvalTaskId: null,
        type: 'REQUEST_APPROVED',
        readAt: readAt.toISOString(),
      },
    ]);
    await listNotifications('ha', haSecondaryAssignmentId).expect(200, {
      data: [],
      unreadCount: 0,
    });
    const dung = await listNotifications('dung').expect(200);
    const dungItems = (dung.body as { data: Array<{ requestId: string }> })
      .data;
    expect(
      dungItems.filter(({ requestId }) => requestId === second.id),
    ).toMatchObject([
      { approvalTaskId: secondTask.id, type: 'APPROVAL_REQUIRED' },
    ]);

    const reread = await listNotifications('ha').expect(200);
    expect(reread.body).toEqual(body);
    const saved = await database.notification.findUniqueOrThrow({
      where: { id: secondNotice.id },
      select: { readAt: true },
    });
    expect(saved.readAt).toBeNull();
  });

  it('requires a session, valid identifiers and an active assignment to mark a notification read', async () => {
    const id = randomUUID();
    const path = `/notifications/${id}/read`;
    await request(app.getHttpServer())
      .patch(path)
      .set(assignmentHeader, accounts.ha)
      .expect(401);
    await agent('ha')
      .patch(path)
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'ASSIGNMENT_CONTEXT_REQUIRED' });
      });
    await markNotificationRead('ha', 'khong-hop-le')
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_NOTIFICATION_ID' });
      });
    await markNotificationRead('chi', id, accounts.ha)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'NOTIFICATION_ASSIGNMENT_UNAVAILABLE',
        });
      });

    await database.employeeAssignment.update({
      where: { id: haSecondaryAssignmentId },
      data: { endedAt: new Date() },
    });
    try {
      await markNotificationRead('ha', id, haSecondaryAssignmentId).expect(403);
    } finally {
      await database.employeeAssignment.update({
        where: { id: haSecondaryAssignmentId },
        data: { endedAt: null },
      });
    }
  });

  it('uses the receiving assignment and preserves the first readAt across concurrent requests', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    await approveTask('dung', (await findTask(id, 'dung')).id).expect(200);
    const [notice] = await listResultNotifications(id);
    expect(notice.readAt).toBeNull();

    for (const call of [
      markNotificationRead('ha', notice.id, haSecondaryAssignmentId),
      markNotificationRead('chi', notice.id),
      markNotificationRead('ha', randomUUID()),
    ]) {
      await call.expect(404).expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'NOTIFICATION_NOT_FOUND' });
      });
    }
    const before = await listNotifications('ha').expect(200);
    const { unreadCount } = before.body as { unreadCount: number };
    const [first, concurrent] = await Promise.all([
      markNotificationRead('ha', notice.id)
        .expect(200)
        .expect('Cache-Control', 'no-store'),
      markNotificationRead('ha', notice.id).expect(200),
    ]);
    expect(concurrent.body).toEqual(first.body);
    const marked = await database.notification.findUniqueOrThrow({
      where: { id: notice.id },
    });
    expect(marked.readAt).toBeInstanceOf(Date);
    expect(first.body).toMatchObject({
      data: { id: notice.id, readAt: marked.readAt?.toISOString() },
    });
    const retry = await markNotificationRead('ha', notice.id).expect(200);
    expect(retry.body).toEqual(first.body);
    const refreshed = await listNotifications('ha').expect(200);
    const inbox = refreshed.body as {
      unreadCount: number;
      data: { id: string; readAt: string | null }[];
    };
    expect(inbox.unreadCount).toBe(unreadCount - 1);
    expect(inbox.data.find(({ id }) => id === notice.id)?.readAt).toBe(
      marked.readAt?.toISOString(),
    );
  });

  it('requires a session and valid request and assignment identifiers to view audit logs', async () => {
    const path = `${requestsPath}/${randomUUID()}/audit-logs`;
    await request(app.getHttpServer())
      .get(path)
      .set(assignmentHeader, accounts.an)
      .expect(401);
    await agent('an')
      .get(path)
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'ASSIGNMENT_CONTEXT_REQUIRED' });
      });
    await getRequestAuditLogs('an', 'khong-hop-le')
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_REQUEST_ID' });
      });
  });

  it('lets An read company-wide, Quang read child-unit audit logs, and blocks Chi', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Xác nhận đơn',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: accounts.binh },
        ],
      },
    ]);
    const haRequest = await openReadyDraft(formTemplateId);
    await getRequestAuditLogs('an', haRequest.id).expect(404);
    await submitDraft('ha', haRequest.id, haRequest.draftVersion).expect(200);
    const versionInfo = {
      templateName: firstName,
      templateVersion: 1,
      workflowVersion: 1,
    };
    expect(
      (await getRequestAuditLogs('an', haRequest.id).expect(200)).body,
    ).toMatchObject({
      request: { ...versionInfo, id: haRequest.id },
      data: [
        { eventType: 'REQUEST_SUBMITTED', actorAssignmentId: accounts.ha },
      ],
    });

    const dungTask = await findTask(haRequest.id, 'dung');
    const binhTask = await findTask(haRequest.id, 'binh');
    await approveTask('dung', dungTask.id).expect(200);
    await approveTask('binh', binhTask.id).expect(200);
    const anLog = await getRequestAuditLogs('an', haRequest.id)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(anLog.body).toMatchObject({
      data: [
        {
          approvalTaskId: binhTask.id,
          actorAssignmentId: accounts.binh,
          actorName: 'Bình',
          eventType: 'APPROVAL_TASK_APPROVED',
          occurredAt: (
            await findTask(haRequest.id, 'binh')
          ).decidedAt?.toISOString(),
        },
        {
          approvalTaskId: dungTask.id,
          actorAssignmentId: accounts.dung,
          actorName: 'Dũng',
          eventType: 'APPROVAL_TASK_APPROVED',
          occurredAt: (
            await findTask(haRequest.id, 'dung')
          ).decidedAt?.toISOString(),
        },
        { eventType: 'REQUEST_SUBMITTED', actorAssignmentId: accounts.ha },
      ],
    });

    // An has no manager. Use an explicitly configured alternate on a separate form.
    const companyTemplate = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(companyTemplate, 1, [
      {
        name: 'Duyệt cấp công ty',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER', fallbackAssignmentId: accounts.binh },
        ],
      },
    ]);
    const companyRequestId = randomUUID();
    await agent('an')
      .post(`${requestsPath}/submit`)
      .set(assignmentHeader, accounts.an)
      .send({
        requestId: companyRequestId,
        formTemplateId: companyTemplate,
        templateVersion: 1,
        values: readyValues,
      })
      .expect(201);
    await findTask(companyRequestId, 'binh');
    expect(
      (await getRequestAuditLogs('an', companyRequestId).expect(200)).body,
    ).toMatchObject({
      request: { ...versionInfo, id: companyRequestId },
      data: [
        { eventType: 'REQUEST_SUBMITTED', actorAssignmentId: accounts.an },
      ],
    });

    const permission = await database.permission.findUniqueOrThrow({
      where: { code: 'AUDIT_LOG_VIEW' },
      select: { id: true },
    });
    const auditor = await database.systemRole.create({
      data: {
        code: 'AUDITOR',
        name: 'Kiểm toán viên',
        rolePermissions: { create: { permissionId: permission.id } },
        roleAssignments: {
          create: {
            employeeAssignmentId: accounts.quang,
            scopeType: 'ORGANIZATIONAL_UNIT',
            validFrom: new Date(),
          },
        },
      },
      select: { id: true },
    });
    try {
      const quangLog = await getRequestAuditLogs('quang', haRequest.id).expect(
        200,
      );
      expect(quangLog.body).toEqual(anLog.body);
      const listAudit = (account: Account) =>
        agent(account)
          .get(requestsPath + '/audit-logs')
          .set(assignmentHeader, accounts[account]);
      const all = await listAudit('an')
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(all.body).toMatchObject({
        page: 1,
        pageSize: 10,
        total: await database.auditLog.count(),
      });
      const filtered = await listAudit('quang')
        .query({
          requestId: 'yc-' + haRequest.id.slice(0, 8),
          event: 'APPROVAL_TASK_APPROVED',
        })
        .expect(200);
      expect(filtered.body).toMatchObject({
        total: 2,
        items: [
          { actorName: 'Bình', requestId: haRequest.id, canOpenRequest: false },
          { actorName: 'Dũng', requestId: haRequest.id },
        ],
      });
      await listAudit('chi').expect(403);
      await listAudit('an').query({ page: -1 }).expect(400);
      await listAudit('an').query({ event: 'INVALID' }).expect(400);
      await listAudit('an').query({ requestId: 'YC-INVALID' }).expect(400);
      const outOfScope = await getRequestAuditLogs(
        'quang',
        companyRequestId,
      ).expect(404);
      const missing = await getRequestAuditLogs('quang', randomUUID()).expect(
        404,
      );
      expect(outOfScope.body).toEqual(missing.body);
      for (const assignmentId of [accounts.chi, accounts.quang]) {
        await getRequestAuditLogs('chi', haRequest.id, assignmentId)
          .expect(403)
          .expect(({ body }: { body: unknown }) => {
            expect(body).toMatchObject({
              code: 'REQUEST_AUDIT_VIEW_FORBIDDEN',
            });
          });
      }
    } finally {
      await database.$transaction([
        database.roleAssignment.deleteMany({
          where: { systemRoleId: auditor.id },
        }),
        database.rolePermission.deleteMany({
          where: { systemRoleId: auditor.id },
        }),
        database.systemRole.delete({ where: { id: auditor.id } }),
      ]);
    }
  });

  it('validates, saves and clears deadline settings on draft workflow steps', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const created = await agent('an')
      .post(workflowsPath)
      .set(assignmentHeader, accounts.an)
      .send({ formTemplateId, templateVersion: 1 })
      .expect(201);
    const workflowId = (created.body as CreatedTemplate).data.id;
    const sla = {
      slaMinutes: 60,
      remindBeforeMinutes: 15,
      escalationAssignmentId: accounts.quang,
    };
    const step = await agent('an')
      .post(`${workflowsPath}/${workflowId}/steps`)
      .set(assignmentHeader, accounts.an)
      .send({
        name: 'Quản lý duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
        sla,
      })
      .expect(201);
    expect(step.body).toMatchObject({ data: sla });

    const stepId = (step.body as CreatedTemplate).data.id;
    const update = (changes: Record<string, unknown>) =>
      agent('an')
        .patch(`${workflowsPath}/${workflowId}/steps/${stepId}`)
        .set(assignmentHeader, accounts.an)
        .send(changes);
    const renamed = await update({ name: 'Quản lý xác nhận' }).expect(200);
    expect(renamed.body).toMatchObject({ data: sla });
    await update({ sla: { ...sla, remindBeforeMinutes: 60 } })
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_WORKFLOW_SLA' });
      });
    await update({ sla: { ...sla, escalationAssignmentId: randomUUID() } })
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'INVALID_WORKFLOW_ESCALATION_ASSIGNMENT',
        });
      });
    await update({ sla: { slaMinutes: true } }).expect(400);
    const cleared = await update({ sla: null }).expect(200);
    expect(cleared.body).toMatchObject({
      data: {
        slaMinutes: null,
        remindBeforeMinutes: null,
        escalationAssignmentId: null,
      },
    });
    await update({ sla }).expect(200);
    await agent('an')
      .patch(`${workflowsPath}/${workflowId}/activate`)
      .set(assignmentHeader, accounts.an)
      .expect(200);
    await update({ sla: null }).expect(409);
  });

  it('sends reminder and overdue notices at their boundaries once to their intended recipients', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Quản lý duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
        sla: {
          slaMinutes: 60,
          remindBeforeMinutes: 15,
          escalationAssignmentId: accounts.quang,
        },
      },
    ]);
    const draft = await openReadyDraft(formTemplateId);
    await submitDraft('ha', draft.id, draft.draftVersion).expect(200);
    const task = await findTask(draft.id, 'dung');
    const { remindAt, dueAt } = task;
    if (!remindAt || !dueAt) throw new Error('Missing approval task deadline');
    expect(dueAt.getTime() - task.createdAt.getTime()).toBe(60 * 60_000);
    expect(dueAt.getTime() - remindAt.getTime()).toBe(15 * 60_000);

    const deadlines = app.get(ApprovalDeadlinesService);
    await deadlines.run(() => new Date(remindAt.getTime() - 1));
    expect(await listDeadlineNotifications(task.id)).toEqual([]);
    await Promise.all([
      deadlines.run(() => remindAt),
      deadlines.run(() => remindAt),
    ]);
    const reminders = await listDeadlineNotifications(task.id);
    expect(reminders).toMatchObject([
      {
        requestId: draft.id,
        approvalTaskId: task.id,
        recipientAssignmentId: accounts.dung,
        type: 'APPROVAL_REMINDER',
        createdAt: remindAt,
        readAt: null,
      },
    ]);
    await markNotificationRead('dung', reminders[0].id).expect(200);
    const [readReminder] = await listDeadlineNotifications(task.id);
    await deadlines.run(() => new Date(dueAt.getTime() - 1));
    expect(await listDeadlineNotifications(task.id)).toEqual([readReminder]);

    await Promise.all([deadlines.run(() => dueAt), deadlines.run(() => dueAt)]);
    const notices = await listDeadlineNotifications(task.id);
    expect(notices).toMatchObject([
      readReminder,
      {
        requestId: draft.id,
        approvalTaskId: task.id,
        recipientAssignmentId: accounts.quang,
        type: 'APPROVAL_OVERDUE',
        createdAt: dueAt,
      },
    ]);
    await deadlines.run(() => new Date(dueAt.getTime() + 1));
    expect(await listDeadlineNotifications(task.id)).toEqual(notices);
    const quang = await listNotifications('quang').expect(200);
    const inbox = quang.body as {
      data: Array<{ approvalTaskId: string | null }>;
    };
    expect(
      inbox.data.filter(({ approvalTaskId }) => approvalTaskId === task.id),
    ).toMatchObject([{ id: notices[1].id, type: 'APPROVAL_OVERDUE' }]);
    expect(await findTask(draft.id, 'dung')).toMatchObject({
      status: 'PENDING',
    });

    const late = await openReadyDraft(formTemplateId);
    await submitDraft('ha', late.id, late.draftVersion).expect(200);
    const lateTask = await findTask(late.id, 'dung');
    if (!lateTask.dueAt) throw new Error('Missing deadline on second task');
    const lateAt = new Date(lateTask.dueAt.getTime() + 1);
    await deadlines.run(() => lateAt);
    expect(await listDeadlineNotifications(lateTask.id)).toMatchObject([
      { type: 'APPROVAL_OVERDUE', recipientAssignmentId: accounts.quang },
    ]);
  });

  it('skips reminder and overdue notices for approved, rejected and cancelled tasks', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Quản lý duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
        sla: {
          slaMinutes: 60,
          remindBeforeMinutes: 15,
          escalationAssignmentId: accounts.quang,
        },
      },
    ]);
    const tasks: { id: string; dueAt: Date }[] = [];
    for (const outcome of ['APPROVED', 'REJECTED', 'CANCELLED']) {
      const draft = await openReadyDraft(formTemplateId);
      await submitDraft('ha', draft.id, draft.draftVersion).expect(200);
      const task = await findTask(draft.id, 'dung');
      if (!task.dueAt) throw new Error('Missing approval task deadline');
      if (outcome === 'APPROVED')
        await approveTask('dung', task.id).expect(200);
      else if (outcome === 'REJECTED')
        await rejectTask('dung', task.id, { reason: 'Cần bổ sung' }).expect(
          200,
        );
      else await cancelRequest('ha', draft.id, 'PENDING').expect(200);
      expect(await findTask(draft.id, 'dung')).toMatchObject({
        status: outcome,
      });
      tasks.push({ id: task.id, dueAt: task.dueAt });
    }
    const deadlines = app.get(ApprovalDeadlinesService);
    for (const task of tasks) {
      await deadlines.run(() => new Date(task.dueAt.getTime() - 1));
      await deadlines.run(() => task.dueAt);
      expect(await listDeadlineNotifications(task.id)).toEqual([]);
    }
  });

  it.each([undefined, accounts.chi])(
    'skips overdue notices when the escalation recipient %s is missing or lacks scope',
    async (escalationAssignmentId) => {
      const formTemplateId = await publishCompanyTemplate(1, editableFields);
      await activateWorkflow(formTemplateId, 1, [
        {
          name: 'Quản lý duyệt',
          mode: 'ALL',
          approverRules: [{ type: 'DIRECT_MANAGER' }],
          sla: {
            slaMinutes: 60,
            remindBeforeMinutes: 15,
            escalationAssignmentId,
          },
        },
      ]);
      const draft = await openReadyDraft(formTemplateId);
      await submitDraft('ha', draft.id, draft.draftVersion).expect(200);
      const task = await findTask(draft.id, 'dung');
      const { dueAt } = task;
      if (!dueAt) throw new Error('Missing approval task deadline');
      await app.get(ApprovalDeadlinesService).run(() => dueAt);
      expect(await listDeadlineNotifications(task.id)).toEqual([]);
    },
  );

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
            draftVersion: 1,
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
    const { id } = (created.body as DraftResponse).request;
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
    await saveDraft(id, 1, { amount: 100 }).expect(400);
    await saveDraft(id, 1, { reason: 'Lưu theo nội dung bản 3' })
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            templateVersion: 3,
            draftVersion: 2,
            formData: {
              template: {
                version: 3,
                fields: [{ key: 'reason' }, { key: 'priority' }],
              },
              values: { reason: 'Lưu theo nội dung bản 3' },
            },
          },
        });
      });
    expect((await getDetail(id)).body).toMatchObject({
      request: { id, status: 'DRAFT' },
    });
    await getDraft('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          canEdit: true,
          request: {
            id,
            templateVersion: 3,
            draftVersion: 2,
            formData: {
              template: {
                name: firstName,
                version: 3,
                fields: [{ key: 'reason' }, { key: 'priority' }],
              },
              values: { reason: 'Lưu theo nội dung bản 3' },
            },
          },
        });
      });
    const savedBeforeSubmit = await database.request.findUniqueOrThrow({
      where: { id },
    });
    await submitDraft('ha', id, 2)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_TEMPLATE_VERSION_CHANGED',
        });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      savedBeforeSubmit,
    );
    await listDrafts('ha')
      .expect(200)
      .expect(({ body }: { body: { data: Array<{ id: string }> } }) => {
        expect(body.data.find((draft) => draft.id === id)).toMatchObject({
          templateName: firstName,
          templateVersion: 3,
        });
      });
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

  it('saves partial values, keeps zero and false, and clears omitted keys on the next save', async () => {
    const { id, draftVersion } = await openEditableDraft();
    expect(draftVersion).toBe(1);
    const values = {
      subject: 'Đề nghị thay đổi',
      amount: 0,
      has_attachment: false,
      effective_date: '2028-02-29',
      priority: 'Bình thường',
    };

    await saveDraft(id, 1, values)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          message: 'Đã lưu đơn nháp.',
          request: {
            id,
            draftVersion: 2,
            status: 'DRAFT',
            workflowId: null,
            formData: { values },
          },
        });
      });

    await saveDraft(id, 2, { amount: 0, has_attachment: false }).expect(200);
    const saved = await database.request.findUniqueOrThrow({ where: { id } });
    expect(saved.draftVersion).toBe(3);
    expect(saved.formData).toMatchObject({
      template: { version: 1, name: firstName },
    });
    expect(saved.formData).toHaveProperty('values', {
      amount: 0,
      has_attachment: false,
    });
    await saveDraft(id, 3, {})
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: { draftVersion: 4, formData: { values: {} } },
        });
      });
    expect(
      (await database.request.findUniqueOrThrow({ where: { id } })).formData,
    ).toHaveProperty('values', {});
  });

  it('rejects unknown keys and invalid values without changing the saved draft', async () => {
    const { id } = await openEditableDraft();
    const original = await database.request.findUniqueOrThrow({
      where: { id },
    });
    await saveDraft(id, 1, {
      reason: 17,
      subject: null,
      amount: '0',
      has_attachment: 'false',
      effective_date: '2026-02-29',
      priority: 'Không có trong danh sách',
      unknown_field: true,
    })
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_DRAFT_VALUES_INVALID',
          errors: [
            { field: 'values.reason' },
            { field: 'values.subject' },
            { field: 'values.amount' },
            { field: 'values.has_attachment' },
            { field: 'values.effective_date' },
            { field: 'values.priority' },
            { field: 'values.unknown_field' },
          ],
        });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      original,
    );
  });

  it('validates the route and body, and requires a session', async () => {
    const { id } = await openEditableDraft();
    const path = `${requestsPath}/${id}/draft`;
    await request(app.getHttpServer())
      .patch(path)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedDraftVersion: 1, values: {} })
      .expect(401);
    await saveDraft('khong-hop-le', 1, {})
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_REQUEST_ID' });
      });
    for (const input of [
      { expectedDraftVersion: '1', values: {} },
      { expectedDraftVersion: 1, values: [] },
    ]) {
      await agent('ha')
        .patch(path)
        .set(assignmentHeader, accounts.ha)
        .send(input)
        .expect(400);
    }
  });

  it('blocks other assignments and drafts that are no longer editable', async () => {
    const { id } = await openEditableDraft();
    const secondary = haSecondaryAssignmentId;
    await saveDraft(id, 1, {}, secondary).expect(403);

    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUESTER' },
    });
    const grant = await database.roleAssignment.create({
      data: {
        employeeAssignmentId: secondary,
        systemRoleId: role.id,
        scopeType: 'ORGANIZATIONAL_UNIT',
        validFrom: new Date(),
      },
    });
    try {
      await saveDraft(id, 1, {}, secondary).expect(404);
    } finally {
      await database.roleAssignment.delete({ where: { id: grant.id } });
    }

    await database.request.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    await saveDraft(id, 1, {})
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_DRAFT_NOT_EDITABLE' });
      });
  });

  it('accepts only one of two concurrent saves of the same draft version', async () => {
    const { id } = await openEditableDraft();
    const writes = [{ reason: 'Tab 1' }, { reason: 'Tab 2' }];
    const responses = await Promise.all(
      writes.map((values) => saveDraft(id, 1, values)),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const rejected = responses.find(({ status }) => status === 409);
    expect(rejected?.body).toMatchObject({ code: 'REQUEST_DRAFT_CHANGED' });
    const acceptedIndex = responses.findIndex(({ status }) => status === 200);
    const saved = await database.request.findUniqueOrThrow({ where: { id } });
    expect(saved.draftVersion).toBe(2);
    expect(saved.formData).toHaveProperty('values', writes[acceptedIndex]);
    await saveDraft(id, 1, {}).expect(409);

    const reopened = await getDraft('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            draftVersion: 2,
            formData: { values: writes[acceptedIndex] },
          },
        });
      });
    const version = (reopened.body as DraftResponse).request.draftVersion;
    await saveDraft(id, version, { reason: 'Lưu sau khi mở lại' })
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            draftVersion: 3,
            formData: { values: { reason: 'Lưu sau khi mở lại' } },
          },
        });
      });
  });

  it('lists only draft summaries and opens the saved values for the same assignment', async () => {
    const first = await openEditableDraft();
    const latest = await openEditableDraft();
    const cancelled = await openEditableDraft();
    const values = {
      subject: 'Đã lưu ở lượt trước',
      amount: 0,
      has_attachment: false,
    };
    await database.request.update({
      where: { id: cancelled.id },
      data: { status: 'CANCELLED' },
    });
    await saveDraft(latest.id, 1, values).expect(200);

    await listDrafts('ha')
      .expect('Cache-Control', 'no-store')
      .expect(200)
      .expect(({ body }: { body: { data: Array<{ id: string }> } }) => {
        expect(body.data[0]).toMatchObject({
          id: latest.id,
          status: 'DRAFT',
          templateName: firstName,
          templateVersion: 1,
          draftVersion: 2,
        });
        expect(body.data[1]?.id).toBe(first.id);
        expect(body.data[0]).not.toHaveProperty('formData');
        expect(body.data.some((item) => item.id === cancelled.id)).toBe(false);
      });

    await getDraft('ha', latest.id)
      .expect('Cache-Control', 'no-store')
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          canEdit: true,
          request: { id: latest.id, draftVersion: 2, formData: { values } },
        });
      });
    await getDraft('ha', cancelled.id)
      .expect(404)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_DRAFT_NOT_FOUND' });
      });
  });

  it('keeps drafts private when the account switches to another assignment', async () => {
    const { id } = await openEditableDraft();
    await listDrafts('ha', haSecondaryAssignmentId).expect(200, { data: [] });
    await getDraft('ha', id, haSecondaryAssignmentId).expect(404);
    await getDraft('chi', id).expect(404);
    await getDraft('ha', randomUUID()).expect(404);
    await listDrafts('chi', accounts.ha).expect(403);
    await getDraft('chi', id, accounts.ha)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_DRAFT_ASSIGNMENT_UNAVAILABLE',
        });
      });
  });

  it('lets an active owner read but not save after REQUEST_CREATE is revoked', async () => {
    const { id } = await openEditableDraft();
    const grant = await database.roleAssignment.findFirstOrThrow({
      where: {
        employeeAssignmentId: accounts.ha,
        revokedAt: null,
        systemRole: { code: 'REQUESTER' },
      },
      select: { id: true },
    });
    await database.roleAssignment.update({
      where: { id: grant.id },
      data: { revokedAt: new Date() },
    });
    try {
      await listDrafts('ha')
        .expect(200)
        .expect(({ body }: { body: { data: Array<{ id: string }> } }) => {
          expect(body.data.some((draft) => draft.id === id)).toBe(true);
        });
      await getDraft('ha', id)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ canEdit: false, request: { id } });
        });
      await saveDraft(id, 1, { reason: 'Không được lưu' }).expect(403);
    } finally {
      await database.roleAssignment.update({
        where: { id: grant.id },
        data: { revokedAt: null },
      });
    }
  });

  it('requires a session and an active selection for both draft reads', async () => {
    const { id } = await openEditableDraft();
    for (const path of [
      `${requestsPath}/drafts`,
      `${requestsPath}/${id}/draft`,
    ]) {
      await request(app.getHttpServer()).get(path).expect(401);
      await agent('ha').get(path).expect(400);
    }
    await getDraft('ha', 'khong-hop-le').expect(400);
    await database.employeeAssignment.update({
      where: { id: haSecondaryAssignmentId },
      data: { endedAt: new Date() },
    });
    try {
      await listDrafts('ha', haSecondaryAssignmentId).expect(403);
      await getDraft('ha', id, haSecondaryAssignmentId).expect(403);
    } finally {
      await database.employeeAssignment.update({
        where: { id: haSecondaryAssignmentId },
        data: { endedAt: null },
      });
    }
  });

  it('validates leave dates on draft creation, draft edits, direct submission and resubmission', async () => {
    const dateFields = [
      { key: 'date', label: 'Ngày bắt đầu', type: 'DATE', isRequired: true },
      { key: 'date_2', label: 'Ngày kết thúc', type: 'DATE', isRequired: true },
    ];
    const templateId = await publishCompanyTemplate(1, dateFields);
    await activateWorkflow(templateId, 1);
    const bad = { date: '2026-12-11', date_2: '2026-12-06' };
    const valid = { date: '2026-12-11', date_2: '2026-12-11' };
    const payload = { formTemplateId: templateId, templateVersion: 1 };
    const gh = agent('ha');
    const range = {
      startKey: 'date',
      endKey: 'date_2',
      message: '“Ngày kết thúc” phải từ “Ngày bắt đầu” trở đi.',
    };
    const invalidEnd = { field: 'values.date_2', message: range.message };

    await gh
      .get(templatesPath + '/active/' + templateId)
      .set(assignmentHeader, accounts.ha)
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ data: { dateRanges: [range] } }),
      );
    await gh
      .post(requestsPath)
      .set(assignmentHeader, accounts.ha)
      .send({ ...payload, values: bad })
      .expect(400)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ errors: [invalidEnd] }),
      );
    await gh
      .post(requestsPath + '/submit')
      .set(assignmentHeader, accounts.ha)
      .send({ ...payload, values: bad })
      .expect(400)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ errors: [invalidEnd] }),
      );
    expect(
      await database.request.count({ where: { formTemplateId: templateId } }),
    ).toBe(0);

    const draft = await gh
      .post(requestsPath)
      .set(assignmentHeader, accounts.ha)
      .send({ ...payload, values: { date: valid.date } })
      .expect(201);
    const { id, draftVersion } = (draft.body as DraftResponse).request;
    await getDraft('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ dateRanges: [range] }),
      );
    await saveDraft(id, draftVersion, bad)
      .expect(400)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ errors: [invalidEnd] }),
      );
    const submit = (expectedDraftVersion: number, values: typeof valid) =>
      gh
        .post(requestsPath + '/' + id + '/submit')
        .set(assignmentHeader, accounts.ha)
        .send({ expectedDraftVersion, values });
    await submit(draftVersion, bad).expect(400);
    await submit(draftVersion, valid).expect(200);

    const task = await findTask(id, 'dung');
    await agent('dung')
      .post(approvalTasksPath + '/' + task.id + '/request-revision')
      .set(assignmentHeader, accounts.dung)
      .send({ reason: 'Bổ sung ngày nghỉ' })
      .expect(200);
    const returned = await getDraft('ha', id).expect(200);
    expect((await getDetail(id)).body).toEqual(returned.body);
    const returnedVersion = (returned.body as DraftResponse).request
      .draftVersion;
    await submit(returnedVersion, bad).expect(400);
    await submit(returnedVersion, { ...valid, date_2: '2026-12-12' })
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({
          request: { id, currentRound: 2, status: 'PENDING' },
        }),
      );
  });

  it('blocks approval of previously submitted travel dates that are reversed and allows requesting a correction', async () => {
    const templateId = await publishCompanyTemplate(1, [
      {
        key: 'departure_date',
        label: 'Ngày đi',
        type: 'DATE',
        isRequired: true,
      },
      { key: 'return_date', label: 'Ngày về', type: 'DATE', isRequired: true },
    ]);
    await activateWorkflow(templateId, 1);
    const bad = { departure_date: '2026-12-11', return_date: '2026-12-06' };
    const newRequest = (values: typeof bad) =>
      agent('ha')
        .post(requestsPath + '/submit')
        .set(assignmentHeader, accounts.ha)
        .send({ formTemplateId: templateId, templateVersion: 1, values });
    await newRequest(bad).expect(400);
    const submitted = await newRequest({
      ...bad,
      return_date: '2026-12-12',
    }).expect(201);
    const { id } = (submitted.body as DraftResponse).request;
    await database.$transaction([
      database.$executeRaw`
        UPDATE request_submissions
        SET form_data = jsonb_set(form_data, '{values}', ${JSON.stringify(bad)}::jsonb)
        WHERE request_id = ${id}::uuid
      `,
      database.$executeRaw`
        UPDATE requests
        SET form_data = jsonb_set(form_data, '{values}', ${JSON.stringify(bad)}::jsonb)
        WHERE id = ${id}::uuid
      `,
    ]);
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({
          dateRangeErrors: [{ field: 'values.return_date' }],
        }),
      );
    const task = await findTask(id, 'dung');
    await getApprovalTask('dung', task.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({
          canApprove: false,
          canRequestRevision: true,
          dateRangeErrors: [{ field: 'values.return_date' }],
        }),
      );
    await approveTask('dung', task.id)
      .expect(409)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({
          code: 'REQUEST_DATE_RANGE_INVALID',
        }),
      );
    expect((await findTask(id, 'dung')).status).toBe('PENDING');
    await agent('dung')
      .post(approvalTasksPath + '/' + task.id + '/request-revision')
      .set(assignmentHeader, accounts.dung)
      .send({ reason: 'Sửa ngày về' })
      .expect(200);
  });

  it('creates one pending request directly and recovers a concurrent retry', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const workflowId = await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Quản lý trực tiếp duyệt',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: dungAssignmentId },
        ],
      },
      {
        name: 'CFO duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'POSITION', positionId: cfoPositionId }],
      },
    ]);
    const requestId = randomUUID();
    const input = {
      requestId,
      formTemplateId,
      templateVersion: 1,
      values: readyValues,
    };
    const send = (values = readyValues) =>
      agent('ha')
        .post(`${requestsPath}/submit`)
        .set(assignmentHeader, accounts.ha)
        .send({ ...input, values });

    const [first, retry] = await Promise.all([
      send().expect(201),
      send().expect(201),
    ]);
    expect(first.body).toEqual(retry.body);
    expect(first.body).toMatchObject({
      message: 'Đã gửi đơn.',
      stepRun: { status: 'RUNNING', stepIndex: 1, taskCount: 1 },
      request: {
        id: requestId,
        status: 'PENDING',
        workflowId,
        requesterAssignmentId: accounts.ha,
        formData: {
          template: { id: formTemplateId, version: 1 },
          values: readyValues,
        },
      },
    });
    const requests = await database.request.findMany({
      where: { formTemplateId },
    });
    expect(requests).toMatchObject([{ id: requestId, status: 'PENDING' }]);
    expect(requests[0].submittedAt).toEqual(requests[0].createdAt);
    const runs = await database.workflowStepRun.findMany({
      where: { requestId },
      include: { tasks: true, step: { select: { stepIndex: true } } },
    });
    expect(runs).toMatchObject([
      {
        workflowId,
        status: 'RUNNING',
        conditionMatched: null,
        step: { stepIndex: 1 },
        tasks: [{ assigneeAssignmentId: dungAssignmentId, status: 'PENDING' }],
      },
    ]);
    expect(runs).toHaveLength(1);
    expect(runs[0].tasks).toHaveLength(1);
    expect(runs[0].enteredAt).toEqual(requests[0].submittedAt);
    expect(
      await database.notification.findMany({ where: { requestId } }),
    ).toMatchObject([
      {
        requestId,
        approvalTaskId: runs[0].tasks[0].id,
        recipientAssignmentId: dungAssignmentId,
        type: 'APPROVAL_REQUIRED',
        createdAt: runs[0].enteredAt,
        readAt: null,
      },
    ]);
    await send({ ...readyValues, amount: 1 })
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_SUBMISSION_CONFLICT' });
      });
  });

  it('does not create a request on direct submission errors', async () => {
    const formTemplateId = await publishCompanyTemplate(2, editableFields);
    const path = `${requestsPath}/submit`;
    const input = { formTemplateId, templateVersion: 2, values: readyValues };
    const send = (account: Account, body: unknown) =>
      agent(account)
        .post(path)
        .set(assignmentHeader, accounts[account])
        .send(body as Record<string, unknown>);

    await request(app.getHttpServer()).post(path).send(input).expect(401);
    await send('chi', input)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_SUBMIT_FORBIDDEN' });
      });
    await send('ha', { ...input, values: null }).expect(400);
    await send('ha', { ...input, values: { amount: 0 } })
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_SUBMIT_VALUES_INVALID',
          errors: expect.arrayContaining([
            { field: 'values.reason', message: 'Vui lòng điền “Lý do”.' },
          ]) as unknown,
        });
      });
    await send('ha', { ...input, templateVersion: 1 })
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_TEMPLATE_VERSION_CHANGED',
        });
      });
    await send('ha', input)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_WORKFLOW_UNAVAILABLE' });
      });
    expect(await database.request.count({ where: { formTemplateId } })).toBe(0);
  });

  it.each(['ALL', 'ANY'] as const)(
    'persists the first %s step when only one source can assign an approver',
    async (mode) => {
      const template = await publishCompanyTemplate(1, editableFields);
      await activateWorkflow(template, 1, [
        {
          name: 'Xác nhận đơn',
          mode,
          approverRules: [
            { type: 'DIRECT_MANAGER' },
            { type: 'ASSIGNMENT', assignmentId: accounts.chi },
          ],
        },
      ]);
      const { id, draftVersion } = await openReadyDraft(template);
      const response = await submitDraft('ha', id, draftVersion).expect(200);
      expect(
        await database.request.findUnique({ where: { id } }),
      ).toMatchObject({ status: 'PENDING', currentRound: 1 });
      expect(
        await database.requestSubmission.count({ where: { requestId: id } }),
      ).toBe(1);
      expect(
        await database.workflowStepRun.count({ where: { requestId: id } }),
      ).toBe(1);
      if (mode === 'ALL') {
        expect(response.body).toMatchObject({
          stepRun: {
            status: 'BLOCKED',
            blockedReason: 'NO_ELIGIBLE_APPROVER',
            taskCount: 0,
          },
        });
        expect(
          await database.approvalTask.count({ where: { requestId: id } }),
        ).toBe(0);
      } else
        expect(response.body).toMatchObject({
          stepRun: { status: 'RUNNING', taskCount: 1 },
        });
    },
  );

  it('uses a configured fallback only if the manager is unavailable', async () => {
    const template = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(template, 1, [
      {
        name: 'Quản lý',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER', fallbackAssignmentId: accounts.binh },
        ],
      },
    ]);
    const original = await openReadyDraft(template);
    await submitDraft('ha', original.id, original.draftVersion).expect(200);
    await findTask(original.id, 'dung');
    const where = { id: accounts.ha };
    await database.employeeAssignment.update({
      where,
      data: { managerAssignmentId: null },
    });
    try {
      const draft = await openReadyDraft(template);
      await submitDraft('ha', draft.id, draft.draftVersion).expect(200);
      await findTask(draft.id, 'binh');
    } finally {
      await database.employeeAssignment.update({
        where,
        data: { managerAssignmentId: accounts.dung },
      });
    }
  });

  it.each(['missing', 'blocked'])(
    'recovers a %s step once without duplicating a submission',
    async (kind) => {
      const template = await publishCompanyTemplate(1, editableFields);
      await activateWorkflow(template, 1);
      const { id, draftVersion } = await openReadyDraft(template);
      await submitDraft('ha', id, draftVersion).expect(200);
      const where = { requestId: id };
      await database.notification.deleteMany({ where });
      await database.approvalTask.deleteMany({ where });
      if (kind === 'missing')
        await database.workflowStepRun.deleteMany({ where });
      else
        await database.workflowStepRun.updateMany({
          where,
          data: { status: 'BLOCKED', blockedReason: 'NO_ELIGIBLE_APPROVER' },
        });
      const retry = (account: Account) =>
        agent(account)
          .post(requestsPath + '/' + id + '/retry-approval')
          .set(assignmentHeader, accounts[account]);
      await retry('an').expect(404);
      const results = await Promise.all([retry('ha'), retry('ha')]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await database.requestSubmission.count({ where })).toBe(1);
      expect(await database.workflowStepRun.count({ where })).toBe(1);
      expect(await database.approvalTask.count({ where })).toBe(1);
      expect(await database.notification.count({ where })).toBe(1);
    },
  );

  it('resolves the exact manager level, position and scoped role in the first step', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUEST_APPROVER' },
    });
    const cases: Array<{ rule: ApproverRule; expected: string[] }> = [
      {
        rule: { type: 'MANAGER_LEVEL', level: 2 },
        expected: [quangAssignmentId],
      },
      {
        rule: { type: 'POSITION', positionId: cfoPositionId },
        expected: [binhAssignmentId],
      },
      {
        rule: { type: 'ROLE', roleId: role.id },
        expected: [
          accounts.an,
          binhAssignmentId,
          quangAssignmentId,
          dungAssignmentId,
        ],
      },
    ];
    for (const { rule, expected } of cases) {
      const workflowId = await activateWorkflow(formTemplateId, 1, [
        { name: 'Duyệt đơn', mode: 'ALL', approverRules: [rule] },
      ]);
      const { id, draftVersion } = await openReadyDraft(formTemplateId);
      await submitDraft('ha', id, draftVersion).expect(200);
      const run = await database.workflowStepRun.findFirstOrThrow({
        where: { requestId: id },
        include: { tasks: true },
      });
      expect(run).toMatchObject({ workflowId, status: 'RUNNING' });
      expect(
        run.tasks
          .map(({ assigneeAssignmentId }) => assigneeAssignmentId)
          .sort(),
      ).toEqual([...expected].sort());
    }
  });

  it('rolls back tasks and notifications when opening the first step fails', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    const draft = await database.request.findUniqueOrThrow({ where: { id } });
    const requestId = randomUUID();

    const execution = app.get(WorkflowExecutionService);
    const original = execution.startFirstStep.bind(execution);
    const notificationCounts: number[] = [];
    const start = jest
      .spyOn(execution, 'startFirstStep')
      .mockImplementation(async (tx, input) => {
        await original(tx, input);
        notificationCounts.push(
          await tx.notification.count({
            where: { requestId: input.requestId },
          }),
        );
        throw new Error('Rollback after creating tasks and notifications');
      });
    try {
      await submitDraft('ha', id, draftVersion).expect(500);
      await agent('ha')
        .post(`${requestsPath}/submit`)
        .set(assignmentHeader, accounts.ha)
        .send({
          requestId,
          formTemplateId,
          templateVersion: 1,
          values: readyValues,
        })
        .expect(500);
    } finally {
      start.mockRestore();
    }

    expect(notificationCounts).toEqual([1, 1]);
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      draft,
    );
    expect(
      await database.request.findUnique({ where: { id: requestId } }),
    ).toBeNull();
    const related = { requestId: { in: [id, requestId] } };
    expect(await database.workflowStepRun.count({ where: related })).toBe(0);
    expect(await database.approvalTask.count({ where: related })).toBe(0);
    expect(await database.notification.count({ where: related })).toBe(0);
  });

  it('saves partial data explicitly and sends the latest draft edits in one operation', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const savedValues = { reason: 'Nội dung đã lưu' };
    const saved = await agent('ha')
      .post(requestsPath)
      .set(assignmentHeader, accounts.ha)
      .send({ formTemplateId, templateVersion: 1, values: savedValues })
      .expect(201);
    const { id, draftVersion } = (saved.body as DraftResponse).request;
    const before = await database.request.findUniqueOrThrow({ where: { id } });
    expect(before).toMatchObject({
      status: 'DRAFT',
      formData: { values: savedValues },
    });

    const latestValues = {
      ...readyValues,
      reason: 'Nội dung sửa ngay trước khi gửi',
    };
    const send = (values: Record<string, unknown>) =>
      agent('ha')
        .post(`${requestsPath}/${id}/submit`)
        .set(assignmentHeader, accounts.ha)
        .send({ expectedDraftVersion: draftVersion, values });

    await send({ reason: latestValues.reason }).expect(400);
    await send(latestValues)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_WORKFLOW_UNAVAILABLE' });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      before,
    );

    const workflowId = await activateWorkflow(formTemplateId, 1);
    await send(latestValues)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            id,
            status: 'PENDING',
            workflowId,
            formData: { values: latestValues },
          },
        });
      });
    expect(
      await database.request.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      status: 'PENDING',
      formData: { values: latestValues },
    });
  });

  it('submits the saved values and pins the workflow after a newer workflow activates', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const v1 = await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    const original = await database.request.findUniqueOrThrow({
      where: { id },
    });
    await getDraft('ha', id).expect(({ body }: { body: unknown }) => {
      expect(body).toMatchObject({ canSubmit: true });
    });

    await submitDraft('ha', id, draftVersion)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          message: 'Đã gửi đơn.',
          request: {
            id,
            status: 'PENDING',
            workflowId: v1,
            templateVersion: 1,
            formData: original.formData,
          },
        });
      });
    await getDraft('ha', id).expect(404);
    await submitDraft('ha', id, draftVersion)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_DRAFT_NOT_EDITABLE' });
      });

    const v2 = await activateWorkflow(formTemplateId, 1);
    expect(v2).not.toBe(v1);
    const submitted = await database.request.findUniqueOrThrow({
      where: { id },
    });
    expect(submitted).toMatchObject({
      status: 'PENDING',
      workflowId: v1,
      formData: original.formData,
    });
    expect(submitted.submittedAt).toBeInstanceOf(Date);
    const workflow = await database.workflow.findUniqueOrThrow({
      where: { id: v1 },
    });
    expect(workflow.status).toBe('INACTIVE');

    const next = await openReadyDraft(formTemplateId);
    await submitDraft('ha', next.id, next.draftVersion)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ request: { workflowId: v2 } });
      });

    const path = `${templatesPath}/manage/${formTemplateId}/working-draft`;
    await agent('an')
      .post(path)
      .set(assignmentHeader, accounts.an)
      .send({ expectedBaseVersion: 1 })
      .expect(201);
    await agent('an')
      .put(path)
      .set(assignmentHeader, accounts.an)
      .send({
        expectedVersion: 1,
        name: 'Đề nghị điều chỉnh lương phiên bản mới',
        fields: [{ key: 'note', label: 'Nội dung mới', type: 'TEXT' }],
      })
      .expect(200);
    await agent('an')
      .post(`${path}/publish`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: 2 })
      .expect(200);
    await activateWorkflow(formTemplateId, 2);

    expect((await getDetail(id)).body).toMatchObject({
      request: { id, status: 'PENDING' },
    });
    await getSubmitted('ha', id)
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: {
            id,
            status: 'PENDING',
            templateVersion: 1,
            submittedAt: submitted.submittedAt?.toISOString(),
            decidedAt: null,
            formData: original.formData,
            workflow: { id: v1, version: 1 },
          },
          canCancel: true,
          stepRun: { status: 'RUNNING', stepIndex: 1, taskCount: 1 },
        });
      });
    const list = await listSubmitted('ha').expect(200);
    const { data: items } = list.body as { data: Array<{ id: string }> };
    expect(items.find((item) => item.id === id)).toMatchObject({
      templateName: firstName,
      templateVersion: 1,
    });

    const task = await database.approvalTask.findFirstOrThrow({
      where: { requestId: id, assigneeAssignmentId: dungAssignmentId },
    });
    const requester = await database.employeeAssignment.findUniqueOrThrow({
      where: { id: accounts.ha },
      select: { user: { select: { employeeCode: true } } },
    });
    await getApprovalTask('dung', task.id)
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          task: { id: task.id, requestId: id, status: 'PENDING' },
          step: {
            stepIndex: 1,
            name: 'Quản lý trực tiếp duyệt',
            mode: 'ALL',
            status: 'RUNNING',
          },
          request: {
            id,
            templateVersion: 1,
            requesterName: 'Hà',
            formData: original.formData,
          },
          canApprove: true,
        });
        const { request } = body as { request: { formData: unknown } };
        const savedData = original.formData;
        if (
          !savedData ||
          typeof savedData !== 'object' ||
          Array.isArray(savedData)
        )
          throw new Error('Expected the original form data to be an object');
        expect(request.formData).toEqual({
          ...savedData,
          requesterSnapshot: {
            fullName: 'Hà',
            employeeCode: requester.user.employeeCode,
            unitName: 'Phòng Công nghệ thông tin',
            positionName: 'Phó phòng',
          },
        });
      });
  });

  it('returns field errors for missing or invalid persisted values and keeps the draft', async () => {
    const { id } = await openEditableDraft();
    await saveDraft(id, 1, { reason: '  ', amount: 0 }).expect(200);
    const before = await database.request.findUniqueOrThrow({ where: { id } });
    await submitDraft('ha', id, 2)
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_SUBMIT_VALUES_INVALID',
          errors: [
            { field: 'values.reason' },
            { field: 'values.has_attachment' },
          ],
        });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      before,
    );

    const formData = before.formData;
    if (!formData || typeof formData !== 'object' || Array.isArray(formData)) {
      throw new Error('Expected form data object');
    }
    const invalid = await database.request.update({
      where: { id },
      data: {
        formData: { ...formData, values: { ...readyValues, amount: '0' } },
      },
    });
    await submitDraft('ha', id, 2)
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          code: 'REQUEST_SUBMIT_VALUES_INVALID',
          errors: [{ field: 'values.amount' }],
        });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      invalid,
    );
  });

  it('checks REQUEST_SUBMIT independently and hides drafts of another assignment', async () => {
    const { id, draftVersion } = await openReadyDraft(editableTemplateId);
    await submitDraft('chi', id, draftVersion)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_SUBMIT_FORBIDDEN' });
      });
    await submitDraft('ha', randomUUID(), draftVersion).expect(404);
    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUESTER' },
    });
    const grant = await database.roleAssignment.create({
      data: {
        employeeAssignmentId: haSecondaryAssignmentId,
        systemRoleId: role.id,
        scopeType: 'ORGANIZATIONAL_UNIT',
        validFrom: new Date(),
      },
    });
    try {
      await submitDraft('ha', id, draftVersion, haSecondaryAssignmentId).expect(
        404,
      );
    } finally {
      await database.roleAssignment.delete({ where: { id: grant.id } });
    }

    const permission = await database.permission.findUniqueOrThrow({
      where: { code: 'REQUEST_SUBMIT' },
    });
    const link = { systemRoleId: role.id, permissionId: permission.id };
    await database.rolePermission.delete({
      where: { systemRoleId_permissionId: link },
    });
    try {
      await getDraft('ha', id)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ canEdit: true, canSubmit: false });
        });
      await submitDraft('ha', id, draftVersion).expect(403);
    } finally {
      await database.rolePermission.create({ data: link });
    }
  });

  it('keeps the draft if its template scope changes, its workflow is missing or its template is deactivated', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    const before = await database.request.findUniqueOrThrow({ where: { id } });

    await submitDraft('ha', id, draftVersion)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_WORKFLOW_UNAVAILABLE' });
      });
    await database.formTemplate.update({
      where: { id: formTemplateId },
      data: { targetOrganizationalUnitId: otherBranchId },
    });
    await submitDraft('ha', id, draftVersion)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_TEMPLATE_OUT_OF_SCOPE' });
      });
    await database.formTemplate.update({
      where: { id: formTemplateId },
      data: { targetOrganizationalUnitId: companyId },
    });
    await agent('an')
      .patch(`${templatesPath}/${formTemplateId}/deactivate`)
      .set(assignmentHeader, accounts.an)
      .send({ expectedVersion: 1 })
      .expect(200);
    await submitDraft('ha', id, draftVersion)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_TEMPLATE_UNAVAILABLE' });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      before,
    );
  });

  it('accepts one concurrent submit and rejects stale draft versions', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const workflowId = await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion - 1)
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_DRAFT_CHANGED' });
      });
    const outcomes = await Promise.all([
      submitDraft('ha', id, draftVersion),
      submitDraft('ha', id, draftVersion),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(
      await database.request.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      status: 'PENDING',
      workflowId,
      draftVersion,
    });
  });

  it('requires a session and a valid submit body', async () => {
    const { id, draftVersion } = await openReadyDraft(editableTemplateId);
    const path = `${requestsPath}/${id}/submit`;
    await request(app.getHttpServer())
      .post(path)
      .send({ expectedDraftVersion: draftVersion })
      .expect(401);
    await agent('ha')
      .post(path)
      .send({ expectedDraftVersion: draftVersion })
      .expect(400);
    await agent('ha')
      .post(path)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedDraftVersion: String(draftVersion) })
      .expect(400);
    await agent('ha')
      .post(path)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedDraftVersion: draftVersion, workflowId: randomUUID() })
      .expect(400);
  });

  it('lists submitted summaries in sending order and distinguishes drafts cancelled before and after sending', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const first = await openReadyDraft(formTemplateId);
    await submitDraft('ha', first.id, first.draftVersion).expect(200);
    const latest = await openReadyDraft(formTemplateId);
    await submitDraft('ha', latest.id, latest.draftVersion).expect(200);
    await cancelRequest('ha', latest.id, 'PENDING').expect(200);

    const cancelledDraft = await openReadyDraft(formTemplateId);
    await cancelRequest('ha', cancelledDraft.id, 'DRAFT').expect(200);
    const draft = await openEditableDraft();

    const list = await listSubmitted('ha')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const { data: items } = list.body as { data: Array<{ id: string }> };
    expect(items[0]).toMatchObject({
      id: latest.id,
      templateName: firstName,
      templateVersion: 1,
      status: 'CANCELLED',
    });
    expect(items[1]).toMatchObject({ id: first.id, status: 'PENDING' });
    expect(items[0]).not.toHaveProperty('formData');
    expect(items.map(({ id }) => id)).not.toContain(cancelledDraft.id);
    expect(items.map(({ id }) => id)).not.toContain(draft.id);
    await getSubmitted('ha', latest.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: { id: latest.id, status: 'CANCELLED' },
        });
      });
    await getProgress('ha', latest.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          status: 'CANCELLED',
          currentStepIndex: null,
          steps: [{ status: 'CANCELLED', tasks: [{ status: 'CANCELLED' }] }],
        });
      });
    for (const id of [cancelledDraft.id, draft.id, randomUUID()]) {
      await getSubmitted('ha', id)
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'SUBMITTED_REQUEST_NOT_FOUND' });
        });
    }
  });

  it('lets only the owning active assignment read submitted requests, independently of REQUEST_SUBMIT', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);

    for (const route of [
      `${requestsPath}/submitted`,
      `${requestsPath}/${id}/submitted`,
      `${requestsPath}/${id}/progress`,
    ]) {
      await request(app.getHttpServer()).get(route).expect(401);
      await agent('ha').get(route).expect(400);
    }
    await getSubmitted('ha', 'khong-hop-le').expect(400);
    await getProgress('ha', 'khong-hop-le').expect(400);
    await listSubmitted('ha', haSecondaryAssignmentId).expect(200, {
      data: [],
    });
    await getSubmitted('ha', id, haSecondaryAssignmentId).expect(404);
    await getSubmitted('chi', id).expect(404);
    await getProgress('ha', id, haSecondaryAssignmentId).expect(404);
    await getProgress('chi', id).expect(404);
    await getProgress('chi', id, accounts.ha).expect(403);
    await listSubmitted('chi', accounts.ha).expect(403);
    await getSubmitted('chi', id, accounts.ha)
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_ASSIGNMENT_UNAVAILABLE' });
      });

    const grant = await database.roleAssignment.findFirstOrThrow({
      where: {
        employeeAssignmentId: accounts.ha,
        revokedAt: null,
        systemRole: { code: 'REQUESTER' },
      },
      select: { id: true },
    });
    await database.roleAssignment.update({
      where: { id: grant.id },
      data: { revokedAt: new Date() },
    });
    try {
      const list = await listSubmitted('ha').expect(200);
      const { data: items } = list.body as { data: Array<{ id: string }> };
      expect(items.map((item) => item.id)).toContain(id);
      await getSubmitted('ha', id).expect(200);
      await getProgress('ha', id)
        .expect(200)
        .expect('Cache-Control', 'no-store');
    } finally {
      await database.roleAssignment.update({
        where: { id: grant.id },
        data: { revokedAt: null },
      });
    }

    await database.employeeAssignment.update({
      where: { id: accounts.ha },
      data: { endedAt: new Date() },
    });
    try {
      await listSubmitted('ha').expect(403);
      await getSubmitted('ha', id).expect(403);
      await getProgress('ha', id).expect(403);
    } finally {
      await database.employeeAssignment.update({
        where: { id: accounts.ha },
        data: { endedAt: null },
      });
    }
  });

  it('returns no execution history for an older submitted request, and hides draft or missing requests', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const workflowId = await activateWorkflow(formTemplateId, 1);
    const { id } = await openReadyDraft(formTemplateId);

    for (const requestId of [id, randomUUID()]) {
      await getProgress('ha', requestId)
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'SUBMITTED_REQUEST_NOT_FOUND' });
        });
    }

    // Recreate the migrated state of an M05 request without step runs.
    const submittedAt = new Date();
    await database.request.update({
      where: { id },
      data: {
        workflowId,
        submittedAt,
        status: 'PENDING',
        currentRound: 1,
        submissions: {
          create: { round: 1, submittedAt, formData: { values: readyValues } },
        },
      },
    });

    await getProgress('ha', id).expect(200, {
      requestId: id,
      status: 'PENDING',
      submittedAt: submittedAt.toISOString(),
      decidedAt: null,
      workflowVersion: 1,
      hasExecution: false,
      currentRound: 1,
      rounds: [{ round: 1, submittedAt: submittedAt.toISOString(), steps: [] }],
      currentStepIndex: null,
      steps: [],
    });
  });

  it('gives An permission to create drafts and keeps template deactivation independent', async () => {
    const formTemplateId = await publishCompanyTemplate(1);
    const path = `${templatesPath}/active/${formTemplateId}`;

    const capabilities = (account: Account) =>
      agent(account).get(path).set(assignmentHeader, accounts[account]);

    await capabilities('an')
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: { canCreateRequest: true, canDeactivate: true },
        });
      });
    await createDraft('an', formTemplateId, 1)
      .expect(201)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          canSubmit: true,
          canCancel: true,
          request: { requesterAssignmentId: accounts.an, status: 'DRAFT' },
        });
      });
    await capabilities('ha')
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: { canCreateRequest: true, canDeactivate: false },
        });
      });
    await capabilities('chi')
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          data: { canCreateRequest: false, canDeactivate: false },
        });
      });

    const requesterGrant = await database.roleAssignment.findFirstOrThrow({
      where: {
        employeeAssignmentId: accounts.an,
        scopeType: 'ORGANIZATIONAL_UNIT',
        systemRole: { code: 'REQUESTER' },
      },
      select: { id: true },
    });
    await database.roleAssignment.update({
      where: { id: requesterGrant.id },
      data: { revokedAt: new Date() },
    });
    try {
      await createDraft('an', formTemplateId, 1)
        .expect(403)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'REQUEST_CREATE_FORBIDDEN' });
        });
      await capabilities('an')
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: { canCreateRequest: false, canDeactivate: true },
          });
        });
      await agent('an')
        .patch(`${templatesPath}/${formTemplateId}/deactivate`)
        .set(assignmentHeader, accounts.an)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            data: { id: formTemplateId, status: 'INACTIVE' },
          });
        });
    } finally {
      await database.roleAssignment.update({
        where: { id: requesterGrant.id },
        data: { revokedAt: null },
      });
    }
  });

  it('lets An cancel a draft and removes it from both request lists', async () => {
    const created = await createDraft('an', editableTemplateId, 1).expect(201);
    const { id } = (created.body as DraftResponse).request;
    await getDraft('an', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ canCancel: true });
      });

    const response = {
      message: 'Đã hủy đơn.',
      request: { id, status: 'CANCELLED', submittedAt: null },
    };
    await cancelRequest('an', id, 'DRAFT').expect(200, response);
    await cancelRequest('an', id, 'DRAFT').expect(200, response);
    await getDraft('an', id).expect(404);
    await getSubmitted('an', id).expect(404);
    for (const list of [listDrafts('an'), listSubmitted('an')]) {
      await list.expect(200).expect(({ body }: { body: unknown }) => {
        const { data } = body as { data: Array<{ id: string }> };
        expect(data.map((item) => item.id)).not.toContain(id);
      });
    }
  });

  it('rejects cancellation from a stale draft tab and preserves the submitted snapshot when cancelled', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await getDraft('ha', id).expect(200);
    await submitDraft('ha', id, draftVersion).expect(200);
    const submitted = await database.request.findUniqueOrThrow({
      where: { id },
    });

    await cancelRequest('ha', id, 'DRAFT')
      .expect(409)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_CANCEL_CONFLICT' });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      submitted,
    );
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          canCancel: true,
          request: { status: 'PENDING' },
        });
      });

    const cancel = () =>
      cancelRequest('ha', id, 'PENDING').expect(200, {
        message: 'Đã hủy đơn.',
        request: {
          id,
          status: 'CANCELLED',
          submittedAt: submitted.submittedAt?.toISOString(),
        },
      });
    await Promise.all([cancel(), cancel()]);
    await cancelRequest('ha', id, 'DRAFT').expect(409);
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          canCancel: false,
          request: { id, status: 'CANCELLED', formData: submitted.formData },
          stepRun: { status: 'CANCELLED', taskCount: 1 },
        });
      });
    expect(await database.request.findUniqueOrThrow({ where: { id } })).toEqual(
      { ...submitted, status: 'CANCELLED' },
    );
    const run = await database.workflowStepRun.findFirstOrThrow({
      where: { requestId: id },
      include: { tasks: true },
    });
    expect(run.status).toBe('CANCELLED');
    expect(run.completedAt).not.toBeNull();
    expect(run.tasks.map(({ status }) => status)).toEqual(['CANCELLED']);
  });

  it('requires REQUEST_CANCEL on the owning assignment and validates the request', async () => {
    const { id } = await openEditableDraft();
    const url = `${requestsPath}/${id}/cancel`;
    await request(app.getHttpServer())
      .patch(url)
      .send({ expectedStatus: 'DRAFT' })
      .expect(401);
    await agent('ha')
      .patch(url)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedStatus: 'APPROVED' })
      .expect(400);
    await cancelRequest('chi', id, 'DRAFT')
      .expect(403)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'REQUEST_CANCEL_FORBIDDEN' });
      });
    await cancelRequest('an', id, 'DRAFT').expect(404);

    const grant = await database.roleAssignment.create({
      data: {
        employeeAssignmentId: haSecondaryAssignmentId,
        scopeType: 'ORGANIZATIONAL_UNIT',
        validFrom: new Date(),
        systemRoleId: (
          await database.systemRole.findUniqueOrThrow({
            where: { code: 'REQUESTER' },
            select: { id: true },
          })
        ).id,
      },
    });
    try {
      await cancelRequest('ha', id, 'DRAFT', haSecondaryAssignmentId)
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'REQUEST_NOT_FOUND' });
        });
      await getDraft('ha', id).expect(200);
    } finally {
      await database.roleAssignment.delete({ where: { id: grant.id } });
    }
  });

  it('lists only tasks assigned to the selected assignment and removes a cancelled request', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);

    const task = await database.approvalTask.findFirstOrThrow({
      where: { requestId: id, assigneeAssignmentId: dungAssignmentId },
    });
    await getApprovalTask('chi', task.id).expect(403);
    await getApprovalTask('an', task.id).expect(404);
    const inbox = (assignmentId = dungAssignmentId) =>
      agent('dung').get(inboxPath).set(assignmentHeader, assignmentId);
    await inbox()
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }: { body: unknown }) => {
        const { data } = body as { data: Array<{ requestId: string }> };
        expect(data.find(({ requestId }) => requestId === id)).toMatchObject({
          taskId: task.id,
          requestId: id,
          templateName: firstName,
          requesterName: 'Hà',
          requesterUnitName: 'Phòng Công nghệ thông tin',
          stepIndex: 1,
          stepName: 'Quản lý trực tiếp duyệt',
          dueAt: null,
        });
      });

    const dung = await database.employeeAssignment.findUniqueOrThrow({
      where: { id: dungAssignmentId },
      select: { positionId: true, userId: true },
    });
    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUEST_APPROVER' },
      select: { id: true },
    });
    const alternative = await database.employeeAssignment.create({
      data: {
        ...dung,
        organizationalUnitId: otherBranchId,
        type: 'CONCURRENT',
        isPrimary: false,
        startedAt: new Date(),
        roleAssignments: {
          create: {
            systemRoleId: role.id,
            scopeType: 'GLOBAL',
            validFrom: new Date(),
          },
        },
      },
    });
    try {
      await inbox(alternative.id).expect(200, { data: [] });
      await getApprovalTask('dung', task.id, alternative.id)
        .expect(404)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'APPROVAL_TASK_NOT_FOUND' });
        });
    } finally {
      await database.roleAssignment.deleteMany({
        where: { employeeAssignmentId: alternative.id },
      });
      await database.employeeAssignment.delete({
        where: { id: alternative.id },
      });
    }

    await cancelRequest('ha', id, 'PENDING').expect(200);
    await inbox()
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        const { data } = body as { data: Array<{ requestId: string }> };
        expect(data.map(({ requestId }) => requestId)).not.toContain(id);
      });
    await getApprovalTask('dung', task.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          task: { id: task.id, requestId: id, status: 'CANCELLED' },
          step: { status: 'CANCELLED' },
          request: {
            id,
            status: 'CANCELLED',
            formData: { values: readyValues },
          },
          canApprove: false,
        });
      });
  });

  it('requires authentication and a valid approval task ID', async () => {
    const taskId = randomUUID();
    await request(app.getHttpServer())
      .get(`${approvalTasksPath}/${taskId}`)
      .set(assignmentHeader, dungAssignmentId)
      .expect(401);
    await getApprovalTask('dung', 'khong-hop-le')
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_APPROVAL_TASK_ID' });
      });
    await getApprovalTask('dung', taskId).expect(404);
  });

  it('checks the current unit scope before disclosing an assigned task', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const task = await database.approvalTask.findFirstOrThrow({
      where: { requestId: id },
    });
    const { organizationalUnitId } =
      await database.employeeAssignment.findUniqueOrThrow({
        where: { id: dungAssignmentId },
        select: { organizationalUnitId: true },
      });
    await getApprovalTask('dung', task.id).expect(200);
    await database.employeeAssignment.update({
      where: { id: dungAssignmentId },
      data: { organizationalUnitId: otherBranchId },
    });
    try {
      await getApprovalTask('dung', task.id).expect(404);
      await agent('dung')
        .get(inboxPath)
        .set(assignmentHeader, dungAssignmentId)
        .expect(200, { data: [] });
    } finally {
      await database.employeeAssignment.update({
        where: { id: dungAssignmentId },
        data: { organizationalUnitId },
      });
    }
  });

  it('requires a session and an approval grant on the selected assignment', async () => {
    await request(app.getHttpServer())
      .get(inboxPath)
      .set(assignmentHeader, dungAssignmentId)
      .expect(401);
    await agent('dung').get(inboxPath).expect(400);
    for (const assignmentId of [accounts.chi, dungAssignmentId]) {
      await agent('chi')
        .get(inboxPath)
        .set(assignmentHeader, assignmentId)
        .expect(403)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ code: 'APPROVAL_INBOX_FORBIDDEN' });
        });
    }
  });

  it('keeps an ALL step open until both tasks are approved and preserves the decision on retry', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Hai người duyệt',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: accounts.an },
        ],
      },
    ]);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    const sent = await submitDraft('ha', id, draftVersion).expect(200);
    const dung = {
      assigneeName: 'Dũng',
      assigneePositionName: 'Trưởng phòng',
      assigneeUnitName: 'Phòng Công nghệ thông tin',
    };
    const an = {
      assigneeName: 'An',
      assigneePositionName: 'CEO',
      assigneeUnitName: 'Công ty A',
    };
    const pendingAssignees = [
      { ...dung, status: 'PENDING', decidedAt: null },
      { ...an, status: 'PENDING', decidedAt: null },
    ];
    expect(sent.body).toMatchObject({
      stepRun: {
        taskCount: 2,
        assignees: expect.arrayContaining(pendingAssignees) as unknown,
      },
    });
    const dungTask = await findTask(id, 'dung');
    const anTask = await findTask(id, 'an');

    await approveTask('chi', dungTask.id).expect(403);
    await approveTask('an', dungTask.id).expect(404);
    await approveTask('dung', dungTask.id, { comment: 42 }).expect(400);
    await approveTask('dung', dungTask.id, {
      comment: 'x'.repeat(1001),
    }).expect(400);
    expect(await database.auditLog.count({ where: { requestId: id } })).toBe(1);
    const first = await approveTask('dung', dungTask.id, {
      comment: '  Đủ hồ sơ  ',
    }).expect(200);
    expect(first.body).toMatchObject({
      message: 'Đã duyệt nhiệm vụ.',
      task: {
        id: dungTask.id,
        status: 'APPROVED',
        actorAssignmentId: accounts.dung,
        decisionComment: 'Đủ hồ sơ',
      },
      step: { status: 'RUNNING' },
      request: { id, status: 'PENDING', decidedAt: null },
      canApprove: false,
    });
    const recorded = await findTask(id, 'dung');
    expect(recorded.decidedAt).toBeInstanceOf(Date);
    const log = await database.auditLog.findUniqueOrThrow({
      where: { approvalTaskId: dungTask.id },
    });
    expect(log).toMatchObject({
      requestId: id,
      actorAssignmentId: accounts.dung,
      eventType: 'APPROVAL_TASK_APPROVED',
      occurredAt: recorded.decidedAt,
    });
    expect((await findTask(id, 'an')).status).toBe('PENDING');
    const partiallyApproved = [
      {
        ...dung,
        status: 'APPROVED',
        decidedAt: recorded.decidedAt?.toISOString(),
      },
      pendingAssignees[1],
    ];
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          stepRun: {
            status: 'RUNNING',
            assignees: expect.arrayContaining(partiallyApproved) as unknown,
          },
        });
      });
    await getProgress('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          steps: [
            {
              tasks: expect.arrayContaining(
                partiallyApproved.map(
                  (task) => expect.objectContaining(task) as unknown,
                ),
              ) as unknown,
            },
          ],
        });
      });
    expect(await listResultNotifications(id)).toEqual([]);
    await approveTask('dung', dungTask.id, { comment: 'Khác' }).expect(409);

    await approveTask('an', anTask.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          step: { status: 'APPROVED' },
          request: { status: 'APPROVED' },
        });
      });
    const approvedTask = await findTask(id, 'an');
    const notices = await listResultNotifications(id);
    expect(notices).toMatchObject([
      {
        requestId: id,
        approvalTaskId: null,
        recipientAssignmentId: accounts.ha,
        type: 'REQUEST_APPROVED',
        message: `Đơn “${firstName}” của bạn đã được duyệt.`,
        createdAt: approvedTask.decidedAt,
        readAt: null,
      },
    ]);
    const { id: noticeId, ...noticeData } = notices[0];
    const readNotice = await database.notification.update({
      where: { id: noticeId },
      data: { readAt: new Date() },
    });
    await approveTask('an', anTask.id).expect(200);
    expect(
      await database.notification.createMany({
        data: [noticeData],
        skipDuplicates: true,
      }),
    ).toEqual({ count: 0 });
    expect(await listResultNotifications(id)).toEqual([readNotice]);
    await approveTask('dung', dungTask.id, { comment: 'Đủ hồ sơ' })
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          task: {
            decidedAt: recorded.decidedAt?.toISOString(),
            decisionComment: 'Đủ hồ sơ',
          },
          request: { status: 'APPROVED' },
        });
      });
    expect(await findTask(id, 'dung')).toEqual(recorded);
    expect(
      await database.auditLog.findUnique({
        where: { approvalTaskId: dungTask.id },
      }),
    ).toEqual(log);
    expect(await database.auditLog.count({ where: { requestId: id } })).toBe(3);
    expect(
      await database.workflowStepRun.count({ where: { requestId: id } }),
    ).toBe(1);
  });

  it('accepts one approval in an ANY step and cancels the other task', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Một người duyệt',
        mode: 'ANY',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: accounts.an },
        ],
      },
    ]);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const dung = await findTask(id, 'dung');
    const an = await findTask(id, 'an');
    const results = await Promise.all([
      approveTask('dung', dung.id),
      approveTask('an', an.id),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const tasks = await database.approvalTask.findMany({
      where: { requestId: id },
    });
    expect(tasks.map(({ status }) => status).sort()).toEqual([
      'APPROVED',
      'CANCELLED',
    ]);
    expect(tasks.find(({ status }) => status === 'CANCELLED')).toMatchObject({
      actorAssignmentId: null,
      decidedAt: null,
    });
    expect(
      await database.request.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: 'APPROVED' });
  });

  it('skips a false condition and opens the next step from the pinned workflow and saved values', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const workflowId = await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Quản lý duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
      {
        name: 'CFO duyệt chi phí cao',
        mode: 'ALL',
        approverRules: [{ type: 'POSITION', positionId: cfoPositionId }],
        conditionConfig: {
          conditionMode: 'ALL',
          conditions: [{ fieldKey: 'amount', operator: 'GTE', value: 5000000 }],
        },
      },
      {
        name: 'CFO xác nhận hồ sơ',
        mode: 'ALL',
        approverRules: [{ type: 'POSITION', positionId: cfoPositionId }],
        conditionConfig: {
          conditionMode: 'ALL',
          conditions: [
            { fieldKey: 'amount', operator: 'EQ', value: 0 },
            { fieldKey: 'has_attachment', operator: 'EQ', value: false },
          ],
        },
      },
    ]);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    await activateWorkflow(formTemplateId, 1);

    await getProgress('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          requestId: id,
          status: 'PENDING',
          workflowVersion: 1,
          hasExecution: true,
          currentStepIndex: 1,
          steps: [
            { stepIndex: 1, status: 'RUNNING' },
            { stepIndex: 2, status: 'NOT_STARTED', enteredAt: null, tasks: [] },
            { stepIndex: 3, status: 'NOT_STARTED', enteredAt: null, tasks: [] },
          ],
        });
      });

    await approveTask('dung', (await findTask(id, 'dung')).id, {
      comment: 'Ghi chú duyệt nội bộ',
      feedback: 'Đồng ý đề xuất',
    })
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          step: { status: 'APPROVED', stepIndex: 1 },
          request: { status: 'PENDING' },
          currentStep: { status: 'RUNNING', stepIndex: 3, taskCount: 1 },
        });
      });
    const runs = await database.workflowStepRun.findMany({
      where: { requestId: id },
      orderBy: { step: { stepIndex: 'asc' } },
      include: { tasks: true },
    });
    expect(runs).toMatchObject([
      { workflowId, status: 'APPROVED', conditionMatched: null },
      { workflowId, status: 'SKIPPED', conditionMatched: false, tasks: [] },
      {
        workflowId,
        status: 'RUNNING',
        conditionMatched: true,
        tasks: [{ assigneeAssignmentId: accounts.binh, status: 'PENDING' }],
      },
    ]);
    expect(runs[1].enteredAt).toEqual(runs[1].completedAt);
    expect(
      await database.notification.findMany({
        where: { requestId: id },
        orderBy: { task: { stepRun: { step: { stepIndex: 'asc' } } } },
      }),
    ).toMatchObject([
      {
        approvalTaskId: runs[0].tasks[0].id,
        recipientAssignmentId: accounts.dung,
        type: 'APPROVAL_REQUIRED',
        createdAt: runs[0].enteredAt,
      },
      {
        approvalTaskId: runs[2].tasks[0].id,
        recipientAssignmentId: accounts.binh,
        type: 'APPROVAL_REQUIRED',
        createdAt: runs[2].enteredAt,
      },
    ]);
    const progress = await getProgress('ha', id).expect(200);
    expect(progress.body).toMatchObject({
      status: 'PENDING',
      workflowVersion: 1,
      currentStepIndex: 3,
      steps: [
        {
          name: 'Quản lý duyệt',
          status: 'APPROVED',
          tasks: [
            {
              assigneeName: expect.any(String),
              status: 'APPROVED',
              rejectionReason: null,
            },
          ],
        },
        {
          name: 'CFO duyệt chi phí cao',
          status: 'SKIPPED',
          conditionMatched: false,
          tasks: [],
        },
        {
          name: 'CFO xác nhận hồ sơ',
          status: 'RUNNING',
          conditionMatched: true,
          tasks: [{ status: 'PENDING' }],
        },
      ],
    });
    expect(progress.text).toContain('Đồng ý đề xuất');
    expect(progress.text).not.toContain('Ghi chú duyệt nội bộ');
    expect(progress.text).not.toMatch(/"formData"|"email"|"decisionComment"/);

    await approveTask('binh', (await findTask(id, 'binh')).id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ request: { status: 'APPROVED' } });
      });
    await getProgress('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          status: 'APPROVED',
          currentStepIndex: null,
          steps: [
            { status: 'APPROVED' },
            { status: 'SKIPPED' },
            { status: 'APPROVED' },
          ],
        });
      });
  });

  it('serializes approval and cancellation of the same request', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const task = await findTask(id, 'dung');
    const [approved, cancelled] = await Promise.all([
      approveTask('dung', task.id),
      cancelRequest('ha', id, 'PENDING'),
    ]);

    expect([approved.status, cancelled.status].sort()).toEqual([200, 409]);
    const outcome = approved.status === 200 ? 'APPROVED' : 'CANCELLED';
    expect((await findTask(id, 'dung')).status).toBe(outcome);
    expect(
      (await database.request.findUniqueOrThrow({ where: { id } })).status,
    ).toBe(outcome);
    expect(
      (
        await database.workflowStepRun.findUniqueOrThrow({
          where: { id: task.stepRunId },
        })
      ).status,
    ).toBe(outcome);
  });

  it('stores and removes a single optimized avatar and rejects invalid replacements', async () => {
    const { userId } = await database.employeeAssignment.findUniqueOrThrow({
      where: { id: accounts.chi },
      select: { userId: true },
    });
    const initial = await database.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatarKey: true },
    });
    expect(initial.avatarKey).toBeNull();
    const post = (image: string | null) =>
      agent('chi')
        .post('/profile/photo')
        .set(assignmentHeader, accounts.chi)
        .send({ image });
    const png = async (background: string) =>
      'data:image/png;base64,' +
      (
        await sharp({
          create: { width: 400, height: 380, channels: 3, background },
        })
          .png()
          .toBuffer()
      ).toString('base64');
    await request(app.getHttpServer())
      .get('/profile/photo/' + userId)
      .expect(401);
    await post(await png('white')).expect(201);
    try {
      const first = await database.userAvatar.findUniqueOrThrow({
        where: { userId },
      });
      expect(await sharp(first.content).metadata()).toMatchObject({
        format: 'webp',
        width: 320,
        height: 320,
      });
      expect(first.sizeBytes).toBe(first.content.length);
      expect(first.checksum).toBe(
        createHash('sha256').update(first.content).digest('hex'),
      );
      await post('data:image/png;base64,ZmFrZQ==').expect(400);
      const url =
        'data:image/webp;base64,' +
        Buffer.from(first.content).toString('base64');
      for (const id of [userId, accounts.chi])
        await agent('chi')
          .get('/profile/photo/' + id)
          .expect(200, { url });
      await post(await png('blue')).expect(201);
      const rows = await database.userAvatar.findMany({ where: { userId } });
      expect(rows).toHaveLength(1);
      expect(rows[0].checksum).not.toBe(first.checksum);
    } finally {
      await post(null).expect(201);
    }
    expect(await database.userAvatar.count({ where: { userId } })).toBe(0);
    await agent('chi')
      .get('/profile/photo/' + userId)
      .expect(200, { url: null });
  });

  it('shares attachment bytes across drafts but never shares download authority', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const bytes = Buffer.from('%PDF-1.4\n' + randomUUID() + '\n%%EOF');
    const checksum = createHash('sha256').update(bytes).digest('hex');
    const ids: string[] = [];
    for (const name of ['a.pdf', 'b.pdf']) {
      const response = await agent('ha')
        .post('/requests/drafts-with-attachments')
        .set(assignmentHeader, accounts.ha)
        .field(
          'payload',
          JSON.stringify({
            formTemplateId,
            templateVersion: 1,
            values: readyValues,
          }),
        )
        .attach('files', bytes, name)
        .expect(201);
      expect(response.text).not.toMatch(/"checksum"|"content"|"blob"/);
      ids.push((response.body as DraftResponse).request.id);
    }
    const files = await database.requestAttachment.findMany({
      where: { checksum },
    });
    expect(files).toHaveLength(2);
    expect(await database.attachmentBlob.count({ where: { checksum } })).toBe(
      1,
    );
    const file = files.find((f) => f.requestId === ids[0])!;
    const path = (id: string) => '/requests/' + id + '/attachments/' + file.id;
    await agent('ha')
      .get(path(ids[1]))
      .set(assignmentHeader, accounts.ha)
      .expect(404);
    await agent('dung')
      .get(path(ids[0]))
      .set(assignmentHeader, accounts.dung)
      .expect(404);
    const data = await agent('ha')
      .get(path(ids[0]))
      .set(assignmentHeader, accounts.ha)
      .buffer(true)
      .parse(readBinary)
      .expect(200);
    expect(data.body).toEqual(bytes);
    await agent('ha')
      .get('/profile/storage')
      .set(assignmentHeader, accounts.ha)
      .expect(403);
    const usage = await agent('an')
      .get('/profile/storage')
      .set(assignmentHeader, accounts.an)
      .expect(200);
    expect(usage.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ savedBytes: expect.any(Number) }),
      ]),
    );
    expect(
      (usage.body as { savedBytes: number }[]).some(
        (u) => u.savedBytes >= bytes.length,
      ),
    ).toBe(true);
  });

  it('pins attachments to each submission round and checks owner and task access', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const requestId = randomUUID();
    const oldFile = Buffer.from('%PDF-1.4\nold quote\n%%EOF');
    const newFile = Buffer.from('%PDF-1.4\nnew quote\n%%EOF');
    const firstInput = {
      requestId,
      formTemplateId,
      templateVersion: 1,
      values: readyValues,
    };
    const send = (file: Buffer) =>
      agent('ha')
        .post('/requests/submit-with-attachments')
        .set(assignmentHeader, accounts.ha)
        .field('payload', JSON.stringify(firstInput))
        .attach('files', file, 'bao-gia-cu.pdf');

    await send(oldFile).expect(201);
    await send(oldFile).expect(201);
    await send(newFile).expect(409);
    expect(
      await database.requestAttachment.count({ where: { requestId } }),
    ).toBe(1);
    const a = await database.requestAttachment.findFirstOrThrow({
      where: { requestId },
    });
    const firstTask = await findTask(requestId, 'dung');

    const ownerRound = (round: number) =>
      `/requests/${requestId}/submissions/${round}`;
    const ownerFile = (round: number, id: string) =>
      ownerRound(round) + '/attachments/' + id;
    const taskFile = (taskId: string, id: string) =>
      `/approval-tasks/${taskId}/attachments/${id}`;
    const download = (
      account: Account,
      path: string,
      assignment = accounts[account],
    ) => agent(account).get(path).set(assignmentHeader, assignment);

    const first = await download('ha', ownerRound(1)).expect(200);
    expect(first.body).toMatchObject({
      attachments: [
        { id: a.id, fileName: 'bao-gia-cu.pdf', sizeBytes: oldFile.length },
      ],
    });
    expect(first.text).not.toContain('"content"');
    const bytes = await download('dung', taskFile(firstTask.id, a.id))
      .buffer(true)
      .parse(readBinary)
      .expect(200)
      .expect('Content-Type', /application\/pdf/)
      .expect('X-Content-Type-Options', 'nosniff')
      .expect('Content-Disposition', /attachment.*bao-gia-cu[.]pdf/);
    expect(bytes.body).toEqual(oldFile);
    await download('ha', ownerFile(1, a.id), haSecondaryAssignmentId).expect(
      404,
    );
    await download('an', taskFile(firstTask.id, a.id)).expect(404);

    await agent('dung')
      .post(`/approval-tasks/${firstTask.id}/request-revision`)
      .set(assignmentHeader, accounts.dung)
      .send({ reason: 'Cập nhật báo giá.' })
      .expect(200);
    const draft = await getDraft('ha', requestId).expect(200);
    const version = (draft.body as DraftResponse).request.draftVersion;
    const draftFileBase = `/requests/${requestId}/attachments`;
    await agent('ha')
      .delete(draftFileBase + '/' + a.id)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedDraftVersion: version })
      .expect(200, { draftVersion: version + 1, attachments: [] });

    const upload = (buffer: Buffer, version: number) =>
      agent('ha')
        .post(draftFileBase)
        .set(assignmentHeader, accounts.ha)
        .field('payload', JSON.stringify({ expectedDraftVersion: version }))
        .attach('files', buffer, 'bao-gia-moi.pdf');
    await upload(Buffer.from('fake PDF'), version + 1).expect(400);
    await upload(newFile, version).expect(409);
    await upload(newFile, version + 1).expect(201);
    const b = await database.requestAttachment.findFirstOrThrow({
      where: { requestId, archivedAt: null },
    });
    await submitDraft('ha', requestId, version + 2).expect(200);

    const secondTask = await database.approvalTask.findFirstOrThrow({
      where: {
        requestId,
        stepRun: { round: 2 },
        assigneeAssignmentId: accounts.dung,
      },
    });
    const second = await download('ha', ownerRound(2)).expect(200);
    expect(second.body).toMatchObject({
      attachments: [{ id: b.id, fileName: 'bao-gia-moi.pdf' }],
    });
    await download('ha', ownerFile(2, a.id)).expect(404);
    await download('ha', ownerFile(1, b.id)).expect(404);
    await download('dung', taskFile(secondTask.id, a.id)).expect(404);
    await download('dung', taskFile(firstTask.id, b.id)).expect(404);
    const retained = await download('dung', taskFile(firstTask.id, a.id))
      .buffer(true)
      .parse(readBinary)
      .expect(200);
    expect(retained.body).toEqual(oldFile);
    await getApprovalTask('dung', secondTask.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          round: 2,
          request: { attachments: [{ id: b.id }] },
        });
      });
  });

  it('serializes submission with file removal on the same draft version', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const created = await agent('ha')
      .post('/requests/drafts-with-attachments')
      .set(assignmentHeader, accounts.ha)
      .field(
        'payload',
        JSON.stringify({
          formTemplateId,
          templateVersion: 1,
          values: readyValues,
        }),
      )
      .attach('files', Buffer.from('%PDF-1.4\nrace\n%%EOF'), 'bao-gia.pdf')
      .expect(201);
    const { id, draftVersion } = (created.body as DraftResponse).request;
    const file = await database.requestAttachment.findFirstOrThrow({
      where: { requestId: id },
    });
    const [submit, remove] = await Promise.all([
      submitDraft('ha', id, draftVersion),
      agent('ha')
        .delete(`/requests/${id}/attachments/${file.id}`)
        .set(assignmentHeader, accounts.ha)
        .send({ expectedDraftVersion: draftVersion }),
    ]);
    expect([submit.status, remove.status].sort()).toEqual([200, 409]);
    const attached = await database.submissionAttachment.count({
      where: { requestId: id, round: 1 },
    });
    expect(attached).toBe(submit.status === 200 ? 1 : 0);
  });

  it('counts weekdays for HR, uses inclusive bounds, and keeps the result from each round', async () => {
    const leaveFields = [
      { key: 'leave_from', label: 'Từ ngày', type: 'DATE', isRequired: true },
      { key: 'leave_until', label: 'Đến ngày', type: 'DATE', isRequired: true },
    ];
    const leaveDaysConfig = {
      startFieldKey: 'leave_from',
      endFieldKey: 'leave_until',
      method: 'WEEKDAYS',
    };
    const formTemplateId = await publishCompanyTemplate(
      2,
      leaveFields,
      leaveDaysConfig,
    );
    const workflowId = await activateWorkflow(formTemplateId, 2, [
      {
        name: 'Quản lý kiểm tra',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
      {
        name: 'HR duyệt',
        mode: 'ALL',
        approverRules: [{ type: 'ASSIGNMENT', assignmentId: accounts.an }],
        conditionConfig: {
          conditionMode: 'ALL',
          conditions: [
            { fieldKey: '@leaveDays', operator: 'BETWEEN', value: [3, 5] },
          ],
        },
      },
    ]);
    await agent('ha')
      .get(`${templatesPath}/active/${formTemplateId}`)
      .set(assignmentHeader, accounts.ha)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ data: { leaveDaysConfig } });
      });

    const send = (id: string, values: Record<string, unknown>) =>
      agent('ha')
        .post(`${requestsPath}/submit`)
        .set(assignmentHeader, accounts.ha)
        .send({ requestId: id, formTemplateId, templateVersion: 2, values });
    const snapshot = (id: string, round: number) =>
      agent('ha')
        .get(`${requestsPath}/${id}/submissions/${round}`)
        .set(assignmentHeader, accounts.ha);
    const assertCount = async (
      id: string,
      round: number,
      leaveDays: number,
    ) => {
      await snapshot(id, round)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            round,
            formData: { computed: { leaveDays } },
          });
        });
    };

    // 04/12 is Friday. 05/12 and 06/12 are not counted.
    const start = '2026-12-04';
    const weekendRequest = randomUUID();
    await send(weekendRequest, {
      leave_from: '2026-12-05',
      leave_until: '2026-12-06',
    }).expect(201);
    await assertCount(weekendRequest, 1, 0);
    const endForFive = '2026-12-10';
    await send(randomUUID(), {
      leave_from: '2026-12-07',
      leave_until: start,
    }).expect(400);
    await send(randomUUID(), {
      leave_from: start,
      leave_until: endForFive,
      '@leaveDays': 1,
    }).expect(400);

    let firstRequestId: string | undefined;
    for (const { end, days } of [
      { end: start, days: 1 },
      { end: '2026-12-07', days: 2 },
      { end: '2026-12-08', days: 3 },
      { end: endForFive, days: 5 },
      { end: '2026-12-11', days: 6 },
    ]) {
      const id = randomUUID();
      await send(id, { leave_from: start, leave_until: end }).expect(201);
      await assertCount(id, 1, days);
      await approveTask('dung', (await findTask(id, 'dung')).id).expect(200);
      const entersHr = days >= 3 && days <= 5;
      const hr = await database.workflowStepRun.findFirstOrThrow({
        where: { requestId: id, round: 1, step: { stepIndex: 2 } },
        include: { tasks: true },
      });
      expect(hr).toMatchObject({
        workflowId,
        status: entersHr ? 'RUNNING' : 'SKIPPED',
        conditionMatched: entersHr,
        tasks: entersHr ? [{ assigneeAssignmentId: accounts.an }] : [],
      });
      if (days === 3) firstRequestId = id;
    }

    if (!firstRequestId) throw new Error('Expected a 3-day leave request');
    const id = firstRequestId;
    const oldHrTask = await findTask(id, 'an');
    await agent('an')
      .post(`${approvalTasksPath}/${oldHrTask.id}/request-revision`)
      .set(assignmentHeader, accounts.an)
      .send({ reason: 'Cập nhật ngày kết thúc.' })
      .expect(200);
    const draft = await getDraft('ha', id).expect(200);
    await agent('ha')
      .post(`${requestsPath}/${id}/submit`)
      .set(assignmentHeader, accounts.ha)
      .send({
        expectedDraftVersion: (draft.body as DraftResponse).request
          .draftVersion,
        values: { leave_from: start, leave_until: endForFive },
      })
      .expect(200);

    await assertCount(id, 1, 3);
    await assertCount(id, 2, 5);
    await getApprovalTask('an', oldHrTask.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          round: 1,
          request: { formData: { computed: { leaveDays: 3 } } },
        });
      });
    const managerRoundTwo = await database.approvalTask.findFirstOrThrow({
      where: {
        requestId: id,
        assigneeAssignmentId: accounts.dung,
        stepRun: { round: 2 },
      },
    });
    await approveTask('dung', managerRoundTwo.id).expect(200);
    await expect(
      database.workflowStepRun.findFirstOrThrow({
        where: { requestId: id, round: 2, step: { stepIndex: 2 } },
      }),
    ).resolves.toMatchObject({ status: 'RUNNING', conditionMatched: true });
  });

  it('validates the leave fields and range bounds on the pinned template revision', async () => {
    const config = {
      startFieldKey: 'begin',
      endFieldKey: 'finish',
      method: 'WEEKDAYS',
    };
    const requiredDates = [
      { key: 'begin', label: 'Ngày đầu', type: 'DATE', isRequired: true },
      { key: 'finish', label: 'Ngày cuối', type: 'DATE', isRequired: true },
    ];
    await agent('an')
      .post(templatesPath)
      .set(assignmentHeader, accounts.an)
      .send({
        code: 'INVALID_LEAVE_' + randomUUID().replaceAll('-', '').toUpperCase(),
        name: 'Mẫu ngày nghỉ sai',
        fields: [requiredDates[0], { ...requiredDates[1], isRequired: false }],
        leaveDaysConfig: config,
      })
      .expect(400)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ code: 'INVALID_LEAVE_DAYS_FIELDS' });
      });

    const templateIds = [
      await publishCompanyTemplate(1, requiredDates, config),
      await publishCompanyTemplate(1, requiredDates),
    ];
    for (const [index, formTemplateId] of templateIds.entries()) {
      const id = await activateWorkflow(formTemplateId, 1);
      const copied = await agent('an')
        .post(`${workflowsPath}/${id}/drafts`)
        .set(assignmentHeader, accounts.an)
        .send({})
        .expect(201);
      const { id: draftId } = (copied.body as CreatedTemplate).data;
      const step = await agent('an')
        .post(`${workflowsPath}/${draftId}/steps`)
        .set(assignmentHeader, accounts.an)
        .send({
          name: 'HR duyệt',
          mode: 'ALL',
          approverRules: [{ type: 'DIRECT_MANAGER' }],
        })
        .expect(201);
      const { id: stepId } = (step.body as CreatedTemplate).data;
      const sendCondition = (value: number[]) =>
        agent('an')
          .put(`${workflowsPath}/${draftId}/steps/${stepId}/conditions`)
          .set(assignmentHeader, accounts.an)
          .send({
            conditionMode: 'ALL',
            conditions: [
              { fieldKey: '@leaveDays', operator: 'BETWEEN', value },
            ],
          });
      await sendCondition([5, 3]).expect(400);
      await sendCondition([3, 5]).expect(index === 0 ? 200 : 400);
    }
  });

  it('returns a submitted request for editing and starts a clean round on the same ID', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    const workflowId = await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Quản lý kiểm tra',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
      {
        name: 'Ban giám đốc duyệt',
        mode: 'ALL',
        approverRules: [
          { type: 'ASSIGNMENT', assignmentId: accounts.an },
          { type: 'ASSIGNMENT', assignmentId: accounts.binh },
        ],
      },
    ]);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const originalManagerTask = await findTask(id, 'dung');
    await approveTask('dung', originalManagerTask.id, {
      comment: 'Kiểm tra vòng đầu',
    }).expect(200);
    const originalApproval = await findTask(id, 'dung');
    const oldAnTask = await findTask(id, 'an');
    const oldBinhTask = await findTask(id, 'binh');
    const revision = (account: Account, reason: string) =>
      agent(account)
        .post(`${approvalTasksPath}/${oldAnTask.id}/request-revision`)
        .set(assignmentHeader, accounts[account])
        .send({ reason });
    await revision('an', '   ').expect(400);
    await revision('binh', 'Sai người xử lý').expect(404);
    await revision('an', '  Bổ sung chi phí dự kiến  ').expect(200);
    await revision('an', 'Bổ sung chi phí dự kiến').expect(200);
    expect(
      await listNotifications('ha')
        .expect(200)
        .then((result): unknown => result.body),
    ).toMatchObject({
      data: expect.arrayContaining([
        expect.objectContaining({
          requestId: id,
          type: 'REQUEST_REVISION_REQUESTED',
        }),
      ]),
    });
    expect(
      await database.notification.count({
        where: {
          requestId: id,
          type: 'REQUEST_REVISION_REQUESTED',
          recipientAssignmentId: accounts.ha,
        },
      }),
    ).toBe(1);
    expect((await findTask(id, 'binh')).status).toBe('CANCELLED');
    await approveTask('binh', oldBinhTask.id).expect(409);
    await getDraft('ha', id, haSecondaryAssignmentId).expect(404);
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: { id, status: 'NEEDS_REVISION', currentRound: 1 },
          canRevise: true,
          revisionReason: 'Bổ sung chi phí dự kiến',
        });
      });
    const draft = await getDraft('ha', id).expect(200);
    const expected = (draft.body as DraftResponse).request.draftVersion;
    await saveDraft(id, draftVersion, readyValues).expect(409);
    const newValues = { ...readyValues, amount: 2500000 };
    const saved = await saveDraft(id, expected, newValues).expect(200);
    const savedVersion = (saved.body as DraftResponse).request.draftVersion;
    await agent('ha')
      .post(`${requestsPath}/${id}/submit`)
      .set(assignmentHeader, accounts.ha)
      .send({ expectedDraftVersion: savedVersion, values: {} })
      .expect(400);
    await getApprovalTask('an', oldAnTask.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          round: 1,
          request: { formData: { values: readyValues } },
          canApprove: false,
          canRequestRevision: false,
        });
      });

    const responses = await Promise.all([
      submitDraft('ha', id, savedVersion),
      submitDraft('ha', id, savedVersion),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(responses.find(({ status }) => status === 200)?.body).toMatchObject({
      request: { id, workflowId, currentRound: 2, status: 'PENDING' },
      stepRun: { stepIndex: 1, status: 'RUNNING' },
    });
    expect(
      await database.approvalTask.findUniqueOrThrow({
        where: { id: originalManagerTask.id },
      }),
    ).toEqual(originalApproval);
    await revision('an', 'Bổ sung chi phí dự kiến').expect(409);

    const newManagerTask = await database.approvalTask.findFirstOrThrow({
      where: {
        requestId: id,
        assigneeAssignmentId: accounts.dung,
        stepRun: { round: 2 },
      },
    });
    expect(newManagerTask.id).not.toBe(originalManagerTask.id);
    await getApprovalTask('dung', newManagerTask.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          round: 2,
          request: { formData: { values: newValues } },
        });
      });
    await getProgress('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          currentRound: 2,
          currentStepIndex: 1,
          rounds: [
            {
              round: 2,
              steps: [{ status: 'RUNNING' }, { status: 'NOT_STARTED' }],
            },
            {
              round: 1,
              steps: [
                { status: 'APPROVED' },
                {
                  status: 'REVISION_REQUESTED',
                  tasks: expect.arrayContaining([
                    expect.objectContaining({
                      status: 'REVISION_REQUESTED',
                      revisionReason: 'Bổ sung chi phí dự kiến',
                    }),
                    expect.objectContaining({ status: 'CANCELLED' }),
                  ]),
                },
              ],
            },
          ],
        });
      });
    await agent('ha')
      .get(`${requestsPath}/${id}/submissions/1`)
      .set(assignmentHeader, accounts.ha)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          round: 1,
          formData: { values: readyValues },
        });
      });
    await agent('ha')
      .get(`${requestsPath}/${id}/submissions/1`)
      .set(assignmentHeader, haSecondaryAssignmentId)
      .expect(404);

    await approveTask('dung', newManagerTask.id).expect(200);
    for (const account of ['an', 'binh'] as const) {
      const task = await database.approvalTask.findFirstOrThrow({
        where: {
          requestId: id,
          assigneeAssignmentId: accounts[account],
          stepRun: { round: 2 },
        },
      });
      await approveTask(account, task.id).expect(200);
    }
    await getSubmitted('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          request: { id, status: 'APPROVED', currentRound: 2 },
        });
      });
    const logs = await database.auditLog.findMany({
      where: {
        requestId: id,
        eventType: {
          in: ['APPROVAL_TASK_REVISION_REQUESTED', 'REQUEST_RESUBMITTED'],
        },
      },
      orderBy: { occurredAt: 'asc' },
      select: { eventType: true },
    });
    expect(logs).toEqual([
      { eventType: 'APPROVAL_TASK_REVISION_REQUESTED' },
      { eventType: 'REQUEST_RESUBMITTED' },
    ]);
  });

  it('ends an ALL step on rejection, preserves earlier approvals and returns the saved decision on retry', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1, [
      {
        name: 'Ba người duyệt',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: accounts.an },
          { type: 'ASSIGNMENT', assignmentId: accounts.binh },
        ],
      },
      {
        name: 'Bước kế tiếp',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
    ]);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const dungTask = await findTask(id, 'dung');
    const anTask = await findTask(id, 'an');
    await approveTask('an', anTask.id).expect(200);
    const previousApproval = await findTask(id, 'an');

    const response = await rejectTask('dung', dungTask.id, {
      reason: '  Thiếu chứng từ  ',
    }).expect(200);
    expect(response.body).toMatchObject({
      task: {
        id: dungTask.id,
        status: 'REJECTED',
        decisionComment: 'Thiếu chứng từ',
        actorAssignmentId: accounts.dung,
      },
      step: { status: 'REJECTED' },
      request: { id, status: 'REJECTED' },
      canApprove: false,
      canReject: false,
    });
    const decision = await findTask(id, 'dung');
    expect(decision.decidedAt).toBeInstanceOf(Date);
    const notices = await listResultNotifications(id);
    expect(notices).toMatchObject([
      {
        requestId: id,
        approvalTaskId: null,
        recipientAssignmentId: accounts.ha,
        type: 'REQUEST_REJECTED',
        message: `Đơn “${firstName}” của bạn đã bị từ chối.`,
        createdAt: decision.decidedAt,
        readAt: null,
      },
    ]);
    const log = await database.auditLog.findUniqueOrThrow({
      where: { approvalTaskId: dungTask.id },
    });
    expect(log).toMatchObject({
      requestId: id,
      actorAssignmentId: accounts.dung,
      eventType: 'APPROVAL_TASK_REJECTED',
      occurredAt: decision.decidedAt,
    });
    expect(await findTask(id, 'an')).toEqual(previousApproval);
    expect(await findTask(id, 'binh')).toMatchObject({
      status: 'CANCELLED',
      decidedAt: null,
    });
    const runs = await database.workflowStepRun.findMany({
      where: { requestId: id },
    });
    expect(runs.map(({ status }) => status)).toEqual(['REJECTED']);
    expect(runs[0].completedAt).toEqual(decision.decidedAt);

    await getProgress('ha', id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          status: 'REJECTED',
          currentStepIndex: null,
          steps: [
            {
              status: 'REJECTED',
              tasks: expect.arrayContaining([
                {
                  assigneeName: 'Dũng',
                  assigneePositionName: 'Trưởng phòng',
                  assigneeUnitName: 'Phòng Công nghệ thông tin',
                  status: 'REJECTED',
                  decidedAt: decision.decidedAt?.toISOString(),
                  rejectionReason: 'Thiếu chứng từ',
                },
              ]) as unknown,
            },
            {
              status: 'NOT_REACHED',
              enteredAt: null,
              completedAt: null,
              tasks: [],
            },
          ],
        });
      });

    const retry = await rejectTask('dung', dungTask.id, {
      reason: 'Thiếu chứng từ',
    }).expect(200);
    expect(retry.body).toEqual(response.body);
    expect(await findTask(id, 'dung')).toEqual(decision);
    expect(await listResultNotifications(id)).toEqual(notices);
    await rejectTask('dung', dungTask.id, { reason: 'Lý do khác' }).expect(409);
    expect(
      await database.auditLog.findUnique({
        where: { approvalTaskId: dungTask.id },
      }),
    ).toEqual(log);
    expect(await database.auditLog.count({ where: { requestId: id } })).toBe(3);
  });

  it.each(['APPROVED', 'REJECTED'] as const)(
    'keeps an ANY step open after one rejection and accepts a final %s decision',
    async (outcome) => {
      const formTemplateId = await publishCompanyTemplate(1, editableFields);
      await activateWorkflow(formTemplateId, 1, [
        {
          name: 'Một người duyệt',
          mode: 'ANY',
          approverRules: [
            { type: 'DIRECT_MANAGER' },
            { type: 'ASSIGNMENT', assignmentId: accounts.an },
          ],
        },
      ]);
      const { id, draftVersion } = await openReadyDraft(formTemplateId);
      await submitDraft('ha', id, draftVersion).expect(200);
      const dungTask = await findTask(id, 'dung');
      const anTask = await findTask(id, 'an');

      await rejectTask('dung', dungTask.id, { reason: 'Cần đối chiếu lại' })
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            task: { status: 'REJECTED' },
            step: { status: 'RUNNING' },
            request: { status: 'PENDING', decidedAt: null },
          });
        });
      const firstDecision = await findTask(id, 'dung');
      expect((await findTask(id, 'an')).status).toBe('PENDING');
      expect(await listResultNotifications(id)).toEqual([]);
      expect(
        await database.auditLog.findUnique({
          where: { approvalTaskId: dungTask.id },
        }),
      ).toMatchObject({
        requestId: id,
        actorAssignmentId: accounts.dung,
        eventType: 'APPROVAL_TASK_REJECTED',
        occurredAt: firstDecision.decidedAt,
      });
      await getProgress('ha', id)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            status: 'PENDING',
            currentStepIndex: 1,
            steps: [
              {
                status: 'RUNNING',
                mode: 'ANY',
                tasks: expect.arrayContaining([
                  expect.objectContaining({
                    status: 'REJECTED',
                    rejectionReason: 'Cần đối chiếu lại',
                  }),
                  expect.objectContaining({
                    status: 'PENDING',
                    rejectionReason: null,
                  }),
                ]) as unknown,
              },
            ],
          });
        });

      const finalDecision =
        outcome === 'APPROVED'
          ? approveTask('an', anTask.id)
          : rejectTask('an', anTask.id, { reason: 'Cần bổ sung thông tin' });
      await finalDecision.expect(200).expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          task: { status: outcome },
          step: { status: outcome },
          request: { status: outcome },
        });
      });
      const decidedRequest = await database.request.findUniqueOrThrow({
        where: { id },
      });
      expect(await listResultNotifications(id)).toMatchObject([
        {
          recipientAssignmentId: accounts.ha,
          type:
            outcome === 'APPROVED' ? 'REQUEST_APPROVED' : 'REQUEST_REJECTED',
          createdAt: decidedRequest.decidedAt,
          readAt: null,
        },
      ]);
      expect(await findTask(id, 'dung')).toEqual(firstDecision);
    },
  );

  it('requires a nonblank rejection reason and the separate REQUEST_REJECT permission', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const task = await findTask(id, 'dung');
    for (const body of [
      {},
      { reason: '   ' },
      { reason: 123 },
      { reason: 'x'.repeat(1001) },
    ]) {
      await rejectTask('dung', task.id, body).expect(400);
    }
    await rejectTask('an', task.id, { reason: 'Sai người xử lý' }).expect(404);
    await getApprovalTask('dung', task.id)
      .expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({ canApprove: true, canReject: true });
      });

    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUEST_APPROVER' },
      select: { id: true },
    });
    const permission = await database.permission.findUniqueOrThrow({
      where: { code: 'REQUEST_REJECT' },
      select: { id: true },
    });
    const link = { systemRoleId: role.id, permissionId: permission.id };
    await database.rolePermission.delete({
      where: { systemRoleId_permissionId: link },
    });
    try {
      await getApprovalTask('dung', task.id)
        .expect(200)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({ canApprove: true, canReject: false });
        });
      await rejectTask('dung', task.id, { reason: 'Thiếu giấy tờ' })
        .expect(403)
        .expect(({ body }: { body: unknown }) => {
          expect(body).toMatchObject({
            code: 'APPROVAL_TASK_REJECT_FORBIDDEN',
          });
        });
      expect(await findTask(id, 'dung')).toEqual(task);
    } finally {
      await database.rolePermission.create({ data: link });
    }
  });

  it('records exactly one decision when approval and rejection race on the same task', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const task = await findTask(id, 'dung');
    const [approved, rejected] = await Promise.all([
      approveTask('dung', task.id, { comment: 'Đã kiểm tra' }),
      rejectTask('dung', task.id, { reason: 'Thiếu chứng từ' }),
    ]);
    expect([approved.status, rejected.status].sort()).toEqual([200, 409]);
    const outcome = approved.status === 200 ? 'APPROVED' : 'REJECTED';
    const recorded = await findTask(id, 'dung');
    expect(recorded).toMatchObject({
      status: outcome,
      actorAssignmentId: accounts.dung,
      decisionComment:
        outcome === 'APPROVED' ? 'Đã kiểm tra' : 'Thiếu chứng từ',
    });
    expect(
      await database.auditLog.findMany({
        where: { requestId: id },
        orderBy: { occurredAt: 'asc' },
      }),
    ).toMatchObject([
      { eventType: 'REQUEST_SUBMITTED' },
      {
        requestId: id,
        approvalTaskId: task.id,
        actorAssignmentId: accounts.dung,
        eventType:
          outcome === 'APPROVED'
            ? 'APPROVAL_TASK_APPROVED'
            : 'APPROVAL_TASK_REJECTED',
        occurredAt: recorded.decidedAt,
      },
    ]);
    expect(
      (await database.request.findUniqueOrThrow({ where: { id } })).status,
    ).toBe(outcome);
    expect(
      (
        await database.workflowStepRun.findUniqueOrThrow({
          where: { id: task.stepRunId },
        })
      ).status,
    ).toBe(outcome);
  });

  it('rolls back the decision, audit log and result notification when finishing fails', async () => {
    const formTemplateId = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(formTemplateId, 1);
    const { id, draftVersion } = await openReadyDraft(formTemplateId);
    await submitDraft('ha', id, draftVersion).expect(200);
    const task = await findTask(id, 'dung');

    const execution = app.get(WorkflowExecutionService);
    const original = execution.completeApprovedStep.bind(execution);
    let createdNotices = 0;
    const completeStep = jest
      .spyOn(execution, 'completeApprovedStep')
      .mockImplementationOnce(async (tx, stepRunId, at) => {
        await original(tx, stepRunId, at);
        createdNotices = await tx.notification.count({
          where: { requestId: id, approvalTaskId: null },
        });
        throw new Error('Rollback after finishing the request');
      });
    try {
      await approveTask('dung', task.id).expect(500);
    } finally {
      completeStep.mockRestore();
    }

    expect(createdNotices).toBe(1);
    expect(await findTask(id, 'dung')).toEqual(task);
    expect(
      await database.request.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: 'PENDING', decidedAt: null });
    expect(await database.auditLog.count({ where: { requestId: id } })).toBe(1);
    expect(await listResultNotifications(id)).toEqual([]);

    await approveTask('dung', task.id).expect(200);
    expect(await database.auditLog.count({ where: { requestId: id } })).toBe(2);
    expect(await listResultNotifications(id)).toMatchObject([
      { recipientAssignmentId: accounts.ha, type: 'REQUEST_APPROVED' },
    ]);
  });

  it.each(['APPROVED', 'REJECTED'] as const)(
    'rejects cancellation of a %s request',
    async (status) => {
      const formTemplateId = await publishCompanyTemplate(1, editableFields);
      await activateWorkflow(formTemplateId, 1);
      const { id, draftVersion } = await openReadyDraft(formTemplateId);
      await submitDraft('ha', id, draftVersion).expect(200);
      const decided = await database.request.update({
        where: { id },
        data: { status, decidedAt: new Date() },
      });

      await cancelRequest('ha', id, 'PENDING').expect(409);
      expect(
        await database.request.findUniqueOrThrow({ where: { id } }),
      ).toEqual(decided);
    },
  );
  it('delegates pending and new tasks once, retains deadlines, checks scope and preserves participant comments', async () => {
    const form = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(form, 1, [
      {
        name: 'Duyệt theo ủy quyền',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
        sla: { slaMinutes: 60, remindBeforeMinutes: 15 },
      },
    ]);
    const submit = async () => {
      const draft = await openReadyDraft(form);
      await submitDraft('ha', draft.id, draft.draftVersion).expect(200);
      return draft.id;
    };
    const path = '/operations/delegations';
    const schedule = (target: string) =>
      agent('dung')
        .post(path)
        .set(assignmentHeader, accounts.dung)
        .send({
          delegateAssignmentId: target,
          reason: 'Công tác',
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        });
    await agent('ha').get(path).set(assignmentHeader, accounts.ha).expect(403);
    await agent('dung')
      .get('/operations/directory')
      .set(assignmentHeader, accounts.dung)
      .expect(200);
    await agent('dung')
      .post(path)
      .set(assignmentHeader, accounts.dung)
      .send({
        delegateAssignmentId: accounts.binh,
        reason: 'Quá dài',
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 91 * 86400000).toISOString(),
      })
      .expect(400);
    await schedule(accounts.dung).expect(400);
    await schedule(accounts.chi).expect(400);
    const first = await submit();
    const original = await findTask(first, 'dung');
    const result = await Promise.all([
      schedule(accounts.binh),
      schedule(accounts.binh),
    ]);
    const created = result.find((r) => r.status === 201)?.body as {
      id: string;
    };
    delegationIds.push(created.id);
    expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
    await agent('dung')
      .post('/operations/sla/run')
      .set(assignmentHeader, accounts.dung)
      .expect(403);
    await agent('an')
      .post('/operations/sla/run')
      .set(assignmentHeader, accounts.an)
      .expect(201);
    const moved = await findTask(first, 'binh');
    expect(moved).toMatchObject({
      id: original.id,
      dueAt: original.dueAt,
      delegationId: created.id,
    });
    const protectedForm = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(protectedForm, 1, [
      {
        name: 'Không gộp hai người duyệt',
        mode: 'ALL',
        approverRules: [
          { type: 'DIRECT_MANAGER' },
          { type: 'ASSIGNMENT', assignmentId: accounts.binh },
        ],
      },
    ]);
    const guarded = await openReadyDraft(protectedForm);
    await submitDraft('ha', guarded.id, guarded.draftVersion).expect(200);
    expect((await findTask(guarded.id, 'dung')).delegationId).toBeNull();
    expect((await findTask(guarded.id, 'binh')).delegationId).toBeNull();
    const second = await submit();
    expect((await findTask(second, 'binh')).delegationId).toBe(created.id);
    const comments = '/requests/' + first + '/comments';
    await agent('ha')
      .post(comments)
      .set(assignmentHeader, accounts.ha)
      .send({ body: '  ' })
      .expect(400);
    await agent('ha')
      .post(comments)
      .set(assignmentHeader, accounts.ha)
      .send({ body: 'Xin xem giúp' })
      .expect(201);
    await agent('dung')
      .get(comments)
      .set(assignmentHeader, accounts.dung)
      .expect(404);
    const notes = await agent('binh')
      .get(comments)
      .set(assignmentHeader, accounts.binh)
      .expect(200);
    expect(notes.body).toMatchObject([{ body: 'Xin xem giúp' }]);
    await approveTask('binh', moved.id).expect(200);
    const range = {
      from: new Date(Date.now() - 86400000).toISOString(),
      to: new Date(Date.now() + 1000).toISOString(),
    };
    await agent('ha')
      .get('/operations/metrics')
      .query(range)
      .set(assignmentHeader, accounts.ha)
      .expect(403);
    await agent('an')
      .get('/operations/metrics')
      .query({ ...range, to: range.from })
      .set(assignmentHeader, accounts.an)
      .expect(400);
    const report = await agent('an')
      .get('/operations/metrics')
      .query(range)
      .set(assignmentHeader, accounts.an)
      .expect(200);
    expect(report.body).toMatchObject({
      bottlenecks: expect.arrayContaining([
        expect.objectContaining({
          name: 'Duyệt theo ủy quyền',
          samples: 2,
          waiting: 1,
          breached: 0,
        }),
      ]),
    });
    await agent('dung')
      .post(path + '/' + created.id + '/revoke')
      .set(assignmentHeader, accounts.dung)
      .expect(201);
    expect((await findTask(second, 'binh')).delegationId).toBe(created.id);
    expect((await findTask(await submit(), 'dung')).delegationId).toBeNull();
  }, 20000);

  it('serves a batch directory and checks role visibility', async () => {
    const list = await agent('an')
      .get('/employees/directory/roles')
      .set(assignmentHeader, accounts.an)
      .expect(200);
    expect(list.body).toMatchObject({
      data: expect.arrayContaining([
        expect.objectContaining({
          assignments: expect.arrayContaining([
            expect.objectContaining({
              id: accounts.dung,
              roleAssignments: expect.arrayContaining([
                expect.objectContaining({
                  systemRole: expect.objectContaining({
                    code: 'REQUEST_APPROVER',
                  }),
                }),
              ]),
            }),
          ]),
        }),
      ]),
    });
    await agent('ha')
      .get('/employees/directory/roles')
      .set(assignmentHeader, accounts.ha)
      .expect(403);
  });
  it('allows a deputy to decide only delegated tasks and records both identities', async () => {
    const form = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(form, 1, [
      {
        name: 'Duyệt thay',
        mode: 'ALL',
        approverRules: [{ type: 'DIRECT_MANAGER' }],
      },
    ]);
    const requester = await database.systemRole.findUniqueOrThrow({
      where: { code: 'REQUESTER' },
    });
    const grant = await database.roleAssignment.create({
      data: {
        systemRoleId: requester.id,
        employeeAssignmentId: accounts.minh,
        validFrom: new Date(),
        scopeType: 'ORGANIZATIONAL_UNIT',
      },
    });
    const submit = async () => {
      const requestId = randomUUID();
      await agent('minh')
        .post('/requests/submit')
        .set(assignmentHeader, accounts.minh)
        .send({
          requestId,
          formTemplateId: form,
          templateVersion: 1,
          values: readyValues,
        })
        .expect(201);
      return requestId;
    };
    try {
      const other = await findTask(await submit(), 'dung');
      const schedule = await agent('dung')
        .post('/operations/delegations')
        .set(assignmentHeader, accounts.dung)
        .send({
          delegateAssignmentId: accounts.ha,
          reason: 'Nghỉ phép',
          startsAt: new Date(Date.now() - 1000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        })
        .expect(201);
      const sid = (schedule.body as { id: string }).id;
      delegationIds.push(sid);
      const own = await openReadyDraft(form);
      await submitDraft('ha', own.id, own.draftVersion).expect(200);
      expect((await findTask(own.id, 'dung')).delegationId).toBeNull();
      const id = await submit();
      const task = await findTask(id, 'ha');
      expect(task.delegationId).toBe(sid);
      await getApprovalTask('ha', other.id).expect(404);
      await approveTask('ha', other.id).expect(404);
      await getApprovalTask('dung', task.id).expect(404);
      const detail = await getApprovalTask('ha', task.id).expect(200);
      expect(detail.body).toMatchObject({
        canApprove: true,
        canReject: true,
        task: { delegatedBy: 'Dũng', delegatedTo: 'Hà' },
      });
      const access = await agent('ha')
        .get('/employee-assignments/me/access')
        .expect(200);
      expect(access.body).toMatchObject({
        data: expect.arrayContaining([
          expect.objectContaining({
            assignmentId: accounts.ha,
            hasDelegatedTasks: true,
          }),
        ]),
      });
      const list = await agent('ha')
        .get(inboxPath)
        .set(assignmentHeader, accounts.ha)
        .expect(200);
      expect(list.body).toMatchObject({
        data: [{ taskId: task.id, delegatedBy: 'Dũng' }],
      });
      await agent('ha')
        .post('/requests/' + id + '/comments')
        .set(assignmentHeader, accounts.ha)
        .send({ body: 'Đã xem' })
        .expect(201);
      await agent('ha')
        .get('/operations/directory')
        .set(assignmentHeader, accounts.ha)
        .expect(403);
      const refused = await findTask(await submit(), 'ha');
      await rejectTask('ha', refused.id, { reason: 'Thiếu thông tin' }).expect(
        200,
      );
      const returned = await findTask(await submit(), 'ha');
      await agent('ha')
        .post('/approval-tasks/' + returned.id + '/request-revision')
        .set(assignmentHeader, accounts.ha)
        .send({ reason: 'Cần bổ sung' })
        .expect(200);
      for (const [decisionTask, status] of [
        [refused, 'REJECTED'],
        [returned, 'REVISION_REQUESTED'],
      ] as const) {
        const log = await database.auditLog.findUniqueOrThrow({
          where: { approvalTaskId: decisionTask.id },
        });
        expect(log.details).toMatchObject({
          decision: status,
          delegatedBy: 'Dũng',
          delegatedTo: 'Hà',
          actingName: 'Hà',
        });
      }
      await agent('dung')
        .post('/operations/delegations/' + sid + '/revoke')
        .set(assignmentHeader, accounts.dung)
        .expect(201);
      await approveTask('ha', task.id, { comment: 'Đồng ý' }).expect(200);
      await approveTask('ha', task.id, { comment: 'Đồng ý' }).expect(200);
      const history = await getRequestAuditLogs('an', id).expect(200);
      const events = (history.body as { data: { eventType: string }[] }).data;
      expect(events).toHaveLength(3);
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            actorName: 'Hà',
            eventType: 'APPROVAL_TASK_APPROVED',
            details: expect.objectContaining({
              delegationId: sid,
              delegatedBy: 'Dũng',
              actingName: 'Hà',
              comment: 'Đồng ý',
            }),
          }),
          expect.objectContaining({
            eventType: 'REQUEST_SUBMITTED',
            actorAssignmentId: accounts.minh,
          }),
          expect.objectContaining({
            actorName: 'Dũng',
            eventType: 'TASK_TRANSFERRED',
            details: expect.objectContaining({
              taskId: task.id,
              delegatedTo: 'Hà',
            }),
          }),
        ]),
      );
      for (const [who, side] of [
        ['dung', 'given'],
        ['ha', 'received'],
      ] as const) {
        const records = await agent(who)
          .get('/operations/delegations/history?side=' + side)
          .set(assignmentHeader, accounts[who])
          .expect(200);
        expect(records.body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              taskId: task.id,
              status: 'APPROVED',
              delegatedBy: 'Dũng',
              delegatedTo: 'Hà',
              comment: 'Đồng ý',
            }),
          ]),
        );
      }
      const progress = await getProgress('minh', id).expect(200);
      expect(JSON.stringify(progress.body)).toContain('"delegatedBy":"Dũng"');
      expect((await findTask(await submit(), 'dung')).delegationId).toBeNull();
    } finally {
      await database.roleAssignment.delete({ where: { id: grant.id } });
    }
  }, 20000);
  it('permits explicitly designated staff only for assigned tasks and stops transfers after expiry', async () => {
    const form = await publishCompanyTemplate(1, editableFields);
    await activateWorkflow(form, 1);
    const role = await database.systemRole.findUniqueOrThrow({
      where: { code: 'DELEGATION_RECIPIENT' },
    });
    const grant = await database.roleAssignment.create({
      data: {
        systemRoleId: role.id,
        employeeAssignmentId: accounts.minh,
        validFrom: new Date(),
        scopeType: 'ORGANIZATIONAL_UNIT',
      },
    });
    try {
      const schedule = await agent('dung')
        .post('/operations/delegations')
        .set(assignmentHeader, accounts.dung)
        .send({
          delegateAssignmentId: accounts.minh,
          reason: 'Đi họp',
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        })
        .expect(201);
      const sid = (schedule.body as { id: string }).id;
      delegationIds.push(sid);
      const submit = async () => {
        const d = await openReadyDraft(form);
        await submitDraft('ha', d.id, d.draftVersion).expect(200);
        return d.id;
      };
      const task = await findTask(await submit(), 'minh');
      const pending = await findTask(await submit(), 'minh');
      await database.approvalDelegation.update({
        where: { id: sid },
        data: { endsAt: new Date(Date.now() - 1000) },
      });
      expect((await findTask(await submit(), 'dung')).delegationId).toBeNull();
      await approveTask('minh', task.id).expect(200);
      await database.roleAssignment.update({
        where: { id: grant.id },
        data: { revokedAt: new Date() },
      });
      await approveTask('minh', pending.id).expect(404);
      await agent('minh')
        .get('/requests/' + pending.requestId + '/comments')
        .set(assignmentHeader, accounts.minh)
        .expect(404);
      await getApprovalTask('minh', task.id).expect(200);
    } finally {
      await database.roleAssignment.delete({ where: { id: grant.id } });
    }
  });
});
