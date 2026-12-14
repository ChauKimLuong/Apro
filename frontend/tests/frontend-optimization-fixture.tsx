import { useState } from 'react';
import Providers from '../app/providers';
import AssignmentSwitcher from '../features/settings/components/assignment-switcher';
import { useUnsavedNavigation } from '../components/shared/use-unsaved-navigation';
import { useSession, SessionContext } from '../features/auth/hooks/use-session';
import type { Actor } from '../features/auth/types';
import { useResource } from '../lib/api/use-resource';
import { FormLibrary } from '../features/forms/components/form-library';
import { RequestEditor } from '../features/requests/components/request-editor';
import { useRequestDecision } from '../features/requests/hooks/use-request-decision';
import type { RequestDetail } from '../features/requests/types';

const scenario = new URLSearchParams(location.search).get('scenario');
export const optimizationScenarios = ['resources', 'guard', 'filters', 'decision', 'request-recovery'];
const actor: Actor = {
  userId: 'u',
  assignmentId: 'a',
  fullName: 'Editor',
  email: 'editor@example.test',
  unitId: 'unit',
  unitName: 'Unit',
  positionName: 'Member',
  roles: [],
  permissions: {
    FORM_VIEW: ['ORGANIZATION'],
    FORM_CREATE: ['ORGANIZATION'],
    REQUEST_CREATE: ['ORGANIZATION'],
  },
};
const recoveryKey = 'flowpilot:draft:a:recovery-form:v1';
const createPayload = { workflowId: 'recovery-workflow', formData: { reason: 'Nội dung đã gửi' } };
const copiedValues = { reason: 'Nội dung mới từ yêu cầu khác' };
let recoveredPayload: unknown;
if (scenario === 'request-recovery') {
  sessionStorage.setItem(recoveryKey + ':operation', JSON.stringify({
    id: null, revision: null, createUnknown: true, createKey: 'create-original',
    createPayload, submit: null, update: null,
  }));
  sessionStorage.setItem('flowpilot:copy:a', JSON.stringify({
    workflowId: createPayload.workflowId, formData: copiedValues,
  }));
  localStorage.setItem(recoveryKey, JSON.stringify(createPayload.formData));
}
const assignments = [
  { id: 'a', unitId: 'unit', unitName: 'Unit', positionName: 'Member', isPrimary: true },
  { id: 'b', unitId: 'other', unitName: 'Other unit', positionName: 'Reviewer', isPrimary: false },
];
const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
let resolveA: ((value: Response) => void) | null = null;
let abortedA = false,
  assignmentReads = 0,
  decisions = 0;
export async function optimizationFetch(
  url: string,
  options?: RequestInit,
): Promise<Response | undefined> {
  if (scenario === 'request-recovery' && url === '/api/forms')
    return json([{
      id: 'recovery-form', name: 'Công tác', code: 'CT', version: 1,
      status: 'ACTIVE', workflow_status: 'ACTIVE', workflow_id: createPayload.workflowId,
      fields: [{ key: 'reason', label: 'Lý do', type: 'TEXT', options: [], is_required: true }],
    }]);
  if (scenario === 'request-recovery' && url === '/api/requests' && options?.method === 'POST') {
    recoveredPayload = JSON.parse(String(options.body));
    return json({ id: 'recovered-request', revision: 1, status: 'DRAFT', form_data: createPayload.formData });
  }
  if (scenario === 'resources' && url === '/api/probe/A') {
    options?.signal?.addEventListener('abort', () => {
      abortedA = true;
    });
    return new Promise((resolve) => {
      resolveA = resolve;
    });
  }
  if (scenario === 'resources' && url === '/api/probe/B') return json({ owner: 'B' });
  if (scenario === 'resources' && url === '/api/probe/error')
    return new Response(JSON.stringify({ message: 'Probe failed' }), { status: 500 });
  if (scenario === 'guard' && url === '/api/auth/me') {
    return json({ id: actor.userId, email: actor.email, fullName: actor.fullName });
  }
  if (scenario === 'guard' && url === '/api/employee-assignments/me') {
    assignmentReads++;
    return json({ data: assignments.map((assignment) => ({
      id: assignment.id,
      organizationalUnit: { id: assignment.unitId, name: assignment.unitName },
      position: { name: assignment.positionName },
      isPrimary: assignment.isPrimary,
      canAct: true,
    })) });
  }
  if (scenario === 'guard' && url === '/api/employee-assignments/me/access') return json({ data: [] });
  if (scenario === 'filters' && url === '/api/forms')
    return json(
      Array.from({ length: 9 }, (_, i) => ({
        id: 'form-' + i,
        code: 'INVOICE-' + i,
        name: 'Invoice ' + i,
        description: '',
        fields: [],
        version: 1,
        status: i === 8 ? 'INACTIVE' : 'ACTIVE',
        workflow_status: 'ACTIVE',
        workflow_id: 'w-' + i,
        can_edit: false,
        request_count: 0,
        approver_type: 'DIRECT_MANAGER',
      })),
    );
  if (scenario === 'filters' && url === '/api/forms/reviewers') return json([]);
  if (scenario === 'decision' && url.endsWith('/decision')) {
    decisions++;
    throw new TypeError('Response lost after approval committed');
  }
  if (scenario === 'decision' && url === '/api/requests/request')
    return json({
      id: 'request',
      status: 'PENDING',
      tasks: [
        { id: 'task', status: 'APPROVED' },
        { id: 'other-task', status: 'PENDING' },
      ],
    });
  return undefined;
}
function ResourceProbe() {
  const [key, setKey] = useState<string | null>('A');
  const resource = useResource<{ owner: string }>(key ? 'probe/' + key : null);
  return (
    <>
      <button id="probe-b" onClick={() => setKey('B')}>
        B
      </button>
      <button id="probe-off" onClick={() => setKey(null)}>
        Off
      </button>
      <button id="probe-error" onClick={() => setKey('error')}>
        Error
      </button>
      <output id="resource-state">
        {JSON.stringify({ data: resource.data, error: resource.error, loading: resource.loading })}
      </output>
    </>
  );
}
function DirtyEditor() {
  useUnsavedNavigation(() => true);
  const [text, setText] = useState('Unsaved workflow');
  const { actor } = useSession();
  return (
    <>
      <textarea id="dirty-text" value={text} onChange={(event) => setText(event.target.value)} />
      <output id="assignment-state">{actor.assignmentId}</output>
    </>
  );
}
function DecisionProbe() {
  const decide = useRequestDecision('request');
  const [result, setResult] = useState<RequestDetail | null>(null);
  return (
    <>
      <button
        id="decide"
        disabled={!!result}
        onClick={() => {
          void decide({
            decision: 'APPROVED',
            comment: '',
            taskId: 'task',
            expectedRevision: 4,
          }).then(setResult);
        }}
      >
        Approve
      </button>
      <output id="decision-state">
        {result ? JSON.stringify({ status: result.status, tasks: result.tasks }) : ''}
      </output>
    </>
  );
}
export function OptimizationFixture() {
  if (scenario === 'resources') return <ResourceProbe />;
  if (scenario === 'guard')
    return (
      <Providers>
        <DirtyEditor />
        <AssignmentSwitcher />
      </Providers>
    );
  if (scenario === 'decision') return <DecisionProbe />;
  return (
    <SessionContext.Provider
      value={{
        actor,
        session: { actor, assignments },
        signIn() {},
        refresh: async () => {},
        notify() {}, notifyAuth() {},
        confirm: async () => true,
      }}
    >
      {scenario === 'request-recovery' ? <RequestEditor /> : <FormLibrary />}
    </SessionContext.Provider>
  );
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));
async function until(check: () => boolean) {
  for (let i = 0; i < 80; i++) {
    if (check()) return;
    await wait();
  }
  throw new Error('Optimization fixture timed out: ' + scenario);
}
const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();
const state = () => JSON.parse(document.querySelector('#resource-state')!.textContent!);
function select(element: HTMLSelectElement, value: string) {
  element.value = value;
  element.dispatchEvent(new Event('change', { bubbles: true }));
}
export async function exerciseOptimization() {
  if (scenario === 'request-recovery') {
    const retry = () => [...document.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Thử lại lưu bản nháp');
    await until(() => !!retry());
    retry()!.click();
    await until(() => !!document.querySelector('a[href="/requests/recovered-request"]'));
    const field = document.querySelector<HTMLInputElement>('#field-reason')!;
    return {
      scenario,
      reusedPayload: JSON.stringify(recoveredPayload) === JSON.stringify({
        ...createPayload, idempotencyKey: 'create-original',
      }),
      retainedEditor: field.value === copiedValues.reason && !field.disabled,
      retainedStorage: localStorage.getItem(recoveryKey) === JSON.stringify(copiedValues),
      clearedOperation: sessionStorage.getItem(recoveryKey + ':operation') === null,
    };
  }
  if (scenario === 'resources') {
    await until(() => !!resolveA);
    click('#probe-b');
    await until(() => state().data?.owner === 'B');
    resolveA!(json({ owner: 'A' }));
    await wait();
    const lateResponseIgnored = state().data.owner === 'B';
    click('#probe-error');
    await until(() => state().error === 'Probe failed');
    click('#probe-off');
    await until(() => !state().loading && !state().error && !state().data);
    return {
      scenario,
      lateResponseIgnored,
      abortedA,
      disabledCleared: !state().data && !state().error,
    };
  }
  if (scenario === 'guard') {
    await until(() => !!document.querySelector('.assignment-switch-form select'));
    const initialReads = assignmentReads;
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    const openDialogs = document.querySelectorAll('dialog[open]').length;
    const followLink = (href: string) => {
      const link = document.createElement('a');
      link.href = href;
      // Keep the test document in place if the guard lets the click through.
      link.onclick = (event) => event.preventDefault();
      document.body.append(link);
      link.click();
      link.remove();
    };
    followLink('#same-page');
    await wait();
    const samePageAllowed = document.querySelectorAll('dialog[open]').length === openDialogs;
    followLink('?view=other#same-page');
    await until(() => document.querySelectorAll('dialog[open]').length === openDialogs + 1);
    const leaveDialog = [...document.querySelectorAll('dialog[open]')].at(-1)!;
    const queryGuarded = leaveDialog.textContent?.includes('Rời trang khi chưa lưu?');
    leaveDialog.querySelector<HTMLButtonElement>('.modal-actions button')!.click();
    await until(() => document.querySelectorAll('dialog[open]').length === openDialogs);
    select(document.querySelector('.assignment-switch-form select')!, 'b');
    await wait();
    const submit = () =>
      document
        .querySelector('.assignment-switch-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    submit();
    await until(() => document.querySelectorAll('dialog[open]').length === openDialogs + 1);
    const readsBeforeConfirm = assignmentReads - initialReads;
    const confirmation = () => [...document.querySelectorAll('dialog[open]')].at(-1)!;
    confirmation().querySelector<HTMLButtonElement>('.modal-actions button')!.click();
    await until(() => document.querySelectorAll('dialog[open]').length === openDialogs);
    const cancelPreserved =
      assignmentReads === initialReads &&
      document.querySelector<HTMLTextAreaElement>('#dirty-text')!.value === 'Unsaved workflow';
    submit();
    await until(() => document.querySelectorAll('dialog[open]').length === openDialogs + 1);
    confirmation().querySelector<HTMLButtonElement>('.modal-actions button.primary')!.click();
    await until(() => document.querySelector('#assignment-state')?.textContent === 'b');
    return {
      scenario,
      readsBeforeConfirm,
      cancelPreserved,
      confirmedReads: assignmentReads - initialReads,
      warnsOnUnload: unload.defaultPrevented,
      samePageAllowed,
      queryGuarded,
    };
  }
  if (scenario === 'decision') {
    await until(() => !!document.querySelector('#decide'));
    click('#decide');
    await until(() => !!document.querySelector('#decision-state')?.textContent);
    const result = JSON.parse(document.querySelector('#decision-state')!.textContent!);
    click('#decide');
    await wait();
    return {
      scenario,
      decisions,
      requestStillPending: result.status === 'PENDING',
      approvedTask: result.tasks[0].status === 'APPROVED',
    };
  }
  await until(() => document.querySelectorAll('.form-library-card').length === 6);
  history.replaceState({}, '', '?scenario=filters&search=Invoice&status=ACTIVE&page=2&keep=yes');
  dispatchEvent(new PopStateEvent('popstate'));
  await until(() => document.querySelectorAll('.form-library-card').length === 2);
  select(document.querySelector('.form-library-toolbar select')!, 'INACTIVE');
  await until(() => document.querySelectorAll('.form-library-card').length === 1);
  const params = new URLSearchParams(location.search);
  const resetPage = !params.has('page'),
    preservedQuery = params.get('keep') === 'yes';
  history.back();
  await until(
    () =>
      new URLSearchParams(location.search).get('page') === '2' &&
      document.querySelectorAll('.form-library-card').length === 2,
  );
  history.replaceState({}, '', '?scenario=filters&search=Invoice&status=ACTIVE&page=99&keep=yes');
  dispatchEvent(new PopStateEvent('popstate'));
  await until(() => new URLSearchParams(location.search).get('page') === '2');
  return {
    scenario,
    resetPage,
    preservedQuery,
    backRestored:
      document.querySelector<HTMLSelectElement>('.form-library-toolbar select')!.value === 'ACTIVE',
    overflowCorrected: new URLSearchParams(location.search).get('page') === '2',
  };
}
