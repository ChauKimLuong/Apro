import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { compare } from 'bcrypt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthModule } from '../src/auth/auth.module';
import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';

describe('F-01 | PostgreSQL', () => {
  let app: INestApplication<App>;
  let db: DatabaseService;
  let config: ConfigService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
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
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    ['admin', 'ACTIVE'],
    ['active', 'ACTIVE'],
    ['locked', 'LOCKED'],
    ['inactive', 'INACTIVE'],
    ['temporary', 'ACTIVE'],
    ['expired', 'ACTIVE'],
    ['employee', 'ACTIVE'],
    ['reset', 'ACTIVE'],
  ])('Dữ liệu qa.%s | %s', async (key, status) => {
    const user = await db.user.findUniqueOrThrow({
      where: { email: `qa.${key}@example.com` },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        temporaryPasswordExpiresAt: true,
        assignments: {
          where: { isPrimary: true, endedAt: null },
          select: { id: true },
        },
      },
    });
    expect(user.status).toBe(status);
    expect(user.assignments).toHaveLength(1);
    const password = config.getOrThrow<string>(
      `F01_${key.toUpperCase()}_PASSWORD`,
    );
    expect(await compare(password, user.passwordHash)).toBe(true);
    const expiry = user.temporaryPasswordExpiresAt;
    if (key === 'temporary')
      expect(expiry?.getTime()).toBeGreaterThan(Date.now());
    else if (key === 'expired')
      expect(expiry?.getTime()).toBeLessThan(Date.now());
    else expect(expiry).toBeNull();

    const permissions = new AuthorizationRepository(db);
    for (const code of ['USER_CREATE', 'USER_UPDATE'] as const) {
      const allowed = await permissions.hasGlobalPermission(
        user.id,
        user.assignments[0].id,
        code,
      );
      expect(allowed).toBe(key === 'admin');
    }
  });

  it('TC-US-02-01 | Đăng nhập đúng và xác nhận chủ phiên', async () => {
    const email = 'qa.active@example.com';
    const user = await db.user.findUniqueOrThrow({
      where: { email },
      select: { id: true, email: true },
    });
    const agent = request.agent(app.getHttpServer());
    const result = await agent
      .post('/auth/login')
      .send({
        email,
        password: config.getOrThrow<string>('F01_ACTIVE_PASSWORD'),
      })
      .expect(200);
    try {
      expect(result.body).toMatchObject({ ...user, code: 'LOGIN_SUCCESS' });
      const cookie = result.get('Set-Cookie')?.[0] ?? '';
      expect(cookie.startsWith('apro_session=')).toBe(true);
      for (const attribute of ['HttpOnly', 'SameSite=Strict', 'Path=/']) {
        expect(cookie.split('; ').includes(attribute)).toBe(true);
      }
      const me = await agent.get('/auth/me').expect(200);
      expect(me.body).toMatchObject(user);
    } finally {
      await agent.post('/auth/logout').expect(200);
    }
  });
});
