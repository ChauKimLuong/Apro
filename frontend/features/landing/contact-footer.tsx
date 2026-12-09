import Link from 'next/link';
import { TbArrowUpRight, TbMail, TbMapPin } from 'react-icons/tb';
import { developers, school } from './team';

export default function ContactFooter() {
  return (
    <div className="lp-contact-shell">
      <footer className="lp-site-footer" id="ho-tro">
        <div className="lp-wrap lp-contact-page">
          <div className="lp-footer-main">
            <div className="lp-footer-about">
              <Link href="/" className="lp-footer-wordmark" aria-label="Apro — Trang chủ">
                <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
                  <rect width="48" height="48" rx="13" fill="#234b71" />
                  <path d="M33 24c0 7-3.6 11-10 11s-10-4-10-11 3.6-11 10-11 10 4 10 11Z" stroke="#fff" strokeWidth="5" />
                  <rect x="30" y="30" width="10" height="10" rx="3" fill="#75CCD3" />
                </svg>
                Apro
              </Link>
              <p>Biểu mẫu, phê duyệt và theo dõi yêu cầu nội bộ trong một không gian làm việc.</p>
            </div>
            <div className="lp-footer-team">
              <h2>Liên hệ nhóm phát triển</h2>
              <div className="lp-footer-members">
                {developers.map((member) => (
                  <a className="lp-footer-member" key={member.name} href={`mailto:${member.email}`}>
                    <span className="lp-footer-member-name">{member.name}<TbArrowUpRight aria-hidden="true" /></span>
                    <span className="lp-footer-member-email"><TbMail aria-hidden="true" />{member.email}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
          <div className="lp-footer-school">
            <a className="lp-footer-school-name" href="https://www.hcmute.edu.vn/" target="_blank" rel="noopener noreferrer">
              <span className="lp-footer-school-logo"><img src={school.logoSrc} alt="Logo HCM-UTE" width={36} height={44} /></span>
              <span><small>HCM-UTE</small><strong>{school.name}</strong></span>
            </a>
            <nav className="lp-footer-links" aria-label="Điều hướng cuối trang">
              <a href="#san-pham">Sản phẩm</a>
              <a href="#cach-hoat-dong">Quy trình</a>
              <a href="#vai-tro">Vai trò</a>
              <Link href="/login">Đăng nhập<TbArrowUpRight aria-hidden="true" /></Link>
            </nav>
          </div>
          <div className="lp-footer-legal">
            <span>© {new Date().getFullYear()} Apro</span>
            <a href={school.mapUrl} target="_blank" rel="noopener noreferrer"><TbMapPin aria-hidden="true" />{school.address}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
