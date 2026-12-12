'use client';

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
  const templates = (data ?? []).filter((template) => template.id !== excludeId);
  return (
    <div className="studio-reference-templates">
      <ErrorBox message={action.error} />
      <p>
        Dùng một mẫu từ Thư viện biểu mẫu để sao chép trường và thiết lập bản in vào bản đang soạn.
      </p>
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
          title="Chưa có mẫu để tham khảo"
          description="Bạn có thể tiếp tục tự thiết kế biểu mẫu."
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
