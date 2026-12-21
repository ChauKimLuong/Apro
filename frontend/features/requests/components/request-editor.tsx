'use client';
import { FormInputs } from '@/features/forms/components/form-inputs';
import { Empty, ErrorBox, Step } from '@/components/shared';

import { LazyDocumentPreview, PreviewPaper } from '@/features/documents/components/lazy-document-preview';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useUnsavedNavigation } from '@/components/shared/use-unsaved-navigation';
import { useSession } from '@/features/auth/hooks/use-session';
import type { Actor } from '@/features/auth/types';
import { Field, Template } from '@/features/forms/types';
import { can } from '@/features/permissions/can';
import { normalizeSearchText } from '@/lib/format/search-text';

import { RequestItem, type FormData, type FormValue } from '@/features/requests/types';
import { loadActiveTemplate, loadActiveTemplates } from '@/features/forms/catalog';
import { useRequestSave } from '../hooks/use-request-save';
import {
  isFormData,
  readRequestDraft,
  reconcileRequestDraft,
  writeRequestDraft,
} from '../request-draft';
import Link from 'next/link';
import {api} from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';

import {
  TbArrowLeft as ArrowLeft,
  TbCircleCheck as CheckCircle,
  TbEye as Eye,
  TbFileDescription as FileText,
  TbDeviceFloppy as FloppyDisk,
  TbSend as PaperPlaneTilt,
  TbShieldCheck as ShieldCheck,
  TbSparkles,
} from 'react-icons/tb';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { RequestTemplatePicker } from './request-template-picker';
import { RequestAiFillDialog } from './request-ai-fill-dialog';
import type { RequestAiSuggestions } from '../api';
import './request-editor.css';
import { RequesterInfo } from './requester-info';
import { requestDocumentContext } from '@/features/documents/request-document';

function withRequesterDetails(fields: Field[], values: FormData, actor: Actor): FormData {
  const textFields = fields
    .filter(({ type }) => type === 'TEXT')
    .map(({ key, label }) => ({
      key,
      label: normalizeSearchText(label)
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    }));
  const nameFields = textFields.filter(
    ({ key, label }) =>
      key === 'requester_name' ||
      /^(ho (va )?ten( nhan vien| nguoi (de nghi|lap|lam don))?|nguoi de nghi)$/.test(label),
  );
  const unitFields = textFields.filter(
    ({ key, label }) =>
      key === 'requester_unit' ||
      /^(don vi cong tac|don vi nguoi (de nghi|lap)|bo phan|phong ban|bo phan phong ban|phong ban bo phan)$/.test(label),
  );
  const plainUnitFields = textFields.filter(({ label }) => label === 'don vi');
  // A plain “Đơn vị” can also mean a unit of measure on forms without requester details.
  if (!unitFields.length && nameFields.length && plainUnitFields.length === 1) {
    unitFields.push(plainUnitFields[0]);
  }

  const result = { ...values };
  const defaults = [
    [nameFields, actor.fullName],
    [unitFields, actor.unitName],
    [
      textFields.filter(
        ({ key, label }) =>
          key === 'employeeCode' ||
          key === 'employee_code' ||
          /^(ma nhan vien( msnv)?|msnv)$/.test(label),
      ),
      actor.employeeCode,
    ],
    [
      textFields.filter(
        ({ key, label }) =>
          key === 'requester_position' ||
          /^(chuc danh|chuc danh (nhan vien|nguoi de nghi)|chuc vu)$/.test(label),
      ),
      actor.positionName,
    ],
    [
      textFields.filter(
        ({ key, label }) =>
          key === 'requester_email' ||
          /^(email cong viec|email (nhan vien|nguoi de nghi))$/.test(label),
      ),
      actor.email,
    ],
  ] as const;
  for (const [matchingFields, value] of defaults) {
    if (!value?.trim()) continue;
    for (const { key } of matchingFields) {
      const current = result[key];
      if (current == null || (typeof current === 'string' && !current.trim())) {
        result[key] = value;
      }
    }
  }
  return result;
}

function readRecentTemplates(key: string): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}
function validate(fields: Field[], data: FormData) {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.type === 'SECTION') continue;
    const fieldValue = data[f.key];
    if (f.type === 'NUMBER' && typeof fieldValue === 'number') {
      if (f.min != null && fieldValue < f.min)
        errors[f.key] = `Giá trị phải lớn hơn hoặc bằng ${f.min}.`;
      if (f.max != null && fieldValue > f.max)
        errors[f.key] = `Giá trị phải nhỏ hơn hoặc bằng ${f.max}.`;
    }
    if (
      f.is_required &&
      (fieldValue === undefined ||
        (typeof fieldValue === 'string' && !fieldValue.trim()) ||
        fieldValue === null ||
        (f.type === 'TABLE' && Array.isArray(fieldValue) && !fieldValue.length) ||
        (f.type === 'CHECKBOX' && fieldValue !== true))
    )
      errors[f.key] = 'Vui lòng hoàn thành ' + f.label.toLowerCase() + '.';
    if (f.type === 'TABLE' && Array.isArray(fieldValue)) {
      const incomplete = fieldValue.findIndex((row: Record<string, unknown>) =>
        (f.columns ?? []).some((column) => {
          const value = row?.[column.key];
          return (
            value === undefined || value === null || (typeof value === 'string' && !value.trim())
          );
        }),
      );
      if (incomplete >= 0)
        errors[f.key] =
          `Dòng ${incomplete + 1}: vui lòng điền đủ các cột của ${f.label.toLowerCase()}.`;
    }
  }
  if (
    typeof data.startDate === 'string' &&
    typeof data.endDate === 'string' &&
    data.startDate > data.endDate
  )
    errors.endDate = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  return errors;
}
export function RequestEditor({ draft, onSaved }: { draft?: RequestItem; onSaved?: () => void }) {
  const { actor, confirm } = useSession(),
    router = useRouter(),
    forms = useResource<Template[]>(draft ? null : 'active', loadActiveTemplates),
    action = useAction();
  const [selected, setSelected] = useState<Template | null>(null),
    [values, setValues] = useState<FormData>(() =>
      draft ? withRequesterDetails(draft.fields, draft.form_data, actor) : {},
    ),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState(false),
    [localSaved, setLocalSaved] = useState(false),
    [recoveredRequestId, setRecoveredRequestId] = useState<string | null>(null),
    [recentIds, setRecentIds] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [aiScope, setAiScope] = useState<string | null>(null);
  const [selecting, setSelecting] = useState<Template | null>(null);
  const [selectionError, setSelectionError] = useState('');
  const aiTrigger = useRef<HTMLButtonElement>(null);
  const templateRequest = useRef<AbortController | null>(null);
  const [previewDate] = useState(() => new Date().toISOString());
  const dirty = useRef(false),
    titleRef = useRef<HTMLHeadingElement>(null);
  useUnsavedNavigation(() => dirty.current);
  const fields = draft?.fields || selected?.fields || [],
    name = draft?.form_name || selected?.name || '',
    code = draft?.form_code || selected?.code || '',
    description = draft?.form_description || selected?.description || '';
  const recentKey = 'orva:request-template-history:' + actor.assignmentId;
  useEffect(() => {
    if (!draft) setRecentIds(readRecentTemplates(recentKey));
  }, [draft, recentKey]);
  useEffect(() => {
    if (selected) titleRef.current?.focus();
  }, [selected]);
  const draftPrefix = 'flowpilot:draft:' + actor.assignmentId + ':';
  const templateDraftKey = (form: Template) => draftPrefix + form.id + ':v' + form.version;
  const localKey = draft ? draftPrefix + draft.id : selected ? templateDraftKey(selected) : draftPrefix + 'new';
  const aiTemplateId = draft?.form_template_id ?? selected?.id;
  const aiTemplateVersion = draft?.template_snapshot.version ?? selected?.version;
  const saveOperation = useRequestSave(localKey, draft);
  // Restore once per draft; later renders must not replace the user's edits.
  const restoreDraft = useEffectEvent(() => {
    if (!draft) return;
    const saved = readRequestDraft(localKey);
    if (!saved) return;
    setValues(withRequesterDetails(draft.fields, saved, actor));
    setLocalSaved(true);
    dirty.current = true;
  });
  useEffect(() => {
    restoreDraft();
  }, [draft?.id]);
  useEffect(() => () => templateRequest.current?.abort(), []);
  const chooseLinkedTemplate = useEffectEvent(() => {
    if (draft || selected || !forms.data) return;
    const id = new URLSearchParams(window.location.search).get('template');
    const form = forms.data.find(
      (f) => f.id === id && f.status === 'ACTIVE',
    );
    if (form) choose(form);
  });
  useEffect(() => {
    chooseLinkedTemplate();
  }, [forms.data]);
  async function choose(summary: Template) {
    templateRequest.current?.abort();
    const controller = new AbortController();
    templateRequest.current = controller;
    setSelecting(summary);
    setSelectionError('');
    action.setError('');
    try {
      const form = await loadActiveTemplate(summary.id, controller.signal);
      if (controller.signal.aborted) return;
      setSelected(form);
      setFiles([]);
      setErrors({});
      setRecoveredRequestId(null);
      const prior = readRecentTemplates(recentKey);
      const next = [
        form.id,
        ...(prior.length ? prior : recentIds).filter((id) => id !== form.id),
      ].slice(0, 8);
      setRecentIds(next);
      try {
        localStorage.setItem(recentKey, JSON.stringify(next));
      } catch {}
      let copiedValues: FormData | null = null;
      const copyKey = 'flowpilot:copy:' + actor.assignmentId;
      try {
        const copied = JSON.parse(sessionStorage.getItem(copyKey) ?? 'null');
        if (copied?.templateId === form.id && isFormData(copied.formData)) {
          copiedValues = copied.formData;
          sessionStorage.removeItem(copyKey);
        }
      } catch {}
      const saved = copiedValues === null ? readRequestDraft(templateDraftKey(form)) : null;
      const initial = copiedValues ?? saved ?? {};
      setLocalSaved(saved !== null);
      setValues(withRequesterDetails(form.fields, initial, actor));
      dirty.current = Object.keys(initial).length > 0;
    } catch (error) {
      if (!controller.signal.aborted) {
        setSelectionError(error instanceof Error ? error.message : 'Không mở được biểu mẫu.');
      }
    } finally {
      if (!controller.signal.aborted) {
        templateRequest.current = null;
        setSelecting(null);
      }
    }
  }
  const editingLocked = action.busy || saveOperation.pendingSubmit || saveOperation.creationUnknown;
  function updateValues(updates: FormData) {
    if (editingLocked || !Object.keys(updates).length) return;
    dirty.current = true;
    const next = { ...values, ...updates };
    setValues(next);
    setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(updates).map((key) => [key, ''])) }));
    setLocalSaved(writeRequestDraft(localKey, next));
  }
  function change(key: string, value: FormValue) {
    updateValues({ [key]: value });
  }
  function closeAi() {
    setAiScope(null);
    requestAnimationFrame(() => aiTrigger.current?.focus());
  }
  function applyAi(suggestions: RequestAiSuggestions) {
    const keys = new Set(fields.map(({ key }) => key));
    const updates = Object.fromEntries(Object.entries(suggestions).filter(([key]) => {
      const current = values[key];
      return keys.has(key) && (current == null || (typeof current === 'string' && !current.trim()));
    }));
    updateValues(updates);
    closeAi();
  }
  type Plan={duplicate:boolean,valid:boolean,steps:{id:string,name:string,error:string|null,condition:{matched:boolean,missing?:string[]},assignees:{name:string}[]}[]};
  const [routePlan,setRoutePlan]=useState<{key:string,plan?:Plan}>();
  const key=JSON.stringify({id:aiTemplateId,requesterAssignmentId:actor.assignmentId,values});
  const ready=!!aiTemplateId&&(draft?.canSubmit??selected?.canSubmitRequest??false);
  useEffect(()=>{
    if(!ready)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const {id,...body}=JSON.parse(key);
      api<{data:Plan}>('workflows/'+id+'/preview','POST',body,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setRoutePlan({key,plan:data})}).catch(()=>{if(!controller.signal.aborted)setRoutePlan({key})});
    },450);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[ready,key]);
  const pendingPreview=ready&&routePlan?.key!==key;
  const plan=ready&&routePlan?.key===key?routePlan.plan:undefined;
  const leave = draft?.leaveDaysConfig ?? selected?.leaveDaysConfig;
  const start = leave ? values[leave.startFieldKey] : null;
  const end = leave ? values[leave.endFieldKey] : null;
  const calendar=useResource<{holidays:string[],makeup:string[]}>("profile/calendar").data;
  let leaveDays = typeof start === 'string' && typeof end === 'string' && start <= end
    ? Array.from({ length: 7 }, (_, day) => {
        const first = Date.parse(start + 'T00:00:00Z');
        const last = Date.parse(end + 'T00:00:00Z');
        const offset = (day - new Date(first).getUTCDay() + 7) % 7;
        return day === 0 || day === 6 ? 0 : Math.max(0, Math.floor((last - first - offset * 86400000) / 604800000) + 1);
      }).reduce((sum, count) => sum + count, 0)
    : null;
  if(leaveDays!==null&&calendar&&typeof start==='string'&&typeof end==='string'){
    leaveDays+=calendar.makeup.filter(d=>d>=start&&d<=end&&new Date(d).getUTCDay()%6===0).length-calendar.holidays.filter(d=>d>=start&&d<=end&&new Date(d).getUTCDay()%6!==0).length;
  }
  async function save(submit: boolean) {
    if (submit) {
      const invalid = validate(fields, values);
      if (leave && typeof start === 'string' && typeof end === 'string' && start > end)
        invalid[leave.endFieldKey] = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
      setErrors(invalid);
      if (Object.keys(invalid).length) {
        document.getElementById('field-' + Object.keys(invalid)[0])?.focus();
        return;
      }
      if (
        !(await confirm(
          plan?.duplicate?'Đã có đơn cùng nội dung đang chờ. Vẫn gửi thêm?':plan&&!plan.valid?'Chưa xác định được người duyệt. Bạn vẫn muốn gửi?':'Gửi yêu cầu phê duyệt?',
          ready&&!plan?'Chưa kiểm tra được luồng và đơn trùng. Bạn vẫn có thể gửi để hệ thống kiểm tra điều kiện phê duyệt.':'Sau khi gửi, nội dung đơn được giữ nguyên. Người duyệt sẽ nhận thông báo để xử lý.',
        ))
      )
        return;
    }
    await action.run(
      async () => {
        const { id } = await saveOperation.save({
          templateId: selected?.id, templateVersion: selected?.version,
          formData: values, submit, files,
        });
        reconcileRequestDraft(localKey, values, values);
        dirty.current = false;
        saveOperation.complete();
        onSaved?.();
        router.push('/requests/' + id);
      },
      saveOperation.canRetryCreate
        ? 'Đã tìm thấy bản nháp đã lưu.'
        : submit ? 'Đã gửi yêu cầu phê duyệt.' : 'Đã lưu bản nháp.',
    );
  }
  if (!can(actor, 'REQUEST_CREATE')) return <Empty title="Bạn chưa có quyền tạo yêu cầu" />;
  if (!draft && !selected) {
    return (
      <RequestTemplatePicker
        templates={(forms.data ?? []).filter(
          (form) => form.status === 'ACTIVE',
        )}
        recentIds={recentIds}
        loading={forms.loading}
        error={forms.error}
        selecting={selecting}
        selectionError={selectionError || action.error}
        canCreateForm={can(actor, 'FORM_CREATE')}
        onRetry={forms.reload}
        onChoose={choose}
      />
    );
  }

  const approver = draft
    ? draft.approver_name || draft.approver_position || 'Theo quy trình của mẫu'
    : selected?.approver_type === 'POSITION'
      ? selected.target_position_name || 'Theo chức danh trong quy trình'
      : selected?.approver_type === 'DIRECT_MANAGER'
        ? 'Quản lý trực tiếp của bạn'
        : 'Theo quy trình của mẫu';

  return (
    <>
      <div className="request-compose no-print">
        <button
          type="button"
          className="back-link"
          disabled={action.busy}
          onClick={async () => {
            if (
              dirty.current &&
              !(await confirm(
                'Rời khỏi biểu mẫu?',
                localSaved
                  ? 'Dữ liệu đã được lưu tạm trên trình duyệt này.'
                  : 'Thay đổi chưa lưu có thể bị mất.',
              ))
            )
              return;
            if (draft) onSaved?.();
            else {
              dirty.current = false;
              setSelected(null);
              saveOperation.reset();
            }
          }}
        >
          <ArrowLeft size={17} aria-hidden="true" />{' '}
          {draft ? 'Quay lại chi tiết' : 'Chọn biểu mẫu khác'}
        </button>
        <div className="request-compose-layout">
          <div className="request-compose-canvas">
            <section
              className="panel request-compose-paper cloud-surface"
              aria-labelledby="request-compose-title"
            >
              <header className="request-compose-paper-head">
                <span className="request-template-icon">
                  <FileText size={24} aria-hidden="true" />
                </span>
                <div>
                  <h1 id="request-compose-title" ref={titleRef} tabIndex={-1}>
                    {name}
                  </h1>
                  {description && <p>{description}</p>}
                </div>
                {aiTemplateId && aiTemplateVersion && (
                  <button ref={aiTrigger} type="button" className="button request-ai-trigger"
                    aria-haspopup="dialog" disabled={editingLocked} onClick={() => setAiScope(localKey)}>
                    <TbSparkles size={17} aria-hidden="true" /> Điền bằng AI
                  </button>
                )}
              </header>
              <ErrorBox message={action.error} />
              {recoveredRequestId && (
                <p role="status">
                  Nội dung đang nhập được giữ lại.{' '}
                  <Link href={'/requests/' + recoveredRequestId}>Mở bản nháp vừa khôi phục</Link>
                </p>
              )}
              {(saveOperation.pendingSubmit || saveOperation.creationUnknown) && (
                <div role="status">
                  <p>
                    {saveOperation.canRetryCreate
                      ? 'Chưa nhận được phản hồi khi tạo đơn. Thử lại để mở bản nháp bằng dữ liệu đã gửi.'
                      : saveOperation.creationUnknown
                        ? 'Chưa xác định được kết quả tạo đơn. Hãy kiểm tra danh sách trước khi tạo lại.'
                        : 'Kết quả gửi chưa được xác nhận. Bấm Kiểm tra kết quả gửi để tiếp tục, nội dung được giữ nguyên.'}
                  </p>
                  <Link href="/requests">Kiểm tra yêu cầu đã lưu</Link>
                  {saveOperation.canRetryCreate && (
                    <button
                      type="button"
                      className="button"
                      disabled={action.busy}
                      onClick={() => save(false)}
                    >
                      Thử lại lưu bản nháp
                    </button>
                  )}
                  {saveOperation.creationUnknown && !saveOperation.canRetryCreate && (
                    <button
                      type="button"
                      className="button"
                      onClick={async () => {
                        if (
                          await confirm(
                            'Tạo đơn mới sau khi kiểm tra?',
                            'Chỉ tiếp tục nếu danh sách chưa có đơn vừa tạo. Thao tác này bắt đầu một đơn mới từ nội dung đang giữ.',
                          )
                        )
                          saveOperation.startNew();
                      }}
                    >
                      Đã kiểm tra, bắt đầu đơn mới
                    </button>
                  )}
                </div>
              )}
              <RequesterInfo profile={actor} />
              <fieldset
                disabled={
                  action.busy || saveOperation.pendingSubmit || saveOperation.creationUnknown
                }
                aria-busy={action.busy}
              >
                <legend className="sr-only">Nội dung yêu cầu</legend>
                <FormInputs
                  fields={fields}
                  values={values}
                  onChange={change}
                  errors={{ ...action.errors, ...errors }}
                />
                {leaveDays !== null && Number.isFinite(leaveDays) && <p role="status">{leaveDays} ngày làm việc</p>}
                <label className="field-label" style={{marginTop: 20}}>
                  Tệp đính kèm (PDF, PNG, JPEG)
                  <span className="compose-file-control">
                    <b className="button">Chọn tệp</b>
                    <span>{files.length ? files.map(f=>f.name).join(', ') : 'Chưa chọn tệp'}</span>
                  <input type="file" multiple accept="application/pdf,image/png,image/jpeg" onChange={(event) => {
                    const selectedFiles = Array.from(event.currentTarget.files ?? []);
                    if (selectedFiles.length + (draft?.attachments?.length ?? 0) > 5 || selectedFiles.some((file) => file.size > 2 * 1024 * 1024)) {
                      action.setError('Tối đa 5 tệp, mỗi tệp không quá 2 MiB.');
                      event.currentTarget.value = '';
                      setFiles([]);
                    } else {
                      action.setError('');
                      setFiles(selectedFiles);
                    }
                  }} />
                  </span>
                  <small>Tối đa 5 tệp, mỗi tệp không quá 2 MiB.</small>
                </label>
              </fieldset>
            </section>
          </div>
          <aside className="request-compose-aside" aria-label="Thao tác và phê duyệt">
            <section className="panel request-compose-panel cloud-surface">
              <div className="request-compose-panel-heading">
                <h2>Yêu cầu của bạn</h2>
                <HelpPopover label="Cách lưu và gửi yêu cầu">
                  {
                    'Hoàn thành các trường có dấu * trước khi gửi. Lưu bản nháp để tiếp tục sau. Sau khi gửi, nội dung đơn và người duyệt được lưu theo hồ sơ.'
                  }
                </HelpPopover>
              </div>
              {draft?.status === 'RETURNED' && (
                <div className="request-compose-returned">
                  <b>Cần bổ sung</b>
                  {draft.decision_comment && <p>{draft.decision_comment}</p>}
                </div>
              )}
              {selected?.workflow_status==='MISSING' ? <p className="helper" role="status">Chưa có quy trình phê duyệt cho phiên bản này. Bạn có thể lưu nháp và gửi sau khi quản trị viên thiết lập quy trình.</p> :
                (draft?.canSubmit ?? selected?.canSubmitRequest)===false && <p className="helper">Chỉ lưu nháp. Hãy kiểm tra quyền gửi và quy trình của phiên bản này.</p>}
              <div className="request-compose-actions">
                <button
                  type="button"
                  className="button"
                  disabled={action.busy}
                  onClick={() => setPreview(true)}
                >
                  <Eye size={18} aria-hidden="true" /> Xem trước A4
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={
                    action.busy || saveOperation.pendingSubmit || saveOperation.creationUnknown
                  }
                  onClick={() => save(false)}
                >
                  <FloppyDisk size={18} aria-hidden="true" />{' '}
                  {action.busy ? 'Đang lưu…' : 'Lưu bản nháp'}
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={pendingPreview || action.busy || saveOperation.creationUnknown || !(draft?.canSubmit ?? selected?.canSubmitRequest ?? can(actor, 'REQUEST_SUBMIT'))}
                  onClick={() => save(true)}
                >
                  <PaperPlaneTilt className="tactile-icon" size={18} aria-hidden="true" />{' '}
                  {action.busy
                    ? 'Đang xử lý…'
                    : saveOperation.pendingSubmit
                      ? 'Kiểm tra kết quả gửi'
                      : draft?.status === 'RETURNED'
                        ? 'Gửi lại phê duyệt'
                        : 'Gửi phê duyệt'}
                </button>
              </div>
              {localSaved && (
                <p className="request-compose-saved" role="status">
                  <CheckCircle size={16} aria-hidden="true" /> Đã lưu tạm trên trình duyệt này
                </p>
              )}
            </section>
            <section className="panel request-compose-panel request-compose-workflow cloud-surface">
              <h2>
                <ShieldCheck size={20} aria-hidden="true" /> Luồng phê duyệt
              </h2>
              <Step title="Soạn yêu cầu" active />
              {pendingPreview&&<p role="status">Đang kiểm tra luồng duyệt và đơn trùng…</p>}
              {plan?.duplicate&&<p role="alert">Bạn đã có một đơn cùng nội dung đang chờ duyệt.</p>}
              {ready&&routePlan?.key===key&&!plan&&<p role="status">Chưa thể tính các bước dự kiến.</p>}
              {plan?plan.steps.map(step=><Step key={step.id} title={step.name} description={step.condition.missing?.length ? 'Chờ nhập ' + step.condition.missing.map(key=>key==='@leaveDays'?'ngày nghỉ':fields.find(f=>f.key===key)?.label || 'thông tin điều kiện').join(', ') : step.error ? (step.error.includes('chưa có quản lý trực tiếp') ? 'Bạn chưa có quản lý trực tiếp. Hãy lưu nháp và liên hệ nhân sự để cập nhật phân công trước khi gửi.' : step.error.replace(/^Quy tắc \d+ · /g,'')) : (!step.condition.matched?'Bỏ qua vì không thỏa điều kiện':step.assignees.map(a=>a.name).join(', ')||'Chưa xác định người duyệt')}/>):!draft && selected?.approvalSteps?.length ? selected.approvalSteps.map((step,i)=>
                <Step key={i} title={step.name} description={step.conditional ? 'Có thể bỏ qua theo điều kiện' : 'Bước bắt buộc'} />
              ) : <Step title="Chờ phê duyệt" description={approver} />}
              <Step title="Nhận kết quả" />
            </section>
          </aside>
        </div>
      </div>
      {aiScope === localKey && aiTemplateId && aiTemplateVersion && (
        <RequestAiFillDialog
          templateId={aiTemplateId}
          templateVersion={aiTemplateVersion}
          requestId={draft?.id}
          fields={fields}
          values={values}
          onApply={applyAi}
          onClose={closeAi}
        />
      )}
      {preview && (
        <LazyDocumentPreview
          title="Xem trước yêu cầu"
          onClose={() => setPreview(false)}
          views={[
            {
              id: 'paper',
              label: 'Bản in A4',
              printable: true,
              content: (
                <PreviewPaper
                  requester={actor}
                  name={name}
                  code={code}
                  description={description}
                  fields={fields}
                  values={values}
                  printConfig={
                    draft ? draft.template_snapshot.print_config : selected?.print_config
                  }
                  context={
                    draft
                      ? { ...requestDocumentContext(draft), status: 'DRAFT' }
                      : {
                          status: 'DRAFT',
                          date: previewDate,
                          templateVersion: selected?.version,
                        }
                  }
                />
              ),
            },
          ]}
          footer={
            <div className="document-preview-actions">
              <button type="button" className="button" onClick={() => setPreview(false)}>
                Tiếp tục soạn
              </button>
            </div>
          }
        />
      )}
    </>
  );
}
