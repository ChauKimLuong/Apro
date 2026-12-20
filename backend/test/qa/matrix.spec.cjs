const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  { randomUUID } = require('node:crypto'),
  { fork } = require('node:child_process');
const { Test } = require('@nestjs/testing'),
  request = require('supertest'),
  cookie = require('cookie-parser');
const { AppModule } = require('../../src/app.module'),
  { DatabaseService } = require('../../src/database/database.service'),
  {
    createValidationPipe,
  } = require('../../src/common/pipes/app-validation.pipe');
const { email, password } = require('../../prisma/ciood/company.cjs'),
  { fixtures } = require('../../prisma/ciood/examples.cjs');
const { QA_DIR: dir, QA_DB: name, QA_FEATURE: group } = process.env;
assert(
  /^apro_ciood_qa_(all|0[4-9]|1[0-4])_[0-9a-f]{12}$/.test(name) &&
    new URL(process.env.DATABASE_URL).pathname === '/' + name,
);
const trace = process.env.QA_KPI04 === '1' ? require('./kpi04.cjs') : null;
const cases = require('./cases.json').filter(
  trace
    ? trace.inScope
    : (x) => group === 'all' || x.feature.split(', ').includes('F-' + group),
);
const ids = {},
  users = {},
  forms = {},
  tokens = {},
  tests = {},
  logs = {};
let db,
  app,
  root,
  child,
  current,
  n = 0;
const ctx = {
  reset: () => {
    for (const k in tokens) delete tokens[k];
  },
  ids,
  users,
  forms,
  ...fixtures,
  assert,
  uuid: randomUUID,
  reg: (key, fn) => {
    assert(!tests[key]);
    tests[key] = fn;
  },
  note: (s) => logs[current].details.push(s),
};
beforeAll(async () => {
  const mod = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  app.use(cookie());
  app.useGlobalPipes(createValidationPipe());
  await app.listen(0, '127.0.0.1');
  db = app.get(DatabaseService);
  assert.equal(
    (await db.$queryRawUnsafe('select current_database() as name'))[0].name,
    name,
  );
  for (const a of await db.employeeAssignment.findMany({
    include: { user: true },
  })) {
    const k = a.user.email.split('@')[0];
    ids[k] = a.id;
    users[k] = a.userId;
  }
  for (const f of await db.formTemplate.findMany()) forms[f.code] = f;
  root = (
    await db.organizationalUnit.findFirstOrThrow({ where: { type: 'COMPANY' } })
  ).id;
  Object.assign(ctx, { db, app, root });
  assert.equal(Object.keys(ids).length, 20);
  assert.equal(Object.keys(forms).length, 12);
});
afterAll(async () => {
  if (child?.connected)
    await new Promise((done) => {
      child.once('exit', done);
      child.send({ close: true });
    });
  await app?.close();
}, 30000);
async function login(k) {
  if (!tokens[k]) {
    const r = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: email(k), password: password(k) });
    assert.equal(r.status, 200, 'login ' + k);
    tokens[k] = r.headers['set-cookie'][0].split(';')[0];
  }
  return tokens[k];
}
async function api(k, method, url, body, opts = {}) {
  const token = await login(k);
  const q = request(app.getHttpServer())
    [method.toLowerCase()](url)
    .set('Cookie', token)
    .set('X-Employee-Assignment-Id', opts.actor || ids[k]);
  if (opts.file)
    q.field('payload', JSON.stringify(body)).attach(
      'files',
      Buffer.from('%PDF-1.4\n' + opts.file + '\n%%EOF'),
      { filename: opts.file, contentType: 'application/pdf' },
    );
  else if (body !== undefined) q.send(body);
  const attempt =
    trace && (await trace.beforeAction(db, method, url, opts.actor || ids[k]));
  const r = await q;
  if (attempt) logs[current].attempts.push({ ...attempt, http: r.status });
  logs[current].http.push([k, method, url, r.status, r.body?.code]);
  if (opts.raw) return r;
  assert(
    r.status >= 200 && r.status < 300,
    [k, method, url, r.status, JSON.stringify(r.body).slice(0, 320)].join(' '),
  );
  return r.body;
}
const get = (k, url) => api(k, 'GET', url),
  post = (k, url, b) => api(k, 'POST', url, b),
  patch = (k, url, b) => api(k, 'PATCH', url, b);
async function deny(k, method, url, body, code, opts = {}) {
  const r = await api(k, method, url, body, { ...opts, raw: true });
  assert(
    [400, 403, 404, 409, 422].includes(r.status),
    'Chờ từ chối, nhận HTTP ' + r.status + ' ' + url,
  );
  if (code) assert.equal(r.body.code, code);
  return r.body;
}
async function ui(user, url, phase = 'view', extra = {}) {
  const token = await login(user);
  if (!child) {
    child = fork('tests/qa-matrix.mjs', [], {
      cwd: path.resolve('../frontend'),
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      env: {
        ...process.env,
        APRO_ENV: 'qa',
        APRO_API_URL: await app.getUrl(),
        NODE_ENV: 'development',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    });
    await new Promise((ok, bad) => {
      child.once('message', ok);
      child.once('error', bad);
      child.once('exit', () => bad(Error('UI unavailable')));
    });
  }
  await new Promise((ok, bad) => {
    child.once('message', (r) => {
      if (r.error) {
        logs[current].screen = r.body;
        bad(Error('UI ' + r.error));
      } else {
        logs[current].images.push(current + '-' + phase + '.png');
        ok();
      }
    });
    child.send({ user, url, phase, id: current, cookie: token, ...extra });
  });
}
function block(reason) {
  const e = Error(reason);
  e.block = true;
  throw e;
}
const ft = '/form-templates',
  wf = '/workflows',
  rq = '/requests',
  op = '/operations',
  at = '/approval-tasks';
const field = (
  key = 'ten',
  label = 'Tên',
  type = 'TEXT',
  isRequired = true,
) => ({ key, label, type, isRequired });
const formBody = (fields = [field()]) => {
  const code = 'QA_' + ++n;
  return {
    code,
    name: 'Mẫu QA ' + n,
    targetOrganizationalUnitId: root,
    fields,
  };
};
const draftForm = async (fields, k = 'an') =>
  (await post(k, ft, formBody(fields))).data;
const publish = async (f) => {
  await post('an', ft + '/drafts/' + f.id + '/publish', {
    expectedVersion: f.version,
  });
  return f;
};
const workflow = async (f) =>
  (await post('an', wf, { formTemplateId: f.id, templateVersion: f.version }))
    .data;
const rule = (k) =>
  typeof k !== 'string'
    ? k
    : k === 'manager'
      ? { type: 'DIRECT_MANAGER' }
      : { type: 'ASSIGNMENT', assignmentId: ids[k] };
const addStep = async (
  w,
  who = ['dung'],
  mode = 'ALL',
  sla,
  stepName = 'Duyệt QA',
) =>
  (
    await post('an', wf + '/' + w.id + '/steps', {
      name: stepName,
      mode,
      approverRules: who.map(rule),
      sla,
    })
  ).data;
const activate = (w) => patch('an', wf + '/' + w.id + '/activate');
const cond = (w, s, conditions, conditionMode = 'ALL') =>
  api('an', 'PUT', wf + '/' + w.id + '/steps/' + s.id + '/conditions', {
    conditions,
    conditionMode,
  });
async function setup(steps = [{}], fields, active = true) {
  const f = await publish(await draftForm(fields)),
    w = await workflow(f),
    ss = [];
  for (const [i, s] of steps.entries()) {
    const a = await addStep(
      w,
      s.who,
      s.mode,
      s.sla,
      s.name || 'Bước ' + (i + 1),
    );
    ss.push(a);
    if (s.conditions) await cond(w, a, s.conditions, s.conditionMode);
  }
  if (active) await activate(w);
  return { f, w, ss };
}
const payload = (f, values = { ten: 'Nội dung QA' }) => ({
  formTemplateId: f.id,
  templateVersion: f.version,
  values,
});
const submit = async (f, values, k = 'ha', file) => {
  const r = await api(
    k,
    'POST',
    rq + '/submit' + (file ? '-with-attachments' : ''),
    { ...payload(f, values), requestId: randomUUID() },
    { file },
  );
  return r.request.id;
};
const draft = async (f, values, k = 'ha') =>
  (await post(k, rq, payload(f, values))).request.id;
const record = (id) => db.request.findUniqueOrThrow({ where: { id } });
const tasks = (requestId, status = 'PENDING') =>
  db.approvalTask.findMany({
    where: { requestId, status: status || undefined },
    orderBy: { createdAt: 'asc' },
  });
const runs = (requestId) =>
  db.workflowStepRun.findMany({
    where: { requestId },
    include: { step: true },
    orderBy: [{ round: 'asc' }, { step: { stepIndex: 'asc' } }],
  });
const keyOf = (a) => Object.keys(ids).find((k) => ids[k] === a);
const pending = async (id) =>
  (await tasks(id)).map((t) => keyOf(t.assigneeAssignmentId)).sort();
const decide = async (
  id,
  k,
  verb = 'approve',
  reason = 'Cần chứng từ',
  raw = false,
) => {
  const t = (await tasks(id)).find((t) => t.assigneeAssignmentId === ids[k]);
  assert(t, 'Không có việc chờ cho ' + k);
  return api(
    k,
    'POST',
    at + '/' + t.id + '/' + verb,
    verb === 'approve' ? {} : { reason },
    { raw },
  );
};
const sendDraft = async (id) =>
  post('ha', rq + '/' + id + '/submit', {
    expectedDraftVersion: (await record(id)).draftVersion,
  });
const edit = async (id, values) =>
  patch('ha', rq + '/' + id + '/draft', {
    values,
    expectedDraftVersion: (await record(id)).draftVersion,
  });
const status = async (id, s) => assert.equal((await record(id)).status, s);
const route = async (id) =>
  (await runs(id))
    .filter((r) => r.status !== 'SKIPPED')
    .map((r) => r.step.stepIndex)
    .join('');
async function finish(id) {
  for (let i = 0; i < 15; i++) {
    const todo = await pending(id);
    if (!todo.length) break;
    await decide(id, todo[0]);
  }
  await status(id, 'APPROVED');
  const history = (await runs(id)).map((r) => [
    r.round,
    r.step.stepIndex,
    r.status,
  ]);
  ctx.note({
    id,
    history,
    actors: (await tasks(id, 'APPROVED')).map((t) =>
      keyOf(t.assigneeAssignmentId),
    ),
  });
  return route(id);
}
async function suspend(k, fn) {
  const gs = await db.roleAssignment.findMany({
    where: { employeeAssignmentId: ids[k], revokedAt: null },
    select: { id: true },
  });
  const where = { id: { in: gs.map((g) => g.id) } };
  await db.roleAssignment.updateMany({
    where,
    data: { revokedAt: new Date() },
  });
  try {
    return await fn();
  } finally {
    await db.roleAssignment.updateMany({ where, data: { revokedAt: null } });
  }
}
Object.assign(ctx, {
  api,
  get,
  post,
  patch,
  deny,
  ui,
  block,
  ft,
  wf,
  rq,
  op,
  at,
  field,
  formBody,
  draftForm,
  publish,
  workflow,
  rule,
  addStep,
  activate,
  cond,
  setup,
  payload,
  submit,
  draft,
  record,
  tasks,
  runs,
  keyOf,
  pending,
  decide,
  sendDraft,
  edit,
  status,
  route,
  finish,
  suspend,
});
for (const name of [
  'forms',
  'workflows',
  'requests',
  'approval',
  'operations',
  'audit',
  'metrics',
  'ciood',
])
  if (fs.existsSync(path.join(__dirname, name + '.cjs')))
    require('./' + name + '.cjs')(ctx);
if (process.env.QA_KPI02 === '1')
  it('KPI-02 | Thời gian tạo và gửi hồ sơ', async () => {
    current = 'KPI-02';
    logs[current] = { images: [], details: [], http: [], status: 'Fail' };
    await require('./kpi02.cjs')(ctx);
    logs[current].status = 'Pass';
  }, 390000);
for (const c of cases)
  it(c.id + ' | ' + c.title, async () => {
    current = c.id;
    const log = (logs[current] = {
      http: [],
      images: [],
      details: [],
      status: 'Fail',
    });
    try {
      const fn = tests[c.id.slice(6)];
      assert(fn, 'Chưa có kịch bản');
      if (trace) log.attempts = [];
      const baseline = trace && (await trace.snapshot(db));
      await fn();
      if (trace) await trace.check(db, baseline, log, c.id, ids);
      if (process.env.QA_SLA === '1' && c.id === 'TC-US-33-05')
        await require('./sla.cjs')(ctx);
      if (process.env.QA_INTEGRITY === '1' && c.id.startsWith('TC-US-28-'))
        await require('./integrity.cjs')(ctx, c.id);
      log.status = 'Pass';
    } catch (e) {
      log.error = e.message.slice(0, 520);
      if (e.block) log.status = 'Blocked';
      throw e;
    } finally {
      jest.useRealTimers();
      fs.writeFileSync(
        path.join(dir, 'observations.json'),
        JSON.stringify(logs, null, 2),
      );
    }
  });
