'use client';

import { ErrorBox } from '@/components/shared';
import { publicMediaUrl } from '@/config/public-media';
import {
  TbArrowLeft as ArrowLeft,
  TbArrowRight as ArrowRight,
  TbEye as Eye,
  TbEyeOff as EyeSlash,
} from 'react-icons/tb';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type PointerEvent } from 'react';
import { login, register as registerAccount } from '../api';
import type { Session } from '../types';

export function Login({ onSuccess, isQA }: { isQA?: boolean; onSuccess: (value: Session) => void }) {
  const register = usePathname() === '/register';
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [complete, setComplete] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setPassword('');
    setRepeat('');
    setShow(false);
    setError('');
    setComplete(false);
  }, [register]);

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
        <div
          key={register ? 'register-title' : 'login-title'}
          className="auth-wordmark"
          onPointerMove={animateWord}
          onPointerLeave={settleWord}
          aria-label={register ? 'Đăng ký' : 'Đăng nhập'}
        >
          {(register ? 'ĐĂNG KÝ' : 'ĐĂNG NHẬP').split('').map((letter, index) => (
            <span data-wave-letter aria-hidden="true" key={`${letter}-${index}`}>
              {letter === ' ' ? '\u00a0' : letter}
            </span>
          ))}
        </div>
      </section>

      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap" key={register ? 'register-form' : 'login-form'}>
          <div className="auth-heading">
            <span className="auth-eyebrow">{isQA ? 'APRO · KIỂM THỬ QA' : 'Apro WORKSPACE'}</span>
            <h1 id="auth-title">{register ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</h1>
            <p>
              {register
                ? 'Đăng ký để bắt đầu sử dụng Apro.'
                : isQA ? 'Đây là bản kiểm thử, dùng tài khoản QA riêng.'
                : 'Đăng nhập vào không gian làm việc của bạn.'}
            </p>
          </div>


          {complete && (
            <div className="info-banner" role="status">
              Đăng ký thành công. Tài khoản sẽ được kích hoạt sau khi quản trị viên phân quyền.{' '}
              <Link href="/login">Đăng nhập</Link>
            </div>
          )}

          {isQA && <p className="info-banner">Dùng tài khoản chính trên máy này?{' '}
            <a className="text-link" href="http://127.0.0.1:3000/login">Mở Apro chính</a>
          </p>}
          <form
            className="auth-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              try {
                if (register) {
                  if (password !== repeat) throw new Error('Mật khẩu xác nhận không khớp.');
                  await registerAccount(fullName, email, password);
                  setComplete(true);
                } else {
                  onSuccess(await login(email, password));
                }
              } catch (err: unknown) {
                setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi. Vui lòng thử lại.');
              } finally {
                setBusy(false);
              }
            }}
          >
            {register && (
              <label className="field-label">
                Họ và tên
                <input
                  required
                  maxLength={150}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  autoComplete="name"
                  placeholder="Nguyễn Văn A"
                />
              </label>
            )}
            <label className="field-label">
              Email công việc
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ban@congty.vn"
                autoComplete="username"
              />
            </label>
            <label className="field-label">
              <span style={{display:'flex',justifyContent:'space-between'}}>Mật khẩu
                {!register && <Link className="text-link" href="/forgot-password">Quên mật khẩu?</Link>}
              </span>
              <span className="password-field">
                <input
                  type={show ? 'text' : 'password'}
                  required
                  minLength={register ? 10 : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  placeholder="Nhập mật khẩu"
                />
                <button
                  type="button"
                  aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeSlash size={20} /> : <Eye size={20} />}
                </button>
              </span>
            </label>
            {register && (
              <label className="field-label">
                Xác nhận mật khẩu
                <input
                  type="password"
                  required
                  minLength={10}
                  value={repeat}
                  onChange={(event) => setRepeat(event.target.value)}
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu"
                />
              </label>
            )}
            <ErrorBox message={error} />
            <button className="button primary full-button auth-submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" /> Đang xử lý…
                </>
              ) : (
                <>
                  {register ? 'Tạo tài khoản' : 'Đăng nhập'} <ArrowRight size={19} />
                </>
              )}
            </button>
          </form>

          <p className="auth-switch">
            Chưa có tài khoản? Liên hệ quản trị viên của đơn vị để được cấp tài khoản.
          </p>
        </div>
      </section>
    </main>
  );
}
