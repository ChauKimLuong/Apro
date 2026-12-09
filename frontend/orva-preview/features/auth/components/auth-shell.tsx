'use client';
import { useSession } from '@/features/auth/hooks/use-session';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
export function AuthShell({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session) router.replace(session.mustChangePassword ? '/settings' : '/dashboard');
  }, [session, router]);
  return session ? null : children;
}
