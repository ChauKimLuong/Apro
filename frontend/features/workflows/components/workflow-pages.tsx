'use client';
import { Badge, ErrorBox, Loading } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import {
  WorkflowLibrary,
  type WorkflowLibraryFilters,
} from './workflow-library';
import './workflow-pages.css';
import { WorkflowSplitPane } from './workflow-split-pane';
import { useAction } from '@/components/shared/use-action';
import { useEditorHistoryShortcut } from '@/components/shared/use-editor-history-shortcut';
import { useUnsavedNavigation } from '@/components/shared/use-unsaved-navigation';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { FormInputs } from '@/features/forms/components/form-inputs';
import { workflowStepName } from '@/features/workflows/lib/workflow-graph';
import { api } from '@/lib/api/client';
import { copyWorkflow, createWorkflow, loadWorkflow, loadWorkflowDirectory, loadWorkflows, saveWorkflow } from '../api';
import { useResource } from '@/lib/api/use-resource';
import { readEditorDraft, writeEditorDraft, removeEditorDraft } from '@/lib/editor-drafts';
import { isWorkflowDraft } from '../lib/workflow-draft';
import { readWorkflowLayout, writeWorkflowLayout, type WorkflowLayout } from '../lib/workflow-layout';
import { fmtDate } from '@/lib/format';
import { AssignmentPicker } from '@/features/people/components/assignment-picker';
import {
  TbRotateClockwise as ArrowClockwise,
  TbArrowBackUp as ArrowCounterClockwise,
  TbArrowLeft as ArrowLeft,
  TbDeviceFloppy as FloppyDisk,
  TbGitBranch as GitBranch,
  TbListDetails as ListBullets,
  TbPlayerPlay as Play,
  TbPlus as Plus,
  TbRocket as RocketLaunch,
  TbHistory,
  TbAdjustmentsHorizontal,
  TbLayoutSidebarRight,
  TbMaximize,
  TbMinimize,
  TbChevronDown,
  TbArrowDown,
  TbArrowUp,
  TbPlayerPause,
} from 'react-icons/tb';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type {
  Definition,
  Step,
  WorkflowDetail,
  WorkflowDirectory,
  WorkflowListItem,
  WorkflowSimulation,
  WorkflowVersion,
} from '../types';
import { freshStep, operatorLabels } from '../lib/workflow-editor';
import { WorkflowStepEditor } from './workflow-step-editor';
const emptyDirectory: WorkflowDirectory = { assignments: [], positions: [], units: [], roles: [] };
const WorkflowCanvas = dynamic(() => import('./workflow-canvas').then((m) => m.WorkflowCanvas), {
  ssr: false,
  loading: () => (
    <div className="wf-canvas-loading">
      <Loading />
    </div>
  ),
});
function StepChanges({before,after}:{before:Step[];after:Step[]}) {
  // Copies receive new IDs. Match unique names first, then compare the same position.
  const used=new Set<number>();
  const rows=after.map((next,index)=>{
    const previous=before.findIndex((step,i)=>!used.has(i) && step.id===next.id);
    const named=before.findIndex((step,i)=>!used.has(i) && step.name===next.name);
    const match=previous>=0 ? previous : named>=0 ? named :
      before[index] && !used.has(index) && !after.some(s=>s.name===before[index].name) ? index : -1;
    if(match<0) return <li key={next.id}>{next.name} · Đã thêm</li>;
    used.add(match);
    const old=before[match];
    const changes=[
      old.name!==next.name && 'tên bước',
      match!==index && 'thứ tự',
      old.mode!==next.mode && 'cách duyệt',
      JSON.stringify(old.assignees)!==JSON.stringify(next.assignees) && 'người duyệt',
      JSON.stringify(old.when)!==JSON.stringify(next.when) && 'điều kiện',
      JSON.stringify(old.sla)!==JSON.stringify(next.sla) && 'thời hạn'
    ].filter(Boolean);
    return <li key={next.id}>{next.name} · {changes.length?'Đổi '+changes.join(', '):'Giữ nguyên'}</li>;
  });
  return <ul>{rows}{before.map((step,i)=>used.has(i)?null:<li key={step.id}>{step.name} · Đã bỏ</li>)}</ul>;
}

export function Workflows() {
  const { actor, confirm } = useSession(),
    action = useAction(),
    list = useResource<WorkflowListItem[]>('workflows', useCallback((_path: string, signal: AbortSignal) => loadWorkflows(actor, signal), [actor])),
    directory = useResource<WorkflowDirectory>(
      can(actor, 'WORKFLOW_UPDATE') ? (can(actor,'USER_VIEW') ? 'workflows/directory/people' : 'workflows/directory') : null,
      loadWorkflowDirectory,
    );
  const simulationRevision = useRef(0);
  const draftPrefix = `orva:workflow-draft:${actor.assignmentId}:`;
  const resumeKey = draftPrefix + 'resume';
  const [recovered, setRecovered] = useState(false);
  function clearSimulation() {
    simulationRevision.current += 1;
    setSimulation(null);
    setPlaybackStep(null);
    setPlaying(false);
  }
  useEffect(
    () => () => {
      simulationRevision.current += 1;
    },
    [],
  );
  const [selected, setSelected] = useState<WorkflowDetail | null>(null),
    [layout, setLayout] = useState<WorkflowLayout>({}),
    [libraryFilters, setLibraryFilters] = useState<WorkflowLibraryFilters>({
      search: '',
      status: '',
      page: 1,
    }),
    [definition, setDefinition] = useState<Definition | null>(null),
    [dirty, setDirty] = useState(false),
    [note, setNote] = useState(''),
    [sender, setSender] = useState(''),
    [data, setData] = useState<Record<string, unknown>>({}),
    [simulation, setSimulation] = useState<WorkflowSimulation | null>(null),
    [playbackStep, setPlaybackStep] = useState<number | null>(null),
    [playing, setPlaying] = useState(false),
    [version, setVersion] = useState<WorkflowVersion | null>(null),
    [viewMode, setViewMode] = useState<'flow' | 'list'>('flow'),
    [selectedStepId, setSelectedStepId] = useState(''),
    [inspector, setInspector] = useState<'step' | 'simulation' | 'publish' | 'versions'>('step'),
    [propertiesOpen, setPropertiesOpen] = useState(true),
    [expanded, setExpanded] = useState(false),
    [openSteps, setOpenSteps] = useState<Record<string, boolean>>({});
  const propertiesToggle = useRef<HTMLButtonElement>(null),
    expandToggle = useRef<HTMLButtonElement>(null),
    editor = useRef<HTMLDivElement>(null);
  const simulationStepCount = simulation?.steps.length ?? 0;
  const workflowFields = selected?.fields;
  const fields = useMemo(
    () => workflowFields?.filter((field) => !['SECTION', 'TABLE'].includes(field.type)) ?? [],
    [workflowFields],
  );
  useEffect(() => {
    if (!playing || playbackStep === null || playbackStep >= simulationStepCount - 1) return;
    const timer = window.setTimeout(() => {
      const next = playbackStep + 1;
      setPlaybackStep(next);
      if (next >= simulationStepCount - 1) setPlaying(false);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [playing, playbackStep, simulationStepCount]);
  useEffect(() => {
    if (!selected || !definition) return;
    if (!dirty && !note) {
      removeEditorDraft(draftPrefix + selected.id);
      if (readEditorDraft(resumeKey, (value): value is string => typeof value === 'string') === selected.id)
        removeEditorDraft(resumeKey);
      return;
    }
    writeEditorDraft(draftPrefix + selected.id, {
      definition, revision: selected.draft_revision, note,
    });
    writeEditorDraft(resumeKey, selected.id);
  }, [selected, definition, dirty, note, draftPrefix, resumeKey]);
  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('dialog[open]')
      ) {
        setExpanded(false);
        expandToggle.current?.focus();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onEscape);
    };
  }, [expanded]);
  function inspect(panel: typeof inspector) {
    setInspector(panel);
    if (viewMode === 'flow') inspectorRef.current?.scrollTo({top:0});
    setPropertiesOpen(true);
    if (viewMode === 'list' && panel !== 'step') {
      const aside = inspectorRef.current;
      const target = aside?.querySelector<HTMLElement>(`[data-inspector-panel="${panel}"]`);
      if (aside && target) aside.scrollTo({ top: target.offsetTop, behavior: 'instant' });
    }
  }
  type EditorSnapshot = { definition: Definition; layout: WorkflowLayout };
  const history = useRef<{ past: EditorSnapshot[]; future: EditorSnapshot[] }>({ past: [], future: [] }),
    savedDefinition = useRef('');
  const layoutKey = (id: string) => 'flowpilot:canvas:v2:' + actor.assignmentId + ':' + id;
  useEditorHistoryShortcut(editor, definition !== null && !action.busy, travel);
  const inspectorRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected?.id) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [selected?.id]);
  useEffect(() => {
    if (viewMode === 'flow') inspectorRef.current?.scrollTo({ top: 0 });
  }, [inspector, selectedStepId, viewMode, selected?.id]);
  const linkHandled = useRef(false);
  useUnsavedNavigation(() => dirty);
  const openLinkedWorkflow = useEffectEvent((id: string) => {
    void open(id);
  });
  useEffect(() => {
    if (list.data && !linkHandled.current) {
      linkHandled.current = true;
      const form = new URLSearchParams(window.location.search).get('form');
      const resume = readEditorDraft(resumeKey, (value): value is string => typeof value === 'string');
      const matches = list.data.filter(w=>w.form_template_id===form);
      const w = form ? matches.find(w=>w.template_version===matches[0]?.template_version && w.status==='DRAFT') ?? matches[0]
        : list.data.find(w=>w.id===resume);
      if (w) openLinkedWorkflow(w.id);
    }
  }, [list.data, resumeKey]);
  async function open(id: string) {
    if (dirty && !(await confirm('Rời bản nháp chưa lưu?', 'Các thay đổi chưa lưu sẽ bị bỏ.')))
      return;
    await action.run(async () => {
      const row = list.data?.find((item) => item.id === id);
      if (id.startsWith('new:') && !row) return;
      const w = id.startsWith('new:') && row ? await createWorkflow(row) : await loadWorkflow(id);
      if (dirty && selected) removeEditorDraft(draftPrefix + selected.id);
      load(w, true);
      inspect('step');
      setSender('');
      setData({});
      clearSimulation();
      setVersion(null);
      setOpenSteps({});
    });
  }
  function load(w: WorkflowDetail, restore = false) {
    clearSimulation();
    const saved = restore && w.status === 'DRAFT' ? readEditorDraft(draftPrefix + w.id, isWorkflowDraft) : null;
    const local = saved?.revision === w.draft_revision ? saved : null;
    if (!restore) {
      removeEditorDraft(draftPrefix + w.id);
      removeEditorDraft(resumeKey);
    }
    history.current = { past: [], future: [] };
    const baseline = w.draft_definition ||
      w.versions[0]?.definition || { schemaVersion: 1, steps: [] };
    savedDefinition.current = JSON.stringify(baseline);
    const next = local?.definition ?? baseline;
    const changed = JSON.stringify(next) !== savedDefinition.current;
    setLayout(readWorkflowLayout(layoutKey(w.id)));
    setSelected(w);
    setSelectedStepId((current) =>
      selected?.id === w.id && next.steps.some((s) => s.id === current)
        ? current
        : next.steps[0]?.id ?? '',
    );
    setDefinition(next);
    setDirty(changed);
    setRecovered(!!local && changed);
    setNote(local?.note ?? '');
    list.reload();
  }
  function rememberEdit() {
    if (definition)
      history.current = {
        past: [...history.current.past, { definition, layout }].slice(-50),
        future: [],
      };
  }
  function applyLayout(next: WorkflowLayout) {
    if (!selected) return;
    setLayout(next);
    writeWorkflowLayout(layoutKey(selected.id), next);
  }
  function changeLayout(next: WorkflowLayout) {
    rememberEdit();
    applyLayout(next);
  }
  function change(next: Definition) {
    rememberEdit();
    setDefinition(next);
    if (!next.steps.length) inspect('step');
    action.setError('');
    setDirty(JSON.stringify(next) !== savedDefinition.current);
    clearSimulation();
  }
  function travel(direction: 'undo' | 'redo') {
    if (!definition) return false;
    const h = history.current,
      source = direction === 'undo' ? h.past : h.future;
    const next = source.pop();
    if (!next) return false;
    (direction === 'undo' ? h.future : h.past).push({ definition, layout });
    if (next.layout !== layout) applyLayout(next.layout);
    if (next.definition !== definition) {
      setDefinition(next.definition);
      setDirty(JSON.stringify(next.definition) !== savedDefinition.current);
      clearSimulation();
    }
    return true;
  }
  function addStep() {
    if (!definition || definition.steps.length >= 30) return;
    const current = definition.steps.findIndex((s) => s.id === selectedStepId),
      step = freshStep(),
      steps = [...definition.steps];
    steps.splice(current < 0 ? steps.length : current + 1, 0, step);
    change({ ...definition, steps });
    setSelectedStepId(step.id);
    setOpenSteps((current) => ({ ...current, [step.id]: true }));
    inspect('step');
  }
  function stepChange(index: number, next: Step) {
    if (!definition) return;
    change({ ...definition, steps: definition.steps.map((s, i) => (i === index ? next : s)) });
  }
  function removeStep(index:number) {
    if(!definition) return;
    if(index===0 && definition.steps[1]?.when){
      action.setError('Bỏ điều kiện ở bước 2 trước khi xóa bước đầu tiên.');
      return;
    }
    const steps=definition.steps.filter((_,i)=>i!==index);
    change({...definition,steps});
    setSelectedStepId(steps[Math.min(index,steps.length-1)]?.id ?? '');
  }
  function reorder(index: number, delta: number) {
    if (!definition || index + delta < 0 || index + delta >= definition.steps.length) return;
    const steps = [...definition.steps];
    if ((index===0 && steps[1]?.when) || (index+delta===0 && steps[index].when)) {
      action.setError('Bước đầu phải luôn chạy. Hãy bỏ điều kiện trước khi đổi thứ tự.');
      return;
    }
    [steps[index], steps[index + delta]] = [steps[index + delta], steps[index]];
    change({ ...definition, steps });
  }
  async function save(): Promise<WorkflowDetail | null> {
    if (!selected || !definition) return null;
    const invalid = definition.steps.findIndex((step,i)=> !step.name.trim() || (i===0 && step.when) ||
      step.assignees.some(rule=> (rule.type==='ASSIGNMENT' && !rule.assignmentId) ||
        (rule.type==='ROLE' && !rule.roleId) || (rule.type==='POSITION' && !rule.positionId)) ||
      (step.sla && (step.sla.minutes<1 || step.sla.minutes>43200 || step.sla.remindBeforeMinutes<0 || step.sla.remindBeforeMinutes>=step.sla.minutes)) ||
      step.when?.conditions.some(rule=>!rule.field || rule.value==='' || (Array.isArray(rule.value) && rule.value.some(v=>!v))));
    if(invalid>=0) {
      action.setError('Kiểm tra bước '+(invalid+1)+'. Cần tên, người duyệt và giá trị hợp lệ. Bước đầu luôn chạy, thời gian nhắc phải ngắn hơn hạn.');
      setSelectedStepId(definition.steps[invalid].id); inspect('step');return null;
    }
    let result: WorkflowDetail | null = null;
    const ok = await action.run(async () => {
      result = await saveWorkflow(selected, definition);
      load(result);
    }, 'Đã lưu nháp. Phiên bản đang dùng giữ nguyên.');
    return ok ? result : null;
  }
  if (!selected || !definition)
    return (
      <WorkflowLibrary
        workflows={list.data ?? []}
        busy={action.busy}
        error={list.error || action.error}
        loading={list.loading}
        canEdit={can(actor, 'WORKFLOW_UPDATE')}
        onOpen={open}
        onRetry={list.reload}
        filters={libraryFilters}
        onFiltersChange={setLibraryFilters}
      />
    );
  const edit = selected.status === 'DRAFT' && can(actor, 'WORKFLOW_UPDATE'),
    dir = directory.data ?? emptyDirectory;
  const related = (list.data ?? []).filter(v=>v.form_template_id===selected.form_template_id && v.template_version===selected.template_version);
  const existingDraft=related.find(v=>v.status==='DRAFT');
  const versions = related.flatMap(v=>v.published_definition && v.published_version ? [{
    id:v.id,version:v.published_version,template_version:v.template_version,
    definition:v.published_definition, published_at:v.created_at ?? '', publisher_name:null, change_note:null
  }] : []);
  const published = versions.find(v=>related.some(row=>row.status==='ACTIVE' && row.id===v.id));
  const testFields = fields.filter(field=>definition.steps.some(step=>step.when?.conditions.some(rule=>rule.field===field.key)));
  const empty = definition.steps.length===0;
  const activeIndex = Math.max(
    0,
    definition.steps.findIndex((s) => s.id === selectedStepId),
  );
  const playbackResult = playbackStep === null ? undefined : simulation?.steps[playbackStep];
  const visibleSimulation = simulation && playbackStep !== null
    ? { ...simulation, steps: simulation.steps.slice(0, playbackStep + 1) }
    : simulation;
  function goToPlaybackStep(index: number | null) {
    setPlaying(false);
    setPlaybackStep(index);
  }
  const playback = simulationStepCount > 0 && (
    <div className="wf-playback" role="group" aria-label="Phát lại mô phỏng">
      <div className="wf-playback-step" role="status">
        {playbackResult && playbackStep !== null ? (
          <>
            <b>
              Bước {playbackStep + 1}/{simulationStepCount} · {workflowStepName(playbackResult.name)}
            </b>
            <span>
              {playbackResult.error ? 'Cần sửa' : playbackResult.condition.matched ? 'Đi qua' : 'Bỏ qua'}
            </span>
          </>
        ) : (
          <b>Toàn bộ {simulationStepCount} bước</b>
        )}
      </div>
      <div className="wf-playback-actions">
        <button
          type="button"
          className="button small-button"
          onClick={() => {
            if (playing) {
              setPlaying(false);
              return;
            }
            if (playbackStep === null || playbackStep >= simulationStepCount - 1) setPlaybackStep(0);
            setPlaying(simulationStepCount > 1);
          }}
        >
          {playing ? <TbPlayerPause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? 'Tạm dừng' : 'Phát lần lượt'}
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Bước mô phỏng trước"
          title="Bước trước"
          disabled={playbackStep === null || playbackStep === 0}
          onClick={() => goToPlaybackStep((playbackStep ?? 0) - 1)}
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Bước mô phỏng tiếp theo"
          title="Bước tiếp theo"
          disabled={playbackStep === null || playbackStep >= simulationStepCount - 1}
          onClick={() => goToPlaybackStep((playbackStep ?? 0) + 1)}
        >
          <ArrowLeft className="wf-playback-next" size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="button small-button"
          onClick={() => goToPlaybackStep(playbackStep === null ? 0 : null)}
        >
          {playbackStep === null ? 'Xem từng bước' : 'Xem toàn bộ'}
        </button>
      </div>
    </div>
  );
  return (
    <div
      ref={editor}
      className="workflow-studio workflow-editor-page"
      data-properties-open={propertiesOpen}
      data-expanded={expanded}
      data-view={viewMode}
    >
      <ErrorBox message={action.error} />
      <ErrorBox message={directory.error} />
      {directory.error && (
        <button type="button" className="button small-button" onClick={directory.reload}>
          Tải lại danh mục người duyệt
        </button>
      )}
      <div className="wf-workbench">
        <div className="wf-document-bar">
          <div className="wf-document-identity">
            <button
              type="button"
              className="icon-button wf-editor-back"
              aria-label="Danh sách quy trình"
              title="Danh sách quy trình"
              onClick={async () => {
                if (
                  !dirty ||
                  (await confirm('Rời bản nháp chưa lưu?', 'Các thay đổi chưa lưu sẽ bị bỏ.'))
                ) {
                  setExpanded(false);
                  removeEditorDraft(draftPrefix + selected.id);
                  removeEditorDraft(resumeKey);
                  setSelected(null);
                  setDefinition(null);
                  setDirty(false);
                }
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <div className="wf-document-info">
              <h1 title={selected.name}>{selected.name}</h1>
              <p className="wf-document-facts">
                <span className="mono">{selected.code}</span>
                <span>Mẫu v{selected.template_version}</span>
                <span>{published ? `Đang dùng v${published.version}` : 'Chưa ban hành'}</span>
                <span>{definition.steps.length} bước</span>
              </p>
            </div>
          </div>
          <div className="actions wf-document-actions">
            <div className="wf-document-status" role="group" aria-label="Trạng thái nhận đơn">
              <Badge status={selected.status} />
              {selected.status === 'ACTIVE' && existingDraft && <button className="button" onClick={()=>open(existingDraft.id)}>Mở bản nháp</button>}
              {selected.status === 'ACTIVE' && !existingDraft && can(actor, 'WORKFLOW_UPDATE') && (
                <button
                  className={
                    'button wf-receiving-toggle ' +
                    (selected.status === 'ACTIVE' ? 'is-stop' : 'is-start')
                  }
                  disabled={action.busy || dirty}
                  title={dirty ? 'Lưu bản nháp trước khi đổi trạng thái nhận đơn' : undefined}
                  onClick={() =>
                    action.run(
                      async () =>
                        load(await copyWorkflow(selected.id)),
                      'Đã tạo bản nháp chỉnh sửa.',
                    )
                  }
                >
                  Tạo bản nháp chỉnh sửa
                </button>
              )}
            </div>
            <span className={'wf-save-state' + (dirty ? ' is-dirty' : '')} role="status">
              {dirty
                ? (recovered ? 'Đã khôi phục bản nháp chưa lưu' : 'Có thay đổi chưa lưu')
                : !edit
                  ? 'Chỉ xem'
                  : selected.draft_definition
                    ? 'Bản nháp đã lưu'
                    : 'Chưa sửa bản nháp'}
            </span>
            {edit && (
              <button
                className="button wf-save-draft"
                disabled={!dirty || action.busy}
                onClick={save}
              >
                <FloppyDisk size={17} /> Lưu nháp
              </button>
            )}
            {(selected.status === 'DRAFT' && can(actor, 'WORKFLOW_MANAGE')) && (
              <button
                className="button primary"
                disabled={action.busy || empty}
                onClick={() => {
                  inspect('publish');
                }}
              >
                <RocketLaunch size={17} /> Kiểm tra và ban hành
              </button>
            )}
          </div>
        </div>
        <div className="wf-view-bar">
          <div className="wf-view-switch" role="group" aria-label="Chế độ cấu hình">
            <button aria-pressed={viewMode === 'flow'} onClick={() => setViewMode('flow')}>
              <GitBranch size={18} />
              Sơ đồ
            </button>
            <button aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}>
              <ListBullets size={18} />
              Danh sách bước
            </button>
          </div>
          <div className="wf-view-tools">
            {edit && (
              <div className="wf-tool-group" role="group" aria-label="Chỉnh sửa quy trình">
                <button
                  className="button wf-add-step"
                  disabled={action.busy || definition.steps.length >= 30}
                  onClick={addStep}
                >
                  <Plus size={17} /> Thêm bước
                </button>
                <button
                  className="button icon"
                  aria-label="Hoàn tác cấu hình"
                  aria-keyshortcuts="Control+Z Meta+Z"
                  title="Hoàn tác (Ctrl+Z)"
                  disabled={action.busy || !history.current.past.length}
                  onClick={() => travel('undo')}
                >
                  <ArrowCounterClockwise size={18} />
                </button>
                <button
                  className="button icon"
                  aria-label="Làm lại cấu hình"
                  aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z"
                  title="Làm lại (Ctrl+Shift+Z)"
                  disabled={action.busy || !history.current.future.length}
                  onClick={() => travel('redo')}
                >
                  <ArrowClockwise size={18} />
                </button>
              </div>
            )}
            {edit && viewMode === 'flow' && (
              <div className="wf-tool-group" role="group" aria-label="Đổi thứ tự bước xử lý">
                <button
                  type="button"
                  className="button icon"
                  aria-label="Đưa bước đang chọn lên trước"
                  title="Đưa bước đang chọn lên trước"
                  disabled={action.busy || playbackStep !== null || activeIndex === 0}
                  onClick={() => reorder(activeIndex, -1)}
                >
                  <TbArrowUp size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="button icon"
                  aria-label="Đưa bước đang chọn xuống sau"
                  title="Đưa bước đang chọn xuống sau"
                  disabled={empty || action.busy || playbackStep !== null || activeIndex === definition.steps.length - 1}
                  onClick={() => reorder(activeIndex, 1)}
                >
                  <TbArrowDown size={18} aria-hidden="true" />
                </button>
              </div>
            )}
            {edit && (
              <div className="wf-tool-group">
                <button
                  className="button wf-simulate"
                  disabled={action.busy || empty}
                  onClick={() => inspect('simulation')}
                >
                  <Play size={17} /> Mô phỏng
                </button>
              </div>
            )}
            <div
              className="wf-tool-group wf-layout-tools"
              role="group"
              aria-label="Bố cục trình thiết kế"
            >
              <HelpPopover label="Cách cấu hình quy trình">
                Chọn khối trên sơ đồ để cấu hình người duyệt, điều kiện và thời hạn. Kéo khối để sắp
                xếp vị trí hiển thị. Dùng mũi tên lên/xuống trên thanh công cụ hoặc trong cấu hình để
                đổi thứ tự xử lý. Ctrl+Z để hoàn tác.
              </HelpPopover>

              {viewMode === 'flow' && (
                <button
                  ref={propertiesToggle}
                  className="button icon"
                  aria-label={propertiesOpen ? 'Thu gọn bảng cấu hình' : 'Mở bảng cấu hình'}
                  title={propertiesOpen ? 'Thu gọn bảng cấu hình' : 'Mở bảng cấu hình'}
                  aria-expanded={propertiesOpen}
                  aria-controls="wf-config-panel"
                  onClick={() => setPropertiesOpen(!propertiesOpen)}
                >
                  <TbLayoutSidebarRight size={18} />
                </button>
              )}
              <button
                ref={expandToggle}
                type="button"
                className="button icon wf-expand-toggle"
                aria-label="Chế độ tập trung"
                aria-pressed={expanded}
                title={expanded ? 'Thoát chế độ tập trung (Esc)' : 'Bật chế độ tập trung'}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <TbMinimize size={18} /> : <TbMaximize size={18} />}
              </button>
            </div>
          </div>
        </div>
        <WorkflowSplitPane mode={viewMode} inspectorOpen={propertiesOpen}>
          <section className="workflow-step-list" aria-label="Sơ đồ và các bước phê duyệt">
            <div className="workflow-section-heading" hidden={viewMode === 'flow'}>
              <h2>Các bước xử lý</h2>
              <div className="actions">
                <span className="helper">{definition.steps.length}/30 bước</span>
                <button
                  className="button small-button"
                  onClick={() =>
                    setOpenSteps(
                      Object.fromEntries(definition.steps.map((step) => [step.id, false])),
                    )
                  }
                >
                  Thu gọn tất cả
                </button>
                <button
                  className="button small-button"
                  onClick={() =>
                    setOpenSteps(
                      Object.fromEntries(definition.steps.map((step) => [step.id, true])),
                    )
                  }
                >
                  Mở tất cả
                </button>
              </div>
            </div>
            {empty ? <div className="wf-empty">
              <GitBranch size={40} />
              <h2>Chưa có bước phê duyệt</h2>
              <p>Bước đầu tiên luôn chạy khi nhân viên gửi đơn.</p>
              {edit && <button className="button primary" disabled={action.busy} onClick={addStep}><Plus size={17}/>Thêm bước duyệt đầu tiên</button>}
            </div> : viewMode === 'flow' ? (
              <WorkflowCanvas
                definition={definition}
                directory={dir}
                fields={fields}
                simulation={visibleSimulation}
                selectedStepId={definition.steps[activeIndex].id}
                playbackStep={playbackStep}
                layout={layout}
                onLayoutChange={changeLayout}
                onSelect={(id) => {
                  if (playbackStep !== null) goToPlaybackStep(null);
                  setSelectedStepId(id);
                  inspect('step');
                }}
              />
            ) : (
              <div className="wf-step-accordions">
                {definition.steps.map((step, index) => (
                  <details
                    className="wf-step-accordion"
                    key={step.id}
                    open={openSteps[step.id] ?? index === activeIndex}
                    onToggle={(event) => {
                      const isOpen = event.currentTarget.open;
                      setOpenSteps((current) =>
                        current[step.id] === isOpen ? current : { ...current, [step.id]: isOpen },
                      );
                    }}
                  >
                    <summary onClick={() => setSelectedStepId(step.id)}>
                      <span className="wf-step-summary-number">{index + 1}</span>
                      <span className="wf-step-summary-title">
                        <strong>{workflowStepName(step.name)}</strong>
                        <small>
                          {step.assignees.length} quy tắc duyệt ·{' '}
                          {step.mode === 'ALL' ? 'Tất cả đồng ý' : 'Một người đồng ý'}
                          {step.when ? ' · Có điều kiện' : ''}
                        </small>
                      </span>
                      <TbChevronDown
                        size={18}
                        className="wf-step-summary-chevron"
                        aria-hidden="true"
                      />
                    </summary>
                    <WorkflowStepEditor
                      step={definition.steps[index]}
                      index={index}
                      stepCount={definition.steps.length}
                      fields={fields}
                      directory={dir}
                      canEdit={edit}
                      busy={action.busy}
                      onChange={(next) => stepChange(index, next)}
                      onMove={(delta) => reorder(index, delta)}
                      onRemove={()=>removeStep(index)}
                    />
                  </details>
                ))}
              </div>
            )}
          </section>
          <aside
            ref={inspectorRef}
            id="wf-config-panel"
            inert={viewMode === 'flow' && !propertiesOpen}
            className="workflow-config-aside"
            aria-label="Cấu hình và mô phỏng quy trình"
            tabIndex={viewMode === 'flow' ? 0 : undefined}
          >
            {viewMode === 'flow' && (
              <>
                <div className="wf-inspector-tabs" role="group" aria-label="Panel cấu hình">
                  {(
                    [
                      ['step', 'Bước'],
                      ['simulation', 'Mô phỏng'],
                      ['publish', 'Ban hành'],
                      ['versions', 'Lịch sử'],
                    ] as const
                  )
                    .filter(
                      ([id]) =>
                        (id !== 'simulation' || edit) &&
                        (id !== 'publish' || edit || (selected.status === 'DRAFT' && can(actor, 'WORKFLOW_MANAGE'))),
                    )
                    .map(([id, label]) => {
                      const Icon =
                        id === 'step'
                          ? TbAdjustmentsHorizontal
                          : id === 'simulation'
                            ? Play
                            : id === 'publish'
                              ? RocketLaunch
                              : TbHistory;
                      return (
                        <button
                          type="button"
                          key={id}
                          disabled={empty && ['publish','simulation'].includes(id)}
                          aria-pressed={inspector === id}
                          onClick={() => inspect(id)}
                        >
                          <Icon size={16} aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                </div>
                {empty && <p className="helper panel-pad">Thêm một bước để chọn người duyệt, đặt thời hạn và mô phỏng.</p>}
                {!empty && inspector === 'step' && (
                  <div className="wf-inspector-step">
                    <label className="field-label wf-step-picker">
                      {edit ? 'Chọn bước · ↑ ↓ để đổi thứ tự duyệt' : 'Chọn bước để xem'}
                      <select
                        value={definition.steps[activeIndex].id}
                        onChange={(e) => setSelectedStepId(e.target.value)}
                      >
                        {definition.steps.map((step, index) => (
                          <option key={step.id} value={step.id}>
                            {index + 1}. {workflowStepName(step.name)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <WorkflowStepEditor
                      step={definition.steps[activeIndex]}
                      index={activeIndex}
                      stepCount={definition.steps.length}
                      fields={fields}
                      directory={dir}
                      canEdit={edit}
                      busy={action.busy}
                      onChange={(next) => stepChange(activeIndex, next)}
                      onMove={(delta) => reorder(activeIndex, delta)}
                      onRemove={()=>removeStep(activeIndex)}
                    />

                  </div>
                )}
              </>
            )}
            {edit && !empty && <section className="panel panel-pad wf-simulation" data-inspector-panel="simulation"
              hidden={viewMode==='flow' && inspector!=='simulation'}>
              <h2>Mô phỏng quy trình</h2>
              {simulation && !simulation.valid && <div className="wf-issues" role="status">
                <b>{simulation.steps.filter(s=>s.error).length} bước cần kiểm tra</b>
                {simulation.steps.map((s,i)=>s.error && <button type="button" key={s.id} onClick={()=>{
                  setViewMode('flow');
                  setSelectedStepId(s.id);
                  inspect('step');
                  requestAnimationFrame(()=>inspectorRef.current?.querySelector<HTMLSelectElement>('.wf-step-picker select')?.focus());
                }}>Bước {i+1} · {s.error} →</button>)}
              </div>}
              <p className="helper">Dùng bản đã lưu. Thử dữ liệu để xem ai sẽ duyệt, không tạo đơn hay gửi thông báo.</p>
              <AssignmentPicker label="Người gửi thử" items={dir.assignments} value={sender}
                onChange={id=>{clearSimulation();setSender(id)}}/>
              {testFields.length>0 && <FormInputs fields={testFields} values={data} onChange={(key,value)=>{
                clearSimulation();setData(old=>({...old,[key]:value}));
              }}/>}
              {dirty ? <button className="button full-button" disabled={action.busy} onClick={save}>Lưu nháp để mô phỏng</button> :
              <button className="button primary full-button" disabled={!sender || action.busy}
                onClick={()=>action.run(async()=>{
                  clearSimulation();
                  const rev=simulationRevision.current;
                  const values=Object.fromEntries(testFields.map(field=>[field.key,data[field.key] ?? (field.type==='CHECKBOX'?false:undefined)]));
                  const result=await api<{data:WorkflowSimulation}>('workflows/'+selected.id+'/simulate','POST',{requesterAssignmentId:sender,values});
                  if(rev===simulationRevision.current){
                    setSimulation(result.data);
                    requestAnimationFrame(()=>inspectorRef.current?.querySelector(result.data.valid ? '.wf-sim-result' : '.wf-issues')?.scrollIntoView({block:'nearest'}));
                  }
                })}><Play/>Chạy mô phỏng</button>}
              {simulation && <div aria-live="polite">
                <h3>{simulation.valid ? 'Lộ trình dự kiến' : 'Cần kiểm tra cấu hình'}</h3>
                {simulation.steps.map((step,i)=><div key={step.id} className="wf-sim-result">
                  <b>{i+1}. {step.name}</b>
                  <div>{step.error || (step.condition.matched ? 'Đi qua · '+step.assignees.map(a=>a.name).join(', ') : 'Bỏ qua · Không thỏa điều kiện')}</div>
                  {definition.steps[i]?.when && <small>{definition.steps[i].when?.conditions.map(rule=>
                    [fields.find(field=>field.key===rule.field)?.label,operatorLabels[rule.operator] ?? rule.operator,String(rule.value),'(thử '+String(data[rule.field] ?? 'trống')+')'].join(' ')).join(' · ')}</small>}
                </div>)}
                {playback}
              </div>}
            </section>}
            <section
              className="panel panel-pad"
              data-inspector-panel="publish"
              hidden={viewMode === 'flow' && inspector !== 'publish'}
            >
              <h2>Lưu và ban hành</h2>
              <p className="helper">
                Đơn đã gửi giữ phiên bản đã chốt. Lưu nháp chỉ thay bản đang soạn.
              </p>
              <h3>{definition.steps.length} bước · Mẫu v{selected.template_version}</h3>
              <StepChanges before={published?.definition.steps ?? []} after={definition.steps}/>
              {(selected.status === 'DRAFT' && can(actor, 'WORKFLOW_MANAGE')) && (
                <>
                  <button
                    className="button primary full-button"
                    disabled={action.busy || !definition.steps.length}
                    onClick={async () => {
                      if (
                        !(await confirm(
                          'Ban hành phiên bản quy trình?',
                          'Đơn gửi mới sẽ dùng phiên bản này. Đơn đang chạy và gửi lại vẫn giữ phiên bản cũ.',
                        ))
                      )
                        return;
                      const current = dirty ? await save() : selected;
                      if (!current) return;
                      await action.run(async () => {
                        await api('workflows/' + current.id + '/activate', 'PATCH');
                        load(await loadWorkflow(current.id));
                        setNote('');
                      }, 'Đã ban hành phiên bản quy trình mới.');
                    }}
                  >
                    <RocketLaunch size={18} />
                    Ban hành phiên bản mới
                  </button>
                </>
              )}
            </section>
            <section
              className="panel panel-pad"
              data-inspector-panel="versions"
              hidden={viewMode === 'flow' && inspector !== 'versions'}
            >
              <h2>Lịch sử phiên bản</h2>
              {edit && <p>Bản nháp v{selected.draft_revision} · {definition.steps.length} bước {dirty && '· Chưa lưu'}</p>}
              {!versions.length && <p className="helper">Chưa có phiên bản đã ban hành.</p>}
              {versions.map((v) => (
                <button
                  className={'workflow-version-item ' + (version?.id === v.id ? 'selected' : '')}
                  key={v.id}
                  onClick={() => setVersion(v)}
                >
                  <b>
                    v{v.version} · Mẫu v{v.template_version}
                    {v.id === published?.id ? ' · Đang dùng' : ''}
                  </b>
                  <span>{v.change_note}</span>
                  <small>
                    {v.definition.steps.length} bước · Tạo ngày {fmtDate(v.published_at, true)}
                  </small>
                </button>
              ))}
              {version && (
                <div className="workflow-version-preview">
                  <h3>Quy trình v{version.version}</h3>
                  <ol>
                    {version.definition.steps.map((s) => (
                      <li key={s.id}>
                        {workflowStepName(s.name)} · {s.mode}
                        {s.when ? ' · Có điều kiện' : ''}
                      </li>
                    ))}
                  </ol>
                  <details>
                    <summary>So sánh với bản đang soạn</summary>
                    <StepChanges before={version.definition.steps} after={definition.steps}/>
                  </details>
                </div>
              )}
            </section>
          </aside>
        </WorkflowSplitPane>
      </div>
    </div>
  );
}
