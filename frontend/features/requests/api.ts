import type { Actor } from '@/features/auth/types';
import { toField, type ApiField, type LeaveDaysConfig } from '@/features/forms/catalog';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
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
  template: { id: string; version: number; code?: string; name: string; fields: ApiField[]; leaveDaysConfig?: LeaveDaysConfig | null };
  values: FormData;
  computed?: { leaveDays: number };
};
type RequestRecord = {
  id: string; status: RequestStatus | 'NEEDS_REVISION'; templateVersion: number;
  createdAt?: string; submittedAt?: string | null; decidedAt?: string | null; currentRound?: number;
  draftVersion?: number; formData: FormSnapshot; workflow?: { id: string; version: number };
  requesterName?: string; requesterUnitName?: string; attachments?: Attachment[];
};
type RequestResponse = { request: RequestRecord; canEdit?: boolean; canSubmit?: boolean; canCancel?: boolean };
type Round = { round: number; submittedAt: string; formData: FormSnapshot; attachments?: Attachment[] };
type Assignee = {
  assigneeName: string; assigneePositionName?: string; assigneeUnitName?: string;
  status: ApprovalTask['status'] | 'REVISION_REQUESTED'; decidedAt: string | null; rejectionReason?: string;
};
type ProgressStep = {
  stepIndex: number; name: string; status: string; mode: 'ALL' | 'ANY'; tasks: Assignee[];
};
type Progress = {
  currentRound: number; steps: ProgressStep[]; workflowVersion: number;
  rounds: { round: number; submittedAt: string; steps: ProgressStep[] }[];
};
type InboxRow = {
  taskId: string; requestId: string; templateName: string; requesterName: string;
  requesterUnitName: string; submittedAt: string;
};
type TaskResponse = {
  task: { id: string; status: Assignee['status']; dueAt: string | null; decisionComment: string | null; decidedAt: string | null };
  step: { id: string; stepIndex: number; name: string };
  request: RequestRecord;
  round: number;
  canApprove: boolean;
  canReject: boolean;
};
type OwnRow = Pick<RequestRecord, 'id' | 'status' | 'createdAt' | 'submittedAt'> & { templateName: string };
const normalizeStatus = (status: RequestRecord['status']): RequestStatus =>
  status === 'NEEDS_REVISION' ? 'RETURNED' : status;

function ownSummary(row: OwnRow, actor: Actor): RequestSummary {
  return {
    id: row.id, request_code: null, status: normalizeStatus(row.status), form_name: row.templateName,
    requester_name: actor.fullName, requester_assignment_id: actor.assignmentId,
    unit_id: actor.unitId, unit_name: actor.unitName, approver_name: null,
    created_at: row.createdAt ?? row.submittedAt ?? '', submitted_at: row.submittedAt ?? null,
  };
}

export async function loadRequestRows(inbox: boolean, actor: Actor, signal?: AbortSignal) {
  if (!actor.assignmentId) return [];
  if (inbox) {
    const { data } = await api<{ data: InboxRow[] }>('approval-tasks/inbox', 'GET', undefined, { signal });
    return data.map((row): RequestSummary => ({
      id: row.taskId, request_code: null, status: 'PENDING', form_name: row.templateName,
      requester_name: row.requesterName, requester_assignment_id: '', unit_id: '',
      unit_name: row.requesterUnitName, approver_name: actor.fullName,
      created_at: row.submittedAt, submitted_at: row.submittedAt,
    }));
  }
  const [drafts, submitted] = await Promise.all(['drafts', 'submitted'].map((kind) =>
    api<{ data: OwnRow[] }>('requests/' + kind, 'GET', undefined, { signal })));
  const rows = new Map([...drafts.data, ...submitted.data].map((item) => [item.id, ownSummary(item, actor)]));
  return [...rows.values()].sort((left, right) => right.created_at.localeCompare(left.created_at));
}

export async function loadRequestList(path: string, actor: Actor, signal?: AbortSignal): Promise<RequestListResponse> {
  const query = new URLSearchParams(path.split('?')[1]);
  const rows = await loadRequestRows(query.get('view') === 'inbox', actor, signal);
  const term = (query.get('search') ?? '').toLocaleLowerCase('vi');
  const status = query.get('status');
  const filtered = rows.filter((row) => (!status || row.status === status) &&
    [row.form_name, row.requester_name, row.unit_name].some((value) => value.toLocaleLowerCase('vi').includes(term)));
  const page = Math.max(1, Number(query.get('page')) || 1);
  const pageSize = 10;
  return { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, pageSize };
}

function snapshot(request: RequestRecord, actor: Actor, owned: boolean): RequestDetail {
  const { template, values, computed } = request.formData;
  const summary = ownSummary({ ...request, templateName: template.name }, actor);
  return {
    ...summary, requester_assignment_id: owned ? actor.assignmentId : '',
    requester_name: owned ? actor.fullName : request.requesterName ?? '',
    requester_position: owned ? actor.positionName : '',
    unit_name: owned ? actor.unitName : request.requesterUnitName ?? '',
    id: request.id, revision: request.draftVersion ?? 0, form_template_id: template.id,
    form_code: template.code ?? '', form_description: '', template_snapshot: { version: request.templateVersion },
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
    assignee_snapshot: { name: task.assigneeName, position: task.assigneePositionName, unit: task.assigneeUnitName },
    decided_at: task.decidedAt, comment: task.rejectionReason,
  }));
}

export async function loadOwnRequest(id: string, actor: Actor, signal?: AbortSignal): Promise<RequestDetail> {
  const path = 'requests/' + encodeURIComponent(id);
  const get = <T>(suffix: string) => api<T>(path + suffix, 'GET', undefined, { signal });
  try {
    const draft = await get<RequestResponse>('/draft');
    return { ...snapshot(draft.request, actor, true), canEdit: draft.canEdit, canSubmit: draft.canSubmit, canCancel: draft.canCancel };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
  const [detail, progress] = await Promise.all([get<RequestResponse>('/submitted'), get<Progress>('/progress')]);
  const request = snapshot(detail.request, actor, true);
  const rounds = await Promise.all(progress.rounds.map(({ round }) => get<Round>('/submissions/' + round)));
  const submissions: Submission[] = rounds.map((item) => ({
    id: String(item.round), round: item.round, submitted_at: item.submittedAt,
    form_data_snapshot: item.formData.values,
    requester_snapshot: { name: actor.fullName, position: actor.positionName, unit: actor.unitName },
  }));
  const latest = rounds.find((item) => item.round === progress.currentRound);
  const steps = progress.steps.map((item) => ({
    id: String(item.stepIndex), name: item.name, mode: item.mode, assignees: [],
  }));
  const runs = progress.rounds.flatMap(({ round, steps }) => steps.flatMap((step): StepRun[] => {
    const status = ({ RUNNING: 'ACTIVE', BLOCKED: 'ACTIVE', REVISION_REQUESTED: 'RETURNED' } as Record<string, StepRun['status']>)[step.status] ?? step.status;
    return ['ACTIVE', 'SKIPPED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED'].includes(status)
      ? [{ id: round + '-' + step.stepIndex, step_id: String(step.stepIndex), round, status: status as StepRun['status'] }]
      : [];
  }));
  return {
    ...request, canCancel: detail.canCancel, submissions, steps: runs,
    attachments: latest?.attachments ?? request.attachments,
    tasks: progress.rounds.flatMap(({ round, steps }) => steps.flatMap((step) => progressTasks(round, step))),
    instance: progress.workflowVersion ? {
      id: detail.request.workflow?.id ?? id, current_round: progress.currentRound,
      workflow_version: progress.workflowVersion,
      status: request.status === 'PENDING' ? 'RUNNING' : request.status === 'DRAFT' ? 'BLOCKED' : request.status,
      definition: { schemaVersion: 1, steps },
    } : null,
  };
}

export async function loadTask(id: string, actor: Actor, signal?: AbortSignal) {
  const data = await api<TaskResponse>('approval-tasks/' + encodeURIComponent(id), 'GET', undefined, { signal });
  const { task, step } = data;
  const request = snapshot(data.request, actor, false);
  return {
    ...request, id, taskId: id, requestId: data.request.id, submissionRound: data.round,
    canApprove: data.canApprove, canReject: data.canReject,
    approver_name: actor.fullName, approver_position: actor.positionName, decided_at: task.decidedAt,
    decision_comment: task.decisionComment,
    tasks: [{
      id: task.id, status: task.status === 'REVISION_REQUESTED' ? 'RETURNED' as const : task.status,
      step_index: step.stepIndex, round: data.round, step_name: step.name, assignee_assignment_id: actor.assignmentId,
      assignee_snapshot: { name: actor.fullName, position: actor.positionName, unit: actor.unitName },
      due_at: task.dueAt, decided_at: task.decidedAt, comment: task.decisionComment,
    }],
  } satisfies RequestDetail;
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
