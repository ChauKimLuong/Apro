'use client';
import { useState } from 'react';
import { Paper } from './paper';
import type { Template } from '../types';
import { useResource } from '@/lib/api/use-resource';
import { ErrorBox } from '@/components/shared';
import { DocumentViewport } from '@/features/documents/components/document-viewport';
export function TemplateVersions({ template }: { template: Template }) {
  const history = useResource<any[]>('forms/' + template.id + '/revisions');
  const [selected, setSelected] = useState<string>('');
  const revision = history.data?.find((r) => r.id === selected);
  return (
    <details className="form-review-history">
      <summary>Lịch sử phiên bản ({history.data?.length || 0})</summary>
      <ErrorBox message={history.error} />
      <label className="field-label">
        Xem lại phiên bản
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Chọn phiên bản</option>
          {history.data?.map((r) => (
            <option key={r.id} value={r.id}>
              Phiên bản {r.version} · {r.actor_name || 'Hệ thống'} ·{' '}
              {new Date(r.created_at).toLocaleString('vi-VN')}
            </option>
          ))}
        </select>
      </label>
      {revision && (
        <div className="preview-stage">
          <DocumentViewport>
            <Paper
              name={revision.snapshot.name}
              code={revision.snapshot.code}
              fields={revision.snapshot.fields}
              values={{}}
              printConfig={revision.snapshot.print_config}
            />
          </DocumentViewport>
        </div>
      )}
    </details>
  );
}
