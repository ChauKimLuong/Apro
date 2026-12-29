import type { Field, Template } from './types';
import { api } from '@/lib/api/client';

export type LeaveDaysConfig = { startFieldKey: string; endFieldKey: string; method: 'WEEKDAYS' };
export const persistedFormFieldTypes = new Set(['TEXT', 'TEXTAREA', 'NUMBER', 'DATE', 'CHECKBOX', 'SELECT']);
export type ApiField = {
  min?: number | null;
  max?: number | null;
  id?: string; key: string; label: string; type: string;
  fullWidth?: boolean | null; isRequired: boolean; options?: string[]; order?: number; sortOrder?: number;
};
type ActiveTemplate = { approvalPath?:string[]; targetOrganizationalUnit?: {id:string; name:string} | null; reviewedAt?:string|null; approvalSteps?:Template['approvalSteps']; workflowReady?: boolean; description?: string; printConfig?: Template["print_config"]; id: string; version: number; code?: string; name: string; leaveDaysConfig?: LeaveDaysConfig | null;
  fields?: ApiField[]; fieldCount?: number; canCreateRequest?: boolean; canSubmitRequest?: boolean;
};

const byName = new Intl.Collator('vi', { numeric: true });

export function hasPublishedVersion(template: Template) {
  return template.status === 'ACTIVE' || template.status === 'INACTIVE';
}

// Compare the entire result set before paging. Unpublished versions have no usage history.
export function compareTemplates(sort: string, ranks?: ReadonlyMap<string, { rank: number }>) {
  return (a: Template, b: Template) => {
    if (ranks && (sort === 'popular' || sort === 'least')) {
      const published = Number(hasPublishedVersion(b)) - Number(hasPublishedVersion(a));
      if (published) return published;
      if (hasPublishedVersion(a)) {
        const difference = (ranks.get(a.id)?.rank ?? 0) - (ranks.get(b.id)?.rank ?? 0);
        if (difference) return sort === 'least' ? difference : -difference;
      }
    }
    const name = byName.compare(a.name, b.name);
    return (sort === 'desc' ? -name : name) || a.id.localeCompare(b.id);
  };
}

export function toField(field: ApiField): Field {
  return {
    id: field.id, key: field.key, label: field.label, type: field.type,
    is_required: field.isRequired, options: field.options ?? [],
    min: field.min ?? undefined, max: field.max ?? undefined,
    full_width: field.fullWidth ?? (field.type === 'TEXTAREA'), sort_order: field.sortOrder ?? field.order,
  };
}

function toTemplate(form: ActiveTemplate): Template {
  return {
    id: form.id, code: form.code ?? '', name: (form.name).toLocaleUpperCase('vi'), version: form.version, status: 'ACTIVE',
    approvalPath:form.approvalPath, targetUnitName:form.targetOrganizationalUnit?.name, targetUnitId:form.targetOrganizationalUnit?.id, reviewedAt:form.reviewedAt,
    approvalSteps:form.approvalSteps, fieldCount:form.fieldCount, print_config:form.printConfig, description: form.description ?? '', can_edit: false, workflow_id: '', workflow_status: form.workflowReady === false ? 'MISSING' : 'ACTIVE', approver_type: '',
    request_count: 0, fields: (form.fields ?? []).map(toField),
    leaveDaysConfig: form.leaveDaysConfig, canSubmitRequest: form.canSubmitRequest,
  };
}

export async function loadActiveTemplates(_path: string, signal?: AbortSignal) {
  const { data } = await api<{ data: ActiveTemplate[] }>('form-templates/active', 'GET', undefined, { signal });
  return data.map(toTemplate);
}

export async function loadActiveTemplate(id: string, signal?: AbortSignal) {
  const { data } = await api<{ data: ActiveTemplate }>('form-templates/active/' + encodeURIComponent(id), 'GET', undefined, { signal });
  return toTemplate(data);
}
