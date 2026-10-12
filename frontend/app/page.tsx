import type { Metadata } from 'next';
import LandingPage from '@/features/landing/landing-page';
export const metadata: Metadata = {
  title: 'ORVA · Biểu mẫu, phê duyệt và quản lý yêu cầu nội bộ',
  description:
    'Tạo biểu mẫu, thiết lập luồng phê duyệt và theo dõi yêu cầu nội bộ trên cùng một nền tảng.',
};
export default function Home() {
  return <LandingPage />;
}
