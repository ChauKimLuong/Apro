const { hash } = require('bcrypt');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const { permissionCatalog } = require('./seed-permissions.cjs');
const { seedDefaultRoleCatalog } = require('./seed-roles.cjs');
const {
  prepareOrganizationExample,
  seedOrganizationExample,
  seedOrganizationCatalog,
  seedExampleRequesters,
  seedExampleApprovers,
} = require('./seed-organization-example.cjs');

const accounts = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    assignmentId: '20000000-0000-4000-8000-000000000001',
    email: 'admin@example.test',
    fullName: 'Quản trị viên kiểm thử',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    assignmentId: '20000000-0000-4000-8000-000000000002',
    email: 'member@example.test',
    fullName: 'Nhân viên kiểm thử',
  },
];

const unitId = '30000000-0000-4000-8000-000000000001';
const positionId = '40000000-0000-4000-8000-000000000001';
const warehousePositionId = '40000000-0000-4000-8000-000000000002';
const adminGrantId = '50000000-0000-4000-8000-000000000001';

async function main() {
  const connectionString = process.env.DATABASE_URL;
  const localHosts = ['localhost', '127.0.0.1', '[::1]'];

  if (
    !connectionString ||
    !localHosts.includes(new URL(connectionString).hostname)
  ) {
    throw new Error('Seed phân quyền chỉ dùng với PostgreSQL local');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    if (process.argv.includes('--default-requesters')) {
      const { grantDefaultRequester } = require('../dist/users/default-requester.js');
      const count = await prisma.$transaction(tx => grantDefaultRequester(tx, new Date()), { isolationLevel: 'Serializable' });
      console.log('Phân công chính được bổ sung REQUESTER:', count);
      return;
    }

    if (process.argv.includes('--approvers-only')) {
      await prisma.$transaction((tx) => seedExampleApprovers(tx, new Date()));
      console.log(
        'Đã cập nhật quyền duyệt và từ chối đơn cho An, Bình, Quang và Dũng.',
      );
      return;
    }

    if (process.argv.includes('--requester-only')) {
      await prisma.$transaction((tx) => seedExampleRequesters(tx, new Date()));
      console.log(
        'Đã cập nhật vai trò lập đơn cho phân công CEO của An và Phòng CNTT của Hà.',
      );
      return;
    }

    if (process.argv.includes('--catalog')) {
      const { presets, fields } = require('./seed-presets.json');
      const roles = await prisma.$transaction(async (tx) => {
        await seedOrganizationCatalog(tx);
        await tx.formPreset.createMany({ data: presets, skipDuplicates: true });
        await tx.formPresetField.createMany({ data: fields, skipDuplicates: true });
        return seedDefaultRoleCatalog(tx);
      }, { timeout: 15000 });
      console.log('Danh mục đã đồng bộ', {
        roles: Object.keys(roles).length, permissions: permissionCatalog.length,
        presets: presets.length, fields: fields.length,
      });
      return;
    }

    if (process.argv.includes('--permissions-only')) {
      const roles = await prisma.$transaction(seedDefaultRoleCatalog);
      console.log(
        `Đã seed ${permissionCatalog.length} quyền và ${Object.keys(roles).length} vai trò hệ thống.`,
      );
      return;
    }

    const password = process.env.SEED_PROVISIONING_PASSWORD;
    if (
      !password ||
      password.length < 12 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      throw new Error(
        'SEED_PROVISIONING_PASSWORD cần ít nhất 12 ký tự và tối đa 72 byte',
      );
    }

    const users = await Promise.all(
      accounts.map(async (account) => ({
        ...account,
        passwordHash: await hash(password, 10),
      })),
    );
    const [admin] = users;
    const organizationExample = await prepareOrganizationExample(password);
    const effectiveFrom = new Date();

    await prisma.$transaction(async (tx) => {
      const { SYSTEM_ADMIN: role } = await seedDefaultRoleCatalog(tx);
      await tx.organizationalUnit.upsert({
        where: { id: unitId },
        update: {},
        create: { id: unitId, name: 'Công ty kiểm thử Apro', type: 'COMPANY' },
      });
      await tx.position.upsert({
        where: { id: positionId },
        update: {},
        create: { id: positionId, name: 'Nhân viên kiểm thử', type: 'STAFF' },
      });
      await tx.position.upsert({
        where: { id: warehousePositionId },
        update: {},
        create: {
          id: warehousePositionId,
          name: 'Phụ trách kho',
          type: 'STAFF',
        },
      });

      for (const { assignmentId, ...user } of users) {
        await tx.user.upsert({
          where: { id: user.id },
          update: {},
          create: { ...user, status: 'ACTIVE' },
        });
        await tx.employeeAssignment.upsert({
          where: { id: assignmentId },
          update: {},
          create: {
            id: assignmentId,
            userId: user.id,
            organizationalUnitId: unitId,
            positionId,
            type: 'OFFICIAL',
            isPrimary: true,
            startedAt: effectiveFrom,
          },
        });
      }

      await tx.roleAssignment.upsert({
        where: { id: adminGrantId },
        update: {},
        create: {
          id: adminGrantId,
          employeeAssignmentId: admin.assignmentId,
          systemRoleId: role.id,
          scopeType: 'GLOBAL',
          validFrom: effectiveFrom,
        },
      });
      await seedOrganizationExample(
        tx,
        organizationExample,
        role.id,
        effectiveFrom,
      );
      await seedExampleRequesters(tx, effectiveFrom);
      await seedExampleApprovers(tx, effectiveFrom);
    });

    console.log(
      'Seed phân quyền và sơ đồ Công ty A hoàn tất. Tài khoản quản trị ví dụ: an@example.test.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
