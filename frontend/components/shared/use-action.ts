'use client';
import { useRef, useState } from 'react';

import { useSession } from '@/features/auth/hooks/use-session';
import { ApiError } from '@/lib/api/errors';
export function useAction() {
  const pending = useRef(false);
  const { notify } = useSession();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [errors, setErrors] = useState<Record<string, string>>({});
  async function run(fn: () => Promise<unknown>, message?: string) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    setErrors({});
    try {
      await fn();
      if (message) notify(message);
      return true;
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError) setErrors(e.errors);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, errors, run, setError };
}
