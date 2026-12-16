const assert = require('node:assert/strict');
const run = require('./runtime.cjs');
const { people } = require('./company.cjs');
const matrix = {
  NGHI_PHEP: [
    [{ '@leaveDays': 2 }, '1'],
    [{ '@leaveDays': 3 }, '12'],
    [{ '@leaveDays': 5 }, '123'],
  ],
  MUA_SAM: [
    [{ so_tien: 4999999 }, '12'],
    [{ so_tien: 5000000 }, '134'],
  ],
  TU_XA: [
    [{ '@leaveDays': 2 }, '1'],
    [{ '@leaveDays': 3 }, '12'],
  ],
  CONG_TAC: [
    [{ so_tien: 9999999, pham_vi: 'Trong nước' }, '12'],
    [{ so_tien: 10000000, pham_vi: 'Trong nước' }, '123'],
    [{ so_tien: 2000000, pham_vi: 'Nước ngoài' }, '123'],
  ],
  TAM_UNG: [
    [{ so_tien: 9999999 }, '12'],
    [{ so_tien: 10000000 }, '123'],
  ],
  THANH_TOAN: [
    [{ so_tien: 19999999 }, '12'],
    [{ so_tien: 20000000 }, '123'],
  ],
  TANG_CA: [
    [{ so_gio: 3 }, '1'],
    [{ so_gio: 4 }, '12'],
  ],
  CHAM_CONG: [[{}, '12']],
  TRUY_CAP: [
    [{ quyen: 'Chỉ xem' }, '13'],
    [{ quyen: 'Quản trị' }, '123'],
  ],
  SUA_CHUA: [[{}, '1']],
  DAO_TAO: [
    [{ so_tien: 0 }, '12'],
    [{ so_tien: 1000000 }, '123'],
    [{ so_tien: 5000000 }, '1234'],
  ],
  TUYEN_DUNG: [
    [{ ke_hoach: 'Trong kế hoạch' }, '124'],
    [{ ke_hoach: 'Ngoài kế hoạch' }, '1234'],
  ],
};
async function verify({ db, call, ids }) {
  const flows = await db.workflow.findMany({
    where: { status: 'ACTIVE' },
    include: { templateRevision: { include: { template: true } } },
  });
  assert.equal(flows.length, 12);
  assert.equal(Object.keys(ids).length, 20);
  const catalog = await db.permission.findMany({ select: { code: true } });
  const globalPermissions = await db.permission.findMany({
    where: {
      rolePermissions: {
        some: {
          systemRole: {
            isActive: true,
            roleAssignments: {
              some: {
                employeeAssignmentId: ids.minh,
                scopeType: 'GLOBAL',
                revokedAt: null,
                validFrom: { lte: new Date() },
                validUntil: null,
              },
            },
          },
        },
      },
    },
    select: { code: true },
  });
  assert(catalog.length > 0);
  assert.deepEqual(globalPermissions.map((p) => p.code).sort(), catalog.map((p) => p.code).sort());
  console.log('PASS director permissions', catalog.length);
  let count = 0;
  for (const w of flows) {
    const code = w.templateRevision.template.code;
    for (const [values, route] of matrix[code]) {
      for (const [key, name] of people) {
        const { data } = await call('an', 'POST', '/workflows/' + w.id + '/simulate', {
          requesterAssignmentId: ids[key],
          values,
        });
        assert(data.valid, code + ' ' + key + ' ' + JSON.stringify(data.steps.filter((s) => s.error)));
        assert.equal(
          data.steps.flatMap((s, i) => (s.condition.matched ? [i + 1] : [])).join(''),
          route,
          code + ' ' + key,
        );
        for (const s of data.steps) {
          assert.equal(s.assignees.length > 0, s.condition.matched);
          assert(!s.assignees.some((a) => a.name.startsWith(name + ' ·')));
        }
        count++;
      }
    }
    console.log('PASS', code, count);
  }
}
if (require.main === module)
  run(async (c) => {
    await c.identify();
    await verify(c);
  }).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
