'use client';

import { useSession } from '@/features/auth/hooks/use-session';
import { useTheme } from '@/features/theme/theme-provider';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import './apro-frame.css';

export function AproFrame({
  panel, title, view, recordId,
}: { panel: string; title: string; view?: string; recordId?: string }) {
  const { actor, refresh } = useSession();
  const { resolvedTheme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [parentOrigin, setParentOrigin] = useState('');
  const [height, setHeight] = useState(120);
  const origin = new URL(process.env.NEXT_PUBLIC_APRO_WORKSPACE_URL || 'http://127.0.0.1:5174').origin;
  const refreshSession = useEffectEvent(() => { void refresh(); });

  useEffect(() => setParentOrigin(window.location.origin), []);

  function sendTheme() {
    frame.current?.contentWindow?.postMessage(
      { type: 'apro-preview:theme', theme: resolvedTheme }, origin,
    );
  }

  useEffect(() => {
    frame.current?.contentWindow?.postMessage(
      { type: 'apro-preview:theme', theme: resolvedTheme }, origin,
    );
  }, [origin, resolvedTheme]);

  useEffect(() => {
    function sendViewport() {
      const element = frame.current;
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const visible = Math.min(bounds.bottom, window.innerHeight) - top;
      if (visible > 0) {
        element.contentWindow?.postMessage(
          { type: 'apro-preview:viewport', start: top - bounds.top, height: visible },
          origin,
        );
      }
    }

    function handleMessage(event: MessageEvent) {
      const element = frame.current;
      if (!element || event.origin !== origin || event.source !== element.contentWindow) return;
      if (event.data?.type === 'apro-preview:session-changed') refreshSession();
      if (event.data?.type === 'apro-preview:height') {
        const measured = event.data.height;
        if (Number.isInteger(measured) && measured > 0) {
          setHeight(measured);
          window.requestAnimationFrame(sendViewport);
        }
      }
      if (event.data?.type === 'apro-preview:navigate' && element.getBoundingClientRect().top < 0) {
        element.scrollIntoView({ block: 'start' });
      }
    }

    window.addEventListener('message', handleMessage);
    window.addEventListener('scroll', sendViewport, { passive: true, capture: true });
    window.addEventListener('resize', sendViewport);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('scroll', sendViewport, true);
      window.removeEventListener('resize', sendViewport);
    };
  }, [origin]);

  if (!parentOrigin) return <div className="apro-frame-loading" role="status">Đang tải…</div>;

  const url = new URL(origin);
  url.searchParams.set('previewPanel', panel);
  url.searchParams.set('parentOrigin', parentOrigin);
  if (actor?.assignmentId) url.searchParams.set('assignmentId', actor.assignmentId);
  if (view) url.searchParams.set('view', view);
  if (recordId) url.searchParams.set('recordId', recordId);

  return (
    <iframe
      ref={frame}
      className="apro-workspace-frame"
      src={url.toString()}
      title={title}
      style={{ height }}
      onLoad={sendTheme}
    />
  );
}
