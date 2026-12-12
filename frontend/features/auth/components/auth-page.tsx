'use client';
import { useRouter } from 'next/navigation';
import { useSession } from '../hooks/use-session';
import { Login } from './login';
export function AuthPage({ isQA = false }: { isQA?: boolean }) {
  const { signIn, notifyAuth } = useSession();
  const router = useRouter();
  return (
    <Login
      isQA={isQA}
      onSuccess={(session) => {
        signIn(session);
        notifyAuth({ kind: 'welcome', name: session.actor.fullName });
        router.replace('/dashboard');
      }}
    />
  );
}
