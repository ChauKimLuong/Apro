import type { PrintConfig } from '@/features/documents/types';

export type TableColumn = {
  key: string;
  label: string;
  type: 'TEXT' | 'NUMBER' | 'DATE';
  width?: number;
};
export type Field = {
  id?: string;
  key: string;
  label: string;
  type: string;
  is_required: boolean;
  full_width: boolean;
  options: string[];
  columns?: TableColumn[];
  sort_order?: number;
};
export type Template = {
  fieldCount?: number;
  print_config?: PrintConfig;
  leaveDaysConfig?: import('./catalog').LeaveDaysConfig | null;
  canSubmitRequest?: boolean;
  canReview?: boolean;
  canPublish?: boolean;
  targetUnitId?: string;
  targetUnitName?: string;
  workingDraft?: { version: number; status: string; isOwner: boolean } | null;
  version: number;
  can_edit: boolean;
  reviewer_name?: string;
  id: string;
  code: string;
  name: string;
  description: string;
  status: string;
  approvalSteps?: {name:string;conditional:boolean}[];
  workflow_id: string;
  workflow_status: string;
  approver_type: string;
  target_position_id?: string;
  target_position_name?: string;
  created_by_assignment_id?: string;
  creator_name?: string;
  reviewer_assignment_id?: string;
  submitted_at?: string;
  reviewed_at?: string;
  review_comment?: string;
  request_count: number;
  fields: Field[];
  review_events?: {
    id: string;
    event_type: string;
    comment?: string | null;
    occurred_at: string;
    actor_name: string;
  }[];
};
