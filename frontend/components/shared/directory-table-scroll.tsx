'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function DirectoryTableScroll({
  children,
  label,
  stickyActions = true,
}: {
  children: ReactNode;
  label: string;
  stickyActions?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const element = container.current;
    const table = element?.querySelector('table');
    if (!element || !table) return;

    const observer = new ResizeObserver(() => {
      setOverflow(element.scrollWidth > element.clientWidth + 1);
    });
    observer.observe(element);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {overflow && <p className="directory-table-hint" id={hintId}>Cuộn ngang để xem thêm cột.</p>}
      <div
        ref={container}
        className="table-scroll directory-table-scroll"
        role={overflow ? 'region' : undefined}
        aria-label={overflow ? label : undefined}
        aria-describedby={overflow ? hintId : undefined}
        tabIndex={overflow ? 0 : undefined}
        data-sticky-actions={overflow && stickyActions ? 'true' : undefined}
      >
        {children}
      </div>
    </>
  );
}
