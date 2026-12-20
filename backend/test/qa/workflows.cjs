module.exports = (c) => {
  const {
    reg,
    assert,
    wf,
    rq,
    api,
    get,
    post,
    patch,
    deny,
    ui,
    field,
    setup,
    payload,
    submit,
    record,
    block,
    note,
    uuid,
    decide,
    activate,
    pending,
    suspend,
    finish,
    route,
    runs,
  } = c;
  const steps = (w) =>
    c.db.workflowStep.findMany({
      where: { workflowId: w.id },
      orderBy: { stepIndex: 'asc' },
    });
  const path = (w) => wf + '/' + w.id;
  const change = (w, s) => path(w) + '/steps/' + s.id;
  const order = (w, ss, idx) =>
    patch('an', path(w) + '/steps/order', {
      expectedStepIds: ss.map((s) => s.id),
      stepIds: idx.map((i) => ss[i].id),
    });
  const base = () =>
    setup(
      [{ sla: { slaMinutes: 120 } }, { sla: { slaMinutes: 60 } }, {}],
      undefined,
      false,
    );
  reg('14-01', async () => {
    const { w, f, ss } = await base();
    await order(w, ss, [1, 0, 2]);
    const rows = await steps(w);
    assert.deepEqual(
      rows.map((s) => s.slaMinutes),
      [60, 120, null],
    );
    await ui('an', '/workflows?form=' + f.id, 'order', { text: 'Bước 2' });
  });
  reg('14-02', async () => {
    const { w, ss } = await base();
    await order(w, ss, [0, 2, 1]);
    assert.deepEqual(
      (await steps(w)).map((s) => [s.id, s.stepIndex]),
      [0, 2, 1].map((j, i) => [ss[j].id, i + 1]),
    );
  });
  reg('14-03', async () => {
    const { w, ss } = await base();
    await order(w, ss, [2, 1, 0]);
    await deny(
      'an',
      'PATCH',
      path(w) + '/steps/order',
      {
        expectedStepIds: ss.map((s) => s.id),
        stepIds: [1, 0, 2].map((i) => ss[i].id),
      },
      'WORKFLOW_STEP_ORDER_CHANGED',
    );
    assert.deepEqual(
      (await steps(w)).map((s) => s.id),
      ss.map((s) => s.id).reverse(),
    );
  });
  reg('14-04', async () => {
    const { w, ss } = await base();
    await deny('an', 'PATCH', change(w, ss[0]), { sla: { slaMinutes: 0 } });
    assert.equal((await steps(w))[0].slaMinutes, 120);
  });
  const fs = [
    field('so_tien', 'Số tiền', 'NUMBER'),
    field('pham_vi', 'Phạm vi', 'TEXT', false),
  ];
  const threshold = { fieldKey: 'so_tien', operator: 'GTE', value: 5000000 };
  const vals = (so_tien = 5000000, b = true) => ({
    so_tien,
    pham_vi: b ? 'Nước ngoài' : 'Trong nước',
  });
  const bad = async () => {
    const r = await setup([{}, { conditions: [threshold] }], fs, false);
    await deny(
      'an',
      'PUT',
      change(r.w, r.ss[0]) + '/conditions',
      { conditions: [threshold], conditionMode: 'ALL' },
      'WORKFLOW_FIRST_STEP_CONDITIONAL',
    );
    const [, second] = await steps(r.w);
    await c.db.workflowStep.update({
      where: { id: r.ss[0].id },
      data: { conditions: second.conditions },
    });
    note(
      'Chèn điều kiện vào bước 1 trong DB QA sau khi API từ chối để thử chốt kiểm tra tiếp theo',
    );
    return r;
  };
  reg('14-05', async () => {
    const { w } = await bad();
    const r = await api('an', 'PATCH', path(w) + '/activate', undefined, {
      raw: true,
    });
    assert.equal(r.status, 409);
    assert.equal(
      (await c.db.workflow.findUnique({ where: { id: w.id } })).status,
      'DRAFT',
    );
    assert.equal(r.body.code, 'WORKFLOW_FIRST_STEP_CONDITIONAL');
    note({ http: r.status, code: r.body.code, workflowStatus: 'DRAFT' });
  });
  reg('14-06', async () => {
    const { w } = await setup([{}, { conditions: [threshold] }], fs, false);
    assert.equal((await activate(w)).code, 'WORKFLOW_ACTIVATED');
    assert.equal((await steps(w)).length, 2);
  });
  reg('14-07', async () => {
    const { w } = await setup([], undefined, false);
    await deny(
      'an',
      'PATCH',
      path(w) + '/activate',
      undefined,
      'WORKFLOW_EMPTY',
    );
  });
  [
    [4999999, true, false],
    [5000000, true, true],
    [5000001, true, true],
    [5000000, false, false],
    [4999999, false, false],
    [5000000, false, true],
    [4999999, true, true],
    [5000000, true, true],
  ].forEach(([v, b, yes], i) =>
    reg('15-0' + (i + 1), async () => {
      const { f } = await setup(
        [
          {},
          {
            who: ['lan'],
            conditionMode: i < 4 ? 'ALL' : 'ANY',
            conditions: [
              threshold,
              { fieldKey: 'pham_vi', operator: 'EQ', value: 'Nước ngoài' },
            ],
          },
        ],
        fs,
      );
      const id = await submit(f, vals(v, b));
      await decide(id, 'dung');
      const stepStatus = (await runs(id))[1].status;
      const assignees = await pending(id);
      note({ mode: i < 4 ? 'ALL' : 'ANY', values: vals(v, b), stepStatus, assignees });
      assert.equal(stepStatus, yes ? 'RUNNING' : 'SKIPPED');
      assert.deepEqual(assignees, yes ? ['lan'] : []);
    }),
  );
  const verify = async (who, to, mode = 'ALL', k = 'ha') => {
    const { f } = await setup([{ who, mode }]);
    const id = await submit(f, undefined, k);
    assert.deepEqual(await pending(id), [to]);
  };
  reg('16-01', () => verify(['manager'], 'dung'));
  reg('16-02', () =>
    verify([{ type: 'MANAGER_LEVEL', level: 2 }], 'quan', 'ALL', 'tuan'),
  );
  reg('16-03', () => verify(['lan'], 'lan'));
  reg('16-04', () => verify(['dung', 'lan'], 'lan', 'ANY', 'dung'));
  reg('16-05', async () => {
    const { f } = await setup([{ who: ['lan', 'mai'], mode: 'ANY' }]);
    await suspend('mai', async () => {
      const id = await submit(f);
      assert.deepEqual(await pending(id), ['lan']);
      assert.equal(
        await c.db.notification.count({
          where: { requestId: id, recipientAssignmentId: c.ids.mai },
        }),
        0,
      );
    });
  });
  reg('16-06', () => verify(['manager', 'dung'], 'dung'));
  reg('16-07', async () => {
    const { w, ss } = await base();
    await deny(
      'an',
      'PATCH',
      change(w, ss[0]),
      { approverRules: [c.rule('lan'), c.rule('lan')] },
      'DUPLICATE_WORKFLOW_APPROVER_RULE',
    );
    assert.equal((await steps(w))[0].approverRules.length, 1);
  });
  const pair = { who: ['lan', 'mai'] };
  for (const i of [1, 2, 3])
    reg('17-0' + i, async () => {
      const { w, ss, f } = await setup(
        [pair, { ...pair, mode: i === 1 ? 'ANY' : 'ALL' }],
        undefined,
        false,
      );
      if (i === 2) await patch('an', change(w, ss[1]), { mode: 'ANY' });
      if (i === 3)
        await deny('an', 'PATCH', change(w, ss[1]), { mode: 'SOME' });
      const read = (await get('an', path(w))).data.steps;
      assert.deepEqual(
        read.map((x) => x.mode),
        ['ALL', i === 3 ? 'ALL' : 'ANY'],
      );
      for (const x of read)
        assert.deepEqual(
          x.approverRules.map((a) => a.assignmentId).sort(),
          [c.ids.lan, c.ids.mai].sort(),
        );
      if (i === 1)
        await ui('an', '/workflows?form=' + f.id, 'modes', { text: 'Bước 2' });
    });
  for (const i of [4, 5])
    reg('17-0' + i, async () => {
      const { f } = await setup([{ ...pair, mode: i === 4 ? 'ALL' : 'ANY' }]);
      const id = await submit(f);
      await decide(id, 'lan');
      await c.status(id, i === 4 ? 'PENDING' : 'APPROVED');
      assert.deepEqual(await pending(id), i === 4 ? ['mai'] : []);
      if (i === 5) assert.equal((await c.tasks(id, 'CANCELLED')).length, 1);
    });
  const simulate = async (w, values = { ten: 'QA' }) =>
    (
      await post('an', path(w) + '/simulate', {
        values,
        requesterAssignmentId: c.ids.ha,
      })
    ).data;
  const counts = () =>
    Promise.all([c.db.request.count(), c.db.approvalTask.count()]);
  for (const i of [1, 2, 3])
    reg('18-0' + i, async () => {
      const f = i === 3 ? c.forms.NGHI_PHEP : c.forms.MUA_SAM;
      const w = await c.db.workflow.findFirstOrThrow({
        where: { formTemplateId: f.id, status: 'ACTIVE' },
      });
      const values =
        i === 3
          ? c.leave(3, 'Nghỉ thử')
          : c.buy('Máy in', i === 1 ? 4999999 : 5000000, 'Mua thử');
      const before = await counts();
      const sim =
        i === 3
          ? (
              await post('ha', wf + '/' + f.id + '/preview', {
                values,
                requesterAssignmentId: c.ids.ha,
              })
            ).data
          : await simulate(w, values);
      assert.deepEqual(await counts(), before);
      assert(sim.valid);
      const id = await submit(f, values);
      assert.equal(await finish(id), ['12', '134', '12'][i - 1]);
      const actual = await runs(id);
      for (const [j, s] of sim.steps.entries()) {
        assert.equal(s.condition.matched, actual[j].status !== 'SKIPPED');
        const people = await c.db.approvalTask.findMany({
          where: { stepRunId: actual[j].id },
          include: { assignee: { include: { user: true } } },
        });
        assert.deepEqual(
          s.assignees.map((a) => a.name.split(' · ')[0]).sort(),
          people.map((t) => t.assignee.user.fullName).sort(),
        );
      }
      if (i === 3) await ui('ha', rq + '/' + id, 'leave', { text: 'Nghỉ thử' });
    });
  reg('18-04', async () => {
    const { w } = await setup([], undefined, false);
    const s = await simulate(w);
    assert.equal(s.valid, false);
    assert.equal(s.steps.length, 0);
  });
  reg('18-05', async () => {
    const { w, ss } = await bad();
    const before = await counts();
    for (const amount of [5000000, 4999999]) {
      const s = await simulate(w, vals(amount));
      const first = s.steps[0];
      note({ amount, valid: s.valid, step: first });
      assert.equal(s.valid, false);
      assert.equal(first.id, ss[0].id);
      assert.match(first.error, /bước đầu tiên.*điều kiện/i);
      assert.equal(first.condition.matched, false);
      assert.deepEqual(first.assignees, []);
      assert.equal(s.steps[1].condition.matched, amount >= 5000000);
    }
    assert.deepEqual(await counts(), before);
    await deny('an', 'PATCH', path(w) + '/activate', undefined,
      'WORKFLOW_FIRST_STEP_CONDITIONAL');
    assert.equal((await c.db.workflow.findUniqueOrThrow({ where: { id: w.id } })).status, 'DRAFT');
  });
  for (const i of [6, 7])
    reg('18-0' + i, async () => {
      const { w } = await setup(
        [{}, { who: ['lan'], conditions: i === 7 ? [threshold] : undefined }],
        fs,
        false,
      );
      await suspend('lan', async () => {
        const s = await simulate(w, vals(4000000));
        assert.equal(s.valid, i === 7);
        assert.equal(!!s.steps[1].error, i === 6);
        assert.equal(s.steps[1].assignees.length, 0);
      });
    });
  c.copyWorkflow = async (w, active = true) => {
    const d = (await post('an', path(w) + '/drafts')).data;
    const ss = await steps(d);
    await patch('an', change(d, ss.at(-1)), { approverRules: [c.rule('mai')] });
    if (active) await activate(d);
    return d;
  };
  for (const i of [1, 2, 3, 4])
    reg('19-0' + i, async () => {
      const { w, f, ss } = await setup(i === 2 ? [{}, { who: ['lan'] }] : [{}]);
      if (i === 3) {
        await submit(f);
        await deny(
          'an',
          'PATCH',
          change(w, ss[0]),
          { name: 'Đã đổi' },
          'WORKFLOW_NOT_DRAFT',
        );
        assert.equal((await steps(w))[0].name, 'Bước 1');
        return;
      }
      const old = i === 2 ? await submit(f) : null;
      const d = await c.copyWorkflow(w, i !== 4);
      const id = old || (await submit(f));
      if (old) await decide(id, 'dung');
      assert.equal((await record(id)).workflowId, i === 1 ? d.id : w.id);
      assert.deepEqual(await pending(id), [
        i === 1 ? 'mai' : i === 2 ? 'lan' : 'dung',
      ]);
    });
};
