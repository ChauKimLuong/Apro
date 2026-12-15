'use client';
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
function Editor() {
  const usage =
    useResource<{ name: string; files: number; bytes: number; review: number }[]>(
      'profile/storage',
    );
  const info = useResource<Policy>('profile/calendar'),
    action = useAction(),
    p = info.data;
  if (!p) return <ErrorBox message={info.error} />;
  return (
    <details className="panel panel-pad">
      <summary style={{ cursor: 'pointer' }}>Quản trị lịch làm việc và tệp đính kèm</summary>
      <form
        style={{ display: 'grid', gap: 14, marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const dates = (name: string) =>
            String(data.get(name))
              .split(/[,\s]+/)
              .filter(Boolean);
          void action.run(async () => {
            await api('profile/calendar', 'PATCH', {
              holidays: dates('holidays'),
              makeup: dates('makeup'),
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
          Mặc định làm việc từ thứ Hai đến thứ Sáu. Nhập ngày theo dạng 2026-12-31, cách nhau bằng
          dấu phẩy.
        </p>
        {(['holidays', 'makeup'] as const).map((k) => (
          <label className="field-label" key={k}>
            {k === 'holidays' ? 'Ngày nghỉ' : 'Ngày làm bù'}
            <textarea name={k} defaultValue={p[k].join(', ')} />
          </label>
        ))}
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
                'Tuổi tệp cần rà soát (ngày, 0 là tắt)',
              ][i]
            }
            <input name={k} type="number" min={0} required defaultValue={p[k]} />
          </label>
        ))}
        <ErrorBox message={action.error} />
        <button className="button primary" disabled={action.busy}>
          Lưu chính sách
        </button>
      </form>
      <h3>Dung lượng theo đơn vị</h3>
      <p className="helper">
        Gồm cả tệp lưu trong lịch sử. Tệp đến hạn chỉ được đánh dấu, không tự động xóa.
      </p>
      <ErrorBox message={usage.error} />
      <table style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Đơn vị</th>
            <th>Tệp</th>
            <th>MiB</th>
            <th>Cần rà soát</th>
          </tr>
        </thead>
        <tbody>
          {usage.data?.map((u, i) => (
            <tr key={i}>
              <td>{u.name}</td>
              <td>{u.files}</td>
              <td>{(u.bytes / 1048576).toFixed(2)}</td>
              <td>{u.review}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
