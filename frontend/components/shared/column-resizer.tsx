'use client';

import { useEffect, useRef, useState } from 'react';
import './column-resizer.css';

export function ColumnResizer({
  label,
  controls,
  value,
  min,
  max,
  direction = 'right',
  className = '',
  onChange,
  onCommit,
  onReset,
}: {
  label: string;
  controls: string;
  value: number;
  min: number;
  max: number;
  direction?: 'left' | 'right';
  className?: string;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  onReset: () => void;
}) {
  const drag = useRef<{ pointerId: number; x: number; start: number; current: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const sign = direction === 'left' ? 1 : -1;
  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)));

  useEffect(() => {
    if (!dragging) return;
    const cursor = document.body.style.cursor;
    const userSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.body.style.cursor = cursor;
      document.body.style.userSelect = userSelect;
    };
  }, [dragging]);

  return (
    <div
      className={`column-resizer ${className}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-controls={controls}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} pixel`}
      data-dragging={dragging}
      title="Kéo để đổi độ rộng · Phím mũi tên để điều chỉnh · Nháy đúp để đặt lại"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          start: value,
          current: value,
        };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.pointerId !== event.pointerId) return;
        current.current = clamp(current.start + sign * (event.clientX - current.x));
        onChange(current.current);
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        onCommit(drag.current.current);
        drag.current = null;
        setDragging(false);
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setDragging(false);
      }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const increment = event.shiftKey ? 48 : 16;
        const next =
          event.key === 'ArrowLeft'
            ? clamp(value - sign * increment)
            : event.key === 'ArrowRight'
              ? clamp(value + sign * increment)
              : event.key === 'Home'
                ? min
                : event.key === 'End'
                  ? max
                  : null;
        if (next === null) return;
        event.preventDefault();
        onChange(next);
        onCommit(next);
      }}
    />
  );
}
