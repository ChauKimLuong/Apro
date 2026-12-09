import { useId, useState } from 'react';
import type {
  AuthError,
  RequestDraftField,
  RequestDraftSummary,
  RequestDraftValue,
  RequestDraftValues,
  SubmittedRequestResponse,
  FormDateRange,
  RequestAttachment,
  LeaveDaysConfig,
} from './api';
import { AttachmentList, formatAttachmentSize, type AttachmentDownload } from './RequestAttachments';
import { Feedback } from './forms';
import { RequestCancelAction } from './RequestCancelAction';
import { RequestApprovalProgress } from './SubmittedRequests';

const draftDateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function RequestDraftList({
  items,
  busy,
  error,
  message,
  onOpen,
  onReload,
}: {
  items?: RequestDraftSummary[];
  busy: boolean;
  error?: AuthError;
  message?: string;
  onOpen: (id: string) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback message={message} />
      <Feedback error={error} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
        Tải lại danh sách
      </button>
      {busy && <p role="status">Đang tải đơn nháp…</p>}
      {items?.length === 0 && <p>Phân công đang chọn chưa có đơn nháp.</p>}
      {!!items?.length && (
        <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Danh sách đơn nháp">
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên mẫu</th>
                <th scope="col">Ngày tạo đơn</th>
              </tr>
            </thead>
            <tbody>
              {items.map((draft) => (
                <tr key={draft.id}>
                  <th scope="row">
                    <button type="button" className="text-link employee-name" disabled={busy} onClick={() => void onOpen(draft.id)}>
                      {draft.templateName}
                    </button>
                  </th>
                  <td>{draftDateFormat.format(new Date(draft.createdAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DraftFieldInput({
  field,
  value,
  earliestDate,
  error,
  busy,
  onChange,
}: {
  field: Omit<RequestDraftField, 'order'>;
  value: RequestDraftValue | undefined;
  earliestDate?: string;
  error?: string;
  busy: boolean;
  onChange: (value?: RequestDraftValue) => void;
}) {
  const id = useId();
  const detailId = `${id}-detail`;
  const control = {
    id,
    disabled: busy,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || field.isRequired ? detailId : undefined,
  };
  const text = typeof value === 'string' ? value : '';

  function renderControl() {
    switch (field.type) {
      case 'TEXTAREA':
        return <textarea {...control} rows={4} value={text} onChange={(event) => onChange(event.currentTarget.value || undefined)} />;
      case 'NUMBER':
        return <input {...control} type="number" step="any" value={typeof value === 'number' ? value : ''} onChange={(event) => onChange(event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber)} />;
      case 'SELECT':
        return (
          <select {...control} value={text} onChange={(event) => onChange(event.currentTarget.value || undefined)}>
            <option value="">Chưa chọn</option>
            {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        );
      case 'CHECKBOX':
        return (
          <select
            {...control}
            value={typeof value === 'boolean' ? String(value) : ''}
            onChange={(event) => {
              const selected = event.currentTarget.value;
              onChange(selected === '' ? undefined : selected === 'true');
            }}
          >
            <option value="">Chưa chọn</option>
            <option value="true">Có</option>
            <option value="false">Không</option>
          </select>
        );
      case 'TEXT':
      case 'DATE':
        return <input {...control} type={field.type === 'DATE' ? 'date' : 'text'} min={earliestDate} value={text} onChange={(event) => onChange(event.currentTarget.value || undefined)} />;
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{field.label}</label>
      {renderControl()}
      {(error || field.isRequired) && (
        <p id={detailId} className={error ? 'field-error' : 'field-hint'}>
          {error || 'Bắt buộc khi gửi đơn.'}
        </p>
      )}
    </div>
  );
}

function countLeaveDays(start?: RequestDraftValue, end?: RequestDraftValue) {
  if (typeof start !== 'string' || typeof end !== 'string' || end < start) return;
  const first = new Date(start + 'T00:00:00Z');
  const last = Date.parse(end + 'T00:00:00Z');
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(last)) return;
  const days = (last - first.getTime()) / 86_400_000 + 1;
  let total = Math.floor(days / 7) * 5;
  for (let offset = 0; offset < days % 7; offset++) {
    const weekday = (first.getUTCDay() + offset) % 7;
    if (weekday >= 1 && weekday <= 5) total++;
  }
  return total;
}

export function RequestEditor({
  template,
  dateRanges = [],
  revisionReason,
  initialValues,
  message,
  canSave,
  canSubmit,
  busy,
  error,
  onReload,
  onCancel,
  attachmentDraft,
  onSave,
  onSend,
}: {
  template: { name: string; fields: Array<Omit<RequestDraftField, 'order'>>; leaveDaysConfig?: LeaveDaysConfig | null };
  dateRanges?: FormDateRange[];
  revisionReason?: string | null;
  initialValues?: RequestDraftValues;
  message?: string;
  canSave: boolean;
  canSubmit: boolean;
  busy: boolean;
  error?: AuthError;
  onReload?: () => Promise<void>;
  onCancel?: () => Promise<void>;
  attachmentDraft?: {
    files?: RequestAttachment[];
    download?: AttachmentDownload;
    onUpload?: (files: File[]) => Promise<void>;
    onRemove?: (id: string) => Promise<void>;
  };
  onSave: (values: RequestDraftValues, files: File[]) => Promise<void>;
  onSend: (values: RequestDraftValues, files: File[]) => Promise<void>;
}) {
  const needsReload = Boolean(onReload && error?.code === 'REQUEST_DRAFT_CHANGED');
  const draftClosed = error?.code === 'REQUEST_DRAFT_NOT_EDITABLE';
  const [values, setValues] = useState<RequestDraftValues>(initialValues ?? {});
  const leaveDaysId = useId();
  const fileInputId = useId();
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string>();
  const canAttach = attachmentDraft ? Boolean(attachmentDraft.onUpload) : canSave || canSubmit;

  function chooseFiles(files: File[]) {
    setFileError(undefined);
    if (!files.length) return;
    const count = attachmentDraft?.files?.length ?? pendingFiles.length;
    if (count + files.length > 5) {
      setFileError('Mỗi đơn có thể đính kèm tối đa 5 tệp.');
      return;
    }
    if (files.some((file) => file.size === 0 || file.size > 2 * 1024 * 1024)) {
      setFileError('Mỗi tệp phải có nội dung và không vượt quá 2 MiB.');
      return;
    }
    if (attachmentDraft?.onUpload) void attachmentDraft.onUpload(files);
    else setPendingFiles((current) => [...current, ...files]);
  }
  const { leaveDaysConfig } = template;
  const leaveDays = leaveDaysConfig
    ? countLeaveDays(values[leaveDaysConfig.startFieldKey], values[leaveDaysConfig.endFieldKey])
    : undefined;
  const earliestDates = new Map<string, string>();
  const dateErrors = new Map<string, string>();
  for (const { startKey, endKey, message: dateMessage } of dateRanges) {
    const start = values[startKey];
    const end = values[endKey];
    if (typeof start !== 'string' || !start) continue;
    earliestDates.set(endKey, start);
    if (typeof end === 'string' && end && end < start) dateErrors.set(endKey, dateMessage);
  }
  const canActNow = !busy && !draftClosed && !needsReload && dateErrors.size === 0;

  function setValue(key: string, value?: RequestDraftValue) {
    setValues((current) => {
      if (value !== undefined) return { ...current, [key]: value };
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  return (
    <section className="card employee-directory">
      <h2>{template.name}</h2>
      {revisionReason && (
        <section className="employee-status-confirm">
          <h3>Nội dung cần bổ sung</h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{revisionReason}</p>
        </section>
      )}
      <Feedback error={error} message={busy ? undefined : message} />
      {!canSave && !canSubmit && <p>Phân công đang chọn chỉ có quyền xem nội dung.</p>}
      <form
        className="form request-draft-form"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (canActNow && canSubmit) void onSend(values, pendingFiles);
        }}
      >
        {template.fields.map((field) => (
          <DraftFieldInput
            key={field.id}
            field={field}
            value={Object.hasOwn(values, field.key) ? values[field.key] : undefined}
            busy={busy || (!canSave && !canSubmit) || draftClosed}
            earliestDate={earliestDates.get(field.key)}
            error={dateErrors.get(field.key) ?? error?.fields[`values.${field.key}`]}
            onChange={(value) => setValue(field.key, value)}
          />
        ))}
        {leaveDaysConfig && (
          <div className="field">
            <label htmlFor={leaveDaysId}>Số ngày nghỉ</label>
            <output id={leaveDaysId} className="request-leave-days" aria-live="polite" aria-describedby={leaveDaysId + '-hint'}>
              {leaveDays === undefined ? 'Chọn ngày bắt đầu và ngày kết thúc' : `${leaveDays} ngày`}
            </output>
            <p className="field-hint" id={leaveDaysId + '-hint'}>Tính cả hai ngày đầu và cuối nếu là ngày làm việc. Bỏ thứ Bảy và Chủ nhật.</p>
          </div>
        )}
        <AttachmentList attachments={attachmentDraft?.files} download={attachmentDraft?.download}
          onRemove={draftClosed || needsReload ? undefined : attachmentDraft?.onRemove} busy={busy} />
        {canAttach && (
          <div className="field request-attachment-picker">
            <label htmlFor={fileInputId}>{attachmentDraft?.files?.length ? 'Thêm tệp đính kèm' : 'Chọn tệp đính kèm'}</label>
            <input id={fileInputId} type="file" multiple accept=".pdf,.png,.jpg,.jpeg"
              aria-describedby={fileInputId + '-help'} disabled={busy || draftClosed || needsReload}
              onChange={(event) => {
                chooseFiles(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = '';
              }} />
            <p className="field-hint" id={fileInputId + '-help'}>PDF, PNG hoặc JPEG. Tối đa 5 tệp, mỗi tệp 2 MiB.</p>
            {fileError && <p className="field-error" role="alert">{fileError}</p>}
            {!!pendingFiles.length && (
              <ul aria-label="Tệp đã chọn">
                {pendingFiles.map((file, index) => (
                  <li key={file.name + ':' + index}>
                    <span>{file.name} <small>· {formatAttachmentSize(file.size)}</small></span>
                    <button type="button" className="secondary" disabled={busy}
                      aria-label={'Bỏ chọn ' + file.name}
                      onClick={() => setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Bỏ chọn</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(canSave || canSubmit) && (
          <div className="employee-status-actions">
            {needsReload ? (
              <button className="secondary" type="button" disabled={busy} onClick={() => void onReload?.()}>
                Tải lại bản đã lưu
              </button>
            ) : (
              <>
                {canSave && (
                  <button className="secondary" type="button" disabled={!canActNow} onClick={() => void onSave(values, pendingFiles)}>
                    {revisionReason ? 'Lưu bổ sung' : 'Lưu nháp'}
                  </button>
                )}
                {canSubmit && (
                  <button
                    className="primary"
                    type="submit"
                    disabled={!canActNow}
                  >
                    {revisionReason ? 'Gửi lại đơn' : 'Gửi đơn'}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </form>
      {onCancel && !draftClosed && error?.code !== 'REQUEST_CANCEL_CONFLICT' && (
        <RequestCancelAction isDraft busy={busy} onConfirm={onCancel} />
      )}
    </section>
  );
}

export function RequestSubmitted({ submission, busy, onOpen }: {
  submission: SubmittedRequestResponse;
  busy: boolean;
  onOpen: () => Promise<void>;
}) {
  const { message, request } = submission;
  return (
    <section className="card employee-directory">
      <Feedback message={message} />
      <h2>{request.formData.template.name}</h2>
      <dl className="profile-details">
        <div><dt>Trạng thái</dt><dd>Chờ duyệt</dd></div>
        <div><dt>Thời gian gửi</dt><dd>{draftDateFormat.format(new Date(request.submittedAt))}</dd></div>
      </dl>
      <RequestApprovalProgress stepRun={submission.stepRun} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onOpen()}>
        Xem chi tiết đơn
      </button>
    </section>
  );
}
