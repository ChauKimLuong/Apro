import { expect } from '@jest/globals';
import { grantDefaultRequester } from '../src/users/default-requester';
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
import { PermissionCode } from '../src/generated/prisma/client';

describe('Custom system roles (local e2e)', () => {
  const header = 'X-Employee-Assignment-Id';
  const anId = '20000000-0000-4000-8000-000000000101';
  const chiId = '20000000-0000-4000-8000-000000000106';
  const prefix = `ROLE_TEST_${randomUUID().slice(0, 8).toUpperCase()}`;
  const approvalCodes = ['REQUEST_APPROVE', 'REQUEST_REJECT'];
  const rolesPath = '/system-roles';
  const catalogPath = '/system-roles/permissions';
  const chiGrantsPath = `/employee-assignments/${chiId}/role-assignments`;
  const templateIds: string[] = [];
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

  async function createEditableRole(
    suffix: string,
    permissionCodes = approvalCodes,
  ) {
    const result = await an
      .post(rolesPath)
      .set(header, anId)
      .send(rolePayload(suffix, permissionCodes))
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

  function toggleRole(id: string, isActive: boolean) {
    return an
      .patch(`${rolesPath}/${id}/status`)
      .set(header, anId)
      .send({ isActive });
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

  it('grants requester once and respects explicit revocation', async () => {
    const rollback = new Error('rollback requester fixture');
    await expect(
      database.$transaction(async (tx) => {
        const at = new Date();
        const { userId, positionId, organizationalUnitId } =
          await tx.employeeAssignment.findUniqueOrThrow({
            where: { id: chiId },
          });
        const assignment = await tx.employeeAssignment.create({
          data: {
            userId,
            positionId,
            organizationalUnitId,
            startedAt: at,
            type: 'TEMPORARY',
            isPrimary: false,
            endedAt: new Date(+at + 3600000),
          },
        });
        expect(await grantDefaultRequester(tx, at, assignment.id)).toBe(0);
        await tx.employeeAssignment.delete({ where: { id: assignment.id } });
        await tx.roleAssignment.deleteMany({
          where: {
            employeeAssignmentId: chiId,
            systemRole: { code: 'REQUESTER' },
          },
        });
        expect(await grantDefaultRequester(tx, at, chiId)).toBe(1);
        expect(await grantDefaultRequester(tx, at, chiId)).toBe(0);
        const role = await tx.roleAssignment.findFirstOrThrow({
          where: {
            employeeAssignmentId: chiId,
            systemRole: { code: 'REQUESTER' },
          },
        });
        expect(role.scopeType).toBe('ORGANIZATIONAL_UNIT');
        await tx.roleAssignment.update({
          where: { id: role.id },
          data: { revokedAt: at },
        });
        expect(await grantDefaultRequester(tx, at, chiId)).toBe(0);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  afterAll(async () => {
    try {
      if (database) {
        const roleFilter = { code: { startsWith: `CUSTOM_${prefix}_` } };
        await database.$transaction([
          database.roleAssignment.deleteMany({
            where: { systemRole: roleFilter },
          }),
          database.rolePermission.deleteMany({
            where: { systemRole: roleFilter },
          }),
          database.systemRole.deleteMany({ where: roleFilter }),
          database.formTemplateRevision.deleteMany({
            where: { formTemplateId: { in: templateIds } },
          }),
          database.formTemplate.deleteMany({
            where: { id: { in: templateIds } },
          }),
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

  it('trả vai trò theo phân công của chính người đăng nhập mà không cần ROLE_ASSIGN', async () => {
    const path = '/employee-assignments/me/access';
    await request(app.getHttpServer()).get(path).set(header, anId).expect(401);
    const own = await an.get(path).expect(200);
    expect(own.body as unknown).toMatchObject({
      data: [
        {
          assignmentId: anId,
          roles: expect.arrayContaining([
            expect.objectContaining({
              code: 'SYSTEM_ADMIN',
              scopeType: 'GLOBAL',
              permissions: expect.arrayContaining([
                expect.objectContaining({ code: 'ROLE_ASSIGN' }),
              ]),
            }),
            expect.objectContaining({
              code: 'REQUEST_APPROVER',
              scopeType: 'ORGANIZATIONAL_UNIT',
            }),
          ]),
        },
      ],
    });

    const staff = await chi.get(path).set(header, anId).expect(200);
    expect(staff.body as unknown).toEqual({
      data: [
        {
          assignmentId: chiId,
          unit: { id: expect.any(String), name: expect.any(String) },
          roles: [],
        },
      ],
    });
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

  it('hiển thị toàn bộ quyền đã seed và ghi rõ quyền dành cho hệ thống', async () => {
    const fullCatalog = catalogPath + '/catalog';
    await request(app.getHttpServer())
      .get(fullCatalog)
      .set(header, anId)
      .expect(401);
    await chi.get(fullCatalog).set(header, chiId).expect(403);
    const result = await an.get(fullCatalog).set(header, anId).expect(200);
    const { data } = result.body as {
      data: Array<{ code: string; assignable: boolean }>;
    };
    expect(data.map(({ code }) => code).sort()).toEqual(
      Object.values(PermissionCode).sort(),
    );
    expect(
      data.filter(({ assignable }) => !assignable).map(({ code }) => code),
    ).toEqual(['ROLE_ASSIGN']);
    const role = await createEditableRole('VIEWERS', [
      'FORM_VIEW',
      'REQUEST_VIEW',
    ]);
    expect(role.permissions.map(({ code }) => code)).toEqual([
      'FORM_VIEW',
      'REQUEST_VIEW',
    ]);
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

  it('ngừng và kích hoạt lại quyền trên một lần cấp còn hạn', async () => {
    const role = await createEditableRole('STATUS_LIFECYCLE', [
      'WORKFLOW_VIEW',
    ]);
    const assignment = await database.employeeAssignment.findUniqueOrThrow({
      where: { id: chiId },
      select: { startedAt: true, organizationalUnitId: true },
    });
    const template = await chi
      .post('/form-templates')
      .set(header, chiId)
      .send({
        code: `${prefix}_STATUS_FORM`,
        name: 'Mẫu cho ca kiểm tra trạng thái vai trò',
        targetOrganizationalUnitId: assignment.organizationalUnitId,
        fields: [],
      })
      .expect(201);
    const templateBody = template.body as { data: { id: string } };
    const { id: templateId } = templateBody.data;
    templateIds.push(templateId);
    const workflows = () =>
      chi
        .get('/workflows')
        .query({ formTemplateId: templateId })
        .set(header, chiId);

    await workflows().expect(403);
    const grantPayload = {
      systemRoleId: role.id,
      scopeType: 'ORGANIZATIONAL_UNIT',
    };
    const grant = await an
      .post(chiGrantsPath)
      .set(header, anId)
      .send(grantPayload)
      .expect(201);
    const grantBody = grant.body as { data: { id: string } };
    const { id: grantId } = grantBody.data;
    const originalGrant = await database.roleAssignment.findUniqueOrThrow({
      where: { id: grantId },
    });
    await workflows().expect(200);

    const stopped = await toggleRole(role.id, false).expect(200);
    expect(stopped.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_STATUS_UPDATED',
      data: { id: role.id, isActive: false, permissions: role.permissions },
    });
    await toggleRole(role.id, false).expect(200);
    await workflows().expect(403);
    const refusedGrant = await an
      .post(chiGrantsPath)
      .set(header, anId)
      .send(grantPayload)
      .expect(400);
    expect(refusedGrant.body as unknown).toMatchObject({
      code: 'INVALID_SYSTEM_ROLE',
    });

    const restored = await toggleRole(role.id, true).expect(200);
    expect(restored.body as unknown).toMatchObject({
      data: { id: role.id, isActive: true, permissions: role.permissions },
    });
    await workflows().expect(200);
    await expect(
      database.roleAssignment.findUnique({
        where: { id: grantId },
      }),
    ).resolves.toEqual(originalGrant);

    await toggleRole(role.id, false).expect(200);
    await an
      .patch(`${chiGrantsPath}/${grantId}/revoke`)
      .set(header, anId)
      .expect(200);
    await database.roleAssignment.create({
      data: {
        employeeAssignmentId: chiId,
        systemRoleId: role.id,
        scopeType: 'GLOBAL',
        validFrom: assignment.startedAt,
        validUntil: new Date(),
      },
    });
    await toggleRole(role.id, true).expect(200);
    await workflows().expect(403);
  });

  it('khách nhận 401 và Chi nhận 403 khi đổi trạng thái', async () => {
    const role = await createEditableRole('STATUS_DENIED');
    const path = `${rolesPath}/${role.id}/status`;
    await request(app.getHttpServer())
      .patch(path)
      .set(header, anId)
      .send({ isActive: false })
      .expect(401);
    await chi
      .patch(path)
      .set(header, chiId)
      .send({ isActive: false })
      .expect(403);
    await expect(
      database.systemRole.findUnique({
        where: { id: role.id },
        select: { isActive: true },
      }),
    ).resolves.toEqual({ isActive: true });
  });

  it('vai trò SYSTEM_ADMIN được bảo vệ và trả 409', async () => {
    const admin = await database.systemRole.findUniqueOrThrow({
      where: { code: 'SYSTEM_ADMIN' },
      select: { id: true },
    });
    const result = await toggleRole(admin.id, false).expect(409);
    expect(result.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_PROTECTED',
    });
  });

  it('đổi trạng thái một vai trò không tồn tại trả 404', async () => {
    const result = await toggleRole(randomUUID(), false).expect(404);
    expect(result.body as unknown).toMatchObject({
      code: 'SYSTEM_ROLE_NOT_FOUND',
    });
  });

  it('chỉ nhận boolean khi đổi trạng thái vai trò', async () => {
    const role = await createEditableRole('STATUS_INVALID_BODY');
    const result = await an
      .patch(`${rolesPath}/${role.id}/status`)
      .set(header, anId)
      .send({ isActive: 'false' })
      .expect(400);
    expect(result.body as unknown).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
