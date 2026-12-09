'use client';

import { TbMoon, TbSun } from 'react-icons/tb';
import { useTheme } from '@/features/theme/theme-provider';

export default function ThemeToggle() {
  const { resolvedTheme, setPreference } = useTheme();
  const label =
    resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      {resolvedTheme === 'dark' ? (
        <TbSun size={21} aria-hidden="true" />
      ) : (
        <TbMoon size={21} aria-hidden="true" />
      )}
    </button>
  );
}
