import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = path.join(root, 'test-results/frontend-api');
await mkdir(output, { recursive: true });
const bundle = path.join(output, 'api.mjs');
await build({
  stdin: {
    contents: `
      export { RequestSaver } from './features/requests/hooks/use-request-save';
      export { readRequestDraft, reconcileRequestDraft, writeRequestDraft } from './features/requests/request-draft';
      export { requestHref, requestListHref } from './features/requests/request-navigation';
      export { loadDashboard } from './features/dashboard/api';
    `,
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: bundle,
  tsconfig: path.join(root, 'tsconfig.json'),
});
const {
  RequestSaver,
  loadDashboard,
  readRequestDraft,
  reconcileRequestDraft,
  requestHref,
  requestListHref,
  writeRequestDraft,
} = await import(pathToFileURL(bundle).href);

const inboxFilters = '/inbox?q=nghi+ph%C3%A9p&page=2';
const inboxQuery = new URLSearchParams({ returnTo: inboxFilters });
assert.equal(requestHref('request'), '/requests/request');
assert.equal(requestHref('request', 'inbox', { returnTo: inboxFilters }), '/inbox/request?' + inboxQuery);
assert.equal(
  requestHref('request', 'inbox', { returnTo: inboxFilters, print: true }),
  '/inbox/request/print?' + inboxQuery,
);
assert.equal(requestListHref('inbox', inboxFilters), inboxFilters);
assert.equal(requestListHref('inbox', '/requests?page=2'), '/inbox');
assert.equal(requestListHref('inbox', '//example.test/inbox'), '/inbox');
const storage = new Map();
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
const localDrafts = new Map();
globalThis.localStorage = {
  getItem: (key) => localDrafts.get(key) ?? null,
  setItem: (key, value) => localDrafts.set(key, value),
  removeItem: (key) => localDrafts.delete(key),
};
const json = (data) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
const input = { workflowId: 'workflow', formData: { reason: 'Trip' }, submit: false };

const createBodies = [];
globalThis.fetch = async (url, options) => {
  assert.ok(String(url).endsWith('/requests'));
  assert.equal(options.method, 'POST');
  createBodies.push(JSON.parse(options.body));
  if (createBodies.length === 1) throw new TypeError('Lost response after create committed');
  return json({ id: 'created', revision: 1, form_data: input.formData, status: 'DRAFT' });
};
const ambiguous = new RequestSaver();
await assert.rejects(ambiguous.save(input, 'draft-a'));
const afterReload = new RequestSaver();
const retryInput = { ...input, formData: { reason: 'Edited while offline' }, submit: true };
const recovered = await afterReload.save(retryInput, 'draft-a');
assert.deepEqual(recovered, { id: 'created', recoveredCreate: input.formData });
assert.deepEqual(createBodies[1], createBodies[0], 'Create recovery keeps the original key and body');
writeRequestDraft('draft-a', input.formData);
assert.equal(reconcileRequestDraft('draft-a', retryInput.formData, recovered.recoveredCreate), true);
assert.deepEqual(readRequestDraft('draft-a'), retryInput.formData, 'Keep the newer local draft after create recovery');
const fromOtherTab = { reason: 'Edited in another tab' };
writeRequestDraft('draft-a', fromOtherTab);
assert.equal(reconcileRequestDraft('draft-a', retryInput.formData, recovered.recoveredCreate), false);
assert.deepEqual(readRequestDraft('draft-a'), fromOtherTab, 'Do not overwrite a newer draft in shared storage');
reconcileRequestDraft('draft-a', fromOtherTab, fromOtherTab);
assert.equal(readRequestDraft('draft-a'), null, 'Remove the local draft after saving exactly that content');

const legacyOperation = {
  id: null, revision: null, createKey: 'legacy-key', createUnknown: true, submit: null, update: null,
};
storage.set('legacy-draft:operation', JSON.stringify(legacyOperation));
await assert.rejects(
  new RequestSaver().save(input, 'legacy-draft'),
  (error) => error.code === 'CREATE_OUTCOME_UNKNOWN',
);
assert.equal(createBodies.length, 2, 'Legacy recovery never sends a guessed create body');

const submitBodies = [];
let updates = 0;
globalThis.fetch = async (url, options) => {
  if (String(url).endsWith('/submit')) {
    submitBodies.push(JSON.parse(options.body));
    if (submitBodies.length === 1) throw new TypeError('Lost submit response');
    return json({ id: 'known', revision: 5, status: 'PENDING' });
  }
  if (options.method === 'PUT') updates++;
  throw new TypeError('Reconciliation temporarily unavailable');
};
const submitting = new RequestSaver({ id: 'known', revision: 4, form_data: input.formData });
await assert.rejects(submitting.save({ ...input, submit: true }, 'draft-b'));
assert.equal(submitting.pendingSubmit, true);
assert.deepEqual(await submitting.save({ ...input, submit: true }, 'draft-b'), { id: 'known' });
assert.deepEqual(
  submitBodies[0],
  submitBodies[1],
  'Submit retry keeps both key and expected revision',
);
assert.equal(updates, 0, 'Submit recovery must not try to rewrite a submitted draft');

let updateCommitted = false,
  puts = 0;
globalThis.fetch = async (_url, options) => {
  if (options.method === 'PUT') {
    puts++;
    updateCommitted = true;
    throw new TypeError('Lost update response');
  }
  return json({
    id: 'edit',
    revision: updateCommitted ? 8 : 7,
    status: 'DRAFT',
    form_data: updateCommitted ? { z: 'new', a: 'first' } : { a: 'old' },
  });
};
const editing = new RequestSaver({ id: 'edit', revision: 7, form_data: { a: 'old' } });
const edited = { ...input, formData: { a: 'first', z: 'new' } };
await assert.rejects(editing.save(edited, 'draft-c'));
assert.deepEqual(await editing.save(edited, 'draft-c'), { id: 'edit' });
assert.equal(puts, 1, 'Reconcile matching JSONB content without a stale revision write');

for (const restore of [false, true]) {
  for (const nextValue of ['C', 'A']) {
    let server = { id: 'changed', revision: 1, status: 'DRAFT', form_data: { reason: 'A' } };
    const bodies = [];
    globalThis.fetch = async (_url, options) => {
      if (options.method !== 'PUT') return json(server);
      const body = JSON.parse(options.body);
      bodies.push(body);
      if (body.expectedRevision !== server.revision)
        return new Response(JSON.stringify({ message: 'Revision conflict' }), { status: 409 });
      server = { ...server, revision: server.revision + 1, form_data: body.formData };
      if (bodies.length === 1) throw new TypeError('Lost response after update committed');
      return json(server);
    };
    const key = `changed-${restore}-${nextValue}`;
    let saver = new RequestSaver(server);
    await assert.rejects(saver.save({ ...input, formData: { reason: 'B' } }, key));
    if (restore) saver = new RequestSaver(server);
    await saver.save({ ...input, formData: { reason: nextValue } }, key);
    assert.equal(server.form_data.reason, nextValue, 'Save the latest edit after a lost response');
    assert.deepEqual(bodies.map((body) => body.expectedRevision), [1, 2]);
  }
}

for (const concurrentEdit of [false, true]) {
  let server = { id: 'retry', revision: 1, status: 'DRAFT', form_data: { reason: 'A' } };
  const bodies = [];
  globalThis.fetch = async (_url, options) => {
    if (options.method !== 'PUT') return json(server);
    const body = JSON.parse(options.body);
    bodies.push(body);
    if (bodies.length === 1) throw new TypeError('Connection lost before commit');
    assert.equal(body.expectedRevision, server.revision);
    server = { ...server, form_data: body.formData, revision: server.revision + 1 };
    return json(server);
  };
  const saver = new RequestSaver(server);
  const key = 'not-committed-' + concurrentEdit;
  await assert.rejects(saver.save({ ...input, formData: { reason: 'B' } }, key));
  if (concurrentEdit) {
    server = { ...server, revision: 2, form_data: { reason: 'Edited in another session' } };
    await assert.rejects(saver.save({ ...input, formData: { reason: 'C' } }, key), (error) => error.status === 409);
    assert.equal(bodies.length, 1, 'Never overwrite a concurrent edit during recovery');
  } else {
    await saver.save({ ...input, formData: { reason: 'C' } }, key);
    assert.equal(server.form_data.reason, 'C', 'Recover an update which never committed');
  }
}

const summary = (id, status, created_at) => ({
  id,
  status,
  created_at,
  request_code: null,
  form_name: 'Form',
  requester_name: 'Requester',
  requester_assignment_id: 'owner',
  unit_id: 'unit',
  unit_name: 'Unit',
  approver_name: null,
  submitted_at: null,
});
const dashboard = {
  mine: { DRAFT: 1, PENDING: 1, RETURNED: 1, APPROVED: 0, REJECTED: 0, CANCELLED: 0 },
  total: 3,
  pendingInbox: 0,
  recent: [],
  inbox: [],
  byMonth: [],
  averageHours: 0,
  approvalRate: 0,
};
let queueReads = 0;
globalThis.fetch = async (url) => {
  if (url === '/api/dashboard') return json(dashboard);
  const status = new URL(String(url), 'http://fixture').searchParams.get('status');
  assert.equal(new URL(String(url), 'http://fixture').searchParams.get('view'), 'mine');
  queueReads++;
  return json({
    items: [summary(status, status, status === 'RETURNED' ? '2026-12-05' : '2026-12-04')],
    total: 1,
  });
};
const loaded = await loadDashboard('dashboard', new AbortController().signal);
assert.equal(queueReads, 3);
assert.equal(
  loaded.personalQueue.length,
  3,
  'Unfinished requests are not derived from limited recent rows',
);
assert.equal(loaded.personalQueue[0].status, 'RETURNED');
globalThis.fetch = async () => json({ ...dashboard, personalQueue: null });
await assert.rejects(loadDashboard('dashboard', new AbortController().signal));
globalThis.fetch = async () => json({ ...dashboard, personalQueue: [] });
assert.equal(
  (await loadDashboard('dashboard', new AbortController().signal)).personalQueue.length,
  0,
);
console.log(
  'Frontend API checks passed: ambiguous create, stable submit retry, lost update reconciliation and dashboard compatibility.',
);
