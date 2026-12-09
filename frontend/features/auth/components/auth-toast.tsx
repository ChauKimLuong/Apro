'use client';

import { useEffect, useState } from 'react';
import { TbLogin, TbLogout, TbX } from 'react-icons/tb';
import './auth-toast.css';

export type AuthNotice = { kind: 'welcome' | 'goodbye'; name?: string };

export function AuthToast({ notice, onClose }: { notice: AuthNotice; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const fade = setTimeout(() => setLeaving(true), 2800);
    const dismiss = setTimeout(onClose, 3000);
    return () => {
      clearTimeout(fade);
      clearTimeout(dismiss);
    };
  }, [onClose]);

  return (
    <div className={`auth-toast no-print${leaving ? ' is-leaving' : ''}`}>
      <span className="auth-toast-icon" aria-hidden="true">
        {notice.kind === 'welcome' ? <TbLogin size={24} /> : <TbLogout size={24} />}
      </span>
      <p role="status" aria-atomic="true">
        {notice.kind === 'welcome' ? (
          <>Chào mừng trở lại{notice.name?.trim() ? <>, <strong>{notice.name.trim()}</strong></> : null}!</>
        ) : (
          <>Đã đăng xuất. Hẹn gặp lại!</>
        )}
      </p>
      <button type="button" aria-label="Đóng thông báo" onClick={onClose}>
        <TbX size={18} />
      </button>
    </div>
  );
}
