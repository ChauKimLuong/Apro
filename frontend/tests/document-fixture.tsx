import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DocumentPreview } from '../features/documents/components/document-preview';
import { DocumentPaper } from '../features/documents/components/document-paper';
import { deliveryFields } from './document-test-presets';
import { resolvePrintConfig, type PrintConfig } from '../features/documents/types';
import {
  DocumentAppearance,
  type DocumentInkMode,
} from '../features/documents/components/document-appearance';
import '../app/globals.css';
import { printDocument } from '../features/documents/print-document';

// Browser fixture exercises the production renderer and preview without an authenticated account.
export function SampleDocument({
  layout = 'delivery',
  count = 3,
  decoration = 'none',
  economy = false,
  inkMode,
}: {
  layout?: 'formal' | 'business' | 'delivery';
  count?: number;
  decoration?: PrintConfig['decoration'];
  economy?: boolean;
  inkMode?: DocumentInkMode;
}) {
  const content = (
    <DocumentPaper
      name="Phiếu giao nhận hàng hóa"
      code="PGN-01"
      fields={deliveryFields()}
      printConfig={resolvePrintConfig({
        layout,
        organization: 'CÔNG TY THƯƠNG MẠI AN VIỆT',
        contact: 'Bộ phận kho vận\nPhòng giao nhận',
        accent: 'terracotta',
        decoration,
        economy,
        signatures: ['Người lập phiếu', 'Người giao hàng', 'Người nhận hàng'],
        footer: 'Vui lòng kiểm tra số lượng và tình trạng hàng hóa trước khi ký nhận.',
      })}
      context={{
        code: 'PGN-2026-00128',
        date: '2026-11-30',
        status: 'APPROVED',
        requester: 'Nguyễn Minh Anh',
        unit: 'Phòng kho vận',
        position: 'Nhân viên kho',
        templateVersion: 1,
      }}
      values={{
        deliveryTo: 'Trần Hoàng Nam',
        deliveryFrom: 'Kho trung tâm',
        deliveryAddress: 'Kho hàng phía Nam · Khu công nghiệp Tân Bình',
        orderNumber: 'DH-00128',
        deliveryDate: '2026-11-30',
        items: Array.from({ length: count }, (_, i) => ({
          itemCode: `HH-${String(i + 1).padStart(3, '0')}`,
          description:
            i % 3 === 0
              ? 'Bộ thiết bị văn phòng đóng gói theo kiện, kiểm tra đầy đủ phụ kiện trước khi bàn giao.'
              : 'Thiết bị văn phòng',
          quantity: i + 1,
          unit: 'Bộ',
        })),
        driverNotes: 'Liên hệ người nhận trước khi giao.\nBảo quản hàng khô ráo.',
        warehouseNotes: 'Kiểm đếm và đối chiếu mã hàng theo phiếu.',
      }}
    />
  );
  return inkMode ? <DocumentAppearance mode={inkMode}>{content}</DocumentAppearance> : content;
}
function Fixture() {
  const [open, setOpen] = useState(true);
  const params = new URLSearchParams(location.search);
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('testprint')) return;
    const observer = new MutationObserver(() => {
      const frame = document.querySelector('iframe');
      if (frame?.contentWindow)
        frame.contentWindow.print = () => {
          const target = frame.contentDocument!;
          const report = {
            papers: target.querySelectorAll('.print-document').length,
            toolbar: !!target.querySelector('.document-preview-toolbar'),
            title: target.title,
            tableRows: target.querySelectorAll('.document-table tbody tr').length,
            hasStyles: !!target.querySelector('link[rel="stylesheet"]'),
          };
          document.body.dataset.printReport = JSON.stringify(report);
          frame.contentWindow!.dispatchEvent(new Event('afterprint'));
        };
    });
    observer.observe(document.body, { childList: true });
    const timer = setTimeout(() => {
      const source = document.querySelector<HTMLElement>('.document-preview-stage');
      if (source) void printDocument(source);
    }, 200);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);
  const layout =
    params.get('layout') === 'formal'
      ? 'formal'
      : params.get('layout') === 'business'
        ? 'business'
        : 'delivery';
  const content = (
    <SampleDocument
      layout={layout}
      count={params.get('long') ? 45 : 3}
      decoration={(params.get('decoration') || 'none') as PrintConfig['decoration']}
      economy={params.has('economy')}
    />
  );
  return params.has('paper') ? (
    content
  ) : open ? (
    <DocumentPreview
      title="Xem trước · Phiếu giao nhận"
      onClose={() => setOpen(false)}
      views={[{ id: 'paper', label: 'Bản in A4', printable: true, content }]}
      footer={
        <button className="button" onClick={() => setOpen(false)}>
          Tiếp tục chỉnh sửa
        </button>
      }
    />
  ) : (
    <button onClick={() => setOpen(true)}>Xem trước</button>
  );
}
if (typeof document !== 'undefined')
  createRoot(document.getElementById('root')!).render(<Fixture />);
