import '@/features/auth/components/auth.css';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { AuthPage } from '@/features/auth/components/auth-page';
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell>
      <AuthPage />
      {children}
    </AuthShell>
  );
}
