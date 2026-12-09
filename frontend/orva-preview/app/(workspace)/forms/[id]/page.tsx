import { AproFrame } from '@/features/apro/apro-frame';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AproFrame panel="form-templates" title="Chi tiết biểu mẫu" recordId={id} />;
}
