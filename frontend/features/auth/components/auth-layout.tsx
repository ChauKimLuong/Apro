'use client';

import AproLogo from '@/components/shared/apro-logo';
import { publicMediaUrl } from '@/config/public-media';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TbArrowLeft as ArrowLeft } from 'react-icons/tb';
import './auth.css';

interface AuthSplitLayoutProps {
  introduction?: ReactNode;
  formKey?: string;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}

export function AuthSplitLayout({
  introduction,
  formKey,
  backHref = '/',
  backLabel = 'Quay lại',
  children,
}: AuthSplitLayoutProps) {
  return (
    <main className="auth-screen" id="dang-nhap">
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
          <AproLogo className="auth-brand-mark" />
          <span className="auth-brand-type">
            <strong>Apro</strong>
          </span>
        </Link>
        {backHref && (
          <Link className="auth-back" href={backHref}>
            <ArrowLeft size={18} />
            {backLabel}
          </Link>
        )}
        {introduction}
      </section>

      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap" key={formKey}>
          {children}
        </div>
      </section>
    </main>
  );
}
