'use client';

import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ColumnResizer } from '@/components/shared/column-resizer';

type Panel = 'components' | 'properties';
const defaults = { components: 244, properties: 244 };
const minimums = { components: 200, properties: 244 };
const storageKey = (panel: Panel) => `orva:form-column-width:${panel}`;

export function FormBuilderLayout({
  componentsOpen,
  propertiesOpen,
  children,
}: {
  componentsOpen: boolean;
  propertiesOpen: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(1200);
  const [widths, setWidths] = useState(defaults);
  const latest = useRef(defaults);
  const handleSpace = (Number(componentsOpen) + Number(propertiesOpen)) * 8;
  const budget = available - 320 - handleSpace;
  const stacked = budget < (componentsOpen ? 200 : 0) + (propertiesOpen ? 244 : 0);
  const components = componentsOpen
    ? Math.min(widths.components, Math.max(200, budget - (propertiesOpen ? 244 : 0)))
    : 0;
  const properties = propertiesOpen
    ? Math.min(widths.properties, Math.max(244, budget - components))
    : 0;
  const maxComponents = Math.max(200, Math.min(420, budget - properties));
  const maxProperties = Math.max(244, Math.min(420, budget - components));

  useEffect(() => {
    const next = { ...defaults };
    for (const panel of ['components', 'properties'] as const) {
      try {
        const saved = Number(localStorage.getItem(storageKey(panel)));
        if (Number.isFinite(saved) && saved >= minimums[panel] && saved <= 420) next[panel] = saved;
      } catch {}
    }
    latest.current = next;
    setWidths(next);
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  function resize(panel: Panel, next: number, persist = false) {
    const max = panel === 'components' ? maxComponents : maxProperties;
    const bounded = Math.round(Math.min(max, Math.max(minimums[panel], next)));
    latest.current = { ...latest.current, [panel]: bounded };
    setWidths(latest.current);
    if (persist) {
      try {
        localStorage.setItem(storageKey(panel), String(bounded));
      } catch {}
    }
  }

  const panels = Children.toArray(children);
  return (
    <div
      ref={root}
      className="builder-layout"
      data-stacked={stacked}
      style={
        {
          '--studio-components-width': `${components}px`,
          '--studio-properties-width': `${properties}px`,
          '--studio-components-handle': componentsOpen ? '8px' : '0px',
          '--studio-properties-handle': propertiesOpen ? '8px' : '0px',
        } as CSSProperties
      }
    >
      {panels[0]}
      {componentsOpen && !stacked && (
        <ColumnResizer
          className="studio-components-resizer"
          direction="left"
          label="Điều chỉnh độ rộng cột Thành phần"
          controls="studio-components"
          value={components}
          min={200}
          max={maxComponents}
          onChange={(next) => resize('components', next)}
          onCommit={(next) => resize('components', next, true)}
          onReset={() => resize('components', defaults.components, true)}
        />
      )}
      {panels[1]}
      {propertiesOpen && !stacked && (
        <ColumnResizer
          className="studio-properties-resizer"
          label="Điều chỉnh độ rộng cột Thuộc tính"
          controls="studio-properties"
          value={properties}
          min={244}
          max={maxProperties}
          onChange={(next) => resize('properties', next)}
          onCommit={(next) => resize('properties', next, true)}
          onReset={() => resize('properties', defaults.properties, true)}
        />
      )}
      {panels[2]}
    </div>
  );
}
