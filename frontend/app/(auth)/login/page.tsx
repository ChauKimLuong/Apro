import LandingPage from '@/features/landing/landing-page';
import { connection } from 'next/server';
import { AuthPage } from '@/features/auth/components/auth-page';

export default async function LoginPage() {
  await connection();
  const isQA =
    process.env.APRO_ENV === 'qa' ||
    /^https?:\/\/(127\.0\.0\.1|localhost):3135\/?$/.test(process.env.APRO_API_URL ?? '');
  return (
    <>
      <AuthPage isQA={isQA} />
      <LandingPage />
    </>
  );
}
