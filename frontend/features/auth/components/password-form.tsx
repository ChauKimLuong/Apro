'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  TbArrowRight as ArrowRight,
  TbEye as Eye,
  TbEyeOff as EyeSlash,
  TbLogout as Logout,
} from 'react-icons/tb';
import { ErrorBox } from '@/components/shared';
import { api } from '@/lib/api/client';
import { useSession } from '../hooks/use-session';
import { NEW_PASSWORD_MIN_LENGTH } from '../password-policy';
import { AuthSplitLayout } from './auth-layout';

export function PasswordForm({ temporary = false }: { temporary?: boolean }) {
  const { actor, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState<'submit' | 'resend' | null>(null);
  const [error, setError] = useState('');
  const [resent, setResent] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const otpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sent) otpInput.current?.focus();
  }, [sent]);

  async function requestCode() {
    await api('auth/forgot-password', 'POST', { email }, { unscoped: true });
    setCode('');
    setSent(true);
  }

  async function resendCode() {
    setBusy('resend');
    setError('');
    setResent(false);
    try {
      await requestCode();
      setResent(true);
      otpInput.current?.focus();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function editEmail() {
    setSent(false);
    setCode('');
    setNewPassword('');
    setShowNew(false);
    setError('');
    setResent(false);
    requestAnimationFrame(() => {
      emailInput.current?.focus();
      emailInput.current?.select();
    });
  }

  const heading = temporary
    ? 'Đổi mật khẩu tạm thời'
    : sent
      ? 'Xác nhận đặt lại mật khẩu'
      : 'Đặt lại mật khẩu';

  const subtitle = temporary
    ? 'Tài khoản của bạn đang dùng mật khẩu tạm thời. Hãy đặt mật khẩu mới để tiếp tục.'
    : sent
      ? 'Nhập mã OTP đã gửi về email công việc và tạo mật khẩu mới.'
      : 'Nhập email công việc để nhận mã OTP đặt lại mật khẩu.';

  return (
    <AuthSplitLayout
      formKey={temporary ? 'temporary-form' : sent ? 'reset-confirm' : 'reset-request'}
      backHref={!temporary && done ? '/login' : ''}
      backLabel="Đăng nhập"
    >
      <div className="auth-heading">
        <h1 id="auth-title">{heading}</h1>
        <p>{subtitle}</p>
      </div>

      {done ? (
        <div className="auth-done">
          <div className="info-banner" role="status">
            Đã cập nhật mật khẩu mới. Bạn có thể đăng nhập lại ngay bây giờ.
          </div>
          <Link className="button primary full-button auth-submit" href="/login">
            Đăng nhập lại <ArrowRight size={19} />
          </Link>
        </div>
      ) : (
        <form
          className="auth-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy('submit');
            setError('');
            setResent(false);
            try {
              if (temporary) {
                await api('auth/password', 'POST', { currentPassword, newPassword });
                signIn(null);
                window.location.assign('/login');
              } else if (sent) {
                await api(
                  'auth/reset-password',
                  'POST',
                  { email, otp: code, newPassword },
                  { unscoped: true },
                );
                setDone(true);
              } else {
                await requestCode();
              }
            } catch (failure) {
              setError((failure as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        >
          {temporary ? (
            <>
              <div className="auth-account-pill" aria-label="Tài khoản hiện tại">
                {actor.email}
              </div>
              <label className="field-label">
                Mật khẩu tạm thời
                <span className="password-field">
                  <input
                    required
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu tạm thời"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showCurrent ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowCurrent(!showCurrent)}
                  >
                    {showCurrent ? <EyeSlash size={20} /> : <Eye size={20} />}
                  </button>
                </span>
              </label>
            </>
          ) : (
            <label className="field-label">
              Email công việc
              <input
                ref={emailInput}
                required
                type="email"
                autoComplete="username"
                placeholder="ban@congty.vn"
                value={email}
                readOnly={sent}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
          )}

          {sent && (
            <label className="field-label">
              Mã OTP
              <input
                ref={otpInput}
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Nhập mã xác nhận"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
          )}

          {(sent || temporary) && (
            <label className="field-label">
              Mật khẩu mới
              <span className="password-field">
                <input
                  required
                  minLength={NEW_PASSWORD_MIN_LENGTH}
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={`Tối thiểu ${NEW_PASSWORD_MIN_LENGTH} ký tự`}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={showNew ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowNew(!showNew)}
                >
                  {showNew ? <EyeSlash size={20} /> : <Eye size={20} />}
                </button>
              </span>
            </label>
          )}

          <ErrorBox message={error} />
          {resent && <p className="info-banner" role="status">Đã yêu cầu gửi lại mã OTP.</p>}

          <button className="button primary full-button auth-submit" disabled={busy !== null}>
            {busy === 'submit' ? (
              <>
                <span className="spinner" /> Đang xử lý…
              </>
            ) : (
              <>
                {sent || temporary ? 'Lưu mật khẩu' : 'Gửi mã đặt lại'} <ArrowRight size={19} />
              </>
            )}
          </button>

          {sent && !temporary && (
            <div className="auth-reset-actions">
              <button type="button" className="auth-secondary-action" disabled={busy !== null} onClick={resendCode}>
                {busy === 'resend' ? 'Đang gửi lại…' : 'Gửi lại mã'}
              </button>
              <button type="button" className="auth-secondary-action" disabled={busy !== null} onClick={editEmail}>
                Đổi email
              </button>
            </div>
          )}

          {temporary && (
            <button
              type="button"
              className="auth-secondary-action"
              disabled={busy !== null}
              onClick={async () => {
                try {
                  await api('auth/logout', 'POST');
                  signIn(null);
                  window.location.assign('/login');
                } catch (failure) {
                  setError((failure as Error).message);
                }
              }}
            >
              <Logout size={18} />
              Đăng xuất
            </button>
          )}
        </form>
      )}

      {!temporary && !done && (
        <p className="auth-switch">
          {!sent && <span>Nhập email công việc đã được cấp tài khoản. </span>}
          <Link href="/login">Quay lại đăng nhập</Link>
        </p>
      )}
    </AuthSplitLayout>
  );
}
