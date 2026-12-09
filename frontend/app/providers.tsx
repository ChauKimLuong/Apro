'use client';
import { ErrorBox, Modal } from '@/components/shared';
import { AppLoading } from '@/components/shared/loading-state';
import { UnsavedChangesProvider } from '@/components/shared/unsaved-changes-provider';
import { SessionContext } from '@/features/auth/hooks/use-session';
import { Actor, Session } from '@/features/auth/types';
import { applySession, getSession } from '@/features/auth/api';
import { PasswordForm } from '@/features/auth/components/password-form';
import { AuthToast, type AuthNotice } from '@/features/auth/components/auth-toast';
import { TbCircleCheckFilled as CheckCircle, TbX as X } from 'react-icons/tb';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export default function Providers({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === '/') return <>{children}</>;
  return <SessionProviders>{children}</SessionProviders>;
}

function SessionProviders({ children }: { children: React.ReactNode }) {
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);
  const closeAuthNotice = useCallback(() => setAuthNotice(null), []);
  const path = usePathname(),
    router = useRouter();
  const [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(true),
    [sessionError, setSessionError] = useState(''),
    [toast, setToast] = useState(''),
    [confirmation, setConfirmation] = useState<{
      title: string;
      description: string;
      resolve: (v: boolean) => void;
    } | null>(null);
  const changeSession = useCallback((value: Session | null) => {
    applySession(value);
    setSession(value);
    setToast('');
  }, []);
  async function refresh() {
    try {
      changeSession(await getSession());
      setSessionError('');
    } catch (e: any) {
      if (e.status === 401) {
        changeSession(null);
        if (!['/login', '/register', '/forgot-password'].includes(path)) router.replace('/login');
      } else setSessionError(e.message);
    } finally {
      setLoading(false);
    }
  }
  const refreshOnMount = useEffectEvent(() => {
    void refresh();
  });
  useEffect(() => {
    refreshOnMount();
  }, []);
  useEffect(() => {
    const expired = () => {
      changeSession(null);
      router.replace('/login');
    };
    window.addEventListener('flowpilot:session-expired', expired);
    return () => window.removeEventListener('flowpilot:session-expired', expired);
  }, [changeSession, router]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  if (loading) return <AppLoading />;
  if (sessionError)
    return (
      <main className="page-loading">
        <ErrorBox message={sessionError} />
        <button className="button primary" onClick={refresh}>
          Kết nối lại
        </button>
      </main>
    );
  return (
    <SessionContext.Provider
      value={{
        actor: session?.actor as Actor,
        session,
        signIn: changeSession,
        refresh,
        notify: setToast,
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
      {toast && (
        <div className="toast" role="status">
          <CheckCircle size={22} />
          {toast}
          <button aria-label="Đóng thông báo" onClick={() => setToast('')}>
            <X />
          </button>
        </div>
      )}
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
