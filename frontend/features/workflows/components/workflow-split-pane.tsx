'use client';

import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { ColumnResizer } from '@/components/shared/column-resizer';

type Mode = 'flow' | 'list';
const defaults = { flow: 340, list: 360 };
const storageKey = (mode: Mode) => `orva:workflow-column-width:${mode}`;

export function WorkflowSplitPane({
  mode,
  inspectorOpen,
  children,
}: {
  mode: Mode;
  inspectorOpen: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState(defaults);
  const [available, setAvailable] = useState(1000);
  const latest = useRef(defaults);
  const enabled = mode === 'list' || inspectorOpen;
  const min = 320;
  const max = Math.max(min, Math.min(720, available - 328));
  const width = Math.round(Math.min(max, Math.max(min, widths[mode])));

  useEffect(() => {
    const next = { ...defaults };
    for (const item of ['flow', 'list'] as const) {
      try {
        const saved = Number(localStorage.getItem(storageKey(item)));
        if (Number.isFinite(saved) && saved >= 280 && saved <= 720)
          next[item] = Math.max(320, saved);
      } catch {}
    }
    latest.current = next;
    setWidths(next);
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  function resize(next: number, persist = false) {
    const bounded = Math.round(Math.min(max, Math.max(min, next)));
    latest.current = { ...latest.current, [mode]: bounded };
    setWidths(latest.current);
    if (persist) {
      try {
        localStorage.setItem(storageKey(mode), String(bounded));
      } catch {}
    }
  }

  const panels = Children.toArray(children);
  return (
    <div
      ref={root}
      className={`workflow-editor-layout ${mode === 'flow' ? 'workflow-visual-layout' : 'workflow-list-layout'}`}
      style={{ '--wf-inspector-width': `${width}px` } as CSSProperties}
    >
      {panels[0]}
      {enabled && (
        <ColumnResizer
          className="wf-column-resizer"
          label="Điều chỉnh độ rộng hai cột"
          controls="wf-config-panel"
          value={width}
          min={min}
          max={max}
          onChange={(next) => resize(next)}
          onCommit={(next) => resize(next, true)}
          onReset={() => resize(defaults[mode], true)}
        />
      )}
      {panels[1]}
    </div>
  );
}
