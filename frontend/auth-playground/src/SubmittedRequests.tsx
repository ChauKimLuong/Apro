import { useState } from 'react';
import { getRequestSubmission } from './api';
import type {
  AuthError,
  RequestProgress,
  RequestStepRun,
  SubmittedRequestDetail,
  SubmittedRequestStatus,
  SubmittedRequestSummary,
  ApprovalTaskStatus,
  RequestApprovalAssignee,
} from './api';
import { Feedback } from './forms';
import { RequestCancelAction } from './RequestCancelAction';
import { AttachmentList } from './RequestAttachments';
import { RequestSnapshotValues } from './RequestSnapshotValues';

const submittedDateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const statusLabels: Record<SubmittedRequestStatus, string> = {
  PENDING: 'Chờ duyệt',
  NEEDS_REVISION: 'Cần bổ sung',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
};

const stepStatusLabels: Record<RequestStepRun['status'], string> = {
  RUNNING: 'Đang chờ duyệt',
  REVISION_REQUESTED: 'Đã yêu cầu bổ sung',
  BLOCKED: 'Chưa tìm được người duyệt phù hợp',
  SKIPPED: 'Đã bỏ qua',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
};

const progressStepLabels: Record<RequestProgress['steps'][number]['status'], string> = {
  ...stepStatusLabels,
  NOT_STARTED: 'Chưa đến lượt',
  NOT_REACHED: 'Vòng duyệt dừng trước bước này',
};

function ApprovalAssigneeList({ assignees }: { assignees: RequestApprovalAssignee[] }) {
  if (!assignees.length) return null;
  return (
    <ul className="request-progress-tasks" aria-label="Người duyệt">
      {assignees.map((task, index) => (
        <li key={index}>
          <strong>{task.assigneeName}</strong>
          {(task.assigneePositionName || task.assigneeUnitName) && (
            <span>{[task.assigneePositionName, task.assigneeUnitName].filter(Boolean).join(' · ')}</span>
          )}
          <span>
            {approvalTaskStatusLabel(task.status)}
            {task.decidedAt && ` · ${submittedDateFormat.format(new Date(task.decidedAt))}`}
          </span>
          {task.rejectionReason && <p>Lý do từ chối · {task.rejectionReason}</p>}
          {task.revisionReason && <p style={{ whiteSpace: 'pre-wrap' }}>Nội dung cần bổ sung · {task.revisionReason}</p>}
        </li>
      ))}
    </ul>
  );
}

export function RequestApprovalProgress({ stepRun }: { stepRun: RequestStepRun | null }) {
  if (!stepRun) return null;
  return (
    <section className="employee-status-confirm" aria-label="Bước duyệt">
      <h3>Bước {stepRun.stepIndex} · {stepRun.stepName}</h3>
      <p>{stepStatusLabels[stepRun.status]}</p>
      {stepRun.assignees?.length ? (
        <ApprovalAssigneeList assignees={stepRun.assignees} />
      ) : stepRun.status === 'RUNNING' && stepRun.taskCount > 0 ? (
        <p>Đã giao cho {stepRun.taskCount} người duyệt.</p>
      ) : null}
    </section>
  );
}

export function SubmittedRequestList({
  items,
  busy,
  error,
  onReload,
  onOpen,
}: {
  items?: SubmittedRequestSummary[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
        Tải lại danh sách
      </button>
      {busy && <p role="status">Đang tải đơn đã gửi…</p>}
      {items?.length === 0 && <p>Phân công đang chọn chưa gửi đơn nào.</p>}
      {!!items?.length && (
        <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Danh sách đơn đã gửi">
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên mẫu</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thời gian gửi</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    <button type="button" className="text-link employee-name" disabled={busy} onClick={() => void onOpen(item.id)}>
                      {item.templateName}
                    </button>
                  </th>
                  <td>{statusLabels[item.status]}</td>
                  <td>{submittedDateFormat.format(new Date(item.submittedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function SubmittedRequestDetails({
  detail,
  actorAssignmentId,
  busy,
  error,
  message,
  onRetry,
  onProgress,
  onRevise,
  onCopy,
  onCancel,
}: {
  detail?: SubmittedRequestDetail;
  actorAssignmentId?: string;
  busy: boolean;
  error?: AuthError;
  message?: string;
  onRetry: () => Promise<void>;
  onProgress: () => Promise<void>;
  onRevise: () => Promise<void>;
  onCopy: (detail: SubmittedRequestDetail) => Promise<void>;
  onCancel: (detail: SubmittedRequestDetail) => Promise<void>;
}) {
  if (!detail) {
    return (
      <section className="card employee-directory" aria-busy={busy}>
        <Feedback error={error} />
        {busy && <p role="status">Đang tải chi tiết đơn…</p>}
        {error && ![403, 404].includes(error.status) && (
          <button type="button" className="secondary" onClick={() => void onRetry()}>Thử tải lại</button>
        )}
      </section>
    );
  }

  const { template } = detail.formData;
  return (
    <section className="card employee-directory">
      <Feedback error={error} message={message} />
      <h2>{template.name}</h2>
      <dl className="profile-details">
        <div><dt>Trạng thái</dt><dd>{statusLabels[detail.status]}</dd></div>
        <div><dt>Vòng duyệt</dt><dd>{detail.currentRound}</dd></div>
        <div><dt>Thời gian gửi</dt><dd>{submittedDateFormat.format(new Date(detail.submittedAt))}</dd></div>
        {detail.decidedAt && (
          <div><dt>Thời gian xử lý</dt><dd>{submittedDateFormat.format(new Date(detail.decidedAt))}</dd></div>
        )}
      </dl>
      {!!detail.dateRangeErrors?.length && (
        <div className="notice notice-error" role="alert">
          {detail.dateRangeErrors.map(({ field, message: dateMessage }) => <p key={field}>{dateMessage}</p>)}
        </div>
      )}
      <RequestApprovalProgress stepRun={detail.stepRun} />
      {detail.revisionReason && (
        <section className="employee-status-confirm">
          <h3>Nội dung cần bổ sung</h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{detail.revisionReason}</p>
          {detail.canRevise && (
            <button type="button" className="primary" disabled={busy} onClick={() => void onRevise()}>Sửa và gửi lại</button>
          )}
        </section>
      )}
      {detail.status === 'REJECTED' && (
        <div className="employee-status-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void onCopy(detail)}>
            Tạo đơn mới từ đơn này
          </button>
        </div>
      )}
      <button type="button" className="secondary" disabled={busy} onClick={() => void onProgress()}>
        Tiến trình và lịch sử duyệt
      </button>
      {error?.code === 'REQUEST_CANCEL_CONFLICT' ? (
        <button type="button" className="secondary" disabled={busy} onClick={() => void onRetry()}>
          Tải lại chi tiết đơn
        </button>
      ) : detail.canCancel && (
        <RequestCancelAction busy={busy} onConfirm={() => onCancel(detail)} />
      )}
      <RequestSnapshotValues formData={detail.formData} />
      <AttachmentList key={detail.id} attachments={detail.attachments} download={actorAssignmentId ? {
        path: `/requests/${encodeURIComponent(detail.id)}/submissions/${detail.currentRound}`, actorAssignmentId,
      } : undefined} />
    </section>
  );
}

function approvalTaskStatusLabel(status: ApprovalTaskStatus) {
  return status === 'REVISION_REQUESTED' ? 'Đã yêu cầu bổ sung' : statusLabels[status];
}

function RoundSnapshot({ requestId, round, actorAssignmentId }: {
  requestId: string;
  round: number;
  actorAssignmentId: string;
}) {
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof getRequestSubmission>>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load() {
    setBusy(true);
    setFailed(false);
    try {
      const submission = await getRequestSubmission(requestId, round, actorAssignmentId);
      setSnapshot(submission);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (snapshot) return (
    <>
      <RequestSnapshotValues formData={snapshot.formData} />
      <AttachmentList attachments={snapshot.attachments} download={{
        path: `/requests/${encodeURIComponent(requestId)}/submissions/${round}`, actorAssignmentId,
      }} />
    </>
  );
  return (
    <div>
      <button type="button" className="secondary" disabled={busy} onClick={() => void load()}>
        {busy ? 'Đang tải nội dung…' : 'Xem nội dung đã gửi'}
      </button>
      {failed && <p role="alert">Không tải được nội dung vòng này. Vui lòng thử lại.</p>}
    </div>
  );
}

export function SubmittedRequestProgress({
  progress,
  busy,
  error,
  onReload,
  actorAssignmentId,
}: {
  progress?: RequestProgress;
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  actorAssignmentId?: string;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <Feedback error={error} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
        Tải lại tiến trình
      </button>
      {busy && <p role="status">Đang tải tiến trình duyệt…</p>}
      {progress && (
        <>
          <dl className="profile-details">
            <div><dt>Trạng thái đơn</dt><dd>{statusLabels[progress.status]}</dd></div>
          </dl>
          {progress.rounds.map((round) => {
            const isCurrent = round.round === progress.currentRound;
            return (
              <section className="employee-status-confirm" key={round.round} aria-label={`Vòng duyệt ${round.round}`}>
                <h3>Vòng {round.round}{isCurrent ? ' · Hiện tại' : ''}</h3>
                <p>Gửi lúc {submittedDateFormat.format(new Date(round.submittedAt))}</p>
                {actorAssignmentId && <RoundSnapshot
                  key={actorAssignmentId}
                  requestId={progress.requestId}
                  round={round.round}
                  actorAssignmentId={actorAssignmentId}
                />}
                {round.steps.length > 0 ? (
                  <ol className="request-progress-steps">
                    {round.steps.map((step) => (
                      <li key={step.stepIndex} aria-current={isCurrent && progress.currentStepIndex === step.stepIndex ? 'step' : undefined}>
                        <h3>Bước {step.stepIndex} · {step.name}</h3>
                        <p>{progressStepLabels[step.status]}</p>
                        {step.conditionMatched === false && <p>Đơn không thỏa điều kiện chạy bước.</p>}
                        <ApprovalAssigneeList assignees={step.tasks} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>Hệ thống chưa ghi nhận bước duyệt cho vòng này.</p>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}
