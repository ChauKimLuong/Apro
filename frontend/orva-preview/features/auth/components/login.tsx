'use client';

import { ErrorBox } from '@/components/shared';
import { AproMark } from '@/components/shared/apro-mark';
import { publicMediaUrl } from '@/config/public-media';
import { TbArrowRight, TbEye, TbEyeOff } from 'react-icons/tb';
import Image from 'next/image';
import Link from 'next/link';
import { useState, type FormEvent, type PointerEvent } from 'react';
import { login, requestPasswordReset, resetPassword } from '../api';
import type { Session } from '../types';

type Step = 'login' | 'forgot' | 'reset';

const copy = {
  login: {
    word: 'ĐĂNG NHẬP', title: 'Chào mừng trở lại',
    detail: 'Đăng nhập bằng email công việc để truy cập Apro.', action: 'Đăng nhập',
  },
  forgot: {
    word: 'KHÔI PHỤC', title: 'Quên mật khẩu',
    detail: 'Nhập email công việc để nhận mã đặt lại mật khẩu.', action: 'Gửi mã xác nhận',
  },
  reset: {
    word: 'KHÔI PHỤC', title: 'Đặt lại mật khẩu',
    detail: 'Nhập mã xác nhận và chọn mật khẩu mới.', action: 'Đặt lại mật khẩu',
  },
};

export function Login({ onSuccess }: { onSuccess: (value: Session) => void }) {
  const [step, setStep] = useState<Step>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showPhoto, setShowPhoto] = useState(true);
  const labels = copy[step];

  function move(next: Step, feedback = '') {
    setStep(next);
    setPassword('');
    setOtp('');
    setShow(false);
    setError('');
    setNotice(feedback);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (step === 'login') onSuccess(await login(email, password));
      else if (step === 'forgot') {
        const response = await requestPasswordReset(email);
        move('reset', response.message);
      } else {
        const response = await resetPassword(email, otp, password);
        move('login', response.message);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  function settleWord(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.querySelectorAll<HTMLElement>('[data-wave-letter]').forEach((letter) => {
      letter.style.setProperty('--wave-y', '0px');
      letter.style.setProperty('--wave-scale', '1');
      letter.style.setProperty('--wave-color', '#fff');
    });
  }

  function animateWord(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      settleWord(event);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    event.currentTarget.querySelectorAll<HTMLElement>('[data-wave-letter]').forEach((letter) => {
      const distance = Math.abs(letter.offsetLeft + letter.offsetWidth / 2 - x);
      const lift = Math.max(0, 1 - distance / 190) * 22;
      letter.style.setProperty('--wave-y', String(-lift) + 'px');
      letter.style.setProperty('--wave-scale', String(1 + lift / 180));
      letter.style.setProperty('--wave-color', distance < 100 ? '#1764d8' : '#fff');
    });
  }

  return (
    <main className="auth-screen">
      <section className="auth-visual" aria-label="Không gian làm việc Apro">
        {showPhoto && (
          <Image className="auth-photo" src={publicMediaUrl('authentication')} alt="" fill
            sizes="(max-width: 680px) 100vw, 50vw" preload onError={() => setShowPhoto(false)} />
        )}
        <div className="auth-photo-shade" aria-hidden="true" />
        <Link className="auth-brand" href="/login" aria-label="Apro · Đăng nhập">
          <AproMark className="auth-brand-mark" />
          <span className="auth-brand-type">
            <strong>Apro</strong>
            <small>PHÊ DUYỆT NỘI BỘ</small>
          </span>
        </Link>
        <div key={labels.word} className="auth-wordmark" onPointerMove={animateWord}
          onPointerLeave={settleWord} aria-label={labels.title}>
          {labels.word.split('').map((letter, index) => (
            <span data-wave-letter aria-hidden="true" key={index}>
              {letter === ' ' ? '\u00a0' : letter}
            </span>
          ))}
        </div>
      </section>
      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap">
          <div className="auth-heading">
            <span className="auth-eyebrow">KHÔNG GIAN LÀM VIỆC APRO</span>
            <h1 id="auth-title">{labels.title}</h1>
            <p>{labels.detail}</p>
          </div>
          {notice && <div className="info-banner" role="status">{notice}</div>}
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label className="field-label">
              Email công việc
              <input type="email" required value={email} readOnly={step === 'reset'}
                onChange={(event) => setEmail(event.target.value)} placeholder="ban@congty.vn"
                autoComplete="username" />
            </label>
            {step === 'reset' && (
              <label className="field-label">
                Mã xác nhận
                <input value={otp} onChange={(event) => setOtp(event.target.value)}
                  inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
              </label>
            )}
            {step !== 'forgot' && (
              <label className="field-label">
                {step === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'}
                <span className="password-field">
                  <input type={show ? 'text' : 'password'} required value={password}
                    minLength={step === 'reset' ? 12 : undefined}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={step === 'reset' ? 'new-password' : 'current-password'}
                    placeholder={step === 'reset' ? 'Ít nhất 12 ký tự' : 'Nhập mật khẩu'} />
                  <button type="button" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShow(!show)}>{show ? <TbEyeOff size={20} /> : <TbEye size={20} />}</button>
                </span>
              </label>
            )}
            <ErrorBox message={error} />
            <button className="button primary full-button auth-submit" disabled={busy}>
              {busy ? 'Đang xử lý…' : <>{labels.action} <TbArrowRight size={19} /></>}
            </button>
          </form>
          <div className="auth-switch">
            {step === 'login'
              ? <button className="auth-text-button" type="button" disabled={busy} onClick={() => move('forgot')}>Quên mật khẩu</button>
              : <button className="auth-text-button" type="button" disabled={busy} onClick={() => move('login')}>Về đăng nhập</button>}
            {step === 'reset' && (
              <button className="auth-text-button" type="button" disabled={busy} onClick={() => move('forgot')}>Đổi email</button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
