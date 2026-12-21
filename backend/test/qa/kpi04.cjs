const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const expected = {
  24: [0, 2, 1, 2, 0, 0, 0],
  25: [1, 1, 1, 2, 2],
  26: [1, 1, 0, 0],
  27: [3, 2, 3, 2],
  28: [1, 1, 1, 0, 0],
  36: [2, 2, 0, 1, 2, 2, 0],
};
const actions = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  'request-revision': 'REVISION_REQUESTED',
};
const inScope = ({ id }) => /^TC-US-(2[4-8]|36)-/.test(id);
async function beforeAction(db, method, url, actor) {
  const m =
    /^\/approval-tasks\/([^/]+)\/(approve|reject|request-revision)$/.exec(url);
  if (method !== 'POST' || !m) return;
  const t = await db.approvalTask.findUniqueOrThrow({ where: { id: m[1] } });
  const r = await db.request.findUniqueOrThrow({ where: { id: t.requestId } });
  return {
    task: t.id,
    request: r.id,
    round: r.currentRound,
    actor,
    decision: actions[m[2]],
  };
}

async function snapshot(db) {
  const tasks = await db.approvalTask.findMany({
    where: { status: { in: Object.values(actions) } },
    select: { id: true },
  });
  const events = await db.auditLog.findMany({
    where: {
      eventType: {
        in: Object.values(actions).map((x) => 'APPROVAL_TASK_' + x),
      },
    },
    select: { id: true },
  });
  return {
    tasks: new Set(tasks.map((t) => t.id)),
    events: new Set(events.map((e) => e.id)),
  };
}

async function check(db, baseline, log, id, ids) {
  const after = await snapshot(db);
  const tasks = [...after.tasks].filter((t) => !baseline.tasks.has(t));
  const events = [...after.events].filter((e) => !baseline.events.has(e));
  const ok = log.attempts.filter((x) => x.http >= 200 && x.http < 300);
  const rows = [];
  const count = expected[id.slice(6, 8)][Number(id.slice(-2)) - 1];
  log.trace = { count, tasks, events, rows };
  for (const a of ok) {
    const [r] = await db.$queryRaw`
      SELECT t.id AS task, t.request_id AS request, t.actor_assignment_id AS actor,
        t.status::text AS decision, t.decided_at AS decided, t.step_run_id AS step,
        e.id AS event, e.request_id AS "eventRequest", e.approval_task_id AS "eventTask",
        e.actor_assignment_id AS "eventActor", e.event_type::text AS type,
        e.occurred_at AS occurred, e.occurred_at=t.decided_at AS "sameTime",
        e.details->>'ownerAssignmentId' AS owner, e.details->>'delegateAssignmentId' AS delegate,
        s.round AS round, u.round AS "submissionRound", u.submitted_at AS submitted
      FROM approval_tasks t
      LEFT JOIN audit_logs e ON e.approval_task_id=t.id
      LEFT JOIN workflow_step_runs s ON s.id=t.step_run_id AND s.request_id=e.request_id
      LEFT JOIN request_submissions u ON u.request_id=e.request_id AND u.round=s.round
      WHERE t.id=${a.task}::uuid`;
    const checks = {
      request: r.request === a.request && r.eventRequest === a.request,
      task:
        r.task === a.task &&
        r.eventTask === a.task &&
        tasks.includes(a.task) &&
        events.includes(r.event),
      round:
        a.round > 0 && r.round === a.round && r.submissionRound === a.round,
      actor:
        r.actor === a.actor &&
        r.eventActor === a.actor &&
        (id !== 'TC-US-36-04' ||
          (r.owner === ids.dung &&
            r.delegate === ids.phuc &&
            a.actor === ids.phuc)),
      decision:
        r.decision === a.decision && r.type === 'APPROVAL_TASK_' + a.decision,
      time: r.sameTime === true && !!r.submitted && r.decided >= r.submitted,
    };
    rows.push({
      action: a,
      record: r,
      checks,
      pass: Object.values(checks).every(Boolean),
    });
  }
  assert.equal(ok.length, count);
  assert.deepEqual(tasks.sort(), ok.map((a) => a.task).sort());
  assert.deepEqual(events.sort(), rows.map((r) => r.record.event).sort());
  assert(
    rows.every((r) => r.pass),
    id,
  );
}

function report(dir, run) {
  const logs = JSON.parse(
    fs.readFileSync(path.join(dir, 'observations.json'), 'utf8'),
  );
  const cases = require('./cases.json')
    .filter(inScope)
    .map(({ id, title }) => {
      const l = logs[id];
      return {
        id,
        title,
        status: l?.status,
        attempts: l?.attempts,
        ...l?.trace,
      };
    });
  const decisions = cases.flatMap((c) => c.rows || []);
  const total = Object.values(expected)
    .flat()
    .reduce((a, b) => a + b, 0);
  const matched = decisions.filter((r) => r.pass).length;
  const pass =
    run.tests.length === 32 &&
    cases.length === 32 &&
    cases.every(
      (c) =>
        c.status === 'Pass' &&
        run.tests.some((t) => t.id === c.id && t.status === 'passed'),
    ) &&
    matched === total &&
    new Set(decisions.map((r) => r.record.event)).size === total &&
    new Set(decisions.map((r) => r.action.task)).size === total;
  fs.writeFileSync(
    path.join(dir, 'kpi04.json'),
    JSON.stringify({ total, matched, pass, cases }, null, 2),
  );
  console.log('KPI-04', matched, '/', total, dir);
  assert(pass, 'KPI-04 incomplete');
}
module.exports = { inScope, beforeAction, snapshot, check, report };
