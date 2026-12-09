import { useId, useState } from 'react';
import {
  activateWorkflow, addWorkflowStep, AuthError, copyActiveWorkflowDraft, createWorkflowDraft, getActiveFormTemplates, getManagedFormTemplates,
  deleteWorkflowStep, getOrganizationChart, getWorkflow, getWorkflows, reorderWorkflowSteps, updateWorkflowStep,
  getOrganizationPositions, getSystemRoles, updateWorkflowConditions,
  type NewWorkflowStep, type OrganizationChartUnit, type Payload, type ProvisioningOption, type WorkflowApproverRule,
  type WorkflowConditions, type WorkflowDetail, type WorkflowStep, type WorkflowSummary, type WorkflowTemplateState,
} from './api';
import { fieldDisplay } from './form-template-presets';
import { Feedback, Field, Form, OptionField } from './forms';
import { WorkflowConditionForm, WorkflowConditionSummary } from './WorkflowConditions';
import './workflow-studio.css';

type TemplateChoice = {
  id: string;
  name: string;
  code?: string;
  version?: number;
  status?: WorkflowTemplateState['status'];
  unit?: string;
};

type ReferenceType = 'ASSIGNMENT' | 'POSITION' | 'ROLE';
type ApproverDirectory = Record<ReferenceType, ProvisioningOption[]>;
const emptyDirectory: ApproverDirectory = { ASSIGNMENT: [], POSITION: [], ROLE: [] };

export type WorkflowCatalog = {
  templates: TemplateChoice[];
  approvers: ApproverDirectory;
  limited: boolean;
};

function assignmentOptions(units: OrganizationChartUnit[]): ProvisioningOption[] {
  return units.flatMap((unit) => [
    ...unit.members.flatMap((employee) => employee.assignments.map((assignment) => ({
      id: assignment.id,
      name: `${employee.fullName} · ${assignment.position.name} · ${unit.name}`,
    }))),
    ...assignmentOptions(unit.children),
  ]);
}

export async function loadWorkflowCatalog(actorAssignmentId: string): Promise<WorkflowCatalog> {
  const [managed, active, chart, positions, roles] = await Promise.allSettled([
    getManagedFormTemplates(actorAssignmentId),
    getActiveFormTemplates(actorAssignmentId),
    getOrganizationChart(actorAssignmentId),
    getOrganizationPositions(actorAssignmentId),
    getSystemRoles(actorAssignmentId),
  ]);

  for (const result of [managed, active, chart, positions, roles]) {
    if (result.status === 'rejected' && result.reason instanceof AuthError && result.reason.status === 401) {
      throw result.reason;
    }
  }
  const templates = new Map<string, TemplateChoice>();
  if (active.status === 'fulfilled') {
    for (const item of active.value) {
      templates.set(item.id, { id: item.id, name: item.name, code: item.code, version: item.version, unit: item.targetOrganizationalUnit.name, status: 'ACTIVE' });
    }
  }
  if (managed.status === 'fulfilled') {
    for (const item of managed.value) {
      templates.set(item.id, { id: item.id, name: item.name, code: item.code, version: item.version, unit: item.targetOrganizationalUnit.name, status: item.status });
    }
  }
  return {
    templates: [...templates.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    approvers: {
      ASSIGNMENT: chart.status === 'fulfilled'
        ? assignmentOptions(chart.value).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
        : [],
      POSITION: positions.status === 'fulfilled' ? positions.value.filter(({ status }) => status === 'ACTIVE') : [],
      ROLE: roles.status === 'fulfilled' ? roles.value.filter(({ isActive }) => isActive) : [],
    },
    limited: managed.status === 'rejected' && active.status === 'rejected',
  };
}

type WorkspaceView =
  | { kind: 'library' }
  | { kind: 'versions'; template: TemplateChoice; items?: WorkflowSummary[] }
  | { kind: 'detail'; template: TemplateChoice; id: string; detail?: WorkflowDetail };

const statuses = { DRAFT: 'Bản nháp', ACTIVE: 'Đang sử dụng', INACTIVE: 'Ngừng sử dụng' };
const modes = {
  ALL: 'Tất cả người duyệt đồng ý',
  ANY: 'Một người duyệt đồng ý',
};
const directManagerLabel = 'Quản lý trực tiếp của người nộp';
const referenceLabels = { ASSIGNMENT: 'Phân công', POSITION: 'Chức danh', ROLE: 'Vai trò' };
const referenceTypes = ['ASSIGNMENT', 'POSITION', 'ROLE'] as const;

function isReferenceType(type: string): type is ReferenceType {
  return type === 'ASSIGNMENT' || type === 'POSITION' || type === 'ROLE';
}
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';

function WorkflowStatus({ status, historical = false }: { status: WorkflowSummary['status']; historical?: boolean }) {
  return <span className="wf-status" data-status={historical ? 'INACTIVE' : status}>{historical ? 'Phiên bản mẫu trước' : statuses[status]}</span>;
}

export function WorkflowWorkspace({
  catalog, busy, error, message, run, onMessage, onClearFeedback, onReload,
}: {
  catalog?: WorkflowCatalog;
  busy: boolean;
  error?: AuthError;
  message: string;
  run: (task: (actorAssignmentId: string) => Promise<void>) => Promise<void>;
  onMessage: (message: string) => void;
  onClearFeedback: () => void;
  onReload: () => Promise<void>;
}) {
  const [view, setView] = useState<WorkspaceView>({ kind: 'library' });
  const [search, setSearch] = useState('');
  const candidates = catalog?.approvers ?? emptyDirectory;

  function openTemplate(template: TemplateChoice) {
    setView({ kind: 'versions', template });
    return run(async (actor) => {
      const { data: items, template: current } = await getWorkflows(template.id, actor);
      setView({ kind: 'versions', template: { ...template, ...current }, items });
    });
  }

  function openWorkflow(template: TemplateChoice, id: string) {
    setView({ kind: 'detail', template, id });
    return run(async (actor) => {
      const detail = await getWorkflow(id, actor);
      setView({ kind: 'detail', template, id, detail });
    });
  }

  function openCreatedDraft(template: TemplateChoice, create: (actorAssignmentId: string) => Promise<{ data: { id: string }; message: string }>) {
    return run(async (actor) => {
      const { data, message } = await create(actor);
      setView({ kind: 'detail', template, id: data.id });
      onMessage(message);
      const detail = await getWorkflow(data.id, actor);
      setView({ kind: 'detail', template, id: data.id, detail });
    });
  }

  async function saveStep(
    workflowId: string,
    request: (actorAssignmentId: string) => Promise<{ data: WorkflowStep; message: string }>,
  ) {
    let saved: WorkflowStep | undefined;
    await run(async (actor) => {
      const { data, message } = await request(actor);
      saved = data;
      setView((current) => {
        if (current.kind !== 'detail' || current.id !== workflowId || !current.detail) return current;
        const steps = current.detail.steps.some(({ id }) => id === data.id)
          ? current.detail.steps.map((step) => step.id === data.id ? data : step)
          : [...current.detail.steps, data];
        return { ...current, detail: { ...current.detail, steps } };
      });
      onMessage(message);
    });
    return saved;
  }

  async function saveStepOrder(workflowId: string, request: (actor: string) => Promise<{ data: WorkflowStep[]; message: string }>) {
    let saved: WorkflowStep[] | undefined;
    await run(async (actor) => {
      const { data, message } = await request(actor);
      saved = data;
      setView((current) => current.kind === 'detail' && current.id === workflowId && current.detail
        ? { ...current, detail: { ...current.detail, steps: data } }
        : current);
      onMessage(message);
    });
    return saved;
  }

  async function enableWorkflow(workflowId: string) {
    let activated = false;
    await run(async (actor) => {
      const { data, message } = await activateWorkflow(workflowId, actor);
      setView((current) => current.kind === 'detail' && current.id === workflowId && current.detail
        ? { ...current, detail: { ...current.detail, status: data.status } }
        : current);
      onMessage(message);
      activated = true;
    });
    return activated;
  }

  if (view.kind === 'detail') {
    return (
      <div className="wf-workspace">
        <button className="back" type="button" disabled={busy} onClick={() => void openTemplate(view.template)}>
          <span aria-hidden="true">←</span> Phiên bản quy trình
        </button>
        <Feedback message={message} />
        {view.detail ? (
          <WorkflowStudio key={view.id} workflow={view.detail} candidates={candidates} busy={busy} error={error}
            onAdd={(input) => saveStep(view.id, (actor) => addWorkflowStep(view.id, input, actor))}
            onUpdate={(stepId, changes) => saveStep(view.id, (actor) => updateWorkflowStep(view.id, stepId, changes, actor))}
            onConditions={(stepId, input) => saveStep(view.id, (actor) => updateWorkflowConditions(view.id, stepId, input, actor))}
            onReorder={(expected, order) => saveStepOrder(view.id, (actor) => reorderWorkflowSteps(view.id, expected, order, actor))}
            onRemove={(stepId) => saveStepOrder(view.id, (actor) => deleteWorkflowStep(view.id, stepId, actor))}
            templateChoice={view.template}
            onOpenCurrent={() => openTemplate(view.template)}
            onReloadDetail={() => openWorkflow(view.template, view.id)}
            onCopyDraft={() => openCreatedDraft(view.template, (actor) => copyActiveWorkflowDraft(view.id, actor))}
            onActivate={() => enableWorkflow(view.id)}
            onClearFeedback={onClearFeedback} />
        ) : (
          <section className="wf-panel" aria-busy={busy}>
            <Feedback error={error} />
            {busy ? <p role="status">Đang tải quy trình…</p> : (
              <button type="button" className="secondary" onClick={() => void openWorkflow(view.template, view.id)}>Tải lại quy trình</button>
            )}
          </section>
        )}
      </div>
    );
  }

  if (view.kind === 'versions') {
    const { template, items } = view;
    const version = template.version;
    const current = items?.filter((item) => version === undefined || item.templateVersion === version) ?? [];
    const history = items?.filter((item) => version !== undefined && item.templateVersion !== version) ?? [];
    function renderVersions(versions: WorkflowSummary[], historical = false) {
      return (
        <ul className="wf-versions">
          {versions.map((item) => (
            <li key={item.id}>
              <button type="button" className="wf-version" disabled={busy} onClick={() => void openWorkflow(template, item.id)}
                aria-label={`Mở quy trình phiên bản ${item.version} của mẫu phiên bản ${item.templateVersion}`}>
                <span><strong>Quy trình v{item.version}</strong><small>{item.templateRevision.name} · Mẫu v{item.templateVersion}</small></span>
                <span className="wf-version-meta">
                  <WorkflowStatus status={item.status} historical={historical} />
                  <small>{dateFormat.format(new Date(item.createdAt))}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      );
    }
    return (
      <div className="wf-workspace">
        <button className="back" type="button" disabled={busy} onClick={() => {
          setView({ kind: 'library' });
          void onReload();
        }}><span aria-hidden="true">←</span> Danh mục mẫu</button>
        <section className="wf-panel" aria-labelledby="workflow-versions-heading" aria-busy={busy}>
          <header className="wf-toolbar">
            <div>
              <h2 id="workflow-versions-heading">{template.name}</h2>
              {template.code && <p className="wf-meta">{template.code}{template.unit && ' · ' + template.unit}</p>}
            </div>
            {version !== undefined && template.status === 'ACTIVE' && (
              <button className="primary" type="button" disabled={busy || !items} onClick={() => void openCreatedDraft(template, (actor) => createWorkflowDraft(template.id, version, actor))}>
                Tạo quy trình cho mẫu v{version}
              </button>
            )}
          </header>
          {items && version !== undefined && (
            <p className="wf-meta">
              Mẫu v{version}{template.status === 'ACTIVE' ? ' · Đang sử dụng' : template.status === 'INACTIVE' ? ' · Đã ngừng sử dụng' : ' · Chưa đưa vào sử dụng'}
            </p>
          )}
          <Feedback error={error} message={message} />
          {busy && !items && <p role="status">Đang tải phiên bản quy trình…</p>}
          {error && !busy && !items && <button type="button" className="secondary" onClick={() => void openTemplate(template)}>Tải lại danh sách</button>}
          {items && !current.length && (
            <p className="wf-empty">{version === undefined ? 'Mẫu này chưa có quy trình.' : `Mẫu v${version} chưa có quy trình.`}</p>
          )}
          {!!current.length && renderVersions(current)}
          {!!history.length && (
            <details className="wf-template-fields wf-version-history">
              <summary>Quy trình của các phiên bản mẫu trước ({history.length})</summary>
              {renderVersions(history, true)}
            </details>
          )}
        </section>
      </div>
    );
  }

  const term = search.trim().toLocaleLowerCase('vi');
  const templates = catalog?.templates.filter((item) =>
    `${item.name} ${item.code} ${item.unit}`.toLocaleLowerCase('vi').includes(term),
  ) ?? [];
  return (
    <div className="wf-workspace">
      <div className="wf-toolbar wf-catalog-toolbar">
        <label className="wf-search">
          <span>Tìm mẫu biểu</span>
          <input type="search" value={search} placeholder="Tên, mã mẫu hoặc đơn vị" onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>Tải lại danh mục</button>
      </div>
      <Feedback error={error} />
      {busy && !catalog && <p role="status">Đang tải danh mục mẫu…</p>}
      {catalog?.limited && <p className="wf-meta">Không tải được danh mục mẫu. Bạn có thể mở bằng ID mẫu.</p>}
      {catalog && !catalog.limited && templates.length === 0 && (
        <p className="wf-empty">{term ? 'Không tìm thấy mẫu phù hợp.' : 'Chưa có mẫu nào trong danh mục của phân công đang chọn.'}</p>
      )}
      <div className="wf-library">
        {templates.map((template) => (
          <article className="wf-panel wf-library-card" key={template.id}>
            <div className="wf-toolbar">
              <span className="wf-meta">{template.code}</span>
              {(template.status === 'ACTIVE' || template.status === 'INACTIVE') && <WorkflowStatus status={template.status} />}
            </div>
            <h2>{template.name}</h2>
            <p className="wf-meta">{template.unit} · Mẫu v{template.version}</p>
            <button type="button" className="secondary" disabled={busy}
              aria-label={`Xem quy trình · ${template.name}`} onClick={() => void openTemplate(template)}>
              Xem quy trình <span aria-hidden="true">→</span>
            </button>
          </article>
        ))}
      </div>
      <details className="wf-panel wf-manual">
        <summary>Mở bằng ID mẫu</summary>
        <Form label="Mở danh sách quy trình" busy={busy} onSubmit={({ templateId }) => openTemplate({
          id: templateId, name: 'Phiên bản quy trình',
        })}>
          <Field name="templateId" label="ID mẫu biểu" pattern={uuid} />
        </Form>
      </details>
    </div>
  );
}

function approverName(rule: WorkflowApproverRule, directory: ApproverDirectory) {
  if (rule.type === 'DIRECT_MANAGER') return directManagerLabel;
  if (rule.type === 'MANAGER_LEVEL') return `Quản lý cấp ${rule.level} của người nộp`;
  const value = ruleValue(rule);
  return directory[rule.type].find(({ id }) => id === value)?.name ?? `${referenceLabels[rule.type]} ${value}`;
}

function WorkflowStudio({ workflow, candidates, busy, error, onAdd, onUpdate, onConditions, onReorder, onRemove, templateChoice, onOpenCurrent, onReloadDetail, onCopyDraft, onActivate, onClearFeedback }: {
  workflow: WorkflowDetail;
  candidates: ApproverDirectory;
  busy: boolean;
  error?: AuthError;
  onAdd: (input: NewWorkflowStep) => Promise<WorkflowStep | undefined>;
  onUpdate: (stepId: string, changes: Partial<NewWorkflowStep>) => Promise<WorkflowStep | undefined>;
  onConditions: (stepId: string, input: WorkflowConditions) => Promise<WorkflowStep | undefined>;
  onReorder: (expected: string[], order: string[]) => Promise<WorkflowStep[] | undefined>;
  onRemove: (stepId: string) => Promise<WorkflowStep[] | undefined>;
  templateChoice: TemplateChoice;
  onOpenCurrent: () => Promise<void>;
  onReloadDetail: () => Promise<void>;
  onCopyDraft: () => Promise<void>;
  onActivate: () => Promise<boolean>;
  onClearFeedback: () => void;
}) {
  const [selectedStepId, setSelectedStepId] = useState(workflow.steps[0]?.id);
  const [panel, setPanel] = useState<'view' | 'add' | 'edit' | 'conditions'>('view');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const { fields, leaveDaysConfig } = workflow.templateRevision;
  const conditionFields = leaveDaysConfig
    ? [...fields, { key: '@leaveDays', label: 'Số ngày nghỉ', type: 'NUMBER' as const, options: [], isRequired: true }]
    : fields;
  const currentTemplate = workflow.templateRevision.template;
  const loadedVersion = currentTemplate.version ?? templateChoice.version;
  const version = typeof loadedVersion === 'number' && Number.isSafeInteger(loadedVersion) && loadedVersion > 0
    ? loadedVersion : undefined;
  const templateStatus = currentTemplate.status ?? templateChoice.status;
  const needsTemplateInfo = version === undefined || templateStatus === undefined;
  const isOlderTemplate = version !== undefined && version !== workflow.templateVersion;
  const configurationExpired = error?.code === 'WORKFLOW_TEMPLATE_VERSION_CHANGED';
  const canEditSteps = workflow.status === 'DRAFT' && !needsTemplateInfo && !isOlderTemplate && !configurationExpired;
  const templateIssue = templateStatus === 'INACTIVE' ? 'Mẫu đang ngừng sử dụng.'
    : templateStatus !== 'ACTIVE' ? 'Mẫu chưa được đưa vào sử dụng.' : undefined;
  const activationHint = templateIssue ?? (workflow.steps.length === 0 ? 'Thêm ít nhất một bước để kích hoạt.' : undefined);
  const actionHint = workflow.status === 'ACTIVE' ? templateIssue : activationHint;
  const showActivationConfirm = confirmActivate && !needsTemplateInfo && !isOlderTemplate && !configurationExpired && !activationHint;
  const selectedIndex = workflow.steps.findIndex(({ id }) => id === selectedStepId);
  const selectedStep = workflow.steps[selectedIndex];

  function showPanel(next: typeof panel) {
    onClearFeedback();
    setConfirmDelete(false);
    setConfirmActivate(false);
    setPanel(next);
  }

  function moveStep(direction: -1 | 1) {
    const expected = workflow.steps.map(({ id }) => id);
    const target = selectedIndex + direction;
    const order = [...expected];
    [order[selectedIndex], order[target]] = [order[target], order[selectedIndex]];
    return onReorder(expected, order);
  }

  async function removeSelectedStep() {
    if (!selectedStep) return;
    const steps = await onRemove(selectedStep.id);
    if (!steps) return;
    setConfirmDelete(false);
    setSelectedStepId(steps[Math.min(selectedIndex, steps.length - 1)]?.id);
  }

  function showSavedStep(saved: WorkflowStep | undefined) {
    if (!saved) return;
    setSelectedStepId(saved.id);
    setPanel('view');
  }

  return (
    <>
      <section className="wf-panel wf-toolbar" aria-label="Thông tin quy trình">
        <div>
          <h2>{workflow.templateRevision.name}</h2>
          <p className="wf-meta">{workflow.templateRevision.template.code} · Mẫu v{workflow.templateVersion} · Quy trình v{workflow.version}</p>
        </div>
        <div className="template-management-actions">
          <WorkflowStatus status={workflow.status} historical={isOlderTemplate} />
          {isOlderTemplate || configurationExpired ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void onOpenCurrent()}>
              {configurationExpired ? 'Tải lại danh sách quy trình' : `Xem quy trình cho mẫu v${version}`}
            </button>
          ) : needsTemplateInfo ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void onReloadDetail()}>
              Tải lại thông tin mẫu
            </button>
          ) : workflow.status === 'ACTIVE' ? (
            <button type="button" className="primary" disabled={busy || Boolean(templateIssue)}
              onClick={() => void onCopyDraft()}>Tạo bản nháp chỉnh sửa</button>
          ) : (
            <button type="button" className="primary" disabled={busy || Boolean(activationHint) || confirmActivate} onClick={() => {
              showPanel('view');
              setConfirmActivate(true);
            }}>Kích hoạt quy trình</button>
          )}
        </div>
        {isOlderTemplate ? (
          <p className="wf-meta">Quy trình này thuộc mẫu v{workflow.templateVersion}. Mẫu hiện hành là v{version}.</p>
        ) : needsTemplateInfo ? (
          <p className="wf-meta">Vui lòng tải lại để lấy thông tin mẫu hiện hành.</p>
        ) : actionHint && <p className="wf-meta">{actionHint}</p>}
      </section>
      {showActivationConfirm && (
        <section className="wf-panel" aria-label="Xác nhận kích hoạt">
          <Feedback error={error} />
          <p>Kích hoạt <strong>quy trình v{workflow.version}</strong> cho <strong>mẫu v{workflow.templateVersion}</strong>? Bản đang hoạt động của mẫu sẽ chuyển sang ngừng sử dụng.</p>
          <div className="template-management-actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => showPanel('view')}>Hủy</button>
            <button type="button" className="primary" disabled={busy} onClick={async () => {
              if (await onActivate()) setConfirmActivate(false);
            }}>Xác nhận kích hoạt</button>
          </div>
        </section>
      )}
      <div className="wf-studio">
        <section className="wf-canvas" aria-label="Sơ đồ quy trình" aria-busy={busy}>
          <header className="wf-toolbar">
            <h3>Sơ đồ quy trình</h3>
            <span className="wf-meta">{workflow.steps.length} bước</span>
          </header>
          <div className="wf-flow">
            <ol className="wf-chain">
              <li><span className="wf-terminal">Bắt đầu</span></li>
              {workflow.steps.map((step) => (
                <li key={step.id}>
                  <button type="button" className="wf-node" aria-pressed={panel !== 'add' && selectedStepId === step.id}
                    disabled={busy} onClick={() => { setSelectedStepId(step.id); showPanel('view'); }}>
                    <span className="wf-number">{step.stepIndex}</span>
                    <span><strong>{step.name}</strong><small>{modes[step.mode]}{step.conditions && ' · Có điều kiện'}</small></span>
                  </button>
                </li>
              ))}
              {canEditSteps && (
                <li>
                  <button type="button" className="wf-add" aria-expanded={panel === 'add'} disabled={busy || panel === 'add'} onClick={() => showPanel('add')}>
                    <span aria-hidden="true">+</span> Thêm bước duyệt
                  </button>
                </li>
              )}
              <li><span className="wf-terminal">Kết thúc</span></li>
            </ol>
          </div>
        </section>
        <aside className="wf-panel wf-inspector" aria-label="Cấu hình bước" aria-busy={busy}>
          {canEditSteps && panel === 'conditions' && selectedStep ? (
            <WorkflowConditionForm key={selectedStep.id} step={selectedStep} fields={conditionFields}
              busy={busy} error={error} onCancel={() => showPanel('view')}
              onSave={async (input) => showSavedStep(await onConditions(selectedStep.id, input))} />
          ) : canEditSteps && panel !== 'view' ? (
            <WorkflowStepForm
              key={panel === 'edit' ? selectedStep?.id : 'new'}
              step={panel === 'edit' ? selectedStep : undefined}
              candidates={candidates}
              busy={busy}
              error={error}
              onCancel={() => showPanel('view')}
              onCreate={async (input) => showSavedStep(await onAdd(input))}
              onUpdate={async (stepId, changes) => showSavedStep(await onUpdate(stepId, changes))}
            />
          ) : (
            <>
              {!showActivationConfirm && <Feedback error={error} />}
              <div className="wf-toolbar">
                <h3>{selectedStep ? `Bước ${selectedStep.stepIndex} · ${selectedStep.name}` : 'Cấu hình bước'}</h3>
                {selectedStep && canEditSteps && (
                  <button type="button" className="secondary" disabled={busy} onClick={() => showPanel('edit')}>
                    Sửa bước
                  </button>
                )}
              </div>
              {selectedStep ? (
                <>
                  <p className="wf-meta">{modes[selectedStep.mode]}</p>
                  {canEditSteps && (
                    <div className="template-management-actions">
                      <button type="button" className="secondary" disabled={busy || selectedIndex === 0} onClick={() => void moveStep(-1)}>Lên</button>
                      <button type="button" className="secondary" disabled={busy || selectedIndex === workflow.steps.length - 1} onClick={() => void moveStep(1)}>Xuống</button>
                      <button type="button" className="secondary status-lock-action" disabled={busy || confirmDelete}
                        onClick={() => { onClearFeedback(); setConfirmDelete(true); }}>Xóa bước</button>
                    </div>
                  )}
                  {confirmDelete && canEditSteps && (
                    <section className="employee-status-confirm" aria-label="Xác nhận xóa bước">
                      <p>Xóa bước “{selectedStep.name}” khỏi bản nháp?</p>
                      <div className="employee-status-confirm-buttons">
                        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Hủy</button>
                        <button type="button" className="secondary status-lock-action" disabled={busy}
                          onClick={() => void removeSelectedStep()}>Xác nhận xóa</button>
                      </div>
                    </section>
                  )}
                  <h4>Người duyệt</h4>
                  <ul className="wf-approvers">
                    {selectedStep.approverRules.map((rule) => (
                      <li key={rule.type + ':' + ruleValue(rule)}>{approverName(rule, candidates)}</li>
                    ))}
                  </ul>
                  {selectedStep.slaMinutes != null && (
                    <div className="wf-template-fields">
                      <h4>Thời hạn xử lý</h4>
                      <p>Hạn duyệt {selectedStep.slaMinutes} phút từ khi mở bước.</p>
                      {selectedStep.remindBeforeMinutes != null && (
                        <p>Nhắc trước {selectedStep.remindBeforeMinutes} phút.</p>
                      )}
                      {selectedStep.escalationAssignmentId && (
                        <p>
                          Báo quá hạn cho {candidates.ASSIGNMENT.find(({ id }) =>
                            id === selectedStep.escalationAssignmentId)?.name ?? selectedStep.escalationAssignmentId}.
                        </p>
                      )}
                    </div>
                  )}
                  {selectedStep.stepIndex > 1 && (
                    <div className="wf-template-fields">
                      <div className="wf-toolbar">
                        <h4>Điều kiện chạy bước</h4>
                        {canEditSteps && (
                          <button type="button" className="secondary" disabled={busy} onClick={() => showPanel('conditions')}>
                            Sửa điều kiện
                          </button>
                        )}
                      </div>
                      <WorkflowConditionSummary step={selectedStep} fields={conditionFields} />
                    </div>
                  )}
                </>
              ) : <p className="wf-meta">Quy trình chưa có bước duyệt.</p>}
              <details className="wf-template-fields">
                <summary>Trường của mẫu v{workflow.templateVersion}</summary>
                <ul>
                  {workflow.templateRevision.fields.map((field) => (
                    <li key={field.key}>
                      <strong>{field.label}{field.isRequired ? ' *' : ''}</strong>
                      <small>{fieldDisplay[field.type].name} · {field.key}</small>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

type PendingApprover = 'MANAGER_LEVEL' | ReferenceType;

function ruleValue(rule: WorkflowApproverRule): string {
  switch (rule.type) {
    case 'DIRECT_MANAGER': return '';
    case 'ASSIGNMENT': return rule.assignmentId;
    case 'MANAGER_LEVEL': return String(rule.level);
    case 'POSITION': return rule.positionId;
    case 'ROLE': return rule.roleId;
  }
}

function approverKey(rule: WorkflowApproverRule) {
  return rule.type + ':' + ruleValue(rule);
}

function referenceRule(type: ReferenceType, value: string): WorkflowApproverRule {
  const id = value.toLowerCase();
  switch (type) {
    case 'ASSIGNMENT': return { type, assignmentId: id };
    case 'POSITION': return { type, positionId: id };
    case 'ROLE': return { type, roleId: id };
  }
}

function stepChanges(step: WorkflowStep, input: NewWorkflowStep): Partial<NewWorkflowStep> {
  const sameRules = input.approverRules.length === step.approverRules.length &&
    input.approverRules.every((rule, index) => {
      const original = step.approverRules[index];
      return original.type === rule.type && ruleValue(original) === ruleValue(rule);
    });
  const slaChanged = input.sla !== undefined && (
    (input.sla?.slaMinutes ?? null) !== (step.slaMinutes ?? null) ||
    (input.sla?.remindBeforeMinutes ?? null) !== (step.remindBeforeMinutes ?? null) ||
    (input.sla?.escalationAssignmentId ?? null) !== (step.escalationAssignmentId ?? null)
  );
  return {
    ...(input.name !== step.name && { name: input.name }),
    ...(input.mode !== step.mode && { mode: input.mode }),
    ...(!sameRules && { approverRules: input.approverRules }),
    ...(slaChanged && { sla: input.sla }),
  };
}

function WorkflowStepForm({ step, candidates, busy, error, onCancel, onCreate, onUpdate }: {
  step?: WorkflowStep;
  candidates: ApproverDirectory;
  busy: boolean;
  error?: AuthError;
  onCancel: () => void;
  onCreate: (input: NewWorkflowStep) => Promise<void>;
  onUpdate: (stepId: string, changes: Partial<NewWorkflowStep>) => Promise<void>;
}) {
  const titleId = useId();
  const [formError, setFormError] = useState<AuthError>();
  const [approvers, setApprovers] = useState<WorkflowApproverRule[]>(() =>
    step?.approverRules ?? [{ type: 'DIRECT_MANAGER' }],
  );
  const [pending, setPending] = useState<PendingApprover>();
  const [pendingValue, setPendingValue] = useState('');
  const [slaEnabled, setSlaEnabled] = useState(step?.slaMinutes != null);
  const selectedKeys = new Set(approvers.map(approverKey));
  const escalationOptions = candidates.ASSIGNMENT;
  const savedEscalationId = step?.escalationAssignmentId ?? '';

  function addApprover(rule: WorkflowApproverRule) {
    if (selectedKeys.has(approverKey(rule))) {
      setFormError(new AuthError('Người duyệt này đã có trong danh sách.'));
      return;
    }
    setApprovers((current) => [...current, rule]);
    setPending(undefined);
    setFormError(undefined);
  }

  function chooseApprover(choice: string) {
    const [type, value] = choice.split(':');
    if (type === 'DIRECT_MANAGER') {
      addApprover({ type });
    } else if (type === 'MANAGER_LEVEL' || (isReferenceType(type) && value === 'manual')) {
      setPending(type);
      setPendingValue(type === 'MANAGER_LEVEL' ? '1' : '');
    } else if (isReferenceType(type) && value) {
      addApprover(referenceRule(type, value));
    }
  }

  function pendingApprover() {
    const value = pendingValue.trim();
    if (pending === 'MANAGER_LEVEL') {
      const level = Number(value);
      if (Number.isSafeInteger(level) && level >= 1) return { type: pending, level } as const;
      setFormError(new AuthError('Vui lòng nhập cấp quản lý là số nguyên từ 1 trở lên.'));
    } else if (pending) {
      if (new RegExp('^' + uuid + '$').test(value)) return referenceRule(pending, value);
      setFormError(new AuthError('Vui lòng nhập ID người duyệt hợp lệ.'));
    }
  }

  function submitStep(payload: Payload) {
    setFormError(undefined);
    let approverRules = approvers;
    if (pending) {
      const rule = pendingApprover();
      if (!rule) return;
      if (selectedKeys.has(approverKey(rule))) {
        setFormError(new AuthError('Người duyệt này đã có trong danh sách.'));
        return;
      }
      approverRules = [...approvers, rule];
    }
    if (approverRules.length === 0) {
      setFormError(new AuthError('Vui lòng chọn ít nhất một người duyệt.'));
      return;
    }

    const sla = slaEnabled ? {
      slaMinutes: Number(payload.slaMinutes),
      remindBeforeMinutes: payload.remindBeforeMinutes ? Number(payload.remindBeforeMinutes) : null,
      escalationAssignmentId: payload.escalationAssignmentId?.trim() || null,
    } : null;
    if (sla && sla.remindBeforeMinutes !== null && sla.remindBeforeMinutes >= sla.slaMinutes) {
      setFormError(new AuthError('Số phút nhắc trước phải nhỏ hơn thời hạn duyệt.'));
      return;
    }

    const input: NewWorkflowStep = {
      name: payload.name.trim(),
      mode: payload.mode === 'ANY' ? 'ANY' : 'ALL',
      approverRules,
      sla,
    };

    if (!step) return onCreate(input);
    const changes = stepChanges(step, input);
    if (Object.keys(changes).length === 0) {
      setFormError(new AuthError('Bạn chưa thay đổi nội dung của bước này.'));
      return;
    }
    return onUpdate(step.id, changes);
  }

  return (
    <section aria-labelledby={titleId} onChange={() => setFormError(undefined)}>
      <div className="wf-toolbar">
        <h3 id={titleId}>{step ? `Sửa bước ${step.stepIndex}` : 'Thêm bước duyệt'}</h3>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      </div>
      <Form label={step ? 'Lưu thay đổi' : 'Lưu bước duyệt'} busy={busy} error={formError ?? error}
        onSubmit={submitStep}>
        <Field name="name" label="Tên bước" autoFocus maxLength={120} defaultValue={step?.name} />
        <OptionField name="mode" label="Chế độ duyệt" defaultValue={step?.mode ?? 'ALL'} options={Object.entries(modes).map(([id, name]) => ({ id, name }))} />
        <fieldset className="wf-rules" disabled={busy}>
          <legend>Người duyệt</legend>
          {approvers.length > 0 && (
            <ul className="wf-selected-approvers" aria-label="Người duyệt đã chọn">
              {approvers.map((rule) => {
                const key = approverKey(rule);
                const name = approverName(rule, candidates);
                return (
                  <li key={key}>
                    <span>{name}</span>
                    <button type="button" className="secondary" aria-label={`Bỏ ${name}`} onClick={() => {
                      setFormError(undefined);
                      setApprovers((current) => current.filter((item) => approverKey(item) !== key));
                    }}>Bỏ</button>
                  </li>
                );
              })}
            </ul>
          )}
          {pending ? (
            <div className="wf-approver-input">
              {pending === 'MANAGER_LEVEL' ? (
                <Field name="managerLevel" label="Cấp quản lý" type="number" min={1} max={Number.MAX_SAFE_INTEGER}
                  step={1} autoFocus value={pendingValue} onChange={(event) => setPendingValue(event.target.value)} />
              ) : (
                <Field name="referenceId" label={`ID ${referenceLabels[pending].toLowerCase()} người duyệt`} pattern={uuid}
                  autoFocus value={pendingValue} onChange={(event) => setPendingValue(event.target.value)} />
              )}
              <div className="template-management-actions">
                <button type="button" className="secondary" onClick={() => {
                  setPending(undefined);
                  setFormError(undefined);
                }}>Quay lại</button>
                <button type="button" className="secondary" onClick={() => {
                  const rule = pendingApprover();
                  if (rule) addApprover(rule);
                }}>Thêm vào danh sách</button>
              </div>
            </div>
          ) : (
            <div className="field">
              <select aria-label="Chọn người duyệt" value="" onChange={(event) => chooseApprover(event.target.value)}>
                <option value="" disabled>{approvers.length ? 'Thêm người duyệt' : 'Chọn người duyệt'}</option>
                <optgroup label="Theo quản lý của người nộp">
                  <option value="DIRECT_MANAGER:" disabled={selectedKeys.has('DIRECT_MANAGER:')}>{directManagerLabel}</option>
                  <option value="MANAGER_LEVEL:">Quản lý theo cấp…</option>
                </optgroup>
                {referenceTypes.map((type) => (
                  <optgroup key={type} label={referenceLabels[type]}>
                    {candidates[type].length
                      ? candidates[type].map(({ id, name }) => (
                        <option key={id} value={type + ':' + id} disabled={selectedKeys.has(type + ':' + id)}>{name}</option>
                      ))
                      : <option value={type + ':manual'}>{`Nhập ID ${referenceLabels[type].toLowerCase()}…`}</option>}
                  </optgroup>
                ))}
              </select>
            </div>
          )}
        </fieldset>
        <fieldset className="wf-rules" disabled={busy}>
          <legend>Thời hạn xử lý</legend>
          <label className="wf-sla-toggle">
            <input type="checkbox" checked={slaEnabled} onChange={(event) => setSlaEnabled(event.target.checked)} />
            Đặt thời hạn duyệt
          </label>
          {slaEnabled && (
            <>
              <Field name="slaMinutes" label="Thời hạn duyệt (phút)" type="number" min={1} max={2_147_483_647} step={1}
                defaultValue={step?.slaMinutes ?? ''} />
              <Field name="remindBeforeMinutes" label="Nhắc trước hạn (phút)" type="number" min={1} step={1}
                required={false} defaultValue={step?.remindBeforeMinutes ?? ''} />
              {escalationOptions.length > 0 && (!savedEscalationId || escalationOptions.some(({ id }) => id === savedEscalationId)) ? (
                <OptionField name="escalationAssignmentId" label="Người nhận cảnh báo quá hạn"
                  required={false} emptyLabel="Không gửi cảnh báo quá hạn"
                  defaultValue={savedEscalationId} options={escalationOptions} />
              ) : (
                <Field name="escalationAssignmentId" label="Mã phân công nhận cảnh báo quá hạn"
                  required={false} pattern={uuid} defaultValue={savedEscalationId} />
              )}
            </>
          )}
        </fieldset>
      </Form>
    </section>
  );
}
