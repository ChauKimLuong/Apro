import { RequestDetail } from '@/features/requests/components/request-detail';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestDetail id={id} source="inbox" />;
}
