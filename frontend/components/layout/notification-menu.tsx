'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { TbArrowRight, TbBell, TbCircleCheck, TbCircleX } from 'react-icons/tb';
import { ErrorBox, Loading } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import type { NotificationItem } from '@/features/notifications/types';
import { api } from '@/lib/api/client';
import { useNotifications } from '@/features/notifications/notifications-provider';
import { fmtDate } from '@/lib/format';
import './notification-menu.css';

export default function NotificationMenu() {
  const resource = useNotifications();
  const { reload } = resource;
  const action = useAction();
  const path = usePathname(),
    router = useRouter();
  const previousPath = useRef(path);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const items = resource.data ?? [];
  const unread = items.filter((item) => !item.read_at).length;
  const close = () => popup.current?.hidePopover();

  useEffect(() => {
    popup.current?.hidePopover();
    if (previousPath.current !== path) {
      previousPath.current = path;
      reload();
    }
  }, [path, reload]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && popup.current?.contains(event.target)) return;
      popup.current?.hidePopover();
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  async function openNotification(item: NotificationItem) {
    await action.run(async () => {
      if (!item.read_at) {
        await api('notifications/' + item.id + '/read', 'POST');
        resource.setData(
          (data) =>
            data?.map((row) =>
              row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row,
            ) ?? null,
        );
        window.dispatchEvent(new Event('flowpilot:notifications-changed'));
      }
      const destination = item.form_template_id
        ? '/forms'
        : item.request_id
          ? '/requests/' + item.request_id
          : null;
      if (destination && popup.current?.matches(':popover-open')) {
        close();
        router.push(destination);
      }
    });
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="icon-button notification-menu-trigger"
        aria-label={resource.data ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={id}
        popoverTarget={id}
        title="Thông báo"
      >
        <TbBell size={21} aria-hidden="true" />
        {unread > 0 && (
          <span className="notification-menu-count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        role="dialog"
        aria-modal="false"
        aria-labelledby={id + '-title'}
        className="notification-menu-panel no-print"
        onToggle={(event) => {
          const shown = event.newState === 'open';
          setOpen(shown);
          if (!shown || !trigger.current) return;
          const anchor = trigger.current.getBoundingClientRect();
          const panel = event.currentTarget;
          const top = anchor.bottom + 14;
          const left = Math.max(
            16,
            Math.min(
              anchor.right - panel.offsetWidth,
              document.documentElement.clientWidth - panel.offsetWidth - 16,
            ),
          );
          panel.style.left = `${left}px`;
          panel.style.setProperty(
            '--notification-anchor',
            `${Math.max(20, Math.min(panel.offsetWidth - 20, anchor.left + anchor.width / 2 - left))}px`,
          );
          panel.style.top = `${top}px`;
          panel.style.maxHeight = `${Math.max(0, window.innerHeight - top - 16)}px`;
          action.setError('');
          reload();
        }}
      >
        <header className="notification-menu-header">
          <div>
            <h2 id={id + '-title'}>Thông báo</h2>
            <p>
              {resource.data
                ? unread
                  ? `${unread} thông báo chưa đọc`
                  : 'Bạn đã đọc hết thông báo'
                : 'Cập nhật công việc của bạn'}
            </p>
          </div>
        </header>
        <div className="notification-menu-body" aria-busy={resource.loading || action.busy}>
          <ErrorBox message={action.error} />
          {resource.loading && !resource.data ? (
            <Loading />
          ) : resource.error ? (
            <div className="notification-menu-empty">
              <p>Không tải được thông báo.</p>
              <button type="button" className="button small-button" onClick={reload}>
                Thử lại
              </button>
            </div>
          ) : items.length ? (
            <>
              <p className="notification-menu-caption">Thông báo gần đây</p>
              {items.slice(0, 5).map((item) => {
                const approved = item.type.includes('APPROVED'),
                  rejected = item.type.includes('REJECTED');
                const Icon = approved ? TbCircleCheck : rejected ? TbCircleX : TbBell;
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={`notification-menu-item ${!item.read_at ? 'is-unread' : ''}`}
                    disabled={action.busy}
                    onClick={() => openNotification(item)}
                  >
                    <span
                      className={`notification-menu-icon ${approved ? 'is-approved' : rejected ? 'is-rejected' : ''}`}
                    >
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="notification-menu-content">
                      <strong>{item.title}</strong>
                      <span>{item.message}</span>
                      <time dateTime={item.created_at}>{fmtDate(item.created_at, true)}</time>
                    </span>
                    {!item.read_at && (
                      <span className="notification-menu-unread">
                        <span className="sr-only">Chưa đọc</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </>
          ) : (
            <div className="notification-menu-empty">
              <TbBell size={28} aria-hidden="true" />
              <strong>Chưa có thông báo</strong>
              <p>Thông báo mới sẽ xuất hiện tại đây.</p>
            </div>
          )}
        </div>
        <footer className="notification-menu-footer">
          <Link href="/notifications" onClick={close}>
            Xem tất cả thông báo
            <TbArrowRight size={17} aria-hidden="true" />
          </Link>
        </footer>
      </div>
    </>
  );
}
