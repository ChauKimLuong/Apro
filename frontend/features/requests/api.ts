import type { Actor } from '@/features/auth/types';
import { toField, type ApiField, type LeaveDaysConfig } from '@/features/forms/catalog';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { ApprovalTask, FormData, RequestDetail, RequestListResponse, RequestStatus, RequestSummary, StepRun, Submission } from './types';

export type Attachment = { id: string; fileName: string; sizeBytes: number };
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
    steps: [], tasks: [], submissions: [], logs: [],
    submissionRound: request.currentRound,
  };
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

  const detail = await get<RequestResponse>('/submitted');
  return { ...snapshot(detail.request, actor, true), canCancel: detail.canCancel };
}

export function saveNewRequest(payload: { formTemplateId: string; templateVersion: number; values: FormData }, submit: boolean, files: File[], requestId?: string) {
  const body = submit && requestId ? { ...payload, requestId } : payload;
  if (files.length) throw new Error('Tệp đính kèm chưa khả dụng.');
  return api<RequestResponse>(submit ? 'requests/submit' : 'requests', 'POST', body);
}
