import { getPreviewParentOrigin } from './workspace-bridge';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AuthError,
  approveTask,
  callAuth,
  changeFormTemplateUsage,
  createConcurrentAssignment,
  createEmployee,
  createFormTemplate,
  createOrganizationPosition,
  createOrganizationUnit,
  createPrimaryAssignment,
  createRequestDraft,
  uploadDraftFiles,
  removeDraftFile,
  deleteFormTemplateDraft,
  endConcurrentAssignment,
  getActiveFormTemplate,
  getActiveFormTemplates,
  getApprovalInbox,
  getApprovalTaskDetail,
  getAssignmentHistory,
  getEmployee,
  getEmployees,
  getFormTemplateDraft,
  getFormTemplateDrafts,
  getFormTemplatePresets,
  getFormTemplateReviewDetail,
  getFormTemplateReviewQueue,
  getFormTemplateTargetUnits,
  getFormTemplateWorkingDraft,
  getManagedFormTemplateHistory,
  getManagedFormTemplateRevision,
  getNotifications,
  markNotificationRead,
  getManagedFormTemplateRevisions,
  getManagedFormTemplates,
  publishFormTemplateDraft,
  getOrganizationChart,
  getOrganizationPositions,
  getOrganizationUnits,
  getAssignmentOptions,
  getProvisioningOptions,
  getRequestAuditLogs,
  getRequestDraft,
  getRequestDrafts,
  getRequestProgress,
  getSubmittedRequest,
  getSubmittedRequests,
  getSystemRoles,
  readAccount,
  rejectTask,
  reviewFormTemplate,
  saveFormTemplateWorkingDraft,
  saveRequestDraft,
  startFormTemplateWorkingDraft,
  submitFormTemplateDraft,
  submitFormTemplateWorkingDraft,
  submitNewRequest,
  submitRequestDraft,
  cancelRequest,
  transferAssignment as requestAssignmentTransfer,
  updateAssignmentManager,
  updateEmployeeStatus,
  updateFormTemplateDraft,
  updateOrganizationPosition,
  updateOrganizationPositionStatus,
  updateOrganizationUnit,
  updateOrganizationUnitStatus,
  type Account,
  type ActiveFormTemplate,
  type ActiveFormTemplateDetail,
  type ApprovalInboxItem,
  type ApprovalTaskDetail,
  type CreateEmployeeResult,
  type CreateFormTemplateResult,
  type EmployeeDetails,
  type EmployeeSummary,
  type EndedAssignment,
  type FormTemplateDraftDetail,
  type FormTemplateDraftSummary,
  type FormTemplatePresets,
  type FormTemplateReviewDecision,
  type FormTemplateReviewDetail,
  type FormTemplateReviewItem,
  type FormTemplateTargetUnit,
  type FormTemplateWorkingDraft,
  type ManagedEmployeeStatus,
  type ManagedFormTemplate,
  type ManagedFormTemplateHistory,
  type ManagedFormTemplateRevision,
  type ManagedFormTemplateRevisions,
  type MyAssignment,
  type NotificationInbox,
  type NotificationItem,
  type OrganizationChartUnit,
  type OrganizationPosition,
  type OrganizationUnit,
  type Payload,
  type ProvisioningOptions,
  type RequestAuditResult,
  type RequestDraftDetail,
  type RequestDraftSummary,
  type RequestDraftValues,
  type RequestProgress,
  type RequestStepRun,
  type SubmittedRequestDetail,
  type SubmittedRequestResponse,
  type SubmittedRequestSummary,
  type SystemRoleWithPermissions,
} from './api';
import { Feedback, Field, Form } from './forms';
import { EmployeeProvisioning } from './EmployeeProvisioning';
import { FormTemplateEditor } from './FormTemplateEditor';
import { RequestDraftList, RequestEditor, RequestSubmitted } from './RequestDraftEditor';
import { SubmittedRequestDetails, SubmittedRequestList, SubmittedRequestProgress } from './SubmittedRequests';
import { ApprovalInbox, ApprovalTaskDetails } from './ApprovalInbox';
import { Notifications } from './Notifications';
import { RequestAudit } from './RequestAudit';
import {
  ActiveFormTemplateDetails,
  ActiveFormTemplates,
  FormTemplateDraftDetails,
  FormTemplateDrafts,
  FormTemplateReviewDetails,
  FormTemplateReviewQueue,
  ManagedFormTemplateHistoryView,
  ManagedFormTemplateRevisionsView,
  ManagedFormTemplates,
  WorkingFormTemplateDetails,
} from './FormTemplateDrafts';
import { EmployeeDirectory } from './EmployeeDirectory';
import { EmployeeDetail } from './EmployeeDetail';
import { MyAssignments } from './MyAssignments';
import { AssignmentForm, type AssignmentFormKind } from './AssignmentForm';
import { AssignmentManagerForm } from './AssignmentManagerForm';
import { TransferAssignmentForm } from './TransferAssignmentForm';
import { RoleDirectory } from './RoleDirectory';
import { WorkflowWorkspace, loadWorkflowCatalog, type WorkflowCatalog } from './WorkflowWorkspace';
import { OrganizationChart } from './OrganizationChart';
import {
  OrganizationDirectory,
  type PositionFormSelection,
  type UnitFormSelection,
} from './OrganizationDirectory';

type AuthPage = 'login' | 'forgot' | 'reset' | 'reset-done';
type Section =
  'account' | 'security' | 'employees' | 'provisioning' | 'organization' | 'roles' | 'form-templates' | 'workflows' | 'requests' | 'approval-inbox' | 'notifications' | 'request-audit';

const previewSections: Section[] = [
  'account', 'security', 'employees', 'provisioning', 'organization', 'roles',
  'form-templates', 'workflows', 'requests', 'approval-inbox', 'request-audit',
];

function readPreviewPanel() {
  const query = new URLSearchParams(window.location.search);
  const section = previewSections.find((item) => item === query.get('previewPanel'));
  const parentOrigin = getPreviewParentOrigin();
  return section ? {
    section,
    view: query.get('view'),
    recordId: query.get('recordId'),
    assignmentId: query.get('assignmentId'),
    parentOrigin,
  } : undefined;
}
type OrganizationView = 'directory' | 'chart';
type FormDraftView =
  | { kind: 'list'; drafts?: FormTemplateDraftSummary[] }
  | { kind: 'active'; items?: ActiveFormTemplate[] }
  | { kind: 'active-detail'; id: string; template?: ActiveFormTemplateDetail }
  | { kind: 'manage'; items?: ManagedFormTemplate[] }
  | { kind: 'manage-working'; id: string; draft?: FormTemplateWorkingDraft; editing?: boolean }
  | { kind: 'manage-history'; id: string; history?: ManagedFormTemplateHistory }
  | {
      kind: 'manage-revisions';
      id: string;
      revisions?: ManagedFormTemplateRevisions;
      selectedVersion?: number;
      detail?: ManagedFormTemplateRevision;
    }
  | { kind: 'queue'; items?: FormTemplateReviewItem[] }
  | { kind: 'review'; id: string; draft?: FormTemplateReviewDetail }
  | { kind: 'create' }
  | { kind: 'detail'; id: string; draft?: FormTemplateDraftDetail }
  | { kind: 'edit'; draft: FormTemplateDraftDetail };

type RequestView =
  | { kind: 'catalog'; items?: ActiveFormTemplate[] }
  | {
      kind: 'template';
      id: string;
      requestId: string;
      template?: ActiveFormTemplateDetail;
      copiedFrom?: { id: string; templateVersion: number; values: RequestDraftValues };
    }
  | { kind: 'request-drafts'; items?: RequestDraftSummary[] }
  | { kind: 'request-draft'; id: string; draft?: RequestDraftDetail }
  | { kind: 'request-submitted'; submission: SubmittedRequestResponse }
  | { kind: 'submitted-requests'; items?: SubmittedRequestSummary[] }
  | { kind: 'submitted-request'; id: string; detail?: SubmittedRequestDetail }
  | { kind: 'request-progress'; id: string; progress?: RequestProgress };

const demoAccounts = [
  ['Đang hoạt động', 'active@example.test'],
  ['Đã khóa', 'locked@example.test'],
  ['Quản trị', 'admin@example.test'],
  ['Thành viên', 'member@example.test'],
];
const inboxUrl = import.meta.env.VITE_MAILPIT_URL || 'http://127.0.0.1:8025';

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      Apro
      <span className="brand-dot" aria-hidden="true">
        .
      </span>
    </div>
  );
}

function PageHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const origin = getPreviewParentOrigin();
    if (origin) window.parent.postMessage({ type: 'apro-preview:navigate' }, origin);
  }, [title]);

  return (
    <header className="page-heading">
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children && <p>{children}</p>}
    </header>
  );
}

function confirmedPassword({ newPassword, confirmPassword }: Payload) {
  if (newPassword !== confirmPassword) {
    throw new AuthError('Hai mật khẩu chưa khớp.', 0, undefined, {
      confirmPassword: 'Hãy nhập lại đúng mật khẩu mới.',
    });
  }
  return newPassword;
}

function NewPasswordFields({ errors }: { errors: Payload }) {
  return (
    <>
      <Field
        name="newPassword"
        label="Mật khẩu mới"
        type="password"
        autoComplete="new-password"
        minLength={12}
        hint="Tối thiểu 12 ký tự."
        error={errors.newPassword}
      />
      <Field
        name="confirmPassword"
        label="Xác nhận mật khẩu"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword}
      />
    </>
  );
}

export function App() {
  const [preview] = useState(readPreviewPanel);
  const [previewOpened, setPreviewOpened] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [actorAssignment, setActorAssignment] = useState<MyAssignment | null>();
  const [availableAssignments, setAvailableAssignments] = useState<MyAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<AuthError>();
  const [page, setPage] = useState<AuthPage>(
    new URLSearchParams(window.location.search).get('authPage') === 'forgot' ? 'forgot' : 'login',
  );
  const [section, setSection] = useState<Section>('account');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthError>();
  const [message, setMessage] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [provisioningOptions, setProvisioningOptions] =
    useState<ProvisioningOptions>();
  const [createdEmployee, setCreatedEmployee] =
    useState<CreateEmployeeResult>();
  const [createdFormTemplate, setCreatedFormTemplate] =
    useState<CreateFormTemplateResult>();
  const [formPresets, setFormPresets] = useState<FormTemplatePresets>();
  const [formTargetUnits, setFormTargetUnits] = useState<FormTemplateTargetUnit[]>();
  const [formDraftView, setFormDraftView] = useState<FormDraftView>({ kind: 'list' });
  const [requestView, setRequestView] = useState<RequestView>({ kind: 'catalog' });
  const [requestAudit, setRequestAudit] = useState<RequestAuditResult>();
  const [approvalInbox, setApprovalInbox] = useState<ApprovalInboxItem[]>();
  const [notificationInbox, setNotificationInbox] = useState<NotificationInbox>();
  const [approvalTask, setApprovalTask] = useState<{ taskId: string; detail?: ApprovalTaskDetail; currentStep?: RequestStepRun | null }>();
  const [employees, setEmployees] = useState<EmployeeSummary[]>();
  const [systemRoles, setSystemRoles] = useState<SystemRoleWithPermissions[]>();
  const [workflowCatalog, setWorkflowCatalog] = useState<WorkflowCatalog>();
  const [organization, setOrganization] = useState<{
    units: OrganizationUnit[];
    positions: OrganizationPosition[];
  }>();
  const [organizationView, setOrganizationView] = useState<OrganizationView>('directory');
  const [organizationChart, setOrganizationChart] = useState<OrganizationChartUnit[]>();
  const [unitForm, setUnitForm] = useState<UnitFormSelection>();
  const [positionForm, setPositionForm] = useState<PositionFormSelection>();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>();
  const [employeeDetails, setEmployeeDetails] = useState<EmployeeDetails>();
  const [assignmentHistory, setAssignmentHistory] = useState<{
    data?: EndedAssignment[];
    error?: AuthError;
  }>();
  const [assignmentFormKind, setAssignmentFormKind] =
    useState<AssignmentFormKind>();
  const [transferAssignment, setTransferAssignment] =
    useState<EmployeeDetails['assignments'][number]>();
  const [managerAssignment, setManagerAssignment] =
    useState<EmployeeDetails['assignments'][number]>();
  const [assignmentOptions, setAssignmentOptions] =
    useState<ProvisioningOptions>();
  const fields = error?.fields ?? {};
  const isActiveTemplateView =
    formDraftView.kind === 'active' || formDraftView.kind === 'active-detail';
  const isRequestDraftView =
    requestView.kind === 'request-drafts' || requestView.kind === 'request-draft';
  const isSubmittedRequestView =
    requestView.kind === 'submitted-requests' || requestView.kind === 'submitted-request' ||
    requestView.kind === 'request-submitted' || requestView.kind === 'request-progress';
  const isManagedTemplateView =
    formDraftView.kind === 'manage' || formDraftView.kind === 'manage-history' ||
    formDraftView.kind === 'manage-revisions' || formDraftView.kind === 'manage-working';

  const initializeAssignment = useCallback((assignments: MyAssignment[]) => {
    const eligible = assignments.filter((assignment) => assignment.canAct);
    setAvailableAssignments(eligible);
    setActorAssignment((current) => {
      if (preview?.assignmentId) {
        return eligible.find((assignment) => assignment.id === preview.assignmentId) ?? null;
      }
      if (current === null) return null;
      if (current) {
        return eligible.find((assignment) => assignment.id === current.id) ?? null;
      }
      return (
        eligible.find((assignment) => assignment.isPrimary) ??
        (eligible.length === 1 ? eligible[0] : null)
      );
    });
  }, [preview]);

  async function restoreSession() {
    setLoading(true);
    setSessionError(undefined);
    try {
      setAccount(readAccount(await callAuth('/auth/me')));
    } catch (failure) {
      if (failure instanceof AuthError && failure.status !== 401) {
        setSessionError(failure);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    if (!preview || !account || account.mustChangePassword || previewOpened) return;
    if (!actorAssignment && preview.section !== 'account' && preview.section !== 'security') return;
    setPreviewOpened(true);
    if (preview.section === 'form-templates' && preview.view === 'new') {
      setSection('form-templates');
      void openFormCreator();
    } else if (preview.section === 'form-templates' && preview.recordId) {
      setSection('form-templates');
      void openActiveFormTemplate(preview.recordId);
    } else if (preview.section === 'form-templates' && preview.view === 'active') {
      setSection('form-templates');
      void loadActiveFormTemplates();
    } else if (preview.section === 'requests' && preview.recordId) {
      setSection('requests');
      const id = preview.recordId;
      setRequestView({ kind: 'submitted-request', id });
      void actWithAssignment(async (assignmentId) => {
        try {
          const detail = await getSubmittedRequest(id, assignmentId);
          setRequestView({ kind: 'submitted-request', id, detail });
        } catch (failure) {
          if (!(failure instanceof AuthError) || failure.status !== 404) throw failure;
          const draft = await getRequestDraft(id, assignmentId);
          setRequestView({ kind: 'request-draft', id, draft });
        }
      });
    } else if (preview.section === 'approval-inbox' && preview.recordId) {
      setSection('approval-inbox');
      void openApprovalTask(preview.recordId);
    } else {
      selectSection(preview.section);
    }
  }, [preview, previewOpened, account, actorAssignment]);

  useEffect(() => {
    if (page !== 'reset' || !resendUntil) return;
    const update = () =>
      setSecondsLeft(Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [page, resendUntil]);

  function open(next: AuthPage, notice = '') {
    setError(undefined);
    setSessionError(undefined);
    setMessage(notice);
    setPage(next);
  }

  function guest(address: string, notice: string, next: AuthPage = 'login') {
    clearAssignmentWorkspace();
    setActorAssignment(undefined);
    setAvailableAssignments([]);
    setEmail(address);
    setAccount(null);
    open(next, notice);
    notifyPreviewSessionChange();
  }

  function notifyPreviewSessionChange() {
    if (preview?.parentOrigin) {
      window.parent.postMessage(
        { type: 'apro-preview:session-changed' },
        preview.parentOrigin,
      );
    }
  }

  function clearAssignmentWorkspace() {
    closeEmployee();
    setEmployees(undefined);
    setSystemRoles(undefined);
    setWorkflowCatalog(undefined);
    setOrganization(undefined);
    setOrganizationView('directory');
    setOrganizationChart(undefined);
    setUnitForm(undefined);
    setPositionForm(undefined);
    setProvisioningOptions(undefined);
    setCreatedEmployee(undefined);
    setCreatedFormTemplate(undefined);
    setFormPresets(undefined);
    setFormTargetUnits(undefined);
    setFormDraftView({ kind: 'list' });
    setRequestView({ kind: 'catalog' });
    setRequestAudit(undefined);
    setApprovalInbox(undefined);
    setApprovalTask(undefined);
    setNotificationInbox(undefined);
    setSection('account');
  }

  function selectActorAssignment(assignment: MyAssignment) {
    if (busy || !assignment.canAct || assignment.id === actorAssignment?.id) return;
    clearAssignmentWorkspace();
    setActorAssignment(assignment);
    if (section === 'approval-inbox') {
      setSection('approval-inbox');
      void loadApprovalInbox(assignment.id);
    } else if (section === 'notifications') {
      setSection('notifications');
      void loadNotifications(assignment.id);
    } else if (section === 'request-audit') {
      setSection('request-audit');
    }
    if (isManagedTemplateView) setFormDraftView({ kind: 'manage' });
    else if (isActiveTemplateView) setFormDraftView({ kind: 'active' });
    if (isSubmittedRequestView) setRequestView({ kind: 'submitted-requests' });
    else if (isRequestDraftView) setRequestView({ kind: 'request-drafts' });
  }

  async function act(task: () => Promise<void>, needsSession = false) {
    setError(undefined);
    setMessage('');
    setBusy(true);
    try {
      await task();
    } catch (failure) {
      const issue =
        failure instanceof AuthError
          ? failure
          : new AuthError('Không thể hoàn tất thao tác. Em thử lại nhé.');
      if (needsSession && issue.status === 401) {
        guest(
          account?.email ?? '',
          'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.',
        );
      } else {
        setError(issue);
      }
    } finally {
      setBusy(false);
    }
  }

  function actWithAssignment(
    task: (actorAssignmentId: string) => Promise<void>,
    { keepViewOnUnauthorized = false } = {},
  ) {
    return act(async () => {
      if (!actorAssignment) {
        throw new AuthError('Vui lòng chọn phân công đang thao tác.');
      }
      await task(actorAssignment.id);
    }, !keepViewOnUnauthorized);
  }

  async function requestCode(address: string) {
    const reply = await callAuth('/auth/forgot-password', { email: address });
    setEmail(address);
    setResendUntil(Date.now() + 60_000);
    setSecondsLeft(60);
    open('reset', reply.message);
  }

  async function logout() {
    await act(async () => {
      const reply = await callAuth('/auth/logout');
      guest(account?.email ?? '', reply.message ?? 'Đã đăng xuất.');
    }, true);
  }

  function selectSection(target: Section) {
    if (section === target) {
      if (target === 'employees' && selectedEmployeeId) closeEmployee();
      if (target === 'approval-inbox' && approvalTask) void loadApprovalInbox();
      return;
    }
    closeEmployee();
    setSection(target);
    if (target === 'provisioning') {
      void loadProvisioning();
    } else if (target === 'employees') {
      void loadEmployees();
    } else if (target === 'organization') {
      setOrganizationView('directory');
      void loadOrganization();
    } else if (target === 'roles') {
      void loadSystemRoles();
    } else if (target === 'workflows') {
      void loadWorkflowWorkspace();
    } else if (target === 'approval-inbox') {
      void loadApprovalInbox();
    } else if (target === 'notifications') {
      void loadNotifications();
    } else if (target === 'form-templates') {
      if (isManagedTemplateView) void loadManagedFormTemplates();
      else if (isActiveTemplateView) void loadActiveFormTemplates();
      else if (formDraftView.kind === 'queue' || formDraftView.kind === 'review') void loadFormReviewQueue();
      else void loadFormDrafts();
    } else if (target === 'requests') {
      if (isSubmittedRequestView) void loadSubmittedRequests();
      else if (isRequestDraftView) void loadRequestDrafts();
      else void loadRequestTemplates();
    }
  }

  function loadWorkflowWorkspace() {
    return actWithAssignment(async (actorAssignmentId) => {
      setWorkflowCatalog(await loadWorkflowCatalog(actorAssignmentId));
    });
  }

  function loadApprovalInbox(assignmentId = actorAssignment?.id) {
    setApprovalInbox(undefined);
    setApprovalTask(undefined);
    return act(async () => {
      if (!assignmentId) throw new AuthError('Vui lòng chọn phân công đang thao tác.');
      setApprovalInbox(await getApprovalInbox(assignmentId));
    }, true);
  }

  function openApprovalTask(taskId: string) {
    setApprovalTask({ taskId });
    return actWithAssignment(async (actorAssignmentId) => {
      const detail = await getApprovalTaskDetail(taskId, actorAssignmentId);
      setApprovalTask({ taskId, detail });
    });
  }

  function loadNotifications(assignmentId = actorAssignment?.id) {
    setNotificationInbox(undefined);
    return act(async () => {
      if (!assignmentId) throw new AuthError('Vui lòng chọn phân công đang thao tác.');
      setNotificationInbox(await getNotifications(assignmentId));
    }, true);
  }

  function openNotification(item: NotificationItem) {
    if (item.type === 'REQUEST_REVISION_REQUESTED') {
      setSection('requests');
      return openSubmittedRequest(item.requestId);
    }
    if (item.approvalTaskId) {
      setSection('approval-inbox');
      return openApprovalTask(item.approvalTaskId);
    }
    setSection('requests');
    return openRequestProgress(item.requestId);
  }

  function readNotification(notificationId: string) {
    return actWithAssignment(async (assignmentId) => {
      const { data: marked, message: notice } = await markNotificationRead(
        notificationId,
        assignmentId,
      );
      setNotificationInbox((current) => {
        if (!current) return current;
        const data = current.data.map((item) =>
          item.id === marked.id ? { ...item, readAt: marked.readAt } : item,
        );
        return { data, unreadCount: data.filter(({ readAt }) => readAt === null).length };
      });
      setMessage(notice);
    });
  }

  function decideCurrentTask(taskId: string, input: { kind: 'approve'; comment: string } | { kind: 'reject'; reason: string }) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message: notice, currentStep, ...detail } = input.kind === 'approve'
        ? await approveTask(taskId, input.comment, actorAssignmentId)
        : await rejectTask(taskId, input.reason, actorAssignmentId);
      setApprovalTask({ taskId, detail, currentStep });
      setMessage(notice);
    });
  }

  function loadFormPresets() {
    setFormPresets(undefined);
    setFormTargetUnits(undefined);
    setCreatedFormTemplate(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      const [presets, units] = await Promise.all([
        getFormTemplatePresets(actorAssignmentId),
        getFormTemplateTargetUnits(actorAssignmentId),
      ]);
      setFormPresets(presets);
      setFormTargetUnits(units);
    });
  }

  function loadFormDrafts() {
    setFormDraftView({ kind: 'list' });
    return actWithAssignment(async (actorAssignmentId) => {
      const drafts = await getFormTemplateDrafts(actorAssignmentId);
      setFormDraftView({ kind: 'list', drafts });
    });
  }

  function loadFormReviewQueue() {
    setFormDraftView({ kind: 'queue' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getFormTemplateReviewQueue(actorAssignmentId);
      setFormDraftView({ kind: 'queue', items });
    });
  }

  function loadActiveFormTemplates() {
    setFormDraftView({ kind: 'active' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getActiveFormTemplates(actorAssignmentId);
      setFormDraftView({ kind: 'active', items });
    });
  }

  function openActiveFormTemplate(id: string) {
    setFormDraftView({ kind: 'active-detail', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const template = await getActiveFormTemplate(id, actorAssignmentId);
      setFormDraftView({ kind: 'active-detail', id, template });
    });
  }

  function loadRequestTemplates() {
    setRequestView({ kind: 'catalog' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getActiveFormTemplates(actorAssignmentId);
      setRequestView({ kind: 'catalog', items });
    });
  }

  function openRequestTemplate(id: string) {
    const requestId = crypto.randomUUID();
    setRequestView({ kind: 'template', id, requestId });
    return actWithAssignment(async (actorAssignmentId) => {
      const template = await getActiveFormTemplate(id, actorAssignmentId);
      setRequestView({ kind: 'template', id, requestId, template });
    });
  }

  function startFromRejectedRequest(source: SubmittedRequestDetail) {
    return actWithAssignment(async (actorAssignmentId) => {
      const original = source.formData;
      const template = await getActiveFormTemplate(original.template.id, actorAssignmentId);
      if (!template.canCreateRequest && !template.canSubmitRequest) {
        throw new AuthError('Phân công đang chọn không có quyền tạo hoặc gửi đơn.');
      }

      const oldFieldTypes = new Map(original.template.fields.map(({ key, type }) => [key, type]));
      const values: RequestDraftValues = Object.fromEntries(template.fields.flatMap((field) => {
        const { key, type, options } = field;
        if (!Object.hasOwn(original.values, key) || oldFieldTypes.get(key) !== type) return [];
        const value = original.values[key];
        if (type === 'SELECT' && (typeof value !== 'string' || !options.includes(value))) return [];
        return [[key, value]];
      }));
      setRequestView({
        kind: 'template',
        id: template.id,
        requestId: crypto.randomUUID(),
        template,
        copiedFrom: { id: source.id, templateVersion: source.templateVersion, values },
      });
    });
  }

  function createDraftFromActiveTemplate(template: ActiveFormTemplateDetail, values: RequestDraftValues, files: File[]) {
    return actWithAssignment(async (actorAssignmentId) => {
      const draft = await createRequestDraft(
        template.id,
        template.version,
        values,
        actorAssignmentId,
        files,
      );
      setRequestView({
        kind: 'request-draft', id: draft.request.id, draft: { ...draft, canEdit: true, revisionReason: null, dateRanges: template.dateRanges },
      });
    });
  }

  function sendNewRequest(template: ActiveFormTemplateDetail, requestId: string, values: RequestDraftValues, files: File[]) {
    return actWithAssignment(async (actorAssignmentId) => {
      const submission = await submitNewRequest(template, requestId, values, actorAssignmentId, files);
      setRequestView({ kind: 'request-submitted', submission });
    }, { keepViewOnUnauthorized: true });
  }

  function loadRequestDrafts() {
    setRequestView({ kind: 'request-drafts' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getRequestDrafts(actorAssignmentId);
      setRequestView({ kind: 'request-drafts', items });
    });
  }

  function openRequestDraft(id: string) {
    setRequestView({ kind: 'request-draft', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const draft = await getRequestDraft(id, actorAssignmentId);
      setRequestView({ kind: 'request-draft', id, draft });
    });
  }

  function saveDraftValues(draft: RequestDraftDetail, values: RequestDraftValues) {
    return actWithAssignment(async (actorAssignmentId) => {
      const saved = await saveRequestDraft(draft.request, values, actorAssignmentId);
      setRequestView({
        kind: 'request-draft',
        id: draft.request.id,
        draft: { ...draft, ...saved, request: { ...draft.request, ...saved.request } },
      });
    });
  }

  function changeDraftFiles(draft: RequestDraftDetail, change: File[] | string) {
    return actWithAssignment(async (assignmentId) => {
      const { id, draftVersion } = draft.request;
      const update = typeof change === 'string'
        ? await removeDraftFile(id, draftVersion, change, assignmentId)
        : await uploadDraftFiles(id, draftVersion, change, assignmentId);
      setRequestView({ kind: 'request-draft', id, draft: { ...draft, request: { ...draft.request, ...update } } });
    });
  }

  function sendRequestDraft(draft: RequestDraftDetail['request'], values: RequestDraftValues) {
    return actWithAssignment(async (actorAssignmentId) => {
      const submission = await submitRequestDraft(draft, values, actorAssignmentId);
      setRequestView({ kind: 'request-submitted', submission });
    }, { keepViewOnUnauthorized: true });
  }

  function loadSubmittedRequests() {
    setRequestView({ kind: 'submitted-requests' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getSubmittedRequests(actorAssignmentId);
      setRequestView({ kind: 'submitted-requests', items });
    });
  }

  function openSubmittedRequest(id: string) {
    setRequestView({ kind: 'submitted-request', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const detail = await getSubmittedRequest(id, actorAssignmentId);
      setRequestView({ kind: 'submitted-request', id, detail });
    });
  }

  function openRequestProgress(id: string) {
    setRequestView({ kind: 'request-progress', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const progress = await getRequestProgress(id, actorAssignmentId);
      setRequestView({ kind: 'request-progress', id, progress });
    });
  }

  function loadRequestAudit(requestId: string) {
    setRequestAudit(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setRequestAudit(await getRequestAuditLogs(requestId, actorAssignmentId));
    });
  }

  function cancelDraftRequest(id: string) {
    return actWithAssignment(async (actorAssignmentId) => {
      const result = await cancelRequest(id, 'DRAFT', actorAssignmentId);
      setMessage(result.message);
      setRequestView({ kind: 'request-drafts' });
      const items = await getRequestDrafts(actorAssignmentId);
      setRequestView({ kind: 'request-drafts', items });
    }, { keepViewOnUnauthorized: true });
  }

  function cancelSubmittedRequest(detail: SubmittedRequestDetail) {
    return actWithAssignment(async (actorAssignmentId) => {
      const result = await cancelRequest(detail.id, 'PENDING', actorAssignmentId);
      setMessage(result.message);
      setRequestView({
        kind: 'submitted-request',
        id: detail.id,
        detail: {
          ...detail,
          status: result.request.status,
          canCancel: false,
          stepRun: detail.stepRun?.status === 'RUNNING' || detail.stepRun?.status === 'BLOCKED'
            ? { ...detail.stepRun, status: 'CANCELLED' }
            : detail.stepRun,
        },
      });
    }, { keepViewOnUnauthorized: true });
  }

  function loadManagedFormTemplates() {
    setFormDraftView({ kind: 'manage' });
    return actWithAssignment(async (actorAssignmentId) => {
      const items = await getManagedFormTemplates(actorAssignmentId);
      setFormDraftView({ kind: 'manage', items });
    });
  }

  function openManagedFormTemplateHistory(id: string) {
    setFormDraftView({ kind: 'manage-history', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const history = await getManagedFormTemplateHistory(id, actorAssignmentId);
      setFormDraftView({ kind: 'manage-history', id, history });
    });
  }

  function openManagedWorkingDraft(item: ManagedFormTemplate) {
    setFormDraftView({ kind: 'manage-working', id: item.id });
    return actWithAssignment(async (actorAssignmentId) => {
      const { data: draft } = item.workingDraft
        ? await getFormTemplateWorkingDraft(item.id, actorAssignmentId)
        : await startFormTemplateWorkingDraft(item.id, item.version, actorAssignmentId);
      setFormDraftView({ kind: 'manage-working', id: item.id, draft });
    });
  }

  function editManagedWorkingDraft(draft: FormTemplateWorkingDraft) {
    setFormPresets(undefined);
    setFormDraftView({ kind: 'manage-working', id: draft.id, draft, editing: true });
    return actWithAssignment(async (actorAssignmentId) => {
      setFormPresets(await getFormTemplatePresets(actorAssignmentId));
    });
  }

  function sendManagedWorkingDraft(draft: FormTemplateWorkingDraft) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message, data } = await submitFormTemplateWorkingDraft(draft.id, draft.version, actorAssignmentId);
      setFormDraftView({ kind: 'manage-working', id: draft.id, draft: data });
      setMessage(message);
    });
  }

  function deleteDraft(draft: Pick<FormTemplateDraftDetail, 'id' | 'version'>, source: 'initial' | 'working') {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message } = await deleteFormTemplateDraft(draft.id, draft.version, actorAssignmentId, source);
      setMessage(message);
      if (source === 'working') {
        setFormDraftView({ kind: 'manage' });
        const items = await getManagedFormTemplates(actorAssignmentId);
        setFormDraftView({ kind: 'manage', items });
      } else {
        setFormDraftView({ kind: 'list' });
        const drafts = await getFormTemplateDrafts(actorAssignmentId);
        setFormDraftView({ kind: 'list', drafts });
      }
    });
  }

  function publishDraft(draft: Pick<FormTemplateDraftDetail, 'id' | 'version'>, source: 'initial' | 'working') {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message } = await publishFormTemplateDraft(draft.id, draft.version, actorAssignmentId, source);
      setMessage(message);
      if (source === 'working') {
        setFormDraftView({ kind: 'manage' });
        const items = await getManagedFormTemplates(actorAssignmentId);
        setFormDraftView({ kind: 'manage', items });
      } else {
        setFormDraftView({ kind: 'active' });
        const items = await getActiveFormTemplates(actorAssignmentId);
        setFormDraftView({ kind: 'active', items });
      }
    });
  }

  function openManagedFormTemplateRevisions(id: string) {
    setFormDraftView({ kind: 'manage-revisions', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const revisions = await getManagedFormTemplateRevisions(id, actorAssignmentId);
      setFormDraftView({ kind: 'manage-revisions', id, revisions });
    });
  }

  function openManagedFormTemplateRevision(revisions: ManagedFormTemplateRevisions, version: number) {
    const view = {
      kind: 'manage-revisions' as const,
      id: revisions.id,
      revisions,
      selectedVersion: version,
    };
    setFormDraftView(view);
    return actWithAssignment(async (actorAssignmentId) => {
      const detail = await getManagedFormTemplateRevision(revisions.id, version, actorAssignmentId);
      setFormDraftView({ ...view, detail });
    });
  }

  function changeManagedFormTemplateUsage(id: string, status: ManagedFormTemplate['status']) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message, data } = await changeFormTemplateUsage(id, actorAssignmentId, status);
      setFormDraftView((current) =>
        current.kind === 'manage'
          ? {
              kind: 'manage',
              items: current.items?.map((item) =>
                item.id === data.id ? { ...item, status: data.status, version: data.version } : item,
              ),
            }
          : current,
      );
      setMessage(message);
    });
  }

  function deactivateActiveFormTemplate(id: string) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message } = await changeFormTemplateUsage(id, actorAssignmentId, 'INACTIVE');
      setFormDraftView({ kind: 'active' });
      setMessage(message);
      const items = await getActiveFormTemplates(actorAssignmentId);
      setFormDraftView({ kind: 'active', items });
    });
  }

  function openFormReview(id: string) {
    setFormDraftView({ kind: 'review', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const draft = await getFormTemplateReviewDetail(id, actorAssignmentId);
      setFormDraftView({ kind: 'review', id, draft });
    });
  }

  function decideFormReview(draft: FormTemplateReviewDetail, input: FormTemplateReviewDecision) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message } = await reviewFormTemplate(draft, input, actorAssignmentId);
      setFormDraftView({ kind: 'queue' });
      setMessage(message);
      const items = await getFormTemplateReviewQueue(actorAssignmentId);
      setFormDraftView({ kind: 'queue', items });
    });
  }

  function sendFormDraftForReview(draft: FormTemplateDraftDetail) {
    return actWithAssignment(async (actorAssignmentId) => {
      const { message } = await submitFormTemplateDraft(
        draft.id,
        draft.version,
        actorAssignmentId,
      );
      setFormDraftView({ kind: 'list' });
      setMessage(message);
      const drafts = await getFormTemplateDrafts(actorAssignmentId);
      setFormDraftView({ kind: 'list', drafts });
    });
  }

  function openFormDraft(id: string) {
    setFormDraftView({ kind: 'detail', id });
    return actWithAssignment(async (actorAssignmentId) => {
      const draft = await getFormTemplateDraft(id, actorAssignmentId);
      setFormDraftView({ kind: 'detail', id, draft });
    });
  }

  function openFormCreator() {
    setFormDraftView({ kind: 'create' });
    return loadFormPresets();
  }

  function openFormEditor(draft: FormTemplateDraftDetail) {
    setFormDraftView({ kind: 'edit', draft });
    return loadFormPresets();
  }

  function renderFormTemplates() {
    const formViews = (
      <nav className="form-template-views" aria-label="Chế độ xem biểu mẫu">
        <button
          type="button"
          className="secondary"
          aria-pressed={formDraftView.kind === 'list'}
          disabled={busy}
          onClick={() => void loadFormDrafts()}
        >
          Mẫu nháp
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={formDraftView.kind === 'queue'}
          disabled={busy}
          onClick={() => void loadFormReviewQueue()}
        >
          Kiểm duyệt mẫu
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={formDraftView.kind === 'active'}
          disabled={busy}
          onClick={() => void loadActiveFormTemplates()}
        >
          Mẫu đang sử dụng
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={formDraftView.kind === 'manage'}
          disabled={busy}
          onClick={() => void loadManagedFormTemplates()}
        >
          Quản lý mẫu
        </button>
      </nav>
    );
    const backToDrafts = (
      <button
        type="button"
        className="back"
        disabled={busy}
        onClick={() => void loadFormDrafts()}
      >
        <span aria-hidden="true">←</span> Danh sách mẫu nháp
      </button>
    );

    const presetsLoading = (
      <section className="card template-gallery" aria-label="Danh mục mẫu">
        <Feedback error={error} />
        {busy && <p role="status">Đang tải mẫu có sẵn…</p>}
        {!busy && error && error.status !== 403 && (
          <button
            className="secondary"
            type="button"
            onClick={() => void loadFormPresets()}
          >
            Tải lại danh mục
          </button>
        )}
      </section>
    );

    if (formDraftView.kind === 'edit') {
      const { draft } = formDraftView;
      return (
        <>
          <button
            type="button"
            className="back"
            disabled={busy}
            onClick={() => void openFormDraft(draft.id)}
          >
            <span aria-hidden="true">←</span> Chi tiết mẫu nháp
          </button>
          <PageHeading title="Chỉnh sửa mẫu nháp">
            Đang chỉnh phiên bản {draft.version}.
          </PageHeading>
          {formPresets && formTargetUnits ? (
            <FormTemplateEditor
              key={`${draft.id}:${draft.version}`}
              initialDraft={draft}
              presets={formPresets}
              targetUnits={formTargetUnits}
              busy={busy}
              error={error}
              onSubmit={({ name, fields, targetOrganizationalUnitId, leaveDaysConfig }) =>
                actWithAssignment(async (actorAssignmentId) => {
                  const { data, message } = await updateFormTemplateDraft(
                    draft.id,
                    {
                      expectedVersion: draft.version,
                      name,
                      fields,
                      targetOrganizationalUnitId,
                      leaveDaysConfig,
                    },
                    actorAssignmentId,
                  );
                  setFormDraftView({ kind: 'detail', id: draft.id, draft: data });
                  setMessage(message);
                })
              }
            />
          ) : (
            presetsLoading
          )}
        </>
      );
    }

    if (formDraftView.kind === 'detail') {
      const { id, draft } = formDraftView;
      return (
        <>
          {backToDrafts}
          <PageHeading title="Chi tiết mẫu nháp" />
          <Feedback message={message} />
          <FormTemplateDraftDetails
            draft={draft}
            busy={busy}
            error={error}
            onRetry={() => openFormDraft(id)}
            onEdit={openFormEditor}
            onSubmitForReview={sendFormDraftForReview}
            onPublish={(draft) => publishDraft(draft, 'initial')}
            onDelete={(draft) => deleteDraft(draft, 'initial')}
          />
        </>
      );
    }

    if (formDraftView.kind === 'create') {
      return (
        <>
          {backToDrafts}
          <PageHeading title="Tạo mẫu nháp" />
          {formPresets && formTargetUnits ? (
            <FormTemplateEditor
              presets={formPresets}
              targetUnits={formTargetUnits}
              busy={busy}
              error={error}
              created={createdFormTemplate}
              onSubmit={(input) =>
                actWithAssignment(async (actorAssignmentId) => {
                  setCreatedFormTemplate(
                    await createFormTemplate(input, actorAssignmentId),
                  );
                })
              }
              onNewDraft={() => {
                setCreatedFormTemplate(undefined);
                setError(undefined);
              }}
              onOpenDraft={openFormDraft}
            />
          ) : (
            presetsLoading
          )}
        </>
      );
    }

    if (formDraftView.kind === 'queue') {
      return (
        <>
          <PageHeading title="Hàng chờ kiểm duyệt" />
          {formViews}
          <Feedback message={message} />
          <FormTemplateReviewQueue
            items={formDraftView.items}
            busy={busy}
            error={error}
            onReload={loadFormReviewQueue}
            onOpen={openFormReview}
          />
        </>
      );
    }

    if (formDraftView.kind === 'active') {
      return (
        <>
          <PageHeading title="Mẫu đang sử dụng" />
          {formViews}
          <Feedback message={message} />
          <ActiveFormTemplates
            items={formDraftView.items}
            busy={busy}
            error={error}
            onReload={loadActiveFormTemplates}
            onOpen={openActiveFormTemplate}
          />
        </>
      );
    }

    if (formDraftView.kind === 'manage') {
      return (
        <>
          <PageHeading title="Quản lý mẫu biểu" />
          {formViews}
          <Feedback message={message} />
          <ManagedFormTemplates
            items={formDraftView.items}
            busy={busy}
            error={error}
            onReload={loadManagedFormTemplates}
            onChangeUsage={changeManagedFormTemplateUsage}
            onOpenHistory={openManagedFormTemplateHistory}
            onOpenRevisions={openManagedFormTemplateRevisions}
            onWorkingDraft={openManagedWorkingDraft}
          />
        </>
      );
    }

    if (formDraftView.kind === 'manage-working') {
      const { id, draft, editing } = formDraftView;
      return (
        <>
          <button
            type="button" className="back" disabled={busy}
            onClick={() => editing
              ? setFormDraftView({ kind: 'manage-working', id, draft })
              : void loadManagedFormTemplates()}
          >
            <span aria-hidden="true">←</span> {editing ? 'Bản nháp' : 'Quản lý mẫu'}
          </button>
          <PageHeading title={editing ? 'Chỉnh sửa bản nháp' : 'Bản nháp phiên bản mới'} />
          <Feedback message={message} />
          {editing && draft ? (
            formPresets ? (
              <FormTemplateEditor
                key={`${id}:${draft.version}`}
                presets={formPresets}
                initialDraft={draft}
                targetUnits={[draft.targetOrganizationalUnit]}
                fixedTarget
                busy={busy}
                error={error}
                onSubmit={({ name, fields, leaveDaysConfig }) => actWithAssignment(async (actorAssignmentId) => {
                  const { data, message } = await saveFormTemplateWorkingDraft(
                    id, { name, fields, leaveDaysConfig, expectedVersion: draft.version }, actorAssignmentId,
                  );
                  setFormDraftView({ kind: 'manage-working', id, draft: data });
                  setMessage(message);
                })}
              />
            ) : (
              <section className="card employee-directory">
                <Feedback error={error} />
                {busy ? <p role="status">Đang tải danh mục trường…</p> : (
                  <button type="button" className="secondary" onClick={() => void editManagedWorkingDraft(draft)}>Tải lại danh mục</button>
                )}
              </section>
            )
          ) : (
            <WorkingFormTemplateDetails
              draft={draft} busy={busy} error={error} onEdit={editManagedWorkingDraft}
              onSubmit={sendManagedWorkingDraft} onPublish={(draft) => publishDraft(draft, 'working')}
              onDelete={(draft) => deleteDraft(draft, 'working')}
            />
          )}
        </>
      );
    }

    if (formDraftView.kind === 'manage-history') {
      const { id, history } = formDraftView;
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void loadManagedFormTemplates()}>
            <span aria-hidden="true">←</span> Quản lý mẫu
          </button>
          <PageHeading title="Lịch sử xử lý mẫu" />
          <ManagedFormTemplateHistoryView
            history={history}
            busy={busy}
            error={error}
            onRetry={() => openManagedFormTemplateHistory(id)}
          />
        </>
      );
    }

    if (formDraftView.kind === 'manage-revisions') {
      const { id, revisions, selectedVersion, detail } = formDraftView;
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void loadManagedFormTemplates()}>
            <span aria-hidden="true">←</span> Quản lý mẫu
          </button>
          <PageHeading title="Phiên bản mẫu biểu" />
          <ManagedFormTemplateRevisionsView
            revisions={revisions}
            selectedVersion={selectedVersion}
            detail={detail}
            busy={busy}
            error={error}
            onRetry={() => revisions && selectedVersion !== undefined
              ? openManagedFormTemplateRevision(revisions, selectedVersion)
              : openManagedFormTemplateRevisions(id)}
            onOpen={(version) => revisions && void openManagedFormTemplateRevision(revisions, version)}
          />
        </>
      );
    }

    if (formDraftView.kind === 'active-detail') {
      const { id, template } = formDraftView;
      return (
        <>
          <button
            type="button"
            className="back"
            disabled={busy}
            onClick={() => void loadActiveFormTemplates()}
          >
            <span aria-hidden="true">←</span> Mẫu đang sử dụng
          </button>
          <PageHeading title="Chi tiết mẫu đang sử dụng" />
          <ActiveFormTemplateDetails
            key={id}
            template={template}
            busy={busy}
            error={error}
            onRetry={() => openActiveFormTemplate(id)}
            onDeactivate={() => deactivateActiveFormTemplate(id)}
          />
        </>
      );
    }

    if (formDraftView.kind === 'review') {
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void loadFormReviewQueue()}>
            <span aria-hidden="true">←</span> Hàng chờ kiểm duyệt
          </button>
          <PageHeading title="Kiểm duyệt mẫu biểu" />
          <FormTemplateReviewDetails key={formDraftView.id} draft={formDraftView.draft} busy={busy} error={error} onReview={decideFormReview} />
        </>
      );
    }

    return (
      <>
        <PageHeading title="Mẫu nháp đã lưu">
          Các bản nháp được tạo bằng phân công đang chọn.
        </PageHeading>
        {formViews}
        <Feedback message={message} />
        <FormTemplateDrafts
          drafts={formDraftView.drafts}
          busy={busy}
          error={error}
          onReload={loadFormDrafts}
          onCreate={openFormCreator}
          onOpen={openFormDraft}
        />
      </>
    );
  }

  function renderRequests() {
    if (requestView.kind === 'template') {
      const { id, requestId, template, copiedFrom } = requestView;
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void (copiedFrom ? openSubmittedRequest(copiedFrom.id) : loadRequestTemplates())}>
            <span aria-hidden="true">←</span> {copiedFrom ? 'Đơn đã từ chối' : 'Chọn mẫu'}
          </button>
          <PageHeading title="Điền đơn mới">
            {copiedFrom && template && (copiedFrom.templateVersion !== template.version
              ? 'Các trường còn tương thích đã được điền từ đơn cũ. Hãy kiểm tra lại nội dung trước khi gửi.'
              : 'Nội dung được điền từ đơn đã từ chối. Bạn có thể sửa trước khi lưu hoặc gửi.')}
          </PageHeading>
          {template ? (
            <RequestEditor
              key={requestId}
              template={template}
              dateRanges={template.dateRanges}
              initialValues={copiedFrom?.values}
              canSave={template.canCreateRequest}
              canSubmit={template.canSubmitRequest}
              busy={busy}
              error={error}
              onSave={(values, files) => createDraftFromActiveTemplate(template, values, files)}
              onSend={(values, files) => sendNewRequest(template, requestId, values, files)}
            />
          ) : (
            <section className="card employee-directory" aria-busy={busy}>
              <Feedback error={error} />
              {busy && <p role="status">Đang tải mẫu đơn…</p>}
              {error && ![403, 404].includes(error.status) && (
                <button type="button" className="secondary" onClick={() => void openRequestTemplate(id)}>
                  Thử tải lại
                </button>
              )}
            </section>
          )}
        </>
      );
    }

    if (requestView.kind === 'request-draft') {
      const { id, draft } = requestView;
      const revising = draft?.request.status === 'NEEDS_REVISION';
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void (revising ? openSubmittedRequest(id) : loadRequestDrafts())}>
            <span aria-hidden="true">←</span> {revising ? 'Chi tiết đơn' : 'Đơn nháp'}
          </button>
          <PageHeading title={revising ? 'Bổ sung đơn' : 'Đơn nháp'} />
          {draft ? (
            <RequestEditor
              key={id}
              template={draft.request.formData.template}
              dateRanges={draft.dateRanges}
              initialValues={draft.request.formData.values}
              attachmentDraft={{
                files: draft.request.attachments,
                download: actorAssignment ? { path: '/requests/' + encodeURIComponent(id), actorAssignmentId: actorAssignment.id } : undefined,
                onUpload: draft.canEdit ? (files) => changeDraftFiles(draft, files) : undefined,
                onRemove: draft.canEdit ? (fileId) => changeDraftFiles(draft, fileId) : undefined,
              }}
              revisionReason={draft.revisionReason}
              message={draft.message}
              canSave={draft.canEdit}
              canSubmit={draft.canSubmit}
              busy={busy}
              error={error}
              onReload={() => openRequestDraft(id)}
              onCancel={draft.canCancel ? () => cancelDraftRequest(id) : undefined}
              onSave={(values) => saveDraftValues(draft, values)}
              onSend={(values) => sendRequestDraft(draft.request, values)}
            />
          ) : (
            <section className="card employee-directory" aria-busy={busy}>
              <Feedback error={error} />
              {busy && <p role="status">Đang tải đơn nháp…</p>}
              {error && ![403, 404].includes(error.status) && (
                <button type="button" className="secondary" onClick={() => void openRequestDraft(id)}>
                  Thử tải lại
                </button>
              )}
            </section>
          )}
        </>
      );
    }

    if (requestView.kind === 'request-progress') {
      const { id, progress } = requestView;
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void openSubmittedRequest(id)}>
            <span aria-hidden="true">←</span> Chi tiết đơn
          </button>
          <PageHeading title="Tiến trình duyệt" />
          <SubmittedRequestProgress
            progress={progress}
            busy={busy}
            error={error}
            onReload={() => openRequestProgress(id)}
            actorAssignmentId={actorAssignment?.id}
          />
        </>
      );
    }

    if (requestView.kind === 'submitted-request' || requestView.kind === 'request-submitted') {
      return (
        <>
          <button type="button" className="back" disabled={busy} onClick={() => void loadSubmittedRequests()}>
            <span aria-hidden="true">←</span> Đơn đã gửi
          </button>
          <PageHeading title="Đơn đã gửi" />
          {requestView.kind === 'request-submitted' ? (
            <RequestSubmitted
              submission={requestView.submission}
              busy={busy}
              onOpen={() => openSubmittedRequest(requestView.submission.request.id)}
            />
          ) : (
            <SubmittedRequestDetails
              detail={requestView.detail}
              actorAssignmentId={actorAssignment?.id}
              busy={busy}
              error={error}
              message={message}
              onRetry={() => openSubmittedRequest(requestView.id)}
              onProgress={() => openRequestProgress(requestView.id)}
              onRevise={() => openRequestDraft(requestView.id)}
              onCopy={startFromRejectedRequest}
              onCancel={cancelSubmittedRequest}
            />
          )}
        </>
      );
    }

    return (
      <>
        <PageHeading title={preview?.view === 'new' && requestView.kind === 'catalog' ? 'Tạo đơn' : 'Đơn của tôi'} />
        {!(preview?.view === 'new' && requestView.kind === 'catalog') && <nav className="form-template-views" aria-label="Chế độ xem đơn">
          <button type="button" className="secondary" aria-pressed={requestView.kind === 'catalog'} disabled={busy} onClick={() => void loadRequestTemplates()}>
            Tạo đơn
          </button>
          <button type="button" className="secondary" aria-pressed={requestView.kind === 'request-drafts'} disabled={busy} onClick={() => void loadRequestDrafts()}>
            Đơn nháp
          </button>
          <button type="button" className="secondary" aria-pressed={requestView.kind === 'submitted-requests'} disabled={busy} onClick={() => void loadSubmittedRequests()}>
            Đơn đã gửi
          </button>
        </nav>}
        {requestView.kind === 'catalog' ? (
          <ActiveFormTemplates
            items={requestView.items}
            busy={busy}
            error={error}
            onReload={loadRequestTemplates}
            onOpen={openRequestTemplate}
            forRequest
          />
        ) : requestView.kind === 'request-drafts' ? (
          <RequestDraftList
            items={requestView.items}
            busy={busy}
            error={error}
            message={message}
            onReload={loadRequestDrafts}
            onOpen={openRequestDraft}
          />
        ) : (
          <SubmittedRequestList
            items={requestView.items}
            busy={busy}
            error={error}
            onReload={loadSubmittedRequests}
            onOpen={openSubmittedRequest}
          />
        )}
      </>
    );
  }

  function loadEmployees() {
    setEmployees(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setEmployees(await getEmployees(actorAssignmentId));
    });
  }

  function loadSystemRoles() {
    setSystemRoles(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setSystemRoles(await getSystemRoles(actorAssignmentId));
    });
  }

  function loadOrganization() {
    setUnitForm(undefined);
    setPositionForm(undefined);
    setOrganization(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      const [units, positions] = await Promise.all([
        getOrganizationUnits(actorAssignmentId),
        getOrganizationPositions(actorAssignmentId),
      ]);
      setOrganization({ units, positions });
    });
  }

  function loadOrganizationChart() {
    setOrganizationChart(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setOrganizationChart(await getOrganizationChart(actorAssignmentId));
    });
  }

  function selectOrganizationView(view: OrganizationView) {
    if (organizationView === view) return;
    setOrganizationView(view);
    if (view === 'chart') {
      void loadOrganizationChart();
    } else {
      void loadOrganization();
    }
  }

  function openOrganizationUnitForm(form: UnitFormSelection) {
    setError(undefined);
    setMessage('');
    setUnitForm(form);
  }

  function closeOrganizationUnitForm() {
    setError(undefined);
    setUnitForm(undefined);
  }

  function saveOrganizationUnit(payload: Payload) {
    return actWithAssignment(async (actorAssignmentId) => {
      if (!unitForm) return;
      const { name, type } = payload;
      const parentId = payload.parentId || null;
      let reply: { message: string; data: OrganizationUnit };
      switch (unitForm.kind) {
        case 'edit': {
          const { unit } = unitForm;
          reply = await updateOrganizationUnit(
            unit.id,
            {
              ...(name.trim() !== unit.name && { name }),
              ...(type !== unit.type && { type }),
              ...(parentId !== unit.parentId && { parentId }),
            },
            actorAssignmentId,
          );
          break;
        }
        case 'status':
          reply = await updateOrganizationUnitStatus(
            unitForm.unit.id,
            unitForm.unit.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
            actorAssignmentId,
          );
          break;
        case 'create':
          reply = await createOrganizationUnit(
            { name, type, ...(parentId && { parentId }) },
            actorAssignmentId,
          );
          break;
      }
      setOrganization(
        (current) =>
          current && {
            ...current,
            units:
              unitForm.kind === 'create'
                ? [...current.units, reply.data]
                : current.units.map((unit) =>
                    unit.id === reply.data.id ? reply.data : unit,
                  ),
          },
      );
      closeOrganizationUnitForm();
      setMessage(reply.message);
    });
  }

  function openOrganizationPositionForm(form: PositionFormSelection) {
    setError(undefined);
    setMessage('');
    setPositionForm(form);
  }

  function closeOrganizationPositionForm() {
    setError(undefined);
    setPositionForm(undefined);
  }

  function saveOrganizationPosition({ name, type }: Payload) {
    const form = positionForm;
    if (!form) return Promise.resolve();
    return actWithAssignment(async (actorAssignmentId) => {
      let reply: { message: string; data: OrganizationPosition };
      switch (form.kind) {
        case 'edit':
          reply = await updateOrganizationPosition(
            form.position.id,
            {
              ...(name.trim() !== form.position.name && { name }),
              ...(type !== form.position.type && { type }),
            },
            actorAssignmentId,
          );
          break;
        case 'status':
          reply = await updateOrganizationPositionStatus(
            form.position.id,
            form.position.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
            actorAssignmentId,
          );
          break;
        case 'create':
          reply = await createOrganizationPosition(
            { name, type },
            actorAssignmentId,
          );
          break;
      }
      setOrganization(
        (current) =>
          current && {
            ...current,
            positions: (
              form.kind === 'create'
                ? [...current.positions, reply.data]
                : current.positions.map((position) =>
                    position.id === reply.data.id ? reply.data : position,
                  )
            ).sort(
              (left, right) =>
                left.name.localeCompare(right.name, 'vi') ||
                left.id.localeCompare(right.id),
            ),
          },
      );
      closeOrganizationPositionForm();
      setMessage(reply.message);
    });
  }

  async function refreshAssignmentHistory(id: string, actorAssignmentId: string) {
    setAssignmentHistory(undefined);
    try {
      setAssignmentHistory({ data: await getAssignmentHistory(id, actorAssignmentId) });
    } catch (failure) {
      if (failure instanceof AuthError && failure.status === 401) {
        throw failure;
      }
      const error =
        failure instanceof AuthError
          ? failure
          : new AuthError('Không thể tải lịch sử phân công. Em thử lại nhé.');
      setAssignmentHistory({ error });
    }
  }

  function openEmployee(id: string) {
    setSelectedEmployeeId(id);
    setEmployeeDetails(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setEmployeeDetails(await getEmployee(id, actorAssignmentId));
      await refreshAssignmentHistory(id, actorAssignmentId);
    });
  }

  function closeEmployee() {
    setSelectedEmployeeId(undefined);
    setEmployeeDetails(undefined);
    setAssignmentHistory(undefined);
    closeAssignmentForm();
  }

  function openAssignmentForm(kind: AssignmentFormKind) {
    setAssignmentFormKind(kind);
    return actWithAssignment(async (actorAssignmentId) => {
      setAssignmentOptions(await getAssignmentOptions(actorAssignmentId));
    });
  }

  function closeAssignmentForm() {
    setAssignmentFormKind(undefined);
    setTransferAssignment(undefined);
    setManagerAssignment(undefined);
    setAssignmentOptions(undefined);
    setError(undefined);
    setMessage('');
  }

  function openManagerForm(assignment: EmployeeDetails['assignments'][number]) {
    setError(undefined);
    setMessage('');
    setManagerAssignment(assignment);
  }

  function saveAssignmentManager(
    userId: string,
    assignmentId: string,
    managerAssignmentId: string | null,
  ) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await updateAssignmentManager(assignmentId, managerAssignmentId, actorAssignmentId);
      closeAssignmentForm();
      setMessage(reply.message);
      setEmployeeDetails(await getEmployee(userId, actorAssignmentId));
    });
  }

  function openTransferForm(
    assignment: EmployeeDetails['assignments'][number],
  ) {
    setTransferAssignment(assignment);
    return actWithAssignment(async (actorAssignmentId) => {
      setAssignmentOptions(await getAssignmentOptions(actorAssignmentId));
    });
  }

  function transferEmployeeAssignment(
    userId: string,
    assignmentId: string,
    payload: Payload,
  ) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await requestAssignmentTransfer(
        assignmentId,
        {
          organizationalUnitId: payload.organizationalUnitId,
          positionId: payload.positionId,
          ...(payload.actingUserId && {
            actingUserId: payload.actingUserId,
            actingUntil: payload.actingUntil + '+07:00',
          }),
        },
        actorAssignmentId,
      );
      closeAssignmentForm();
      setMessage(reply.message);
      const { assignment, previousAssignmentId } = reply.data;
      setEmployeeDetails((current) =>
        current?.id === userId
          ? {
              ...current,
              assignments: [
                ...current.assignments.filter(
                  (item) => item.id !== previousAssignmentId,
                ),
                assignment,
              ].sort(
                (left, right) =>
                  Number(right.isPrimary) - Number(left.isPrimary) ||
                  Date.parse(right.startedAt) - Date.parse(left.startedAt) ||
                  left.id.localeCompare(right.id),
              ),
            }
          : current,
      );
      if (assignment.isPrimary) {
        setEmployees((current) =>
          current?.map((item) =>
            item.id === userId
              ? { ...item, primaryAssignment: assignment }
              : item,
          ),
        );
      }
      await refreshAssignmentHistory(userId, actorAssignmentId);
    });
  }

  function addPrimaryAssignment(id: string, payload: Payload) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await createPrimaryAssignment(id, payload, actorAssignmentId);
      closeAssignmentForm();
      setMessage(reply.message);
      setEmployeeDetails((current) =>
        current?.id === id
          ? { ...current, assignments: [reply.data, ...current.assignments] }
          : current,
      );
      setEmployees((current) =>
        current?.map((employee) =>
          employee.id === id
            ? { ...employee, primaryAssignment: reply.data }
            : employee,
        ),
      );

      const [details, summaries] = await Promise.all([
        getEmployee(id, actorAssignmentId),
        getEmployees(actorAssignmentId),
      ]);
      setEmployeeDetails(details);
      setEmployees(summaries);
    });
  }

  function addConcurrentAssignment(id: string, payload: Payload) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await createConcurrentAssignment(
        id,
        {
          organizationalUnitId: payload.organizationalUnitId,
          positionId: payload.positionId,
          ...(payload.startedAt && { startedAt: payload.startedAt + '+07:00' }),
          ...(payload.endedAt && { endedAt: payload.endedAt + '+07:00' }),
        },
        actorAssignmentId,
      );
      closeAssignmentForm();
      const now = Date.now();
      const alreadyEnded =
        reply.data.endedAt && Date.parse(reply.data.endedAt) <= now;
      if (Date.parse(reply.data.startedAt) > now) {
        setMessage(
          reply.message + ' Phân công sẽ xuất hiện khi đến thời điểm bắt đầu.',
        );
      } else if (alreadyEnded) {
        setMessage(
          reply.message + ' Phân công đã kết thúc theo thời gian em chọn.',
        );
      } else {
        setMessage(reply.message);
      }
      setEmployeeDetails(await getEmployee(id, actorAssignmentId));
      if (alreadyEnded) {
        await refreshAssignmentHistory(id, actorAssignmentId);
      }
    });
  }

  function finishConcurrentAssignment(userId: string, assignmentId: string) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await endConcurrentAssignment(assignmentId, actorAssignmentId);
      setEmployeeDetails((current) =>
        current?.id === userId
          ? {
              ...current,
              assignments: current.assignments.filter(
                (assignment) => assignment.id !== reply.data.id,
              ),
            }
          : current,
      );
      setMessage(reply.message);
      await refreshAssignmentHistory(userId, actorAssignmentId);
    });
  }

  function changeEmployeeStatus(id: string, status: ManagedEmployeeStatus) {
    return actWithAssignment(async (actorAssignmentId) => {
      const reply = await updateEmployeeStatus(id, status, actorAssignmentId);
      const updated = reply.data;

      if (account && account.id === updated.id && updated.status === 'LOCKED') {
        closeEmployee();
        setEmployees(undefined);
        guest(account.email, 'Tài khoản của bạn đã bị khóa.');
        return;
      }

      setEmployeeDetails((current) =>
        current?.id === updated.id ? { ...current, ...updated } : current,
      );
      setEmployees((current) =>
        current?.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
      setMessage(reply.message);
    });
  }

  function loadProvisioning() {
    setCreatedEmployee(undefined);
    setProvisioningOptions(undefined);
    return actWithAssignment(async (actorAssignmentId) => {
      setProvisioningOptions(await getProvisioningOptions(actorAssignmentId));
    });
  }

  if (preview?.parentOrigin && !account) {
    return (
      <main className="workspace-main workspace-frame-state">
        <p role="status">{loading ? 'Đang tải không gian làm việc…' : 'Phiên đăng nhập đã hết hạn. Vui lòng tải lại Apro để đăng nhập.'}</p>
      </main>
    );
  }

  if (account) {
    const needsNewPassword = account.mustChangePassword === true;
    const currentSection = needsNewPassword ? 'security' : section;
    const initials = account.fullName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();

    return (
      <div className={preview ? 'workspace workspace-embedded' : 'workspace'}>
        <aside className="workspace-sidebar">
          <Brand />
          {!needsNewPassword && (
            <p className="workspace-assignment" role="status">
              {actorAssignment ? (
                <>
                  <strong>{actorAssignment.position.name}</strong>
                  <span>{actorAssignment.organizationalUnit.name}</span>
                </>
              ) : (
                'Chọn phân công trong mục Tài khoản.'
              )}
            </p>
          )}
          {!needsNewPassword && (
            <nav aria-label="Không gian làm việc" className="workspace-nav">
              <button
                type="button"
                aria-current={section === 'account' ? 'page' : undefined}
                onClick={() => selectSection('account')}
                disabled={busy}
              >
                Tài khoản
              </button>
              <button
                type="button"
                aria-current={section === 'security' ? 'page' : undefined}
                onClick={() => selectSection('security')}
                disabled={busy}
              >
                Bảo mật
              </button>
              <button
                type="button"
                aria-current={section === 'employees' ? 'page' : undefined}
                onClick={() => selectSection('employees')}
                disabled={busy || !actorAssignment}
              >
                Nhân viên
              </button>
              <button
                type="button"
                aria-current={section === 'organization' ? 'page' : undefined}
                onClick={() => selectSection('organization')}
                disabled={busy || !actorAssignment}
              >
                Cơ cấu tổ chức
              </button>
              <button
                type="button"
                aria-current={section === 'roles' ? 'page' : undefined}
                onClick={() => selectSection('roles')}
                disabled={busy || !actorAssignment}
              >
                Vai trò & quyền
              </button>
              <button
                type="button"
                aria-current={section === 'provisioning' ? 'page' : undefined}
                onClick={() => selectSection('provisioning')}
                disabled={busy || !actorAssignment}
              >
                Cấp tài khoản
              </button>
              <div className="workspace-document-nav" role="group" aria-label="Đơn, mẫu biểu và quy trình">
                <button
                  type="button"
                  aria-current={section === 'requests' ? 'page' : undefined}
                  onClick={() => selectSection('requests')}
                  disabled={busy || !actorAssignment}
                >
                  Đơn của tôi
                </button>
                <button
                  type="button"
                  aria-current={section === 'approval-inbox' ? 'page' : undefined}
                  onClick={() => selectSection('approval-inbox')}
                  disabled={busy || !actorAssignment}
                >
                  Hàng chờ duyệt
                </button>
                <button
                  type="button"
                  aria-current={section === 'notifications' ? 'page' : undefined}
                  onClick={() => selectSection('notifications')}
                  disabled={busy || !actorAssignment}
                >
                  Thông báo
                </button>
                <button
                  type="button"
                  aria-current={section === 'request-audit' ? 'page' : undefined}
                  onClick={() => selectSection('request-audit')}
                  disabled={busy || !actorAssignment}
                >
                  Nhật ký đơn
                </button>
                <button
                  type="button"
                  aria-current={section === 'form-templates' ? 'page' : undefined}
                  onClick={() => selectSection('form-templates')}
                  disabled={busy || !actorAssignment}
                >
                  Mẫu biểu
                </button>
                <button
                  type="button"
                  aria-current={section === 'workflows' ? 'page' : undefined}
                  onClick={() => selectSection('workflows')}
                  disabled={busy || !actorAssignment}
                >
                  Quy trình
                </button>
              </div>
            </nav>
          )}
          <button
            type="button"
            className="logout"
            onClick={() => void logout()}
            disabled={busy}
          >
            Đăng xuất <span aria-hidden="true">↗</span>
          </button>
        </aside>
        <main className="workspace-main">
          {currentSection === 'account' ? (
            <>
              <PageHeading title="Tài khoản của tôi">
                Xem thông tin hồ sơ và quản lý mật khẩu.
              </PageHeading>
              <Feedback error={error} />
              <section className="card" aria-labelledby="profile-title">
                <div className="profile-summary">
                  <span className="avatar" aria-hidden="true">
                    {initials || 'A'}
                  </span>
                  <div>
                    <h2 id="profile-title">{account.fullName}</h2>
                    <p>{account.email}</p>
                  </div>
                  <span className="session">
                    <i aria-hidden="true" /> Đang đăng nhập
                  </span>
                </div>
                <dl className="profile-details">
                  <div>
                    <dt>Họ và tên</dt>
                    <dd>{account.fullName}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{account.email}</dd>
                  </div>
                </dl>
              </section>
              <MyAssignments
                key={account.id}
                actorAssignmentId={actorAssignment?.id}
                busy={busy}
                onLoaded={initializeAssignment}
                onSelect={selectActorAssignment}
              />
              <section
                className="card security-summary"
                aria-labelledby="security-title"
              >
                <div>
                  <h2 id="security-title">Bảo mật</h2>
                  <p>Đổi mật khẩu cho tài khoản của em.</p>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => selectSection('security')}
                  disabled={busy}
                >
                  Đổi mật khẩu <span aria-hidden="true">→</span>
                </button>
              </section>
            </>
          ) : currentSection === 'security' ? (
            <>
              {!needsNewPassword && (
                <button
                  type="button"
                  className="back"
                  onClick={() => selectSection('account')}
                  disabled={busy}
                >
                  <span aria-hidden="true">←</span> Tài khoản
                </button>
              )}
              <PageHeading
                title={
                  needsNewPassword ? 'Đặt mật khẩu lần đầu' : 'Đổi mật khẩu'
                }
              >
                {needsNewPassword
                  ? 'Dùng mật khẩu tạm trong email để đặt mật khẩu mới. Sau đó, em đăng nhập lại bằng mật khẩu mới.'
                  : 'Sau khi đổi mật khẩu, em sẽ đăng nhập lại bằng mật khẩu mới.'}
              </PageHeading>
              <section
                className="card security-form"
                aria-label="Biểu mẫu đổi mật khẩu"
              >
                <Form
                  label="Lưu mật khẩu mới"
                  busy={busy}
                  error={error}
                  onSubmit={(payload) =>
                    act(async () => {
                      const newPassword = confirmedPassword(payload);
                      const reply = await callAuth('/auth/password', {
                        currentPassword: payload.currentPassword,
                        newPassword,
                      });
                      guest(
                        account.email,
                        reply.message ?? 'Đổi mật khẩu thành công.',
                      );
                    }, true)
                  }
                >
                  <Field
                    name="currentPassword"
                    label={
                      needsNewPassword
                        ? 'Mật khẩu tạm từ email'
                        : 'Mật khẩu hiện tại'
                    }
                    type="password"
                    autoComplete="current-password"
                    error={fields.currentPassword}
                  />
                  <NewPasswordFields errors={fields} />
                </Form>
              </section>
            </>
          ) : currentSection === 'employees' && selectedEmployeeId ? (
            <>
              <button
                type="button"
                className="back"
                onClick={closeEmployee}
                disabled={busy}
              >
                <span aria-hidden="true">←</span> Danh sách nhân viên
              </button>
              <PageHeading title="Chi tiết nhân viên" />
              <EmployeeDetail
                employee={employeeDetails}
                assignmentHistory={assignmentHistory}
                actorAssignmentId={actorAssignment?.id}
                busy={busy}
                error={
                  assignmentFormKind || transferAssignment || managerAssignment
                    ? undefined
                    : error
                }
                message={message}
                onChangeStatus={changeEmployeeStatus}
                onAddAssignment={openAssignmentForm}
                onEndAssignment={finishConcurrentAssignment}
                onTransferAssignment={openTransferForm}
                onUpdateManager={openManagerForm}
                onReloadAssignmentHistory={() =>
                  actWithAssignment((actorAssignmentId) =>
                    refreshAssignmentHistory(selectedEmployeeId, actorAssignmentId),
                  )
                }
                assignmentForm={
                  managerAssignment && actorAssignment ? (
                    <AssignmentManagerForm
                      key={managerAssignment.id}
                      assignment={managerAssignment}
                      actorAssignmentId={actorAssignment.id}
                      candidates={(employees ?? []).filter((employee) => employee.id !== selectedEmployeeId)}
                      busy={busy}
                      error={error}
                      onClose={closeAssignmentForm}
                      onSubmit={(managerAssignmentId) =>
                        saveAssignmentManager(selectedEmployeeId, managerAssignment.id, managerAssignmentId)
                      }
                    />
                  ) : transferAssignment ? (
                    <TransferAssignmentForm
                      assignment={transferAssignment}
                      options={assignmentOptions}
                      candidates={(employees ?? []).filter(
                        (employee) =>
                          employee.id !== selectedEmployeeId &&
                          employee.status === 'ACTIVE',
                      )}
                      busy={busy}
                      error={error}
                      onClose={closeAssignmentForm}
                      onSubmit={(payload) =>
                        transferEmployeeAssignment(
                          selectedEmployeeId,
                          transferAssignment.id,
                          payload,
                        )
                      }
                    />
                  ) : (
                    assignmentFormKind && (
                      <AssignmentForm
                        kind={assignmentFormKind}
                        options={assignmentOptions}
                        busy={busy}
                        error={error}
                        onClose={closeAssignmentForm}
                        onSubmit={(payload) =>
                          assignmentFormKind === 'primary'
                            ? addPrimaryAssignment(selectedEmployeeId, payload)
                            : addConcurrentAssignment(selectedEmployeeId, payload)
                        }
                      />
                    )
                  )
                }
              />
            </>
          ) : currentSection === 'employees' ? (
            <>
              <PageHeading title="Nhân viên" />
              <EmployeeDirectory
                employees={employees}
                busy={busy}
                error={error}
                onReload={loadEmployees}
                onOpen={openEmployee}
              />
            </>
          ) : currentSection === 'organization' ? (
            <>
              <PageHeading title="Cơ cấu tổ chức" />
              <nav className="organization-views" aria-label="Chế độ xem cơ cấu tổ chức">
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={organizationView === 'directory'}
                  disabled={busy || Boolean(unitForm || positionForm)}
                  onClick={() => selectOrganizationView('directory')}
                >
                  Đơn vị và chức danh
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={organizationView === 'chart'}
                  disabled={busy || Boolean(unitForm || positionForm)}
                  onClick={() => selectOrganizationView('chart')}
                >
                  Sơ đồ nhân sự
                </button>
              </nav>
              {organizationView === 'chart' ? (
                <OrganizationChart
                  units={organizationChart}
                  busy={busy}
                  error={error}
                  onReload={loadOrganizationChart}
                />
              ) : (
                <OrganizationDirectory
                  units={organization?.units}
                  positions={organization?.positions}
                  busy={busy}
                  error={error}
                  onReload={loadOrganization}
                  message={message}
                  unitForm={unitForm}
                  onOpenUnitForm={openOrganizationUnitForm}
                  onCloseUnitForm={closeOrganizationUnitForm}
                  onSaveUnit={saveOrganizationUnit}
                  positionForm={positionForm}
                  onOpenPositionForm={openOrganizationPositionForm}
                  onClosePositionForm={closeOrganizationPositionForm}
                  onSavePosition={saveOrganizationPosition}
                />
              )}
            </>
          ) : currentSection === 'roles' ? (
            <>
              <PageHeading title="Vai trò & quyền" />
              <RoleDirectory
                key={actorAssignment?.id}
                actorAssignmentId={actorAssignment?.id}
                roles={systemRoles}
                busy={busy}
                error={error}
                onSaved={(role) => {
                  setSystemRoles((current) =>
                    [
                      ...(current ?? []).filter(({ id }) => id !== role.id),
                      role,
                    ].sort(
                      (left, right) => left.name.localeCompare(right.name, 'vi'),
                    ),
                  );
                  notifyPreviewSessionChange();
                }}
                onReload={loadSystemRoles}
              />
            </>
          ) : currentSection === 'form-templates' ? (
            renderFormTemplates()
          ) : currentSection === 'requests' ? (
            renderRequests()
          ) : currentSection === 'request-audit' ? (
            <>
              <PageHeading title="Nhật ký đơn" />
              <RequestAudit
                result={requestAudit}
                busy={busy}
                error={error}
                assignments={availableAssignments}
                actorAssignmentId={actorAssignment?.id}
                onSelectAssignment={selectActorAssignment}
                onLookup={loadRequestAudit}
              />
            </>
          ) : currentSection === 'notifications' ? (
            <>
              <PageHeading title="Thông báo" />
              <Notifications
                inbox={notificationInbox}
                busy={busy}
                error={error}
                message={message}
                assignments={availableAssignments}
                actorAssignmentId={actorAssignment?.id}
                onSelectAssignment={selectActorAssignment}
                onReload={loadNotifications}
                onOpen={openNotification}
                onMarkRead={readNotification}
              />
            </>
          ) : currentSection === 'approval-inbox' ? (
            approvalTask ? (
              <>
                <button type="button" className="back" disabled={busy} onClick={() => void loadApprovalInbox()}>
                  <span aria-hidden="true">←</span> Hàng chờ duyệt
                </button>
                <PageHeading title="Chi tiết nhiệm vụ duyệt" />
                <ApprovalTaskDetails
                  key={approvalTask.taskId}
                  detail={approvalTask.detail}
                  actorAssignmentId={actorAssignment?.id}
                  currentStep={approvalTask.currentStep}
                  busy={busy}
                  error={error}
                  message={message}
                  onReload={() => openApprovalTask(approvalTask.taskId)}
                  onApprove={(comment) => decideCurrentTask(approvalTask.taskId, { kind: 'approve', comment })}
                  onReject={(reason) => decideCurrentTask(approvalTask.taskId, { kind: 'reject', reason })}
                />
              </>
            ) : (
              <>
                <PageHeading title="Hàng chờ duyệt" />
                <ApprovalInbox
                  items={approvalInbox}
                  busy={busy}
                  error={error}
                  onReload={loadApprovalInbox}
                  onOpen={openApprovalTask}
                  assignments={availableAssignments}
                  actorAssignmentId={actorAssignment?.id}
                  onSelectAssignment={selectActorAssignment}
                />
              </>
            )
          ) : currentSection === 'workflows' ? (
            <>
              <PageHeading title="Quy trình phê duyệt" />
              <WorkflowWorkspace
                key={actorAssignment?.id}
                catalog={workflowCatalog}
                onClearFeedback={() => {
                  setError(undefined);
                  setMessage('');
                }}
                busy={busy}
                error={error}
                message={message}
                run={actWithAssignment}
                onMessage={setMessage}
                onReload={loadWorkflowWorkspace}
              />
            </>
          ) : (
            <>
              <PageHeading title="Cấp tài khoản nhân viên">
                Thêm tài khoản và phân công chính cho nhân viên.
              </PageHeading>
              <EmployeeProvisioning
                options={provisioningOptions}
                created={createdEmployee}
                busy={busy}
                error={error}
                onReload={loadProvisioning}
                onSubmit={(payload) =>
                  actWithAssignment(async (actorAssignmentId) => {
                    setCreatedEmployee(await createEmployee(payload, actorAssignmentId));
                  })
                }
              />
            </>
          )}
        </main>
      </div>
    );
  }

  const guestForm = { busy, error };
  const emailField = (
    <Field
      name="email"
      label="Email"
      type="email"
      value={email}
      autoComplete="email"
      placeholder="ten@congty.vn"
      onChange={(event) => setEmail(event.target.value)}
      error={fields.email}
    />
  );

  return (
    <div className="auth-layout">
      <aside className="auth-hero">
        <Brand />
        <div className="hero-copy">
          <p>Không gian làm việc nội bộ</p>
          <div>
            Chào mừng
            <br />
            đến với Apro<span>.</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-content">
          {loading ? (
            <p role="status" className="muted">
              Đang kiểm tra phiên đăng nhập…
            </p>
          ) : (
            <>
              {page !== 'login' && (
                <button
                  type="button"
                  className="back"
                  disabled={busy}
                  onClick={() => open('login')}
                >
                  <span aria-hidden="true">←</span> Về đăng nhập
                </button>
              )}
              {page === 'login' && (
                <>
                  <PageHeading title="Đăng nhập">
                    Dùng email làm việc để truy cập Apro.
                  </PageHeading>
                  {sessionError && (
                    <div className="session-error">
                      <Feedback error={sessionError} />
                      <button
                        type="button"
                        className="text-link"
                        disabled={busy}
                        onClick={() => void restoreSession()}
                      >
                        Kiểm tra lại phiên
                      </button>
                    </div>
                  )}
                  <Feedback message={message} />
                  <Form
                    key="login"
                    label="Đăng nhập"
                    {...guestForm}
                    onSubmit={(payload) =>
                      act(async () => {
                        const user = readAccount(
                          await callAuth('/auth/login', payload),
                        );
                        setSessionError(undefined);
                        setSection('account');
                        setActorAssignment(undefined);
                        setAccount(user);
                      })
                    }
                  >
                    {emailField}
                    <Field
                      name="password"
                      label="Mật khẩu"
                      type="password"
                      autoComplete="current-password"
                      error={fields.password}
                    />
                    <button
                      className="text-link forgot-link"
                      type="button"
                      disabled={busy}
                      onClick={() => open('forgot')}
                    >
                      Quên mật khẩu?
                    </button>
                  </Form>
                  <details className="demo">
                    <summary>Tài khoản thử nghiệm</summary>
                    <div className="demo-options">
                      {demoAccounts.map(([label, address]) => (
                        <button
                          key={address}
                          className="secondary"
                          title={address}
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setError(undefined);
                            setEmail(address);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </details>
                </>
              )}
              {page === 'forgot' && (
                <>
                  <PageHeading title="Quên mật khẩu">
                    Nhập email tài khoản để yêu cầu mã đặt lại mật khẩu.
                  </PageHeading>
                  <Form
                    key="forgot"
                    label="Gửi mã xác thực"
                    {...guestForm}
                    onSubmit={(payload) =>
                      act(() => requestCode(payload.email.trim()))
                    }
                  >
                    {emailField}
                  </Form>
                </>
              )}
              {page === 'reset' && (
                <>
                  <PageHeading title="Đặt lại mật khẩu">
                    Dùng mã xác thực và tạo mật khẩu mới cho{' '}
                    <strong>{email}</strong>.
                  </PageHeading>
                  <Feedback message={message} />
                  <Form
                    key="reset"
                    label="Đặt lại mật khẩu"
                    {...guestForm}
                    onSubmit={(payload) =>
                      act(async () => {
                        const newPassword = confirmedPassword(payload);
                        const reply = await callAuth('/auth/reset-password', {
                          email,
                          otp: payload.otp,
                          newPassword,
                        });
                        open('reset-done', reply.message);
                      })
                    }
                  >
                    <Field
                      name="otp"
                      label="Mã OTP"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      hint="Nhập 6 chữ số trong email. Mã có hiệu lực 10 phút."
                      error={fields.otp}
                    />
                    <NewPasswordFields errors={fields} />
                  </Form>
                  <div className="recovery-actions">
                    <button
                      type="button"
                      className="text-link"
                      disabled={busy || secondsLeft > 0}
                      onClick={() => void act(() => requestCode(email))}
                    >
                      {secondsLeft > 0
                        ? 'Gửi lại mã sau ' + secondsLeft + ' giây'
                        : 'Gửi lại mã'}
                    </button>
                    <button
                      type="button"
                      className="text-link"
                      disabled={busy}
                      onClick={() => open('forgot')}
                    >
                      Đổi email
                    </button>
                  </div>
                  <p className="local-inbox">
                    Đang chạy local?{' '}
                    <a href={inboxUrl} target="_blank" rel="noreferrer">
                      Mở hộp thư Mailpit ↗
                    </a>
                  </p>
                </>
              )}
              {page === 'reset-done' && (
                <>
                  <div className="success-mark" aria-hidden="true">
                    ✓
                  </div>
                  <PageHeading title="Đã đặt lại mật khẩu">
                    {message}
                  </PageHeading>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => open('login')}
                  >
                    Đăng nhập bằng mật khẩu mới
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
