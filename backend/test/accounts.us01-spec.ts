import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { hash } from 'bcrypt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuthRepository } from '../src/auth/auth.repository';
import { AuthService } from '../src/auth/auth.service';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';
import { MailService } from '../src/mail/mail.service';

describe('F-01 | US-01 | BR-09', () => {
  let app: INestApplication<App>;
  let db: DatabaseService;
  let config: ConfigService;
  let unit: string;
  let position: string;
  const header = 'X-Employee-Assignment-Id';
  const http = () => request(app.getHttpServer());
  const password = (key: string) =>
    config.getOrThrow<string>('F01_' + key.toUpperCase() + '_PASSWORD');
  const credentials = (key: string) => ({
    email: 'qa.' + key + '@example.com',
    password: password(key),
  });
  const person = (key: string) =>
    db.user.findUniqueOrThrow({
      where: { email: credentials(key).email },
      select: {
        id: true,
        status: true,
        assignments: {
          where: { isPrimary: true, endedAt: null },
          select: { id: true, organizationalUnitId: true, positionId: true },
        },
      },
    });
  const clients = new Set<ReturnType<typeof request.agent>>();
  async function signIn(key: string) {
    const agent = request.agent(app.getHttpServer());
    clients.add(agent);
    await agent.post('/auth/login').send(credentials(key)).expect(200);
    const user = await person(key);
    return { agent, user, assignment: user.assignments[0].id };
  }
  let admin: Awaited<ReturnType<typeof signIn>>;
  const create = (
    email: string,
    actor = admin,
    overrides: Record<string, string> = {},
  ) =>
    actor.agent
      .post('/users')
      .set(header, actor.assignment)
      .send({
        fullName: 'Nguyễn An',
        email,
        organizationalUnitId: unit,
        positionId: position,
        ...overrides,
      });
  const lock = (id: string) =>
    admin.agent
      .patch('/users/' + id + '/status')
      .set(header, admin.assignment)
      .send({ status: 'LOCKED' });
  const counts = async () => [
    await db.user.count(),
    await db.employeeAssignment.count(),
  ];

  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = ref.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0, '127.0.0.1');
    db = app.get(DatabaseService);
    config = app.get(ConfigService);
    const [target] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f01');
    expect(config.get('SMTP_HOST')).toBe('127.0.0.1');
    expect(String(config.get('SMTP_PORT'))).toBe('1025');
    const employee = await person('employee');
    unit = employee.assignments[0].organizationalUnitId;
    position = employee.assignments[0].positionId;
    admin = await signIn('admin');
    clients.delete(admin.agent);
  });
  afterEach(async () => {
    for (const agent of clients) await agent.post('/auth/logout');
    clients.clear();
  });
  afterAll(async () => {
    if (admin) await admin.agent.post('/auth/logout');
    await app?.close();
  });

  // Chỉ dọn tài khoản vừa được tạo và các bản ghi phụ thuộc của chính nó.
  async function withNewUser(
    email: string,
    check: (id: string) => Promise<void>,
  ) {
    expect(await db.user.count({ where: { email } })).toBe(0);
    const res = await create(email).expect(201);
    const body = res.body as {
      data: { id: string; email: string };
      code: string;
      emailDelivery: string;
    };
    expect(body.data.email).toBe(email);
    const userId = body.data.id;
    try {
      expect(body.code).toBe('EMPLOYEE_ACCOUNT_CREATED');
      expect(body.emailDelivery).toBe('SENT');
      await check(userId);
    } finally {
      await db.$transaction(async (tx) => {
        const user = await tx.user.findUniqueOrThrow({
          where: { id: userId, email },
          select: { assignments: { select: { id: true } } },
        });
        const ids = user.assignments.map((a) => a.id);
        await tx.authSession.deleteMany({ where: { userId } });
        await tx.auditLog.deleteMany({
          where: { actorAssignmentId: { in: ids }, eventType: 'SESSION_EVENT' },
        });
        await tx.roleAssignment.deleteMany({
          where: { employeeAssignmentId: { in: ids } },
        });
        await tx.employeeAssignment.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
      });
    }
  }

  async function browserCase(id: string, extra: Record<string, string> = {}) {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/logout-f01.mjs'],
      {
        cwd: resolve(__dirname, '../../frontend'),
        timeout: 150000,
        env: {
          ...process.env,
          NODE_ENV: 'development',
          NEXT_TELEMETRY_DISABLED: '1',
          APRO_ENV: 'qa',
          APRO_API_URL: await app.getUrl(),
          F01_UI_CASE: id,
          ...extra,
        },
      },
    );
    expect(stdout).toContain(id + ' PASS');
  }

  it('TC-US-01-01 | Cấp tài khoản và phân công chính', async () => {
    const result = await admin.agent
      .get('/users/provisioning-options')
      .set(header, admin.assignment)
      .expect(200);
    const options = result.body as {
      organizationalUnits: { id: string }[];
      positions: { id: string }[];
    };
    expect(options.organizationalUnits.some((x) => x.id === unit)).toBe(true);
    expect(options.positions.some((x) => x.id === position)).toBe(true);
    const start = Date.now();
    await withNewUser('qa.f01.01@example.com', async (id) => {
      const users = await db.user.findMany({
        where: { email: 'qa.f01.01@example.com' },
        select: {
          id: true,
          status: true,
          temporaryPasswordExpiresAt: true,
          assignments: {
            select: {
              type: true,
              isPrimary: true,
              organizationalUnitId: true,
              positionId: true,
              startedAt: true,
            },
          },
        },
      });
      expect(users).toHaveLength(1);
      const u = users[0];
      expect(u).toMatchObject({
        id,
        status: 'ACTIVE',
        assignments: [
          {
            type: 'OFFICIAL',
            isPrimary: true,
            organizationalUnitId: unit,
            positionId: position,
          },
        ],
      });
      const issued = u.assignments[0].startedAt.getTime();
      expect(issued).toBeGreaterThanOrEqual(start);
      expect(u.temporaryPasswordExpiresAt?.getTime()).toBe(issued + 86_400_000);
    });
  });

  it('TC-US-01-02 | Không tạo trùng email', async () => {
    const email = 'qa.f01.02@example.com';
    await withNewUser(email, async (id) => {
      const snapshot = () =>
        db.user.findUnique({ where: { id }, include: { assignments: true } });
      const before = await snapshot(),
        totals = await counts();
      const res = await create(email, admin, { fullName: 'Tên khác' }).expect(
        409,
      );
      expect(res.body).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS' });
      expect(await counts()).toEqual(totals);
      expect(await db.user.count({ where: { email } })).toBe(1);
      expect((await snapshot())?.fullName).toBe(before?.fullName);
      expect(JSON.stringify(await snapshot()) === JSON.stringify(before)).toBe(
        true,
      );
    });
  });

  it.each([
    [
      'TC-US-01-03',
      'Email sai định dạng',
      'qa.f01.03.example.com',
      'VALIDATION_ERROR',
    ],
    [
      'TC-US-01-04',
      'Đơn vị không tồn tại',
      'qa.f01.04@example.com',
      'INVALID_EMPLOYEE_ASSIGNMENT',
    ],
    [
      'TC-US-01-05',
      'Chức danh ngừng hoạt động',
      'qa.f01.05@example.com',
      'INVALID_EMPLOYEE_ASSIGNMENT',
    ],
    [
      'TC-US-01-06',
      'Thiếu quyền USER_CREATE',
      'qa.f01.06@example.com',
      'MISSING_PERMISSION',
    ],
  ])('%s | %s', async (id, _title, email, code) => {
    const before = await counts();
    const overrides: Record<string, string> = {};
    if (id.endsWith('-04')) overrides.organizationalUnitId = randomUUID();
    if (id.endsWith('-05'))
      overrides.positionId = (
        await db.position.findFirstOrThrow({ where: { status: 'INACTIVE' } })
      ).id;
    const actor = id.endsWith('-06') ? await signIn('employee') : admin;
    const response = await create(email, actor, overrides).expect(
      actor === admin ? 400 : 403,
    );
    expect(response.body).toMatchObject({ code });
    if (id.endsWith('-03'))
      expect(response.body).toMatchObject({ errors: [{ field: 'email' }] });
    expect(await counts()).toEqual(before);
    expect(await db.user.count({ where: { email } })).toBe(0);
  });

  it('TC-US-01-07 | Đăng nhập lần đầu bằng thư Mailpit và đổi mật khẩu', async () => {
    const email = 'qa.f01.' + randomUUID() + '@example.com';
    await withNewUser(email, async (id) => {
      await browserCase('TC-US-01-07', { F01_NEW_EMAIL: email });
      const user = await db.user.findUniqueOrThrow({ where: { id } });
      expect(user.temporaryPasswordExpiresAt).toBeNull();
    });
  }, 180000);

  it('TC-US-01-08 | Mật khẩu tạm tại T − 1 ms, T và T + 1 ms', async () => {
    const T = Date.parse('2026-12-19T09:00:00Z');
    const input = 'test-only-temporary';
    const createSession = jest.fn().mockResolvedValue(true);
    const repo = {
      createSession,
      findUserByEmail: jest.fn().mockResolvedValue({
        id: randomUUID(),
        status: 'ACTIVE',
        passwordHash: await hash(input, 4),
        temporaryPasswordExpiresAt: new Date(T),
      }),
    };
    const service = new AuthService(
      repo as unknown as AuthRepository,
      config,
      app.get(MailService),
    );
    const clock = jest.spyOn(Date, 'now');
    try {
      for (const offset of [-1, 0, 1]) {
        clock.mockReturnValue(T + offset);
        createSession.mockClear();
        const login = service.login('qa.temporary@example.com', input);
        if (offset < 0) {
          await expect(login).resolves.toMatchObject({
            expiresAt: new Date(T),
            user: { mustChangePassword: true },
          });
          expect(createSession).toHaveBeenCalledTimes(1);
        } else {
          await expect(login).rejects.toMatchObject({
            response: { statusCode: 401, code: 'TEMPORARY_PASSWORD_EXPIRED' },
          });
          expect(createSession).not.toHaveBeenCalled();
        }
      }
    } finally {
      clock.mockRestore();
    }
  });

  it('TC-US-01-09 | Chặn đọc nháp khi chưa đổi mật khẩu tạm', async () => {
    const actor = await signIn('temporary');
    const me = await actor.agent.get('/auth/me').expect(200);
    expect(me.body).toMatchObject({ mustChangePassword: true });
    const res = await actor.agent
      .get('/requests/drafts')
      .set(header, actor.assignment)
      .expect(403);
    expect(res.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    expect(res.body).not.toHaveProperty('data');
  });

  async function withActive(check: (id: string) => Promise<void>) {
    const { id, status } = await person('active');
    expect(status).toBe('ACTIVE');
    expect(await db.authSession.count({ where: { userId: id } })).toBe(0);
    try {
      await check(id);
    } finally {
      await db.user.update({ where: { id }, data: { status: 'ACTIVE' } });
    }
  }
  it('TC-US-01-10 | Khóa đúng tài khoản', () =>
    withActive(async (id) => {
      const res = await lock(id).expect(200);
      expect(res.body).toMatchObject({
        code: 'USER_STATUS_UPDATED',
        data: { id, status: 'LOCKED' },
      });
      expect((await person('active')).status).toBe('LOCKED');
    }));
  it('TC-US-01-11 | Từ chối đăng nhập sau khi khóa', () =>
    withActive(async (id) => {
      const { agent } = await signIn('active');
      await agent.post('/auth/logout').expect(200);
      await lock(id).expect(200);
      const res = await http()
        .post('/auth/login')
        .send(credentials('active'))
        .expect(403);
      expect(res.body).toMatchObject({ code: 'ACCOUNT_LOCKED' });
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await db.authSession.count({ where: { userId: id } })).toBe(0);
    }));
  it('TC-US-01-12 | Thu hồi cả hai phiên A, giữ phiên B', () =>
    withActive(async (id) => {
      const a = await signIn('active'),
        other = await signIn('active'),
        b = await signIn('employee');
      for (const actor of [a, other, b])
        await actor.agent.get('/auth/me').expect(200);
      expect(await db.authSession.count({ where: { userId: id } })).toBe(2);
      await lock(id).expect(200);
      expect(await db.authSession.count({ where: { userId: id } })).toBe(0);
      for (const actor of [a, other]) {
        const res = await actor.agent.get('/auth/me').expect(401);
        expect(res.body).toMatchObject({ code: 'INVALID_SESSION' });
      }
      expect((await b.agent.get('/auth/me').expect(200)).body).toMatchObject({
        id: b.user.id,
      });
    }));
  it('TC-US-01-13 | Mở khóa trên giao diện và đăng nhập lại', async () => {
    const locked = await person('locked');
    expect(locked.status).toBe('LOCKED');
    try {
      await browserCase('TC-US-01-13');
      expect((await person('locked')).status).toBe('ACTIVE');
    } finally {
      await lock(locked.id).expect(200);
    }
  }, 180000);
  it('TC-US-01-14 | Không tìm thấy tài khoản cần khóa', async () => {
    const snapshot = () =>
      db.user.findMany({
        orderBy: { id: 'asc' },
        select: {
          id: true,
          status: true,
          sessions: {
            select: { signedInAt: true },
            orderBy: { signedInAt: 'asc' },
          },
        },
      });
    const before = await snapshot();
    const result = await lock(randomUUID()).expect(404);
    expect(result.body).toMatchObject({ code: 'USER_NOT_FOUND' });
    expect(await snapshot()).toEqual(before);
  });
});
