import { normalizeSearchText } from '@/lib/format/search-text';
import type { Actor } from '@/features/auth/types';
import { toField, type ApiField, type LeaveDaysConfig } from '@/features/forms/catalog';
import { api } from '@/lib/api/client';
import type { ApprovalTask, FormData, RequestDetail, RequestListResponse, RequestStatus, RequestSummary, StepRun, Submission } from './types';

export type Attachment = { id: string; fileName: string; sizeBytes: number };

export type RequestAiSuggestions = Record<string, string | number | boolean>;
export type RequestAiFillResult = {
  status: 'draft' | 'needs_clarification' | 'blocked' | 'out_of_scope' | 'no_editable_fields';
  message: string | null;
  suggestions: RequestAiSuggestions;
  missingRequired: string[];
};

export async function suggestRequestValues(
  input: { formTemplateId: string; templateVersion: number; requestId?: string; values: FormData; message: string },
  signal: AbortSignal,
) {
  const { data } = await api<{ data: RequestAiFillResult }>('requests/ai-fill', 'POST', input, { signal });
  return data;
}
type FormSnapshot = {
  requesterSnapshot?: Pick<Actor, 'fullName' | 'employeeCode' | 'unitName' | 'positionName'>;
  template: { description?:string; printConfig?:RequestDetail['template_snapshot']['print_config']; id: string; version: number; code?: string; name: string; fields: ApiField[]; leaveDaysConfig?: LeaveDaysConfig | null };
  values: FormData;
  computed?: { leaveDays: number };
};
type RequestRecord = {
  id: string; status: RequestStatus | 'NEEDS_REVISION'; templateVersion: number;
  createdAt?: string; submittedAt?: string | null; decidedAt?: string | null; currentRound?: number;
  draftVersion?: number; formData: FormSnapshot; workflow?: { id: string; version: number };
  requesterEmployeeCode?: string; requesterPositionName?: string;
  requesterName?: string; requesterUnitName?: string; attachments?: Attachment[];
};
type RequestResponse = { revisionReason?:string|null; request: RequestRecord; canEdit?: boolean; canSubmit?: boolean; canCancel?: boolean };
type Round = { round: number; submittedAt: string; formData: FormSnapshot; attachments?: Attachment[] };
type DelegatedTask = {delegatedBy?:string;delegatedTo?:string;delegatedAt?:string|null;feedback?:string|null};
type Assignee = DelegatedTask & {
  assigneeName: string; assigneePositionName?: string; assigneeUnitName?: string;
  status: ApprovalTask['status'] | 'REVISION_REQUESTED'; decidedAt: string | null; rejectionReason?: string; revisionReason?:string;
};
type ProgressStep = {
  stepIndex: number; name: string; status: string; blockedReason?: string | null; mode: 'ALL' | 'ANY'; tasks: Assignee[];
};
type Progress = {
  currentRound: number; steps: ProgressStep[]; workflowVersion: number;
  rounds: { round: number; submittedAt: string; steps: ProgressStep[] }[];
};
type InboxRow = { delegatedBy?:string; stepName?:string; dueAt?:string|null;
  status?: Assignee['status']; decidedAt?: string | null;
  taskId: string; requestId: string; templateName: string; requesterName: string;
  requesterUnitName: string; submittedAt: string;
};
type TaskResponse = {
  task: DelegatedTask & { id: string; status: Assignee['status']; dueAt: string | null; decisionComment: string | null; decidedAt: string | null };
  step: { id: string; stepIndex: number; name: string };
  request: RequestRecord;
  round: number;
  canApprove: boolean;
  canReject: boolean; canRequestRevision?:boolean;
};
type OwnRow = Pick<RequestRecord, 'id' | 'status' | 'createdAt' | 'submittedAt' | 'decidedAt'> & { templateName: string; dateSummary?:string; currentStep?:string; approvers?:string[] };
const normalizeStatus = (status: RequestRecord['status']): RequestStatus =>
  status === 'NEEDS_REVISION' ? 'RETURNED' : status;

export const requestReference=(id:string)=>'YC-'+id.slice(0,8).toUpperCase();
function ownSummary(row: OwnRow, actor: Actor): RequestSummary {
  return {
    id: row.id, request_code: row.status==='DRAFT' ? null : requestReference(row.id), status: normalizeStatus(row.status), form_name: (row.templateName).toLocaleUpperCase('vi'),
    currentStep: row.currentStep, dateSummary: row.dateSummary,
    blocked: row.status === 'PENDING' && row.approvers?.length === 0,
    requester_name: actor.fullName, requester_assignment_id: actor.assignmentId,
    unit_id: actor.unitId, unit_name: actor.unitName, approver_name: row.approvers?.join(', ') || null,
    decidedAt:row.decidedAt, created_at: row.createdAt ?? row.submittedAt ?? '', submitted_at: row.submittedAt ?? null,
  };
}

export async function loadRequestRows(inbox: boolean, actor: Actor, signal?: AbortSignal, handled = false) {
  if (!actor.assignmentId) return [];
  if (inbox) {
    const { data } = await api<{ data: InboxRow[] }>(handled ? 'approval-tasks/handled' : 'approval-tasks/inbox', 'GET', undefined, { signal });
    return data.map((row): RequestSummary => ({
      id: row.taskId, request_code: requestReference(row.requestId),currentStep:row.delegatedBy?row.stepName+' · '+row.delegatedBy+' ủy quyền':row.stepName,dueAt:row.dueAt,
      status: row.status === 'REVISION_REQUESTED' ? 'RETURNED' : row.status ?? 'PENDING', decidedAt: row.decidedAt,
      form_name: (row.templateName).toLocaleUpperCase('vi'),
      requester_name: row.requesterName, requester_assignment_id: '', unit_id: '',
      unit_name: row.requesterUnitName, approver_name: actor.fullName,
      created_at: row.submittedAt, submitted_at: row.submittedAt,
    }));
  }
  const [drafts, submitted] = await Promise.all(['drafts?includeCancelled=true', 'submitted'].map((kind) =>
    api<{ data: OwnRow[] }>('requests/' + kind, 'GET', undefined, { signal })));
  const rows = new Map([...drafts.data, ...submitted.data].map((item) => [item.id, ownSummary(item, actor)]));
  return [...rows.values()].sort((left, right) => right.created_at.localeCompare(left.created_at));
}

export function displayStatus(row: Pick<RequestSummary, 'blocked' | 'status'>) {
  return row.blocked ? 'BLOCKED' : row.status;
}

export async function loadRequestList(path: string, actor: Actor, signal?: AbortSignal): Promise<RequestListResponse> {
  const query = new URLSearchParams(path.split('?')[1]);
  const view = query.get('view');
  const rows = await loadRequestRows(view === 'inbox' || view === 'handled', actor, signal, view === 'handled');
  const term = normalizeSearchText(query.get('search') ?? '');
  const status = query.get('status');
  const filtered = rows.filter((row) => (!status || displayStatus(row) === status) &&
    [row.form_name, row.dateSummary ?? '', row.requester_name, row.unit_name, row.request_code ?? '',row.currentStep ?? ''].some((value) => normalizeSearchText(value).includes(term)));
  const page = Math.max(1, Number(query.get('page')) || 1);
  const pageSize = 10;
  return { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, pageSize };
}

function snapshot(request: RequestRecord, actor: Actor, owned: boolean): RequestDetail {
  const { template, values, computed, requesterSnapshot: profile } = request.formData;
  const summary = ownSummary({ ...request, templateName: template.name }, actor);
  return {
    ...summary, requester_assignment_id: owned ? actor.assignmentId : '',
    requester_name: profile?.fullName ?? (owned ? actor.fullName : request.requesterName ?? ''),
    requester_employee_code: profile?.employeeCode ?? (owned ? actor.employeeCode : request.requesterEmployeeCode),
    requester_position: profile?.positionName ?? (owned ? actor.positionName : request.requesterPositionName ?? ''),
    unit_name: profile?.unitName ?? (owned ? actor.unitName : request.requesterUnitName ?? ''),
    id: request.id, revision: request.draftVersion ?? 0, form_template_id: template.id,
    form_code: template.code ?? '', form_description: template.description ?? '', template_snapshot: { version: request.templateVersion,print_config:template.printConfig },
    approver_assignment_id: null, approver_position: null, workflow_id: request.workflow?.id ?? '',
    form_data: values, fields: template.fields.map(toField),
    leaveDaysConfig: template.leaveDaysConfig, computedLeaveDays: computed?.leaveDays,
    decided_at: request.decidedAt ?? null, decision_comment: null, instance: null,
    steps: [], tasks: [], submissions: [], logs: [], attachments: request.attachments ?? [],
    submissionRound: request.currentRound,
  };
}

function progressTasks(round: number, step: ProgressStep): ApprovalTask[] {
  return step.tasks.map((task, index) => ({
    id: [round, step.stepIndex, index].join('-'),
    status: task.status === 'REVISION_REQUESTED' ? 'RETURNED' : task.status,
    step_index: step.stepIndex, round, step_name: step.name, assignee_assignment_id: '',
    delegatedBy:task.delegatedBy, delegatedAt:task.delegatedAt,
    assignee_snapshot: { name: task.delegatedTo??task.assigneeName, position: task.assigneePositionName, unit: task.assigneeUnitName },
    decided_at: task.decidedAt, comment: task.feedback ?? task.revisionReason ?? task.rejectionReason,
  }));
}

export async function loadOwnRequest(id: string, actor: Actor, signal?: AbortSignal): Promise<RequestDetail> {
  const path = 'requests/' + encodeURIComponent(id);
  const get = <T>(suffix: string) => api<T>(path + suffix, 'GET', undefined, { signal });
  const detail = await get<RequestResponse>('/detail');
  if (detail.request.status === 'DRAFT' ||
      (detail.request.status === 'CANCELLED' && !detail.request.submittedAt)) {
    return { ...snapshot(detail.request, actor, true), canEdit: detail.canEdit, canSubmit: detail.canSubmit, canCancel: detail.canCancel };
  }
  // A returned request has both editable values and immutable submission rounds.
  const progress = await get<Progress>('/progress');
  const request = snapshot(detail.request, actor, true);
  const rounds = await Promise.all(progress.rounds.map(({ round }) => get<Round>('/submissions/' + round)));
  const submissions: Submission[] = rounds.map((item) => ({
    id: String(item.round), round: item.round, submitted_at: item.submittedAt,
    form_data_snapshot: item.formData.values,
    requester_snapshot: {
      name: item.formData.requesterSnapshot?.fullName ?? actor.fullName,
      position: item.formData.requesterSnapshot?.positionName ?? actor.positionName,
      unit: item.formData.requesterSnapshot?.unitName ?? actor.unitName,
    },
  }));
  const latest = rounds.find((item) => item.round === progress.currentRound);
  const steps = progress.steps.map((item) => ({
    id: String(item.stepIndex), name: item.name, mode: item.mode, assignees: [],
  }));
  const runs = progress.rounds.flatMap(({ round, steps }) => steps.flatMap((step): StepRun[] => {
    const status = ({ RUNNING: 'ACTIVE', REVISION_REQUESTED: 'RETURNED' } as Record<string, StepRun['status']>)[step.status] ?? step.status;
    return ['BLOCKED', 'ACTIVE', 'SKIPPED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED'].includes(status)
      ? [{ id: round + '-' + step.stepIndex, step_id: String(step.stepIndex), round, status: status as StepRun['status'] }]
      : [];
  }));
  const tasks=progress.rounds.flatMap(({ round, steps }) => steps.flatMap((step) => progressTasks(round, step)));
  const blockedStep = progress.steps.find(step => step.status === 'BLOCKED');
  const blocked = request.status === 'PENDING' && (!progress.steps.length || !!blockedStep);
  const reason = !progress.steps.length
    ? 'Đơn đã gửi nhưng chưa có bước xử lý.'
    : blockedStep?.blockedReason === 'NO_ELIGIBLE_APPROVER'
      ? 'Bước “' + blockedStep.name + '” chưa có đủ người duyệt phù hợp.'
      : 'Bước duyệt đang bị tạm dừng.';
  const instanceStatus = () => {
    if (blocked) return 'BLOCKED';
    if (request.status === 'PENDING') return 'RUNNING';
    if (request.status === 'DRAFT') return 'BLOCKED';
    return request.status;
  };
  return {
    canRetryApproval: blocked && !!progress.workflowVersion,
    ...request, blocked, canCancel: detail.canCancel, canEdit: detail.canEdit, canSubmit: detail.canSubmit,
    submitted_at: request.submitted_at ?? latest?.submittedAt ?? null,
    decision_comment: detail.revisionReason ?? null, submissions, steps: runs,
    approver_name:tasks.filter(t=>t.round===progress.currentRound && (request.status!=='PENDING' || t.status==='PENDING')).map(t=>t.assignee_snapshot.name).join(', ') || null,
    logs:activity(submissions,tasks),
    attachments: detail.request.status === 'NEEDS_REVISION' ? request.attachments : latest?.attachments ?? request.attachments,
    tasks,
    instance: progress.workflowVersion ? {
      id: detail.request.workflow?.id ?? id, current_round: progress.currentRound,
      workflow_version: progress.workflowVersion,
      status: instanceStatus(),
      blocked_reason: blocked ? reason : null,
      definition: { schemaVersion: 1, steps },
    } : null,
  };
}

function activity(submissions:Submission[],tasks:ApprovalTask[]):RequestDetail['logs'] {
  return [
    ...submissions.map(s=>({id:'submit-'+s.id,event_type:s.round===1?'REQUEST_SUBMITTED':'REQUEST_RESUBMITTED',actor_name:s.requester_snapshot.name,occurred_at:s.submitted_at})),
    ...tasks.flatMap(t=>t.delegatedAt && t.delegatedBy ? [{id:'transfer-'+t.id,event_type:'TASK_TRANSFERRED',actor_name:t.delegatedBy+' → '+t.assignee_snapshot.name,occurred_at:t.delegatedAt}] : []),
    ...tasks.flatMap(t=>t.decided_at ? [{id:t.id,event_type:'TASK_'+t.status,actor_name:t.assignee_snapshot.name+(t.delegatedBy?' · Theo ủy quyền của '+t.delegatedBy:''),occurred_at:t.decided_at,details:{comment:t.comment ?? undefined}}] : []),
  ].sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at));
}

export async function loadTask(id: string, actor: Actor, signal?: AbortSignal) {
  const data = await api<TaskResponse>('approval-tasks/' + encodeURIComponent(id), 'GET', undefined, { signal });
  const { task, step } = data;
  const request = snapshot(data.request, actor, false);
  const submissions:Submission[]=request.submitted_at ? [{
    id:String(data.round),round:data.round,submitted_at:request.submitted_at,form_data_snapshot:request.form_data,
    requester_snapshot:{name:request.requester_name,unit:request.unit_name}
  }] : [];
  const detail:RequestDetail={
    ...request, submissions, canRequestRevision:data.canRequestRevision, id, taskId: id, requestId: data.request.id, submissionRound: data.round,
    canApprove: data.canApprove, canReject: data.canReject,
    approver_name: actor.fullName, approver_position: actor.positionName, decided_at: task.decidedAt,
    decision_comment: task.feedback ?? task.decisionComment,
    tasks: [{
      id: task.id, status: task.status === 'REVISION_REQUESTED' ? 'RETURNED' as const : task.status,
      step_index: step.stepIndex, round: data.round, step_name: step.name, assignee_assignment_id: actor.assignmentId,
      delegatedBy:task.delegatedBy,delegatedAt:task.delegatedAt,
      assignee_snapshot: { name: task.delegatedTo??actor.fullName, position: actor.positionName, unit: actor.unitName },
      due_at: task.dueAt, decided_at: task.decidedAt, comment: task.feedback ?? task.decisionComment,
    }],
  };
  return {...detail,logs:activity(submissions,detail.tasks)};
}

export function multipart(payload: object, files: File[]) {
  const form = new FormData();
  form.set('payload', JSON.stringify(payload));
  for (const file of files) form.append('files', file);
  return form;
}

export function saveNewRequest(payload: { formTemplateId: string; templateVersion: number; values: FormData }, submit: boolean, files: File[], requestId?: string) {
  const body = submit && requestId ? { ...payload, requestId } : payload;
  const path = files.length
    ? (submit ? 'requests/submit-with-attachments' : 'requests/drafts-with-attachments')
    : (submit ? 'requests/submit' : 'requests');
  return api<RequestResponse>(path, 'POST', files.length ? multipart(body, files) : body);
}
