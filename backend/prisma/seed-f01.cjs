const { randomBytes } = require('node:crypto');
const { appendFileSync } = require('node:fs');
const { hash, compare } = require('bcrypt');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const { seedDefaultRoleCatalog } = require('./seed-roles.cjs');
const { database, envPath, settings } = require('../test/f01-env.cjs');

const accounts = [
  ['admin', 'Quản trị F01', 'ACTIVE'],
  ['active', 'Nguyễn An', 'ACTIVE'],
  ['locked', 'Trần Bình', 'LOCKED'],
  ['inactive', 'Lê Chi', 'INACTIVE'],
  ['temporary', 'Vũ Dũng', 'ACTIVE'],
  ['expired', 'Đỗ Hạnh', 'ACTIVE'],
  ['employee', 'Phạm Linh', 'ACTIVE'],
  ['reset', 'Hoàng Nam', 'ACTIVE'],
];

function localSecret(key) {
  if (!settings[key]) {
    settings[key] = randomBytes(32).toString('hex');
    appendFileSync(envPath, '\n' + key + '=' + settings[key] + '\n');
  }
  return settings[key];
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function seed() {
  const [target] = await db.$queryRaw`SELECT current_database() AS name`;
  if (target.name !== database) throw new Error('Sai database F-01.');
  localSecret('PASSWORD_RESET_OTP_SECRET');
  const fixtures = await Promise.all(
    accounts.map(async ([key, fullName, status]) => {
      const password = localSecret('F01_' + key.toUpperCase() + '_PASSWORD');
      return {
        key,
        fullName,
        status,
        email: 'qa.' + key + '@example.com',
        password,
        passwordHash: await hash(password, 10),
      };
    }),
  );

  await db.$transaction(
    async (tx) => {
      const existing = await tx.user.findMany({
        where: { email: { in: fixtures.map((f) => f.email) } },
      });
      const now = new Date();
      const day = 86_400_000;
      const tomorrow = new Date(now.getTime() + day);
      if (existing.length) {
        // Re-running does not replace passwords, roles or users.
        for (const f of fixtures) {
          const user = existing.find((u) => u.email === f.email);
          if (
            !user ||
            user.status !== f.status ||
            !(await compare(f.password, user.passwordHash))
          ) {
            throw new Error(
              'Dữ liệu F-01 đã thay đổi tại ' +
                f.email +
                '. Dừng để tránh ghi đè.',
            );
          }
        }
        await tx.user.updateMany({
          where: {
            email: 'qa.temporary@example.com',
            temporaryPasswordExpiresAt: { lte: now },
          },
          data: { temporaryPasswordExpiresAt: tomorrow },
        });
        return;
      }
      if ((await tx.user.count()) || (await tx.organizationalUnit.count())) {
        throw new Error('Cần DB F-01 trống cho lần nạp đầu tiên.');
      }
      const roles = await seedDefaultRoleCatalog(tx);
      const org = await tx.organizationalUnit.create({
        data: { name: 'Apro F-01', type: 'COMPANY' },
      });
      const team = await tx.organizationalUnit.create({
        data: { name: 'Phòng kiểm thử', type: 'DEPARTMENT', parentId: org.id },
      });
      const manager = await tx.position.create({
        data: { name: 'Quản trị viên', type: 'MANAGER' },
      });
      const staff = await tx.position.create({
        data: { name: 'Nhân viên', type: 'STAFF' },
      });
      await tx.position.create({
        data: {
          name: 'Chức danh ngừng hoạt động',
          type: 'STAFF',
          status: 'INACTIVE',
        },
      });
      for (const f of fixtures) {
        const admin = f.key === 'admin';
        const temporaryPasswordExpiresAt =
          f.key === 'temporary'
            ? tomorrow
            : f.key === 'expired'
              ? new Date(now.getTime() - day)
              : null;
        const user = await tx.user.create({
          data: {
            email: f.email,
            fullName: f.fullName,
            status: f.status,
            passwordHash: f.passwordHash,
            temporaryPasswordExpiresAt,
          },
        });
        const assignment = await tx.employeeAssignment.create({
          data: {
            userId: user.id,
            organizationalUnitId: team.id,
            positionId: admin ? manager.id : staff.id,
            type: 'OFFICIAL',
            isPrimary: true,
            startedAt: now,
          },
        });
        await tx.roleAssignment.create({
          data: {
            employeeAssignmentId: assignment.id,
            systemRoleId: admin ? roles.SYSTEM_ADMIN.id : roles.REQUESTER.id,
            scopeType: admin ? 'GLOBAL' : 'ORGANIZATIONAL_UNIT',
            validFrom: now,
          },
        });
      }
    },
    { timeout: 30000, isolationLevel: 'Serializable' },
  );
  console.log(database + ': đã chuẩn bị 8 tài khoản F-01.');
}

seed()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
