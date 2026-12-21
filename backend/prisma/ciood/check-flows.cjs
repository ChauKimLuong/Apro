const assert = require('node:assert/strict');
const run = require('./runtime.cjs');
const seed = require('./examples.cjs');
const { leave, buy, trip } = seed.fixtures;
async function check(ctx) {
  const { db, call, ids } = ctx;
  assert(
    new URL(process.env.DATABASE_URL).pathname.startsWith('/apro_ciood_qa'),
    'Chỉ ghi hồ sơ kiểm thử trên bản sao QA',
  );
  const pending = async (requestId) =>
    await db.approvalTask.findMany({ where: { requestId, status: 'PENDING' } });
  const approve = async (key, t) => call(key, 'POST', '/approval-tasks/' + t.id + '/approve', {});
  const [short, medium, long, small, large, foreign] = await seed(ctx, [
    ['ha', 'NGHI_PHEP', leave(2, 'Nghỉ ngắn ngày'), 'dung'],
    ['ha', 'NGHI_PHEP', leave(3, 'Nghỉ ba ngày'), 'dung lan'],
    ['ha', 'NGHI_PHEP', leave(5, 'Nghỉ năm ngày'), 'dung mai van'],
    ['ha', 'MUA_SAM', buy('Máy in', 4999999, 'Dưới ngưỡng'), 'dung huy'],
    ['ha', 'MUA_SAM', buy('Máy in', 5000000, 'Đúng ngưỡng'), 'dung tram', 'PENDING'],
    ['ha', 'CONG_TAC', trip('Seoul', 2000000, 'Nước ngoài'), 'dung tram minh'],
  ]);
  for (const [r, route] of [
    [short, '1'],
    [medium, '12'],
    [long, '123'],
    [small, '12'],
    [foreign, '123'],
  ]) {
    const runs = await db.workflowStepRun.findMany({ where: { requestId: r.id }, include: { step: true } });
    assert.equal(
      runs
        .filter((s) => s.status === 'APPROVED')
        .map((s) => s.step.stepIndex)
        .sort()
        .join(''),
      route,
    );
  }
  const remaining = await pending(large.id);
  assert.deepEqual(
    remaining.map((t) => t.assigneeAssignmentId),
    [ids.quan],
  );
  await call('ha', 'GET', '/approval-tasks/' + remaining[0].id, undefined, 403);
  await call('dung', 'GET', '/approval-tasks/' + remaining[0].id, undefined, 404);
  await approve('quan', remaining[0]);
  const final = await pending(large.id);
  assert.deepEqual(final.map((t) => t.assigneeAssignmentId).sort(), [ids.minh, ids.van].sort());
  await approve(
    'minh',
    final.find((t) => t.assigneeAssignmentId === ids.minh),
  );
  assert.equal((await pending(large.id)).length, 0);
  assert.equal((await db.request.findUniqueOrThrow({ where: { id: large.id } })).status, 'APPROVED');
  console.log('PASS thresholds, ALL, ANY and isolation');
  const [returned] = await seed(ctx, [
    ['ha', 'NGHI_PHEP', leave(1, 'Thay đổi kế hoạch'), '?dung', 'NEEDS_REVISION', 'Bổ sung lịch bàn giao.'],
  ]);
  const base = '/requests/' + returned.id;
  await call('ha', 'PATCH', base + '/draft', {
    expectedDraftVersion: returned.draftVersion,
    values: leave(3, 'Đã bàn giao công việc cho Phúc'),
  });
  await call('ha', 'POST', base + '/submit', { expectedDraftVersion: returned.draftVersion + 1 });
  await approve('dung', (await pending(returned.id))[0]);
  const hr = await pending(returned.id);
  assert(hr.some((t) => t.assigneeAssignmentId === ids.lan));
  await approve(
    'lan',
    hr.find((t) => t.assigneeAssignmentId === ids.lan),
  );
  const updated = await db.request.findUniqueOrThrow({ where: { id: returned.id } });
  assert.equal(updated.currentRound, 2);
  assert.equal(updated.status, 'APPROVED');
  console.log('PASS re-evaluate conditions after revision');
  const schedule = await call('dung', 'POST', '/operations/delegations', {
    delegateAssignmentId: ids.phuc,
    reason: 'Công tác',
    startsAt: new Date(Date.now() - 1000).toISOString(),
    endsAt: new Date(Date.now() + 3600000).toISOString(),
  });
  try {
    const [delegated] = await seed(ctx, [['ha', 'NGHI_PHEP', leave(1, 'Nghỉ phép theo lịch'), 'phuc']]);
    const history = await call('dung', 'GET', '/operations/delegations/history?side=given');
    assert(history.some((h) => h.requestId === delegated.id && h.status === 'APPROVED'));
  } finally {
    await call('dung', 'POST', '/operations/delegations/' + schedule.id + '/revoke', { recall: true });
  }
  const [after] = await seed(ctx, [['ha', 'NGHI_PHEP', leave(1, 'Nghỉ sau khi thu hồi'), '', 'PENDING']]);
  assert.equal((await pending(after.id))[0].assigneeAssignmentId, ids.dung);
  console.log('PASS delegation, decision history and revocation');
}
run(async (ctx) => {
  await ctx.identify();
  await check(ctx);
}).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
