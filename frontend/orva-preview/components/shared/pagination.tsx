'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import './pagination.css';

export interface PaginationProps {
  totalPages: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  className?: string;
}

type SlotValue = number | '';

function getPageWindow(current: number, total: number): SlotValue[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '', total];
  if (current >= total - 3) return [1, '', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '', current - 1, current, current + 1, '', total];
}

function PageSlot({
  value,
  active,
  back,
  onSelect,
}: {
  value: SlotValue;
  active: boolean;
  back: boolean;
  onSelect: (page: number) => void;
}) {
  const [animation, setAnimation] = useState({
    current: value,
    previous: null as SlotValue | null,
    sequence: 0,
  });

  // Keep the timeout independent of the displayed value so it survives the next render.
  useEffect(() => {
    setAnimation((state) =>
      state.current === value
        ? state
        : {
            current: value,
            previous: state.current,
            sequence: state.sequence + 1,
          },
    );
    const timer = window.setTimeout(
      () => setAnimation((state) => ({ ...state, previous: null })),
      400,
    );
    return () => window.clearTimeout(timer);
  }, [value]);

  const text = (slot: SlotValue) => (slot === '' ? '…' : String(slot));
  const content = (
    <>
      {animation.previous !== null && (
        <span key={`out-${animation.sequence}`} className="is-out" aria-hidden="true">
          {text(animation.previous)}
        </span>
      )}
      <span
        key={`in-${animation.sequence}`}
        className={animation.previous !== null ? 'is-in' : undefined}
      >
        {text(animation.current)}
      </span>
    </>
  );

  if (value === '')
    return (
      <span className={`pg-n is-dots ${back ? 'is-back' : ''}`} aria-hidden="true">
        {content}
      </span>
    );

  return (
    <button
      type="button"
      className={`pg-n ${back ? 'is-back' : ''}`}
      aria-current={active ? 'page' : undefined}
      aria-label={`Trang ${value}`}
      onClick={() => onSelect(value)}
    >
      {content}
    </button>
  );
}

export function Pagination({
  totalPages,
  currentPage,
  onPageChange,
  className = '',
}: PaginationProps) {
  const total = Number.isFinite(totalPages) ? Math.max(0, Math.floor(totalPages)) : 0;
  const current = Number.isFinite(currentPage)
    ? Math.max(1, Math.min(total || 1, Math.floor(currentPage)))
    : 1;
  const [direction, setDirection] = useState({ page: current, back: false });
  if (direction.page !== current) setDirection({ page: current, back: current < direction.page });
  const pages = getPageWindow(current, total);
  const activeIndex = pages.indexOf(current);
  const go = (page: number) => {
    const next = Math.max(1, Math.min(total, page));
    if (next !== current) onPageChange(next);
  };

  if (total <= 1) return null;

  return (
    <nav className={`pg-nav ${className}`} aria-label="Phân trang">
      <button
        type="button"
        className="pg-ar"
        aria-label="Trang trước"
        disabled={current <= 1}
        onClick={() => go(current - 1)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </svg>
      </button>
      <div className="pg-sl" style={{ '--cols': pages.length } as CSSProperties}>
        <span
          className="pg-pill"
          style={{ '--index': Math.max(0, activeIndex) } as CSSProperties}
          aria-hidden="true"
        >
          <span key={current} className="pg-pill-fill" />
        </span>
        {pages.map((value, index) => (
          <PageSlot
            key={index}
            value={value}
            active={value === current}
            back={direction.back}
            onSelect={go}
          />
        ))}
      </div>
      <button
        type="button"
        className="pg-ar"
        aria-label="Trang sau"
        disabled={current >= total}
        onClick={() => go(current + 1)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </button>
    </nav>
  );
}
