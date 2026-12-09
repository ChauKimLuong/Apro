import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { build } from 'esbuild';

// Build the actual preset definitions in memory; PDF tests own the on-disk browser fixture.
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('./business-document-cases.ts', import.meta.url))],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
});
const { businessDocumentCase } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
);
const cases = ['leave', 'purchase', 'travel'].map((kind) => businessDocumentCase(kind));

const source = process.env.DATABASE_URL;
assert.ok(source, 'Set DATABASE_URL to the local PostgreSQL instance for this test.');
const dbName = 'flowpilot_business_' + Date.now();
assert.match(dbName, /^flowpilot_business_\d+$/);
const admin = new pg.Pool({ connectionString: source });
const target = new URL(source);
target.pathname = '/' + dbName;
const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
const output = fileURLToPath(new URL('../test-results/documents/', import.meta.url));
await mkdir(output, { recursive: true });
const portProbe = createServer();
await new Promise((resolve) => portProbe.listen(0, '127.0.0.1', resolve));
const port = portProbe.address().port;
await new Promise((resolve) => portProbe.close(resolve));
let child,
  db,
  created = false,
  logs = '',
  checks = 0;
const results = [];
async function call(path, cookie, method = 'GET', body, expected = 200) {
  const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
    method,
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  checks++;
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
try {
  await admin.query('CREATE DATABASE ' + dbName);
  created = true;
  db = new pg.Pool({ connectionString: target.toString() });
  const password = 'BusinessTest@2026!';
  child = spawn(process.execPath, ['dist/main.js'], {
    cwd: backend,
    windowsHide: true,
    env: {
      ...process.env,
      DATABASE_URL: target.toString(),
      PORT: String(port),
      APP_ORIGIN: 'http://localhost:3000',
      DEMO_PASSWORD: password,
      SEED_DEMO: 'true',
      SLA_WORKER: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Disposable API failed to start: ' + logs.slice(-3000));
  const ceo = await call('auth/login', null, 'POST', { email: 'ceo@flowpilot.vn', password }, 201);
  const member = await call(
    'auth/login',
    null,
    'POST',
    { email: 'huy@flowpilot.vn', password },
    201,
  );
  const manager = await call(
    'auth/login',
    null,
    'POST',
    { email: 'linh@flowpilot.vn', password },
    201,
  );
  for (const sample of cases) {
    const fields = sample.fields.map((field) => ({
      ...field,
      isRequired: field.is_required,
      fullWidth: field.full_width,
    }));
    const { data: form } = await call(
      'forms',
      ceo.cookie,
      'POST',
      {
        code: 'TEST-' + sample.id.toUpperCase(),
        name: sample.name,
        fields,
        printConfig: sample.printConfig,
      },
      201,
    );
    const template = (await call('forms', member.cookie)).data.find((f) => f.id === form.id);
    const { data: draft } = await call(
      'requests',
      member.cookie,
      'POST',
      { workflowId: template.workflow_id, formData: sample.values },
      201,
    );
    assert.deepEqual(draft.form_data, sample.values);
    checks++;
    await call(
      `requests/${draft.id}/submit`,
      member.cookie,
      'POST',
      { expectedRevision: draft.revision, idempotencyKey: crypto.randomUUID() },
      201,
    );
    const submitted = (await call(`requests/${draft.id}`, manager.cookie)).data;
    assert.equal(submitted.status, 'PENDING');
    checks++;
    if (sample.id === 'leave') {
      const halfDay = businessDocumentCase('leave', false, true);
      const { data: halfDraft } = await call(
        'requests',
        member.cookie,
        'POST',
        { workflowId: template.workflow_id, formData: halfDay.values },
        201,
      );
      await call(
        `requests/${halfDraft.id}/submit`,
        member.cookie,
        'POST',
        { expectedRevision: halfDraft.revision, idempotencyKey: crypto.randomUUID() },
        201,
      );
      const halfSubmitted = (await call(`requests/${halfDraft.id}`, member.cookie)).data;
      assert.equal(halfSubmitted.form_data.leaveDays, 0.5);
      assert.equal(halfSubmitted.submissions.at(-1).form_data_snapshot.leaveDays, 0.5);
      assert.deepEqual(
        [halfSubmitted.form_data.startPeriod, halfSubmitted.form_data.endPeriod],
        ['Chiều', 'Chiều'],
      );
      checks += 3;
    }
    if (sample.id !== 'purchase') {
      const invalid = { ...sample.values, endDate: '2026-12-01' };
      await call(
        'requests',
        member.cookie,
        'POST',
        { workflowId: template.workflow_id, formData: invalid },
        400,
      );
    } else {
      const invalid = { ...sample.values, items: [{ ...sample.values.items[0], quantity: 'hai' }] };
      await call(
        'requests',
        member.cookie,
        'POST',
        { workflowId: template.workflow_id, formData: invalid },
        400,
      );
      assert.equal(
        sample.values.amount,
        sample.values.items.reduce((sum, row) => sum + row.amount, 0),
      );
      checks++;
    }
    if (sample.id === 'travel') {
      assert.equal(
        sample.values.amount,
        sample.values.expenses.reduce((sum, row) => sum + row.amount, 0),
      );
      checks++;
    }
    const task = submitted.tasks.find(
      (t) => t.status === 'PENDING' && t.assignee_assignment_id === manager.data.actor.assignmentId,
    );
    assert.ok(task, `${sample.id}: direct manager should receive the approval task`);
    checks++;
    await call(
      `requests/${draft.id}/decision`,
      manager.cookie,
      'POST',
      {
        decision: 'APPROVED',
        comment: 'Đồng ý theo nội dung đề nghị.',
        taskId: task.id,
        expectedRevision: submitted.revision,
        idempotencyKey: crypto.randomUUID(),
      },
      201,
    );
    const approved = (await call(`requests/${draft.id}`, member.cookie)).data;
    assert.equal(approved.status, 'APPROVED');
    assert.deepEqual(approved.submissions.at(-1).form_data_snapshot, sample.values);
    assert.equal(approved.template_snapshot.print_config.decoration, sample.printConfig.decoration);
    assert.equal(approved.template_snapshot.print_config.density, sample.printConfig.density);
    assert.ok(approved.tasks.some((task) => task.status === 'APPROVED' && task.decided_at));
    checks += 5;
    results.push({
      type: sample.id,
      name: sample.name,
      status: approved.status,
      requestCode: approved.request_code,
      tableRows: sample.values.items?.length ?? sample.values.expenses?.length ?? 0,
    });
  }
  await writeFile(output + 'business-workflows.json', JSON.stringify({ checks, results }, null, 2));
  console.log(
    `${checks} business workflow checks passed: all three production presets created, submitted and approved; invalid dates/table values rejected; submission and print snapshots preserved.`,
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await Promise.race([exited, delay(5000)]);
  }
  if (db) await db.end();
  if (created) await admin.query('DROP DATABASE ' + dbName + ' WITH (FORCE)');
  await admin.end();
  console.log('Disposable business database removed. Demo data unchanged.');
}
