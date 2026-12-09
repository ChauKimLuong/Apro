'use client';
import { FormInputs } from '@/features/forms/components/form-inputs';
import { Empty, ErrorBox, Step } from '@/components/shared';

import { LazyDocumentPreview, PreviewPaper } from '@/features/documents/components/lazy-document-preview';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useUnsavedNavigation } from '@/components/shared/use-unsaved-navigation';
import { useSession } from '@/features/auth/hooks/use-session';
import { Field, Template } from '@/features/forms/types';
import { can } from '@/features/permissions/can';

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
import { useResource } from '@/lib/api/use-resource';

import {
  TbArrowLeft as ArrowLeft,
  TbCircleCheck as CheckCircle,
  TbEye as Eye,
  TbFileDescription as FileText,
  TbDeviceFloppy as FloppyDisk,
  TbSend as PaperPlaneTilt,
  TbShieldCheck as ShieldCheck,
} from 'react-icons/tb';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { RequestTemplatePicker } from './request-template-picker';
import './request-editor.css';
import { requestDocumentContext } from '@/features/documents/request-document';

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
    [values, setValues] = useState<FormData>(draft?.form_data || {}),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState(false),
    [localSaved, setLocalSaved] = useState(false),
    [recoveredRequestId, setRecoveredRequestId] = useState<string | null>(null),
    [recentIds, setRecentIds] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const selection = useRef(0);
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
  const saveOperation = useRequestSave(localKey, draft);
  // Restore once per draft; later renders must not replace the user's edits.
  const restoreDraft = useEffectEvent(() => {
    if (!draft) return;
    const saved = readRequestDraft(localKey);
    if (!saved) return;
    setValues(saved);
    setLocalSaved(true);
    dirty.current = true;
  });
  useEffect(() => {
    restoreDraft();
  }, [draft?.id]);
  const chooseLinkedTemplate = useEffectEvent(() => {
    if (draft || !forms.data) return;
    const id = new URLSearchParams(window.location.search).get('template');
    const form = forms.data.find(
      (f) => f.id === id && f.status === 'ACTIVE' && f.workflow_status === 'ACTIVE',
    );
    if (form) choose(form);
  });
  useEffect(() => {
    chooseLinkedTemplate();
  }, [forms.data]);
  async function choose(summary: Template) {
    const version = ++selection.current;
    await action.run(async () => {
    const form = await loadActiveTemplate(summary.id);
    if (version !== selection.current) return;
    setSelected(form);
    setFiles([]);
    setErrors({});
    action.setError('');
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
    setValues(initial);
    dirty.current = Object.keys(initial).length > 0;
    });
  }
  function change(key: string, value: FormValue) {
    if (action.busy || saveOperation.pendingSubmit || saveOperation.creationUnknown) return;
    dirty.current = true;
    const next = { ...values, [key]: value };
    setValues(next);
    setErrors((e) => ({ ...e, [key]: '' }));
    setLocalSaved(writeRequestDraft(localKey, next));
  }
  const leave = draft?.leaveDaysConfig ?? selected?.leaveDaysConfig;
  const start = leave ? values[leave.startFieldKey] : null;
  const end = leave ? values[leave.endFieldKey] : null;
  const leaveDays = typeof start === 'string' && typeof end === 'string' && start <= end
    ? Array.from({ length: 7 }, (_, day) => {
        const first = Date.parse(start + 'T00:00:00Z');
        const last = Date.parse(end + 'T00:00:00Z');
        const offset = (day - new Date(first).getUTCDay() + 7) % 7;
        return day === 0 || day === 6 ? 0 : Math.max(0, Math.floor((last - first - offset * 86400000) / 604800000) + 1);
      }).reduce((sum, count) => sum + count, 0)
    : null;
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
          'Gửi yêu cầu phê duyệt?',
          'Sau khi gửi, nội dung đơn được giữ nguyên. Người duyệt sẽ nhận thông báo để xử lý.',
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
          (form) => form.status === 'ACTIVE' && form.workflow_status === 'ACTIVE',
        )}
        recentIds={recentIds}
        loading={forms.loading}
        error={forms.error || action.error}
        canCreateForm={can(actor, 'FORM_CREATE')}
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
                  <span className="request-compose-code">{code}</span>
                  <h1 id="request-compose-title" ref={titleRef} tabIndex={-1}>
                    {name}
                  </h1>
                  {description && <p>{description}</p>}
                </div>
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
                <label className="field-label">
                  Tệp đính kèm (PDF, PNG, JPEG)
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
                  disabled={action.busy || saveOperation.creationUnknown || !(draft?.canSubmit ?? selected?.canSubmitRequest ?? can(actor, 'REQUEST_SUBMIT'))}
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
              <Step title="Chờ phê duyệt" description={approver} />
              <Step title="Nhận kết quả" />
            </section>
          </aside>
        </div>
      </div>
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
                          requester: actor.fullName,
                          unit: actor.unitName,
                          position: actor.positionName,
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
