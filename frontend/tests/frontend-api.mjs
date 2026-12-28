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
      export { loadOwnRequest, loadRequestRows, loadRequestList, loadTask, saveNewRequest } from './features/requests/api';
      export { api, setApiAssignment } from './lib/api/client';
      export { readRequestDraft, reconcileRequestDraft, writeRequestDraft } from './features/requests/request-draft';
      export { requestHref, requestListHref } from './features/requests/request-navigation';
      export { loadPeople } from './features/people/api';
      export { loadAproDashboard } from './features/dashboard/apro-dashboard';
      export { loadWorkflowDirectory } from './features/workflows/api';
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
  api, setApiAssignment, loadPeople, loadAproDashboard, loadOwnRequest, loadRequestRows, loadRequestList, loadTask, saveNewRequest,
  readRequestDraft,
  reconcileRequestDraft,
  requestHref,
  requestListHref,
  loadWorkflowDirectory,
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
const actor = { assignmentId: 'ha-assignment', userId: 'ha', fullName: 'Hà', unitId: 'it', unitName: 'CNTT', permissions: {} };
setApiAssignment(actor.assignmentId);
const payload = { formTemplateId: 'template', templateVersion: 2, values: { reason: 'Nghỉ phép' } };
const attempts = [];
globalThis.fetch = async (url, options) => {
  assert.equal(url, '/api/requests/submit');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.get('X-Employee-Assignment-Id'), actor.assignmentId);
  assert.equal(options.credentials, 'same-origin');
  attempts.push(JSON.parse(options.body));
  if (attempts.length === 1) throw new TypeError('Lost response after submit');
  return json({ request: { id: 'stable', status: 'PENDING' } });
};
await assert.rejects(saveNewRequest(payload, true, [], 'stable'));
assert.equal((await saveNewRequest(payload, true, [], 'stable')).request.id, 'stable');
assert.deepEqual(attempts, [{ ...payload, requestId: 'stable' }, { ...payload, requestId: 'stable' }]);

globalThis.fetch = async (url, options) => {
  assert.equal(url, '/api/requests/drafts-with-attachments');
  assert.equal(options.headers.has('content-type'), false, 'Fetch supplies the multipart boundary');
  assert.deepEqual(JSON.parse(options.body.get('payload')), payload);
  assert.equal(options.body.get('files').name, 'proof.pdf');
  return json({ request: { id: 'draft', status: 'DRAFT' } });
};
await saveNewRequest(payload, false, [new File(['test'], 'proof.pdf', { type: 'application/pdf' })]);

writeRequestDraft('draft-a', { reason: 'Changed after send' });
assert.equal(reconcileRequestDraft('draft-a', { reason: 'Older' }, payload.values), false);
assert.deepEqual(readRequestDraft('draft-a'), { reason: 'Changed after send' });

globalThis.fetch = async (url) => {
  if (url === '/api/requests/drafts?includeCancelled=true') return json({ data: [{ id: 'draft', status: 'DRAFT', templateName: 'Nghỉ phép', createdAt: '2026-12-04' }] });
  if (url === '/api/requests/submitted') return json({ data: [{ id: 'request', status: 'APPROVED', templateName: 'Nghỉ phép', submittedAt: '2026-12-05', decidedAt: '2026-12-05T02:30:00Z' }] });
  if (url === '/api/approval-tasks/inbox') return json({ data: [{ taskId: 'task', requestId: 'request', requesterName: 'Hà', requesterUnitName: 'CNTT', templateName: 'Nghỉ phép', submittedAt: '2026-12-05' }] });
  if (url === '/api/approval-tasks/task') return json({
    task: { id: 'task', status: 'PENDING', dueAt: null, decisionComment: null, decidedAt: null,delegatedBy:'Dũng',delegatedTo:'Hà',delegatedAt:'2026-12-05T01:00:00Z' },
    step: { id: 'step', name: 'Quản lý', stepIndex: 1 }, round: 1, canApprove: true,
    request: { id: 'request', status: 'PENDING', requesterName: 'Hà', templateVersion: 2,
      formData: { template: { id: 'template', name: 'Nghỉ phép', fields: [] }, values: {}, computed: { leaveDays: 3 } } },
  });
  throw new Error('Unexpected API path ' + url);
};
assert.deepEqual((await loadRequestRows(false, actor)).map(({ id }) => id), ['request', 'draft']);
assert.deepEqual((await loadRequestList('requests?view=inbox&status=PENDING', actor)).items.map(({ id }) => id), ['task']);
const task = await loadTask('task', actor);
assert.deepEqual({ taskId: task.id, requestId: task.requestId, days: task.computedLeaveDays }, { taskId: 'task', requestId: 'request', days: 3 });
assert.equal(task.tasks[0].delegatedBy,'Dũng');
assert.equal(task.logs.find(log=>log.event_type==='TASK_TRANSFERRED').actor_name,'Dũng → Hà');
const temporary=await loadAproDashboard({...actor,hasDelegatedTasks:true},new AbortController().signal);
assert.equal(temporary.pendingInbox,1);
assert.deepEqual(actor.permissions,{});
const overview = await loadAproDashboard(actor, new AbortController().signal);
assert.equal(overview.mine.APPROVED, 1);
assert.equal(overview.averageHours,2.5);
assert.equal(overview.completedSamples,1);
assert.equal(overview.approvalRate,100);
assert.deepEqual(overview.personalQueue.map(({ id }) => id), ['draft']);

const directoryCalls=[];
globalThis.fetch = async url=>{
 directoryCalls.push(url);
 return json({data:[{id:'user',employeeCode:'261212CLK',assignments:[{id:'a',organizationalUnit:{id:'unit',name:'IT'},position:{id:'p',name:'Lead'},roleAssignments:[{id:'r',scopeType:'GLOBAL',systemRole:{code:'SYSTEM_ADMIN',name:'Admin'}}]}]}]});
};
const people=await loadPeople('people-with-roles');
assert.deepEqual(directoryCalls,['/api/employees/directory/roles']);
assert.equal(people[0].employee_code,'261212CLK');
assert.equal(people[0].assignments[0].roles[0].scope_type,'ORGANIZATION');
let finish;
globalThis.fetch = async (_url, options) => {
  assert.equal(options.headers.get('X-Employee-Assignment-Id'), actor.assignmentId);
  return new Promise((resolve) => { finish = resolve; });
};
const oldRequest = api('notifications');
setApiAssignment('another-assignment');
finish(json({ data: [], unreadCount: 0 }));
await assert.rejects(oldRequest, { name: 'AbortError' });
globalThis.fetch = async url => {
  assert.equal(url, '/api/requests/d1/detail');
  return json({request:{id:'d1', status:'DRAFT',formData:{template:{id:'t',name:'Đơn',fields:[]},values:{}}}});
};
assert.equal((await loadOwnRequest('d1',actor)).status, 'DRAFT');
for (const steps of [[], [{stepIndex:1, name:'Phòng ban', mode:'ALL', status:'BLOCKED', blockedReason:'NO_ELIGIBLE_APPROVER', tasks:[]}]]) {
  const formData={template:{id:'t',name:'Đơn',fields:[]},values:{}};
  globalThis.fetch=async url=>{
    assert(!url.endsWith('/draft') && !url.endsWith('/submitted'));
    if (url.endsWith('/detail')) return json({request:{id:'stuck',status:'PENDING',formData}});
    if (url.endsWith('/progress')) return json({currentRound:1,workflowVersion:1,steps,rounds:[{round:1,steps}]});
    return json({round:1,formData});
  };
  const stuck=await loadOwnRequest('stuck',actor);
  assert.equal(stuck.instance.status,'BLOCKED');
  assert.equal(stuck.canRetryApproval,true);
  assert.equal(stuck.status,'PENDING');
  if (steps.length) assert.equal(stuck.steps[0].status,'BLOCKED');
}
const position = { id: 'manager', name: 'Trưởng phòng' };
const unit = { id: 'it', name: 'CNTT', parentId: null };
const role = { id: 'approver', name: 'Người phê duyệt' };
const forbidden = () => new Response(null, { status: 403 });
const directoryResponses = {
  '/api/organization/positions': () => json({ data: [position] }),
  '/api/organization/units': () => json({ data: [unit] }),
  '/api/organization/chart': forbidden,
  '/api/workflows/role-options': () => json({ data: [role] }),
  '/api/employees': forbidden,
};
globalThis.fetch = async (url) => directoryResponses[url]();
const directorySignal = new AbortController().signal;
for (const path of ['workflows/directory', 'workflows/directory/people']) {
  const directory = await loadWorkflowDirectory(path, directorySignal);
  assert.deepEqual(directory.positions, [position]);
  assert.deepEqual(directory.units, [{ ...unit, parent_id: null }]);
  assert.deepEqual(directory.roles, [role]);
  assert.deepEqual(directory.assignments, []);
}

console.log('Frontend API checks passed: request payloads, multipart, task identity, dashboard, assignment changes, and workflow directory.');
