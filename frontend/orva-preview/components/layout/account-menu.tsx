'use client';

import { Avatar } from '@/components/shared';
import { useSession } from '@/features/auth/hooks/use-session';
import { api } from '@/lib/api/client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { TbBriefcase, TbChevronDown, TbHelpCircle, TbLogout, TbSettings, TbUser } from 'react-icons/tb';
import AssignmentSwitcher from './assignment-switcher';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes-provider';

export default function AccountMenu() {
  const { actor, session, refresh, confirm, notifyAuth } = useSession();
  const { isDirty } = useUnsavedChanges();
  const [switching, setSwitching] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<number | null>(null);
  const menuId = useId();
  const path = usePathname();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function focusItem(index: number) {
    const items = menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)');
    if (items?.length) items[(index + items.length) % items.length].focus();
  }

  useLayoutEffect(() => {
    if (open && focusOnOpen.current !== null) {
      focusItem(focusOnOpen.current);
      focusOnOpen.current = null;
    }
  }, [open]);

  function openFromKeyboard(index: number) {
    if (open) focusItem(index);
    else {
      focusOnOpen.current = index;
      setOpen(true);
    }
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      focusItem(
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? -1
            : index + (event.key === 'ArrowDown' ? 1 : -1),
      );
    }
  }

  async function logout() {
    if (busy) return;
    close();
    if (
      !(await confirm(
        'Đăng xuất tài khoản?',
        isDirty()
          ? 'Thay đổi chưa lưu sẽ bị bỏ khi đăng xuất. Bạn có thể quay lại để lưu bản nháp trước.'
          : 'Bạn có thể đăng nhập lại để tiếp tục công việc.',
      ))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await api('auth/logout', 'POST');
      await refresh();
      notifyAuth({ kind: 'goodbye' });
    } catch (e) {
      setError((e as Error).message);
      setOpen(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        className="account-menu"
        ref={root}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
        }}
      >
        <button
          ref={trigger}
          type="button"
          className="account-trigger"
          aria-label={`Menu tài khoản của ${actor.fullName}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={(event) => {
            if (event.detail === 0) openFromKeyboard(0);
            else setOpen(!open);
          }}
          onKeyDown={(event) => {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
              event.preventDefault();
              openFromKeyboard(event.key === 'ArrowUp' ? -1 : 0);
            } else if (event.key === 'Escape') close();
          }}
        >
          <Avatar name={actor.fullName} />
          <TbChevronDown size={14} aria-hidden="true" />
        </button>
        <div
          ref={menu}
          id={menuId}
          className={'account-popover' + (open ? ' is-open' : '')}
          role="menu"
          aria-label="Tài khoản"
          aria-hidden={!open}
          inert={!open}
          onKeyDown={handleKeys}
        >
          <div className="account-menu-heading" role="presentation">
            <Avatar name={actor.fullName} />
            <div className="account-menu-identity">
              <b>{actor.fullName}</b>
              <span>{actor.email}</span>
            </div>
          </div>
          <div className="account-menu-assignment" role="presentation">
            <span>{actor.positionName}</span>
            <small>{actor.unitName}</small>
          </div>
          <div className="account-menu-separator" role="separator" />
          <Link
            href="/profile"
            className="account-menu-item"
            role="menuitem"
            tabIndex={-1}
            onClick={close}
          >
            <TbUser size={18} aria-hidden="true" />
            <span>Thông tin cá nhân</span>
          </Link>
          <Link
            href="/settings"
            className="account-menu-item"
            role="menuitem"
            tabIndex={-1}
            onClick={close}
          >
            <TbSettings size={18} aria-hidden="true" />
            <span>Cài đặt tài khoản</span>
          </Link>
          <Link href="/help" className="account-menu-item" role="menuitem" tabIndex={-1} onClick={close}>
            <TbHelpCircle size={18} aria-hidden="true" />
            <span>Hướng dẫn & Hỗ trợ</span>
          </Link>
          {(session?.assignments.length ?? 0) > 1 && (
            <button
              type="button"
              className="account-menu-item"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close();
                setSwitching(true);
              }}
            >
              <TbBriefcase size={18} aria-hidden="true" />
              <span>Chuyển phân công</span>
            </button>
          )}
          <div className="account-menu-separator" role="separator" />
          <button
            type="button"
            className="account-menu-item account-menu-logout"
            role="menuitem"
            tabIndex={-1}
            disabled={busy}
            onClick={logout}
          >
            <TbLogout size={18} aria-hidden="true" />
            <span>{busy ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
          </button>
          {error && (
            <p className="account-menu-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
      {switching && (
        <AssignmentSwitcher
          onClose={() => {
            setSwitching(false);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
