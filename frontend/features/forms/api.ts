import type { Actor } from '@/features/auth/types';
import { can } from '@/features/permissions/can';
import { loadActiveTemplate, loadActiveTemplates, persistedFormFieldTypes, toField, type ApiField, type LeaveDaysConfig } from './catalog';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Field, Template } from './types';

type FormRecord = { approvalPath?:string[]; workflowReady?: boolean; description?: string; printConfig?: Template["print_config"]; fieldCount?:number;
  id: string; code: string; name: string; version: number; status?: string;
  fields?: Parameters<typeof toField>[0][]; submittedAt?: string; reviewedAt?: string;
  reviewComment?: string; canPublish?: boolean; leaveDaysConfig?: LeaveDaysConfig | null;
  targetOrganizationalUnit?: { id: string; name: string };
  workingDraft?: { version: number; status: string; isOwner: boolean } | null;
};

export type AiFormDraft = {
  name: string;
  fields: Pick<ApiField, 'key' | 'label' | 'type' | 'isRequired' | 'options'>[];
};

type AiFormDraftResult =
  | { status: 'draft'; draft: AiFormDraft; notes: string[] }
  | { status: 'needs_clarification' | 'out_of_scope' | 'blocked'; message: string };

export async function generateAiFormDraft(
  input: { message: string; previousMessage?: string; currentDraft?: AiFormDraft },
  signal: AbortSignal,
) {
  const { data } = await api<{ data: AiFormDraftResult }>(
    'form-templates/ai-draft', 'POST', input, { signal },
  );
  return data;
}

function toTemplate(record: FormRecord, access?: { edit?: boolean; review?: boolean }): Template {
  const status = record.status === 'APPROVED' ? 'ACTIVE' : record.status === 'SUBMITTED' ? 'PENDING_REVIEW' : record.status ?? 'ACTIVE';
  return {
    id: record.id, name: (record.name).toLocaleUpperCase('vi'), code: record.code, version: record.version, status,
    can_edit: !!access?.edit, fieldCount:record.fieldCount, description:record.description ?? '', print_config:record.printConfig, fields: (record.fields ?? []).map(toField),
    workflow_id: '', workflow_status: record.workflowReady === false ? 'MISSING' : 'ACTIVE', approver_type: '', request_count: 0,
    approvalPath:record.approvalPath, submitted_at: record.submittedAt, reviewed_at: record.reviewedAt, review_comment: record.reviewComment,
    canReview: access?.review, canPublish: record.canPublish, workingDraft: record.workingDraft,
    targetUnitId: record.targetOrganizationalUnit?.id, targetUnitName: record.targetOrganizationalUnit?.name, leaveDaysConfig: record.leaveDaysConfig,
  };
}

type LibraryUsage = {
  showCounts: boolean;
  items: { id: string; rank: number; uses?: number }[];
};

export async function loadLibraryUsage(actor: Actor, signal: AbortSignal) {
  if (!actor.assignmentId) return null;
  const { data } = await api<{ data: LibraryUsage }>('form-templates/library-usage', 'GET', undefined, { signal });
  return data;
}

export async function loadFormLibrary(actor: Actor, signal?: AbortSignal) {
  if (!actor.assignmentId) return [];
  const get = (path: string) => api<{ data: FormRecord[] }>('form-templates/' + path, 'GET', undefined, { signal }).then(({ data }) => data);
  const [active, managed, drafts, reviews] = await Promise.all([
    loadActiveTemplates('active', signal),
    can(actor, 'FORM_MANAGE') ? get('manage') : [],
    can(actor, 'FORM_CREATE') || can(actor, 'FORM_UPDATE') ? get('drafts') : [],
    can(actor, 'FORM_REVIEW') ? get('review-queue') : [],
  ]);
  const rows = new Map(active.map((form) => [form.id, form]));
  for (const form of managed) rows.set(form.id, toTemplate(form, { edit: can(actor, 'FORM_UPDATE') }));
  for (const form of drafts) rows.set(form.id, toTemplate(form, { edit: true }));
  for (const form of reviews) {
    const review = toTemplate({ ...form, status: 'PENDING_REVIEW' }, { review: true });
    if (rows.has(form.id)) rows.set(form.id + ':review', review);
    else rows.set(form.id, review);
  }
  return [...rows.values()];
}

export async function loadFormDetails(template: Template) {
  if (template.status === 'ACTIVE' && !template.can_edit) {
    return { ...template, ...await loadActiveTemplate(template.id) };
  }
  const subpath = template.status === 'PENDING_REVIEW' ? 'review-queue/' + template.id
    : ['DRAFT', 'RETURNED'].includes(template.status) ? 'drafts/' + template.id
      : 'manage/' + template.id + '/revisions/' + template.version;
  const { data } = await api<{ data: FormRecord }>('form-templates/' + subpath);
  const events = template.can_edit && ['ACTIVE', 'INACTIVE'].includes(template.status)
    ? (await api<{ data: { events: { id: string; eventType: string; occurredAt: string; actorName: string; comment: string | null }[] } }>('form-templates/manage/' + template.id + '/history')).data.events
    : [];
  return {
    review_events: events.map((event) => ({ id: event.id, event_type: event.eventType, occurred_at: event.occurredAt, actor_name: event.actorName, comment: event.comment })),
    ...template,
    name: (data.name ?? template.name).toLocaleUpperCase('vi'), description:data.description ?? '', print_config:data.printConfig,
    fields: (data.fields ?? []).map(toField),
    canPublish: data.canPublish,
    leaveDaysConfig: data.leaveDaysConfig,
    targetUnitId: data.targetOrganizationalUnit?.id ?? template.targetUnitId,
  };
}

export async function loadEditableFormDetails(template: Template) {
  if (template.workingDraft?.isOwner) {
    const { id, code } = template;
    const { data } = await api<{ data: FormRecord }>('form-templates/manage/' + id + '/working-draft');
    return { ...template, ...toTemplate({ ...data, id, code }, { edit: true }), workingDraft: template.workingDraft };
  }
  return loadFormDetails(template);
}

export async function loadEditableForm(id: string, actor: Actor) {
  const template = (await loadFormLibrary(actor)).find((item) => item.id === id && item.can_edit);
  if (!template) throw new ApiError('Không tìm thấy bản mẫu có thể chỉnh sửa.', 404);
  return loadEditableFormDetails(template);
}

export async function loadTargetUnits(_path: string, signal?: AbortSignal) {
  const { data } = await api<{ data: { id: string; name: string }[] }>('form-templates/target-units', 'GET', undefined, { signal });
  return data;
}

export async function saveForm(input: {
  existing?: Template; description?:string; printConfig?:Template["print_config"]; name: string; code: string; fields: Field[]; targetUnitId?: string;
}) {
  const { existing, name, code, fields, targetUnitId } = input;
  const unsupported = fields.find((field) => !persistedFormFieldTypes.has(field.type));
  if (unsupported) throw new Error('Apro chưa hỗ trợ kiểu dữ liệu của trường “' + unsupported.label + '”.');
  const payload = { name, description:input.description, printConfig:input.printConfig, fields: fields.map((field) => ({
    key: field.key, label: field.label, type: field.type, isRequired: field.is_required, fullWidth:field.full_width,
    ...(field.type === 'SELECT' ? { options: field.options } : {}),
    ...(field.type === 'NUMBER' ? { min: field.min, max: field.max } : {}),
  })) };
  const target = targetUnitId ? { targetOrganizationalUnitId: targetUnitId } : {};
  if (!existing) return api('form-templates', 'POST', { ...payload, ...target, code });
  const path = 'form-templates/manage/' + existing.id + '/working-draft';
  if (existing.workingDraft || ['ACTIVE', 'INACTIVE'].includes(existing.status)) {
    const { data } = existing.workingDraft
      ? { data: existing.workingDraft }
      : await api<{ data: { version: number } }>(path, 'POST', { expectedBaseVersion: existing.version });
    return api(path, 'PUT', { ...payload, expectedVersion: data.version });
  }
  return api('form-templates/drafts/' + existing.id, 'PUT', { ...payload, ...target, expectedVersion: existing.version });
}

export function submitTemplate(template: Template, publish: boolean) {
  const path = template.workingDraft?.isOwner
    ? 'manage/' + template.id + '/working-draft'
    : 'drafts/' + template.id;
  return api('form-templates/' + path + (publish ? '/publish' : '/submit'), 'POST', {
    expectedVersion: template.workingDraft?.version ?? template.version,
  });
}
