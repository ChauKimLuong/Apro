module.exports = (c) => {
  const {
    reg,
    assert,
    ids,
    post,
    get,
    api,
    deny,
    ui,
    setup,
    submit,
    decide,
    pending,
    tasks,
    runs,
    note,
    suspend,
  } = c;
  const service = () =>
    c.app.get(
      require('../../src/workflow-execution/delegations.service')
        .DelegationsService,
    );
  const notices = (approvalTaskId, type, who) =>
    c.db.notification.findMany({
      where: { approvalTaskId, type, recipientAssignmentId: ids[who] },
    });
  const clock = (at) =>
    jest.useFakeTimers({
      now: at,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
  const p = '/operations/delegations',
    iso = (x) => new Date(x).toISOString();
  for (const key of [
    '30-01',
    '30-02',
    '30-03',
    '30-04',
    '30-05',
    '30-06',
    '30-07',
    '31-01',
    '31-02',
    '31-03',
    '31-04',
    '31-05',
  ])
    reg(key, async () => {
      const owner = key === '30-03' ? 'lan' : 'dung',
        user = key === '30-03' ? 'tuan' : key === '31-04' ? 'phuc' : 'ha';
      const { f } = await setup([{ who: [owner] }]),
        send = () => submit(f, { ten: 'Đơn ' + key }, user);
      const old = key.startsWith('31') || key === '30-02',
        id = old ? await send() : null,
        original = old ? (await tasks(id))[0] : null;
      const day = new Date();
      day.setDate(day.getDate() + (key.startsWith('31') ? 2 : 1));
      day.setHours(9, 0, 0, 0);
      const a = +day + (key === '31-02' ? 60000 : 0),
        b = a + 7200000,
        scheduled = [];
      const data = (from, to, k = 'phuc') => ({
        delegateAssignmentId: ids[k],
        reason: 'Đi công tác',
        startsAt: iso(from),
        endsAt: iso(to),
      });
      async function schedule(body) {
        const d = await post(owner, p, body);
        scheduled.push(d.id);
        return d.id;
      }
      const revoke = () =>
        post(owner, p + '/' + scheduled.pop() + '/revoke', { recall: false });
      const scan = () => service().run(new Date());
      try {
        const d = await schedule(data(a, b));
        if (key === '30-06') {
          await deny(owner, 'POST', p, data(a + 60000, b + 60000), '');
          assert.equal(
            await c.db.approvalDelegation.count({
              where: { ownerId: ids[owner], revokedAt: null },
            }),
            1,
          );
          return;
        }
        if (key === '30-07') await schedule(data(b, b + 7200000, 'minh'));
        if (key === '30-04') await revoke();
        clock(a - 1);
        c.reset();
        if (key === '30-02') {
          await scan();
          assert.deepEqual(await pending(id), [owner]);
        }
        jest.setSystemTime(a);
        if (key === '30-05') {
          jest.setSystemTime(b - 1);
          assert.deepEqual(await pending(await send()), ['phuc']);
          jest.setSystemTime(b);
        }
        if (key === '30-07') jest.setSystemTime(b);
        if (old) await (key === '31-05' ? suspend('phuc', scan) : scan());
        const h = id || (await send()),
          t = (await tasks(h))[0];
        if (original) assert.equal(original.id, t.id);
        if (key === '31-03') {
          await scan();
          await scan();
        }
        const events = (await c.audit(h)).filter(
          (e) => e.eventType === 'TASK_TRANSFERRED',
        );
        note({
          h,
          task: t.id,
          assigned: c.keyOf(t.assigneeAssignmentId),
          transfer: events.length,
          instant: iso(Date.now()),
        });
        if (['30-03', '30-04', '30-05', '31-04', '31-05'].includes(key)) {
          assert.deepEqual(await pending(h), [owner]);
          assert.equal(events.length, 0);
          await deny(
            'phuc',
            'POST',
            '/approval-tasks/' + t.id + '/approve',
            {},
          );
          return;
        }
        if (key === '30-07') {
          assert.deepEqual(await pending(h), ['minh']);
          return;
        }
        assert.deepEqual(await pending(h), ['phuc']);
        assert.equal(t.delegationId, d);
        assert(t.delegatedAt);
        assert.equal(events.length, 1);
        assert.equal(events[0].details.ownerAssignmentId, ids[owner]);
        assert.equal(events[0].details.delegateAssignmentId, ids.phuc);
        assert.equal(
          (await notices(t.id, 'APPROVAL_REQUIRED', 'phuc')).length,
          1,
        );
        if (key === '30-01') {
          await decide(h, 'phuc');
          await c.status(h, 'APPROVED');
          assert(
            JSON.stringify(
              await get(owner, p + '/history?side=given'),
            ).includes(t.id),
          );
          await ui('ha', '/requests/' + h, 'delegated', {
            text: 'Trịnh Hoàng Phúc',
          });
        }
        if (key === '31-02') {
          assert(!(await c.inbox(owner)).includes(t.id));
          assert((await c.inbox('phuc')).includes(t.id));
          await ui('phuc', '/notifications', 'transfer', {
            notice: t.id,
            text: 'Đơn ' + key,
          });
        }
      } finally {
        jest.useRealTimers();
        c.reset();
        while (scheduled.length) await revoke();
      }
    });
  const deadlines = () =>
    c.app.get(
      require('../../src/workflow-execution/approval-deadlines.service')
        .ApprovalDeadlinesService,
    );
  const sla = async (escalate = true) => {
    const { f } = await setup([
      {
        sla: {
          slaMinutes: 120,
          remindBeforeMinutes: 15,
          escalationAssignmentId: escalate ? ids.lan : undefined,
        },
      },
    ]);
    return (await tasks(await submit(f)))[0];
  };
  const rem = 'APPROVAL_REMINDER',
    over = 'APPROVAL_OVERDUE',
    scan = (at) => deadlines().run(() => new Date(at));
  for (let i = 1; i <= 5; i++)
    reg('32-0' + i, async () => {
      const d = new Date();
      d.setHours(23, 0, 0, 0);
      if (+d < Date.now()) d.setDate(d.getDate() + 1);
      clock(d);
      c.reset();
      const cfg = await c.db.workplaceSetting.findUnique({ where: { id: 1 } });
      let t;
      try {
        if (cfg)
          await c.db.workplaceSetting.update({
            where: { id: 1 },
            data: { settings: { ...cfg.settings, business: false } },
          });
        t = await sla();
        note('Giờ liên tục UTC+7, business=false');
      } finally {
        if (cfg)
          await c.db.workplaceSetting.update({
            where: { id: 1 },
            data: { settings: cfg.settings },
          });
      }
      assert.equal(+t.dueAt, +d + 7200000);
      assert.equal(+t.remindAt, +d + 6300000);
      const at = new Date(+t.dueAt + (i === 5 ? 0 : i - 3) * 1000);
      jest.setSystemTime(at);
      if (i === 5) await decide(t.requestId, 'dung');
      const row = await c.db.workflowStepRun.findUnique({
        where: { id: t.stepRunId },
        include: {
          tasks: true,
          step: true,
          request: { include: { templateRevision: true } },
        },
      });
      const { summary } =
        require('../../src/workflow-execution/step-metrics').summarizeRuns(
          [row],
          ids.ha,
          at,
        );
      note({ due: t.dueAt, at, summary });
      if (i === 5) {
        assert.equal(+row.completedAt, +at);
        assert.equal(summary.sla_on_time, 1);
      } else {
        assert.equal(summary.breached, +(i >= 3));
        assert.equal((await tasks(t.requestId))[0].id, t.id);
      }
    });
  let measured;
  const verify = async (t, type, k, at) => {
    const ns = await notices(t.id, type, k);
    assert.equal(ns.length, 1);
    const ms = +ns[0].createdAt - at;
    note({
      id: t.id,
      type,
      at: iso(at),
      createdAt: ns[0].createdAt,
      delayMs: ms,
    });
    assert(ms >= 0 && ms <= 120000);
  };
  reg('32-06', async () => {
    c.reset();
    const t = await sla(),
      u = await sla(),
      at = Date.now() + 2500;
    await c.db.approvalTask.update({
      where: { id: t.id },
      data: { remindAt: new Date(at), dueAt: new Date(at + 900000) },
    });
    await c.db.approvalTask.update({
      where: { id: u.id },
      data: { remindAt: null, dueAt: new Date(at) },
    });
    measured = { u, at };
    const s = c.app.get(
      require('../../src/workflow-execution/approval-deadlines.scheduler')
        .ApprovalDeadlinesScheduler,
    );
    try {
      process.env.NODE_ENV = 'qa';
      s.onApplicationBootstrap();
    } finally {
      process.env.NODE_ENV = 'test';
    }
    try {
      while (Date.now() < at + 120000) {
        if (
          (await notices(t.id, rem)).length &&
          (await notices(u.id, over)).length
        )
          break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    } finally {
      await s.onModuleDestroy();
    }
    await verify(t, rem, 'dung', at);
  });
  reg('33-01', async () => {
    if (!measured) c.block('Thiếu phép đo lịch thật');
    await verify(measured.u, over, 'lan', measured.at);
  });
  for (const i of [7, 8])
    reg('32-0' + i, async () => {
      const t = await sla();
      if (i === 7) await decide(t.requestId, 'dung');
      await scan(t.remindAt);
      await scan(t.remindAt);
      assert.equal((await notices(t.id, rem, 'dung')).length, i - 7);
    });
  for (let i = 2; i <= 5; i++)
    reg('33-0' + i, async () => {
      const t = await sla(i !== 3);
      await scan(t.remindAt);
      const at = +t.dueAt - (i === 4 ? 1000 : 0);
      await scan(at);
      await scan(at);
      assert.equal(
        (await notices(t.id, over)).length,
        [2, 5].includes(i) ? 1 : 0,
      );
      assert.equal((await notices(t.id, rem)).length, 1);
      if (i === 5) {
        assert.deepEqual(await pending(t.requestId), ['dung']);
        assert.equal((await notices(t.id, over, 'lan')).length, 1);
        await ui('dung', '/inbox/' + t.id, 'late', {
          text: 'Phê duyệt bước này',
        });
        await decide(t.requestId, 'dung');
        await c.status(t.requestId, 'APPROVED');
      }
    });
  for (let i = 1; i <= 4; i++)
    reg('34-0' + i, async () => {
      const { f } = await setup(i === 1 ? [{ who: ['huy'] }] : undefined);
      if (i === 1) await submit(f);
      const id = await submit(
          f,
          { ten: 'Mã riêng tư ' + i },
          'ha',
          i === 4 ? 'private.pdf' : undefined,
        ),
        t = (await tasks(id))[0],
        n = (
          await notices(t.id, 'APPROVAL_REQUIRED', i === 1 ? 'huy' : 'dung')
        )[0],
        url = '/notifications/' + n.id + '/read',
        list = (k) => get(k, '/notifications');
      if (i === 1)
        return ui('huy', '/notifications', 'notice', {
          notice: t.id,
          text: 'Mã riêng tư 1',
        });
      if (i === 2) {
        const x = (await list('dung')).unreadCount,
          a = await c.patch('dung', url),
          b = await c.patch('dung', url);
        assert(a.data.readAt);
        assert.equal(a.data.readAt, b.data.readAt);
        assert.equal((await list('dung')).unreadCount, x - 1);
      }
      if (i === 3) {
        assert(!JSON.stringify(await list('mai')).includes(n.id));
        await deny('mai', 'PATCH', url);
        assert.equal(
          (await c.db.notification.findUnique({ where: { id: n.id } })).readAt,
          null,
        );
      }
      if (i === 4)
        await suspend('dung', async () => {
          const p = '/approval-tasks/' + t.id;
          await deny('dung', 'GET', p);
          await deny(
            'dung',
            'GET',
            p +
              '/attachments/' +
              (
                await c.db.requestAttachment.findFirst({
                  where: { requestId: id },
                })
              ).id,
          );
          await ui('dung', '/inbox/' + t.id, 'denied', {
            hidden: ['Mã riêng tư 4', 'private.pdf'],
          });
        });
    });
};
