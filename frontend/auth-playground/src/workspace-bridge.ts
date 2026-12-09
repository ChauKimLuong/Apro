export function getPreviewParentOrigin() {
  const parent = new URLSearchParams(window.location.search).get('parentOrigin');
  if (!parent || window.parent === window) return undefined;

  try {
    const url = new URL(parent);
    if (
      url.origin === parent &&
      url.hostname === window.location.hostname &&
      url.protocol === window.location.protocol
    ) {
      return url.origin;
    }
  } catch {
    return undefined;
  }
}

export function mountWorkspaceBridge(root: HTMLElement) {
  const parentOrigin = getPreviewParentOrigin();
  if (!parentOrigin) return;

  const html = document.documentElement;
  html.dataset.aproEmbedded = 'true';

  const observer = new ResizeObserver(() => {
    const height = Math.ceil(root.getBoundingClientRect().height);
    if (height > 0) {
      window.parent.postMessage({ type: 'apro-preview:height', height }, parentOrigin);
    }
  });
  observer.observe(root);

  window.addEventListener('message', (event) => {
    if (event.origin !== parentOrigin || event.source !== window.parent) return;
    if (event.data?.type === 'apro-preview:theme') {
      html.dataset.aproTheme = event.data.theme === 'dark' ? 'dark' : 'light';
    }
    if (event.data?.type === 'apro-preview:viewport') {
      const { start, height } = event.data;
      if (!Number.isFinite(start) || !Number.isFinite(height) || height <= 0) return;
      html.style.setProperty('--apro-visible-start', `${start}px`);
      html.style.setProperty('--apro-visible-height', `${height}px`);
    }
  });
}
