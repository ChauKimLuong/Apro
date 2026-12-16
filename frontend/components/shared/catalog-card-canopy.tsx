import type { ReactNode } from 'react';
import { Badge } from '@/components/shared';
import { statusLabels } from '@/lib/format/labels';
import './catalog-card.css';

export function CatalogCardCanopy({
  code,
  version,
  status,
  statusLabel,
  children,
}: {
  code: string;
  version?: number | null;
  status?: string;
  statusLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="catalog-card-canopy">
      <div className="catalog-card-identifiers" title={status ? (statusLabel ?? statusLabels[status] ?? status) : code}>
        {status && <Badge status={status} label={statusLabel} />}
        <span className="catalog-card-code">{statusLabel ?? (status && statusLabels[status]) ?? 'Biểu mẫu'}</span>
        {version != null && (
          <small>
            <span className="sr-only">Phiên bản </span>
            <span aria-hidden="true">v</span>{version}
          </small>
        )}
      </div>
      <svg className="catalog-card-cloud catalog-card-cloud-back" viewBox="0 0 180 72" fill="currentColor" aria-hidden="true">
        <path d="M18 72h152c10 0 16-8 14-18-2-9-11-15-20-14-4-16-20-26-36-23-8-12-24-17-38-11-11 5-18 15-19 26-10-2-20 4-24 14-9 0-17 6-19 15-1 5 3 11 10 11Z" />
      </svg>
      {children}
      <svg className="catalog-card-cloud catalog-card-cloud-mid" viewBox="0 0 320 48" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
        <path d="M0 48V28c14-10 34-10 48 0 12-14 36-16 52-4 14-12 38-10 50 4 16-14 42-14 58 0 14-12 38-12 52 2 14-10 38-10 60 2v16H0Z" />
      </svg>
      <svg className="catalog-card-cloud catalog-card-cloud-front" viewBox="0 0 320 32" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
        <path d="M0 32V18c18-11 40-11 58 0 16-13 42-14 60-1 18-12 44-11 60 2 18-13 46-13 64 0 18-11 44-11 78 2v11H0Z" />
      </svg>
    </div>
  );
}
