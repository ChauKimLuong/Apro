const { Client } = require('pg');
const { setTimeout: wait } = require('node:timers/promises');
const { createHash } = require('node:crypto');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const tables = [
  'requests',
  'request_submissions',
  'workflow_step_runs',
  'approval_tasks',
  'audit_logs',
  'notifications',
];
const states = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  'request-revision': 'REVISION_REQUESTED',
};
const pairs = [
  ['approve', 'reject'],
  ['approve', 'request-revision'],
  ['reject', 'request-revision'],
];
async function snapshot(db, id) {
  const data = {};
  for (const table of tables) {
    const key = table === 'requests' ? 'id' : 'request_id';
    const { rows } = await db.query(
      'SELECT to_jsonb(t)::text AS item FROM ' +
        table +
        ' t WHERE ' +
        key +
        '=$1 ORDER BY 1',
      [id],
    );
    data[table] = rows.map((r) => JSON.parse(r.item));
  }
  const transitions = (
    await db.query(
      'SELECT previous, current_state FROM qa_moves WHERE request_id=$1',
      [id],
    )
  ).rows;
  return {
    data,
    transitions,
    sha256: createHash('sha256').update(JSON.stringify(data)).digest('hex'),
  };
}
// Hold the request until both handlers have reached its PostgreSQL row lock.
async function race(db, id, verbs, invoke, log) {
  await db.query('BEGIN');
  let calls;
  try {
    await db.query('SELECT id FROM requests WHERE id=$1 FOR UPDATE', [id]);
    calls = Promise.allSettled(verbs.map(invoke));
    const end = Date.now() + 3000;
    do {
      await db.query('SELECT pg_stat_clear_snapshot()');
      const { rows } = await db.query(`SELECT DISTINCT pid FROM pg_stat_activity
 WHERE datname=current_database() AND state='active' AND wait_event_type='Lock'
 AND query ILIKE '%requests%FOR UPDATE%' AND pid<>pg_backend_pid()
 AND cardinality(pg_blocking_pids(pid))>0`);
      log.waiters = rows.map((x) => x.pid);
      if (rows.length === 2) break;
      await wait(10);
    } while (Date.now() < end);
  } finally {
    await db.query('ROLLBACK');
    if (calls)
      log.responses = (await calls).map((r) => {
        assert.equal(r.status, 'fulfilled');
        return r.value;
      });
  }
  assert.equal(
    log.waiters.length,
    2,
    'Both handlers must be waiting on the QA row lock',
  );
}
function verifyDecision(log) {
  const { before, after, responses, verbs } = log;
  const same = verbs[0] === verbs[1];
  const success = responses.filter((r) => r.http === 200);
  assert.equal(success.length, same ? 2 : 1);
  if (!same)
    assert.equal(
      responses.filter((r) => [403, 404, 409].includes(r.http)).length,
      1,
    );
  const decision = states[success[0].action],
    status = decision === 'REVISION_REQUESTED' ? 'NEEDS_REVISION' : decision;
  const {
    requests,
    approval_tasks,
    workflow_step_runs,
    audit_logs,
    notifications,
  } = after.data;
  assert.equal(requests[0].status, status);
  assert.deepEqual(after.transitions, [
    { previous: 'PENDING', current_state: status },
  ]);
  assert.equal(approval_tasks.length, 1);
  assert.equal(workflow_step_runs.length, 1);
  const task = approval_tasks[0];
  assert.equal(task.id, log.taskId);
  assert.equal(task.status, decision);
  assert(
    task.decided_at && task.actor_assignment_id === task.assignee_assignment_id,
  );
  assert.equal(workflow_step_runs[0].status, decision);
  assert.equal(workflow_step_runs[0].id, task.step_run_id);
  for (const r of success) {
    assert.equal(r.task, task.id);
    assert.equal(r.decision, decision);
    assert.equal(r.request, log.requestId);
  }
  const events = audit_logs.filter((e) =>
    e.event_type.startsWith('APPROVAL_TASK_'),
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].approval_task_id, task.id);
  assert.equal(events[0].event_type, 'APPROVAL_TASK_' + decision);
  assert.equal(events[0].actor_assignment_id, task.actor_assignment_id);
  assert.equal(audit_logs.length, before.data.audit_logs.length + 1);
  assert.equal(notifications.length, before.data.notifications.length + 1);
  assert.equal(
    notifications.filter(
      (n) =>
        n.type === 'REQUEST_' + decision &&
        n.recipient_assignment_id === requests[0].requester_assignment_id,
    ).length,
    1,
  );
  assert.deepEqual(
    after.data.request_submissions,
    before.data.request_submissions,
  );
}
async function rollback(db, table, invoke, log) {
  assert(['audit_logs', 'approval_tasks', 'notifications'].includes(table));
  // A non-transactional sequence proves this trigger fired even after rollback.
  await db.query(`CREATE SEQUENCE qa_signal;
 CREATE FUNCTION qa_fault() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
 IF NEW.request_id=TG_ARGV[0]::uuid THEN
 PERFORM nextval('qa_signal');
 RAISE EXCEPTION 'NFR05 controlled failure';
 END IF;
 RETURN NEW;
 END $$;`);
  assert.match(log.requestId, /^[a-f0-9-]{36}$/);
  try {
    await db.query(
      'CREATE TRIGGER qa_fault BEFORE INSERT ON ' +
        table +
        " FOR EACH ROW EXECUTE FUNCTION qa_fault('" +
        log.requestId +
        "')",
    );
    log.responses = [await invoke('approve')];
    log.faultReached = (
      await db.query('SELECT is_called FROM qa_signal')
    ).rows[0].is_called;
  } finally {
    await db.query('DROP FUNCTION qa_fault() CASCADE; DROP SEQUENCE qa_signal');
  }
}
module.exports = async function (c, id) {
  const dbName = process.env.QA_DB,
    uri = new URL(process.env.DATABASE_URL);
  assert(
    /^apro_ciood_qa_10_[a-f0-9]{12}$/.test(dbName) &&
      uri.hostname === '127.0.0.1' &&
      uri.port === '5434' &&
      uri.pathname === '/' + dbName,
  );
  const db = new Client({ connectionString: uri.href });
  await db.connect();
  const output = path.join(process.env.QA_DIR, 'integrity-' + id + '.json');
  const logs = [];
  try {
    const info = (
      await db.query(
        'select current_database() as db, pg_backend_pid() as pid, version() as version',
      )
    ).rows[0];
    assert.equal(info.db, dbName);
    await db.query(`CREATE TABLE IF NOT EXISTS qa_moves(request_id uuid,previous text,current_state text);
 CREATE OR REPLACE FUNCTION qa_move() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN INSERT INTO qa_moves VALUES (NEW.id,OLD.status::text,NEW.status::text); RETURN NEW; END $$;
 CREATE OR REPLACE TRIGGER qa_move AFTER UPDATE OF status ON requests FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION qa_move()`);
    const index = Number(id.slice(-2)) - 1;
    const configs =
      index < 3
        ? [pairs[index]]
        : index === 3
          ? ['audit_logs']
          : ['approval_tasks', 'notifications'];
    if (index === 0) configs.push(['approve', 'approve']);
    await c.get('dung', '/approval-tasks/inbox');
    for (const config of configs) {
      const concurrent = Array.isArray(config);
      const { f } = await c.setup(
        config === 'approval_tasks' ? [{}, { who: ['lan'] }] : [{}],
      );
      for (let i = 1; i <= (concurrent ? 10 : 5); i++) {
        const requestId = await c.submit(f),
          taskId = (await c.tasks(requestId))[0].id;
        const log = {
          id,
          iteration: i,
          requestId,
          taskId,
          started: new Date(),
          pass: false,
        };
        logs.push(log);
        const invoke = async (action) => {
          const r = await c.api(
            'dung',
            'POST',
            '/approval-tasks/' + taskId + '/' + action,
            action === 'approve' ? {} : { reason: 'Bổ sung căn cứ' },
            { raw: true },
          );
          return {
            action,
            http: r.status,
            code: r.body?.code,
            task: r.body?.task?.id,
            decision: r.body?.task?.status,
            request: r.body?.request?.id,
          };
        };
        try {
          log.before = await snapshot(db, requestId);
          assert.equal(log.before.data.requests[0].status, 'PENDING');
          assert.equal(log.before.data.approval_tasks[0].status, 'PENDING');
          assert.equal(log.before.data.workflow_step_runs[0].status, 'RUNNING');
          assert.equal(log.before.data.approval_tasks.length, 1);
          assert.equal(
            log.before.data.audit_logs.filter(
              (e) => e.approval_task_id === taskId,
            ).length,
            0,
          );
          if (concurrent) {
            log.verbs = i % 2 ? config : [...config].reverse();
            await race(db, requestId, log.verbs, invoke, log);
          } else {
            log.fault = config;
            await rollback(db, config, invoke, log);
          }
          log.after = await snapshot(db, requestId);
          if (concurrent) verifyDecision(log);
          else {
            assert.equal(log.responses[0].http, 500);
            assert.equal(log.faultReached, true);
            assert.deepEqual(log.after, log.before);
          }
          log.pass = true;
        } finally {
          log.ended = new Date();
          fs.writeFileSync(output, JSON.stringify({ info, logs }, null, 2));
        }
      }
    }
    c.note({ integrityRuns: logs.length, file: path.basename(output) });
  } finally {
    await db.end();
  }
};
