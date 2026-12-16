const { setup, people, email, password, dir } = require('./company.cjs');
const forms = require('./forms.cjs');
const run = require('./runtime.cjs');
const fs = require('node:fs'),
  path = require('node:path');

async function publish({ db, ids, call }) {
  const council = await db.systemRole.findUniqueOrThrow({ where: { code: 'PURCHASE_COUNCIL' } });
  const root = await db.organizationalUnit.findFirstOrThrow({ where: { type: 'COMPANY' } });
  for (const { steps, ...form } of forms) {
    const { data: t } = await call('an', 'POST', '/form-templates', {
      ...form,
      targetOrganizationalUnitId: root.id,
    });
    await call('an', 'POST', '/form-templates/drafts/' + t.id + '/publish', { expectedVersion: t.version });
    const { data: w } = await call('an', 'POST', '/workflows', {
      formTemplateId: t.id,
      templateVersion: t.version,
    });
    const base = '/workflows/' + w.id;
    for (const { name, mode, who, hours, conditions, conditionMode } of steps) {
      const approverRules = who.map((key) =>
        key === 'manager'
          ? { type: 'DIRECT_MANAGER', fallbackAssignmentId: ids.van }
          : key === 'council'
            ? { type: 'ROLE', roleId: council.id }
            : { type: 'ASSIGNMENT', assignmentId: ids[key] },
      );
      const { data: step } = await call('an', 'POST', base + '/steps', {
        name,
        mode,
        approverRules,
        sla: { slaMinutes: 60 * hours, remindBeforeMinutes: 30, escalationAssignmentId: ids.an },
      });
      if (conditions.length)
        await call('an', 'PUT', base + '/steps/' + step.id + '/conditions', { conditionMode, conditions });
    }
    await call('an', 'PATCH', base + '/activate');
    console.log('ACTIVE', form.code, steps.length);
  }
}
async function accounts(db) {
  const records = await db.user.findMany({ select: { employeeCode: true, email: true } });
  const lines = people.map(([key, name, , title]) =>
    [name, title, records.find((u) => u.email === email(key)).employeeCode, email(key), password(key)].join(
      ' | ',
    ),
  );
  fs.writeFileSync(
    path.join(dir, 'Tai-khoan-CiooD.md'),
    [
      '# CiooD · Tài khoản demo nội bộ',
      'Chỉ dùng trên máy demo. Không trình chiếu hoặc gửi kèm mã nguồn.',
      '',
      'Nhân viên | Chức danh | Mã nhân viên | Email | Mật khẩu',
      '---|---|---|---|---',
      ...lines,
    ].join('\n'),
    { mode: 0o600 },
  );
}
if (require.main === module)
  run(async (ctx) => {
    await setup(ctx.db);
    await ctx.identify();
    await publish(ctx);
    const created = await require('./examples.cjs')(ctx);
    await require('./history.cjs')(ctx.db, created);
    const ha = await ctx.db.user.findUniqueOrThrow({ where: { email: email('ha') } });
    const pinned = await ctx.db.formTemplate.findMany({
      where: { code: { in: ['NGHI_PHEP', 'MUA_SAM', 'CONG_TAC'] } },
    });
    await ctx.db.formFavorite.createMany({ data: pinned.map((t) => ({ userId: ha.id, templateId: t.id })) });
    await accounts(ctx.db);
  }).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { publish, accounts };
