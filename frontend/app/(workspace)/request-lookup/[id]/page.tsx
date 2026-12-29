import { RequestLookup } from '@/features/requests/components/request-lookup';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestLookup id={id} />;
}
