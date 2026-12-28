'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { TbMinus, TbPlus } from 'react-icons/tb';

export function FormBuilderCanvas({
  zoom,
  onZoomChange,
  children,
}: {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  children: ReactNode;
}) {
  const canvas = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      if (width > 0) {
        const margin = width < 640 ? 28 : 48;
        element.style.setProperty('--studio-sheet-width', `${Math.min(840, width - margin)}px`);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="studio-canvas-frame" style={{ '--studio-zoom': zoom / 100 } as CSSProperties}>
      <section ref={canvas} tabIndex={0} className="builder-canvas" aria-label="Trang thiết kế">
        {children}
      </section>
      <div className="studio-canvas-zoom" role="group" aria-label="Thu phóng biểu mẫu">
        <button
          type="button"
          className="icon-button"
          title="Thu nhỏ biểu mẫu"
          aria-label="Thu nhỏ biểu mẫu"
          disabled={zoom <= 50}
          onClick={() => onZoomChange(zoom - 10)}
        >
          <TbMinus size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="studio-zoom-level"
          title="Trở về 100%"
          aria-label={`Mức thu phóng ${zoom}%, trở về 100%`}
          onClick={() => onZoomChange(100)}
        >
          {zoom}%
        </button>
        <button
          type="button"
          className="icon-button"
          title="Phóng to biểu mẫu"
          aria-label="Phóng to biểu mẫu"
          disabled={zoom >= 150}
          onClick={() => onZoomChange(zoom + 10)}
        >
          <TbPlus size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
