import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { execFile } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import { hash, compare } from 'bcrypt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuthModule } from '../src/auth/auth.module';
import { AuthRepository } from '../src/auth/auth.repository';
import { AuthService } from '../src/auth/auth.service';
import { hashPasswordResetCode } from '../src/auth/password-reset-code';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';
import { MailService } from '../src/mail/mail.service';

const secret = () => randomBytes(24).toString('base64url');
const original = secret();
const fresh = secret();
const mailpit = 'http://127.0.0.1:8025/api/v1/';
async function messages(email: string) {
  const response = await fetch(
    mailpit + 'search?query=' + encodeURIComponent('to:' + email),
  );
  expect(response.ok).toBe(true);
  const data = (await response.json()) as {
    messages: { ID: string; To: { Address: string }[] }[];
  };
  return data.messages.filter((m) => m.To.some((t) => t.Address === email));
}
async function readMail(email: string, expected: number, exclude = '') {
  for (let i = 0; i < 40; i++) {
    const found = await messages(email);
    if (found.length === expected) {
      const item = found.find((m) => m.ID !== exclude);
      if (!item) throw Error('Không có thư mới');
      const res = await fetch(
        mailpit + 'message/' + encodeURIComponent(item.ID),
      );
      const message = (await res.json()) as { Text: string };
      const otp = /\b\d{6}\b/.exec(message.Text)?.[0];
      if (!otp) throw Error('Thư thiếu mã 6 chữ số');
      return { otp, id: item.ID };
    }
    await wait(125);
  }
  throw Error('Số thư thử nghiệm không đúng dự kiến');
}

// Chỉ cố định Date. HTTP, PostgreSQL, bcrypt và SMTP vẫn dùng bộ định thời thật.
function freeze(at: number) {
  jest.useFakeTimers({
    now: at,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
}

describe('F-01 | US-03 | Đổi và khôi phục mật khẩu', () => {
  let app: INestApplication<App>;
  let db: DatabaseService;
  let config: ConfigService;
  let email: string;
  let userId: string;
  let initialHash: string;
  const created: string[] = [];
  const http = () => request(app.getHttpServer());
  const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });
  const code = () => db.passwordResetCode.findUnique({ where: { userId } });
  const verifyOriginal = async () =>
    expect((await user()).passwordHash === initialHash).toBe(true);
  const login = (password: string, address = email) =>
    http().post('/auth/login').send({ email: address, password });
  async function session(address = email) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email: address, password: original })
      .expect(200);
    return agent;
  }
  async function createTestUser(status: 'ACTIVE' | 'LOCKED' = 'ACTIVE') {
    const account = await db.user.create({
      data: {
        email: 'qa.us03.' + randomUUID() + '@example.com',
        status,
        fullName: 'QA Khôi phục',
        passwordHash: initialHash,
      },
    });
    created.push(account.id);
    return account;
  }
  beforeAll(async () => {
    initialHash = await hash(original, 10);
  });
  beforeEach(async () => {
    const ui = expect.getState().currentTestName?.includes('TC-US-03-18');
    // Mỗi ca có bộ đếm HTTP riêng. Giữ nguyên guard giới hạn tần suất thật.
    const moduleRef = await Test.createTestingModule({
      imports: ui
        ? [AppModule]
        : [
            ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
            AuthModule,
          ],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    db = app.get(DatabaseService);
    config = app.get(ConfigService);
    const [target] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f01');
    expect(config.get('SMTP_HOST')).toBe('127.0.0.1');
    expect(String(config.get('SMTP_PORT'))).toBe('1025');
    const account = await createTestUser();
    email = account.email;
    userId = account.id;
  });
  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    try {
      if (created.length) {
        await db.$transaction(async (tx) => {
          const owner = { userId: { in: created } };
          const ids = await tx.employeeAssignment.findMany({
            where: owner,
            select: { id: true },
          });
          const assignments = { in: ids.map((a) => a.id) };
          await tx.authSession.deleteMany({ where: owner });
          await tx.passwordResetCode.deleteMany({ where: owner });
          await tx.auditLog.deleteMany({
            where: {
              actorAssignmentId: assignments,
              eventType: 'SESSION_EVENT',
            },
          });
          await tx.roleAssignment.deleteMany({
            where: { employeeAssignmentId: assignments },
          });
          await tx.employeeAssignment.deleteMany({ where: owner });
          await tx.user.deleteMany({
            where: { id: { in: created }, email: { startsWith: 'qa.us03.' } },
          });
        });
        created.length = 0;
      }
    } finally {
      await app?.close();
    }
  });
  const change = (
    agent: ReturnType<typeof request.agent>,
    newPassword = fresh,
    currentPassword = original,
  ) => agent.post('/auth/password').send({ currentPassword, newPassword });
  const forgot = (address = email) =>
    http().post('/auth/forgot-password').send({ email: address });
  const reset = (otp: string, newPassword = fresh) =>
    http().post('/auth/reset-password').send({ email, otp, newPassword });

  // Dữ liệu thử: mã dùng một lần được lưu qua đúng repository của ứng dụng.
  async function issue(failedAttempts = 0) {
    const otp = '012345';
    const issuedAt = new Date();
    const codeHash = hashPasswordResetCode(
      config.getOrThrow<string>('PASSWORD_RESET_OTP_SECRET'),
      userId,
      issuedAt,
      otp,
    );
    const saved = await app.get(AuthRepository).savePasswordResetCode({
      userId,
      issuedAt,
      expiresAt: new Date(issuedAt.getTime() + 600000),
      codeHash,
    });
    expect(saved).toBe(true);
    if (failedAttempts)
      await db.passwordResetCode.update({
        where: { userId },
        data: { failedAttempts },
      });
    return otp;
  }

  it('TC-US-03-01 | Đổi mật khẩu và đăng nhập lại', async () => {
    const agent = await session();
    const res = await change(agent).expect(200);
    expect(res.body).toMatchObject({ code: 'PASSWORD_CHANGE_SUCCESS' });
    expect(res.get('Set-Cookie')?.[0]).toMatch(
      /^apro_session=;.*Expires=.*1970/i,
    );
    expect((await login(original).expect(401)).body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect((await login(fresh).expect(200)).body).toMatchObject({
      code: 'LOGIN_SUCCESS',
      id: userId,
    });
  });
  it.each([
    ['TC-US-03-02', 'Sai mật khẩu hiện tại', 'INVALID_CURRENT_PASSWORD'],
    ['TC-US-03-03', 'Mật khẩu mới trùng cũ', 'PASSWORD_UNCHANGED'],
  ])('%s | %s', async (id, _name, error) => {
    const agent = await session();
    const res = await (
      id.endsWith('02')
        ? change(agent, fresh, secret())
        : change(agent, original)
    ).expect(400);
    expect(res.body).toMatchObject({ code: error });
    await verifyOriginal();
    await agent.get('/auth/me').expect(200);
    await login(original).expect(200);
  });
  it('TC-US-03-04 | Không có phiên', async () => {
    const agent = await session();
    const res = await http()
      .post('/auth/password')
      .send({ currentPassword: original, newPassword: fresh })
      .expect(401);
    expect(res.body).toMatchObject({ code: 'INVALID_SESSION' });
    await verifyOriginal();
    await agent.get('/auth/me').expect(200);
    await login(original).expect(200);
  });
  it.each([
    ['TC-US-03-05', 11],
    ['TC-US-03-06', 12],
    ['TC-US-03-07', 13],
  ] as const)('%s | %i ký tự ASCII', async (_id, n) => {
    const input = fresh.slice(0, n);
    const agent = await session();
    const res = await change(agent, input).expect(n < 12 ? 400 : 200);
    if (n < 12) {
      expect(res.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        errors: [{ field: 'newPassword' }],
      });
      await verifyOriginal();
      await login(original).expect(200);
    } else {
      expect(res.body).toMatchObject({ code: 'PASSWORD_CHANGE_SUCCESS' });
      await login(input).expect(200);
    }
  });
  function isolated(updated = true) {
    const write = jest.fn().mockResolvedValue(updated);
    const repo = {
      findPasswordByUserId: jest
        .fn()
        .mockResolvedValue({ status: 'ACTIVE', passwordHash: initialHash }),
      updatePasswordAndRevokeSessions: write,
    };
    return {
      service: new AuthService(
        repo as unknown as AuthRepository,
        config,
        app.get(MailService),
      ),
      write,
    };
  }
  it.each([
    ['TC-US-03-08', 71],
    ['TC-US-03-09', 72],
    ['TC-US-03-10', 73],
  ] as const)('%s | %i byte UTF-8', async (_id, n) => {
    const input = 'a'.repeat(n - 2) + 'é';
    expect(Buffer.byteLength(input, 'utf8')).toBe(n);
    const { service, write } = isolated();
    const call = service.changePassword(userId, original, input);
    if (n > 72) {
      await expect(call).rejects.toMatchObject({
        response: { statusCode: 400, code: 'PASSWORD_TOO_LONG' },
      });
      expect(write).not.toHaveBeenCalled();
    } else {
      await expect(call).resolves.toBeUndefined();
      expect(write).toHaveBeenCalledTimes(1);
    }
  });
  async function revoke(resetFlow: boolean) {
    const b = await createTestUser();
    const a1 = await session(),
      a2 = await session(),
      other = await session(b.email);
    const otp = await issue();
    expect(await db.authSession.count({ where: { userId } })).toBe(2);
    const res = await (resetFlow ? reset(otp) : change(a1)).expect(200);
    expect(res.body).toMatchObject({
      code: resetFlow ? 'PASSWORD_RESET_SUCCESS' : 'PASSWORD_CHANGE_SUCCESS',
    });
    expect(await db.authSession.count({ where: { userId } })).toBe(0);
    if (resetFlow) expect((await code())?.consumedAt).toBeInstanceOf(Date);
    else expect(await code()).toBeNull();
    for (const a of [a1, a2])
      expect((await a.get('/auth/me').expect(401)).body).toMatchObject({
        code: 'INVALID_SESSION',
      });
    expect((await other.get('/auth/me').expect(200)).body).toMatchObject({
      id: b.id,
    });
  }
  it('TC-US-03-11 | Thu hồi phiên và OTP khi đổi mật khẩu', () =>
    revoke(false));
  it('TC-US-03-12 | Xung đột khi lưu', async () => {
    const { service, write } = isolated(false);
    await expect(
      service.changePassword(userId, original, fresh),
    ).rejects.toMatchObject({
      response: { statusCode: 409, code: 'PASSWORD_CHANGE_CONFLICT' },
    });
    expect(write).toHaveBeenCalledTimes(1);
  });

  // Đợi công việc gửi mã kết thúc thay vì coi 202 là bằng chứng nhận thư.
  function watchDelivery() {
    const service = app.get<
      AuthService,
      {
        issuePasswordResetCode: (address: string) => Promise<void>;
      }
    >(AuthService);
    return jest.spyOn(service, 'issuePasswordResetCode');
  }
  it('TC-US-03-13 | Nhận OTP qua Mailpit', async () => {
    const delivery = watchDelivery();
    await forgot().expect(202);
    await delivery.mock.results[0].value;
    const { otp } = await readMail(email, 1);
    const row = await db.passwordResetCode.findUniqueOrThrow({
      where: { userId },
    });
    expect(row.expiresAt.getTime() - row.issuedAt.getTime()).toBe(600000);
    expect(row.failedAttempts).toBe(0);
    expect(row.consumedAt).toBeNull();
    expect(
      row.codeHash ===
        hashPasswordResetCode(
          config.getOrThrow<string>('PASSWORD_RESET_OTP_SECRET'),
          userId,
          row.issuedAt,
          otp,
        ),
    ).toBe(true);
  });
  it.each([
    ['TC-US-03-14', 'Email chưa đăng ký'],
    ['TC-US-03-15', 'Tài khoản khóa'],
  ])('%s | %s', async (id) => {
    const locked = id.endsWith('15') ? await createTestUser('LOCKED') : null;
    const address = locked?.email ?? 'qa.us03.' + randomUUID() + '@example.com';
    const count = await db.passwordResetCode.count();
    const delivery = watchDelivery();
    const sent = jest.spyOn(app.get(MailService), 'sendPasswordResetCode');
    const res = await forgot(address).expect(202);
    await delivery.mock.results[0].value;
    expect(res.body).toEqual({
      message:
        'Nếu tài khoản đủ điều kiện, mã đặt lại mật khẩu sẽ được gửi qua email',
    });
    expect(sent.mock.calls.length).toBe(0);
    expect((await messages(address)).length).toBe(0);
    expect(await db.passwordResetCode.count()).toBe(count);
    if (locked)
      expect(
        (await db.user.findUniqueOrThrow({ where: { id: locked.id } })).status,
      ).toBe('LOCKED');
  });
  it.each([
    ['TC-US-03-16', 59],
    ['TC-US-03-17', 60],
  ] as const)('%s | Gửi lại sau %i giây', async (_id, seconds) => {
    const t = Date.now();
    const delivery = watchDelivery();
    freeze(t);
    await forgot().expect(202);
    await delivery.mock.results[0].value;
    const first = await readMail(email, 1);
    const before = await code();
    expect(before?.issuedAt.getTime()).toBe(t);
    await db.passwordResetCode.update({
      where: { userId },
      data: { failedAttempts: 1 },
    });
    jest.setSystemTime(t + seconds * 1000);
    await forgot().expect(202);
    await delivery.mock.results[1].value;
    const after = await code();
    if (seconds < 60) {
      expect((await messages(email)).length).toBe(1);
      expect(after?.issuedAt.getTime()).toBe(t);
      expect(after?.codeHash === before?.codeHash).toBe(true);
    } else {
      const second = await readMail(email, 2, first.id);
      expect(second.otp !== first.otp).toBe(true);
      expect(after?.issuedAt.getTime()).toBe(t + 60000);
      expect(after?.failedAttempts).toBe(0);
      expect((await reset(first.otp).expect(400)).body).toMatchObject({
        code: 'INVALID_RESET_CODE',
      });
      await reset(second.otp).expect(200);
    }
  });
  it('TC-US-03-18 | Khôi phục trên Chrome qua Mailpit', async () => {
    const template = await db.employeeAssignment.findFirstOrThrow({
      where: { user: { email: 'qa.employee@example.com' }, isPrimary: true },
    });
    const role = await db.systemRole.findUniqueOrThrow({
      where: { code: 'REQUESTER' },
    });
    const startedAt = new Date(Date.now() - 60000);
    await db.employeeAssignment.create({
      data: {
        userId,
        organizationalUnitId: template.organizationalUnitId,
        positionId: template.positionId,
        isPrimary: true,
        type: 'OFFICIAL',
        startedAt,
        roleAssignments: {
          create: {
            systemRoleId: role.id,
            scopeType: 'ORGANIZATIONAL_UNIT',
            validFrom: startedAt,
          },
        },
      },
    });
    await app.listen(0, '127.0.0.1');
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
          F01_UI_CASE: 'TC-US-03-18',
          F01_NEW_EMAIL: email,
          F01_ORIGINAL_PASSWORD: original,
        },
      },
    );
    expect(stdout).toContain('TC-US-03-18 PASS');
    expect((await code())?.consumedAt).toBeInstanceOf(Date);
  }, 180000);
  it('TC-US-03-19 | OTP sai định dạng', async () => {
    await issue();
    for (const input of ['12345', '1234567', '12A456']) {
      const res = await reset(input).expect(400);
      expect(res.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        errors: [{ field: 'otp' }],
      });
    }
    await verifyOriginal();
    expect((await code())?.consumedAt).toBeNull();
    expect((await code())?.failedAttempts).toBe(0);
  });
  const invalid = async (otp: string) => {
    expect((await reset(otp).expect(400)).body).toMatchObject({
      code: 'INVALID_RESET_CODE',
    });
    await verifyOriginal();
  };
  it('TC-US-03-20 | Sai một lần', async () => {
    await issue();
    await invalid('012346');
    expect(await code()).toMatchObject({ failedAttempts: 1, consumedAt: null });
  });
  it('TC-US-03-21 | Đúng sau bốn lần sai', async () => {
    const otp = await issue(4);
    expect((await reset(otp).expect(200)).body).toMatchObject({
      code: 'PASSWORD_RESET_SUCCESS',
    });
    expect((await code())?.consumedAt).toBeInstanceOf(Date);
    await login(fresh).expect(200);
  });
  it('TC-US-03-22 | Khóa mã sau lần sai thứ năm', async () => {
    const otp = await issue(4);
    await invalid('012346');
    expect((await code())?.failedAttempts).toBe(5);
    await invalid(otp);
    expect((await code())?.failedAttempts).toBe(5);
  });
  it.each([
    ['TC-US-03-23', -1],
    ['TC-US-03-24', 0],
    ['TC-US-03-25', 1],
  ] as const)('%s | Độ lệch %i ms so với hạn OTP', async (_id, offset) => {
    const otp = await issue();
    const saved = await db.passwordResetCode.findUniqueOrThrow({
      where: { userId },
    });
    freeze(saved.expiresAt.getTime() + offset);
    if (offset < 0) {
      expect((await reset(otp).expect(200)).body).toMatchObject({
        code: 'PASSWORD_RESET_SUCCESS',
      });
      expect((await code())?.consumedAt?.getTime()).toBe(
        saved.expiresAt.getTime() - 1,
      );
      expect(await compare(fresh, (await user()).passwordHash)).toBe(true);
    } else {
      await invalid(otp);
      expect((await code())?.consumedAt).toBeNull();
    }
  });
  it('TC-US-03-26 | Không tái sử dụng OTP', async () => {
    const otp = await issue(),
      second = secret();
    expect((await reset(otp).expect(200)).body).toMatchObject({
      code: 'PASSWORD_RESET_SUCCESS',
    });
    expect((await reset(otp, second).expect(400)).body).toMatchObject({
      code: 'INVALID_RESET_CODE',
    });
    await login(fresh).expect(200);
    await login(second).expect(401);
  });
  it('TC-US-03-27 | Thu hồi phiên sau khôi phục', () => revoke(true));
  it('TC-US-03-28 | Hạn mức gửi yêu cầu trong 60 giây', async () => {
    const address = 'qa.us03.' + randomUUID() + '@example.com';
    const delivery = watchDelivery();
    const start = Date.now();
    for (let i = 0; i < 5; i++) await forgot(address).expect(202);
    await forgot(address).expect(429);
    expect(Date.now() - start).toBeLessThan(60000);
    expect(delivery).toHaveBeenCalledTimes(5);
    for (const result of delivery.mock.results) await result.value;
  });
  it('TC-US-03-29 | Mật khẩu khôi phục 11 ký tự', async () => {
    const otp = await issue();
    const res = await reset(otp, fresh.slice(0, 11)).expect(400);
    expect(res.body).toMatchObject({
      code: 'VALIDATION_ERROR',
      errors: [{ field: 'newPassword' }],
    });
    await verifyOriginal();
    expect((await code())?.consumedAt).toBeNull();
  });
  it('TC-US-03-30 | Hai lần khôi phục đồng thời bằng cùng mã', async () => {
    const otp = await issue();
    const options = [fresh, secret()];
    const responses = await Promise.all(
      options.map((value) => reset(otp, value)),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
    for (const [i, res] of responses.entries()) {
      const won = res.status === 200;
      expect(res.body).toMatchObject({
        code: won ? 'PASSWORD_RESET_SUCCESS' : 'INVALID_RESET_CODE',
      });
      await login(options[i]).expect(won ? 200 : 401);
    }
    expect((await code())?.consumedAt).toBeInstanceOf(Date);
  });
});
