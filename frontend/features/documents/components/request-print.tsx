'use client';

import { HelpPopover } from '@/components/shared/help-popover';
import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { ErrorBox, Loading } from '@/components/shared';
import { useResource } from '@/lib/api/use-resource';
import { loadOwnRequest, loadTask } from '@/features/requests/api';
import { useSession } from '@/features/auth/hooks/use-session';
import type { RequestItem } from '@/features/requests/types';
import { requestHref } from '@/features/requests/request-navigation';
import { DocumentPaper } from './document-paper';
import { DocumentViewport } from './document-viewport';
import { printDocument } from '../print-document';
import { DocumentAppearance, DocumentInkSelect, type DocumentInkMode } from './document-appearance';

export function RequestPrint({ id, backHref = requestHref(id) }: { id: string; backHref?: string }) {
  const { actor } = useSession();
  const load = useCallback((key: string, signal: AbortSignal) =>
    (backHref.startsWith('/inbox/') ? loadTask : loadOwnRequest)(key, actor, signal), [actor, backHref]);
  const resource = useResource<RequestItem>(id, load);
  const source = useRef<HTMLDivElement>(null);
  const [showNumber, setShowNumber] = useState(false);
  const [history, setHistory] = useState(false);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inkMode, setInkMode] = useState<DocumentInkMode>('template');
  const request = resource.data;
  if (resource.loading && request?.id !== id) return <Loading />;
  if (resource.error || !request || request.id !== id)
    return (
      <div className="no-print">
        <ErrorBox message={resource.error || 'Không tìm thấy hồ sơ yêu cầu để in.'} />
        <button className="button" onClick={resource.reload} disabled={resource.loading}>
          Thử lại
        </button>
        <Link className="button" href={backHref}>
          Quay lại đơn
        </Link>
      </div>
    );
  return (
    <section className="document-print-page">
      <div className="document-print-tools no-print">
        <Link href={backHref} className="back-link">
          ← Quay lại đơn
        </Link>
        <div className="document-print-options">
          <HelpPopover label="Cách in A4 và lưu PDF">Bố cục A4 theo phiên bản mẫu của hồ sơ. Kiểm tra ngắt trang trong hộp in và chọn “Lưu dưới dạng PDF” để tải tệp.</HelpPopover>
          <details className="print-more"><summary>Tùy chọn in</summary>
          {request.request_code && (
            <label className="checkbox-label">
              <input type="checkbox" checked={showNumber} onChange={e => setShowNumber(e.target.checked)} />
              In số tham chiếu
            </label>
          )}
          <DocumentInkSelect value={inkMode} onChange={setInkMode} />
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={history}
              onChange={(e) => setHistory(e.target.checked)}
            />
            Kèm phụ lục lịch sử xử lý
          </label>
          </details>
          <label className="document-zoom">
            Thu phóng
            <select
              value={zoom}
              onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
            >
              <option value="fit">Vừa khung</option>
              <option value="0.75">75%</option>
              <option value="1">100%</option>
              <option value="1.25">125%</option>
            </select>
          </label>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={async () => {
              if (!source.current) return;
              setBusy(true);
              setError('');
              try {
                await printDocument(source.current);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Không mở được bản in.');
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Đang chuẩn bị…' : 'In / Lưu PDF'}
          </button>
        </div>
      </div>
      {error && (
        <div className="no-print">
          <ErrorBox message={error} />
        </div>
      )}
      <div ref={source}>
        <DocumentAppearance mode={inkMode}>
          <DocumentViewport zoom={zoom}>
            <DocumentPaper
              name={request.form_name}
              code={request.form_code}
              fields={request.fields}
              values={request.form_data}
              request={request}
              showNumber={showNumber}
              includeHistory={history}
            />
          </DocumentViewport>
        </DocumentAppearance>
      </div>
    </section>
  );
}
