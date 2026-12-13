'use client';
import { useState } from 'react';
import { AuthVisual } from './auth-visual';
import './auth.css';
import Link from 'next/link';
import { ErrorBox } from '@/components/shared';
import { api } from '@/lib/api/client';
import { useSession } from '../hooks/use-session';

export function PasswordForm({ temporary = false }: { temporary?: boolean }) {
  const { actor, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <main className="auth-screen">
      <AuthVisual><div className="auth-wordmark">BẢO MẬT</div></AuthVisual>
      <section className="auth-form-panel">
        <div className="auth-form-wrap">
        <div className="auth-heading">
          <span className="auth-eyebrow">Apro WORKSPACE</span>
          <h1>{temporary ? 'Đổi mật khẩu tạm thời' : 'Đặt lại mật khẩu'}</h1>
          {!done && <p>{temporary ? 'Đặt mật khẩu riêng cho tài khoản của bạn.' : sent ? 'Kiểm tra email và nhập mã xác nhận.' : 'Nhập email công việc để nhận mã xác nhận.'}</p>}
        </div>
        {done ? (
          <p role="status">Đã cập nhật mật khẩu. <Link href="/login">Đăng nhập lại</Link></p>
        ) : <form className="password-reset-form" onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          try {
            if (temporary) {
              await api('auth/password', 'POST', { currentPassword, newPassword });
              signIn(null);
              window.location.assign('/login');
            } else if (sent) {
              await api('auth/reset-password', 'POST', { email, otp: code, newPassword }, { unscoped: true });
              setDone(true);
            } else {
              await api('auth/forgot-password', 'POST', { email }, { unscoped: true });
              setSent(true);
            }
          } catch (failure) {
            setError((failure as Error).message);
          } finally {
            setBusy(false);
          }
        }}>
          {temporary ? <>
            <p>{actor.email}</p>
            <label className="field-label">Mật khẩu tạm thời
              <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
            </label>
          </> : <label className="field-label">Email công việc
            <input required type="email" autoComplete="username" value={email} readOnly={sent} onChange={(event) => setEmail(event.target.value)} />
          </label>}
          {sent && <label className="field-label">Mã OTP
            <input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
          </label>}
          {(sent || temporary) && <label className="field-label">Mật khẩu mới
            <input required minLength={12} type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          </label>}
          <ErrorBox message={error} />
          <button className="button primary" disabled={busy}>{sent || temporary ? 'Lưu mật khẩu' : 'Gửi mã đặt lại'}</button>
          {temporary ? <button type="button" className="button" disabled={busy} onClick={async () => {
            try { await api('auth/logout', 'POST'); signIn(null); window.location.assign('/login'); }
            catch (failure) { setError((failure as Error).message); }
          }}>Đăng xuất</button> : <Link className="text-link" href="/login">Về đăng nhập</Link>}
        </form>}
        </div>
      </section>
    </main>
  );
}
