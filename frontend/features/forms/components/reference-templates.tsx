'use client';

import { normalizeSearchText } from '@/lib/format/search-text';
import { useState } from 'react';
import { Empty, ErrorBox, Loading } from '@/components/shared';
import { loadActiveTemplate, loadActiveTemplates } from '../catalog';
import { useAction } from '@/components/shared/use-action';
import { useResource } from '@/lib/api/use-resource';
import type { Template } from '../types';

export function ReferenceTemplates({
  excludeId,
  onChoose,
}: {
  excludeId?: string;
  onChoose: (template: Template) => void;
}) {
  const { data, loading, error, reload } = useResource<Template[]>('active', loadActiveTemplates);
  const action = useAction();
  const [query,setQuery]=useState('');
  if (loading) return <Loading />;
  if (error)
    return (
      <>
        <ErrorBox message={error} />
        <button type="button" className="button" onClick={reload}>
          Thử lại
        </button>
      </>
    );
  const templates = (data ?? []).filter((template) => template.id !== excludeId &&
    normalizeSearchText(template.name+' '+template.code).includes(normalizeSearchText(query)));
  return (
    <div className="studio-reference-templates">
      <ErrorBox message={action.error} />
      <p>
        Dùng một mẫu từ Thư viện biểu mẫu để sao chép trường và thiết lập bản in vào bản đang soạn.
      </p>
      <label className="field-label">Tìm mẫu tham khảo
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm theo tên đơn…" />
      </label>
      {templates.length ? (
        <div className="studio-reference-grid">
          {templates.map((template) => (
            <button type="button" key={template.id} disabled={action.busy} onClick={() => action.run(async () => onChoose(await loadActiveTemplate(template.id)))}>
              <b>{template.name}</b>
              <span>
                {template.code} · {template.fieldCount ?? template.fields.length} thành phần
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Empty
          title={query ? 'Không tìm thấy mẫu phù hợp' : 'Chưa có mẫu để tham khảo'}
          description={query ? 'Thử tên khác hoặc xóa từ khóa.' : 'Bạn có thể tiếp tục tự thiết kế biểu mẫu.'}
        />
      )}
      <div className="modal-actions">
        <a href="/forms" className="button">
          Mở Thư viện biểu mẫu
        </a>
      </div>
    </div>
  );
}
