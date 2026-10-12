const STORAGE_KEY = 'orva:theme';

// Runs before the first paint; public landing/auth pages keep their own palette.
export const themeBootstrap = `(function(){try{var p=localStorage.getItem('${STORAGE_KEY}');var w=!['/','/login','/register'].includes(location.pathname);var d=p==='dark'||(p!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=w&&d?'dark':'light';}catch(e){document.documentElement.dataset.theme=!['/','/login','/register'].includes(location.pathname)&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}})();`;
