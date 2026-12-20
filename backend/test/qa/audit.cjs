module.exports = (c) => {
  const {
    reg,
    assert,
    ids,
    api,
    get,
    post,
    deny,
    setup,
    submit,
    tasks,
    decide,
    runs,
    status,
    ui,
    note,
    suspend,
  } = c;
  const path = (id) => '/requests/' + id,
    code = (c.code = (id) => 'YC-' + id.slice(0, 8).toUpperCase());
  const progress = async (id) => {
    const x = await get('ha', path(id) + '/progress');
    return x.data || x.progress || x;
  };
  c.dual = async () => {
    const a = await c.second();
    for (const employeeAssignmentId of [ids.ha, a])
      for (const role of ['REQUESTER', 'REQUEST_APPROVER']) {
        const systemRoleId = (
          await c.db.systemRole.findUniqueOrThrow({ where: { code: role } })
        ).id;
        if (
          !(await c.db.roleAssignment.count({
            where: { employeeAssignmentId, systemRoleId },
          }))
        )
          await c.db.roleAssignment.create({
            data: {
              employeeAssignmentId,
              systemRoleId,
              scopeType: 'GLOBAL',
              validFrom: new Date(Date.now() - 10000),
            },
          });
      }
    return a;
  };
  reg('35-01', async () => {
    const a = await c.dual(),
      names = {},
      send = async (assignmentId) => {
        const { f } = await setup([
            { who: [{ type: 'ASSIGNMENT', assignmentId }] },
          ]),
          id = await submit(f, undefined, 'phuc');
        names[id] = f.name.toUpperCase();
        return id;
      };
    const x = await send(ids.ha),
      y = await send(a);
    for (const [actor, id, other] of [
      [ids.ha, x, y],
      [a, y, x],
    ]) {
      const list = JSON.stringify(
        await api('ha', 'GET', '/approval-tasks/inbox', undefined, { actor }),
      );
      assert(list.includes(id) && !list.includes(other));
      await ui('ha', '/inbox', actor === a ? 'second' : 'first', {
        actor,
        contains: [names[id]],
        exclude: [names[other]],
      });
    }
    await ui('ha', '/inbox', 'restore', {
      actor: ids.ha,
      contains: [names[x]],
    });
  });
  reg('35-02', async () => {
    const { f } = await setup(),
      x = await submit(f),
      y = await submit(f);
    await decide(x, 'dung');
    const s = await c.inbox('dung');
    assert(!s.includes(x) && s.includes(y));
  });
  const group = () => setup([{ who: ['lan', 'mai'] }]);
  reg('35-03', async () => {
    const id = await submit((await group()).f);
    await decide(id, 'lan');
    await status(id, 'PENDING');
    const s = (await progress(id)).steps[0];
    assert.equal(s.status, 'RUNNING');
    assert.deepEqual(s.tasks.map((x) => x.status).sort(), [
      'APPROVED',
      'PENDING',
    ]);
    assert(
      JSON.stringify(s.tasks.find((t) => t.status === 'PENDING')).includes(
        'Vũ Thanh Mai',
      ),
    );
  });
  const stuck = async () => {
    const id = await submit((await setup([{}, { who: ['mai'] }])).f);
    await suspend('mai', () => decide(id, 'dung'));
    return id;
  };
  reg('35-04', async () => {
    const x = await stuck(),
      y = await submit((await setup()).f);
    assert.equal((await progress(x)).steps[1].status, 'BLOCKED');
    await ui('ha', path(x), 'blocked', {
      text: 'chưa có đủ người duyệt phù hợp',
    });
    await ui('ha', path(y), 'active', { text: 'Lê Tiến Dũng' });
  });
  reg('35-05', async () => {
    await stuck();
    await submit((await group()).f);
    const rows = await c.db.request.findMany({
        where: { requesterAssignmentId: ids.ha, status: 'PENDING' },
      }),
      r = await get('ha', '/requests/submitted'),
      list = r.data || r.requests || r.items || r;
    assert.deepEqual(
      list
        .filter((x) => x.status === 'PENDING')
        .map((x) => x.id)
        .sort(),
      rows.map((x) => x.id).sort(),
    );
    for (const h of rows) {
      const s = (await runs(h.id)).at(-1),
        p = await progress(h.id),
        a = p.steps[s.step.stepIndex - 1];
      assert.equal(a.status, s.status);
      assert.equal(a.blockedReason, s.blockedReason);
      const ts = await c.db.approvalTask.findMany({
        where: { requestId: h.id, status: 'PENDING' },
        include: { assignee: { include: { user: true } } },
      });
      for (const t of ts)
        assert(JSON.stringify(a.tasks).includes(t.assignee.user.fullName));
    }
    note({ pending: rows.length });
  });
  for (let i = 1; i <= 4; i++)
    reg('36-0' + i, async () => {
      const p = '/operations/delegations',
        d =
          i === 4
            ? await post('dung', p, {
                delegateAssignmentId: ids.phuc,
                reason: 'Công tác',
                startsAt: new Date(Date.now() - 1000).toISOString(),
                endsAt: new Date(Date.now() + 3600000).toISOString(),
              })
            : null;
      try {
        const id = await submit((await setup()).f),
          url = path(id) + '/audit-logs';
        if (i === 3) return deny('tuan', 'GET', url);
        if (i === 4) await decide(id, 'phuc');
        else {
          await decide(id, 'dung', 'request-revision', 'Sửa mục chi');
          await c.edit(id, { ten: 'Đã sửa' });
          await c.sendDraft(id);
          await decide(id, 'dung');
        }
        const a = await c.audit(id),
          ts = await tasks(id, null),
          rs = await runs(id);
        assert.equal(ts.length, i === 4 ? 1 : 2);
        assert.equal(new Set(ts.map((t) => t.id)).size, ts.length);
        for (const [j, t] of ts.entries()) {
          const e = a.find((e) => e.approvalTaskId === t.id);
          assert.equal(e.actorAssignmentId, t.assigneeAssignmentId);
          assert.equal(+e.occurredAt, +t.decidedAt);
          assert.equal(rs.find((r) => r.id === t.stepRunId).round, j + 1);
          assert.equal(e.eventType, 'APPROVAL_TASK_' + t.status);
          if (i === 4) {
            assert.equal(e.details.ownerAssignmentId, ids.dung);
            assert.equal(e.details.delegateAssignmentId, ids.phuc);
          }
        }
        if (i !== 4) {
          assert.equal(ts[0].decisionComment, 'Sửa mục chi');
          assert.equal(ts[1].decisionComment, null);
        }
        if (i === 2) await ui('ha', path(id), 'rounds', { rounds: true });
      } finally {
        if (d)
          await post('dung', p + '/' + d.id + '/revoke', { recall: false });
      }
    });
  const listAudit = (args, user = 'an') =>
    get(user, '/requests/audit-logs?' + new URLSearchParams(args));
  const twoRounds = async () => {
    const id = await submit(c.forms.NGHI_PHEP, c.leave(1, 'Nghỉ phép'));
    await decide(id, 'dung', 'request-revision', 'Sửa lý do');
    await c.edit(id, c.leave(1, 'Việc gia đình'));
    await c.sendDraft(id);
    await decide(id, 'dung');
    await status(id, 'APPROVED');
    return id;
  };
  reg('36-05', async () => {
    const id = await twoRounds();
    const event = 'APPROVAL_TASK_APPROVED';
    const row = await c.db.auditLog.findFirstOrThrow({
      where: { requestId: id, eventType: event },
      include: { actor: { include: { user: true } } },
    });
    const day = (offset) =>
      new Date(+row.occurredAt + 7 * 3600000 + offset * 86400000)
        .toISOString()
        .slice(0, 10);
    const filter = { requestId: id, event, actor: row.actor.user.fullName };
    const result = await listAudit({ ...filter, day: day(0) });
    assert.equal(result.total, 1);
    assert.deepEqual(
      result.items.map((x) => x.id),
      [row.id],
    );
    assert.equal(result.items[0].actorName, filter.actor);
    assert.equal(result.items[0].occurredAt, row.occurredAt.toISOString());
    assert.equal((await listAudit({ ...filter, day: day(1) })).total, 0);
    assert.equal(
      (await listAudit({ ...filter, actor: 'Không tồn tại QA' })).total,
      0,
    );
    note({ request: id, day: day(0), eventId: row.id, matches: result.total });
  });
  reg('36-06', async () => {
    const id = await twoRounds();
    const ref = code(id);
    const result = await get('an', path(ref) + '/audit-logs');
    assert.equal(result.request.id, id);
    const { templateRevision } = await c.db.request.findUniqueOrThrow({
      where: { id },
      select: { templateRevision: { select: { name: true } } },
    });
    assert.equal(result.request.templateName, templateRevision.name);
    const events = result.data.filter((x) => x.approvalTaskId);
    const history = await tasks(id, null);
    assert.equal(history.length, 2);
    assert.deepEqual(
      events.map((x) => x.eventType),
      ['APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REVISION_REQUESTED'],
    );
    for (const [i, e] of events.entries()) {
      const t = history[1 - i];
      assert.equal(e.approvalTaskId, t.id);
      assert.equal(e.actorAssignmentId, ids.dung);
      assert.equal(e.occurredAt, t.decidedAt.toISOString());
    }
    const query = { requestId: ref, search: 'DON  XIN NGHI PHEP' };
    const found = await listAudit(query);
    assert.equal(found.total, result.data.length);
    assert.deepEqual(
      found.items.map((x) => x.id),
      result.data.map((x) => x.id),
    );
    assert(
      found.items.every(
        (x) => x.requestId === id && x.templateName === templateRevision.name,
      ),
    );
    assert.equal((await listAudit({ ...query, search: 'mua sam' })).total, 0);
    note({
      request: id,
      ref,
      matchedEvents: found.total,
      decisions: events.length,
    });
  });
  reg('36-07', async () => {
    const id = await submit((await setup()).f);
    assert((await listAudit({ requestId: id })).total > 0);
    for (const ref of [id, code(id)]) {
      const response = await api(
        'tuan',
        'GET',
        '/requests/audit-logs?requestId=' + ref,
        undefined,
        { raw: true },
      );
      assert.equal(response.status, 403);
      assert.equal(response.body.items, undefined);
      assert(!JSON.stringify(response.body).includes(id));
    }
  });
  for (let i = 1; i <= 6; i++)
    reg('37-0' + i, async () => {
      const { f } = await setup(),
        id = await submit(f),
        url = path(id) + '/comments',
        body =
          i === 2
            ? 'ê'.repeat(1000)
            : i === 3
              ? 'a'.repeat(1001)
              : i === 4
                ? '    '
                : 'Đã bổ sung chứng từ QA37',
        list = () => get('ha', url);
      if (i <= 2 || i === 5) await post('ha', url, { body });
      if (i <= 2) {
        const rows = await list();
        assert.equal(rows.length, 1);
        assert.equal(rows[0].body, body);
        assert.equal(rows[0].author.user.fullName, 'Nguyễn Thu Hà');
        if (i === 1) {
          const other = path(await submit(f));
          assert.deepEqual(await get('ha', other + '/comments'), []);
          note('API đọc đúng tác giả, nội dung ở H1 và danh sách rỗng ở H2');
          await ui('ha', path(id), 'comment', { comment: body, other });
        }
      } else if (i === 5) await deny('tuan', 'GET', url);
      else {
        await deny(i === 6 ? 'tuan' : 'ha', 'POST', url, { body });
        assert.equal((await list()).length, 0);
      }
    });
};
