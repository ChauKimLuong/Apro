module.exports = (c) => {
  const {
    reg,
    assert,
    ids,
    api,
    get,
    deny,
    setup,
    submit,
    decide,
    runs,
    ui,
    note,
    field,
    code,
  } = c;
  const minute = 60000,
    instant = (n, d = 0) => new Date(Date.UTC(2025, 1, n, 2, d));
  const url = (n, end = 120) =>
    '/operations/metrics?from=' +
    instant(n).toISOString() +
    '&to=' +
    instant(n, end).toISOString();
  const report = async (n, k = 'minh', end) => {
    const r = await get(k, url(n, end));
    note({ summary: r.summary, groups: r.bottlenecks });
    return r;
  };
  async function stamp(id, n, start, durations) {
    const rs = await runs(id);
    for (const [i, r] of rs.entries()) {
      const enteredAt = instant(n, start),
        completedAt =
          durations[i] == null ? null : instant(n, start + durations[i]);
      await c.db.workflowStepRun.update({
        where: { id: r.id },
        data: { enteredAt, completedAt },
      });
      await c.db.approvalTask.updateMany({
        where: { stepRunId: r.id },
        data: {
          createdAt: enteredAt,
          dueAt: new Date(+enteredAt + 30 * minute),
          decidedAt: r.status === 'CANCELLED' ? null : completedAt,
        },
      });
      start += durations[i] || 0;
    }
  }
  reg('38-01', async () => {
    const { f } = await setup();
    for (let i = 0; i < 4; i++) {
      const id = await submit(f);
      if (i === 0) {
        await decide(id, 'dung', 'request-revision');
        await c.sendDraft(id);
      }
      if (i < 3) await decide(id, 'dung', i === 2 ? 'reject' : 'approve');
      await stamp(id, 1, i * 10, i === 0 ? [1, 2] : i === 3 ? [] : [1]);
    }
    const r = await report(1);
    await ui('minh', '/metrics', 'count', { text: 'Đang chờ xử lý' });
    assert.equal(
      r.summary.requests,
      4,
      'API trả ' +
        r.summary.steps +
        ' lượt bước cho 4 hồ sơ, thiếu tổng hồ sơ và nhóm theo trạng thái',
    );
    assert.deepEqual(r.summary.byStatus, {
      APPROVED: 2,
      REJECTED: 1,
      PENDING: 1,
    });
  });
  const step = (name) => ({ name, who: ['lan'], sla: { slaMinutes: 30 } });
  reg('38-02', async () => {
    const { f } = await setup([step('A')]);
    for (const x of [10, 20, 60]) {
      const id = await submit(f);
      await decide(id, 'lan');
      await stamp(id, 2, 0, [x]);
    }
    const [a] = (await report(2)).bottlenecks;
    assert.deepEqual(
      [a.avg_completed_minutes, a.p95_completed_minutes, a.breached],
      [30, 60, 1],
    );
  });
  reg('38-03', async () => {
    for (const [key, ds] of [
      ['A', [40, 45]],
      ['B', [60, 10]],
    ]) {
      const { f } = await setup([step(key)]);
      for (const x of ds) {
        const id = await submit(f);
        await decide(id, 'lan');
        await stamp(id, 3, 0, [x]);
      }
      const id = await submit(f);
      await c.patch('ha', '/requests/' + id + '/cancel', {
        expectedStatus: 'PENDING',
      });
      await stamp(id, 3, 0, [5]);
      if (key === 'A')
        await c.db.workflowStepRun.update({
          where: { id: (await runs(id))[0].id },
          data: { status: 'SKIPPED' },
        });
    }
    const r = await report(3);
    assert.equal(r.summary.steps, 4);
    assert.deepEqual(
      r.bottlenecks.map((a) => [a.name, a.breached]),
      [
        ['A', 2],
        ['B', 1],
      ],
    );
  });
  reg('38-04', async () => {
    const id = await submit((await setup([step('A'), step('B')])).f);
    await c.finish(id);
    await stamp(id, 4, 0, [30, 60]);
    await c.db.request.update({
      where: { id },
      data: {
        createdAt: instant(4),
        submittedAt: instant(4),
        decidedAt: instant(4, 90),
      },
    });
    const r = await report(4);
    assert.equal(
      r.summary.avg_request_minutes,
      90,
      'API chỉ có thời gian từng bước 30 và 60 phút, thiếu thời gian toàn hồ sơ 90 phút',
    );
  });
  reg('38-05', async () => {
    const { f } = await setup(),
      ids = [];
    for (const n of [-1, 0, 59, 60]) {
      const id = await submit(f);
      ids.push(id);
      await stamp(id, 5, n, []);
    }
    const r = await report(5, 'minh', 60);
    assert.equal(r.summary.requests, 2);
    assert.deepEqual(
      r.pending.map((x) => x.request_id).sort(),
      ids.slice(1, 3).sort(),
    );
  });
  reg('38-06', async () => {
    const { f } = await setup([step('Duyệt')]),
      a = [];
    for (const k of ['ha', 'phuc', 'nam', 'tuan', 'tuan', 'tuan', 'tuan']) {
      const id = await submit(f, undefined, k);
      await stamp(id, 6, 0, []);
      a.push(id);
    }
    assert.equal((await report(6)).summary.steps, 7);
    const r = await report(6, 'dung');
    assert.equal(r.summary.steps, 3);
    assert.equal(r.summary.requests, 3);
    assert.deepEqual(r.summary.byStatus, { PENDING: 3 });
    assert.equal(r.summary.avg_request_minutes, null);
    assert.deepEqual(
      r.pending.map((x) => x.request_id).sort(),
      a.slice(0, 3).sort(),
    );
  });
  reg('38-07', async () => {
    const id = await submit((await setup()).f);
    await stamp(id, 7, 0, []);
    assert.equal((await report(7)).summary.steps, 1);
    const r = await report(8);
    assert.equal(r.summary.steps, 0);
    assert.equal(r.summary.requests, 0);
    assert.deepEqual(r.summary.byStatus, {});
    assert.equal(r.summary.avg_request_minutes, null);
    assert.deepEqual(r.pending, []);
    assert.deepEqual(r.bottlenecks, []);
    await ui('minh', '/metrics', 'empty', { empty: true });
  });
  reg('38-08', () => deny('tuan', 'GET', url(1)));
  const doc = async () =>
    submit(
      (
        await setup(undefined, [
          field('ten', 'Lý do'),
          field('tien', 'Số tiền', 'NUMBER'),
        ])
      ).f,
      { ten: 'Chi phí đi Đà Nẵng', tien: 5000000 },
    );
  reg('39-01', async () => {
    const id = await doc();
    await ui('ha', '/requests/' + id + '/print', 'print', { print: code(id) });
  });
  const csv = (k, f, items, inbox = false, actor) =>
    ui(
      k,
      (inbox ? '/inbox' : '/requests') +
        '?search=' +
        encodeURIComponent(f.name) +
        (inbox ? '' : '&status=PENDING'),
      'export',
      { csv: items.map(code), actor },
    );
  for (const i of [2, 3])
    reg('39-0' + i, async () => {
      const { f } = await setup(),
        a = [];
      const old = await submit(f);
      await decide(old, 'dung');
      for (let j = 0; j < (i === 2 ? 12 : 2); j++) a.push(await submit(f));
      await csv(i === 2 ? 'ha' : 'dung', f, a, i === 3);
    });
  reg('39-04', async () => {
    const id = await doc();
    await deny('tuan', 'GET', '/requests/' + id + '/detail');
    await ui('tuan', '/requests/' + id + '/print', 'hidden', {
      hidden: ['Chi phí đi Đà Nẵng', code(id), 'In / Lưu PDF'],
    });
  });
  reg('39-05', async () => {
    const actor = await c.dual(),
      { f } = await setup([step('A')]),
      x = await submit(f),
      y = (
        await api(
          'ha',
          'POST',
          '/requests/submit',
          { ...c.payload(f), requestId: c.uuid() },
          { actor },
        )
      ).request.id;
    await ui('ha', '/requests?search=' + encodeURIComponent(f.name), 'before', {
      actor: ids.ha,
      text: f.name.toUpperCase(),
    });
    note({ before: x, after: y });
    try {
      await csv('ha', f, [y], false, actor);
    } finally {
      await ui(
        'ha',
        '/requests?search=' + encodeURIComponent(f.name),
        'restored',
        { actor: ids.ha, text: f.name.toUpperCase() },
      );
    }
  });
  reg('39-06', async () => {
    const { f } = await setup([{ who: ['bao'] }]),
      id = await submit(f, undefined, 'tuan');
    assert((await c.inbox('bao')).includes(id));
    await c.suspend('bao', async () => {
      const r = await api('bao', 'GET', '/approval-tasks/inbox', undefined, {
        raw: true,
      });
      assert(
        [200, 403].includes(r.status) && !JSON.stringify(r.body).includes(id),
      );
      await ui('bao', '/inbox', 'revoked', {
        hidden: [code(id), f.name.toUpperCase()],
      });
    });
  });
};
