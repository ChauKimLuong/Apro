'use client';

import { useEffect, useRef } from 'react';
import { publicMediaUrl } from '@/config/public-media';

export default function HeroBackground() {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    const sync = () => {
      if (reduced.matches || document.hidden || !visible) {
        element.pause();
        return;
      }
      if (!element.getAttribute('src')) {
        element.src = publicMediaUrl('heroVideo');
      }
      void element.play().catch(() => {});
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      element.pause();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return (
    <div className="lp-hero-backdrop" aria-hidden="true">
      <video
        ref={video}
        muted
        loop
        playsInline
        preload="none"
        poster={publicMediaUrl('heroPoster', 1600)}
        width={1600}
        height={900}
        tabIndex={-1}
      />
    </div>
  );
}
