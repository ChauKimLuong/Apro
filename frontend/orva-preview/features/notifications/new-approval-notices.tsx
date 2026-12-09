'use client';

import { useEffect, useState, type RefObject } from 'react';
import { TbBell, TbX } from 'react-icons/tb';
import type { NotificationItem } from './types';
import './new-approval-notices.css';

export function NewApprovalNotices({ assignmentId, items, visible, seenByAssignment, onOpen }: {
  assignmentId: string;
  items: NotificationItem[] | null;
  visible: boolean;
  seenByAssignment: RefObject<Map<string, Set<string>>>;
  onOpen: (item: NotificationItem) => Promise<void>;
}) {
  const [queue, setQueue] = useState<NotificationItem[]>([]);

  useEffect(() => {
    if (!visible || !items) return;
    const seen = seenByAssignment.current.get(assignmentId);
    if (!seen) {
      seenByAssignment.current.set(assignmentId, new Set(items.map(({ id }) => id)));
      return;
    }

    const fresh = items.filter((item) =>
      item.type === 'APPROVAL_REQUIRED' && item.approval_task_id && !item.read_at && !seen.has(item.id),
    ).reverse();
    for (const { id } of items) seen.add(id);
    if (fresh.length) setQueue((current) => [...current, ...fresh]);
  }, [assignmentId, items, seenByAssignment, visible]);

  const notice = queue[0];
  const noticeId = notice?.id;
  useEffect(() => {
    if (!visible || !noticeId) return;
    const timer = window.setTimeout(() => {
      setQueue((current) => current.filter(({ id }) => id !== noticeId));
    }, 8_000);
    return () => window.clearTimeout(timer);
  }, [noticeId, visible]);

  if (!notice) return null;
  const dismiss = () => setQueue((current) => current.filter(({ id }) => id !== notice.id));
  return (
    <aside className="toast approval-notice no-print" aria-label="Thông báo duyệt mới">
      <TbBell size={21} aria-hidden="true" />
      <p role="status">
        <strong>{notice.title}</strong>
        <span>{notice.message}</span>
      </p>
      <button type="button" className="approval-notice-open" onClick={() => {
        dismiss();
        void onOpen(notice).catch(() => {
          // The notification stays unread and remains available from the bell.
        });
      }}>Xem nhiệm vụ</button>
      <button type="button" aria-label="Đóng thông báo duyệt" onClick={dismiss}>
        <TbX size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
