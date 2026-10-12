'use client';

import { useRef, useState, type ReactNode } from 'react';
import { TbFileDescription, TbPrinter } from 'react-icons/tb';
import { Modal } from '@/components/shared';
import './document-preview.css';
import { DocumentViewport } from './document-viewport';
import { printDocument } from '../print-document';
import { DocumentAppearance, DocumentInkSelect, type DocumentInkMode } from './document-appearance';

type PreviewView = {
  id: string;
  label: string;
  content: ReactNode;
  printable?: boolean;
};

export function DocumentPreview({
  title,
  onClose,
  views,
  footer,
  initialView,
  sidebar,
}: {
  title: string;
  onClose: () => void;
  views: [PreviewView, ...PreviewView[]];
  footer: ReactNode;
  initialView?: string;
  sidebar?: ReactNode;
}) {
  const [activeId, setActiveId] = useState(initialView ?? views[0].id);
  const activeView = views.find((view) => view.id === activeId) ?? views[0];
  const source = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');
  const [inkMode, setInkMode] = useState<DocumentInkMode>('template');

  return (
    <Modal title={title} wide onClose={onClose}>
      <div className="document-preview-toolbar no-print">
        {views.length > 1 ? (
          <div className="document-preview-modes" role="group" aria-label="Chế độ xem trước">
            {views.map((view) => (
              <button
                key={view.id}
                type="button"
                aria-pressed={view.id === activeView.id}
                onClick={() => setActiveId(view.id)}
              >
                {view.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="document-preview-label">
            <TbFileDescription size={18} aria-hidden="true" /> {activeView.label}
          </span>
        )}
        {views.some((view) => view.printable) && (
          <div className="document-zoom">
            {activeView.printable && (
              <>
                <DocumentInkSelect value={inkMode} onChange={setInkMode} />
                <span className="document-zoom-buttons">
                  <button
                    type="button"
                    className="button"
                    aria-pressed={zoom === 'fit'}
                    onClick={() => setZoom('fit')}
                  >
                    Vừa khung
                  </button>
                  <button
                    type="button"
                    className="button"
                    aria-label="Thu nhỏ tài liệu"
                    onClick={() =>
                      setZoom(Math.max(0.25, (typeof zoom === 'number' ? zoom : 0.75) - 0.1))
                    }
                  >
                    −
                  </button>
                  <span>{zoom === 'fit' ? 'A4' : `${Math.round(zoom * 100)}%`}</span>
                  <button
                    type="button"
                    className="button"
                    aria-label="Phóng to tài liệu"
                    onClick={() =>
                      setZoom(Math.min(1.5, (typeof zoom === 'number' ? zoom : 0.75) + 0.1))
                    }
                  >
                    +
                  </button>
                </span>
              </>
            )}
            <button
              type="button"
              className="button document-preview-print"
              disabled={!activeView.printable || printing}
              onClick={async () => {
                if (!source.current) return;
                setPrinting(true);
                setPrintError('');
                try {
                  await printDocument(source.current);
                } catch (error) {
                  setPrintError(error instanceof Error ? error.message : 'Không mở được bản in.');
                } finally {
                  setPrinting(false);
                }
              }}
            >
              <TbPrinter size={17} aria-hidden="true" />{' '}
              {printing ? 'Đang chuẩn bị…' : 'In / Lưu PDF'}
            </button>
          </div>
        )}
      </div>
      <div className={'document-preview-body' + (sidebar ? ' has-sidebar' : '')}>
        <div
          ref={source}
          key={activeView.id}
          className={`document-preview-stage ${activeView.printable ? 'preview-stage' : 'no-print'}`}
        >
          {activeView.printable ? (
            <DocumentAppearance mode={inkMode}>
              <DocumentViewport zoom={zoom}>{activeView.content}</DocumentViewport>
            </DocumentAppearance>
          ) : (
            activeView.content
          )}
        </div>
        {sidebar && (
          <aside className="document-preview-sidebar" aria-label="Thẩm định biểu mẫu">
            {sidebar}
          </aside>
        )}
      </div>
      <footer className="document-preview-footer no-print">
        {printError && (
          <p role="alert" className="document-preview-print-error">
            {printError}
          </p>
        )}
        {footer}
      </footer>
    </Modal>
  );
}
