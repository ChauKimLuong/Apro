import type { AuthError, MyAssignment, NotificationInbox, NotificationItem } from './api';
import { AssignmentSelect } from './AssignmentSelect';
import { Feedback } from './forms';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function Notifications({
  inbox,
  busy,
  error,
  message,
  assignments,
  actorAssignmentId,
  onSelectAssignment,
  onReload,
  onOpen,
  onMarkRead,
}: {
  inbox?: NotificationInbox;
  busy: boolean;
  error?: AuthError;
  message?: string;
  assignments: MyAssignment[];
  actorAssignmentId?: string;
  onSelectAssignment: (assignment: MyAssignment) => void;
  onReload: () => Promise<void>;
  onOpen: (item: NotificationItem) => Promise<void>;
  onMarkRead: (notificationId: string) => Promise<void>;
}) {
  return (
    <section className="card employee-directory" aria-busy={busy}>
      <AssignmentSelect
        assignments={assignments}
        actorAssignmentId={actorAssignmentId}
        busy={busy}
        onSelect={onSelectAssignment}
      />
      <Feedback error={error} message={message} />
      <div className="directory-toolbar">
        {busy && !inbox && <p role="status">Đang tải thông báo…</p>}
        {inbox && <p role="status">{inbox.unreadCount} thông báo chưa đọc</p>}
        <button type="button" className="secondary" disabled={busy} onClick={() => void onReload()}>
          Tải lại thông báo
        </button>
      </div>
      {inbox?.data.length === 0 && <p>Phân công đang chọn chưa có thông báo.</p>}
      {!!inbox?.data.length && (
        <ul className="notification-list">
          {inbox.data.map((item) => (
            <li key={item.id} className={item.readAt === null ? 'notification-unread' : undefined}>
              <div>
                <div className="notification-heading">
                  <h2>{item.title}</h2>
                  {item.readAt === null && <span>Chưa đọc</span>}
                </div>
                <p>{item.message}</p>
                <time dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
              </div>
              <div className="notification-actions">
                {item.readAt === null && (
                  <button type="button" className="secondary" disabled={busy} onClick={() => void onMarkRead(item.id)}>
                    Đánh dấu đã đọc
                  </button>
                )}
                {item.type !== 'APPROVAL_OVERDUE' && (
                  <button type="button" className="secondary" disabled={busy} onClick={() => void onOpen(item)}>
                    {item.type === 'REQUEST_REVISION_REQUESTED' ? 'Mở đơn cần bổ sung' : item.approvalTaskId ? 'Xem nhiệm vụ' : 'Xem tiến trình'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
