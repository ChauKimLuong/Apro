'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export type ThemePreference = 'light' | 'dark' | 'system';
type Theme = 'light' | 'dark';
const STORAGE_KEY = 'orva:theme';
const validPreference = (value: string | null): ThemePreference =>
  value === 'light' || value === 'dark' ? value : 'system';

const ThemeContext = createContext<{
  preference: ThemePreference;
  resolvedTheme: Theme;
  setPreference: (preference: ThemePreference) => void;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [systemTheme, setSystemTheme] = useState<Theme>('light');
  const [ready, setReady] = useState(false);
  const resolvedTheme = preference === 'system' ? systemTheme : preference;

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystem = () => setSystemTheme(media.matches ? 'dark' : 'light');
    const readPreference = () => {
      try {
        setPreferenceState(validPreference(localStorage.getItem(STORAGE_KEY)));
      } catch {
        setPreferenceState('system');
      }
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) readPreference();
    };
    readPreference();
    syncSystem();
    setReady(true);
    media.addEventListener('change', syncSystem);
    window.addEventListener('storage', syncStorage);
    return () => {
      media.removeEventListener('change', syncSystem);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = ['/', '/login', '/register'].includes(path)
      ? 'light'
      : resolvedTheme;
  }, [path, ready, resolvedTheme]);

  function setPreference(next: ThemePreference) {
    setPreferenceState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* Keep working for this tab. */
    }
  }

  return (
    <ThemeContext.Provider value={{ preference, resolvedTheme, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme requires ThemeProvider');
  return context;
}
