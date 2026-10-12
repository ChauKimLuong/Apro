import { RequestDetail } from '@/features/requests/components/request-detail';
import { requestHref } from '@/features/requests/request-navigation';
import { redirect } from 'next/navigation';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[]; returnTo?: string | string[] }>;
}) {
  const [{ id }, { from, returnTo }] = await Promise.all([params, searchParams]);
  if (from === 'inbox') {
    redirect(
      requestHref(id, 'inbox', { returnTo: typeof returnTo === 'string' ? returnTo : undefined }),
    );
  }
  return <RequestDetail id={id} />;
}
