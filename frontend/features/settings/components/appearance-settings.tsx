'use client';

import { TbCheck, TbDeviceDesktop, TbMoon, TbSun } from 'react-icons/tb';
import { useTheme, type ThemePreference } from '@/features/theme/theme-provider';

const options = [
  { value: 'light', label: 'Sáng', description: 'Rõ ràng trong không gian sáng', icon: TbSun },
  { value: 'dark', label: 'Tối', description: 'Dịu hơn khi làm việc buổi tối', icon: TbMoon },
  {
    value: 'system',
    label: 'Theo hệ thống',
    description: 'Theo giao diện của thiết bị',
    icon: TbDeviceDesktop,
  },
] satisfies { value: ThemePreference; label: string; description: string; icon: typeof TbSun }[];

export function AppearanceSettings() {
  const { preference, setPreference } = useTheme();
  return (
    <section className="account-panel" aria-labelledby="appearance-title">
      <div className="account-section-heading">
        <span className="account-section-icon">
          <TbDeviceDesktop size={21} aria-hidden="true" />
        </span>
        <div>
          <h2 id="appearance-title">Giao diện</h2>
          <p>Chọn cách Apro hiển thị trong không gian làm việc</p>
        </div>
      </div>
      <div className="theme-options" role="group" aria-label="Chọn giao diện">
        {options.map(({ value, label, description, icon: Icon }) => (
          <button
            key={value}
            type="button"
            className="theme-option"
            aria-pressed={preference === value}
            onClick={() => setPreference(value)}
          >
            <span className="theme-preview" data-mode={value} aria-hidden="true">
              <span className="theme-preview-sidebar" />
              <span className="theme-preview-content">
                <i />
                <i />
                <span>
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </span>
            <span className="theme-option-label">
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
              {preference === value && <TbCheck size={17} aria-hidden="true" />}
            </span>
            <span className="theme-option-description">{description}</span>
          </button>
        ))}
      </div>
      <p className="account-helper">
        Tùy chọn được lưu trên trình duyệt này. Bạn có thể chuyển nhanh bằng nút trên thanh đầu
        trang.
      </p>
    </section>
  );
}
