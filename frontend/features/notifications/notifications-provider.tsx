'use client';
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { TbAlertTriangle, TbBell } from 'react-icons/tb';
import { Toast } from '@/components/shared';
import { api } from '@/lib/api/client';
import { useSession } from '@/features/auth/hooks/use-session';
import type { NotificationItem } from './types';

type ApiNotification = {
  templateName?: string; requesterName?: string; dueAt?: string | null;
  formTemplateId?: string | null;
  canOpenTask?:boolean; delegated?:boolean;
  id: string; type: string; title: string; message: string;
  createdAt: string; readAt: string | null; requestId: string | null; approvalTaskId: string | null;
};
type Inbox = { data: ApiNotification[]; unreadCount: number };
type Resource = {
  data: NotificationItem[] | null;
  unread: number;
  loading: boolean;
  error: string;
  reload: () => void;
  markRead: (item: NotificationItem) => Promise<void>;
  open: (item: NotificationItem) => Promise<void>;
};
const NotificationsContext = createContext<Resource | null>(null);

export function NotificationsProvider({ children, seen }: { children: ReactNode; seen: Map<string, Set<string>> }) {
  const { actor, notify, refresh:refreshSession } = useSession();
  const syncInbox=useEffectEvent(async (items:ApiNotification[])=>{
    if(!actor.hasDelegatedTasks && !actor.permissions.REQUEST_APPROVE?.length && items.some(n=>n.delegated && n.canOpenTask!==false))await refreshSession();
  });
  const router = useRouter();
  const assignment = actor.assignmentId;
  const [data, setData] = useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [loading, setLoading] = useState(!!assignment);
  const [queue, setQueue] = useState<NotificationItem[]>([]);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    if (!assignment) return;
    const lifecycle = new AbortController();
    let inFlight = false;
    let trailing = false;
    let lastStarted = 0;
    const notifyUnread = async (fresh: NotificationItem[]) => {
      const { noticeSettings: prefs } = await api<{ noticeSettings: { types: string[]; desktop: boolean } | null }>('profile')
        .catch(() => ({ noticeSettings: { desktop: false, types: [] as string[] } }));
      if (lifecycle.signal.aborted) return;
      const selected = fresh.filter(item => prefs ? prefs.types.includes(item.type) : item.type === 'APPROVAL_REQUIRED');
      if (selected.length) setQueue(previous => [...previous, ...selected]);
      if (prefs?.desktop && selected.length) showDesktopNotice(selected.length);
    };
    const syncChangedRequests = (data: Inbox['data'], known: Set<string>) => {
      const changedIds = new Set(data.flatMap(item =>
        item.requestId && !known.has(item.id + item.createdAt) ? [item.requestId] : [],
      ));
      if (changedIds.size) {
        window.dispatchEvent(new CustomEvent('apro:requests-changed', { detail: changedIds }));
      }
    };
    const canStartLoad = (force: boolean) => {
      if (lifecycle.signal.aborted) return false;
      if (inFlight) {
        trailing ||= force;
        return false;
      }
      return force || (document.visibilityState === 'visible' && Date.now() - lastStarted >= 250);
    };
    const showDesktopNotice = (count: number) => {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      try {
        new Notification('Apro', { body: 'Bạn có ' + count + ' thông báo mới.', tag: 'apro' });
      } catch {}
    };
    const load = async (force = false) => {
      if (!canStartLoad(force)) return;
      inFlight = true;
      lastStarted = Date.now();
      try {
        const result = await api<Inbox>('notifications', 'GET', undefined, { signal: lifecycle.signal });
        if (lifecycle.signal.aborted) return;
        await syncInbox(result.data);
        if(lifecycle.signal.aborted)return;
        const items = result.data.map((item): NotificationItem => ({
          id: item.id, type: item.type, title: item.templateName?.toLocaleUpperCase('vi') || item.title,
          due_at: item.dueAt,
          message: item.templateName && ['REQUEST_APPROVED', 'REQUEST_REJECTED'].includes(item.type)
            ? item.title
            : [item.requesterName, item.message || item.title].filter(Boolean).join(' · '),
          created_at: item.createdAt, read_at: item.readAt, request_id: item.canOpenTask===false?null:item.requestId, approval_task_id: item.canOpenTask===false?null:item.approvalTaskId,
          form_template_id: item.formTemplateId ?? null,
        }));
        const known = seen.get(assignment);
        // Sync open requests independently of read state and toast preferences.
        if (known) {
          syncChangedRequests(result.data, known);
          const fresh = items.filter(item => !item.read_at && !known.has(item.id + item.created_at) && item.request_id).reverse();
          if (fresh.length) {
            await notifyUnread(fresh);
            if (lifecycle.signal.aborted) return;
          }
        }
        const ids = known ?? new Set<string>();
        for (const item of items) ids.add(item.id+item.created_at);
        seen.set(assignment, ids);

        setData(items);
        setUnread(result.unreadCount);
        setError('');
      } catch (failure) {
        if (!lifecycle.signal.aborted) setError((failure as Error).message);
      } finally {
        inFlight = false;
        if (!lifecycle.signal.aborted) setLoading(false);
        if (trailing) {
          trailing = false;
          void load(true);
        }
      }
    };
    const visible = () => void load();
    const changed = () => void load(true);
    refresh.current = changed;
    changed();
    const timer = window.setInterval(visible, 5000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('flowpilot:notifications-changed', changed);
    return () => {
      lifecycle.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('flowpilot:notifications-changed', changed);
      refresh.current = () => {};
    };
  }, [assignment, seen]);

  const reload = useCallback(() => refresh.current(), []);
  const markRead = async (item: NotificationItem) => {
    if (item.read_at) return;
    const { data } = await api<{ data: ApiNotification }>('notifications/' + item.id + '/read', 'PATCH');
    setData((previous) => previous?.map((row) => row.id === item.id ? { ...row, read_at: data.readAt } : row) ?? null);
    window.dispatchEvent(new Event('flowpilot:notifications-changed'));
  };
  const open = async (item: NotificationItem) => {
    const href = item.approval_task_id && item.type.startsWith('APPROVAL_')
      ? '/inbox/' + item.approval_task_id
      : item.request_id ? '/requests/' + item.request_id : null;
    if (!href) {
      await markRead(item);
      return;
    }
    router.push(href);
    void markRead(item).catch(() => notify('Chưa thể đánh dấu thông báo đã đọc.'));
  };

  const notice = queue[0];
  const noticeId = notice?.id;
  const dismiss = useCallback(() => {
    setNoticeError('');
    setQueue((previous) => previous.filter((item) => item.id !== noticeId));
  }, [noticeId]);

  return (
    <NotificationsContext.Provider value={{ data, unread, loading, error, reload, markRead, open }}>
      {children}
      {notice && (
        <Toast
          key={notice.id}
          as="aside"
          ariaLabel="Thông báo duyệt mới"
          dataNotificationId={notice.id}
          tone={noticeError ? 'warning' : 'info'}
          icon={noticeError ? <TbAlertTriangle size={22} /> : <TbBell size={22} />}
          duration={8000}
          closeLabel="Đóng thông báo duyệt"
          onClose={dismiss}
          action={
            <button
              type="button"
              className="app-toast-action"
              onClick={() =>
                void open(notice)
                  .then(dismiss)
                  .catch((failure: Error) => setNoticeError(failure.message))
              }
            >
              {notice.type.startsWith('APPROVAL_') ? 'Xem nhiệm vụ' : 'Xem yêu cầu'}
            </button>
          }
        >
          {noticeError || notice.title}
        </Toast>
      )}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const resource = useContext(NotificationsContext);
  if (!resource) throw new Error('NotificationsProvider is required');
  return resource;
}
