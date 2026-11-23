import type { Metadata } from 'next';
import { connection } from 'next/server';
import { HelpCenter } from '@/features/help/help-center';
import { developers } from '@/features/landing/team';

export const metadata: Metadata = { title: 'Hướng dẫn & Hỗ trợ · Apro' };

function supportEmail(value: string | undefined) {
  const email = value?.trim();
  return email && /^[\w.+-]+@[\w.-]+\.[\w-]+$/.test(email) ? email : undefined;
}

export default async function Page() {
  await connection();
  return (
    <HelpCenter
      itEmail={supportEmail(process.env.ORVA_SUPPORT_IT_EMAIL)}
      operationsEmail={supportEmail(process.env.ORVA_SUPPORT_OPERATIONS_EMAIL)}
      projectContacts={developers.flatMap(({ name, email }) => email ? [{ name, email }] : [])}
    />
  );
}
