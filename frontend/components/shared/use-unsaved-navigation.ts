'use client';
import { useSession } from '@/features/auth/hooks/use-session';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useUnsavedChanges } from './unsaved-changes-provider';
export function useUnsavedNavigation(isDirty: () => boolean) {
  const router = useRouter(),
    { confirm } = useSession(),
    check = useRef(isDirty),
    pending = useRef(false);
  check.current = isDirty;
  const { register } = useUnsavedChanges();
  useEffect(() => register(() => check.current()), [register]);
  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (check.current()) event.preventDefault();
    };
    const handler = async (e: MouseEvent) => {
      if (
        !check.current() ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const { location } = window;
      const url = new URL(link.href, location.href);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
      if (
        url.href === location.href ||
        (url.hash && url.origin === location.origin && url.pathname === location.pathname &&
          url.search === location.search)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (pending.current) return;
      pending.current = true;
      try {
        if (
          await confirm(
            'Rời trang khi chưa lưu?',
            'Các thay đổi chưa được lưu lên hệ thống. Bạn có muốn rời trang?',
          )
        ) {
          if (url.origin === window.location.origin)
            router.push(url.pathname + url.search + url.hash);
          else window.location.assign(url.href);
        }
      } finally {
        pending.current = false;
      }
    };
    document.addEventListener('click', handler, true);
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => {
      document.removeEventListener('click', handler, true);
      window.removeEventListener('beforeunload', warnBeforeUnload);
    };
  }, [router, confirm]);
}
