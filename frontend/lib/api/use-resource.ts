'use client';
import { useCallback, useEffect, useState, type SetStateAction } from 'react';
import { api } from './client';

type ResourceState<T> = {
  key: string | null;
  version: number;
  data: T | null;
  error: string;
  loading: boolean;
};
const loadResource = <T>(path: string, signal: AbortSignal) =>
  api<T>(path, 'GET', undefined, { signal });
export function useResource<T = any>(
  path: string | null,
  load: (path: string, signal: AbortSignal) => Promise<T> = loadResource<T>,
) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<ResourceState<T>>({
    key: null,
    version: -1,
    data: null,
    error: '',
    loading: false,
  });
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const setData = useCallback(
    (update: SetStateAction<T | null>) => {
      setState((previous) => {
        if (!path || previous.key !== path) return previous;
        const data =
          typeof update === 'function'
            ? (update as (value: T | null) => T | null)(previous.data)
            : update;
        return { ...previous, data };
      });
    },
    [path],
  );
  useEffect(() => {
    if (!path) {
      setState({ key: null, version, data: null, error: '', loading: false });
      return;
    }
    const controller = new AbortController();
    setState((previous) => ({
      key: path,
      version,
      data: previous.key === path ? previous.data : null,
      error: '',
      loading: true,
    }));
    load(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ key: path, version, data, error: '', loading: false });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState((previous) => ({
            ...previous,
            loading: false,
            error: error instanceof Error ? error.message : String(error),
          }));
      });
    return () => controller.abort();
  }, [path, version, load]);
  const current = path !== null && state.key === path;
  const data = current ? state.data : null;
  const loading = path !== null && (!current || state.version !== version || state.loading);
  return {
    data,
    error: current ? state.error : '',
    loading,
    reload,
    setData,
    initialLoading: loading && data === null,
    refreshing: loading && data !== null,
  };
}
