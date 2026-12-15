import type { Field } from '@/features/forms/types';

export type Selector = {
  type: string;
  level?: number;
  positionId?: string;
  assignmentId?: string;
  fallbackAssignmentId?: string;
  roleId?: string;
  unitId?: string;
};
export type Rule = { field: string; operator: string; value?: unknown };
export type Step = {
  id: string;
  name: string;
  mode: string;
  assignees: Selector[];
  sla?: { minutes: number; remindBeforeMinutes: number; escalationAssignmentId?: string };
  when?: { mode: string; conditions: Rule[] };
};
export type Definition = { schemaVersion: number; steps: Step[] };

export type WorkflowListItem = {
  created_at?: string;
  id: string;
  name: string;
  code: string;
  status: string;
  form_status: string;
  form_template_id: string;
  template_version: number;
  published_version: number | null;
  published_definition: Definition | null;
  draft_definition: Definition | null;
};

export type WorkflowVersion = {
  id: string;
  version: number;
  template_version: number;
  definition: Definition;
  change_note: string | null;
  publisher_name: string | null;
  published_at: string;
};

export type WorkflowDetail = Omit<WorkflowListItem, 'published_version' | 'published_definition'> & {
  fields: Field[];
  draft_revision: number;
  published_version_id: string | null;
  versions: WorkflowVersion[];
};

export type WorkflowSimulation = {
  valid: boolean;
  steps: {
    id: string;
    name: string;
    error: string | null;
    assignees: { name: string; delegatedFrom?: string; delegationWarning?: string }[];
    condition: {
      matched: boolean;
      conditions: (Rule & { matched: boolean; actual?: unknown })[];
    };
  }[];
};

export type DirectoryItem = {
  id: string;
  name: string;
  employeeCode?: string;
  email?: string;
  isPrimary?: boolean;
  full_name?: string;
  position_name?: string;
  unit_name?: string;
};
export type WorkflowDirectory = {
  assignments: DirectoryItem[];
  positions: DirectoryItem[];
  units: DirectoryItem[];
  roles: DirectoryItem[];
};
