import Link from 'next/link';
import AproLogo from '@/components/shared/apro-logo';
import { TbArrowRight, TbRouteOff } from 'react-icons/tb';
import './not-found.css';
export default function NotFound() {
  return (
    <main className="not-found-page">
      <header className="not-found-brand">
        <AproLogo className="not-found-brand-mark" />
        Apro
      </header>
      <div className="not-found-content">
        <div className="not-found-code" aria-hidden="true">404<span><TbRouteOff /></span></div>
        <p className="not-found-eyebrow">TRANG KHÔNG TỒN TẠI</p>
        <h1>Đường dẫn này không còn ở đây.</h1>
        <p className="not-found-description">Trang bạn tìm có thể đã được di chuyển hoặc đường dẫn chưa chính xác. Hãy kiểm tra lại địa chỉ hoặc trở về tổng quan để tiếp tục.</p>
        <Link className="button primary not-found-action" href="/dashboard">
          Về tổng quan <TbArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
      <footer className="not-found-footer">Apro · Hệ thống phê duyệt nội bộ</footer>
    </main>
  );
}
