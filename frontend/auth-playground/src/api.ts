type AuthEndpoint =
  | '/auth/login'
  | '/auth/me'
  | '/auth/logout'
  | '/auth/password'
  | '/auth/forgot-password'
  | '/auth/reset-password';

export type Payload = Record<string, string>;
export type Account = {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword?: true;
};
export type FormFieldType =
  | 'TEXT'
  | 'TEXTAREA'
  | 'NUMBER'
  | 'DATE'
  | 'CHECKBOX'
  | 'SELECT';

export type FormTemplateTargetUnit = Pick<OrganizationUnit, 'id' | 'name' | 'type'>;

export type LeaveDaysConfig = { startFieldKey: string; endFieldKey: string; method: 'WEEKDAYS' };

export type CreateFormTemplateInput = {
  leaveDaysConfig?: LeaveDaysConfig | null;
  code: string;
  name: string;
  targetOrganizationalUnitId?: string;
  fields: Array<{
    key: string;
    label: string;
    type: FormFieldType;
    isRequired: boolean;
    options?: string[];
  }>;
};

export type CreateFormTemplateResult = {
  message: string;
  data: {
    id: string;
    code: string;
    name: string;
    status: 'DRAFT';
    version: number;
    targetOrganizationalUnit: FormTemplateTargetUnit;
    fields: Array<{ id: string }>;
  };
};

export type FormTemplateDraftSummary = {
  id: string;
  code: string;
  name: string;
  status: 'DRAFT' | 'RETURNED';
  version: number;
  createdAt: string;
  fieldCount: number;
  targetOrganizationalUnit: FormTemplateTargetUnit;
};

export type FormTemplateDraftDetail = FormTemplateDraftSummary & {
  canPublish: boolean;
  leaveDaysConfig?: LeaveDaysConfig | null;
  reviewComment?: string | null;
  fields: Array<{
    id: string;
    key: string;
    label: string;
    type: FormFieldType;
    isRequired: boolean;
    sortOrder: number;
    options: string[];
  }>;
};

export type PresetField = CreateFormTemplateInput['fields'][number];

export type TemplatePreset = {
  code: string;
  name: string;
  description: string;
  fields: PresetField[];
};

export type FormTemplatePresets = {
  fieldPalette: PresetField[];
  starterTemplates: TemplatePreset[];
};

export type ProvisioningOption = { id: string; name: string };
export type OrganizationUnitStatus = 'ACTIVE' | 'INACTIVE';
export type OrganizationPositionStatus = OrganizationUnitStatus | 'LOCKED';
export type OrganizationUnit = ProvisioningOption & {
  type: 'COMPANY' | 'DIVISION' | 'DEPARTMENT' | 'TEAM';
  status: OrganizationUnitStatus;
  parentId: string | null;
};
export type OrganizationChartUnit = OrganizationUnit & {
  members: Array<{
    employeeId: string;
    fullName: string;
    assignments: Array<{
      id: string;
      type: 'OFFICIAL' | 'CONCURRENT' | 'TEMPORARY';
      isPrimary: boolean;
      position: { name: string };
    }>;
  }>;
  children: OrganizationChartUnit[];
};
export type OrganizationPosition = ProvisioningOption & {
  type: 'STAFF' | 'LEADER' | 'MANAGER' | 'EXECUTIVE';
  status: OrganizationPositionStatus;
};
export type ProvisioningOptions = {
  organizationalUnits: ProvisioningOption[];
  positions: ProvisioningOption[];
};
export type SystemRole = ProvisioningOption & {
  code: string;
  description: string | null;
  isActive: boolean;
};
export type SystemRolePermission = { code: string; name: string };
export type RoleCatalogPermission = SystemRolePermission & { assignable: boolean };
export type SystemRoleWithPermissions = SystemRole & {
  permissions: SystemRolePermission[];
};
export type CreateSystemRoleInput = {
  code: string;
  name: string;
  description?: string;
  permissionCodes: string[];
};
export type UpdateSystemRoleInput = {
  name?: string;
  description?: string | null;
  permissionCodes?: string[];
};
export type AssignmentRole = {
  id: string;
  scopeType: 'GLOBAL' | 'ORGANIZATIONAL_UNIT';
  validFrom: string;
  validUntil: string | null;
  revokedAt: string | null;
  systemRole: SystemRole;
};
export type CreateAssignmentRoleResult = {
  message: string;
  data: AssignmentRole;
};
export type EmployeeAccount = Account & {
  assignments: Array<{ organizationalUnitId: string; positionId: string }>;
};
export type CreateEmployeeResult = {
  message: string;
  emailDelivery: 'SENT' | 'FAILED';
  data: EmployeeAccount;
};
export type EmployeeSummary = {
  id: string;
  fullName: string;
  email: string;
  status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  primaryAssignment: {
    organizationalUnit: ProvisioningOption;
    position: ProvisioningOption;
  } | null;
};

export type EmployeeDetails = Omit<EmployeeSummary, 'primaryAssignment'> & {
  assignments: Array<
    NonNullable<EmployeeSummary['primaryAssignment']> & {
      id: string;
      isPrimary: boolean;
      type: 'OFFICIAL' | 'CONCURRENT' | 'TEMPORARY';
      startedAt: string;
      endedAt?: string | null;
      canAct?: boolean;
      managerAssignmentId?: string | null;
      managerUserId?: string | null;
      manager?: { fullName: string } | null;
      position: ProvisioningOption & {
        type?: 'STAFF' | 'LEADER' | 'MANAGER' | 'EXECUTIVE';
      };
    }
  >;
};

export type EndedAssignment = EmployeeDetails['assignments'][number] & {
  endedAt: string;
};

export type MyAssignment = EmployeeDetails['assignments'][number] & {
  canAct: boolean;
};

export type ManagedEmployeeStatus = 'ACTIVE' | 'LOCKED';

type ApiResponse = {
  code?: string;
  message?: string;
  errors?: Array<{ field: string; message: string }>;
};

type AuthResponse = Partial<Account> & ApiResponse;

type RequestOptions = {
  actorAssignmentId?: string;
  timeoutMs?: number;
};

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code?: string,
    readonly fields: Payload = {},
  ) {
    super(message);
  }
}

async function requestJson<T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  payload?: Record<string, unknown> | FormData,
  { actorAssignmentId, timeoutMs = 12_000 }: RequestOptions = {},
): Promise<T> {
  const headers = new Headers();
  const multipart = payload instanceof FormData;
  if (payload && !multipart) headers.set('Content-Type', 'application/json');
  if (actorAssignmentId) {
    headers.set('X-Employee-Assignment-Id', actorAssignmentId);
  }

  let response: Response;
  let json: (ApiResponse & T) | null;

  try {
    response = await fetch(endpoint, {
      method,
      credentials: 'same-origin',
      headers,
      body: multipart ? payload : payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    json = response.headers.get('content-type')?.includes('application/json')
      ? ((await response.json()) as (ApiResponse & T) | null)
      : null;
  } catch {
    throw new AuthError('Không thể kết nối với Apro. Em thử lại nhé.');
  }

  if (!response.ok) {
    const fields = Object.fromEntries(
      (json?.errors ?? []).map(({ field, message }) => [field, message]),
    );
    const message =
      response.status >= 500
        ? 'Apro đang tạm thời gián đoạn. Em thử lại sau nhé.'
        : json?.message || 'Không thể hoàn tất thao tác. Em thử lại nhé.';
    throw new AuthError(message, response.status, json?.code, fields);
  }

  if (json === null && response.status !== 204) {
    throw new AuthError('Phản hồi từ Apro không hợp lệ. Em thử lại nhé.');
  }

  return json ?? ({} as T);
}

export function callAuth(endpoint: AuthEndpoint, payload?: Payload) {
  return requestJson<AuthResponse>(
    endpoint,
    endpoint === '/auth/me' ? 'GET' : 'POST',
    payload,
  );
}

export async function getFormTemplateDrafts(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: FormTemplateDraftSummary[] }>(
    '/form-templates/drafts',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export type FormTemplateReviewItem = {
  id: string;
  code: string;
  name: string;
  version: number;
  baseVersion?: number;
  submittedAt: string;
  targetOrganizationalUnit: FormTemplateTargetUnit;
};

export type ActiveFormTemplate = {
  id: string;
  code: string;
  name: string;
  version: number;
  reviewedAt: string | null;
  fieldCount: number;
  targetOrganizationalUnit: FormTemplateTargetUnit;
};

export type FormDateRange = { startKey: string; endKey: string; message: string };

export type ActiveFormTemplateDetail = ActiveFormTemplate &
  Pick<FormTemplateDraftDetail, 'fields'> & {
    dateRanges?: FormDateRange[];
    leaveDaysConfig?: LeaveDaysConfig | null;
    canDeactivate: boolean;
    canCreateRequest: boolean;
    canSubmitRequest: boolean;
  };

export type RequestDraftValue = string | number | boolean;
export type RequestDraftValues = Record<string, RequestDraftValue>;
export type RequestDraftField = Omit<FormTemplateDraftDetail['fields'][number], 'sortOrder'> & { order: number };

export type RequestAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

export type RequestDraftResponse = {
  message?: string;
  request: {
    id: string;
    templateVersion: number;
    draftVersion: number;
    status: 'DRAFT' | 'NEEDS_REVISION';
    attachments?: RequestAttachment[];
    formData: {
      template: { id: string; version: number; name: string; fields: RequestDraftField[]; leaveDaysConfig?: LeaveDaysConfig | null };
      values: RequestDraftValues;
      computed?: { leaveDays: number };
    };
  };
};

export type RequestDraftDetail = RequestDraftResponse & {
  canEdit: boolean;
  canSubmit: boolean;
  canCancel: boolean;
  revisionReason: string | null;
  dateRanges?: FormDateRange[];
};
export type RequestApprovalAssignee = {
  assigneeName: string;
  assigneePositionName?: string;
  assigneeUnitName?: string;
  status: ApprovalTaskStatus;
  decidedAt: string | null;
  rejectionReason?: string | null;
  revisionReason?: string | null;
};

export type RequestStepRun = {
  id: string;
  stepIndex: number;
  stepName: string;
  status: 'RUNNING' | 'BLOCKED' | 'SKIPPED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'REVISION_REQUESTED';
  blockedReason: string | null;
  taskCount: number;
  assignees?: RequestApprovalAssignee[];
};
export type SubmittedRequestResponse = {
  message: string;
  stepRun: RequestStepRun | null;
  request: Pick<RequestDraftResponse['request'], 'id' | 'templateVersion' | 'formData'> & {
    status: 'PENDING';
    workflowId: string;
    submittedAt: string;
  };
};
export type ApprovalTaskStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'REVISION_REQUESTED';
export type SubmittedRequestStatus = Exclude<ApprovalTaskStatus, 'REVISION_REQUESTED'> | 'NEEDS_REVISION';
export type SubmittedRequestSummary = {
  id: string;
  status: SubmittedRequestStatus;
  templateName: string;
  templateVersion: number;
  submittedAt: string;
};
export type ApprovalInboxItem = {
  taskId: string;
  requestId: string;
  templateName: string;
  requesterName: string;
  requesterUnitName: string;
  stepIndex: number;
  stepName: string;
  submittedAt: string | null;
  dueAt: string | null;
};
export type NotificationItem = {
  id: string;
  requestId: string;
  approvalTaskId: string | null;
  type: 'APPROVAL_REQUIRED' | 'APPROVAL_REMINDER' | 'APPROVAL_OVERDUE' | 'REQUEST_APPROVED' | 'REQUEST_REJECTED' | 'REQUEST_REVISION_REQUESTED';
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};
export type NotificationInbox = {
  data: NotificationItem[];
  unreadCount: number;
};
export type ApprovalTaskDetail = {
  task: {
    id: string;
    requestId: string;
    status: ApprovalTaskStatus;
    createdAt: string;
    dueAt: string | null;
    actorAssignmentId: string | null;
    decisionComment: string | null;
    decidedAt: string | null;
  };
  step: {
    id: string;
    stepIndex: number;
    name: string;
    mode: 'ALL' | 'ANY';
    status: RequestStepRun['status'];
  };
  request: Pick<SubmittedRequestDetail, 'id' | 'status' | 'templateVersion' | 'formData' | 'attachments'> & {
    submittedAt: string | null;
    requesterName: string;
    requesterUnitName: string;
    currentRound: number;
  };
  round: number;
  canApprove: boolean;
  canReject: boolean;
  canRequestRevision: boolean;
  dateRangeErrors?: Array<{ field: string; message: string }>;
};
export type SubmittedRequestDetail = Omit<SubmittedRequestSummary, 'templateName'> & {
  canCancel: boolean;
  canRevise: boolean;
  revisionReason: string | null;
  dateRangeErrors?: Array<{ field: string; message: string }>;
  currentRound: number;
  stepRun: RequestStepRun | null;
  decidedAt: string | null;
  formData: RequestDraftResponse['request']['formData'];
  workflow: { id: string; version: number };
  attachments?: RequestAttachment[];
};
export type RequestProgress = {
  requestId: string;
  status: SubmittedRequestStatus;
  submittedAt: string;
  decidedAt: string | null;
  workflowVersion: number | null;
  hasExecution: boolean;
  currentStepIndex: number | null;
  currentRound: number;
  rounds: Array<{ round: number; submittedAt: string; steps: RequestProgress['steps'] }>;
  steps: Array<{
    stepIndex: number;
    name: string;
    mode: 'ALL' | 'ANY';
    status: RequestStepRun['status'] | 'NOT_STARTED' | 'NOT_REACHED';
    conditionMatched: boolean | null;
    blockedReason: string | null;
    enteredAt: string | null;
    completedAt: string | null;
    tasks: RequestApprovalAssignee[];
  }>;
};
export type RequestAuditEntry = {
  id: string;
  approvalTaskId: string | null;
  actorAssignmentId: string;
  actorName: string;
  eventType: 'APPROVAL_TASK_APPROVED' | 'APPROVAL_TASK_REJECTED' | 'APPROVAL_TASK_REVISION_REQUESTED' | 'REQUEST_RESUBMITTED';
  occurredAt: string;
};
export type RequestDraftSummary = Pick<RequestDraftResponse['request'], 'id' | 'templateVersion' | 'draftVersion' | 'status'> & {
  templateName: string;
  createdAt: string;
};

export async function getRequestDrafts(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: RequestDraftSummary[] }>(
    '/requests/drafts', 'GET', undefined, { actorAssignmentId },
  );
  return data;
}

export function getRequestDraft(id: string, actorAssignmentId: string) {
  return requestJson<RequestDraftDetail>(
    `/requests/${encodeURIComponent(id)}/draft`, 'GET', undefined, { actorAssignmentId },
  );
}

function withAttachments(payload: Record<string, unknown>, files: File[]) {
  const data = new FormData();
  data.append('payload', JSON.stringify(payload));
  files.forEach((file) => data.append('files', file));
  return data;
}

type DraftFileUpdate = { draftVersion: number; attachments: RequestAttachment[] };

export function uploadDraftFiles(requestId: string, version: number, files: File[], actorAssignmentId: string) {
  return requestJson<DraftFileUpdate>(
    `/requests/${encodeURIComponent(requestId)}/attachments`, 'POST',
    withAttachments({ expectedDraftVersion: version }, files), { actorAssignmentId },
  );
}

export function removeDraftFile(requestId: string, version: number, fileId: string, actorAssignmentId: string) {
  return requestJson<DraftFileUpdate>(
    `/requests/${encodeURIComponent(requestId)}/attachments/${encodeURIComponent(fileId)}`, 'DELETE',
    { expectedDraftVersion: version }, { actorAssignmentId },
  );
}

export async function downloadRequestFile(basePath: string, file: RequestAttachment, actorAssignmentId: string) {
  const response = await fetch(`${basePath}/attachments/${encodeURIComponent(file.id)}`, {
    headers: { 'X-Employee-Assignment-Id': actorAssignmentId },
    credentials: 'same-origin',
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new AuthError('Không tải được tệp. Vui lòng thử lại hoặc kiểm tra phân công.', response.status);

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createRequestDraft(
  formTemplateId: string,
  templateVersion: number,
  values: RequestDraftValues,
  actorAssignmentId: string,
  files: File[] = [],
) {
  const payload = { formTemplateId, templateVersion, values };
  return requestJson<RequestDraftResponse & { canSubmit: boolean; canCancel: boolean }>(
    files.length ? '/requests/drafts-with-attachments' : '/requests',
    'POST',
    files.length ? withAttachments(payload, files) : payload,
    { actorAssignmentId },
  );
}

export function saveRequestDraft(
  draft: RequestDraftResponse['request'],
  values: RequestDraftValues,
  actorAssignmentId: string,
) {
  return requestJson<RequestDraftResponse>(
    `/requests/${encodeURIComponent(draft.id)}/draft`,
    'PATCH',
    { expectedDraftVersion: draft.draftVersion, values },
    { actorAssignmentId },
  );
}

export function submitRequestDraft(
  draft: RequestDraftResponse['request'],
  values: RequestDraftValues,
  actorAssignmentId: string,
) {
  return requestJson<SubmittedRequestResponse>(
    `/requests/${encodeURIComponent(draft.id)}/submit`,
    'POST',
    { expectedDraftVersion: draft.draftVersion, values },
    { actorAssignmentId },
  );
}

export function submitNewRequest(
  template: Pick<ActiveFormTemplateDetail, 'id' | 'version'>,
  requestId: string,
  values: RequestDraftValues,
  actorAssignmentId: string,
  files: File[] = [],
) {
  const payload = { formTemplateId: template.id, templateVersion: template.version, requestId, values };
  return requestJson<SubmittedRequestResponse>(
    files.length ? '/requests/submit-with-attachments' : '/requests/submit',
    'POST',
    files.length ? withAttachments(payload, files) : payload,
    { actorAssignmentId },
  );
}

export async function getSubmittedRequests(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: SubmittedRequestSummary[] }>(
    '/requests/submitted', 'GET', undefined, { actorAssignmentId },
  );
  return data;
}

export async function getApprovalInbox(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ApprovalInboxItem[] }>(
    '/approval-tasks/inbox', 'GET', undefined, { actorAssignmentId },
  );
  return data;
}

export function getNotifications(actorAssignmentId: string) {
  return requestJson<NotificationInbox>('/notifications', 'GET', undefined, { actorAssignmentId });
}

export function markNotificationRead(notificationId: string, actorAssignmentId: string) {
  return requestJson<{ message: string; data: { id: string; readAt: string } }>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    'PATCH',
    undefined,
    { actorAssignmentId },
  );
}

export function getApprovalTaskDetail(taskId: string, actorAssignmentId: string) {
  return requestJson<ApprovalTaskDetail>(
    `/approval-tasks/${encodeURIComponent(taskId)}`, 'GET', undefined, { actorAssignmentId },
  );
}

export function approveTask(taskId: string, comment: string, actorAssignmentId: string) {
  return requestJson<ApprovalTaskDetail & { message: string; currentStep: RequestStepRun | null }>(
    `/approval-tasks/${encodeURIComponent(taskId)}/approve`, 'POST', { comment }, { actorAssignmentId },
  );
}

export function rejectTask(taskId: string, reason: string, actorAssignmentId: string) {
  return requestJson<ApprovalTaskDetail & { message: string; currentStep: RequestStepRun | null }>(
    `/approval-tasks/${encodeURIComponent(taskId)}/reject`, 'POST', { reason }, { actorAssignmentId },
  );
}

export async function getSubmittedRequest(id: string, actorAssignmentId: string) {
  type DetailExtras = 'canCancel' | 'canRevise' | 'revisionReason' | 'stepRun' | 'dateRangeErrors';
  const { request, ...extras } = await requestJson<{
    request: Omit<SubmittedRequestDetail, DetailExtras>;
  } & Pick<SubmittedRequestDetail, DetailExtras>>(
    `/requests/${encodeURIComponent(id)}/submitted`, 'GET', undefined, { actorAssignmentId },
  );
  return { ...request, ...extras };
}

export function getRequestSubmission(id: string, round: number, actorAssignmentId: string) {
  return requestJson<{ formData: RequestDraftResponse['request']['formData']; attachments?: RequestAttachment[] }>(
    `/requests/${encodeURIComponent(id)}/submissions/${round}`, 'GET', undefined, { actorAssignmentId },
  );
}

export function getRequestProgress(id: string, actorAssignmentId: string) {
  return requestJson<RequestProgress>(
    `/requests/${encodeURIComponent(id)}/progress`, 'GET', undefined, { actorAssignmentId },
  );
}

export type RequestAuditResult = {
  request?: { templateName: string; templateVersion: number; workflowVersion: number | null };
  data: RequestAuditEntry[];
};

export function getRequestAuditLogs(id: string, actorAssignmentId: string) {
  return requestJson<RequestAuditResult>(
    `/requests/${encodeURIComponent(id)}/audit-logs`, 'GET', undefined, { actorAssignmentId },
  );
}

export function cancelRequest(id: string, expectedStatus: 'DRAFT' | 'PENDING', actorAssignmentId: string) {
  return requestJson<{ message: string; request: { status: 'CANCELLED' } }>(
    `/requests/${encodeURIComponent(id)}/cancel`, 'PATCH', { expectedStatus }, { actorAssignmentId },
  );
}

export type ManagedFormTemplate = Omit<ActiveFormTemplate, 'fieldCount'> & {
  status: 'ACTIVE' | 'INACTIVE';
  workingDraft: { version: number; status: FormTemplateWorkingDraft['status']; isOwner: boolean } | null;
};

export type FormTemplateWorkingDraft = Omit<FormTemplateDraftDetail, 'status'> & {
  status: 'DRAFT' | 'RETURNED' | 'PENDING_REVIEW';
  baseVersion: number;
  submittedAt: string | null;
};

function workingDraftPath(id: string) {
  return `/form-templates/manage/${encodeURIComponent(id)}/working-draft`;
}

export function deleteFormTemplateDraft(id: string, expectedVersion: number, actorAssignmentId: string, source: 'initial' | 'working') {
  const path = source === 'working' ? workingDraftPath(id) : `/form-templates/drafts/${encodeURIComponent(id)}`;
  return requestJson<{ message: string }>(`${path}?expectedVersion=${expectedVersion}`, 'DELETE', undefined, { actorAssignmentId });
}

export function publishFormTemplateDraft(id: string, expectedVersion: number, actorAssignmentId: string, source: 'initial' | 'working') {
  const path = source === 'working' ? workingDraftPath(id) : `/form-templates/drafts/${encodeURIComponent(id)}`;
  return requestJson<{ message: string }>(`${path}/publish`, 'POST', { expectedVersion }, { actorAssignmentId });
}

export function startFormTemplateWorkingDraft(id: string, expectedBaseVersion: number, actorAssignmentId: string) {
  return requestJson<{ message: string; data: FormTemplateWorkingDraft }>(workingDraftPath(id), 'POST', { expectedBaseVersion }, { actorAssignmentId });
}

export function getFormTemplateWorkingDraft(id: string, actorAssignmentId: string) {
  return requestJson<{ data: FormTemplateWorkingDraft }>(workingDraftPath(id), 'GET', undefined, { actorAssignmentId });
}

export function saveFormTemplateWorkingDraft(id: string, input: Pick<CreateFormTemplateInput, 'name' | 'fields' | 'leaveDaysConfig'> & { expectedVersion: number }, actorAssignmentId: string) {
  return requestJson<{ message: string; data: FormTemplateWorkingDraft }>(workingDraftPath(id), 'PUT', input, { actorAssignmentId });
}

export function submitFormTemplateWorkingDraft(id: string, expectedVersion: number, actorAssignmentId: string) {
  return requestJson<{ message: string; data: FormTemplateWorkingDraft }>(`${workingDraftPath(id)}/submit`, 'POST', { expectedVersion }, { actorAssignmentId });
}

export type ManagedFormTemplateHistory = Pick<ManagedFormTemplate, 'id' | 'code' | 'name'> & {
  events: Array<{
    id: string;
    eventType: 'FORM_TEMPLATE_SUBMITTED' | 'FORM_TEMPLATE_RETURNED' | 'FORM_TEMPLATE_APPROVED'
      | 'FORM_TEMPLATE_DEACTIVATED' | 'FORM_TEMPLATE_REACTIVATED' | 'FORM_TEMPLATE_PUBLISHED';
    occurredAt: string;
    actorName: string;
    version: number | null;
    comment: string | null;
  }>;
};

type FormTemplateRevisionSummary = {
  version: number;
  name: string;
  createdAt: string;
  fieldCount: number;
};

export type ManagedFormTemplateRevisions = Pick<ManagedFormTemplate, 'id' | 'code'> & {
  currentVersion: number;
  revisions: FormTemplateRevisionSummary[];
};

export type ManagedFormTemplateRevision = Pick<ManagedFormTemplateRevisions, 'id' | 'code' | 'currentVersion'> &
  Omit<FormTemplateRevisionSummary, 'fieldCount'> & Pick<FormTemplateDraftDetail, 'fields'>;

export async function getManagedFormTemplates(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ManagedFormTemplate[] }>(
    '/form-templates/manage',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getManagedFormTemplateHistory(id: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ManagedFormTemplateHistory }>(
    `/form-templates/manage/${encodeURIComponent(id)}/history`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getManagedFormTemplateRevisions(id: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ManagedFormTemplateRevisions }>(
    `/form-templates/manage/${encodeURIComponent(id)}/revisions`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getManagedFormTemplateRevision(id: string, version: number, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ManagedFormTemplateRevision }>(
    `/form-templates/manage/${encodeURIComponent(id)}/revisions/${version}`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export type WorkflowSummary = {
  id: string;
  templateVersion: number;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  templateRevision: { name: string };
};

export type WorkflowApproverRule =
  | { type: 'DIRECT_MANAGER' }
  | { type: 'ASSIGNMENT'; assignmentId: string }
  | { type: 'MANAGER_LEVEL'; level: number }
  | { type: 'POSITION'; positionId: string }
  | { type: 'ROLE'; roleId: string };

export type WorkflowStepSla = {
  slaMinutes: number;
  remindBeforeMinutes: number | null;
  escalationAssignmentId: string | null;
};

export type NewWorkflowStep = {
  name: string;
  mode: 'ALL' | 'ANY';
  approverRules: WorkflowApproverRule[];
  sla?: WorkflowStepSla | null;
};

export type WorkflowConditionOperator = 'EQ' | 'NE' | 'GT' | 'GTE' | 'LT' | 'LTE' | 'IN' | 'BETWEEN';
export type WorkflowCondition = {
  fieldKey: string;
  operator: WorkflowConditionOperator;
  value: string | number | boolean | Array<string | number | boolean>;
};
export type WorkflowConditions = {
  conditionMode: 'ALL' | 'ANY';
  conditions: WorkflowCondition[] | null;
};
export type WorkflowStep = Omit<NewWorkflowStep, 'sla'> & WorkflowConditions & {
  id: string;
  stepIndex: number;
  slaMinutes: number | null;
  remindBeforeMinutes: number | null;
  escalationAssignmentId: string | null;
};

export type WorkflowTemplateState = {
  version: number;
  status: 'ACTIVE' | 'INACTIVE' | 'DRAFT' | 'PENDING_REVIEW' | 'RETURNED';
};

export type WorkflowDetail = WorkflowSummary & {
  formTemplateId: string;
  templateRevision: {
    name: string;
    leaveDaysConfig?: LeaveDaysConfig | null;
    template: Partial<WorkflowTemplateState> & { code: string; targetOrganizationalUnitId: string };
    fields: Array<Omit<FormTemplateDraftDetail['fields'][number], 'id' | 'sortOrder'>>;
  };
  steps: WorkflowStep[];
};

export function getWorkflows(formTemplateId: string, actorAssignmentId: string) {
  return requestJson<{ data: WorkflowSummary[]; template?: WorkflowTemplateState }>(
    '/workflows?formTemplateId=' + encodeURIComponent(formTemplateId),
    'GET', undefined, { actorAssignmentId },
  );
}

export async function getWorkflow(workflowId: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: WorkflowDetail }>(
    '/workflows/' + encodeURIComponent(workflowId), 'GET', undefined, { actorAssignmentId },
  );
  return data;
}

export function createWorkflowDraft(formTemplateId: string, templateVersion: number, actorAssignmentId: string) {
  return requestJson<{ data: { id: string }; message: string }>(
    '/workflows', 'POST', { formTemplateId, templateVersion }, { actorAssignmentId },
  );
}

export function copyActiveWorkflowDraft(workflowId: string, actorAssignmentId: string) {
  return requestJson<{ data: { id: string }; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/drafts', 'POST', undefined, { actorAssignmentId },
  );
}

export function addWorkflowStep(workflowId: string, input: NewWorkflowStep, actorAssignmentId: string) {
  return requestJson<{ data: WorkflowStep; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/steps', 'POST', input, { actorAssignmentId },
  );
}

export function updateWorkflowStep(
  workflowId: string,
  stepId: string,
  changes: Partial<NewWorkflowStep>,
  actorAssignmentId: string,
) {
  return requestJson<{ data: WorkflowStep; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/steps/' + encodeURIComponent(stepId),
    'PATCH', changes, { actorAssignmentId },
  );
}

export function activateWorkflow(workflowId: string, actorAssignmentId: string) {
  return requestJson<{ data: Pick<WorkflowDetail, 'id' | 'status'>; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/activate', 'PATCH', undefined, { actorAssignmentId },
  );
}

export function updateWorkflowConditions(workflowId: string, stepId: string, input: WorkflowConditions, actorAssignmentId: string) {
  return requestJson<{ data: WorkflowStep; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/steps/' + encodeURIComponent(stepId) + '/conditions',
    'PUT', input, { actorAssignmentId },
  );
}

export function reorderWorkflowSteps(workflowId: string, expectedStepIds: string[], stepIds: string[], actorAssignmentId: string) {
  return requestJson<{ data: WorkflowStep[]; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/steps/order',
    'PATCH', { expectedStepIds, stepIds }, { actorAssignmentId },
  );
}

export function deleteWorkflowStep(workflowId: string, stepId: string, actorAssignmentId: string) {
  return requestJson<{ data: WorkflowStep[]; message: string }>(
    '/workflows/' + encodeURIComponent(workflowId) + '/steps/' + encodeURIComponent(stepId),
    'DELETE', undefined, { actorAssignmentId },
  );
}

export async function getActiveFormTemplates(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ActiveFormTemplate[] }>(
    '/form-templates/active',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getActiveFormTemplate(id: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: ActiveFormTemplateDetail }>(
    `/form-templates/active/${encodeURIComponent(id)}`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function changeFormTemplateUsage(
  id: string,
  actorAssignmentId: string,
  status: ManagedFormTemplate['status'],
) {
  const action = status === 'ACTIVE' ? 'reactivate' : 'deactivate';
  return requestJson<{ message: string; data: Pick<ManagedFormTemplate, 'id' | 'status' | 'version'> }>(
    `/form-templates/${encodeURIComponent(id)}/${action}`,
    'PATCH',
    undefined,
    { actorAssignmentId },
  );
}

export async function getFormTemplateTargetUnits(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: FormTemplateTargetUnit[] }>(
    '/form-templates/target-units',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getFormTemplateReviewQueue(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: FormTemplateReviewItem[] }>(
    '/form-templates/review-queue',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export type FormTemplateReviewDetail = FormTemplateReviewItem & {
  fields: FormTemplateDraftDetail['fields'];
};

export type FormTemplateReviewDecision = {
  decision: 'APPROVE' | 'RETURN';
  comment?: string;
};

export async function getFormTemplateReviewDetail(id: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: FormTemplateReviewDetail }>(
    `/form-templates/review-queue/${encodeURIComponent(id)}`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function reviewFormTemplate(
  draft: FormTemplateReviewDetail,
  input: FormTemplateReviewDecision,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string }>(
    `/form-templates/${encodeURIComponent(draft.id)}/review`,
    'POST',
    {
      ...input,
      expectedVersion: draft.version,
      expectedSubmittedAt: draft.submittedAt,
    },
    { actorAssignmentId },
  );
}

export function submitFormTemplateDraft(
  id: string,
  expectedVersion: number,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string }>(
    `/form-templates/drafts/${encodeURIComponent(id)}/submit`,
    'POST',
    { expectedVersion },
    { actorAssignmentId },
  );
}

export async function getFormTemplateDraft(
  id: string,
  actorAssignmentId: string,
) {
  const { data } = await requestJson<{ data: FormTemplateDraftDetail }>(
    `/form-templates/drafts/${encodeURIComponent(id)}`,
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getFormTemplatePresets(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: FormTemplatePresets }>(
    '/form-templates/presets',
    'GET',
    undefined,
    { actorAssignmentId },
  );

  return data;
}

export function createFormTemplate(
  input: CreateFormTemplateInput,
  actorAssignmentId: string,
) {
  return requestJson<CreateFormTemplateResult>('/form-templates', 'POST', input, {
    actorAssignmentId,
  });
}

export function updateFormTemplateDraft(
  id: string,
  input: Pick<CreateFormTemplateInput, 'name' | 'fields' | 'targetOrganizationalUnitId' | 'leaveDaysConfig'> & {
    expectedVersion: number;
  },
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: FormTemplateDraftDetail }>(
    `/form-templates/drafts/${encodeURIComponent(id)}`,
    'PUT',
    input,
    { actorAssignmentId },
  );
}

export function getProvisioningOptions(actorAssignmentId: string) {
  return requestJson<ProvisioningOptions>(
    '/users/provisioning-options',
    'GET',
    undefined,
    { actorAssignmentId },
  );
}

export async function getOrganizationUnits(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: OrganizationUnit[] }>(
    '/organization/units',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getOrganizationChart(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: OrganizationChartUnit[] }>(
    '/organization/chart',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getSystemRoles(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: SystemRoleWithPermissions[] }>(
    '/system-roles',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getAssignableRolePermissions(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: SystemRolePermission[] }>(
    '/system-roles/permissions',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getRolePermissionCatalog(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: RoleCatalogPermission[] }>(
    '/system-roles/permissions/catalog',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function createSystemRole(
  payload: CreateSystemRoleInput,
  actorAssignmentId: string,
) {
  return requestJson<{ data: SystemRoleWithPermissions; message: string }>(
    '/system-roles',
    'POST',
    payload,
    { actorAssignmentId },
  );
}

export function updateSystemRole(
  id: string,
  payload: UpdateSystemRoleInput,
  actorAssignmentId: string,
) {
  return requestJson<{ data: SystemRoleWithPermissions; message: string }>(
    '/system-roles/' + encodeURIComponent(id),
    'PATCH',
    payload,
    { actorAssignmentId },
  );
}

export function updateSystemRoleStatus(
  id: string,
  isActive: boolean,
  actorAssignmentId: string,
) {
  return requestJson<{ data: SystemRoleWithPermissions; message: string }>(
    '/system-roles/' + encodeURIComponent(id) + '/status',
    'PATCH',
    { isActive },
    { actorAssignmentId },
  );
}

export async function getAssignmentRoles(
  assignmentId: string,
  actorAssignmentId: string,
) {
  const { data } = await requestJson<{ data: AssignmentRole[] }>(
    '/employee-assignments/' + encodeURIComponent(assignmentId) + '/role-assignments',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function createAssignmentRole(
  assignmentId: string,
  payload: Payload,
  actorAssignmentId: string,
) {
  return requestJson<CreateAssignmentRoleResult>(
    '/employee-assignments/' + encodeURIComponent(assignmentId) + '/role-assignments',
    'POST',
    payload,
    { actorAssignmentId },
  );
}

export function revokeAssignmentRole(
  assignmentId: string,
  roleAssignmentId: string,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: AssignmentRole }>(
    '/employee-assignments/' +
      encodeURIComponent(assignmentId) +
      '/role-assignments/' +
      encodeURIComponent(roleAssignmentId) +
      '/revoke',
    'PATCH',
    undefined,
    { actorAssignmentId },
  );
}

export function createOrganizationUnit(payload: Payload, actorAssignmentId: string) {
  return requestJson<{ message: string; data: OrganizationUnit }>(
    '/organization/units',
    'POST',
    payload,
    { actorAssignmentId },
  );
}

export function updateOrganizationUnit(
  id: string,
  payload: { name?: string; type?: string; parentId?: string | null },
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: OrganizationUnit }>(
    '/organization/units/' + encodeURIComponent(id),
    'PATCH',
    payload,
    { actorAssignmentId },
  );
}

export function updateOrganizationUnitStatus(
  id: string,
  status: OrganizationUnitStatus,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: OrganizationUnit }>(
    '/organization/units/' + encodeURIComponent(id) + '/status',
    'PATCH',
    { status },
    { actorAssignmentId },
  );
}

export async function getOrganizationPositions(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: OrganizationPosition[] }>(
    '/organization/positions',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function createOrganizationPosition(payload: Payload, actorAssignmentId: string) {
  return requestJson<{ message: string; data: OrganizationPosition }>(
    '/organization/positions',
    'POST',
    payload,
    { actorAssignmentId },
  );
}

export function updateOrganizationPosition(
  id: string,
  payload: { name?: string; type?: string },
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: OrganizationPosition }>(
    '/organization/positions/' + encodeURIComponent(id),
    'PATCH',
    payload,
    { actorAssignmentId },
  );
}

export function updateOrganizationPositionStatus(
  id: string,
  status: Exclude<OrganizationPositionStatus, 'LOCKED'>,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string; data: OrganizationPosition }>(
    '/organization/positions/' + encodeURIComponent(id) + '/status',
    'PATCH',
    { status },
    { actorAssignmentId },
  );
}

export function createEmployee(payload: Payload, actorAssignmentId: string) {
  return requestJson<CreateEmployeeResult>('/users', 'POST', payload, {
    actorAssignmentId,
    timeoutMs: 25_000,
  });
}

export async function getEmployees(actorAssignmentId: string) {
  const { data } = await requestJson<{ data: EmployeeSummary[] }>(
    '/employees',
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getEmployee(employeeId: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: EmployeeDetails }>(
    '/employees/' + encodeURIComponent(employeeId),
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export async function getMyAssignments() {
  const { data } = await requestJson<{ data: MyAssignment[] }>(
    '/employee-assignments/me',
    'GET',
  );
  return data;
}

export async function getAssignmentHistory(userId: string, actorAssignmentId: string) {
  const { data } = await requestJson<{ data: EndedAssignment[] }>(
    '/employee-assignments/history?userId=' + encodeURIComponent(userId),
    'GET',
    undefined,
    { actorAssignmentId },
  );
  return data;
}

export function getAssignmentOptions(actorAssignmentId: string) {
  return requestJson<ProvisioningOptions>(
    '/employee-assignments/options',
    'GET',
    undefined,
    { actorAssignmentId },
  );
}

export function createPrimaryAssignment(
  userId: string,
  { organizationalUnitId, positionId }: Payload,
  actorAssignmentId: string,
) {
  return requestJson<{
    message: string;
    data: EmployeeDetails['assignments'][number];
  }>(
    '/employee-assignments/primary',
    'POST',
    { userId, organizationalUnitId, positionId },
    { actorAssignmentId },
  );
}

export function createConcurrentAssignment(
  userId: string,
  payload: Payload,
  actorAssignmentId: string,
) {
  return requestJson<{
    message: string;
    data: EmployeeDetails['assignments'][number] & { endedAt: string | null };
  }>(
    '/employee-assignments/concurrent',
    'POST',
    { ...payload, userId },
    { actorAssignmentId },
  );
}

export function endConcurrentAssignment(assignmentId: string, actorAssignmentId: string) {
  return requestJson<{ message: string; data: { id: string } }>(
    '/employee-assignments/' + encodeURIComponent(assignmentId) + '/end',
    'PATCH',
    undefined,
    { actorAssignmentId },
  );
}

export function updateAssignmentManager(
  assignmentId: string,
  managerAssignmentId: string | null,
  actorAssignmentId: string,
) {
  return requestJson<{ message: string }>(
    '/employee-assignments/' + encodeURIComponent(assignmentId) + '/manager',
    'PATCH',
    { managerAssignmentId },
    { actorAssignmentId },
  );
}

export function transferAssignment(
  assignmentId: string,
  payload: Payload,
  actorAssignmentId: string,
) {
  return requestJson<{
    message: string;
    data: {
      previousAssignmentId: string;
      assignment: EmployeeDetails['assignments'][number];
    };
  }>(
    '/employee-assignments/' + encodeURIComponent(assignmentId) + '/transfer',
    'PATCH',
    payload,
    { actorAssignmentId },
  );
}

export function updateEmployeeStatus(
  id: string,
  status: ManagedEmployeeStatus,
  actorAssignmentId: string,
) {
  return requestJson<{
    message: string;
    data: Pick<EmployeeSummary, 'id' | 'fullName' | 'email' | 'status'>;
  }>('/users/' + encodeURIComponent(id) + '/status', 'PATCH', { status }, {
    actorAssignmentId,
  });
}

export function readAccount({
  id,
  email,
  fullName,
  mustChangePassword,
}: AuthResponse): Account {
  if (
    typeof id !== 'string' ||
    typeof email !== 'string' ||
    typeof fullName !== 'string'
  ) {
    throw new AuthError('Không thể tải thông tin tài khoản. Em thử lại nhé.');
  }
  return { id, email, fullName, mustChangePassword };
}
