'use client';
import { useState } from 'react';
import { Paper } from './paper';
import type { Template } from '../types';
import { api } from '@/lib/api/client';
import { toField } from '../catalog';
import { useResource } from '@/lib/api/use-resource';
import { ErrorBox } from '@/components/shared';
import { DocumentViewport } from '@/features/documents/components/document-viewport';
async function loadRevisions(id: string, signal: AbortSignal) {
  const { data } = await api<{ data: { revisions: { version: number; createdAt: string }[] } }>(
    'form-templates/manage/' + id + '/revisions', 'GET', undefined, { signal },
  );
  return data.revisions;
}

async function loadRevision(path: string, signal: AbortSignal) {
  const { data } = await api<{ data: { name: string; fields: Parameters<typeof toField>[0][] } }>(
    path, 'GET', undefined, { signal },
  );
  return { name: data.name, fields: data.fields.map(toField) };
}

export function TemplateVersions({ template }: { template: Template }) {
  const history = useResource(template.id, loadRevisions);
  const [selected, setSelected] = useState<string>('');
  const revision = useResource(selected ? 'form-templates/manage/' + template.id + '/revisions/' + selected : null, loadRevision);
  return (
    <details className="form-review-history">
      <summary>Lịch sử phiên bản ({history.data?.length || 0})</summary>
      <ErrorBox message={history.error || revision.error} />
      <label className="field-label">
        Xem lại phiên bản
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Chọn phiên bản</option>
          {history.data?.map((r) => (
            <option key={r.version} value={r.version}>
              Phiên bản {r.version} · {new Date(r.createdAt).toLocaleString('vi-VN')}
            </option>
          ))}
        </select>
      </label>
      {revision.data && (
        <div className="preview-stage">
          <DocumentViewport>
            <Paper
              name={revision.data.name}
              code={template.code}
              fields={revision.data.fields}
              values={{}}
            />
          </DocumentViewport>
        </div>
      )}
    </details>
  );
}
