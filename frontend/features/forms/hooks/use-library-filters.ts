'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useLibraryFilters() {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams();
  const query = (params.get('search') ?? '').slice(0, 120);
  const status = params.get('status') ?? 'all';
  const filter = ['MISSING','ACTIVE', 'DRAFT', 'PENDING_REVIEW', 'RETURNED', 'INACTIVE'].includes(status)
    ? status
    : 'all';
  const sortParam = params.get('sort');
  const sort = sortParam === 'least' || sortParam === 'asc' || sortParam === 'desc' ? sortParam : 'popular';
  const rawPage = params.get('page') ?? '1';
  const page = /^\d+$/.test(rawPage) ? Math.max(1, Math.min(100000, Number(rawPage))) : 1;
  const [search, setSearch] = useState(query);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    setSearch(query);
  }, [query, params]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const update = useCallback(
    (updates: Record<string, string>, replace = false) => {
      clearTimeout(timer.current);
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries({ search, ...updates })) {
        if (!value || (key === 'page' && value === '1') || (key === 'status' && value === 'all'))
          next.delete(key);
        else next.set(key, value);
      }
      const href = pathname + (next.size ? '?' + next.toString() : '');
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [pathname, router, search],
  );
  return {
    committed: search === query,
    search,
    filter,
    sort,
    page,
    changeSort(value: string) {
      update({ sort: value === 'popular' ? '' : value, page: '1' });
    },
    changeSearch(value: string) {
      value = value.slice(0, 120);
      setSearch(value);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => update({ search: value, page: '1' }, true), 250);
    },
    changeFilter(value: string) {
      update({ status: value, page: '1' });
    },
    setPage(value: number, replace = false) {
      update({ page: String(value) }, replace);
    },
    clear() {
      setSearch('');
      update({ search: '', status: 'all', page: '1' });
    },
  };
}
