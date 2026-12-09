import { useId, useState } from "react";
import type {
  ActiveFormTemplate,
  ActiveFormTemplateDetail,
  AuthError,
  FormTemplateDraftDetail,
  FormTemplateWorkingDraft,
  FormTemplateDraftSummary,
  FormTemplateReviewItem,
  FormTemplateReviewDecision,
  FormTemplateReviewDetail,
  ManagedFormTemplate,
  ManagedFormTemplateHistory,
  ManagedFormTemplateRevision,
  ManagedFormTemplateRevisions,
} from "./api";
import { fieldDisplay, formTargetUnitLabel } from "./form-template-presets";
import { Feedback } from "./forms";

const draftDateFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const historyDateFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

const historyEventLabels = {
  FORM_TEMPLATE_SUBMITTED: "Gửi kiểm duyệt",
  FORM_TEMPLATE_RETURNED: "Trả lại mẫu",
  FORM_TEMPLATE_APPROVED: "Duyệt mẫu",
  FORM_TEMPLATE_DEACTIVATED: "Ngừng sử dụng",
  FORM_TEMPLATE_REACTIVATED: "Kích hoạt lại",
  FORM_TEMPLATE_PUBLISHED: "Xuất bản trực tiếp",
} satisfies Record<ManagedFormTemplateHistory['events'][number]['eventType'], string>;

const workingDraftLabels = {
  DRAFT: "Đang soạn",
  RETURNED: "Đã trả lại",
  PENDING_REVIEW: "Chờ kiểm duyệt",
} satisfies Record<FormTemplateWorkingDraft['status'], string>;

function FormTemplateFieldTable({
  fields,
}: {
  fields: FormTemplateDraftDetail["fields"];
}) {
  return (
    <div
      className="directory-table-wrap"
      tabIndex={0}
      role="region"
      aria-label="Các trường đã lưu"
    >
      <table className="directory-table">
        <thead>
          <tr>
            <th scope="col">Thứ tự</th>
            <th scope="col">Trường</th>
            <th scope="col">Kiểu dữ liệu</th>
            <th scope="col">Bắt buộc</th>
            <th scope="col">Lựa chọn</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field.id}>
              <td>{field.sortOrder}</td>
              <th scope="row">
                {field.label}
                <span>{field.key}</span>
              </th>
              <td>{fieldDisplay[field.type].name}</td>
              <td>{field.isRequired ? "Có" : "Không"}</td>
              <td>
                {field.options.length ? (
                  <ul>
                    {field.options.map((option) => (
                      <li key={option}>{option}</li>
                    ))}
                  </ul>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FormTemplateDrafts({
  drafts,
  busy,
  error,
  onReload,
  onCreate,
  onOpen,
}: {
  drafts?: FormTemplateDraftSummary[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onCreate: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
}) {
  return (
    <section
      className="card employee-directory"
      aria-label="Danh sách mẫu nháp"
      aria-busy={busy}
    >
      <Feedback error={error} />
      {busy && <p role="status">Đang tải mẫu nháp…</p>}
      {!busy && error?.status !== 403 && (
        <div className="directory-toolbar">
          {drafts && (
            <button
              type="button"
              className="secondary"
              onClick={() => void onCreate()}
            >
              Tạo mẫu nháp
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => void onReload()}
          >
            Tải lại
          </button>
        </div>
      )}

      {drafts?.length === 0 && <p>Phân công này chưa có mẫu nháp.</p>}

      {!!drafts?.length && (
        <div
          className="directory-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Bảng mẫu nháp"
        >
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên và mã mẫu</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Phiên bản</th>
                <th scope="col">Số trường</th>
                <th scope="col">Ngày tạo</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((draft) => (
                <tr key={draft.id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="text-link employee-name"
                      aria-label={`Mở ${draft.name} · ${draft.code}`}
                      disabled={busy}
                      onClick={() => void onOpen(draft.id)}
                    >
                      {draft.name}
                    </button>
                    <span>{draft.code}</span>
                  </th>
                  <td>
                    {draft.status === "RETURNED" ? "Đã trả lại" : "Bản nháp"}
                  </td>
                  <td>{draft.version}</td>
                  <td>{draft.fieldCount}</td>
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

function DeleteDraftAction({
  draft,
  busy,
  baseVersion,
  onConfirm,
}: {
  draft: { name: string; version: number };
  busy: boolean;
  baseVersion?: number;
  onConfirm: () => Promise<void>;
}) {
  const confirmationId = useId();
  const [confirming, setConfirming] = useState(false);
  return (
    <div>
      <button type="button" className="secondary status-lock-action" disabled={busy}
        aria-expanded={confirming} aria-controls={confirmationId}
        onClick={() => setConfirming(!confirming)}>
        Xóa bản nháp
      </button>
      <section id={confirmationId} className="employee-status-confirm" aria-label="Xác nhận xóa bản nháp" hidden={!confirming}>
        <p>Xóa bản nháp “{draft.name}” (phiên bản {draft.version})?</p>
        <p>{baseVersion === undefined
          ? "Mẫu sẽ biến mất khỏi danh sách Mẫu nháp."
          : `Phiên bản đã duyệt (${baseVersion}) được giữ nguyên.`}</p>
        <div className="employee-status-confirm-buttons">
          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Hủy</button>
          <button type="button" className="secondary status-lock-action" disabled={busy} onClick={() => {
            setConfirming(false);
            void onConfirm();
          }}>Xác nhận xóa</button>
        </div>
      </section>
    </div>
  );
}

export function FormTemplateDraftDetails({
  draft,
  busy,
  error,
  onRetry,
  onEdit,
  onSubmitForReview,
  onPublish,
  onDelete,
}: {
  draft?: FormTemplateDraftDetail;
  busy: boolean;
  error?: AuthError;
  onRetry: () => Promise<void>;
  onEdit: (draft: FormTemplateDraftDetail) => Promise<void>;
  onSubmitForReview: (draft: FormTemplateDraftDetail) => Promise<void>;
  onPublish: (draft: FormTemplateDraftDetail) => Promise<void>;
  onDelete: (draft: FormTemplateDraftDetail) => Promise<void>;
}) {
  return (
    <section
      className="card employee-directory"
      aria-label="Chi tiết mẫu nháp"
      aria-busy={busy}
    >
      <Feedback error={error} />
      {busy && <p role="status">Đang tải chi tiết mẫu nháp…</p>}

      {!busy && error && ![403, 404].includes(error.status) && (
        <button
          type="button"
          className="secondary"
          onClick={() => void onRetry()}
        >
          Tải lại chi tiết
        </button>
      )}

      {draft && (
        <>
          <div className="template-fields-heading">
            <h2>{draft.name}</h2>
            {(draft.status === "DRAFT" || draft.status === "RETURNED") && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void onEdit(draft)}
              >
                {draft.status === "RETURNED" ? "Sửa theo góp ý" : "Chỉnh sửa"}
              </button>
            )}
          </div>
          <dl className="profile-details">
            <div>
              <dt>Mã mẫu</dt>
              <dd>{draft.code}</dd>
            </div>
            <div>
              <dt>Trạng thái</dt>
              <dd>{draft.status === "RETURNED" ? "Đã trả lại" : "Bản nháp"}</dd>
            </div>
            <div>
              <dt>Phiên bản</dt>
              <dd>{draft.version}</dd>
            </div>
            <div>
              <dt>Số trường</dt>
              <dd>{draft.fieldCount}</dd>
            </div>
            <div>
              <dt>Đơn vị áp dụng</dt>
              <dd>{formTargetUnitLabel(draft.targetOrganizationalUnit)}</dd>
            </div>
          </dl>
          {draft.reviewComment && (
            <div>
              <h3>Góp ý kiểm duyệt</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{draft.reviewComment}</p>
            </div>
          )}
          {draft.status === "DRAFT" && (
            <button
              type="button"
              className={draft.canPublish ? undefined : "template-submit-review"}
              aria-busy={busy}
              disabled={busy || draft.fieldCount === 0}
              onClick={() => void (draft.canPublish ? onPublish(draft) : onSubmitForReview(draft))}
            >
              {draft.canPublish ? "Xuất bản" : draft.reviewComment ? "Gửi lại kiểm duyệt" : "Gửi kiểm duyệt"}
            </button>
          )}
          {(draft.status === "DRAFT" || draft.status === "RETURNED") && (
            <DeleteDraftAction draft={draft} busy={busy} onConfirm={() => onDelete(draft)} />
          )}
          {draft.fields.length === 0 ? (
            <p>Thêm ít nhất một trường trước khi {draft.canPublish ? "xuất bản" : "gửi kiểm duyệt"}.</p>
          ) : (
            <FormTemplateFieldTable fields={draft.fields} />
          )}
        </>
      )}
    </section>
  );
}

export function ActiveFormTemplates({
  items,
  busy,
  error,
  onReload,
  onOpen,
  forRequest = false,
}: {
  items?: ActiveFormTemplate[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
  forRequest?: boolean;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      <div className="directory-toolbar">
        {forRequest && <p>Chọn một mẫu đang sử dụng để bắt đầu điền đơn.</p>}
        <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
          Tải lại danh sách
        </button>
      </div>
      {busy && <p role="status">Đang tải danh sách mẫu…</p>}
      {items?.length === 0 && (
        <p>Chưa có mẫu đang sử dụng trong phạm vi của phân công đang chọn.</p>
      )}
      {!!items?.length && (
        <div
          className="directory-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Danh sách mẫu đang sử dụng"
        >
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">{forRequest ? "Tên mẫu" : "Tên và mã mẫu"}</th>
                <th scope="col">Đơn vị áp dụng</th>
                {!forRequest && (
                  <>
                    <th scope="col">Số trường</th>
                    <th scope="col">Ngày duyệt</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="text-link employee-name"
                      aria-label={`${forRequest ? "Chọn mẫu" : "Xem mẫu"} ${item.name} · ${item.code}`}
                      disabled={busy}
                      onClick={() => void onOpen(item.id)}
                    >
                      {item.name}
                    </button>
                    {!forRequest && <span>{item.code}</span>}
                  </th>
                  <td>{formTargetUnitLabel(item.targetOrganizationalUnit)}</td>
                  {!forRequest && (
                    <>
                      <td>{item.fieldCount}</td>
                      <td>{item.reviewedAt ? draftDateFormat.format(new Date(item.reviewedAt)) : "—"}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TemplateUsageAction({
  status,
  busy,
  disabled = false,
  onConfirm,
}: {
  status: ManagedFormTemplate['status'];
  busy: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const confirmationId = useId();
  const [confirming, setConfirming] = useState(false);
  const reactivating = status === "ACTIVE";
  const actionLabel = reactivating ? "Kích hoạt lại" : "Ngừng sử dụng";
  const confirmLabel = reactivating ? "Xác nhận kích hoạt lại" : "Xác nhận ngừng sử dụng";
  const actionClass = reactivating ? "secondary" : "secondary status-lock-action";

  return (
    <>
      <button
        type="button"
        className={actionClass}
        disabled={busy || disabled}
        aria-expanded={confirming}
        aria-controls={confirmationId}
        onClick={() => setConfirming(!confirming)}
      >
        {actionLabel}
      </button>
      <section
        id={confirmationId}
        className="employee-status-confirm"
        aria-label={`${confirmLabel} mẫu`}
        hidden={!confirming}
      >
        <p>
          {reactivating
            ? "Phiên bản đã duyệt sẽ xuất hiện lại trong danh sách Mẫu đang sử dụng của các phân công thuộc phạm vi áp dụng."
            : "Mẫu sẽ được gỡ khỏi danh sách Mẫu đang sử dụng. Các phiên bản đã lưu vẫn còn trong hệ thống."}
        </p>
        <div className="employee-status-confirm-buttons">
          <button type="button" className="secondary" onClick={() => setConfirming(false)}>
            Hủy
          </button>
          <button
            type="button"
            className={actionClass}
            disabled={busy || disabled}
            onClick={() => {
              setConfirming(false);
              void onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </section>
    </>
  );
}

export function ManagedFormTemplates({
  items,
  busy,
  error,
  onReload,
  onChangeUsage,
  onOpenHistory,
  onOpenRevisions,
  onWorkingDraft,
}: {
  items?: ManagedFormTemplate[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onChangeUsage: (id: string, status: ManagedFormTemplate['status']) => Promise<void>;
  onOpenHistory: (id: string) => Promise<void>;
  onOpenRevisions: (id: string) => Promise<void>;
  onWorkingDraft: (item: ManagedFormTemplate) => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
        Tải lại danh sách quản lý
      </button>
      {busy && !items && <p role="status">Đang tải danh sách quản lý…</p>}
      {items?.length === 0 && <p>Chưa có mẫu biểu trong phạm vi quản lý của bạn.</p>}
      {!!items?.length && (
        <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Danh sách quản lý mẫu">
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên và mã mẫu</th>
                <th scope="col">Đơn vị áp dụng</th>
                <th scope="col">Phiên bản</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const active = item.status === "ACTIVE";
                const nextStatus = active ? "INACTIVE" : "ACTIVE";
                return (
                  <tr key={item.id}>
                    <th scope="row">
                      {item.name}
                      <span>{item.code}</span>
                    </th>
                    <td>{formTargetUnitLabel(item.targetOrganizationalUnit)}</td>
                    <td>{item.version}</td>
                    <td>
                      <span className="directory-status" data-status={item.status}>
                        {active ? "Đang sử dụng" : "Đã ngừng sử dụng"}
                      </span>
                      {item.workingDraft && <p>Bản nháp · {workingDraftLabels[item.workingDraft.status]}</p>}
                    </td>
                    <td>
                      <div className="template-management-actions">
                        {(item.workingDraft ? item.workingDraft.isOwner : active) && (
                          <button type="button" className="secondary" disabled={busy} onClick={() => void onWorkingDraft(item)}>
                            {item.workingDraft ? "Mở bản nháp" : "Tạo phiên bản mới"}
                          </button>
                        )}
                        <button type="button" className="secondary" disabled={busy} onClick={() => void onOpenRevisions(item.id)}>
                          Phiên bản
                        </button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void onOpenHistory(item.id)}>
                          Lịch sử
                        </button>
                        <TemplateUsageAction
                          status={nextStatus}
                          busy={busy}
                          onConfirm={() => onChangeUsage(item.id, nextStatus)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function WorkingFormTemplateDetails({
  draft,
  busy,
  error,
  onEdit,
  onSubmit,
  onPublish,
  onDelete,
}: {
  draft?: FormTemplateWorkingDraft;
  busy: boolean;
  error?: AuthError;
  onEdit: (draft: FormTemplateWorkingDraft) => Promise<void>;
  onSubmit: (draft: FormTemplateWorkingDraft) => Promise<void>;
  onPublish: (draft: FormTemplateWorkingDraft) => Promise<void>;
  onDelete: (draft: FormTemplateWorkingDraft) => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      {busy && !draft && <p role="status">Đang mở bản nháp…</p>}
      {draft && (
        <>
          <h2>{draft.name}</h2>
          <p>{workingDraftLabels[draft.status]} · {draft.version === draft.baseVersion ? `Bản nháp từ phiên bản ${draft.baseVersion}` : `Phiên bản ${draft.version}`}</p>
          <p>Phiên bản đã duyệt · {draft.baseVersion}</p>
          <p>{formTargetUnitLabel(draft.targetOrganizationalUnit)}</p>
          {draft.reviewComment && (
            <div className="template-review-note"><strong>Góp ý kiểm duyệt</strong><p>{draft.reviewComment}</p></div>
          )}
          {draft.status !== "PENDING_REVIEW" && (
            <div className="template-management-actions">
              <button type="button" className="secondary" disabled={busy} onClick={() => void onEdit(draft)}>
                {draft.status === "RETURNED" ? "Sửa theo góp ý" : "Chỉnh sửa bản nháp"}
              </button>
              {draft.status === "DRAFT" && (
                <button type="button" disabled={busy || draft.version === draft.baseVersion || !draft.fieldCount} onClick={() => void (draft.canPublish ? onPublish(draft) : onSubmit(draft))}>
                  {draft.canPublish ? "Xuất bản" : "Gửi kiểm duyệt"}
                </button>
              )}
            </div>
          )}
          {draft.status !== "PENDING_REVIEW" && (
            <DeleteDraftAction draft={draft} busy={busy} baseVersion={draft.baseVersion} onConfirm={() => onDelete(draft)} />
          )}
          {draft.fields.length > 0 && <FormTemplateFieldTable fields={draft.fields} />}
        </>
      )}
    </section>
  );
}

export function ManagedFormTemplateRevisionsView({
  revisions,
  selectedVersion,
  detail,
  busy,
  error,
  onRetry,
  onOpen,
}: {
  revisions?: ManagedFormTemplateRevisions;
  selectedVersion?: number;
  detail?: ManagedFormTemplateRevision;
  busy: boolean;
  error?: AuthError;
  onRetry: () => Promise<void>;
  onOpen: (version: number) => void;
}) {
  return (
    <section className="card employee-directory" aria-label="Phiên bản đã lưu" aria-busy={busy}>
      <Feedback error={error} />
      {busy && (
        <p role="status">{selectedVersion ? "Đang tải chi tiết phiên bản…" : "Đang tải danh sách phiên bản…"}</p>
      )}
      {!busy && error && ![403, 404].includes(error.status) && (
        <button type="button" className="secondary" onClick={() => void onRetry()}>
          Thử lại
        </button>
      )}
      {revisions && (
        <>
          <header>
            <h2>{revisions.code}</h2>
            <p>Phiên bản hiện tại · {revisions.currentVersion}</p>
          </header>
          <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Danh sách phiên bản">
            <table className="directory-table">
              <thead>
                <tr>
                  <th scope="col">Phiên bản</th>
                  <th scope="col">Tên mẫu</th>
                  <th scope="col">Số trường</th>
                  <th scope="col">Ngày lưu</th>
                </tr>
              </thead>
              <tbody>
                {revisions.revisions.map((revision) => (
                  <tr key={revision.version}>
                    <th scope="row">
                      <button
                        type="button"
                        className="secondary"
                        aria-pressed={selectedVersion === revision.version}
                        disabled={busy}
                        onClick={() => onOpen(revision.version)}
                      >
                        Phiên bản {revision.version}
                      </button>
                    </th>
                    <td>{revision.name}</td>
                    <td>{revision.fieldCount}</td>
                    <td><time dateTime={revision.createdAt}>{draftDateFormat.format(new Date(revision.createdAt))}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {detail && (
        <section className="employee-directory" aria-label={`Chi tiết phiên bản ${detail.version}`}>
          <h3>{detail.name} · Phiên bản {detail.version}</h3>
          {detail.fields.length ? (
            <FormTemplateFieldTable fields={detail.fields} />
          ) : (
            <p>Phiên bản này chưa có trường dữ liệu.</p>
          )}
        </section>
      )}
    </section>
  );
}

export function ManagedFormTemplateHistoryView({
  history,
  busy,
  error,
  onRetry,
}: {
  history?: ManagedFormTemplateHistory;
  busy: boolean;
  error?: AuthError;
  onRetry: () => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-label="Lịch sử mẫu biểu" aria-busy={busy}>
      <Feedback error={error} />
      {busy && <p role="status">Đang tải lịch sử xử lý…</p>}
      {!busy && error && ![403, 404].includes(error.status) && (
        <button type="button" className="secondary" onClick={() => void onRetry()}>
          Tải lại lịch sử
        </button>
      )}
      {history && (
        <>
          <header>
            <h2>{history.name}</h2>
            <p>{history.code}</p>
          </header>
          {history.events.length === 0 ? (
            <p>Mẫu này chưa có lịch sử xử lý.</p>
          ) : (
            <ol className="template-history-events">
              {history.events.map((event) => (
                <li className="template-review-note" key={event.id}>
                  <div className="template-fields-heading">
                    <h3>{historyEventLabels[event.eventType]}</h3>
                    <time dateTime={event.occurredAt}>{historyDateFormat.format(new Date(event.occurredAt))}</time>
                  </div>
                  <p>{event.actorName}{event.version !== null && ` · Phiên bản ${event.version}`}</p>
                  {event.comment && <p><strong>Góp ý</strong> {event.comment}</p>}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export function ActiveFormTemplateDetails({
  template,
  busy,
  error,
  onRetry,
  onDeactivate,
}: {
  template?: ActiveFormTemplateDetail;
  busy: boolean;
  error?: AuthError;
  onRetry: () => Promise<void>;
  onDeactivate: () => Promise<void>;
}) {
  const deactivationConflict = error?.code === "FORM_TEMPLATE_DEACTIVATION_CONFLICT";
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      {busy && !template && <p role="status">Đang tải chi tiết mẫu…</p>}
      {!busy && error && !template && ![403, 404].includes(error.status) && (
        <button type="button" className="secondary" onClick={() => void onRetry()}>
          Tải lại chi tiết
        </button>
      )}
      {template && (
        <>
          <h2>{template.name}</h2>
          <dl className="profile-details">
            <div>
              <dt>Mã mẫu</dt>
              <dd>{template.code}</dd>
            </div>
            <div>
              <dt>Đơn vị áp dụng</dt>
              <dd>{formTargetUnitLabel(template.targetOrganizationalUnit)}</dd>
            </div>
            <div>
              <dt>Số trường</dt>
              <dd>{template.fieldCount}</dd>
            </div>
            <div>
              <dt>Ngày duyệt</dt>
              <dd>{template.reviewedAt ? draftDateFormat.format(new Date(template.reviewedAt)) : "—"}</dd>
            </div>
          </dl>
          {deactivationConflict && (
            <div className="employee-status-actions">
              <button type="button" className="secondary" disabled={busy} onClick={() => void onRetry()}>
                Tải lại mẫu
              </button>
            </div>
          )}
          {template.canDeactivate && !deactivationConflict && (
            <div className="employee-status-actions">
              <TemplateUsageAction
                status="INACTIVE"
                busy={busy}
                onConfirm={onDeactivate}
              />
            </div>
          )}
          {template.fields.length ? (
            <FormTemplateFieldTable fields={template.fields} />
          ) : (
            <p>Mẫu này chưa có trường dữ liệu.</p>
          )}
        </>
      )}
    </section>
  );
}

export function FormTemplateReviewQueue({
  items,
  busy,
  error,
  onReload,
  onOpen,
}: {
  items?: FormTemplateReviewItem[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={() => void onReload()}
      >
        Tải lại hàng chờ
      </button>
      {busy && <p role="status">Đang tải hàng chờ…</p>}
      {items?.length === 0 && (
        <p>Chưa có mẫu chờ kiểm duyệt trong phạm vi của bạn.</p>
      )}
      {!!items?.length && (
        <div
          className="directory-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Danh sách mẫu chờ kiểm duyệt"
        >
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên và mã mẫu</th>
                <th scope="col">Phiên bản</th>
                <th scope="col">Ngày gửi</th>
                <th scope="col">Đơn vị áp dụng</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="text-link employee-name"
                      aria-label={`Kiểm duyệt ${item.name} · ${item.code}`}
                      disabled={busy}
                      onClick={() => void onOpen(item.id)}
                    >
                      {item.name}
                    </button>
                    <span>{item.code}</span>
                  </th>
                  <td>{item.version}</td>
                  <td>{draftDateFormat.format(new Date(item.submittedAt))}</td>
                  <td>{formTargetUnitLabel(item.targetOrganizationalUnit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function FormTemplateReviewDetails({
  draft,
  busy,
  error,
  onReview,
}: {
  draft?: FormTemplateReviewDetail;
  busy: boolean;
  error?: AuthError;
  onReview: (
    draft: FormTemplateReviewDetail,
    input: FormTemplateReviewDecision,
  ) => Promise<void>;
}) {
  const [comment, setComment] = useState("");
  const note = comment.trim();
  const canReview = !busy && ![403, 404, 409].includes(error?.status ?? 0);

  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      {busy && !draft && <p role="status">Đang tải mẫu chờ kiểm duyệt…</p>}
      {draft && (
        <>
          <h2>{draft.name}</h2>
          <p>
            {draft.code} · Phiên bản {draft.version} · Gửi lúc{" "}
            {draftDateFormat.format(new Date(draft.submittedAt))}
          </p>
          <p>Đơn vị áp dụng: {formTargetUnitLabel(draft.targetOrganizationalUnit)}</p>
          <FormTemplateFieldTable fields={draft.fields} />
          <label className="field">
            <span>Góp ý kiểm duyệt</span>
            <textarea
              rows={3}
              maxLength={1000}
              value={comment}
              aria-describedby="review-comment-help"
              onChange={(event) => setComment(event.currentTarget.value)}
            />
          </label>
          <p id="review-comment-help">Cần nhập góp ý khi trả lại mẫu.</p>
          <div className="directory-toolbar">
            <button
              type="button"
              disabled={!canReview}
              onClick={() =>
                void onReview(draft, {
                  decision: "APPROVE",
                  comment: note || undefined,
                })
              }
            >
              Duyệt
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!canReview || !note}
              onClick={() =>
                void onReview(draft, { decision: "RETURN", comment: note })
              }
            >
              Trả lại
            </button>
          </div>
        </>
      )}
    </section>
  );
}
