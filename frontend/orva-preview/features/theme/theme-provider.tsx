'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {
  DEFAULT_THEME_PREFERENCE,
  LIGHT_THEME_PATHS,
  readThemePreference,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from './theme-preference';

export type { ThemePreference } from './theme-preference';
type Theme = 'light' | 'dark';

const ThemeContext = createContext<{
  preference: ThemePreference;
  resolvedTheme: Theme;
  setPreference: (preference: ThemePreference) => void;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const [systemTheme, setSystemTheme] = useState<Theme>('light');
  const [ready, setReady] = useState(false);
  const resolvedTheme = preference === 'system' ? systemTheme : preference;

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystem = () => setSystemTheme(media.matches ? 'dark' : 'light');
    const readPreference = () => {
      try {
        setPreferenceState(readThemePreference(localStorage.getItem(THEME_STORAGE_KEY)));
      } catch {
        setPreferenceState(DEFAULT_THEME_PREFERENCE);
      }
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) readPreference();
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
    document.documentElement.dataset.theme = LIGHT_THEME_PATHS.includes(path)
      ? 'light'
      : resolvedTheme;
  }, [path, ready, resolvedTheme]);

  function setPreference(next: ThemePreference) {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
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
