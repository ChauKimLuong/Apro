'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { ColumnResizer } from '@/components/shared/column-resizer';
import type { Field } from '@/features/forms/types';
import type { PrintConfig } from '../types';
import { PrintConfigEditor } from './print-config-editor';
import { DocumentPaper } from './document-paper';
import { ZoomControls } from './zoom-controls';
import { DocumentViewport } from './document-viewport';
import { DocumentAppearance, DocumentInkSelect, type DocumentInkMode } from './document-appearance';

export function PrintWorkspace({
  name,
  code,
  fields,
  values,
  config,
  onChange,
}: {
  name: string;
  code: string;
  fields: Field[];
  values: Record<string, unknown>;
  config: PrintConfig;
  onChange: (config: PrintConfig) => void;
}) {
  const [inkMode, setInkMode] = useState<DocumentInkMode>('template');
  const [zoom,setZoom]=useState<number|'fit'>('fit');
  const [width, setWidth] = useState(360);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('orva:print-settings-width'));
      if (saved >= 280 && saved <= 520) setWidth(saved);
    } catch {}
  }, []);
  function saveWidth(next: number) {
    setWidth(next);
    try {
      localStorage.setItem('orva:print-settings-width', String(next));
    } catch {}
  }
  return (
    <div
      className="studio-print-workspace"
      style={{ '--studio-print-width': `${width}px` } as CSSProperties}
    >
      <aside
        id="studio-print-settings"
        className="studio-print-settings"
        aria-label="Thiết lập bản in của biểu mẫu"
      >
        <h2 className="sr-only">Thiết lập bản in</h2>
        <p>
          Áp dụng cho toàn bộ tài liệu. Các trường nhập liệu được chỉnh trong tab Thiết kế biểu mẫu.
        </p>
        <PrintConfigEditor value={config} onChange={onChange} />
      </aside>
      <ColumnResizer
        className="studio-print-resizer"
        label="Điều chỉnh độ rộng cột Thiết lập bản in"
        controls="studio-print-settings"
        direction="left"
        value={width}
        min={280}
        max={520}
        onChange={setWidth}
        onCommit={saveWidth}
        onReset={() => saveWidth(360)}
      />
      <section className="studio-print-preview" aria-label="Xem bản in A4">
        <header>
          <span>A4 · 210 × 297 mm</span>
          <div className="document-zoom"><DocumentInkSelect value={inkMode} onChange={setInkMode} /><ZoomControls zoom={zoom} setZoom={setZoom}/></div>
        </header>
        <DocumentAppearance mode={inkMode}>
          <DocumentViewport zoom={zoom}>
            <DocumentPaper
              name={name}
              code={code}
              fields={fields}
              values={values}
              printConfig={config}
            />
          </DocumentViewport>
        </DocumentAppearance>
      </section>
    </div>
  );
}
