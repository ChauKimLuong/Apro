import type { RequestDraftField, RequestDraftValue, RequestDraftResponse } from './api';

function formatValue(field: RequestDraftField, value: RequestDraftValue | undefined) {
  if (value === undefined || (typeof value === 'string' && value.trim() === '')) return '—';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (field.type === 'DATE' && typeof value === 'string') return value.split('-').reverse().join('/');
  return value;
}

export function RequestSnapshotValues({ formData: { template, values, computed } }: {
  formData: RequestDraftResponse['request']['formData'];
}) {
  return (
    <>
      <h3>Nội dung đã gửi</h3>
      <dl className="profile-details submitted-request-values">
        {template.fields.map((field) => (
          <div key={field.id}>
            <dt>{field.label}</dt>
            <dd>{formatValue(field, Object.hasOwn(values, field.key) ? values[field.key] : undefined)}</dd>
          </div>
        ))}
        {computed && <div><dt>Số ngày nghỉ</dt><dd>{computed.leaveDays} ngày</dd></div>}
      </dl>
    </>
  );
}
