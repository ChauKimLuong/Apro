import { useState } from 'react';
import { downloadRequestFile, type RequestAttachment } from './api';

export type AttachmentDownload = { path: string; actorAssignmentId: string };

export function AttachmentList({ attachments, download, onRemove, busy }: {
  attachments?: RequestAttachment[];
  download?: AttachmentDownload;
  onRemove?: (id: string) => Promise<void>;
  busy?: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string>();
  if (!attachments?.length) return null;

  async function open(file: RequestAttachment) {
    if (!download) return;
    setDownloading(true);
    setError(undefined);
    try {
      await downloadRequestFile(download.path, file, download.actorAssignmentId);
    } catch {
      setError('Không tải được tệp đính kèm. Vui lòng thử lại.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="request-attachment-list" aria-label="Tệp đính kèm">
      <h3>Tệp đính kèm</h3>
      {error && <p role="alert" className="field-error">{error}</p>}
      <ul>
        {attachments.map((file) => (
          <li key={file.id}>
            <span>{file.fileName} <small>· {formatAttachmentSize(file.sizeBytes)}</small></span>
            <div className="request-attachment-actions">
              {download && (
                <button type="button" className="secondary" disabled={busy || downloading}
                  aria-label={'Tải tệp ' + file.fileName} onClick={() => void open(file)}>Tải xuống</button>
              )}
              {onRemove && (
                <button type="button" className="secondary" disabled={busy}
                  aria-label={'Gỡ tệp ' + file.fileName} onClick={() => void onRemove(file.id)}>Gỡ</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function formatAttachmentSize(bytes: number) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(bytes / 1024) + ' KiB';
}
