import { useId, useState } from 'react';
import type { ApprovalInboxItem, ApprovalTaskDetail, AuthError, MyAssignment, RequestStepRun } from './api';
import { AssignmentSelect } from './AssignmentSelect';
import { Feedback } from './forms';
import { AttachmentList } from './RequestAttachments';
import { RequestSnapshotValues } from './RequestSnapshotValues';
import { RequestApprovalProgress } from './SubmittedRequests';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function ApprovalInbox({ items, busy, error, onReload, onOpen, assignments, actorAssignmentId, onSelectAssignment }: {
  items?: ApprovalInboxItem[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onOpen: (taskId: string) => Promise<void>;
  assignments: MyAssignment[];
  actorAssignmentId?: string;
  onSelectAssignment: (assignment: MyAssignment) => void;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <AssignmentSelect
        assignments={assignments}
        actorAssignmentId={actorAssignmentId}
        busy={busy}
        onSelect={onSelectAssignment}
      />
      <Feedback error={error} />
      <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
        Tải lại hàng chờ
      </button>
      {busy && <p role="status">Đang tải hàng chờ…</p>}
      {items?.length === 0 && <p>Phân công đang chọn chưa có đơn chờ duyệt.</p>}
      {!!items?.length && (
        <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Danh sách đơn chờ duyệt">
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Tên mẫu</th>
                <th scope="col">Người nộp</th>
                <th scope="col">Bước duyệt</th>
                <th scope="col">Thời gian gửi</th>
                <th scope="col">Hạn duyệt</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((task) => (
                <tr key={task.taskId}>
                  <th scope="row">{task.templateName}</th>
                  <td><strong>{task.requesterName}</strong><br />{task.requesterUnitName}</td>
                  <td>Bước {task.stepIndex} · {task.stepName}</td>
                  <td>{task.submittedAt ? dateFormat.format(new Date(task.submittedAt)) : '—'}</td>
                  <td>{task.dueAt ? dateFormat.format(new Date(task.dueAt)) : '—'}</td>
                  <td>
                    <button type="button" className="secondary" disabled={busy} onClick={() => void onOpen(task.taskId)}>
                      Xem chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const taskStatusLabels: Record<ApprovalTaskDetail['task']['status'], string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
  REVISION_REQUESTED: 'Đã yêu cầu bổ sung',
};

export function ApprovalTaskDetails({ detail, actorAssignmentId, currentStep, busy, error, message, onReload, onApprove, onReject }: {
  detail?: ApprovalTaskDetail;
  actorAssignmentId?: string;
  currentStep?: RequestStepRun | null;
  busy: boolean;
  error?: AuthError;
  message?: string;
  onReload: () => Promise<void>;
  onApprove: (comment: string) => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const commentId = useId();
  const reasonId = useId();
  const taskHandled = error?.code === 'APPROVAL_TASK_ALREADY_HANDLED';
  const canApprove = detail?.canApprove && !taskHandled && error?.code !== 'REQUEST_DATE_RANGE_INVALID';
  const canReject = detail?.canReject && !taskHandled && error?.code !== 'APPROVAL_TASK_REJECT_FORBIDDEN';
  const showRejectionForm = rejecting && canReject;

  return (
    <section className="card employee-directory approval-task-detail" aria-busy={busy}>
      <Feedback error={error} message={message} />
      {error && (
        <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
          Tải lại chi tiết
        </button>
      )}
      {busy && !detail && <p role="status">Đang tải chi tiết nhiệm vụ…</p>}
      {detail && (
        <>
          <header className="approval-task-heading">
            <h2>{detail.request.formData.template.name}</h2>
            <p>Người nộp <strong>{detail.request.requesterName}</strong> · {detail.request.requesterUnitName}</p>
            <p>Bước {detail.step.stepIndex} · {detail.step.name} · {taskStatusLabels[detail.task.status]}</p>
            {detail.task.dueAt && <p>Hạn duyệt · {dateFormat.format(new Date(detail.task.dueAt))}</p>}
          </header>
          <RequestSnapshotValues formData={detail.request.formData} />
          <AttachmentList attachments={detail.request.attachments} download={actorAssignmentId ? {
            path: '/approval-tasks/' + encodeURIComponent(detail.task.id), actorAssignmentId,
          } : undefined} />
          {!!detail.dateRangeErrors?.length && (
            <div className="notice notice-error" role="alert">
              {detail.dateRangeErrors.map(({ field, message: dateMessage }) => <p key={field}>{dateMessage}</p>)}
            </div>
          )}
          {!canApprove && !canReject && <p>Chỉ xem nội dung đã gửi.</p>}
          {(canApprove || canReject) && !showRejectionForm && (
            <form className="form" onSubmit={(event) => {
              event.preventDefault();
              if (!busy && canApprove) void onApprove(comment);
            }}>
              {canApprove && (
                <div className="field">
                  <label htmlFor={commentId}>Góp ý (tùy chọn)</label>
                  <textarea id={commentId} value={comment} maxLength={1000} rows={3} disabled={busy}
                    onChange={(event) => setComment(event.currentTarget.value)} />
                </div>
              )}
              <div className="employee-status-actions">
                {canApprove && <button type="submit" className="primary" disabled={busy}>Đồng ý</button>}
                {canReject && (
                  <button type="button" className="secondary status-lock-action" disabled={busy}
                    onClick={() => { setReason(''); setRejecting(true); }}>Từ chối</button>
                )}
              </div>
            </form>
          )}
          {showRejectionForm && (
            <form className="form" onSubmit={(event) => {
              event.preventDefault();
              if (busy || !reason.trim()) return;
              void onReject(reason.trim());
            }}>
              <div className="field">
                <label htmlFor={reasonId}>Lý do từ chối (bắt buộc)</label>
                <textarea id={reasonId} value={reason} required maxLength={1000} rows={3} disabled={busy}
                  onChange={(event) => setReason(event.currentTarget.value)} />
              </div>
              <div className="employee-status-actions">
                <button type="button" className="secondary" disabled={busy} onClick={() => setRejecting(false)}>Quay lại</button>
                <button type="submit" className="secondary status-lock-action" disabled={busy || !reason.trim()}>
                  Xác nhận từ chối
                </button>
              </div>
            </form>
          )}
          {currentStep && currentStep.stepIndex > detail.step.stepIndex && <RequestApprovalProgress stepRun={currentStep} />}
          <details>
            <summary>Thông tin xử lý</summary>
            <dl className="profile-details">
              <div><dt>Trạng thái đơn</dt><dd>{detail.request.status === 'NEEDS_REVISION' ? 'Cần bổ sung' : taskStatusLabels[detail.request.status]}</dd></div>
              <div><dt>Vòng duyệt</dt><dd>{detail.round}{detail.round < detail.request.currentRound ? ' · Vòng trước' : ''}</dd></div>
              <div><dt>Chế độ duyệt</dt><dd>{detail.step.mode === 'ALL' ? 'Tất cả người duyệt đồng ý' : 'Một người duyệt đồng ý'}</dd></div>
              {detail.request.submittedAt && <div><dt>Thời gian gửi</dt><dd>{dateFormat.format(new Date(detail.request.submittedAt))}</dd></div>}
              {detail.task.decidedAt && <div><dt>Thời gian xử lý</dt><dd>{dateFormat.format(new Date(detail.task.decidedAt))}</dd></div>}
              {detail.task.decisionComment && <div><dt>{detail.task.status === 'REVISION_REQUESTED' ? 'Nội dung cần bổ sung' : detail.task.status === 'REJECTED' ? 'Lý do từ chối' : 'Góp ý duyệt'}</dt><dd>{detail.task.decisionComment}</dd></div>}
            </dl>
          </details>
        </>
      )}
    </section>
  );
}
