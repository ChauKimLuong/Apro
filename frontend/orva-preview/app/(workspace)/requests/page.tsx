import { Suspense } from 'react';
import { RequestsList } from '@/features/requests/components/requests-list';
import { Loading } from '@/components/shared';
export default function Page() {
  return <Suspense fallback={<Loading />}><RequestsList inbox={false} /></Suspense>;
}
