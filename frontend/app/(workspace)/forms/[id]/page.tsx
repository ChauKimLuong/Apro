import { FormBuilder } from '@/features/forms/components/form-builder';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FormBuilder key={id} id={id} />;
}
