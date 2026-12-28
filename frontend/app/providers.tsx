'use client';
import { ErrorBox, Modal, Toast, resolveToastAppearance } from '@/components/shared';
import { AppLoading, AppStatus } from '@/components/shared/loading-state';
import { UnsavedChangesProvider } from '@/components/shared/unsaved-changes-provider';
import { SessionContext } from '@/features/auth/hooks/use-session';
import { Actor, Session } from '@/features/auth/types';
import { applySession, getSession } from '@/features/auth/api';
import { PasswordForm } from '@/features/auth/components/password-form';
import { AuthToast, type AuthNotice } from '@/features/auth/components/auth-toast';
import { ApiError } from '@/lib/api/errors';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

export default function Providers({ children }: { children: React.ReactNode }) {
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);
  const closeAuthNotice = useCallback(() => setAuthNotice(null), []);
  const path = usePathname(),
    router = useRouter();
  const toastSeq = useRef(0);
  const connectionPending = useRef(false);
  const sessionVersion = useRef(0);
  const [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(true),
    [reconnecting, setReconnecting] = useState(false),
    [sessionError, setSessionError] = useState(''),
    [toast, setToast] = useState<{ id: number; message: string } | null>(null),
    [confirmation, setConfirmation] = useState<{
      title: string;
      description: string;
      resolve: (v: boolean) => void;
    } | null>(null);
  const notify = useCallback((message: string) => {
    setToast(message ? { id: ++toastSeq.current, message } : null);
  }, []);
  const closeToast = useCallback(() => setToast(null), []);
  const changeSession = useCallback((value: Session | null) => {
    sessionVersion.current++;
    applySession(value);
    setSession(value);
    setSessionError('');
    setToast(null);
  }, []);
  async function refresh() {
    const version = sessionVersion.current;
    try {
      const next = await getSession();
      if (version === sessionVersion.current) changeSession(next);
    } catch (error) {
      if (version !== sessionVersion.current) return;
      if (error instanceof ApiError && error.status === 401) {
        changeSession(null);
        if (!['/', '/login', '/register', '/forgot-password'].includes(path)) router.replace('/login');
      } else {
        setSessionError(error instanceof Error ? error.message : 'Không kết nối được với Apro.');
      }
    } finally {
      setLoading(false);
    }
  }
  async function connect() {
    if (connectionPending.current) return;
    connectionPending.current = true;
    setReconnecting(true);
    try {
      await refresh();
    } finally {
      connectionPending.current = false;
      setReconnecting(false);
    }
  }
  const refreshOnMount = useEffectEvent(() => {
    void connect();
  });
  useEffect(() => {
    refreshOnMount();
  }, []);
  useEffect(() => {
    const expired = () => {
      changeSession(null);
      setLoading(false);
      setConfirmation(null);
      router.replace('/login');
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'apro:logout' && event.newValue && (session || loading)) expired();
    };
    window.addEventListener('flowpilot:session-expired', expired);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('flowpilot:session-expired', expired);
      window.removeEventListener('storage', onStorage);
    };
  }, [changeSession, router, session, loading]);
  if (loading) return <AppLoading />;
  if (sessionError)
    return (
      <AppStatus>
        <div className="app-connection-error">
          <h1>Kết nối bị gián đoạn</h1>
          <ErrorBox message={sessionError} />
          <button type="button" className="button primary" onClick={connect} disabled={reconnecting}>
            {reconnecting ? 'Đang kết nối lại…' : 'Kết nối lại'}
          </button>
          <span className="sr-only" role="status">{reconnecting ? 'Đang kết nối lại…' : ''}</span>
        </div>
      </AppStatus>
    );
  return (
    <SessionContext.Provider
      value={{
        actor: session?.actor as Actor,
        session,
        signIn: changeSession,
        refresh,
        notify,
        notifyAuth: setAuthNotice,
        confirm: (title, description) =>
          new Promise((resolve) => setConfirmation({ title, description, resolve })),
      }}
    >
      <UnsavedChangesProvider>{session?.mustChangePassword ? <PasswordForm temporary /> : children}</UnsavedChangesProvider>
      {authNotice &&
        (authNotice.kind === 'welcome' ? !!session && path === '/dashboard' : !session && path === '/login') && (
          <AuthToast key={authNotice.kind} notice={authNotice} onClose={closeAuthNotice} />
        )}
      {toast && (() => {
        const appearance = resolveToastAppearance(toast.message);
        return (
          <Toast
            key={toast.id}
            tone={appearance.tone}
            icon={appearance.icon}
            onClose={closeToast}
            duration={4500}
          >
            {toast.message}
          </Toast>
        );
      })()}
      {confirmation && (
        <Modal
          title={confirmation.title}
          onClose={() => {
            confirmation.resolve(false);
            setConfirmation(null);
          }}
        >
          <p className="modal-description">{confirmation.description}</p>
          <div className="modal-actions">
            <button
              className="button"
              onClick={() => {
                confirmation.resolve(false);
                setConfirmation(null);
              }}
            >
              Quay lại
            </button>
            <button
              className="button primary"
              onClick={() => {
                confirmation.resolve(true);
                setConfirmation(null);
              }}
            >
              Xác nhận
            </button>
          </div>
        </Modal>
      )}
    </SessionContext.Provider>
  );
}
