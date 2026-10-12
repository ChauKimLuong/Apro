import { useSyncExternalStore } from 'react';
import { FormBuilder } from '../features/forms/components/form-builder';
import { FormLibrary } from '../features/forms/components/form-library';
import { Workflows } from '../features/workflows/components/workflow-pages';
import { SessionContext } from '../features/auth/hooks/use-session';
import type { Actor } from '../features/auth/types';
import type { Template } from '../features/forms/types';
import { defaultPrintConfig } from '../features/documents/types';
import '../app/globals.css';
import '../features/theme/workspace-theme.css';

const scenario = new URLSearchParams(location.search).get('scenario');
const active = ['draft-form', 'draft-form-new', 'draft-workflow', 'template-review'].includes(scenario ?? '');
if (active) sessionStorage.clear();
if (active && new URLSearchParams(location.search).get('theme') === 'dark')
  document.documentElement.dataset.theme = 'dark';
const actor: Actor = {
  assignmentId: 'editor', userId: 'user', fullName: 'Người thẩm định', email: 'reviewer@example.test',
  unitId: 'unit', unitName: 'Phòng vận hành', positionName: 'Trưởng phòng', roles: [],
  permissions: { FORM_CREATE: ['ORGANIZATION'], FORM_REVIEW: ['ORGANIZATION'],
    FORM_VIEW: ['ORGANIZATION'], WORKFLOW_UPDATE: ['ORGANIZATION'] },
};
const template: Template = {
  id: 'review-form', name: 'Đề nghị mua sắm thiết bị', code: 'BM-MS-01', description: 'Dùng để đề nghị cấp thiết bị phục vụ công việc.',
  version: 3, status: 'PENDING_REVIEW', can_edit: true, creator_name: 'Nguyễn Minh Anh',
  reviewer_assignment_id: 'editor', request_count: 0, workflow_id: 'workflow', workflow_status: 'ACTIVE',
  approver_type: 'DIRECT_MANAGER',
  print_config: { ...defaultPrintConfig, organization: 'CÔNG TY FLOWPILOT', recipient: 'Ban giám đốc',
    introduction: 'Kính đề nghị xem xét và phê duyệt nội dung dưới đây.' },
  fields: [
    { key: 'reason', label: 'Lý do đề nghị', type: 'TEXTAREA', is_required: true, full_width: true, options: [] },
    { key: 'amount', label: 'Tổng kinh phí dự kiến', type: 'NUMBER', is_required: true, full_width: false, options: [] },
  ],
  review_events: [{ id: 'event', event_type: 'SUBMITTED', actor_name: 'Nguyễn Minh Anh', occurred_at: '2026-12-05T01:00:00Z' }],
};
let serverTemplate = structuredClone(template);
let workflow = {
  id: 'workflow', name: template.name, code: 'WF-MS', status: 'ACTIVE', fields: [], form_template_id: 'form-1',
  draft_revision: 1, template_version: 3, versions: [], published_version_id: null,
  draft_definition: { schemaVersion: 1, steps: [{ id: 'step', name: 'Thẩm định ban đầu', mode: 'ALL', assignees: [{ type: 'DIRECT_MANAGER' }] }] },
};
const writes: { path: string; body: Record<string, any> }[] = [];
const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
let failReview = true;
let reviewerRequests = 0;
export async function editorReviewFetch(url: string, init?: RequestInit) {
  if (!active) return undefined;
  if (url === '/api/forms' && (!init?.method || init.method === 'GET')) {
    const draft = { ...template, id: 'draft', status: 'DRAFT', can_edit: false, created_by_assignment_id: actor.assignmentId };
    return json(scenario === 'template-review' ? [serverTemplate, draft] : [serverTemplate]);
  }
  if (url === '/api/forms/reviewers') {
    reviewerRequests++;
    return json([{ id: 'manager', full_name: 'Người duyệt', position_name: 'Trưởng phòng', is_direct: true }]);
  }
  if (url.endsWith('/revisions')) return json([]);
  if (url === '/api/organization') return json({ units: [], positions: [{ id: 'manager', name: 'Trưởng phòng', status: 'ACTIVE' }] });
  if (url === '/api/workflows') return json([workflow]);
  if (url === '/api/workflows/directory') return json({ assignments: [], units: [], positions: [], roles: [] });
  if (url === '/api/workflows/workflow') return json(workflow);
  if (init?.method === 'PUT' || init?.method === 'POST') {
    const body = JSON.parse(String(init.body));
    writes.push({ path: url, body });
    if (url.endsWith('/review') && failReview) {
      failReview = false;
      return new Response(JSON.stringify({ message: 'Lỗi thử nghiệm; nội dung được giữ lại.' }), { status: 500 });
    }
    if (url.endsWith('/review')) return json({ ok: true });
    if (url.endsWith('/draft')) {
      workflow = { ...workflow, draft_definition: body.definition, draft_revision: workflow.draft_revision + 1 };
      return json(workflow);
    }
    serverTemplate = { ...serverTemplate, name: body.name, version: serverTemplate.version + 1 };
    return json(serverTemplate);
  }
  throw new Error('Unexpected editor request: ' + url);
}
const subscribe = (callback: () => void) => {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
};
export function EditorReviewFixture() {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => '');
  return <SessionContext.Provider value={{ actor, session: { actor, assignments: [] },
    signIn() {}, notify() {}, notifyAuth() {}, refresh: async () => {}, confirm: async () => true }}>
    {hash === '#away' ? <p id="away">Trang khác</p> : scenario?.startsWith('draft-form')
      ? <FormBuilder id={scenario === 'draft-form-new' ? undefined : 'review-form'} />
      : scenario === 'draft-workflow' ? <Workflows /> : <FormLibrary />}
  </SessionContext.Provider>;
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));
async function until(check: () => unknown) {
  for (let i = 0; i < 100; i++) { if (check()) return; await wait(); }
  throw new Error('Editor fixture timed out: ' + scenario);
}
function check(value: unknown, message: string) { if (!value) throw new Error(message); }
function button(text: string) {
  const node = [...document.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === text);
  if (!node) throw new Error('Missing button: ' + text);
  return node;
}
function input(node: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
}
function select(node: HTMLSelectElement, value: string) {
  node.value = value;
  node.dispatchEvent(new Event('change', { bubbles: true }));
}
async function leaveAndReturn() {
  history.pushState({}, '', location.pathname + location.search + '#away');
  dispatchEvent(new PopStateEvent('popstate'));
  await until(() => document.getElementById('away'));
  history.back();
  await until(() => !document.getElementById('away'));
}
export async function exerciseEditorReview() {
  if (scenario?.startsWith('draft-form')) {
    const newForm = scenario === 'draft-form-new';
    const draftKey = 'orva:form-studio-draft:editor:' + (newForm ? 'new' : 'review-form');
    await until(() => document.querySelector('.studio-title-button'));
    button('Văn bản ngắn').click();
    await wait();
    input(document.querySelector<HTMLInputElement>('#studio-properties fieldset input')!, 'Thông tin bổ sung chưa lưu');
    await until(() => sessionStorage.getItem(draftKey)?.includes('Thông tin bổ sung chưa lưu'));
    await leaveAndReturn();
    await until(() => document.querySelector('.builder-fields')?.textContent?.includes('Thông tin bổ sung chưa lưu'));
    check(document.querySelector('.studio-save-state')?.textContent?.includes('khôi phục'), 'Mark restored form as dirty');
    serverTemplate.version = 4;
    await leaveAndReturn();
    await until(() => document.querySelector('.studio-title-button'));
    button('Xem trước').click();
    await until(() => document.querySelector('dialog[open] .document-preview-toolbar'));
    button(newForm ? 'Lưu mẫu nháp' : 'Lưu phiên bản mới').click();
    await until(() => writes.length);
    check(writes.at(-1)!.body.version === (newForm ? undefined : 3), 'Keep the draft base version for conflict detection');
    await until(() => !sessionStorage.getItem(draftKey));
    return { scenario, recovered: true, originalVersion: true, clearedAfterSave: true };
  }
  if (scenario === 'draft-workflow') {
    await until(() => document.querySelector('.workflow-step-name input'));
    input(document.querySelector<HTMLInputElement>('.workflow-step-name input')!, 'Bước chưa lưu');
    await until(() => sessionStorage.getItem('orva:workflow-draft:editor:workflow')?.includes('Bước chưa lưu'));
    const params = new URLSearchParams(location.search);
    params.delete('form');
    history.replaceState({}, '', '?' + params);
    await leaveAndReturn();
    await until(() => document.querySelector<HTMLInputElement>('.workflow-step-name input')?.value === 'Bước chưa lưu');
    check(document.querySelector('.wf-save-state')?.textContent?.includes('khôi phục'), 'Mark restored workflow as dirty');
    button('Lưu nháp').click();
    await until(() => writes.length);
    check(writes.at(-1)!.body.expectedRevision === 1, 'Keep workflow revision');
    await until(() => !sessionStorage.getItem('orva:workflow-draft:editor:workflow'));
    return { scenario, recovered: true, resumedFromLibrary: true, clearedAfterSave: true };
  }
  await until(() => document.querySelector('.form-library-card'));
  check(reviewerRequests === 0, 'Reviewer list should wait until the proposal dialog opens');
  button('Gửi thẩm định').click();
  const reviewerPicker = () => document.querySelector<HTMLSelectElement>('#form-library-reviewer');
  await until(() => reviewerPicker()?.value === 'manager');
  check(reviewerRequests === 1, 'Opening the proposal dialog should fetch reviewers');
  button('Quay lại').click();
  button('Xem mẫu').click();
  await until(() => document.querySelector('dialog[open] .document-paper'));
  button('Đóng xem trước').click();
  await until(() => !document.querySelector('dialog[open]'));
  check(document.querySelector('a[aria-label^="Chỉnh sửa"]')?.getAttribute('href') === '/forms/review-form', 'Library edit link matches the real route');
  button('Thẩm định mẫu').click();
  await until(() => document.querySelector('dialog[open] .document-preview-sidebar'));
  check(document.querySelector('dialog a[href="/forms/review-form"]'), 'Review edit link matches the real route');
  button('Trả để bổ sung').click();
  await until(() => document.querySelector('#template-review-comment[aria-invalid="true"]'));
  check(writes.length === 0, 'Return requires feedback before calling API');
  input(document.querySelector<HTMLTextAreaElement>('#template-review-comment')!, 'Cần kiểm tra chi phí.');
  await wait();
  select(document.querySelector<HTMLSelectElement>('#template-review-approver')!, 'POSITION');
  await until(() => document.querySelector('#template-review-position option[value="manager"]'));
  check(button('Duyệt và lưu mẫu').disabled, 'Approval requires a position');
  select(document.querySelector<HTMLSelectElement>('#template-review-position')!, 'manager');
  await wait();
  button('Lịch sử').click();
  await until(() => document.querySelector('.form-library-preview-history'));
  check(document.querySelector<HTMLTextAreaElement>('#template-review-comment')?.value === 'Cần kiểm tra chi phí.', 'Keep feedback across tabs');
  button('Bản in A4').click();
  await wait();
  let printed = false;
  const printObserver = new MutationObserver(() => {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Bản in tài liệu"]');
    if (!frame?.contentWindow) return;
    frame.contentWindow.print = () => {
      const doc = frame.contentDocument!;
      check(doc.querySelectorAll('.print-document').length === 1, 'Print only the reviewed document');
      check(!doc.querySelector('.template-review-panel, .template-review-footer'), 'Never print review controls');
      printed = true;
      frame.contentWindow!.dispatchEvent(new Event('afterprint'));
    };
  });
  printObserver.observe(document.body, { childList: true });
  button('In / Lưu PDF').click();
  await until(() => printed);
  printObserver.disconnect();
  const commentInput = document.querySelector<HTMLTextAreaElement>('#template-review-comment')!;
  commentInput.scrollIntoView({ block: 'center' });
  await wait();
  const inputRect = commentInput.getBoundingClientRect();
  const bodyRect = document.querySelector('.document-preview-body')!.getBoundingClientRect();
  check(inputRect.top >= bodyRect.top - 1 && inputRect.bottom <= bodyRect.bottom + 1, 'Feedback is reachable by scrolling on mobile');
  button('Duyệt và lưu mẫu').click();
  await until(() => document.querySelector('.error-box')?.textContent?.includes('Lỗi thử nghiệm'));
  check(document.querySelector<HTMLTextAreaElement>('#template-review-comment')?.value === 'Cần kiểm tra chi phí.', 'Keep feedback on API errors');
  button('Duyệt và lưu mẫu').click();
  await until(() => !document.querySelector('dialog[open]'));
  check(writes.length === 2 && writes[1].body.version === 3 && writes[1].body.targetPositionId === 'manager', 'Approval sends reviewed version and position');
  button('Thẩm định mẫu').click();
  await until(() => document.querySelector('dialog[open]'));
  input(document.querySelector<HTMLTextAreaElement>('#template-review-comment')!, 'Bổ sung thông tin người đề nghị.');
  await wait();
  button('Trả để bổ sung').click();
  await until(() => !document.querySelector('dialog[open]'));
  check(writes.length === 3 && writes[2].body.decision === 'RETURN' && writes[2].body.comment.length > 0, 'Return sends feedback and closes on success');
  button('Thẩm định mẫu').click();
  await until(() => document.querySelector('dialog[open]'));
  const dialog = document.querySelector('dialog')!.getBoundingClientRect();
  check(dialog.left >= 0 && dialog.right <= innerWidth + 1, 'Review fits the viewport');
  check(document.querySelector('.template-review-footer')!.getBoundingClientRect().bottom <= innerHeight + 1, 'Decisions remain reachable');
  return { scenario, reviewed: true, errorsPreserved: true, responsive: true, isolatedPrint: printed };
}
