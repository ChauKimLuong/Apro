'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './documents.css';

export function DocumentViewport({
  children,
  zoom = 'fit',
}: {
  children: ReactNode;
  zoom?: number | 'fit';
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ available: 794, width: 794, height: 1123 });
  useLayoutEffect(() => {
    const measure = () => {
      if (viewport.current && content.current)
        setSize({
          available: Math.max(1, viewport.current.clientWidth - 6),
          width: content.current.offsetWidth,
          height: content.current.offsetHeight,
        });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, []);
  const scale = zoom === 'fit' ? Math.min(1, size.available / size.width) : zoom;
  return (
    <div className="document-viewport" ref={viewport}>
      <div
        className="document-scale-frame"
        style={{ width: size.width * scale, height: size.height * scale }}
      >
        <div
          className="document-scale-content"
          ref={content}
          style={{ transform: `scale(${scale})` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
