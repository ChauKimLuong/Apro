import type { Field } from '@/features/forms/types';
import type { PrintConfig } from '@/features/documents/types';
import type { Definition } from '@/features/workflows/types';
export const requestStatuses = [
  'DRAFT',
  'PENDING',
  'RETURNED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;
export type RequestStatus = (typeof requestStatuses)[number];
export type Decision = 'APPROVED' | 'REJECTED' | 'RETURNED';
export type TaskStatus = 'PENDING' | Decision | 'CANCELLED';
export type StepStatus = 'BLOCKED' | 'ACTIVE' | 'SKIPPED' | Decision | 'CANCELLED';
export type InstanceStatus = 'RUNNING' | 'BLOCKED' | Decision | 'CANCELLED';
export type DecisionMode = 'ALL' | 'ANY';
export type FormValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Record<string, string | number | boolean | null>[];
export type FormData = Record<string, FormValue>;
export type RequestSummary = {
  dateSummary?: string;
  id: string;
  request_code: string | null;
  currentStep?:string;
  dueAt?:string|null;
  decidedAt?:string|null;
  status: RequestStatus;
  blocked?: boolean;
  form_name: string;
  requester_name: string;
  requester_assignment_id: string;
  unit_id: string;
  unit_name: string;
  approver_name: string | null;
  created_at: string;
  submitted_at: string | null;
};
export type PersonSnapshot = {
  name: string;
  position?: string;
  unit?: string;
  unitId?: string;
  userId?: string;
  assignmentId?: string;
};
export type ApprovalTask = {
  id: string;
  status: TaskStatus;
  step_index: number;
  round: number;
  step_name: string;
  assignee_assignment_id: string;
  delegatedBy?:string;
  delegatedAt?:string|null;
  assignee_snapshot: PersonSnapshot;
  due_at?: string | null;
  comment?: string | null;
  decided_at: string | null;
  occurred_at?: string | null;
};
export type StepRun = {
  id: string;
  step_id: string;
  round: number;
  status: StepStatus;
  condition_result?: {
    conditions?: {
      field: string;
      operator: string;
      actual?: unknown;
      value?: unknown;
      matched: boolean;
    }[];
  } | null;
};
export type Submission = {
  id: string;
  round: number;
  submitted_at: string;
  form_data_snapshot: FormData;
  requester_snapshot: PersonSnapshot;
};
export type RequestLog = {
  id: string;
  event_type: string;
  actor_name: string;
  occurred_at: string;
  details?: { comment?: string; [key: string]: unknown } | null;
};
export type RequestDetail = RequestSummary & {
  revision: number;
  form_template_id?: string;
  taskId?: string;
  requestId?: string;
  submissionRound?: number;
  canEdit?: boolean;
  canSubmit?: boolean;
  canRetryApproval?: boolean;
  canCancel?: boolean;
  canApprove?: boolean;
  canReject?: boolean;
  canRequestRevision?:boolean;
  leaveDaysConfig?: import('@/features/forms/catalog').LeaveDaysConfig | null;
  computedLeaveDays?: number;
  attachments?: import('./api').Attachment[];
  instance: {
    id: string;
    status: InstanceStatus;
    current_round: number;
    workflow_version: number;
    definition: Definition;
    blocked_reason?: string | null;
  } | null;
  steps: StepRun[];
  tasks: ApprovalTask[];
  submissions: Submission[];
  template_snapshot: { version: number; print_config?: PrintConfig };
  form_code: string;
  form_description: string;
  requester_employee_code?: string;
  requester_position: string;
  approver_assignment_id: string | null;
  approver_position: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  workflow_id: string;
  form_data: FormData;
  fields: Field[];
  logs: RequestLog[];
};
// Compatibility name for detail consumers while list endpoints use RequestSummary.
export type RequestItem = RequestDetail;
export type RequestListResponse = {
  items: RequestSummary[];
  total: number;
  page: number;
  pageSize: number;
};
