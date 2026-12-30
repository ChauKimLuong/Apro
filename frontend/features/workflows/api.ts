import type { Actor } from '@/features/auth/types';
import { loadFormLibrary } from '@/features/forms/api';
import type { Chart } from '@/features/organization/api';
import { can } from '@/features/permissions/can';
import { toField } from '@/features/forms/catalog';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Definition, Selector, Step, WorkflowDetail, WorkflowDirectory, WorkflowListItem } from './types';

type Row = { steps?: ApiStep[]; id: string; version: number; templateVersion: number; status: string; createdAt: string; templateRevision: { name: string } };
type ApiStep = {
  id: string; name: string; mode: string; approverRules: Selector[];
  slaMinutes?: number; remindBeforeMinutes?: number; escalationAssignmentId?: string;
  conditionMode: string; conditions?: { fieldKey: string; operator: string; value: unknown }[];
};
type Detail = Omit<Row, 'templateRevision'> & {
  formTemplateId: string;
  steps: ApiStep[];
  templateRevision: {
    name: string; fields: Parameters<typeof toField>[0][];
    template: { code: string; status: string; version: number };
    leaveDaysConfig?: object;
  };
};

function rowFor(row: Row, template: { id: string; code: string; status: string }): WorkflowListItem {
  return {
    id: row.id, created_at:row.createdAt, code: template.code, name: (row.templateRevision.name).toLocaleUpperCase('vi'), status: row.status,
    form_status: template.status, form_template_id: template.id, template_version: row.templateVersion,
    published_version: row.status === 'DRAFT' ? null : row.version,
    draft_definition: row.status === 'DRAFT' ? { schemaVersion:1,steps:row.steps?.map(toStep) ?? [] } : null,
    published_definition: row.status !== 'DRAFT' && row.steps ? { schemaVersion:1,steps:row.steps.map(toStep) } : null,
  };
}

export async function loadWorkflows(actor: Actor, signal?: AbortSignal) {
  const templates = new Map((await loadFormLibrary(actor, signal))
    .filter((form) => ['ACTIVE', 'INACTIVE'].includes(form.status)).map((form) => [form.id, form]));
  const groups = await Promise.all([...templates.values()].map(async (template) => {
    try {
      const { data } = await api<{ data: Row[] }>(
        'workflows?' + new URLSearchParams({ formTemplateId: template.id }), 'GET', undefined, { signal },
      );
      const rows = data.map((row) => rowFor(row, template));
      if (template.status === 'ACTIVE' && can(actor, 'WORKFLOW_UPDATE') && !data.some((row) => row.templateVersion === template.version)) {
        rows.unshift(rowFor({
          id: 'new:' + template.id, version: 0, templateVersion: template.version, status: 'DRAFT',
          createdAt: '', templateRevision: { name: template.name },
        }, template));
      }
      return rows;
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) return [];
      throw error;
    }
  }));
  return groups.flat();
}

const toStep = (step: ApiStep): Step => ({
  id: step.id, name: step.name, mode: step.mode, assignees: step.approverRules,
  sla: step.slaMinutes ? {
    minutes: step.slaMinutes, remindBeforeMinutes: step.remindBeforeMinutes ?? 0,
    escalationAssignmentId: step.escalationAssignmentId ?? undefined,
  } : undefined,
  when: step.conditions?.length ? {
    mode: step.conditionMode, conditions: step.conditions.map(({ fieldKey, ...condition }) => ({ field: fieldKey, ...condition })),
  } : undefined,
});

export async function loadWorkflow(id: string): Promise<WorkflowDetail> {
  const { data } = await api<{ data: Detail }>('workflows/' + id);
  const template = data.templateRevision.template;
  const definition = { schemaVersion: 1, steps: data.steps.map(toStep) };
  const versions = data.status === 'DRAFT' ? [] : [{
    id: data.id, version: data.version, template_version: data.templateVersion, definition,
    published_at: data.createdAt, publisher_name: null, change_note: null,
  }];
  const fields = data.templateRevision.fields.map(toField);
  if (data.templateRevision.leaveDaysConfig) fields.push({
    key: '@leaveDays', label: 'Số ngày nghỉ', type: 'NUMBER', options: [], is_required: false, full_width: false,
  });
  return {
    ...rowFor(data, { ...template, id: data.formTemplateId }),
    fields, draft_revision: data.version, draft_definition: data.status === 'DRAFT' ? definition : null,
    published_version_id: versions[0]?.id ?? null, versions,
  };
}

export async function createWorkflow(row: WorkflowListItem) {
  const { data } = await api<{ data: { id: string } }>('workflows', 'POST', {
    formTemplateId: row.form_template_id, templateVersion: row.template_version,
  });
  return loadWorkflow(data.id);
}

export async function copyWorkflow(id: string) {
  const { data } = await api<{ data: { id: string } }>('workflows/' + id + '/drafts', 'POST');
  return loadWorkflow(data.id);
}

function stepPayload(step: Step) {
  return {
    name: step.name, mode: step.mode,
    approverRules: step.assignees.map((rule) => {
      const { type, assignmentId, positionId, level, roleId } = rule;
      if (type === 'DIRECT_MANAGER' && rule.fallbackAssignmentId)
        return { type, fallbackAssignmentId: rule.fallbackAssignmentId };
      if (type === 'ASSIGNMENT') return { type, assignmentId };
      if (type === 'POSITION') return { type, positionId };
      if (type === 'MANAGER_LEVEL') return { type, level };
      if (type === 'ROLE') return { type, roleId };
      return { type };
    }),
    sla: step.sla ? {
      slaMinutes: step.sla.minutes, remindBeforeMinutes: step.sla.remindBeforeMinutes || null,
      escalationAssignmentId: step.sla.escalationAssignmentId || null,
    } : null,
  };
}

export async function saveWorkflow(current: WorkflowDetail, definition: Definition) {
  const path = 'workflows/' + current.id + '/steps';
  const initial = current.draft_definition?.steps ?? [];
  const stored = new Map(initial.map((step) => [step.id, step]));
  const order = initial.map((step) => step.id);
  const selected = new Set(definition.steps.map((step) => step.id));
  const nextIds: string[] = [];
  const changes: {id:string; step:Step}[] = [];
  for (const step of definition.steps) {
    const previous = stored.get(step.id);
    const payload = stepPayload(step);
    let id = step.id;
    if (!previous) {
      const { data } = await api<{ data: { id: string } }>(path, 'POST', payload);
      id = data.id;
      order.push(id);
    } else if (JSON.stringify(payload) !== JSON.stringify(stepPayload(previous))) {
      await api(path + '/' + id, 'PATCH', payload);
    }
    if (JSON.stringify(step.when) !== JSON.stringify(previous?.when)) changes.push({ id, step });
    nextIds.push(id);
  }
  // Clear conditions before promoting a step. Apply new conditions only after
  // the final first step is in place, including when the old first step is removed.
  for (const {id,step} of changes) {
    if (!step.when) await api(path+'/'+id+'/conditions','PUT',{conditionMode:'ALL',conditions:null});
  }
  const removed = order.filter(id=>stored.has(id) && !selected.has(id));
  const ordered = [...nextIds, ...removed];
  if (ordered.some((id,index)=>id!==order[index])) {
    await api(path+'/order','PATCH',{expectedStepIds:order,stepIds:ordered});
  }
  for (const id of removed.reverse()) await api(path+'/'+id,'DELETE');
  for (const {id,step} of changes) {
    if (!step.when) continue;
    await api(path+'/'+id+'/conditions','PUT',{
      conditionMode:step.when.mode,
      conditions:step.when.conditions.map(({field,...condition})=>({fieldKey:field,...condition})),
    });
  }
  return loadWorkflow(current.id);
}

export async function loadWorkflowDirectory(path: string, signal: AbortSignal): Promise<WorkflowDirectory> {
  const read = async <T>(endpoint: string): Promise<T[]> => {
    try {
      return (await api<{ data: T[] }>(endpoint, 'GET', undefined, { signal })).data;
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) return [];
      throw error;
    }
  };
  const includePeople = path.endsWith('/people');
  const [units, positions, roles, chart, employees] = await Promise.all([
    read<WorkflowDirectory['units'][number] & { parentId?: string | null }>('organization/units'),
    read<WorkflowDirectory['positions'][number]>('organization/positions'),
    read<WorkflowDirectory['roles'][number]>('workflows/role-options'),
    includePeople ? read<Chart>('organization/chart') : [],
    includePeople ? read<{ id: string; email: string }>('employees') : [],
  ]);
  const emailById=new Map(employees.map(person=>[person.id,person.email]));
  const memberAssignments = (unit: Chart) =>
    unit.members.flatMap((member) => member.assignments.map((assignment) => ({
    id: assignment.id, employeeCode: member.employeeCode, email:emailById.get(member.employeeId), isPrimary: assignment.isPrimary, name: member.fullName, full_name: member.fullName,
    position_name: assignment.position.name, unit_name: unit.name,
  })));
  const flatten = (units: Chart[]): WorkflowDirectory['assignments'] =>
    units.flatMap((unit) => [
      ...memberAssignments(unit),
      ...flatten(unit.children),
    ]);
  return {
    units: units.map((unit) => ({ ...unit, parent_id: unit.parentId })),
    positions,
    roles,
    assignments: flatten(chart),
  };
}
