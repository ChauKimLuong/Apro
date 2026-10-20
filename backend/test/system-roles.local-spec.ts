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
import type { PermissionCode } from '../src/generated/prisma/client';

describe('Custom system roles (local e2e)', () => {
  const header = 'X-Employee-Assignment-Id';
  const anId = '20000000-0000-4000-8000-000000000101';
  const chiId = '20000000-0000-4000-8000-000000000106';
  const prefix = `ROLE_TEST_${randomUUID().slice(0, 8).toUpperCase()}`;
  const approvalCodes = ['REQUEST_APPROVE', 'REQUEST_REJECT'];
  const rolesPath = '/system-roles';
  const catalogPath = '/system-roles/permissions';
  let app: INestApplication<App>;
  let database: DatabaseService;
  let an: ReturnType<typeof request.agent>;
  let chi: ReturnType<typeof request.agent>;

  function rolePayload(suffix: string, permissionCodes = approvalCodes) {
    return {
      code: `${prefix}_${suffix}`,
      name: 'Người duyệt hồ sơ kiểm thử',
      description: 'Duyệt hồ sơ nội bộ',
      permissionCodes,
    };
  }

  async function createEditableRole(suffix: string) {
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(rolePayload(suffix))
      .expect(201);
    const { data } = result.body as {
      data: {
        id: string;
        code: string;
        permissions: Array<{ code: string; name: string }>;
      };
    };
    return data;
  }

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    database = fixture.get(DatabaseService);

    const password = fixture
      .get(ConfigService)
      .getOrThrow<string>('SEED_PROVISIONING_PASSWORD');
    an = request.agent(app.getHttpServer());
    chi = request.agent(app.getHttpServer());

    await an
      .post('/auth/login')
      .send({ email: 'an@example.test', password })
      .expect(200);
    await chi
      .post('/auth/login')
      .send({ email: 'chi@example.test', password })
      .expect(200);
  });

  afterAll(async () => {
    try {
      if (database) {
        const roleFilter = { code: { startsWith: `CUSTOM_${prefix}_` } };
        await database.$transaction([
          database.rolePermission.deleteMany({
            where: { systemRole: roleFilter },
          }),
          database.systemRole.deleteMany({ where: roleFilter }),
        ]);
      }
      await an?.post('/auth/logout');
      await chi?.post('/auth/logout');
    } finally {
      await app?.close();
    }
  });

  it('trả 401 cho khách ở cả hai API', async () => {
    const guest = request(app.getHttpServer());
    await guest.get(catalogPath).set(header, anId).expect(401);
    await guest
      .post(rolesPath)
      .set(header, anId)
      .send(rolePayload('GUEST'))
      .expect(401);
  });

  it('trả 403 cho Chi ở cả hai API', async () => {
    await chi.get(catalogPath).set(header, chiId).expect(403);
    await chi
      .post(rolesPath)
      .set(header, chiId)
      .send(rolePayload('CHI'))
      .expect(403);
  });

  it('trả danh mục quyền có thể cấp cho An', async () => {
    const expected = await database.permission.findMany({
      where: { code: { not: 'ROLE_ASSIGN' } },
      select: { code: true, name: true },
      orderBy: { code: 'asc' },
    });
    const result = await an.get(catalogPath).set(header, anId).expect(200);
    expect(result.body).toEqual({ data: expected });
    expect(expected.map(({ code }) => code)).toEqual(
      expect.arrayContaining(approvalCodes),
    );
  });

  it('tạo vai trò với đúng hai quyền, hiện trong danh mục và chặn mã trùng', async () => {
    const payload = rolePayload('CREATED');
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(payload)
      .expect(201);
    const { data } = result.body as { data: unknown };
    expect(data).toMatchObject({
      code: `CUSTOM_${payload.code}`,
      name: payload.name,
      description: payload.description,
      isActive: true,
      permissions: approvalCodes.map((code) => ({ code })),
    });
    const directory = await an.get(rolesPath).set(header, anId).expect(200);
    const catalog = directory.body as { data: unknown[] };
    expect(catalog.data).toEqual(expect.arrayContaining([data]));
    const duplicate = await an
      .post(rolesPath)
      .set(header, anId)
      .send({ ...payload, code: payload.code.toLowerCase() })
      .expect(409);
    expect(duplicate.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_CODE_EXISTS',
    });
  });

  it('chỉ tạo một vai trò khi hai yêu cầu cùng mã chạy đồng thời', async () => {
    const payload = rolePayload('CONCURRENT');
    const responses = await Promise.all(
      [payload, payload].map((item) =>
        an.post(rolesPath).set(header, anId).send(item),
      ),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const saved = await database.systemRole.findUniqueOrThrow({
      where: { code: `CUSTOM_${payload.code}` },
      select: { _count: { select: { rolePermissions: true } } },
    });
    expect(saved._count.rolePermissions).toBe(2);
  });

  it('từ chối ROLE_ASSIGN và không lưu vai trò dở dang', async () => {
    const payload = rolePayload('RESERVED', ['REQUEST_APPROVE', 'ROLE_ASSIGN']);
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(payload)
      .expect(400);
    expect(result.body as unknown).toMatchObject({
      code: 'ROLE_PERMISSION_NOT_ASSIGNABLE',
    });
    await expect(
      database.systemRole.findUnique({
        where: { code: `CUSTOM_${payload.code}` },
      }),
    ).resolves.toBeNull();
  });

  it('từ chối mã quyền có trong enum nhưng chưa được seed', async () => {
    const unseeded: PermissionCode = 'FORM_VIEW';
    await expect(
      database.permission.findUnique({ where: { code: unseeded } }),
    ).resolves.toBeNull();
    const payload = rolePayload('UNSEEDED', ['REQUEST_APPROVE', unseeded]);
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(payload)
      .expect(400);
    expect(result.body as unknown).toMatchObject({
      code: 'ROLE_PERMISSION_NOT_ASSIGNABLE',
    });
    await expect(
      database.systemRole.findUnique({
        where: { code: `CUSTOM_${payload.code}` },
      }),
    ).resolves.toBeNull();
  });

  it.each([
    { label: 'rỗng', permissionCodes: [] },
    {
      label: 'trùng mã',
      permissionCodes: ['REQUEST_APPROVE', 'REQUEST_APPROVE'],
    },
    { label: 'mã không hợp lệ', permissionCodes: ['UNKNOWN_PERMISSION'] },
  ])('trả 400 cho danh sách quyền $label', async ({ permissionCodes }) => {
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(rolePayload('INVALID', permissionCodes))
      .expect(400);
    expect(result.body as unknown).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('An đổi tên, xóa mô tả và giữ nguyên danh sách quyền', async () => {
    const role = await createEditableRole('RENAME');
    const result = await an
      .patch(`${rolesPath}/${role.id}`)
      .set(header, anId)
      .send({ name: 'Người duyệt hồ sơ đã đổi tên', description: null })
      .expect(200);

    expect(result.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_UPDATED',
      data: {
        id: role.id,
        code: role.code,
        name: 'Người duyệt hồ sơ đã đổi tên',
        description: null,
        permissions: role.permissions,
      },
    });
  });

  it('An thay bộ quyền và GET chỉ trả bộ quyền mới', async () => {
    const role = await createEditableRole('REPLACE');
    const result = await an
      .patch(`${rolesPath}/${role.id}`)
      .set(header, anId)
      .send({ permissionCodes: ['REQUEST_REJECT'] })
      .expect(200);
    const body = result.body as { data: unknown };
    expect(body.data).toMatchObject({
      id: role.id,
      code: role.code,
      permissions: [
        role.permissions.find(({ code }) => code === 'REQUEST_REJECT'),
      ],
    });

    const listing = await an.get(rolesPath).set(header, anId).expect(200);
    const directory = listing.body as { data: Array<{ id: string }> };
    expect(directory.data.find(({ id }) => id === role.id)).toEqual(body.data);
  });

  it('khách không đăng nhập nhận 401 và Chi thiếu quyền nhận 403 khi sửa', async () => {
    const role = await createEditableRole('DENIED');
    const path = `${rolesPath}/${role.id}`;
    const payload = { name: 'Tên từ người thiếu quyền' };

    await request(app.getHttpServer())
      .patch(path)
      .set(header, anId)
      .send(payload)
      .expect(401);
    await chi.patch(path).set(header, chiId).send(payload).expect(403);
    const saved = await database.systemRole.findUniqueOrThrow({
      where: { id: role.id },
    });
    expect(saved.name).toBe(rolePayload('DENIED').name);
  });

  it('trả 404 khi không tìm thấy vai trò', async () => {
    const result = await an
      .patch(`${rolesPath}/${randomUUID()}`)
      .set(header, anId)
      .send({ name: 'Vai trò không tồn tại' })
      .expect(404);
    expect(result.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_NOT_FOUND',
    });
  });

  it('bảo vệ SYSTEM_ADMIN và trả 409', async () => {
    const admin = await database.systemRole.findUniqueOrThrow({
      where: { code: 'SYSTEM_ADMIN' },
      include: { rolePermissions: true },
    });
    const result = await an
      .patch(`${rolesPath}/${admin.id}`)
      .set(header, anId)
      .send({
        name: 'Quản trị đã đổi tên',
        permissionCodes: ['REQUEST_REJECT'],
      })
      .expect(409);
    expect(result.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_PROTECTED',
    });
    await expect(
      database.systemRole.findUnique({
        where: { id: admin.id },
        include: { rolePermissions: true },
      }),
    ).resolves.toEqual(admin);
  });

  it('trả 400 khi ID sai định dạng', async () => {
    const result = await an
      .patch(`${rolesPath}/invalid-id`)
      .set(header, anId)
      .send({ name: 'Tên vai trò mới' })
      .expect(400);
    expect(result.body as unknown).toMatchObject({
      code: 'INVALID_SYSTEM_ROLE_ID',
    });
  });

  it.each([
    { payload: {}, code: 'SYSTEM_ROLE_UPDATE_EMPTY' },
    { payload: { code: 'OTHER_ROLE' }, code: 'VALIDATION_ERROR' },
    { payload: { name: null }, code: 'VALIDATION_ERROR' },
    { payload: { permissionCodes: null }, code: 'VALIDATION_ERROR' },
    { payload: { permissionCodes: [] }, code: 'VALIDATION_ERROR' },
    {
      payload: { permissionCodes: ['ROLE_ASSIGN'] },
      code: 'ROLE_PERMISSION_NOT_ASSIGNABLE',
    },
  ])(
    'trả 400 khi sửa vai trò với payload $payload',
    async ({ payload, code }) => {
      const role = await createEditableRole(
        `INVALID_PATCH_${randomUUID().slice(0, 6)}`,
      );
      const result = await an
        .patch(`${rolesPath}/${role.id}`)
        .set(header, anId)
        .send(payload)
        .expect(400);
      expect(result.body as unknown).toMatchObject({ code });

      const listing = await an.get(rolesPath).set(header, anId).expect(200);
      const directory = listing.body as { data: Array<{ id: string }> };
      expect(directory.data.find(({ id }) => id === role.id)).toEqual(role);
    },
  );
});
