import type { Template } from '../types';
import { TemplateVersions } from './template-versions';

const eventLabels: Record<string, string> = {
  CREATED: 'Tạo mẫu', UPDATED: 'Chỉnh sửa', SUBMITTED: 'Gửi thẩm định',
  APPROVED: 'Duyệt mẫu', RETURNED: 'Trả bổ sung', STATUS_CHANGED: 'Đổi trạng thái',
};

export function TemplateHistory({ template }: { template: Template }) {
  return (
    <section className="form-library-preview-history" aria-label="Lịch sử biểu mẫu">
      <TemplateVersions template={template} />
      {!!template.review_events?.length && (
        <div className="form-review-history">
          <h3>Lịch sử mẫu đơn</h3>
          <ol>
            {template.review_events.map((event) => (
              <li key={event.id}>
                <b>{eventLabels[event.event_type] || event.event_type}</b>
                {' · '}{event.actor_name}{' · '}{new Date(event.occurred_at).toLocaleString('vi-VN')}
                {event.comment && <p>{event.comment}</p>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
