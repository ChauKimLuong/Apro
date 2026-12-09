'use client';
import { useRouter } from 'next/navigation';
import { useSession } from '../hooks/use-session';
import { Login } from './login';
export function AuthPage() {
  const { signIn, notifyAuth } = useSession();
  const router = useRouter();
  return (
    <Login
      onSuccess={(session) => {
        signIn(session);
        notifyAuth({ kind: 'welcome', name: session.actor.fullName });
        router.replace(session.mustChangePassword ? '/settings' : '/dashboard');
      }}
    />
  );
}
