'use client';
import './account-tools.css';
import { useState } from 'react';
import { DatePicker } from '@/components/shared/date-picker';
import { useSession } from '@/features/auth/hooks/use-session';
import { useResource } from '@/lib/api/use-resource';
import { api } from '@/lib/api/client';
import { useAction } from '@/components/shared/use-action';
import { ErrorBox } from '@/components/shared';
export type Policy = {
  holidays: string[];
  makeup: string[];
  business: boolean;
  start: number;
  end: number;
  quota: number;
  retention: number;
};
export function Workplace() {
  const { actor } = useSession();
  return actor.permissions.ORGANIZATION_MANAGE?.includes('ORGANIZATION') ? <Editor /> : null;
}
function fileSize(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return bytes.toLocaleString('vi-VN', {maximumFractionDigits: 2}) + ' ' + units[i];
}

function Editor() {
  const usage =
    useResource<{ id: string; name: string; files: number; bytes: number; savedBytes: number; review: number }[]>(
      'profile/storage',
    );
  const info = useResource<Policy>('profile/calendar'),
    action = useAction(),
    p = info.data;
  const [calendar, setCalendar] = useState<Pick<Policy, 'holidays' | 'makeup'> | null>(null);
  const [dateError, setDateError] = useState('');
  const [hours, setHours] = useState('');
  if (!p) return <ErrorBox message={info.error} />;
  const days = calendar ?? p;
  return (
    <section className="policy-editor">
      <h2>Lịch làm việc và lưu trữ</h2>
      <form
        className="policy-fields"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (hours) return;
          void action.run(async () => {
            await api('profile/calendar', 'PATCH', {
              holidays: days.holidays,
              makeup: days.makeup,
              business: data.has('business'),
              start: Number(data.get('start')),
              end: Number(data.get('end')),
              quota: Number(data.get('quota')),
              retention: Number(data.get('retention')),
            });
            info.reload();
            usage.reload();
          }, 'Đã cập nhật chính sách cho các đơn và bước mới.');
        }}
      >
        <p className="helper">
          Làm việc từ thứ Hai đến thứ Sáu. Chọn ngày ngoại lệ bên dưới. Bấm vào ngày đã chọn để bỏ.
        </p>
        {(['holidays', 'makeup'] as const).map((k) => (
          <div className="field-label" key={k}>
            <label htmlFor={k}>{k === 'holidays' ? 'Ngày nghỉ' : 'Ngày làm bù'}</label>
            <DatePicker
              id={k}
              value=""
              onChange={(day) => {
                if (!day) return;
                if (days.holidays.includes(day) || days.makeup.includes(day)) {
                  setDateError('Ngày này đã có trong lịch. Hãy bỏ ngày cũ trước khi thêm lại.');
                  return;
                }
                if (days[k].length >= 500) {
                  setDateError('Mỗi nhóm chỉ được chọn tối đa 500 ngày.');
                  return;
                }
                setDateError('');
                setCalendar({ ...days, [k]: [...days[k], day].sort((a, b) => a.localeCompare(b)) });
              }}
            />
            <div className="day-chips">
              {days[k].map((day) => (
                <button
                  className="button"
                  type="button"
                  key={day}
                  onClick={() => {
                    setDateError('');
                    setCalendar({ ...days, [k]: days[k].filter((d) => d !== day) });
                  }}
                >
                  {day.split('-').reverse().join('/')} ×
                </button>
              ))}
            </div>
          </div>
        ))}
        {dateError && <ErrorBox message={dateError} />}
        <label>
          <input type="checkbox" name="business" defaultChecked={p.business} /> Chỉ tính SLA trong
          giờ làm việc (giờ Việt Nam)
        </label>
        {(['start', 'end', 'quota', 'retention'] as const).map((k, i) => (
          <label className="field-label" key={k}>
            {
              [
                'Giờ bắt đầu',
                'Giờ kết thúc',
                'Dung lượng mỗi đơn vị (MiB, 0 là không giới hạn)',
                'Rà soát tệp sau (ngày, 0 để tắt)',
              ][i]
            }
            <input
              name={k}
              type="number"
              min={k === 'end' ? 1 : 0}
              max={[23, 24, 10000000, 36500][i]}
              required
              defaultValue={p[k]}
              onChange={(e) => {
                if (i > 1) return;
                const form = e.currentTarget.form!;
                const start = form.elements.namedItem('start') as HTMLInputElement;
                const end = form.elements.namedItem('end') as HTMLInputElement;
                end.setCustomValidity('');
                const invalid =
                  !start.validity.valid ||
                  !end.validity.valid ||
                  start.valueAsNumber >= end.valueAsNumber;
                const message = invalid
                  ? 'Nhập giờ nguyên từ 0 đến 24. Giờ kết thúc phải sau giờ bắt đầu.'
                  : '';
                end.setCustomValidity(message);
                setHours(message);
              }}
            />
          </label>
        ))}
        <ErrorBox message={hours || action.error} />
        <p className="helper">Thay đổi chính sách sẽ áp dụng cho toàn công ty.</p>
        <button className="button primary" disabled={action.busy || !!hours}>
          Lưu chính sách
        </button>
      </form>
      <h3 id="attachment-usage">Tệp đính kèm theo đơn vị</h3>
      <p className="helper">
        Hạn mức tính cả tệp trong lịch sử. Các tệp giống nhau chỉ lưu nội dung một lần.
        Dung lượng tiết kiệm được tính riêng trong từng đơn vị.
      </p>
      <ErrorBox message={usage.error} />
      <div className="storage-usage" aria-busy={usage.loading}>
        <table aria-labelledby="attachment-usage">
          <thead>
            <tr>
              <th scope="col">Đơn vị</th>
              <th scope="col">Số tệp</th>
              <th scope="col">Tính vào hạn mức</th>
              <th scope="col">Tiết kiệm</th>
              <th scope="col">Cần rà soát</th>
            </tr>
          </thead>
          <tbody>
            {usage.data?.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.files}</td>
                <td>{fileSize(u.bytes)}{p.quota > 0 && ' / ' + fileSize(p.quota * 1048576)}</td>
                <td>{fileSize(u.savedBytes ?? 0)}</td>
                <td>{u.review}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="helper">Tệp đến hạn chỉ được đánh dấu để rà soát, không tự động xóa.</p>
    </section>
  );
}
