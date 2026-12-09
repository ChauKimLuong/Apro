export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'apro:theme';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light';
export const LIGHT_THEME_PATHS = ['/', '/login', '/register'];

export function readThemePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : DEFAULT_THEME_PREFERENCE;
}
