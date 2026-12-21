import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthModule } from '../src/auth/auth.module';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';
import { RequestsModule } from '../src/requests/requests.module';

describe('F-01 | US-02 | Phiên đăng nhập trên PostgreSQL', () => {
  let app: INestApplication<App>;
  let db: DatabaseService;
  let config: ConfigService;
  let userId: string;
  let assignmentId: string;
  let unitId: string;
  const email = 'qa.active@example.com';
  const hashes = new Set<string>();
  const http = () => request(app.getHttpServer());
  const password = () => config.getOrThrow<string>('F01_ACTIVE_PASSWORD');

  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule,
        RequestsModule,
      ],
    }).compile();
    app = ref.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    db = app.get(DatabaseService);
    config = app.get(ConfigService);
    const [target] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f01');
    const owner = await db.employeeAssignment.findFirstOrThrow({
      where: { user: { email }, isPrimary: true, endedAt: null },
    });
    userId = owner.userId;
    assignmentId = owner.id;
    unitId = owner.organizationalUnitId;
  });
  afterEach(async () => {
    if (hashes.size)
      await db.authSession.deleteMany({
        where: { tokenHash: { in: [...hashes] } },
      });
    hashes.clear();
  });
  afterAll(async () => {
    await app?.close();
  });

  async function login(address = email) {
    const res = await http()
      .post('/auth/login')
      .send({ email: address, password: password() })
      .expect(200);
    const cookie = res.get('Set-Cookie')?.[0]?.split(';')[0];
    if (!cookie?.startsWith('apro_session='))
      throw new Error('Thiếu cookie phiên');
    const tokenHash = createHash('sha256')
      .update(cookie.slice('apro_session='.length))
      .digest('hex');
    hashes.add(tokenHash);
    expect(res.body).toMatchObject({
      id: userId,
      email,
      code: 'LOGIN_SUCCESS',
    });
    return { cookie, tokenHash };
  }
  const me = (cookie: string) => http().get('/auth/me').set('Cookie', cookie);
  const logout = (cookie: string) =>
    http().post('/auth/logout').set('Cookie', cookie).expect(200);

  it.each([
    ['TC-US-02-02', 'Mật khẩu sai', email],
    ['TC-US-02-03', 'Email chưa đăng ký', 'qa.absent@example.com'],
    ['TC-US-02-13', 'Tài khoản chưa hoạt động', 'qa.inactive@example.com'],
  ])('%s | %s', async (id, _title, address) => {
    const account = await db.user.findUnique({
      where: { email: address },
      select: { status: true },
    });
    if (id === 'TC-US-02-03') expect(account).toBeNull();
    else
      expect(account?.status).toBe(
        id === 'TC-US-02-13' ? 'INACTIVE' : 'ACTIVE',
      );
    const input =
      id === 'TC-US-02-13'
        ? config.getOrThrow<string>('F01_INACTIVE_PASSWORD')
        : 'incorrect-f01-input';
    const before = await db.authSession.count();
    const res = await http()
      .post('/auth/login')
      .send({ email: address, password: input })
      .expect(401);
    expect(res.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await db.authSession.count()).toBe(before);
  });

  it('TC-US-02-06 | Đăng xuất xóa cookie và kết thúc phiên', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email, password: password() })
      .expect(200);
    try {
      await agent.get('/auth/me').expect(200);
      const out = await agent.post('/auth/logout').expect(200);
      expect(out.body).toMatchObject({ code: 'LOGOUT_SUCCESS' });
      expect(out.get('Set-Cookie')?.[0]).toMatch(
        /^apro_session=;.*Expires=.*1970/i,
      );
      const res = await agent.get('/auth/me').expect(401);
      expect(res.body).toMatchObject({ code: 'INVALID_SESSION' });
    } finally {
      await agent.post('/auth/logout');
    }
  });

  it('TC-US-02-11 | Chuẩn hóa email có chữ hoa và khoảng trắng', async () => {
    const { cookie } = await login('  ' + email.toUpperCase() + '  ');
    const res = await me(cookie).expect(200);
    expect(res.body).toMatchObject({ id: userId, email });
    expect(
      await db.user.count({
        where: { email: { equals: email, mode: 'insensitive' } },
      }),
    ).toBe(1);
  });

  it('TC-US-02-14 | Đăng xuất A không làm mất phiên B', async () => {
    const a = await login(),
      b = await login();
    await me(a.cookie).expect(200);
    await me(b.cookie).expect(200);
    await logout(a.cookie);
    const sessions = await db.authSession.findMany({
      where: { tokenHash: { in: [a.tokenHash, b.tokenHash] } },
      select: { tokenHash: true },
    });
    expect(sessions.length === 1 && sessions[0].tokenHash === b.tokenHash).toBe(
      true,
    );
    expect((await me(a.cookie).expect(401)).body).toMatchObject({
      code: 'INVALID_SESSION',
    });
    expect((await me(b.cookie).expect(200)).body).toMatchObject({
      id: userId,
      email,
    });
    await logout(b.cookie);
  });

  // Mỗi ca đọc một nháp có thật, sau đó chỉ thay đổi tình trạng phiên.
  it.each([
    ['TC-US-02-07', 'Dùng lại cookie đã đăng xuất'],
    ['TC-US-02-08', 'Phiên đã hết hạn'],
    ['TC-US-02-15', 'Không gửi cookie'],
  ])('%s | %s', async (id) => {
    const { cookie, tokenHash } = await login();
    const formTemplateId = randomUUID();
    const draft = await db.$transaction(async (tx) => {
      await tx.formTemplate.create({
        data: {
          id: formTemplateId,
          code:
            'QA_' +
            formTemplateId.replaceAll('-', '').slice(0, 16).toUpperCase(),
          createdByAssignmentId: assignmentId,
          targetOrganizationalUnitId: unitId,
          status: 'ACTIVE',
        },
      });
      await tx.formTemplateRevision.create({
        data: { formTemplateId, version: 1, name: 'F-01 kiểm tra phiên' },
      });
      return tx.request.create({
        data: {
          formTemplateId,
          templateVersion: 1,
          requesterAssignmentId: assignmentId,
          formData: {
            template: {
              id: formTemplateId,
              version: 1,
              name: 'F-01 kiểm tra phiên',
              fields: [],
            },
            values: {},
          },
        },
      });
    });
    try {
      const read = () =>
        http()
          .get('/requests/' + draft.id + '/detail')
          .set('X-Employee-Assignment-Id', assignmentId);
      const before = await read().set('Cookie', cookie).expect(200);
      expect(before.body).toMatchObject({ request: { id: draft.id } });
      const expired = new Date(Date.now() - 60000);
      if (id === 'TC-US-02-07') await logout(cookie);
      if (id === 'TC-US-02-08')
        await db.authSession.update({
          where: { tokenHash },
          data: { expiresAt: expired },
        });
      const retry = read();
      if (id !== 'TC-US-02-15') retry.set('Cookie', cookie);
      const res = await retry.expect(401);
      expect(res.body).toMatchObject({ code: 'INVALID_SESSION' });
      expect(res.body).not.toHaveProperty('request');
      const saved = await db.authSession.findUnique({
        where: { tokenHash },
        select: { expiresAt: true },
      });
      if (id === 'TC-US-02-07') expect(saved).toBeNull();
      if (id === 'TC-US-02-08') expect(saved?.expiresAt).toEqual(expired);
      if (id === 'TC-US-02-15') await me(cookie).expect(200);
    } finally {
      await db.$transaction([
        db.request.delete({ where: { id: draft.id } }),
        db.formTemplateRevision.delete({
          where: { formTemplateId_version: { formTemplateId, version: 1 } },
        }),
        db.formTemplate.delete({ where: { id: formTemplateId } }),
      ]);
    }
  });
});
