import type { AuthError, MyAssignment, RequestAuditEntry, RequestAuditResult } from './api';
import { AssignmentSelect } from './AssignmentSelect';
import { Field, Form } from './forms';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const eventLabels: Record<RequestAuditEntry['eventType'], string> = {
  APPROVAL_TASK_APPROVED: 'Duyệt nhiệm vụ',
  APPROVAL_TASK_REJECTED: 'Từ chối nhiệm vụ',
  APPROVAL_TASK_REVISION_REQUESTED: 'Yêu cầu bổ sung',
  REQUEST_RESUBMITTED: 'Gửi lại sau bổ sung',
};

function requestIdFromLink(input: string) {
  const value = input.trim();
  const match = value.match(/(?:^|\/)requests\/([^/?#]+)(?:[/?#]|$)/);
  return match?.[1] ?? value;
}

export function RequestAudit({
  result,
  busy,
  error,
  assignments,
  actorAssignmentId,
  onSelectAssignment,
  onLookup,
}: {
  result?: RequestAuditResult;
  busy: boolean;
  error?: AuthError;
  assignments: MyAssignment[];
  actorAssignmentId?: string;
  onSelectAssignment: (assignment: MyAssignment) => void;
  onLookup: (requestId: string) => Promise<void>;
}) {
  return (
    <section className="card employee-directory audit-directory" aria-busy={busy}>
      <AssignmentSelect
        assignments={assignments}
        actorAssignmentId={actorAssignmentId}
        busy={busy}
        onSelect={onSelectAssignment}
      />
      <Form label="Tra nhật ký" busy={busy} error={error} onSubmit={({ requestLink }) => onLookup(requestIdFromLink(requestLink))}>
        <Field
          label="Liên kết đơn"
          name="requestLink"
          hint="Dán địa chỉ trang chi tiết đơn từ thanh địa chỉ của trình duyệt."
          autoComplete="off"
          disabled={busy}
        />
      </Form>
      {result?.request && (
        <>
          <h2>{result.request.templateName}</h2>
          <dl className="profile-details">
            <div><dt>Phiên bản mẫu</dt><dd>{result.request.templateVersion}</dd></div>
            {result.request.workflowVersion !== null && (
              <div><dt>Phiên bản quy trình</dt><dd>{result.request.workflowVersion}</dd></div>
            )}
          </dl>
        </>
      )}
      {result?.data.length === 0 && <p role="status">Đơn này chưa có nhật ký xử lý.</p>}
      {!!result?.data.length && (
        <div className="directory-table-wrap" tabIndex={0} role="region" aria-label="Nhật ký xử lý đơn">
          <table className="directory-table">
              <thead>
              <tr>
                <th scope="col">Thời gian</th>
                <th scope="col">Thao tác</th>
                <th scope="col">Người thực hiện</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((entry) => (
                <tr key={entry.id}>
                  <td><time dateTime={entry.occurredAt}>{dateFormat.format(new Date(entry.occurredAt))}</time></td>
                  <td>{eventLabels[entry.eventType] ?? entry.eventType}</td>
                  <th scope="row">
                    {entry.actorName}
                  </th>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
