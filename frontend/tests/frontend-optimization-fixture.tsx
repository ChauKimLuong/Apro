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
export const optimizationScenarios = ['resources', 'guard', 'filters', 'decision', 'request-recovery', 'template-picker'];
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
    REQUEST_SUBMIT: ['ORGANIZATION'],
    FORM_MANAGE: ['ORGANIZATION'],
    REQUEST_CREATE: ['ORGANIZATION'],
  },
};
const recoveryKey = 'flowpilot:draft:a:recovery-form:v1';
const copiedValues = { reason: 'Nội dung mới từ yêu cầu khác' };
const submissions: string[] = [];
if (scenario === 'request-recovery') {
  sessionStorage.setItem('flowpilot:copy:a', JSON.stringify({templateId:'recovery-form',formData:copiedValues}));
  localStorage.setItem(recoveryKey, JSON.stringify({reason:'Nội dung cũ'}));
}
const assignments = [
  { id: 'a', unitId: 'unit', unitName: 'Unit', positionName: 'Member', isPrimary: true },
  { id: 'b', unitId: 'other', unitName: 'Other unit', positionName: 'Reviewer', isPrimary: false },
];
const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
let resolveA: ((value: Response) => void) | null = null;
let finishFirstTemplate: (() => void) | undefined;
let firstTemplateAborted = false;
let templateListReads = 0;
const pickerTemplates = [
  { id: 'first', name: 'Mẫu chậm', version: 1, fields: [] },
  { id: 'second', name: 'Mẫu mới', version: 1, fields: [] },
];
let abortedA = false,
  assignmentReads = 0,
  decisions = 0;
export async function optimizationFetch(
  url: string,
  options?: RequestInit,
): Promise<Response | undefined> {
  if (scenario === 'template-picker') {
    if (url === '/api/form-templates/active') {
      templateListReads++;
      return templateListReads === 1
        ? new Response(JSON.stringify({ message: 'Không tải được biểu mẫu.' }), { status: 503 })
        : json({ data: pickerTemplates });
    }
    if (url === '/api/usage/order') return json([]);
    if (url === '/api/profile/calendar') return json({ holidays: [], makeup: [] });
    if (url === '/api/form-templates/active/first') {
      options?.signal?.addEventListener('abort', () => { firstTemplateAborted = true; });
      return new Promise((resolve) => {
        finishFirstTemplate = () => resolve(json({ data: pickerTemplates[0] }));
      });
    }
    if (url === '/api/form-templates/active/second') return json({ data: pickerTemplates[1] });
  }
  if (scenario === 'request-recovery') {
    const form={id:'recovery-form',name:'Công tác',version:1,code:'CT',fields:[{key:'reason',label:'Lý do',type:'TEXT',isRequired:true}]};
    if(url==='/api/form-templates/active')return json({data:[form]});
    if(url==='/api/form-templates/active/recovery-form')return json({data:form});
    if(url==='/api/requests/submit' && options?.method==='POST'){
      submissions.push(String(options.body));
      if(submissions.length===1)throw new TypeError('Response lost');
      return json({request:{id:'recovered-request'}});
    }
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
  if (scenario === 'filters' && ['/api/form-templates/active','/api/form-templates/drafts'].includes(url)) return json({data:[]});
  if (scenario === 'filters' && url === '/api/form-templates/library-usage')
    return json({ data: {
      showCounts: true,
      items: [
        { id: 'form-7', rank: 2, uses: 12 },
        { id: 'form-6', rank: 1, uses: 2 },
        { id: 'form-2', rank: 1, uses: 2 },
      ],
    } });
  if (scenario === 'filters' && url === '/api/form-templates/manage')
    return json({data:
      Array.from({ length: 9 }, (_, i) => ({
        id: 'form-' + i,
        code: 'INVOICE-' + i,
        name: 'Invoice ' + i,
        reviewedAt: '2026-11-01T12:18:00.000Z',
        targetOrganizationalUnit: { id: 'unit', name: 'CiooD' },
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
    });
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
      {scenario === 'request-recovery' || scenario === 'template-picker' ? <RequestEditor /> : <FormLibrary />}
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
  if (scenario === 'template-picker') {
    const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.request-picker button')]
      .find((element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label);
    const composeTitle = () => document.querySelector('#request-compose-title')?.textContent;
    await until(() => Boolean(button('Thử lại')));
    button('Thử lại')!.click();
    await until(() => Boolean(button('Tạo yêu cầu từ mẫu MẪU CHẬM')));
    button('Tạo yêu cầu từ mẫu MẪU CHẬM')!.click();
    await until(() => Boolean(finishFirstTemplate));
    button('Tạo yêu cầu từ mẫu MẪU MỚI')!.click();
    await until(() => composeTitle() === 'MẪU MỚI');
    finishFirstTemplate!();
    await wait();
    return {
      scenario,
      retriedList: templateListReads === 2,
      firstTemplateAborted,
      latestTemplateOpened: composeTitle() === 'MẪU MỚI',
    };
  }
  if (scenario === 'request-recovery') {
    const button = (title:string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===title);
    await until(()=>!!button('Gửi phê duyệt'));
    const field = document.querySelector<HTMLInputElement>('#field-reason')!;
    if(field.value!==copiedValues.reason)throw Error('Copy must override the old local draft');
    const reason = copiedValues.reason+' (đã sửa)';
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,reason);
    field.dispatchEvent(new Event('input',{bubbles:true}));
    await wait();
    button('Gửi phê duyệt')!.click();
    await until(()=>!!button('Kiểm tra kết quả gửi'));
    const retainedEditor=field.value===reason && field.matches(':disabled');
    const retainedStorage=JSON.parse(localStorage.getItem(recoveryKey) ?? '{}').reason===reason;
    button('Kiểm tra kết quả gửi')!.click();
    await until(()=>location.pathname==='/requests/recovered-request');
    return {scenario,retainedEditor,retainedStorage,
      reusedPayload:submissions.length===2 && submissions[0]===submissions[1] && !!JSON.parse(submissions[0]).requestId,
      clearedOperation:!localStorage.getItem(recoveryKey)};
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
  const names = () => Array.from(document.querySelectorAll('.form-library-card h2'), (el) => el.textContent);
  const popularFirst = names().slice(0, 3).join() === 'INVOICE 7,INVOICE 2,INVOICE 6';
  const usageVisible = document.querySelector('.form-card-usage')?.textContent === '12 lượt dùng';
  const metadataHidden = !/CiooD|Duyệt /.test(document.querySelector('.form-library-grid')!.textContent!);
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
  const overflowCorrected = new URLSearchParams(location.search).get('page') === '2';
  select(document.querySelector<HTMLSelectElement>('select[aria-label="Sắp xếp biểu mẫu"]')!, 'least');
  await until(() => names()[0] === 'INVOICE 0' && new URLSearchParams(location.search).get('sort') === 'least');
  return {
    scenario,
    popularFirst,
    usageVisible,
    metadataHidden,
    leastFirst: !new URLSearchParams(location.search).has('page') && names().at(-1) === 'INVOICE 2',
    resetPage,
    preservedQuery,
    backRestored:
      document.querySelector<HTMLSelectElement>('.form-library-toolbar select')!.value === 'ACTIVE',
    overflowCorrected,
  };
}
