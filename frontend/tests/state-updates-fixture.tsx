import {
  OptimizationFixture,
  exerciseOptimization,
  optimizationFetch,
  optimizationScenarios,
} from './frontend-optimization-fixture';
import { EditorReviewFixture, editorReviewFetch, exerciseEditorReview } from './editor-review-fixture';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { RequestDetail } from '../features/requests/components/request-detail';
import NotificationMenu from '../components/layout/notification-menu';
import { Notifications } from '../features/notifications/components/notifications';
import { NotificationsProvider } from '../features/notifications/notifications-provider';
import { Workflows } from '../features/workflows/components/workflow-pages';
import { SessionContext } from '../features/auth/hooks/use-session';
import Providers from '../app/providers';
import WorkspaceShell from '../components/layout/workspace-shell';
import { DateTimePicker } from '../components/shared/date-picker';
import { ThemeProvider } from '../features/theme/theme-provider';
import { Roles } from '../features/permissions/components/roles';
import type { Actor } from '../features/auth/types';
import type { NotificationItem } from '../features/notifications/types';
const scenario = new URLSearchParams(location.search).get('scenario');
const actor: Actor = {
  assignmentId: 'a',
  userId: 'u',
  fullName: 'Reviewer',
  email: 'reviewer@example.test',
  unitId: 'team',
  unitName: 'Team',
  positionName: 'Reviewer',
  roles: [],
  permissions: {
    ROLE_ASSIGN: ['ORGANIZATION'],
    WORKFLOW_VIEW: ['ORGANIZATION'],
    WORKFLOW_UPDATE: ['ORGANIZATION'],
    USER_VIEW: ['ORGANIZATION'],
  },
};
let granted = false;
const role = {
  id: 'role',
  code: 'FORM_VIEWER',
  name: 'Form viewer',
  is_active: true,
  permissions: [{ code: 'FORM_VIEW', name: 'View forms' }],
};
const session = () => ({
  actor: {
    ...actor,
    permissions: { ...actor.permissions, ...(granted ? { FORM_VIEW: ['ORGANIZATION'] } : {}) },
  },
  assignments: [],
});
const pollers: Function[] = [];
const originalInterval = window.setInterval.bind(window);
window.setInterval = ((fn: any, ms: number, ...args: any[]) => {
  if (ms === 5000) {
    pollers.push(fn);
    return 999;
  }
  return originalInterval(fn, ms, ...args);
}) as any;
const notification = (id: string): NotificationItem => ({
  id,
  type: 'REQUEST_PENDING',
  title: 'Notice ' + id,
  message: 'Message ' + id,
  created_at: '2026-12-05T00:00:00Z',
  read_at: null,
  request_id: null,
});
let notices = [notification('1')],
  pendingSimulation: ((r: Response) => void) | null = null,
  simulationSender = '';
let notificationReads = 0, detailReads = 0, approved = false;
const definition = {
  schemaVersion: 1,
  steps: [
    { id: 's', name: 'Review', mode: 'ALL', assignees: [{ type: 'DIRECT_MANAGER' }] },
    ...(scenario === 'workflow-layout'
      ? [{ id: 'second', name: 'Final approval', mode: 'ALL', assignees: [{ type: 'DIRECT_MANAGER' }] }]
      : []),
  ],
};
const layoutKey = 'flowpilot:canvas:v2:a:w';
if (scenario === 'workflow-layout')
  localStorage.setItem(layoutKey, JSON.stringify({ 'step:s': { x: 360, y: 160 } }));
const workflow = {
  id: 'w',
  name: 'Workflow',
  code: 'WF',
  status: 'ACTIVE',
  form_template_id: 'form-1',
  template_version: 1,
  fields: [],
  draft_definition: definition,
  draft_revision: 1,
  published_version_id: 'v',
  published_version: 1,
  versions: [
    { id: 'v', version: 1, definition, template_version: 1, published_at: '2026-12-05T00:00:00Z' },
  ],
};
const assignments = [
  { id: 'a', name: 'Alice', full_name: 'Alice', unit_name: 'Team' },
  { id: 'b', name: 'Bob', full_name: 'Bob', unit_name: 'Team' },
];
const response = (data: any) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
window.fetch = (async (input: any, init: any) => {
  const url = String(input);
  const editorResponse = await editorReviewFetch(url, init);
  if (editorResponse) return editorResponse;
  const optimized = await optimizationFetch(url, init);
  if (optimized) return optimized;
  if (url === '/api/auth/me') return response({ id: 'u', fullName: 'Reviewer', email: actor.email });
  const assignment = { id:'a', organizationalUnit:{id:'team',name:'Team'},position:{id:'p',name:'Reviewer'},isPrimary:true,canAct:true };
  if (url === '/api/employee-assignments/me') return response({data:[assignment]});
  if (url === '/api/employee-assignments/me/access') return response({data:[{assignmentId:'a', roles:[{
    ...role, scopeType:'GLOBAL', permissions:Object.keys(session().actor.permissions).map(code=>({code}))
  }]}]});
  if (url === '/api/system-roles') return response({data:[{...role,isActive:true}]});
  if (url === '/api/employees/directory/roles') return response({data:[{
    id:'u',fullName:'Reviewer',email:actor.email,status:'ACTIVE',employeeCode:'R1',
    assignments:[{...assignment,endedAt:null,roleAssignments:granted?[{
      id:'grant',systemRole:role,scopeType:'GLOBAL',validFrom:'2026-01-01',validUntil:null,revokedAt:null
    }]:[]}]
  }]});
  if (url === '/api/employee-assignments/a/role-assignments' && init?.method === 'POST') {
    granted = true;
    return response({ ok: true });
  }
  if (url === '/api/employee-assignments/a/role-assignments/grant/revoke') {
    granted = false;
    return response({ ok: true });
  }
  if (url === '/api/profile/read-all' && init.method === 'PATCH') {
    notices = notices.map(item => ({ ...item, read_at: '2026-12-05T00:01:00Z' }));
    return response({});
  }
  if (url.startsWith('/api/notifications/') && url.endsWith('/read')) {
    const id = url.split('/')[3];
    const readAt = '2026-12-05T00:01:00Z';
    notices = notices.map(item => item.id===id ? {...item, read_at:readAt} : item);
    return response({data:{id,readAt}});
  }
  const submittedAt = '2026-12-05T00:00:00Z';
  const formData = { template: { id: 't', name: 'Đề nghị đi công tác', fields: [] }, values: {} };
  if (url === '/api/requests/r/detail') {
    detailReads++;
    return response({ canCancel: !approved, request: {
      id: 'r', status: approved ? 'APPROVED' : 'PENDING', submittedAt,
      createdAt: submittedAt, currentRound: 1, templateVersion: 1, formData,
    } });
  }
  if (url === '/api/requests/r/progress') {
    const step = { name: 'Duyệt', stepIndex: 1, mode: 'ALL',
      status: approved ? 'APPROVED' : 'RUNNING', tasks: [] };
    return response({ currentRound: 1, workflowVersion: 1, steps: [step], rounds: [{ round: 1, steps: [step] }] });
  }
  if (url === '/api/requests/r/submissions/1') return response({ round: 1, submittedAt, formData });
  if (url === '/api/notifications') {
    notificationReads++;
    return response({unreadCount:notices.filter(n=>!n.read_at).length,data:notices.map(n=>({...n,requestId:n.request_id,createdAt:n.created_at,readAt:n.read_at}))});
  }
  if (url.endsWith('/simulate')) {
    simulationSender = JSON.parse(init.body).requesterAssignmentId;
    return new Promise<Response>((resolve) => {
      pendingSimulation = resolve;
    });
  }
  const form = { id:'form-1', name:'Workflow',code:'WF',version:1,fields:[],status:'ACTIVE' };
  const row = { ...workflow,status:'DRAFT',version:1,formTemplateId:form.id,templateVersion:1,
    templateRevision:{...form,template:form},steps:definition.steps.map(s=>({...s,approverRules:s.assignees})) };
  if (url === '/api/form-templates/active') return response({data:[form]});
  if (url === '/api/workflows?formTemplateId=form-1') return response({data:[row]});
  if (url === '/api/workflows/w') return response({data:row});
  if (url === '/api/organization/chart') return response({data:[{name:'Team',children:[],members:assignments.map(a=>({
    employeeId:a.id,fullName:a.name,assignments:[{id:a.id,position:{name:'Reviewer'},isPrimary:true}]
  }))}]});
  if (url.startsWith('/api/organization/') || url==='/api/workflows/role-options' || url==='/api/employees') return response({data:[]});
  throw Error('Unexpected request ' + url);
}) as any;
const wait = () => new Promise((r) => setTimeout(r, 50));
async function until(test: () => boolean, label = test.toString()) {
  for (let i = 0; i < 50; i++) {
    if (test()) return;
    await wait();
  }
  throw Error('Timed out waiting for ' + label);
}
function select(el: HTMLSelectElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
async function exercise() {
  if (scenario === 'mobile-controls') {
    const toggle = document.querySelector<HTMLButtonElement>('.mobile-toggle')!;
    toggle.click();
    const sidebar = document.getElementById('workspace-sidebar')!;
    await until(() => sidebar.classList.contains('open'));
    const first = sidebar.querySelector<HTMLElement>('a[href]')!;
    const last = [...sidebar.querySelectorAll<HTMLElement>('nav a[href]')].at(-1)!;
    const main = document.querySelector<HTMLElement>('.main-shell')!;
    const inertWhileOpen = main.inert;
    last.focus();
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    const focusWrapped = document.activeElement === first;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => !sidebar.classList.contains('open'));
    const focusRestored = document.activeElement === toggle && !main.inert;
    document.querySelector<HTMLButtonElement>('button[aria-label="Chọn giờ kết thúc"]')!.click();
    await until(() => !!document.querySelector('.time-picker-popover:popover-open'));
    const options = [...document.querySelectorAll('.time-picker-popover button')].map((button) => button.textContent);
    return { scenario, inertWhileOpen, focusWrapped, focusRestored, lateTime: options.includes('23:46') };
  }
  if (scenario === 'workflow-layout') {
    const selector = '.react-flow__node[data-id="step:s"]';
    await until(
      () => document.querySelector<HTMLElement>(selector)?.style.visibility === 'visible',
      'measured workflow node',
    );
    await wait();
    const node = document.querySelector<HTMLElement>(selector)!;
    node.focus();
    const press = (key: string) => node.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    press('Enter');
    await until(
      () => !!document.querySelector(selector + '.selected'),
      'node selection (focus: ' + document.activeElement?.getAttribute('data-id') + ')',
    );
    const position = () => JSON.parse(localStorage.getItem(layoutKey)!)['step:s']?.x;
    const first = position();
    press('ArrowRight');
    await until(() => position() > first, 'first keyboard move');
    const second = position();
    await wait();
    press('ArrowRight');
    await until(() => position() > second, 'second keyboard move');
    const savedLayout = localStorage.getItem(layoutKey);
    document.querySelector<HTMLButtonElement>('button[aria-label="Đưa bước đang chọn xuống sau"]')!.click();
    await until(() => document.querySelector<HTMLButtonElement>('button[aria-label="Đưa bước đang chọn xuống sau"]')!.disabled, 'reorder');
    document.querySelector<HTMLButtonElement>('.wf-editor-back')!.click();
    await until(() => !document.querySelector('.wf-editor-back'), 'discard confirmation');
    return { scenario, repeatedMovement: true, layoutPreserved: localStorage.getItem(layoutKey) === savedLayout };
  }
  if (['draft-form', 'draft-form-new', 'draft-workflow', 'template-review'].includes(scenario ?? ''))
    return exerciseEditorReview();
  if (optimizationScenarios.includes(scenario ?? ''))
    return exerciseOptimization();
  if (scenario === 'notifications') {
    await until(() => document.querySelectorAll('.notice-row').length === 1);
    const status = () => document.querySelector('.request-detail-status')?.textContent;
    await until(() => !!status()?.includes('Chờ phê duyệt'));
    if (document.querySelector('.request-detail-tabs')?.textContent?.includes('Trao đổi')) throw Error('Discussion tab still visible');
    const initialReads = notificationReads;
    approved = true;
    notices = [notification('1'), { ...notification('2'), type: 'REQUEST_APPROVED', request_id: 'r' }];
    await new Promise(resolve => setTimeout(resolve, 300));
    pollers.forEach((fn) => fn());
    await until(() => document.querySelector('.notification-menu-count')?.textContent === '2');
    await wait();
    await until(() => !!status()?.includes('Đã phê duyệt'));
    const detail = document.querySelector('.request-detail')!;
    if (detail.textContent?.includes('Hủy yêu cầu') || detailReads !== 2) throw Error('Stale request actions or duplicate reload');
    if (!detail.querySelector('.document-canvas')?.textContent?.includes('Đã phê duyệt')) throw Error('Stale preview');
    const topbarUnread = document.querySelector('.notification-menu-count')?.textContent;
    const pageRows = document.querySelectorAll('.notice-row').length;
    const pollReads = notificationReads - initialReads;
    const markAll = document.querySelector<HTMLButtonElement>(
      '.notifications-page .toolbar-actions button.button:last-child',
    )!;
    markAll.click();
    await until(() => !document.querySelector('.notification-menu-count'));
    await until(() => document.querySelectorAll('.notice-unread-label').length === 0);
    return {
      scenario,
      topbarUnread,
      pageRows,
      consistent: pageRows === 2,
      readStateSynced: true,
      initialReads,
      pollReads,
    };
  }
  if (scenario === 'roles') {
    await until(
      () => !!document.querySelector('.roles-page .toolbar-actions button.primary:not(:disabled)'),
    );
    const nav = () => !!document.querySelector('.sidebar a[href="/forms"]');
    const hiddenBefore = !nav();
    document
      .querySelector<HTMLButtonElement>('.roles-page .toolbar-actions button.primary')!
      .click();
    await wait();
    const selects = document.querySelectorAll<HTMLSelectElement>('.roles-grant-form select');
    select(selects[0], 'a');
    await wait();
    select(selects[1], 'role');
    await wait();
    document
      .querySelector<HTMLFormElement>('.roles-grant-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => granted && !document.querySelector('.roles-grant-form'));
    await wait();
    const shownAfterGrant = nav();
    await until(() => !!document.querySelector('.roles-revoke'));
    document.querySelector<HTMLButtonElement>('.roles-revoke')!.click();
    await wait();
    document
      .querySelector<HTMLButtonElement>('dialog[open] .modal-actions button.primary')!
      .click();
    await until(() => !granted && !document.querySelector('.roles-revoke'));
    await wait();
    return { scenario, hiddenBefore, shownAfterGrant, hiddenAfterRevoke: !nav() };
  }
  const simulate = () => Array.from(document.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Mô phỏng');
  await until(() => !!simulate(), 'simulation tab');
  simulate()!.click();
  await wait();
  const panel = document.querySelector('[data-inspector-panel="simulation"]')!;
  const sender = panel.querySelector('select')!;
  await until(() => !!sender.querySelector('option[value="b"]'), 'simulation senders');
  select(sender, 'a');
  await wait();
  (panel.querySelector('.full-button') as HTMLButtonElement).click();
  await until(() => !!pendingSimulation);
  const inputEditableWhilePending = !sender.disabled;
  select(sender, 'b');
  await wait();
  pendingSimulation!(
    response({data:{
      valid: true,
      steps: [
        {
          id: 's',
          name: 'Route for Alice',
          condition: { matched: true, conditions: [] },
          assignees: [{ name: 'Alice manager' }],
        },
      ],
    }}),
  );
  await until(() => !panel.querySelector<HTMLButtonElement>('.full-button')!.disabled);
  await wait();
  const requestedSender = simulationSender;
  const staleResultVisible = !!panel.querySelector('.wf-sim-result');
  pendingSimulation = null;
  (panel.querySelector('.full-button') as HTMLButtonElement).click();
  await until(() => !!pendingSimulation);
  pendingSimulation!(
    response({data:{
      valid: true,
      steps: [
        {
          id: 's',
          name: 'Route for Bob',
          condition: { matched: true, conditions: [] },
          assignees: [{ name: 'Bob manager' }],
        },
      ],
    }}),
  );
  await until(() => !!panel.querySelector('.wf-sim-result'));
  return {
    scenario,
    requestedSender,
    currentSender: sender.value,
    inputEditableWhilePending,
    staleResultVisible,
    currentResultVisible: panel
      .querySelector('.wf-sim-result')
      ?.textContent?.includes('Route for Bob'),
  };
}
function Fixture() {
  useEffect(() => {
    void exercise()
      .then((report) => {
        document.body.dataset.audit = JSON.stringify(report);
      })
      .catch((e) => {
        document.body.dataset.audit = JSON.stringify({ error: String(e) });
      });
  }, []);
  if (['draft-form', 'draft-form-new', 'draft-workflow', 'template-review'].includes(scenario ?? ''))
    return <EditorReviewFixture />;
  if (optimizationScenarios.includes(scenario ?? ''))
    return <OptimizationFixture />;
  if (scenario === 'roles')
    return (
      <ThemeProvider>
        <Providers>
          <WorkspaceShell>
            <Roles />
          </WorkspaceShell>
        </Providers>
      </ThemeProvider>
    );
  return (
    <SessionContext.Provider
      value={{
        actor,
        session: { actor, assignments: [] },
        notify() {}, notifyAuth() {},
        confirm: async () => true,
        refresh: async () => {},
        signIn() {},
      }}
    >
      {scenario === 'notifications' ? (
        <>
          <NotificationsProvider seen={new Map()}>
            <NotificationMenu />
            <RequestDetail id="r" />
            <Notifications />
          </NotificationsProvider>
        </>
      ) : scenario === 'mobile-controls' || scenario === 'workflow-layout' ? (
        <ThemeProvider>
          {scenario === 'mobile-controls' ? (
            <WorkspaceShell>
              <DateTimePicker
                label="Kết thúc"
                value={{ date: '07/12/2026', time: '' }}
                min={{ date: '07/12/2026', time: '23:45' }}
                onChange={() => {}}
              />
            </WorkspaceShell>
          ) : <Workflows />}
        </ThemeProvider>
      ) : (
        <Workflows />
      )}
    </SessionContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
