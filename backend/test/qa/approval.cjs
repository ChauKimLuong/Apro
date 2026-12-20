module.exports = (c) => {
  const {
    reg,
    assert,
    setup,
    submit,
    decide,
    status,
    runs,
    tasks,
    pending,
    api,
    deny,
    ui,
    get,
    record,
    post,
    suspend,
    forms,
    leave,
    edit,
    sendDraft,
  } = c;
  const pair = (mode = 'ALL') => ({ who: ['lan', 'mai'], mode });
  const start = async (mode, next = false) =>
    submit((await setup(next ? [pair(mode), {}] : [pair(mode)])).f);
  const find = async (id, k) =>
    (await tasks(id, null)).find((t) => t.assigneeAssignmentId === c.ids[k]);
  const state = async (id, k, s) => assert.equal((await find(id, k)).status, s);
  const url = (t, v) => '/approval-tasks/' + t.id + '/' + v;
  const inbox = (c.inbox = async (k) =>
    JSON.stringify(await get(k, '/approval-tasks/inbox')));
  reg('24-01', async () => {
    const id = await start();
    assert.deepEqual(await pending(id), ['lan', 'mai']);
    assert.equal(new Set((await tasks(id)).map((t) => t.stepRunId)).size, 1);
  });
  reg('24-02', async () => {
    const id = await start();
    await decide(id, 'lan');
    await status(id, 'PENDING');
    await decide(id, 'mai');
    await status(id, 'APPROVED');
    assert.equal((await runs(id))[0].status, 'APPROVED');
    await ui('ha', '/requests/' + id, 'all', { text: 'Đã phê duyệt' });
  });
  reg('24-03', async () => {
    const id = await start('ALL', true);
    await decide(id, 'lan', 'reject');
    await state(id, 'mai', 'CANCELLED');
    await status(id, 'REJECTED');
    assert.equal((await runs(id)).length, 1);
  });
  reg('24-04', async () => {
    const id = await start();
    await decide(id, 'lan');
    await decide(id, 'mai', 'reject');
    await state(id, 'lan', 'APPROVED');
    await state(id, 'mai', 'REJECTED');
    await status(id, 'REJECTED');
  });
  const verbs = ['approve', 'reject', 'request-revision'],
    body = (v) => (v === 'approve' ? {} : { reason: 'Thiếu căn cứ' });
  verbs.forEach((v, i) =>
    reg('24-0' + (5 + i), async () => {
      const id = await start(),
        t = await find(id, 'lan');
      await deny('tuan', 'POST', url(t, v), body(v));
      await state(id, 'lan', 'PENDING');
      assert.equal((await tasks(id, null)).length, 2);
    }),
  );
  for (let i = 1; i <= 5; i++)
    reg('25-0' + i, async () => {
      const id = await start('ANY', i === 2),
        t = await find(id, 'lan');
      if (i === 2) {
        await decide(id, 'mai');
        await state(id, 'lan', 'CANCELLED');
        await deny('lan', 'POST', url(t, 'approve'), {});
        assert.deepEqual(await pending(id), ['dung']);
        return;
      }
      if (i === 1) {
        await decide(id, 'lan');
        await status(id, 'APPROVED');
        await state(id, 'mai', 'CANCELLED');
        assert(!(await inbox('mai')).includes(id));
        await ui('ha', '/requests/' + id, 'any', { text: 'Đã phê duyệt' });
        return;
      }
      await decide(id, 'lan', 'reject', 'Lý do P');
      await state(id, 'mai', 'PENDING');
      assert.equal((await runs(id))[0].status, 'RUNNING');
      if (i === 4) {
        await decide(id, 'mai', 'reject', 'Lý do Q');
        await status(id, 'REJECTED');
        assert.equal((await find(id, 'mai')).decisionComment, 'Lý do Q');
      }
      if (i === 5) {
        await decide(id, 'mai');
        await status(id, 'APPROVED');
      }
      assert.equal((await find(id, 'lan')).decisionComment, 'Lý do P');
    });
  for (let i = 1; i <= 4; i++)
    reg('26-0' + i, async () => {
      const id = await start('ALL', true),
        t = await find(id, 'lan');
      if (i > 2) {
        await deny(
          'lan',
          'POST',
          url(t, i === 3 ? 'request-revision' : 'reject'),
          { reason: '    ' },
        );
        await status(id, 'PENDING');
        assert.deepEqual(await find(id, 'lan'), t);
        return;
      }
      await decide(id, 'lan', 'request-revision', 'Sai số tiền');
      await status(id, 'NEEDS_REVISION');
      await state(id, 'mai', 'CANCELLED');
      await state(id, 'lan', 'REVISION_REQUESTED');
      assert.equal((await find(id, 'lan')).decisionComment, 'Sai số tiền');
      assert.deepEqual(
        (await runs(id)).map((r) => r.round),
        [1],
      );
      if (i === 1)
        await ui('ha', '/requests/' + id, 'reason', { text: 'Sai số tiền' });
    });
  for (let i = 1; i <= 4; i++)
    reg('27-0' + i, async () => {
      const id = await submit(
          forms.NGHI_PHEP,
          leave(i === 4 ? 3 : 1, 'Nghỉ phép'),
        ),
        w = (await record(id)).workflowId,
        t = (await tasks(id))[0];
      if (i === 4) await decide(id, 'dung');
      await decide(id, i === 4 ? 'lan' : 'dung', 'request-revision');
      let d;
      async function threshold(w, n) {
        const v = (await post('an', '/workflows/' + w + '/drafts')).data,
          s = await c.db.workflowStep.findFirstOrThrow({
            where: { workflowId: v.id, stepIndex: 2 },
          });
        await c.cond(v, s, [
          { fieldKey: '@leaveDays', operator: 'GTE', value: n },
        ]);
        await c.activate(v);
        return v.id;
      }
      try {
        if (i === 3) d = await threshold(w, 4);
        await edit(
          id,
          i === 2 ? leave(4, 'Cuối tuần', 4) : leave(3, 'Ba ngày'),
        );
        await sendDraft(id);
        assert.equal((await record(id)).workflowId, w);
        assert.deepEqual(await pending(id), ['dung']);
        if (i === 4) {
          assert.notEqual((await tasks(id))[0].id, t.id);
          await deny('dung', 'POST', url(t, 'approve'), {});
          assert.equal((await find(id, 'dung')).status, 'APPROVED');
          return;
        }
        await decide(id, 'dung');
        assert.deepEqual(await pending(id), i === 2 ? [] : ['lan', 'mai']);
        if (i !== 2) await decide(id, 'lan');
        await status(id, 'APPROVED');
        assert.deepEqual(
          (await runs(id))
            .filter((r) => r.round === 2 && r.status === 'APPROVED')
            .map((r) => r.step.stepIndex),
          i === 2 ? [1] : [1, 2],
        );
        if (i === 1)
          await ui('ha', '/requests/' + id, 'round', { text: 'Ba ngày' });
      } finally {
        if (d) await threshold(d, 3);
      }
    });
  const audit = (c.audit = (requestId) =>
    c.db.auditLog.findMany({ where: { requestId }, orderBy: { id: 'asc' } }));
  [
    [0, 1],
    [0, 2],
    [1, 2],
  ].forEach((pair, i) =>
    reg('28-0' + (i + 1), async () => {
      const id = await submit((await setup()).f),
        t = (await tasks(id))[0];
      const res = await Promise.all(
        pair.map((j) =>
          api('dung', 'POST', url(t, verbs[j]), body(verbs[j]), { raw: true }),
        ),
      );
      assert.equal(res.filter((r) => r.status < 300).length, 1);
      assert(res.some((r) => [403, 404, 409].includes(r.status)));
      const a = (await tasks(id, null))[0];
      assert.equal(
        (await audit(id)).filter(
          (e) => e.eventType === 'APPROVAL_TASK_' + a.status,
        ).length,
        1,
      );
      assert.equal((await runs(id)).length, 1);
      await status(
        id,
        a.status === 'REVISION_REQUESTED' ? 'NEEDS_REVISION' : a.status,
      );
    }),
  );
  for (const [i, table] of [
    [4, 'audit_logs'],
    [5, 'approval_tasks'],
  ])
    reg('28-0' + i, async () => {
      const id = await submit((await setup([{}, { who: ['lan'] }])).f),
        snap = async () =>
          JSON.stringify([
            await record(id),
            await runs(id),
            await tasks(id, null),
            await audit(id),
            await c.db.notification.findMany({
              where: { requestId: id },
              orderBy: { id: 'asc' },
            }),
          ]),
        before = await snap();
      const sql = (s) => c.db.$executeRawUnsafe(s);
      await sql(
        "CREATE FUNCTION qa_stop() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'QA rollback'; END $$",
      );
      try {
        await sql(
          'CREATE TRIGGER qa_stop BEFORE INSERT ON ' +
            table +
            ' FOR EACH ROW EXECUTE FUNCTION qa_stop()',
        );
        assert.equal(
          (await decide(id, 'dung', 'approve', undefined, true)).status,
          500,
        );
        assert.equal(await snap(), before);
        c.note('Rollback ' + table);
      } finally {
        await sql('DROP FUNCTION qa_stop() CASCADE');
      }
    });
  reg('29-01', async () => {
    const { f, w } = await setup([
      { mode: 'ANY', who: ['dung'] },
      { who: ['lan'] },
    ]);
    const id = await c.draft(f);
    const retry = '/requests/' + id + '/retry-approval';
    const blockedReason = 'NO_ELIGIBLE_APPROVER';
    let runId;
    await suspend('dung', async () => {
      const r = await api(
        'ha',
        'POST',
        '/requests/' + id + '/submit',
        { expectedDraftVersion: (await record(id)).draftVersion },
        { raw: true },
      );
      assert.equal(r.status, 200);
      assert.equal(r.body.stepRun.status, 'BLOCKED');
      assert.equal(r.body.stepRun.blockedReason, blockedReason);
      assert.equal(r.body.stepRun.taskCount, 0);
      runId = r.body.stepRun.id;
      const h = await record(id);
      assert.equal(h.status, 'PENDING');
      assert.equal(h.workflowId, w.id);
      assert.equal(h.currentRound, 1);
      const progress = await get('ha', '/requests/' + id + '/progress');
      assert.equal(progress.currentStepIndex, 1);
      assert.equal(progress.steps[0].blockedReason, blockedReason);
      await deny('ha', 'POST', retry, undefined, blockedReason);
      const rs = await runs(id);
      assert.equal(rs.length, 1);
      assert.equal(rs[0].id, runId);
      assert.equal(rs[0].step.stepIndex, 1);
      assert.equal(rs[0].status, 'BLOCKED');
      assert.equal(rs[0].blockedReason, blockedReason);
      assert.equal((await tasks(id, null)).length, 0);
      assert.equal(
        await c.db.notification.count({ where: { requestId: id } }),
        0,
      );
      c.note({
        id,
        runId,
        request: h.status,
        step: rs[0].status,
        blockedReason,
        tasks: 0,
      });
      await ui('ha', '/requests/' + id, 'blocked', {
        text: 'chưa có đủ người duyệt phù hợp',
      });
    });
    const responses = await Promise.all(
      [1, 2].map(() => api('ha', 'POST', retry, undefined, { raw: true })),
    );
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const rs = await runs(id);
    assert.equal(rs.length, 1);
    assert.equal(rs[0].id, runId);
    assert.equal(rs[0].status, 'RUNNING');
    assert.equal(rs[0].blockedReason, null);
    assert.equal((await c.rounds(id)).length, 1);
    assert.deepEqual(await pending(id), ['dung']);
    assert.equal(
      await c.db.notification.count({
        where: { requestId: id, type: 'APPROVAL_REQUIRED' },
      }),
      1,
    );
    c.note({ runId, step: rs[0].status, tasks: 1, notifications: 1 });
  });
  for (let i = 2; i <= 5; i++)
    reg('29-0' + i, async () => {
      const id = await submit(
          (await setup([{}, pair(i === 3 ? 'ANY' : 'ALL'), {}])).f,
        ),
        retry = () => post('ha', '/requests/' + id + '/retry-approval');
      async function check() {
        const rs = await runs(id);
        assert.equal(rs.length, 2);
        assert.equal(rs[1].status, 'BLOCKED');
        assert(rs[1].blockedReason);
        if (i === 3) assert.equal(rs[1].blockedReason, 'NO_ELIGIBLE_APPROVER');
        assert.deepEqual(await pending(id), []);
      }
      async function run() {
        await decide(id, 'dung');
        await check();
        if (i === 4) {
          await deny(
            'ha',
            'POST',
            '/requests/' + id + '/retry-approval',
            undefined,
            'NO_ELIGIBLE_APPROVER',
          );
          await check();
        }
      }
      await suspend('mai', () => (i === 3 ? suspend('lan', run) : run()));
      if (i === 5) {
        await retry();
        assert.deepEqual(await pending(id), ['lan', 'mai']);
        assert.equal((await runs(id))[1].status, 'RUNNING');
      }
    });
};
