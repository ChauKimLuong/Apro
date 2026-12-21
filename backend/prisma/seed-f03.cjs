const { appendFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { hash, compare } = require('bcrypt');
const assert = require('node:assert/strict');
const { database, envPath, settings } = require('../test/f03-env.cjs');
const {
  fixtures,
  custom,
  grants,
  caseData,
  people,
  id,
  start,
  passwordKey,
} = require('../test/f03-data.cjs');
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
      assert.equal(await db[model].count(), 0, 'DB F-03 không trống');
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
        for (const [code, permissions] of Object.entries(custom)) {
          catalog[code] = await tx.systemRole.create({
            data: { id: id.role[code], code, name: code },
          });
          await seedRolePermissions(tx, catalog[code].id, permissions);
        }
        for (const [model, rows] of Object.entries(fixtures)) {
          if (model === 'request') await fillCodes(tx);
          for (const data of model === 'user' ? users : rows)
            await tx[model].create({ data });
        }
        for (const [
          alias,
          key,
          code,
          validFrom = start,
          validUntil = null,
          scopeType = 'GLOBAL',
        ] of grants) {
          await tx.roleAssignment.create({
            data: {
              id: id.grant[alias],
              employeeAssignmentId: id.assignment[key],
              systemRoleId: catalog[code].id,
              scopeType,
              validFrom,
              validUntil,
            },
          });
        }
      }
      if (!initial) await fillCodes(tx);
      for (const [model, rows] of Object.entries(fixtures)) {
        const found = await tx[model].findMany({
          select: Object.fromEntries(
            Object.keys(rows[0]).map((k) => [k, true]),
          ),
        });
        assert.equal(found.length, rows.length, model + ' count');
        for (const row of rows) {
          const match = found.find((e) =>
            row.id
              ? e.id === row.id
              : row.formTemplateId
                ? e.formTemplateId === row.formTemplateId
                : row.requestId
                  ? e.requestId === row.requestId
                  : e.checksum === row.checksum,
          );
          assert.deepEqual(
            match,
            row,
            model + ' ' + (row.id ?? row.requestId ?? ''),
          );
        }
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

      const found = await tx.roleAssignment.findMany({
        include: {
          systemRole: {
            include: { rolePermissions: { include: { permission: true } } },
          },
        },
      });
      assert.equal(found.length, grants.length);
      for (const [
        alias,
        key,
        code,
        from = start,
        to = null,
        scope = 'GLOBAL',
      ] of grants) {
        const g = found.find((e) => e.id === id.grant[alias]);
        assert(
          g &&
            g.employeeAssignmentId === id.assignment[key] &&
            g.scopeType === scope &&
            !g.revokedAt &&
            g.systemRole.isActive &&
            g.systemRole.code === code,
          alias,
        );
        assert.deepEqual([g.validFrom, g.validUntil], [from, to]);
        if (custom[code]) {
          assert.equal(g.systemRoleId, id.role[code]);
          assert.deepEqual(
            g.systemRole.rolePermissions.map((p) => p.permission.code).sort(),
            [...custom[code]].sort(),
          );
        }
      }
      for (const model of [
        'authSession',
        'passwordResetCode',
        'approvalDelegation',
      ])
        assert.equal(await tx[model].count(), 0, model);
      const cases = require('../test/f03-cases.json');
      assert.equal(new Set(cases.map((c) => caseData(c.id).id)).size, 25);
      console.log(
        grants.length,
        'liên kết vai trò, 25 ánh xạ dữ liệu, 0 phiên, 0 OTP.',
      );
    },
    { isolationLevel: 'Serializable', timeout: 30000 },
  );
  console.log(
    database,
    initial ? 'Đã nạp dữ liệu.' : 'Đã đối chiếu, không ghi đè.',
  );
}
async function fillCodes(tx) {
  for (const row of fixtures.request) {
    const { user } = await tx.employeeAssignment.findUniqueOrThrow({
      where: { id: row.requesterAssignmentId },
      select: { user: { select: { employeeCode: true } } },
    });
    row.formData.requesterSnapshot.employeeCode = user.employeeCode;
  }
}
main()
  .catch((e) => {
    console.error(
      e.code || e.name,
      e.name === 'AssertionError'
        ? e.message.split('\n')[0]
        : 'Kiểm tra cấu hình và lược đồ F-03.',
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
