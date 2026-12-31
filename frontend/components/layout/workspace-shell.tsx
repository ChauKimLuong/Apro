'use client';
import AccountMenu from './account-menu';
import NotificationMenu from './notification-menu';
import ThemeToggle from './theme-toggle';
import './workspace-shell.css';
import '../shared/workspace-list.css';
import AproLogo from '@/components/shared/apro-logo';
import { AppLoading } from '@/components/shared/loading-state';
import { can } from '@/features/permissions/can';
import {
  TbChevronRight,
  TbMenu2,
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarLeftExpand,
  TbShieldCheck,
  TbX,
} from 'react-icons/tb';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { navigation } from '@/config/navigation';
import { useSession } from '@/features/auth/hooks/use-session';
import { NotificationsProvider } from '@/features/notifications/notifications-provider';
export default function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const seen = useRef(new Map<string, Set<string>>());
  useEffect(() => { if (!session) seen.current.clear(); }, [session]);
  if (!session) return <WorkspaceContent>{children}</WorkspaceContent>;
  return (
    <NotificationsProvider key={session.actor.userId + ':' + session.actor.assignmentId} seen={seen.current}>
      <WorkspaceContent>{children}</WorkspaceContent>
    </NotificationsProvider>
  );
}
function WorkspaceContent({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter();
  const { session } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const mobileClose = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!session) router.replace('/login');
  }, [session, router]);
  useEffect(() => {
    setMobile(false);
  }, [path]);
  useLayoutEffect(() => {
    if (mobile) {
      mobileClose.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      mobileToggle.current?.focus();
    }
  }, [mobile]);
  useEffect(() => {
    if (!mobile) return;
    const viewport = window.matchMedia('(max-width: 760px)');
    function closeOnDesktop() {
      if (!viewport.matches) setMobile(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMobileNavigation();
      }
      if (event.key !== 'Tab') return;
      const links = sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
      const first = links?.[0];
      const last = links && links[links.length - 1];
      if (!first || !last) return;
      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    closeOnDesktop();
    viewport.addEventListener('change', closeOnDesktop);
    window.addEventListener('keydown', handleKey);
    return () => {
      viewport.removeEventListener('change', closeOnDesktop);
      window.removeEventListener('keydown', handleKey);
    };
  }, [mobile]);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('orva:sidebar-collapsed') === 'true');
    } catch {}
  }, []);
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('orva:sidebar-collapsed', String(next));
    } catch {}
  }
  function closeMobileNavigation() {
    restoreFocus.current = true;
    setMobile(false);
  }
  if (!session) return <AppLoading />;
  const actor = session.actor;
  const allowed = (permission?: string) => !permission || can(actor, permission);
  const navItems = navigation.flatMap((g) =>
    g.items.map((item) => ({ ...item, group: g.breadcrumb })),
  );
  const isRequestLookup = path === '/request-lookup' || path.startsWith('/request-lookup/');
  const active = isRequestLookup
    ? navItems.find((n) => n.path === '/form-stats' && allowed(n.permission))
    : navItems
        .filter((n) => path === n.path || path.startsWith(n.path + '/'))
        .sort((a, b) => b.path.length - a.path.length)[0];
  const section = isRequestLookup
    ? active?.label || 'Quản trị'
    : active?.group || 'Không gian làm việc';
  const fallbackPageTitle = () => {
    if (path === '/notifications') return 'Thông báo';
    if (path === '/settings') return 'Cài đặt tài khoản';
    if (path === '/help') return 'Hướng dẫn & Hỗ trợ';
    if (path === '/profile') return 'Hồ sơ cá nhân';
    return 'Không gian làm việc';
  };
  const current = isRequestLookup
    ? 'Tra cứu yêu cầu'
    : active?.label ||
      (fallbackPageTitle());
  let content = children;
  if (active?.permission && !allowed(active.permission))
    content = (
      <div className="empty">
        <TbShieldCheck size={40} />
        <h1>Bạn chưa có quyền truy cập</h1>
        <p>Liên hệ quản trị viên để được cấp quyền {active.label} ({active.permission}).</p>
        <Link className="button" href="/dashboard">Về tổng quan</Link>
      </div>
    );
  return (
    <>
      <a className="skip-link" href="#main-content" inert={mobile}>
        Đến nội dung chính
      </a>
      <div className={'app-shell workspace-shell' + (collapsed ? ' sidebar-collapsed' : '')}>
        {mobile && (
          <button
            className="nav-backdrop"
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={closeMobileNavigation}
          />
        )}
        <aside
          ref={sidebar}
          id="workspace-sidebar"
          className={'sidebar ' + (mobile ? 'open' : '')}
          aria-label="Thanh điều hướng"
          role={mobile ? 'dialog' : undefined}
          aria-modal={mobile || undefined}
        >
          <div className="sidebar-heading">
            <Link href="/dashboard" className="brand" aria-label="Apro · Tổng quan" title="Apro">
              <AproLogo className="brand-mark" />
              <span className="sidebar-label brand-name">Apro</span>
            </Link>
            <button
              ref={mobileClose}
              type="button"
              className="icon-button sidebar-close"
              aria-label="Đóng thanh điều hướng"
              onClick={closeMobileNavigation}
            >
              <TbX size={20} aria-hidden="true" />
            </button>
          </div>
          <nav id="workspace-navigation" aria-label="Điều hướng chính">
            {navigation.map((group) => {
              const items = group.items.filter((item) => allowed(item.permission));
              return items.length ? (
                <div className="nav-group" key={group.title}>
                  <p>{group.title}</p>
                  {items.map((item) => (
                    <Link
                      key={item.path}
                      href={item.path}
                      className={'nav-item ' + (active?.path === item.path ? 'selected' : '')}
                      aria-current={active?.path === item.path ? 'page' : undefined}
                      aria-label={item.label}
                      title={collapsed ? item.label : undefined}
                    >
                      <item.icon size={21} aria-hidden="true" />
                      <span className="sidebar-label">{item.label}</span>
                    </Link>
                  ))}
                </div>
              ) : null;
            })}
          </nav>
        </aside>
        <div className="main-shell" inert={mobile}>
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="icon-button sidebar-collapse"
                aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
                aria-expanded={!collapsed}
                aria-controls="workspace-navigation"
                title={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
                onClick={toggleCollapsed}
              >
                {collapsed ? (
                  <TbLayoutSidebarLeftExpand size={20} aria-hidden="true" />
                ) : (
                  <TbLayoutSidebarLeftCollapse size={20} aria-hidden="true" />
                )}
              </button>
              <button
                ref={mobileToggle}
                type="button"
                className="icon-button mobile-toggle"
                aria-label={mobile ? 'Đóng điều hướng' : 'Mở điều hướng'}
                aria-expanded={mobile}
                aria-controls="workspace-sidebar"
                onClick={() => setMobile(true)}
              >
                <TbMenu2 size={22} />
              </button>
              <nav className="breadcrumb" aria-label="Vị trí hiện tại">
                <span>{section}</span>
                <TbChevronRight size={14} aria-hidden="true" />
                <b aria-current="page">{current}</b>
              </nav>
            </div>
            <div className="actions">
              <span className="workspace-date">
                {new Intl.DateTimeFormat('vi-VN', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }).format(new Date())}
              </span>
              <ThemeToggle />
              <NotificationMenu key={actor.assignmentId} />
              <span className="topbar-divider" />
              <AccountMenu />
            </div>
          </header>
          <main id="main-content" className="main-content" key={actor.assignmentId + ':' + path}>
            {content}
          </main>
        </div>
      </div>
    </>
  );
}
