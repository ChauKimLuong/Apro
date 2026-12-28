import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createRequire } from 'node:module';
import pg from 'pg';
import { build } from 'esbuild';

const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('./business-document-cases.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false,
  tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
});
const { businessDocumentCase } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
);

// The current Apro DTO accepts scalar fields only. Represent every table cell
// as a typed field and compare the entire snapshot, including row order.
function adapt(sample) {
  const fields = [], values = {};
  function add(field, value, prefix = '') {
    const key = prefix + field.key.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
    assert(!Object.hasOwn(values, key), key);
    fields.push({ key, label: prefix + field.label, type: field.type,
      isRequired: field.is_required ?? true, fullWidth: field.full_width ?? false,
      ...(field.type === 'SELECT' && { options: field.options }) });
    values[key] = value;
  }
  for (const field of sample.fields) {
    const value = sample.values[field.key];
    if (field.type !== 'TABLE') add(field, value);
    else {
      assert.equal(sample.values.amount, value.reduce((sum, row) => sum + row.amount, 0));
      for (const [i, row] of value.entries()) {
        for (const column of field.columns) add(column, row[column.key], field.key + '_' + i + '_');
      }
    }
  }
  return { fields, values };
}

const envFile = parseEnv(await readFile(backend + '.env', 'utf8'));
const url = new URL(process.env.DATABASE_URL || envFile.DATABASE_URL);
assert(['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '5434');
url.pathname = '/postgres';
const admin = new pg.Client({ connectionString: url.href });
const name = 'apro_business_' + randomUUID().replaceAll('-', '');
url.pathname = '/' + name;
const output = fileURLToPath(new URL('../test-results/documents/', import.meta.url));
await mkdir(output, { recursive: true });
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const env = { ...process.env, NODE_ENV: 'test', PORT: String(port),
  DATABASE_URL: url.href, SEED_PROVISIONING_PASSWORD: randomUUID(),
  PASSWORD_RESET_OTP_SECRET: randomUUID(), SMTP_HOST: '127.0.0.1', SMTP_PORT: '1025' };
const origin = 'http://127.0.0.1:' + port;
let child, db, created = false, checks = 0;
const results = [];
async function call(actor, method, path, body, expected) {
  const response = await fetch(origin + path, { method, headers: {
    'content-type': 'application/json', cookie: actor.cookie,
    ...(actor.id && { 'X-Employee-Assignment-Id': actor.id }),
  }, body: JSON.stringify(body) });
  const json = await response.json();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(json).slice(0, 420));
  checks++;
  return json.data ?? json;
}
async function login(user) {
  const response = await fetch(origin + '/auth/login', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: user + '@example.test', password: env.SEED_PROVISIONING_PASSWORD }) });
  assert.equal(response.status, 200);
  const actor = { cookie: response.headers.get('set-cookie').split(';')[0] };
  const assignments = await call(actor, 'GET', '/employee-assignments/me', undefined, 200);
  actor.id = assignments.find(a => a.isPrimary && a.canAct).id;
  return actor;
}

await admin.connect();
try {
  await admin.query('CREATE DATABASE ' + name + ' TEMPLATE template0');
  created = true;
  const run = (...args) => execFileSync(process.execPath, args, { cwd: backend, env, stdio: 'inherit' });
  run('node_modules/prisma/build/index.js', 'migrate', 'deploy');
  run('prisma/seed-provisioning.cjs');
  const { PrismaClient } = require('./dist/generated/prisma/client.js');
  const { PrismaPg } = require('@prisma/adapter-pg');
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
  child = spawn(process.execPath, ['dist/main.js'], { cwd: backend, env, stdio: ['ignore', 'ignore', 'inherit'] });
  let ready = false;
  for (let i = 0; i < 150 && child.exitCode === null; i++) {
    const res = await fetch(origin + '/health/db').catch(() => null);
    if (res?.ok) { ready = true; break; }
    await delay(200);
  }
  assert(ready, 'Disposable Apro API failed to start');
  const creator = await login('an'), member = await login('ha'), manager = await login('dung');
  for (const kind of ['leave', 'purchase', 'travel']) {
    const sample = businessDocumentCase(kind);
    const { fields, values } = adapt(sample);
    const form = await call(creator, 'POST', '/form-templates', {
      code: 'QA_' + kind.toUpperCase(), name: sample.name, fields, printConfig: sample.printConfig,
      ...(kind !== 'purchase' && { leaveDaysConfig: {
        startFieldKey: 'start_date', endFieldKey: 'end_date', method: 'WEEKDAYS',
      } }),
    }, 201);
    await call(creator, 'POST', '/form-templates/drafts/' + form.id + '/publish', { expectedVersion: form.version }, 200);
    const meta = { formTemplateId: form.id, templateVersion: form.version };
    const flow = await call(creator, 'POST', '/workflows', meta, 201);
    await call(creator, 'POST', '/workflows/' + flow.id + '/steps', {
      name: 'Quản lý trực tiếp', mode: 'ALL', approverRules: [{ type: 'DIRECT_MANAGER' }],
    }, 201);
    await call(creator, 'PATCH', '/workflows/' + flow.id + '/activate', undefined, 200);
    const invalid = kind === 'purchase' ? { items_0_quantity: 'hai' } : { end_date: '2026-12-01' };
    await call(member, 'POST', '/requests/submit', { ...meta, requestId: randomUUID(), values: { ...values, ...invalid } }, 400);
    for (const half of kind === 'leave' ? [false, true] : [false]) {
      const input = half ? adapt(businessDocumentCase(kind, false, true)).values : values;
      const { request } = await call(member, 'POST', '/requests', { ...meta, values: input }, 201);
      assert.deepEqual(request.formData.values, input);
      const id = request.id;
      await call(member, 'POST', '/requests/' + id + '/submit', { expectedDraftVersion: request.draftVersion }, 200);
      const find = () => db.request.findUniqueOrThrow({ where: { id }, include: { submissions: true } });
      assert.equal((await find()).status, 'PENDING');
      const task = await db.approvalTask.findFirstOrThrow({ where: { requestId: id, status: 'PENDING' } });
      assert.equal(task.assigneeAssignmentId, manager.id);
      await call(manager, 'POST', '/approval-tasks/' + task.id + '/approve', {}, 200);
      const approved = await find();
      assert.equal(approved.status, 'APPROVED');
      assert.equal(approved.submissions.length, 1);
      const snapshot = approved.submissions[0].formData;
      assert.deepEqual(snapshot.values, input);
      assert.deepEqual(snapshot.template.printConfig, sample.printConfig);
      if (half) {
        assert.equal(snapshot.values.leave_days, 0.5);
        assert.deepEqual([snapshot.values.start_period, snapshot.values.end_period], ['Chiều', 'Chiều']);
      }
      const decision = await db.approvalTask.findUniqueOrThrow({ where: { id: task.id } });
      assert(decision.status === 'APPROVED' && decision.decidedAt);
      results.push({ kind, half, status: approved.status, fields: fields.length });
      console.log('PASS', kind, half ? 'half day' : 'full', approved.status);
    }
  }
  await writeFile(output + 'business-workflows.json', JSON.stringify({ checks, results }, null, 2));
  console.log(checks, 'API responses checked', results.length, 'approved requests');
} finally {
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit');
    child.kill();
    await Promise.race([exited, delay(5000)]);
  }
  await db?.$disconnect();
  if (created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
  await admin.end();
}
