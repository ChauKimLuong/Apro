const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Client } = require('pg');
const { setTimeout: sleep } = require('node:timers/promises');
const rem = 'APPROVAL_REMINDER',
  over = 'APPROVAL_OVERDUE';
const until = async (t) => {
  while (Date.now() < t) await sleep(Math.max(1, t - Date.now()));
};
module.exports = async function measure(c) {
  const name = process.env.QA_DB,
    uri = new URL(process.env.DATABASE_URL);
  assert(
    /^apro_ciood_qa_12_[a-f0-9]{12}$/.test(name) &&
      uri.hostname === '127.0.0.1' &&
      uri.port === '5434' &&
      uri.pathname === '/' + name,
  );
  const db = new Client({ connectionString: uri.href });
  const scheduler = c.app.get(
    require('../../src/workflow-execution/approval-deadlines.scheduler')
      .ApprovalDeadlinesScheduler,
  );
  const cfg = await c.db.workplaceSetting.findUniqueOrThrow({
    where: { id: 1 },
  });
  const dir = process.env.QA_DIR,
    tasks = [],
    events = [],
    checks = [];
  const data = {
    database: name,
    limitMs: 120000,
    periodMs: 60000,
    tasks,
    events,
    checks,
    pass: false,
  };
  const save = () =>
    fs.writeFileSync(path.join(dir, 'sla.json'), JSON.stringify(data, null, 2));
  const settings = async (settings) =>
    c.db.workplaceSetting.update({ where: { id: 1 }, data: { settings } });
  const query = async (sql, args) => (await db.query(sql, args)).rows;
  const drift = async () => {
    const t = Date.now();
    const [r] = await query('select clock_timestamp() as at');
    return {
      roundTripMs: Date.now() - t,
      offsetMs: +r.at - (Date.now() + t) / 2,
    };
  };
  await db.connect();
  try {
    const [info] = await query(
      'select current_database() as name,version() as version',
    );
    assert.equal(info.name, name);
    data.postgres = info.version;
    data.clockBefore = await drift();
    await settings({ ...cfg.settings, business: false });
    await db.query(`CREATE TABLE qa_sla_inserts(id uuid primary key, inserted_at timestamptz not null);
 CREATE FUNCTION qa_sla_capture() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN INSERT INTO qa_sla_inserts VALUES (NEW.id,clock_timestamp()); RETURN NEW; END $$;
 CREATE TRIGGER qa_sla_capture AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION qa_sla_capture()`);
    const sla = {
      slaMinutes: 2,
      remindBeforeMinutes: 1,
      escalationAssignmentId: c.ids.lan,
    };
    const { f } = await c.setup([{ sla }]);
    const { f: plain } = await c.setup([{ sla: { slaMinutes: 1 } }]);
    async function create(kind, wave) {
      const requestId = await c.submit(kind === 'unconfigured' ? plain : f);
      const [t] = await c.tasks(requestId);
      assert.equal(t.assigneeAssignmentId, c.ids.dung);
      const row = {
        kind,
        wave,
        requestId,
        taskId: t.id,
        assigned: t.assigneeAssignmentId,
        createdAt: t.createdAt,
        remindAt: t.remindAt,
        dueAt: t.dueAt,
      };
      tasks.push(row);
      assert.equal(
        +t.dueAt - +t.createdAt,
        kind === 'unconfigured' ? 60000 : 120000,
      );
      if (kind === 'unconfigured') assert.equal(t.remindAt, null);
      else assert.equal(+t.dueAt - +t.remindAt, 60000);
      if (kind === 'closed') {
        await c.decide(requestId, 'dung');
        const done = (await c.tasks(requestId, 'APPROVED'))[0];
        assert(done.decidedAt < t.remindAt);
        row.decidedAt = done.decidedAt;
      }
    }
    await create('closed', 0);
    await create('unconfigured', 0);
    const base = Date.now();
    data.schedulerStart = new Date(base);
    const previous = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'qa';
      scheduler.onApplicationBootstrap();
    } finally {
      process.env.NODE_ENV = previous;
    }
    const notices = () =>
      query(
        `SELECT n.id,n.approval_task_id AS task,n.request_id AS request,n.recipient_assignment_id AS recipient,n.type,n.created_at AS created,q.inserted_at AS inserted
 FROM notifications n LEFT JOIN qa_sla_inserts q ON q.id=n.id
 WHERE n.approval_task_id=ANY($1::uuid[]) AND n.type IN ('APPROVAL_REMINDER','APPROVAL_OVERDUE') ORDER BY n.created_at`,
        [tasks.map((t) => t.taskId)],
      );
    const inspect = async () => {
      const found = await notices();
      checks.push({
        at: new Date(),
        reminders: found.filter((n) => n.type === rem).length,
        escalations: found.filter((n) => n.type === over).length,
      });
      data.observed = found;
      save();
    };
    try {
      for (const [i, offset] of [5000, 25000, 45000].entries()) {
        await until(base + offset);
        for (let j = 0; j < 4; j++) await create('eligible', i + 1);
        await inspect();
      }
      for (const seconds of [63, 115, 123, 165, 183, 243, 303]) {
        await until(base + seconds * 1000);
        await inspect();
      }
    } finally {
      await scheduler.onModuleDestroy();
    }
    data.clockAfter = await drift();
    const found = await notices();
    data.observed = found;
    for (const t of tasks) {
      const [row] = await query(
        'SELECT status, assignee_assignment_id AS assigned, due_at,remind_at FROM approval_tasks WHERE id=$1',
        [t.taskId],
      );
      t.final = row;
      const current = found.filter((n) => n.task === t.taskId);
      t.controlOk =
        row.assigned === t.assigned &&
        row.status === (t.kind === 'closed' ? 'APPROVED' : 'PENDING') &&
        +row.due_at === +t.dueAt &&
        +row.remind_at === +t.remindAt &&
        current.length === (t.kind === 'eligible' ? 2 : 0);
      if (t.kind !== 'eligible') continue;
      for (const type of [rem, over]) {
        const matches = current.filter((n) => n.type === type),
          n = matches[0];
        const recipient = type === rem ? c.ids.dung : c.ids.lan;
        const at = type === rem ? t.remindAt : t.dueAt;
        const delayMs = n ? +n.created - +at : null;
        const insertDelayMs = n?.inserted ? +n.inserted - +at : null;
        const pass =
          matches.length === 1 &&
          n.request === t.requestId &&
          n.recipient === recipient &&
          delayMs >= 0 &&
          delayMs <= data.limitMs &&
          insertDelayMs !== null &&
          insertDelayMs >= 0 &&
          insertDelayMs <= data.limitMs;
        events.push({
          wave: t.wave,
          taskId: t.taskId,
          type,
          eligibleAt: at,
          expectedRecipient: recipient,
          count: matches.length,
          notification: n,
          delayMs,
          insertDelayMs,
          pass,
        });
      }
    }
    data.end = new Date();
    data.pass =
      tasks.length === 14 &&
      tasks.every((t) => t.controlOk) &&
      events.length === 24 &&
      events.every((x) => x.pass) &&
      found.length === 24;
    save();
    c.note({
      file: 'sla.json',
      events: events.length,
      passed: events.filter((x) => x.pass).length,
    });
    assert(data.pass, 'See sla.json for observed events');
  } finally {
    save();
    try {
      await settings(cfg.settings);
    } finally {
      await db.end();
    }
  }
};
