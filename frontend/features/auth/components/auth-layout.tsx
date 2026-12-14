'use client';

import AproLogo from '@/components/shared/apro-logo';
import { publicMediaUrl } from '@/config/public-media';
import Image from 'next/image';
import Link from 'next/link';
import type { PointerEvent, ReactNode } from 'react';
import { TbArrowLeft as ArrowLeft } from 'react-icons/tb';
import './auth.css';

interface AuthSplitLayoutProps {
  wordmark: string;
  wordmarkLabel: string;
  wordmarkKey?: string;
  formKey?: string;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}

export function AuthSplitLayout({
  wordmark,
  wordmarkLabel,
  wordmarkKey,
  formKey,
  backHref = '/',
  backLabel = 'Quay lại',
  children,
}: AuthSplitLayoutProps) {
  const settleWord = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.querySelectorAll<HTMLElement>('[data-wave-letter]').forEach((letter) => {
      letter.style.setProperty('--wave-y', '0px');
      letter.style.setProperty('--wave-scale', '1');
      letter.style.setProperty('--wave-color', '#fff');
    });
  };

  const animateWord = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.pointerType !== 'mouse' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      settleWord(event);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const pointerX = event.clientX - bounds.left;
    event.currentTarget.querySelectorAll<HTMLElement>('[data-wave-letter]').forEach((letter) => {
      const distance = Math.abs(letter.offsetLeft + letter.offsetWidth / 2 - pointerX);
      const lift = Math.max(0, 1 - distance / 190) * 22;
      letter.style.setProperty('--wave-y', `${-lift}px`);
      letter.style.setProperty('--wave-scale', `${1 + lift / 180}`);
      letter.style.setProperty('--wave-color', distance < 100 ? '#1764d8' : '#fff');
    });
  };

  return (
    <main className="auth-screen">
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
            <small>APPROVAL WORKSPACE</small>
          </span>
        </Link>
        {backHref && (
          <Link className="auth-back" href={backHref}>
            <ArrowLeft size={18} />
            {backLabel}
          </Link>
        )}
        <div
          key={wordmarkKey || wordmark}
          className="auth-wordmark"
          onPointerMove={animateWord}
          onPointerLeave={settleWord}
          aria-label={wordmarkLabel}
        >
          {wordmark.split('').map((letter, index) => (
            <span data-wave-letter aria-hidden="true" key={`${letter}-${index}`}>
              {letter === ' ' ? '\u00a0' : letter}
            </span>
          ))}
        </div>
      </section>

      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap" key={formKey}>
          {children}
        </div>
      </section>
    </main>
  );
}
