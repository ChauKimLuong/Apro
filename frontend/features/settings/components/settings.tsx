'use client';
import { useSession } from '@/features/auth/hooks/use-session';
import { Workplace } from './workplace';
import { Sessions } from './account-tools';

import { ErrorBox, PageHeader } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { NEW_PASSWORD_MIN_LENGTH } from '@/features/auth/password-policy';
import { api } from '@/lib/api/client';
import { TbEye, TbEyeOff, TbKey, TbShieldLock } from 'react-icons/tb';
import { useId, useState } from 'react';
import '@/components/shared/directory-page.css';
import './settings.css';
import { AppearanceSettings } from './appearance-settings';

function PasswordField({
  label,
  value,
  onChange,
  current = false,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  current?: boolean;
  error?: string;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="account-password-control">
      <label htmlFor={id}>{label}</label>
      <div className="account-password-input">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={current ? undefined : NEW_PASSWORD_MIN_LENGTH}
          autoComplete={current ? 'current-password' : 'new-password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? id + '-error' : undefined}
        />
        <button
          type="button"
          aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible((shown) => !shown)}
        >
          {visible ? <TbEyeOff size={19} aria-hidden="true" /> : <TbEye size={19} aria-hidden="true" />}
        </button>
      </div>
      {error && (
        <p className="account-field-error" id={id + '-error'} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Settings() {
  const action = useAction();
  const { actor } = useSession();
  const tabs = ['appearance', 'security', 'sessions'];
  if (actor.permissions.ORGANIZATION_MANAGE?.includes('ORGANIZATION')) tabs.push('workplace');
  const [tab, setTab] = useState('appearance');
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [repeat, setRepeat] = useState('');
  const [mismatch, setMismatch] = useState(false);
  return (
    <section className="directory-page account-settings" aria-label="Cài đặt tài khoản">
      <PageHeader hideTitle title="Cài đặt tài khoản" />
      <div className="account-settings-sections panel cloud-surface">
        <div className="account-tabs" role="tablist" aria-label="Cài đặt tài khoản">
          {tabs.map((value, index) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={'settings-tab-' + value}
              aria-controls={'settings-panel-' + value}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? tabs[0]
                    : event.key === 'End'
                      ? tabs[tabs.length - 1]
                      : tabs[(index + tabs.length + (event.key === 'ArrowLeft' ? -1 : 1)) % tabs.length];
                setTab(next);
                document.getElementById('settings-tab-' + next)?.focus();
              }}
            >
              {['Giao diện', 'Bảo mật', 'Phiên đăng nhập', 'Lịch và lưu trữ'][index]}
            </button>
          ))}
        </div>
        <div
          id="settings-panel-appearance"
          className="account-tab-panel"
          role="tabpanel"
          aria-labelledby="settings-tab-appearance"
          hidden={tab !== 'appearance'}
        >
          <AppearanceSettings />
        </div>
        <div
          id="settings-panel-security"
          className="account-tab-panel"
          role="tabpanel"
          aria-labelledby="settings-tab-security"
          hidden={tab !== 'security'}
        >
          <section
            id="security"
            className="account-panel account-security"
            aria-labelledby="security-title"
          >
            <div className="account-section-heading">
              <span className="account-section-icon">
                <TbShieldLock size={21} aria-hidden="true" />
              </span>
              <div>
                <h2 id="security-title">Bảo mật tài khoản</h2>
                <p>Cập nhật mật khẩu đăng nhập của bạn</p>
              </div>
            </div>
            <div className="account-security-content">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (action.busy) return;
                  if (newPassword !== repeat) {
                    setMismatch(true);
                    return;
                  }
                  void action.run(async () => {
                    await api('auth/password', 'POST', { currentPassword, newPassword });
                    window.dispatchEvent(new Event('flowpilot:session-expired'));
                    setCurrent('');
                    setNew('');
                    setRepeat('');
                    setMismatch(false);
                  }, 'Đã đổi mật khẩu và đăng xuất các phiên khác.');
                }}
              >
                <PasswordField
                  label="Mật khẩu hiện tại"
                  current
                  value={currentPassword}
                  onChange={setCurrent}
                  disabled={action.busy}
                />
                <div className="password-new-fields">
                  <PasswordField
                    label="Mật khẩu mới"
                    value={newPassword}
                    onChange={(value) => {
                      setNew(value);
                      setMismatch(false);
                    }}
                    disabled={action.busy}
                  />
                  <PasswordField
                    label="Nhập lại mật khẩu mới"
                    value={repeat}
                    onChange={(value) => {
                      setRepeat(value);
                      setMismatch(false);
                    }}
                    error={mismatch ? 'Mật khẩu xác nhận không trùng khớp.' : undefined}
                    disabled={action.busy}
                  />
                </div>
                <ErrorBox message={action.error} />
                <div className="account-password-note">
                  <TbKey size={19} aria-hidden="true" />
                  <p>
                    Mật khẩu mới cần ít nhất {NEW_PASSWORD_MIN_LENGTH} ký tự. Sau khi cập nhật, các phiên
                    đăng nhập khác sẽ được đăng xuất.
                  </p>
                </div>
                <div className="account-form-actions">
                  <button type="submit" className="button primary" disabled={action.busy}>
                    {action.busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
        <div
          className="account-tab-panel"
          role="tabpanel"
          id="settings-panel-sessions"
          aria-labelledby="settings-tab-sessions"
          hidden={tab !== 'sessions'}
        >
          <Sessions />
        </div>
        {tabs.includes('workplace') && (
          <div
            className="account-tab-panel"
            role="tabpanel"
            id="settings-panel-workplace"
            aria-labelledby="settings-tab-workplace"
            hidden={tab !== 'workplace'}
          >
            <Workplace />
          </div>
        )}
      </div>
    </section>
  );
}

