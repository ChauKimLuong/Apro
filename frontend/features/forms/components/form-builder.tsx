'use client';
import { Empty, ErrorBox, Loading, Modal } from '@/components/shared';
import { LazyDocumentPreview, PreviewPaper } from '@/features/documents/components/lazy-document-preview';
import { HelpPopover } from '@/components/shared/help-popover';
import { FormBuilderLayout } from './form-builder-layout';
import { FormBuilderCanvas } from './form-builder-canvas';
import { FormInfoDialog, type FormInfo } from './form-info-dialog';
import { AiFormDraftDialog } from './ai-form-draft-dialog';
import { useAction } from '@/components/shared/use-action';
import { useEditorHistoryShortcut } from '@/components/shared/use-editor-history-shortcut';
import { useUnsavedNavigation } from '@/components/shared/use-unsaved-navigation';
import { useSession } from '@/features/auth/hooks/use-session';
import { Field, Template } from '@/features/forms/types';
import { can } from '@/features/permissions/can';
import { FormInputs } from '@/features/forms/components/form-inputs';
import { PrintWorkspace } from '@/features/documents/components/print-workspace';
import { ReferenceTemplates } from './reference-templates';
import {
  defaultTableColumns,
  resolvePrintConfig,
  type PrintConfig,
} from '@/features/documents/types';
import { loadEditableForm, loadTargetUnits, saveForm, type AiFormDraft } from '../api';
import { toField } from '../catalog';
import { useResource } from '@/lib/api/use-resource';
import { readEditorDraft, writeEditorDraft, removeEditorDraft } from '@/lib/editor-drafts';
import { isFormStudioDraft } from '../lib/form-studio-draft';
import { useFormBuilderDrag } from '../hooks/use-form-builder-drag';
import {
  TbArrowForwardUp as ArrowClockwise,
  TbArrowBackUp as ArrowCounterClockwise,
  TbArrowDown as ArrowDown,
  TbArrowLeft as ArrowLeft,
  TbArrowUp as ArrowUp,
  TbCalendar as Calendar,
  TbSquareCheck as CheckSquare,
  TbCopy as Copy,
  TbEye as Eye,
  TbFileDescription as FileText,
  TbDeviceFloppy as FloppyDisk,
  TbHash as Hash,
  TbListDetails as ListBullets,
  TbShieldCheck as ShieldCheck,
  TbAlignLeft as TextAlignLeft,
  TbTextSize as TextT,
  TbTrash as Trash,
  TbLayoutSidebar,
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarRight,
  TbLayoutSidebarRightCollapse,
  TbMaximize,
  TbMinimize,
  TbPencil,
  TbRocket,
  TbChevronDown,
  TbSparkles,
} from 'react-icons/tb';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './form-builder.css';

const fieldTypes = [
  { type: 'TEXT', label: 'Văn bản ngắn', icon: TextT },
  { type: 'TEXTAREA', label: 'Văn bản dài', icon: TextAlignLeft },
  { type: 'NUMBER', label: 'Số', icon: Hash },
  { type: 'DATE', label: 'Ngày tháng', icon: Calendar },
  { type: 'SELECT', label: 'Danh sách chọn', icon: ListBullets },
  { type: 'CHECKBOX', label: 'Xác nhận', icon: CheckSquare },
  { type: 'SECTION', label: 'Tiêu đề nhóm', icon: FileText },
  { type: 'TABLE', label: 'Bảng chi tiết', icon: ListBullets },
];
const defaultFormName = 'Biểu mẫu mới';
const defaultFormCode = 'BM-MOI';
const fieldLabelLimit = 120;
function fieldLabelError(label: string) {
  if (typeof label !== 'string' || !label.trim()) return 'Nhập nhãn hiển thị.';
  if (label.length > fieldLabelLimit) return `Rút ngắn nhãn xuống tối đa ${fieldLabelLimit} ký tự.`;
  return '';
}
function toPayload(fields: Field[]) {
  return fields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    isRequired: f.is_required,
    fullWidth: f.full_width,
    options: f.options,
    columns: f.columns ?? [],
  }));
}
export function FormBuilder({ id }: { id?: string }) {
  const { actor, confirm } = useSession(),
    router = useRouter(),
    resource = useResource<Template[]>(id ?? null, useCallback(async (templateId: string) => [await loadEditableForm(templateId, actor)], [actor])),
    targetUnits = useResource('target-units', loadTargetUnits),
    directory = { data: null } as { error?: string; data: { positions: { id: string; name: string; status: string }[] } | null },
    action = useAction();
  const [name, setName] = useState(defaultFormName),
    [code, setCode] = useState(defaultFormCode),
    [description, setDescription] = useState(''),
    [fields, setFields] = useState<Field[]>([]),
    [selected, setSelected] = useState(''),
    [preview, setPreview] = useState(false),
    [loaded, setLoaded] = useState(false),
    [approverType, setApproverType] = useState('DIRECT_MANAGER'),
    [targetPositionId, setTargetPositionId] = useState(''),
    [dirty, setDirty] = useState(false);
  const [layout, setLayout] = useState({ components: true, properties: true });
  const [focused, setFocused] = useState(false);
  const [focusFieldLabel, setFocusFieldLabel] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>({});
  const [printConfig, setPrintConfig] = useState<PrintConfig>(() => resolvePrintConfig());
  const [studioView, setStudioView] = useState<'fields' | 'print'>('fields');
  const [canvasZoom, setCanvasZoom] = useState(100);
  const [referencesOpen, setReferencesOpen] = useState(false);
  const [aiDraftScope, setAiDraftScope] = useState<string | null>(null);
  const [publishSettingsOpen, setPublishSettingsOpen] = useState(false);
  const [formInfo, setFormInfo] = useState<FormInfo | null>(null);
  const [targetUnit, setTargetUnit] = useState('');
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [recovered, setRecovered] = useState(false);
  const draftKey = `orva:form-studio-draft:${actor.assignmentId}:${id ?? 'new'}`;
  const formInfoTrigger = useRef<HTMLButtonElement>(null);
  const aiDraftTrigger = useRef<HTMLButtonElement>(null);
  const componentsToggle = useRef<HTMLButtonElement>(null);
  const propertiesToggle = useRef<HTMLButtonElement>(null);
  const focusToggle = useRef<HTMLButtonElement>(null);
  const studio = useRef<HTMLDivElement>(null);
  const fieldLabelInput = useRef<HTMLInputElement>(null);
  type StudioSnapshot = FormInfo & { fields: Field[]; printConfig: PrintConfig };
  const history = useRef<StudioSnapshot[]>([]),
    future = useRef<StudioSnapshot[]>([]);
  const drag = useFormBuilderDrag((source, index) => {
    if (!can(actor, 'FORM_CREATE') || action.busy) return;
    if (source.type === 'palette') {
      add(source.fieldType, index);
      return;
    }
    const from = fields.findIndex((field) => field.key === source.key);
    if (from < 0) return;
    move(from, index > from ? index - 1 : index);
    setSelected(source.key);
  });
  useEditorHistoryShortcut(studio, !action.busy && !drag.source && aiDraftScope !== draftKey, (direction) =>
    direction === 'undo' ? undo() : redo(),
  );
  useEffect(() => {
    if (!preview && focusFieldLabel) {
      fieldLabelInput.current?.focus();
      setFocusFieldLabel(false);
    }
  }, [focusFieldLabel, preview]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('orva:form-studio-layout') || 'null');
      if (saved && typeof saved.components === 'boolean' && typeof saved.properties === 'boolean') {
        setLayout({
          components: saved.components,
          properties: saved.properties,
        });
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (!focused) return;
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return;
      setFocused(false);
      focusToggle.current?.focus();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [focused]);
  function toggleLayout(panel: keyof typeof layout) {
    const next = { ...layout, [panel]: !layout[panel] };
    setLayout(next);
    if (!next[panel]) {
      (panel === 'components' ? componentsToggle : propertiesToggle).current?.focus();
    }
    try {
      sessionStorage.setItem('orva:form-studio-layout', JSON.stringify(next));
    } catch {}
  }
  function closeFormInfo() {
    setFormInfo(null);
    requestAnimationFrame(() => formInfoTrigger.current?.focus());
  }
  function openFormInfo(trigger: HTMLButtonElement) {
    formInfoTrigger.current = trigger;
    setFormInfo({ name, code, description });
  }
  useEffect(() => {
    if (loaded) return;
    let f: Template | undefined;
    if (id) {
      f = resource.data?.find((x) => x.id === id);
      if (!resource.data) return;
    } else {
      try {
        const s = sessionStorage.getItem('flowpilot:template-copy');
        if (s) {
          f = JSON.parse(s);
          sessionStorage.removeItem('flowpilot:template-copy');
        }
      } catch {}
    }
    if (f) {
      setName(f.name + (id ? '' : ' (bản sao)'));
      setCode(f.code + (id ? '' : '-COPY'));
      setDescription(f.description);
      setFields(f.fields);
      setPrintConfig(resolvePrintConfig(f.print_config));
      setSelected(f.fields[0]?.key || '');
      setBaseVersion(id ? f.version : null);
      if (!id) setDirty(true);
    }
    const restored = readEditorDraft(draftKey, isFormStudioDraft);
    // An explicit clone starts a new composition instead of restoring a different new form.
    if (restored && (id || !f)) {
      setName(restored.name);
      setCode(restored.code);
      setDescription(restored.description);
      setFields(restored.fields);
      setSelected(restored.fields[0]?.key ?? '');
      setPrintConfig(resolvePrintConfig(restored.printConfig));
      setBaseVersion(restored.version);
      setApproverType(restored.approverType);
      setTargetPositionId(restored.targetPositionId);
      setDirty(true);
      setRecovered(true);
    }
    setLoaded(true);
  }, [resource.data, id, loaded, draftKey]);
  useEffect(() => {
    if (!loaded || !dirty) return;
    writeEditorDraft(draftKey, {
      name, code, description, fields, printConfig, version: baseVersion,
      approverType, targetPositionId,
    });
  }, [loaded, dirty, draftKey, name, code, description, fields, printConfig, baseVersion, approverType, targetPositionId]);
  useUnsavedNavigation(() => dirty);
  const snapshot = (): StudioSnapshot => ({ fields, printConfig, name, code, description });
  function rememberEdit() {
    history.current.push(snapshot());
    if (history.current.length > 60) history.current.shift();
    future.current = [];
  }
  function edit(next: Field[]) {
    rememberEdit();
    setFields(next);
    setDirty(true);
  }
  function restoreSnapshot(next: StudioSnapshot) {
    setFields(next.fields);
    setSelected(
      next.fields.some((f) => f.key === selected) ? selected : (next.fields[0]?.key ?? ''),
    );
    setPrintConfig(next.printConfig);
    setName(next.name);
    setCode(next.code);
    setDescription(next.description);
    setDirty(true);
  }
  function undo() {
    const prev = history.current.pop();
    if (!prev) return false;
    future.current.push(snapshot());
    restoreSnapshot(prev);
    return true;
  }
  function redo() {
    const next = future.current.pop();
    if (!next) return false;
    history.current.push(snapshot());
    restoreSnapshot(next);
    return true;
  }
  function add(type: string, index = fields.length) {
    if (fields.length >= 60) return;
    const f: Field = {
      key: 'field_' + Array.from(crypto.getRandomValues(new Uint32Array(2)), (part) => part.toString(36).padStart(7, '0')).join(''),
      label: fieldTypes.find((x) => x.type === type)!.label,
      type,
      is_required: false,
      full_width: ['TEXTAREA', 'SECTION', 'TABLE'].includes(type),
      options: type === 'SELECT' ? ['Lựa chọn 1', 'Lựa chọn 2'] : [],
      columns: type === 'TABLE' ? defaultTableColumns.map((column) => ({ ...column })) : [],
    };
    edit([...fields.slice(0, index), f, ...fields.slice(index)]);
    setSelected(f.key);
  }
  function changePrintConfig(config: PrintConfig) {
    rememberEdit();
    setPrintConfig(config);
    setDirty(true);
  }
  async function applyReference(template: Template) {
    if (
      (fields.length > 0 || dirty) &&
      !(await confirm(
        `Dùng mẫu “${template.name}”?`,
        'Thay các trường và thiết lập bản in trong bản đang soạn. Có thể hoàn tác thay đổi.',
      ))
    )
      return;
    const next = template.fields;
    edit(next);
    setSelected(next[0]?.key ?? '');
    setPreviewValues({});
    setPrintConfig(resolvePrintConfig(template.print_config));
    if (name === defaultFormName || name === '') setName(template.name);
    setReferencesOpen(false);
    setStudioView('fields');
  }
  function closeAiDraft() {
    setAiDraftScope(null);
    requestAnimationFrame(() => aiDraftTrigger.current?.focus());
  }
  function applyAiDraft(draft: AiFormDraft) {
    const currentFields = new Map(fields.map((field) => [field.key, field]));
    const next = draft.fields.map((field) => {
      const mapped = toField(field);
      const previous = currentFields.get(field.key);
      return previous?.type === mapped.type
        ? { ...mapped, id: previous.id, full_width: previous.full_width }
        : mapped;
    });
    edit(next);
    setName(draft.name);
    if (!id && code === defaultFormCode) {
      const suffix = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('').toUpperCase();
      setCode('BM_' + suffix);
    }
    setSelected(next.some((field) => field.key === selected) ? selected : next[0]?.key ?? '');
    setPreviewValues({});
    setStudioView('fields');
    closeAiDraft();
  }
  function update(field: Partial<Field>) {
    edit(fields.map((f) => (f.key === selected ? { ...f, ...field } : f)));
    if (field.key) setSelected(field.key);
  }
  function move(index: number, to: number) {
    if (to < 0 || to >= fields.length || index === to) return;
    const copy = [...fields],
      f = copy.splice(index, 1)[0];
    copy.splice(to, 0, f);
    edit(copy);
  }
  const current = fields.find((f) => f.key === selected);
  const currentLabelError = current ? fieldLabelError(current.label) : '';
  const invalidLabelIndex = preview ? fields.findIndex((field) => fieldLabelError(field.label)) : -1;
  const invalidField = fields[invalidLabelIndex];
  const template = id ? resource.data?.find((item) => item.id === id) : undefined;
  const missingApproverPosition =
    !id && can(actor, 'FORM_PUBLISH') && approverType === 'POSITION' && !targetPositionId;
  if (!can(actor, 'FORM_CREATE')) return <Empty title="Bạn chưa có quyền thiết kế biểu mẫu" />;
  if (id && resource.loading) return <Loading />;
  if (id && (!template || resource.error))
    return <ErrorBox message={resource.error || 'Không tìm thấy biểu mẫu.'} />;
  if (id && !template?.can_edit)
    return <Empty title="Bạn chưa có quyền chỉnh sửa mẫu này" />;
  return (
    <>
      <div
        ref={studio}
        className="form-studio no-print"
        data-components-open={layout.components}
        data-properties-open={layout.properties}
        data-navigation-open={!focused}
        data-dragging={Boolean(drag.source)}
        onPointerDownCapture={() => { drag.suppressClick.current = false; }}
        onClickCapture={(event) => {
          if (!event.detail || !drag.suppressClick.current) return;
          drag.suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <header className="studio-header">
          <div className="studio-document">
            <button
              type="button"
              className="icon-button studio-back"
              title="Thư viện biểu mẫu"
              onClick={async () => {
                if (
                  !dirty ||
                  (await confirm('Rời trình thiết kế?', 'Các thay đổi chưa lưu sẽ bị mất.'))
                ) {
                  removeEditorDraft(draftKey);
                  router.push('/forms');
                }
              }}
            >
              <ArrowLeft size={18} />
              <span className="sr-only">Thư viện biểu mẫu</span>
            </button>
            <div className="studio-document-title">
              <div className="studio-document-name">
                <h1>
                  <button
                    type="button"
                    className="studio-title-button"
                    title="Chỉnh sửa thông tin biểu mẫu"
                    aria-haspopup="dialog"
                    onClick={(e) => openFormInfo(e.currentTarget)}
                  >
                    <span>{name || 'Biểu mẫu chưa đặt tên'}</span>
                    <TbPencil size={14} aria-hidden="true" />
                    <span className="sr-only">, chỉnh sửa thông tin biểu mẫu</span>
                  </button>
                </h1>
                {template && template.request_count > 0 && (
                  <span className="studio-version-help">
                    <HelpPopover label="Cách lưu phiên bản biểu mẫu">
                      Mỗi lần lưu tạo một phiên bản mới. Đơn đã tạo tiếp tục dùng phiên bản cũ.
                      Phiên bản mới áp dụng cho các đơn được tạo sau khi lưu.
                    </HelpPopover>
                  </span>
                )}
              </div>
              <span className="studio-save-state" role="status">
                {dirty ? (recovered ? 'Đã khôi phục bản nháp chưa lưu' : 'Chưa lưu thay đổi') : ''}
              </span>
            </div>
          </div>
          <div
            className="studio-view-tabs"
            role="tablist"
            aria-label="Chế độ thiết kế"
            onKeyDown={(event) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next =
                event.key === 'Home'
                  ? 'fields'
                  : event.key === 'End'
                    ? 'print'
                    : studioView === 'fields'
                      ? 'print'
                      : 'fields';
              setStudioView(next);
              document.getElementById(`studio-tab-${next}`)?.focus();
            }}
          >
            <button
              type="button"
              role="tab"
              id="studio-tab-fields"
              aria-selected={studioView === 'fields'}
              aria-controls="studio-fields-panel"
              tabIndex={studioView === 'fields' ? 0 : -1}
              onClick={() => setStudioView('fields')}
            >
              Thiết kế biểu mẫu
            </button>
            <button
              type="button"
              role="tab"
              id="studio-tab-print"
              aria-selected={studioView === 'print'}
              aria-controls="studio-print-panel"
              tabIndex={studioView === 'print' ? 0 : -1}
              onClick={() => setStudioView('print')}
            >
              Bản in A4
            </button>
          </div>
          <div className="actions studio-header-actions">
            <button
              ref={aiDraftTrigger}
              type="button"
              className="button studio-ai-trigger"
              aria-haspopup="dialog"
              title="Soạn mẫu bằng AI"
              disabled={!loaded || action.busy}
              onClick={() => setAiDraftScope(draftKey)}
            >
              <TbSparkles size={17} aria-hidden="true" />
              <span>Soạn bằng AI</span>
            </button>
            <details
              className="studio-options"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && event.currentTarget.open) {
                  event.preventDefault();
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}
            >
              <summary>
                Tùy chọn <TbChevronDown size={14} aria-hidden="true" />
              </summary>
              <div className="studio-options-panel" role="group" aria-label="Tùy chọn biểu mẫu">
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open');
                    setReferencesOpen(true);
                  }}
                >
                  Mẫu tham khảo
                </button>
                {!id && can(actor, 'FORM_PUBLISH') && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.currentTarget.closest('details')?.removeAttribute('open');
                      setPublishSettingsOpen(true);
                    }}
                  >
                    Người duyệt yêu cầu
                  </button>
                )}
              </div>
            </details>
            <div className="studio-layout-controls" role="group" aria-label="Lịch sử chỉnh sửa">
              <button
                type="button"
                className="icon-button"
                aria-label="Hoàn tác"
                title="Hoàn tác (Ctrl+Z)"
                aria-keyshortcuts="Control+Z Meta+Z"
                disabled={!history.current.length}
                onClick={undo}
              >
                <ArrowCounterClockwise size={18} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Làm lại"
                title="Làm lại (Ctrl+Shift+Z)"
                aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z"
                disabled={!future.current.length}
                onClick={redo}
              >
                <ArrowClockwise size={18} />
              </button>
            </div>
            <div className="studio-layout-controls" role="group" aria-label="Bố cục trình thiết kế">
              <button
                ref={focusToggle}
                type="button"
                className="icon-button studio-navigation-toggle"
                aria-label="Chế độ tập trung"
                title={focused ? 'Thoát chế độ tập trung (Esc)' : 'Bật chế độ tập trung'}
                aria-pressed={focused}
                onClick={() => setFocused((active) => !active)}
              >
                {!focused ? (
                  <TbMaximize size={19} aria-hidden="true" />
                ) : (
                  <TbMinimize size={19} aria-hidden="true" />
                )}
              </button>
              <button
                ref={componentsToggle}
                hidden={studioView !== 'fields'}
                type="button"
                className="icon-button"
                aria-label={layout.components ? 'Thu gọn bảng Thành phần' : 'Mở bảng Thành phần'}
                title={layout.components ? 'Thu gọn bảng Thành phần' : 'Mở bảng Thành phần'}
                aria-expanded={layout.components}
                aria-controls="studio-components"
                onClick={() => toggleLayout('components')}
              >
                <TbLayoutSidebar size={19} aria-hidden="true" />
              </button>
              <button
                ref={propertiesToggle}
                hidden={studioView !== 'fields'}
                type="button"
                className="icon-button"
                aria-label={layout.properties ? 'Thu gọn bảng Thuộc tính' : 'Mở bảng Thuộc tính'}
                title={layout.properties ? 'Thu gọn bảng Thuộc tính' : 'Mở bảng Thuộc tính'}
                aria-expanded={layout.properties}
                aria-controls="studio-properties"
                onClick={() => toggleLayout('properties')}
              >
                <TbLayoutSidebarRight size={19} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setPreview(true);
              }}
            >
              <Eye size={18} />
              Xem trước
            </button>
          </div>
        </header>
        {studioView === 'fields' ? (
          <div
            className="studio-fields-panel"
            id="studio-fields-panel"
            role="tabpanel"
            aria-labelledby="studio-tab-fields"
          >
            <FormBuilderLayout
              componentsOpen={layout.components}
              propertiesOpen={layout.properties}
            >
              <aside
                id="studio-components"
                className="panel builder-palette"
                aria-label="Thành phần biểu mẫu"
                aria-hidden={!layout.components}
                inert={!layout.components}
              >
                <div className="panel-heading compact">
                  <div>
                    <h2>Thành phần</h2>
                    <HelpPopover label="Cách thêm và bố trí thành phần">
                      Kéo thành phần vào vị trí muốn chèn hoặc bấm để thêm cuối biểu mẫu. Giữ và kéo
                      cả khối trên biểu mẫu để đổi thứ tự. Trên màn hình cảm ứng, nhấn giữ rồi kéo.
                      Có thể thêm tối đa 60 thành phần.
                    </HelpPopover>
                  </div>
                  <button
                    type="button"
                    className="icon-button studio-panel-close"
                    aria-label="Thu gọn bảng Thành phần"
                    title="Thu gọn bảng Thành phần"
                    onClick={() => toggleLayout('components')}
                  >
                    <TbLayoutSidebarLeftCollapse size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="palette-items">
                  {fieldTypes.map((t) => (
                    <button
                      type="button"
                      key={t.type}
                      disabled={fields.length >= 60}
                      onPointerDown={(event) => drag.start(event, {
                        type: 'palette', fieldType: t.type, label: t.label,
                      })}
                      onClick={() => add(t.type)}
                    >
                      <t.icon size={22} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </aside>
              <FormBuilderCanvas zoom={canvasZoom} onZoomChange={setCanvasZoom}>
                <div
                  ref={drag.sheet}
                  className="builder-sheet"
                  data-drop-empty={drag.target?.index === 0 && fields.length === 0 || undefined}
                >
                  <div className="builder-sheet-heading">
                    <span>FLOWPILOT CORPORATION</span>
                    <button
                      type="button"
                      className="studio-sheet-code"
                      title="Sửa thông tin biểu mẫu"
                      aria-label={`Sửa mã biểu mẫu ${code}`}
                      aria-haspopup="dialog"
                      onClick={(e) => openFormInfo(e.currentTarget)}
                    >
                      {code || 'Mã biểu mẫu'}
                      <TbPencil size={13} aria-hidden="true" />
                    </button>
                    <h2>
                      <button
                        type="button"
                        className="studio-sheet-name"
                        title="Sửa thông tin biểu mẫu"
                        aria-haspopup="dialog"
                        onClick={(e) => openFormInfo(e.currentTarget)}
                      >
                        {name || 'Biểu mẫu chưa đặt tên'}
                        <TbPencil size={15} aria-hidden="true" />
                      </button>
                    </h2>
                    {description && <p>{description}</p>}
                  </div>
                  <div className="builder-fields">
                    {fields.map((f, i) => (
                      <div
                        role="group"
                        aria-label={f.label}
                        key={f.key}
                        className={
                          'builder-field ' +
                          (f.full_width || f.type === 'TEXTAREA' || f.type === 'SECTION'
                            ? 'span-2 '
                            : '') +
                          (f.type === 'SECTION' ? 'builder-section ' : '') +
                          (selected === f.key ? 'focused' : '')
                        }
                        data-field-index={i}
                        data-drop-edge={drag.target?.fieldIndex === i ? drag.target.edge : undefined}
                        data-drag-source={drag.source?.type === 'field' && drag.source.key === f.key || undefined}
                        onPointerDown={(event) => {
                          if (event.target instanceof Element && event.target.closest('.field-tools')) return;
                          drag.start(event, { type: 'field', key: f.key, label: f.label });
                        }}
                      >
                        <button
                          type="button"
                          className="builder-field-select"
                          aria-pressed={selected === f.key}
                          onClick={() => setSelected(f.key)}
                        >
                          <b>
                            {f.label}
                            {f.is_required && <span className="required"> *</span>}
                          </b>
                          {f.type !== 'SECTION' && (
                            <span
                              aria-hidden="true"
                              className={
                                'fake-input ' +
                                (f.type === 'TEXTAREA'
                                  ? 'textarea'
                                  : f.type === 'CHECKBOX'
                                    ? 'fake-checkbox'
                                    : '')
                              }
                            >
                              {f.type === 'SELECT' ? (
                                'Chọn một giá trị'
                              ) : f.type === 'DATE' ? (
                                'dd/mm/yyyy'
                              ) : f.type === 'CHECKBOX' ? (
                                <>
                                  <span /> Xác nhận
                                </>
                              ) : f.type === 'NUMBER' ? (
                                '0'
                              ) : f.type === 'TABLE' ? (
                                (f.columns ?? []).map((column) => column.label).join(' · ')
                              ) : (
                                'Nhập thông tin…'
                              )}
                              {f.type === 'SELECT' && <TbChevronDown size={15} />}
                              {f.type === 'DATE' && <Calendar size={15} />}
                            </span>
                          )}
                        </button>
                        <div className="field-tools">
                          <button
                            type="button"
                            className="icon-button"
                            disabled={i === 0}
                            aria-label={'Đưa ' + f.label + ' lên'}
                            onClick={() => move(i, i - 1)}
                          >
                            <ArrowUp size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={i === fields.length - 1}
                            aria-label={'Đưa ' + f.label + ' xuống'}
                            onClick={() => move(i, i + 1)}
                          >
                            <ArrowDown size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button danger-text"
                            aria-label={'Xóa ' + f.label}
                            onClick={() => edit(fields.filter((x) => x.key !== f.key))}
                          >
                            <Trash size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {!fields.length && (
                    <Empty
                      title="Bắt đầu thiết kế"
                      description="Kéo thả hoặc bấm một thành phần để thêm vào biểu mẫu."
                    />
                  )}
                </div>
              </FormBuilderCanvas>
              <aside
                id="studio-properties"
                className="panel builder-properties"
                aria-label="Thuộc tính thành phần"
                aria-hidden={!layout.properties}
                inert={!layout.properties}
              >
                <div className="panel-heading compact">
                  <div>
                    <h2>Thuộc tính</h2>
                  </div>
                  <button
                    type="button"
                    className="icon-button studio-panel-close"
                    aria-label="Thu gọn bảng Thuộc tính"
                    title="Thu gọn bảng Thuộc tính"
                    onClick={() => toggleLayout('properties')}
                  >
                    <TbLayoutSidebarRightCollapse size={18} aria-hidden="true" />
                  </button>
                </div>
                {current ? (
                  <fieldset>
                    <label className="field-label">
                      Nhãn hiển thị
                      <input
                        ref={fieldLabelInput}
                        value={current.label ?? ''}
                        maxLength={fieldLabelLimit}
                        required
                        aria-invalid={currentLabelError ? true : undefined}
                        aria-describedby={currentLabelError ? 'studio-field-label-error' : undefined}
                        onChange={(e) => update({ label: e.target.value })}
                      />
                      {currentLabelError && (
                        <small id="studio-field-label-error" className="studio-field-label-error">
                          {currentLabelError}
                        </small>
                      )}
                    </label>
                    <div className="field-label">
                      <div className="studio-label-help">
                        <label htmlFor="studio-field-key">Mã trường dữ liệu</label>
                        <HelpPopover label="Quy tắc đặt mã trường">
                          Dùng chữ, số và dấu gạch dưới. Mỗi trường cần một mã riêng.
                        </HelpPopover>
                      </div>
                      <input
                        id="studio-field-key"
                        value={current.key}
                        maxLength={60}
                        onChange={(e) => update({ key: e.target.value })}
                      />
                    </div>
                    <label className="field-label">
                      Loại thành phần
                      <select
                        value={current.type}
                        onChange={(e) =>
                          update({
                            type: e.target.value,
                            options:
                              e.target.value === 'SELECT' ? ['Lựa chọn 1', 'Lựa chọn 2'] : [],
                            full_width: ['SECTION', 'TEXTAREA', 'TABLE'].includes(e.target.value),
                            columns:
                              e.target.value === 'TABLE'
                                ? defaultTableColumns.map((column) => ({ ...column }))
                                : [],
                            is_required: e.target.value === 'SECTION' ? false : current.is_required,
                          })
                        }
                      >
                        {fieldTypes.map((t) => (
                          <option key={t.type} value={t.type}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {current.type === 'TABLE' && (
                      <div className="document-column-editor">
                        <b>Các cột của bảng</b>
                        {(current.columns ?? []).map((column, index) => (
                          <div className="document-column-row" key={column.key}>
                            <label className="field-label">
                              Tên cột
                              <input
                                value={column.label}
                                maxLength={100}
                                onChange={(e) =>
                                  update({
                                    columns: current.columns!.map((c, i) =>
                                      i === index ? { ...c, label: e.target.value } : c,
                                    ),
                                  })
                                }
                              />
                            </label>
                            <label className="field-label">
                              Kiểu
                              <select
                                value={column.type}
                                onChange={(e) =>
                                  update({
                                    columns: current.columns!.map((c, i) =>
                                      i === index
                                        ? { ...c, type: e.target.value as typeof column.type }
                                        : c,
                                    ),
                                  })
                                }
                              >
                                <option value="TEXT">Chữ</option>
                                <option value="NUMBER">Số</option>
                                <option value="DATE">Ngày</option>
                              </select>
                            </label>
                            <label className="field-label">
                              mm
                              <input
                                type="number"
                                min={10}
                                max={120}
                                step={1}
                                value={column.width ?? ''}
                                placeholder="Tự"
                                aria-label={`Độ rộng cột ${column.label} (mm)`}
                                onChange={(e) =>
                                  update({
                                    columns: current.columns!.map((c, i) =>
                                      i === index
                                        ? {
                                            ...c,
                                            width:
                                              e.target.value === ''
                                                ? undefined
                                                : Number(e.target.value),
                                          }
                                        : c,
                                    ),
                                  })
                                }
                              />
                            </label>
                            <button
                              type="button"
                              className="icon-button danger-text"
                              disabled={(current.columns?.length ?? 0) <= 1}
                              aria-label={`Xóa cột ${column.label}`}
                              onClick={() =>
                                update({ columns: current.columns!.filter((_, i) => i !== index) })
                              }
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="button"
                          disabled={(current.columns?.length ?? 0) >= 8}
                          onClick={() =>
                            update({
                              columns: [
                                ...(current.columns ?? []),
                                {
                                  key: 'col_' + Date.now().toString(36),
                                  label: 'Cột mới',
                                  type: 'TEXT',
                                },
                              ],
                            })
                          }
                        >
                          + Thêm cột
                        </button>
                        <small>
                          Tối đa 8 cột. Khi gửi yêu cầu, các ô trên dòng đã thêm phải được điền đủ.
                        </small>
                      </div>
                    )}
                    {current.type === 'SELECT' && (
                      <label className="field-label">
                        Các lựa chọn
                        <textarea
                          rows={5}
                          value={current.options.join('\n')}
                          onChange={(e) => update({ options: e.target.value.split('\n') })}
                        />
                        <small>Mỗi lựa chọn trên một dòng.</small>
                      </label>
                    )}
                    {current.type !== 'SECTION' && (
                      <div className="property-toggles">
                        <label>
                          <span>Bắt buộc nhập</span>
                          <input
                            type="checkbox"
                            checked={current.is_required}
                            onChange={(e) => update({ is_required: e.target.checked })}
                          />
                        </label>
                        {current.type !== 'TABLE' && (
                          <label>
                            <span>Toàn bộ chiều rộng</span>
                            <input
                              type="checkbox"
                              checked={current.full_width}
                              onChange={(e) => update({ full_width: e.target.checked })}
                            />
                          </label>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="button full-button"
                      onClick={() => {
                        const f = {
                          ...current,
                          key: 'field_' + Date.now().toString(36),
                          label: current.label + ' (bản sao)',
                        };
                        edit([...fields, f]);
                        setSelected(f.key);
                      }}
                    >
                      <Copy size={17} />
                      Nhân bản thành phần
                    </button>
                  </fieldset>
                ) : (
                  <p className="muted panel-pad">Chọn một thành phần trên trang để chỉnh sửa.</p>
                )}
              </aside>
            </FormBuilderLayout>
          </div>
        ) : (
          <div
            className="studio-print-panel"
            id="studio-print-panel"
            role="tabpanel"
            aria-labelledby="studio-tab-print"
          >
            <PrintWorkspace
              name={name}
              code={code}
              fields={fields}
              values={previewValues}
              config={printConfig}
              onChange={changePrintConfig}
            />
          </div>
        )}
      </div>
      {drag.source && createPortal(
        <div ref={drag.preview} className="studio-drag-preview" aria-hidden="true">
          {drag.source.label}
        </div>,
        document.body,
      )}
      {publishSettingsOpen && (
        <Modal title="Thiết lập người duyệt yêu cầu" onClose={() => setPublishSettingsOpen(false)}>
          {!id && can(actor, 'FORM_PUBLISH') && (
            <details className="studio-settings studio-publish" open>
              <summary>
                <ShieldCheck size={17} aria-hidden="true" />
                Ban hành trực tiếp
              </summary>
              <div className="studio-settings-content">
                <div className="field-label">
                  <div className="studio-label-help">
                    <label htmlFor="studio-approver-type">Người duyệt yêu cầu</label>
                    <HelpPopover label="Cách chọn người duyệt">
                      Mẫu dùng được ngay sau khi ban hành. Chọn quản lý trực tiếp hoặc một chức danh
                      để duyệt yêu cầu.
                    </HelpPopover>
                  </div>
                  <select
                    id="studio-approver-type"
                    value={approverType}
                    onChange={(e) => {
                      setApproverType(e.target.value);
                      setDirty(true);
                    }}
                  >
                    <option value="DIRECT_MANAGER">Quản lý trực tiếp</option>
                    <option value="POSITION">Theo chức danh</option>
                  </select>
                </div>
                {approverType === 'POSITION' && (
                  <label className="field-label">
                    Chức danh *
                    <select
                      value={targetPositionId}
                      onChange={(e) => {
                        setTargetPositionId(e.target.value);
                        setDirty(true);
                      }}
                    >
                      <option value="">Chọn chức danh</option>
                      {directory.data?.positions
                        ?.filter((p: any) => p.status === 'ACTIVE')
                        .map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <ErrorBox message={directory.error} />
              </div>
            </details>
          )}
          <div className="modal-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => setPublishSettingsOpen(false)}
            >
              Xong
            </button>
          </div>
        </Modal>
      )}
      {referencesOpen && (
        <Modal title="Bắt đầu từ mẫu tham khảo" wide onClose={() => setReferencesOpen(false)}>
          <ReferenceTemplates
            excludeId={id}
            onChoose={(preset) => {
              void applyReference(preset);
            }}
          />
        </Modal>
      )}
      {aiDraftScope === draftKey && (
        <AiFormDraftDialog
          currentDraft={id || fields.length || name !== defaultFormName ? {
            name: name.trim(),
            fields: fields.map((field) => ({
              key: field.key,
              label: field.label.trim(),
              type: field.type,
              isRequired: field.is_required,
              options: field.type === 'SELECT' ? field.options.map((option) => option.trim()).filter(Boolean) : [],
            })),
          } : undefined}
          onClose={closeAiDraft}
          onApply={applyAiDraft}
        />
      )}
      {formInfo && (
        <FormInfoDialog
          initialValue={formInfo}
          disableCode={!!id}
          onClose={closeFormInfo}
          onSave={(next) => {
            if (next.name !== name || next.code !== code || next.description !== description) {
              rememberEdit();
              setName(next.name);
              setCode(next.code);
              setDescription(next.description);
              setDirty(true);
            }
            closeFormInfo();
          }}
        />
      )}
      {preview && (
        <LazyDocumentPreview
          title="Xem trước biểu mẫu"
          initialView={studioView === 'print' ? 'paper' : 'fill'}
          onClose={() => {
            if (!action.busy) setPreview(false);
          }}
          views={[
            {
              id: 'fill',
              label: 'Điền thử',
              content: (
                <section className="studio-preview-form" aria-label="Điền thử biểu mẫu">
                  <header>
                    {code && <span>{code}</span>}
                    <h3>{name || 'Biểu mẫu chưa đặt tên'}</h3>
                    {description && <p>{description}</p>}
                  </header>
                  {fields.length ? (
                    <FormInputs
                      fields={fields}
                      values={previewValues}
                      onChange={(key, value) =>
                        setPreviewValues((values) => ({ ...values, [key]: value }))
                      }
                    />
                  ) : (
                    <Empty title="Biểu mẫu chưa có thành phần" />
                  )}
                </section>
              ),
            },
            {
              id: 'paper',
              label: 'Bản in A4',
              printable: true,
              content: (
                <PreviewPaper
                  name={name}
                  code={code}
                  description={description}
                  fields={fields}
                  values={previewValues}
                  printConfig={printConfig}
                />
              ),
            },
          ]}
          footer={
            <>
              {invalidField ? (
                <div className="error-box" role="alert">
                  Trường số {invalidLabelIndex + 1} ({invalidField.key}). {fieldLabelError(invalidField.label)}
                </div>
              ) : (
                <ErrorBox message={action.error} />
              )}
              {missingApproverPosition && (
                <p className="studio-preview-requirement">
                  Chọn chức danh người duyệt trong trình thiết kế để ban hành mẫu.
                </p>
              )}
              <label className="field-label">Đơn vị áp dụng
                <select value={targetUnit || template?.targetUnitId || ''} onChange={(event) => setTargetUnit(event.target.value)}>
                  <option value="">Theo phân công hiện tại</option>
                  {targetUnits.data?.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </label>
              <div className="document-preview-actions">
                <button
                  type="button"
                  className="button"
                  disabled={action.busy}
                  onClick={() => {
                    setPreview(false);
                    if (!invalidField) return;
                    setSelected(invalidField.key);
                    setStudioView('fields');
                    setLayout((previous) => ({ ...previous, properties: true }));
                    setFocusFieldLabel(true);
                  }}
                >
                  {invalidField ? 'Sửa nhãn trường' : 'Tiếp tục chỉnh sửa'}
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={action.busy || missingApproverPosition || Boolean(invalidField)}
                  onClick={() =>
                    action.run(
                      async () => {
                        await saveForm({ existing: template, name, code, fields, targetUnitId: targetUnit || template?.targetUnitId });
                        removeEditorDraft(draftKey);
                        setDirty(false);
                        router.push('/forms');
                      },
                      id
                        ? 'Đã cập nhật biểu mẫu.'
                        : can(actor, 'FORM_PUBLISH')
                          ? 'Đã ban hành mẫu dùng chung.'
                          : 'Đã lưu mẫu nháp. Mở thư viện để gửi kiểm duyệt.',
                    )
                  }
                >
                  {!id && can(actor, 'FORM_PUBLISH') ? (
                    <TbRocket className="tactile-icon" size={18} aria-hidden="true" />
                  ) : (
                    <FloppyDisk size={18} aria-hidden="true" />
                  )}
                  {action.busy
                    ? 'Đang lưu…'
                    : id
                      ? 'Lưu phiên bản mới'
                      : can(actor, 'FORM_PUBLISH')
                        ? 'Ban hành mẫu'
                        : 'Lưu mẫu nháp'}
                </button>
              </div>
            </>
          }
        />
      )}
    </>
  );
}
