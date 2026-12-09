'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { publicMediaUrl, type PublicMedia } from '@/config/public-media';

export const problemPhotos = [
  'scatteredForms',
  'waitingApproval',
  'processingHistory',
] as const;

export default function LandingPhoto({
  file,
  alt,
  fallback,
  position = 'center',
}: {
  file: PublicMedia;
  alt: string;
  fallback: ReactNode;
  position?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const src = publicMediaUrl(file, 960);
  useEffect(() => {
    const sync = () => {
      const current = image.current;
      if (!current) return;
      setLoaded(current.complete && current.naturalWidth > 0);
    };
    const retry = () => {
      const current = image.current;
      if (!current || document.hidden) return;
      if (current.complete && current.naturalWidth === 0)
        current.src = src + '?retry=' + Date.now();
      else sync();
    };
    sync();
    window.addEventListener('focus', retry);
    window.addEventListener('pageshow', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('focus', retry);
      window.removeEventListener('pageshow', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [src]);
  return (
    <div className={`lp-photo ${loaded ? 'is-loaded' : ''}`}>
      <div className="lp-photo-fallback">{fallback}</div>
      <img
        ref={image}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ objectPosition: position }}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
      />
    </div>
  );
}
