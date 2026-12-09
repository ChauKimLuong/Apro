'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useEffectEvent, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useSession } from '@/features/auth/hooks/use-session';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { NewApprovalNotices } from './new-approval-notices';
import type { NotificationItem } from './types';

const pollMs = 5_000;
type Resource = ReturnType<typeof useResource<NotificationItem[]>> & {
  openNotification: (item: NotificationItem) => Promise<void>;
  markAllRead: () => Promise<void>;
};
const NotificationsContext = createContext<Resource | null>(null);

function subscribeVisibility(callback: () => void) {
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}

function notificationPath(path: string, assignmentId: string) {
  return path + '?assignmentId=' + encodeURIComponent(assignmentId);
}

function destinationFor(item: NotificationItem) {
  if (item.approval_task_id) return '/inbox/' + encodeURIComponent(item.approval_task_id);
  if (item.form_template_id) return '/forms';
  if (item.request_id) return '/requests/' + encodeURIComponent(item.request_id);
  return null;
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const router = useRouter();
  const assignmentId = session?.mustChangePassword ? undefined : session?.actor.assignmentId;
  const path = assignmentId ? notificationPath('notifications', assignmentId) : null;
  const resource = useResource<NotificationItem[]>(path);
  const seenByAssignment = useRef(new Map<string, Set<string>>());
  const visible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === 'visible',
    () => false,
  );

  const refreshIfIdle = useEffectEvent(() => {
    if (document.visibilityState === 'visible' && !resource.loading) resource.reload();
  });

  useEffect(() => {
    if (!path || !visible) return;
    const refresh = () => refreshIfIdle();
    refresh();
    const timer = window.setInterval(refresh, pollMs);
    window.addEventListener('focus', refresh);
    window.addEventListener('flowpilot:notifications-changed', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('flowpilot:notifications-changed', refresh);
    };
  }, [path, visible]);

  async function openNotification(item: NotificationItem) {
    if (!assignmentId) return;
    const destination = destinationFor(item);
    if (destination) router.push(destination);
    if (item.read_at) return;

    try {
      const { data } = await api<{ data: { id: string; readAt: string } }>(
        notificationPath('notifications/' + encodeURIComponent(item.id) + '/read', assignmentId),
        'POST',
      );
      resource.setData((items) =>
        items?.map((row) => row.id === data.id ? { ...row, read_at: data.readAt } : row) ?? null,
      );
    } finally {
      resource.reload();
    }
  }

  async function markAllRead() {
    if (!assignmentId) return;
    try {
      await api(notificationPath('notifications/all/read', assignmentId), 'POST');
    } finally {
      resource.reload();
    }
  }

  return (
    <NotificationsContext.Provider value={{ ...resource, openNotification, markAllRead }}>
      {children}
      {assignmentId && (
        <NewApprovalNotices
          key={assignmentId}
          assignmentId={assignmentId}
          items={resource.data}
          visible={visible}
          seenByAssignment={seenByAssignment}
          onOpen={openNotification}
        />
      )}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const resource = useContext(NotificationsContext);
  if (!resource) throw new Error('NotificationsProvider is required');
  return resource;
}
