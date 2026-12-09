'use client';

import { createContext, useContext, type ReactNode } from 'react';

export type DocumentInkMode = 'template' | 'color' | 'economy';
const InkContext = createContext<DocumentInkMode>('template');

export function DocumentAppearance({
  mode,
  children,
}: {
  mode: DocumentInkMode;
  children: ReactNode;
}) {
  return <InkContext.Provider value={mode}>{children}</InkContext.Provider>;
}

export function useDocumentEconomy(defaultValue: boolean) {
  const mode = useContext(InkContext);
  return mode === 'template' ? defaultValue : mode === 'economy';
}

export function DocumentInkSelect({
  value,
  onChange,
}: {
  value: DocumentInkMode;
  onChange: (mode: DocumentInkMode) => void;
}) {
  return (
    <label className="document-ink-select">
      Chế độ in
      <select value={value} onChange={(event) => onChange(event.target.value as DocumentInkMode)}>
        <option value="template">Theo mẫu</option>
        <option value="color">Có màu</option>
        <option value="economy">Đen trắng</option>
      </select>
    </label>
  );
}
