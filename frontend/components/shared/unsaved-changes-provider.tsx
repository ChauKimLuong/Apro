'use client';
import { createContext, useCallback, useContext, useRef, type ReactNode } from 'react';
import { useSession } from '@/features/auth/hooks/use-session';

type DirtyCheck = () => boolean;
const UnsavedChangesContext = createContext({
  register:
    (_check: DirtyCheck): (() => void) =>
    () => {},
  requestLeave: async () => true,
  isDirty: (): boolean => false,
});

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const checks = useRef(new Set<DirtyCheck>());
  const pending = useRef<Promise<boolean> | null>(null);
  const { confirm } = useSession();
  const register = useCallback((check: DirtyCheck) => {
    checks.current.add(check);
    return () => {
      checks.current.delete(check);
    };
  }, []);
  const isDirty = useCallback(() => [...checks.current].some((check) => check()), []);
  const requestLeave = useCallback(async () => {
    if (!isDirty()) return true;
    if (!pending.current) {
      pending.current = confirm(
        'Rời trang khi chưa lưu?',
        'Thay đổi chưa lưu sẽ bị bỏ. Bạn có thể quay lại để lưu bản nháp trước.',
      );
    }
    try {
      return await pending.current;
    } finally {
      pending.current = null;
    }
  }, [confirm, isDirty]);
  return (
    <UnsavedChangesContext.Provider value={{ register, isDirty, requestLeave }}>
      {children}
    </UnsavedChangesContext.Provider>
  );
}
export const useUnsavedChanges = () => useContext(UnsavedChangesContext);
