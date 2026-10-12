import { RequestPrint } from '@/features/documents/components/request-print';
import { requestHref } from '@/features/requests/request-navigation';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const [{ id }, { returnTo }] = await Promise.all([params, searchParams]);
  const backHref = requestHref(id, 'requests', {
    returnTo: typeof returnTo === 'string' ? returnTo : undefined,
  });
  return <RequestPrint id={id} backHref={backHref} />;
}
