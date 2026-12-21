const { appendFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { hash, compare } = require('bcrypt');
const assert = require('node:assert/strict');
const { database, envPath, settings } = require('../test/f02-env.cjs');
const {
  fixtures,
  roles,
  people,
  id,
  start,
  passwordKey,
} = require('../test/f02-data.cjs');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const { seedDefaultRoleCatalog } = require('./seed-roles.cjs');
const { seedRolePermissions } = require('./seed-permissions.cjs');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const [target] = await db.$queryRawUnsafe(
    'SELECT current_database() AS name',
  );
  assert.equal(target.name, database);
  const mode = process.argv[2];
  assert(['seed', 'verify'].includes(mode), 'Chọn seed hoặc verify.');
  const keys = Object.keys(people);
  const initial = mode === 'seed' && (await db.user.count()) === 0;
  if (initial) {
    for (const model of Object.keys(fixtures))
      assert.equal(await db[model].count(), 0, 'DB F-02 không trống');
    for (const key of ['PASSWORD_RESET_OTP_SECRET', ...keys.map(passwordKey)]) {
      if (!settings[key]) {
        settings[key] = randomBytes(30).toString('hex');
        appendFileSync(envPath, '\n' + key + '=' + settings[key] + '\n');
      }
    }
  }
  for (const k of keys)
    assert(settings[passwordKey(k)], 'Thiếu biến mật khẩu cho ' + k);
  assert(settings.PASSWORD_RESET_OTP_SECRET, 'Thiếu cấu hình OTP');
  const users = initial
    ? await Promise.all(
        fixtures.user.map(async (u, i) => ({
          ...u,
          passwordHash: await hash(settings[passwordKey(keys[i])], 10),
        })),
      )
    : [];
  await db.$transaction(
    async (tx) => {
      if (!initial) await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      if (initial) {
        const catalog = await seedDefaultRoleCatalog(tx);
        for (const [code, perm] of [
          ['F02_ORG_VIEW', 'ORGANIZATION_VIEW'],
          ['F02_USER_VIEW', 'USER_VIEW'],
        ]) {
          catalog[code] = await tx.systemRole.create({
            data: { code, name: 'F02 ' + perm },
          });
          await seedRolePermissions(tx, catalog[code].id, [perm]);
        }
        for (const data of fixtures.organizationalUnit)
          await tx.organizationalUnit.create({ data });
        await tx.position.createMany({ data: fixtures.position });
        await tx.user.createMany({ data: users });
        for (const data of fixtures.employeeAssignment)
          await tx.employeeAssignment.create({ data });
        for (const [key, code] of Object.entries(roles)) {
          await tx.roleAssignment.create({
            data: {
              employeeAssignmentId: id.assignment[key],
              systemRoleId: catalog[code].id,
              scopeType: 'GLOBAL',
              validFrom: new Date(start),
            },
          });
        }
      }
      for (const [model, expected] of Object.entries(fixtures)) {
        const select = Object.fromEntries(
          Object.keys(expected[0]).map((k) => [k, true]),
        );
        const found = await tx[model].findMany({ select });
        assert.equal(found.length, expected.length, model + ' count');
        for (const row of expected)
          assert.deepEqual(
            found.find((e) => e.id === row.id),
            row,
            model + ' ' + row.id,
          );
        console.log(model, found.length);
      }
      for (const k of keys) {
        const user = await tx.user.findUniqueOrThrow({
          where: { id: id.user[k] },
          select: { passwordHash: true },
        });
        assert(
          await compare(settings[passwordKey(k)], user.passwordHash),
          'Mật khẩu không khớp cho ' + k,
        );
      }
      const grants = await tx.roleAssignment.findMany({
        include: {
          systemRole: {
            include: { rolePermissions: { include: { permission: true } } },
          },
        },
      });
      assert.equal(grants.length, 3);
      for (const [k, code] of Object.entries(roles)) {
        const g = grants.find(
          (r) => r.employeeAssignmentId === id.assignment[k],
        );
        assert(
          g &&
            g.scopeType === 'GLOBAL' &&
            g.validFrom.toISOString() === start &&
            !g.revokedAt &&
            !g.validUntil &&
            g.systemRole.isActive &&
            g.systemRole.code === code,
        );
        const perms = g.systemRole.rolePermissions.map(
          (p) => p.permission.code,
        );
        if (k === 'admin')
          for (const p of [
            'ORGANIZATION_VIEW',
            'ORGANIZATION_MANAGE',
            'USER_VIEW',
            'USER_UPDATE',
          ])
            assert(perms.includes(p));
        else
          assert.deepEqual(perms, [
            k === 'orgview' ? 'ORGANIZATION_VIEW' : 'USER_VIEW',
          ]);
      }
      assert.equal(await tx.authSession.count(), 0);
      assert.equal(await tx.passwordResetCode.count(), 0);
      const { caseData } = require('../test/f02-data.cjs');
      const cases = require('../test/f02-cases.json');
      assert.equal(new Set(cases.map((c) => caseData(c.id).id)).size, 52);
      for (const model of Object.keys(fixtures))
        assert.equal(await tx[model].count({ where: { id: id.missing } }), 0);
      console.log('Đã kiểm tra tham chiếu của 52 ca F-02.');
    },
    { isolationLevel: 'Serializable', timeout: 30000 },
  );
  console.log(
    database,
    initial ? 'Đã nạp dữ liệu.' : 'Đã đối chiếu, không ghi đè.',
    '3 phân quyền, 0 phiên, 0 OTP.',
  );
}
main()
  .catch((e) => {
    console.error(
      e.code || e.name,
      e.name === 'AssertionError'
        ? e.message.split('\n')[0]
        : 'Kiểm tra cấu hình và lược đồ F-02.',
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
