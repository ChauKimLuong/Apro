import { publicMediaUrl } from '@/config/public-media';
import { TbArrowLeft as ArrowLeft } from 'react-icons/tb';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
export function AuthVisual({children}:{children:ReactNode}){
  return (
      <section className="auth-visual" aria-label="Không gian làm việc Apro">
        <Image
          className="auth-photo"
          src={publicMediaUrl('authentication')}
          alt=""
          fill
          sizes="(max-width: 680px) 100vw, 50vw"
          preload
        />
        <div className="auth-photo-shade" aria-hidden="true" />
        <Link className="auth-brand" href="/" aria-label="Apro, về trang chủ">
          <svg className="auth-brand-mark" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <rect width="48" height="48" rx="13" fill="#173453" />
            <path
              d="M33 24c0 7-3.6 11-10 11s-10-4-10-11 3.6-11 10-11 10 4 10 11Z"
              stroke="white"
              strokeWidth="5"
            />
            <rect x="30" y="30" width="10" height="10" rx="3" fill="#75CCD3" />
          </svg>
          <span className="auth-brand-type">
            <strong>Apro</strong>
            <small>APPROVAL WORKSPACE</small>
          </span>
        </Link>
        <Link className="auth-back" href="/">
          <ArrowLeft size={18} />
          Quay lại
        </Link>
        {children}
      </section>
  );
}
