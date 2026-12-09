import { DEFAULT_THEME_PREFERENCE, LIGHT_THEME_PATHS, THEME_STORAGE_KEY } from './theme-preference';

// Runs before the first paint; public landing/auth pages keep their own palette.
export const themeBootstrap = `(function(){
  var preference = '${DEFAULT_THEME_PREFERENCE}';
  try {
    var saved = localStorage.getItem('${THEME_STORAGE_KEY}');
    if (saved === 'light' || saved === 'dark' || saved === 'system') preference = saved;
  } catch {}
  var workspace = !${JSON.stringify(LIGHT_THEME_PATHS)}.includes(location.pathname);
  var dark = preference === 'dark' ||
    (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = workspace && dark ? 'dark' : 'light';
})();`;
