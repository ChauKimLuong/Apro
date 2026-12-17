'use client';
import { DatePicker } from '@/components/shared/date-picker';
import { useState } from 'react';
import { useResource } from '@/lib/api/use-resource';
import { ErrorBox, Loading, PageHeader } from '@/components/shared';
import { normalizeSearchText } from '@/lib/format/search-text';
import '@/features/operations/insights.css';

type Row = {
  id: string;
  name: string;
  status: string;
  uses: number;
  people: number;
  rate: number | null;
  hours: number | null;
  last: string | null;
};
type Report = {
  report: {
    rows: Row[];
    people: number;
    trend: { month: string; uses: number }[];
    versions: { id: string; version: number; uses: number }[];
  };
  units: { id: string; name: string }[];
};
const headers = [
  'Biểu mẫu',
  'Lượt gửi',
  'Người dùng',
  'Tỷ lệ duyệt',
  'Xử lý TB (giờ)',
  'Gửi gần nhất',
];
function cells(r: Row) {
  return [
    r.name,
    r.uses,
    r.people,
    r.rate === null ? '—' : r.rate + '%',
    r.hours ?? '—',
    r.last ? new Date(r.last).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—',
  ];
}
function download(rows: Row[]) {
  const csv = [headers, ...rows.map(cells)]
    .map((row) =>
      row
        .map(
          (value) =>
            '"' +
            String(value)
              .replace(/^([=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'thong-ke-bieu-mau.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export default function Stats() {
  const [expanded, setExpanded] = useState(false);
  const [start, a] = useState(''),
    [end, b] = useState(''),
    [unit, c] = useState(''),
    [search, d] = useState(''),
    [sort, e] = useState('uses'),
    [idle, f] = useState('0');
  const reversed = !!start && !!end && end < start;
  const { data, error, loading } = useResource<Report>(
    reversed ? null : 'usage/forms?' + new URLSearchParams({ start, end, unit }),
  );
  const report = data?.report;
  const rows = (report?.rows ?? [])
    .filter(
      (r) =>
        normalizeSearchText(r.name).includes(normalizeSearchText(search.trim())) &&
        (!+idle || !r.last || new Date(r.last).getTime() < Date.now() - Number(idle) * 86400000),
    )
    .sort((x, y) =>
      sort === 'name'
        ? x.name.localeCompare(y.name, 'vi')
        : sort === 'people'
          ? y.people - x.people
          : y.uses - x.uses,
    );
  const trend = report?.trend.slice(-12) ?? [];
  const top = rows
    .filter((r) => r.uses)
    .sort((a, b) => (sort === 'people' ? b.people - a.people : b.uses - a.uses))
    .slice(0, 10);
  return (
    <div className="insights">
      <PageHeader hideTitle title="Thống kê biểu mẫu" />
      <section className="panel ins-line">
        <div className="report-date">
          <label htmlFor="stats-start">Từ ngày</label>
          <DatePicker id="stats-start" value={start} onChange={a} invalid={reversed} />
        </div>
        <div className="report-date">
          <label htmlFor="stats-end">Đến ngày</label>
          <DatePicker id="stats-end" value={end} onChange={b} invalid={reversed} />
        </div>
        <label>
          Đơn vị người gửi
          <select value={unit} onChange={(v) => c(v.target.value)}>
            <option value="">Tất cả đơn vị</option>
            {data?.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button"
          onClick={() => {
            a('');
            b('');
            c('');
            d('');
            e('uses');
            f('0');
          }}
        >
          Đặt lại
        </button>
        <button
          className="button primary"
          disabled={!rows.length || loading || reversed}
          onClick={() => download(rows)}
        >
          Xuất kết quả đã lọc
        </button>
      </section>
      <ErrorBox message={reversed ? 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.' : error} />
      {loading && <Loading />}
      {report && (
        <>
          <section className="panel ins-numbers" aria-label="Tổng theo thời gian và đơn vị">
            {[
              ['Biểu mẫu', report.rows.length],
              ['Đang hoạt động', report.rows.filter((r) => r.status === 'ACTIVE').length],
              ['Lượt gửi', report.rows.reduce((sum, r) => sum + r.uses, 0)],
              ['Người gửi', report.people],
              ['Không có lượt gửi', report.rows.filter((r) => !r.uses).length],
            ].map(([title, value]) => (
              <div key={title}>
                {title}
                <strong>{value}</strong>
              </div>
            ))}
          </section>
          <div className="ins-grid">
          <section className="panel">
            <h2>Lượt gửi theo tháng</h2>
            <p>Tất cả biểu mẫu theo thời gian và đơn vị đã chọn · Tối đa 12 tháng</p>
            {trend.map((r) => (
              <div className="ins-bar" key={r.month}>
                <span>{r.month.split('-').reverse().join('/')}</span>
                <progress aria-label={r.month} value={r.uses} max={Math.max(...trend.map((t) => t.uses), 1)} />
                <b>{r.uses}</b>
              </div>
            ))}
            {!trend.length && <p>Chưa có lượt gửi.</p>}
          </section>
          <section className="panel">
            <h2>{sort === 'people' ? 'Nhiều người gửi nhất' : 'Nhiều lượt gửi nhất'}</h2>
            <p>Theo bộ lọc của bảng kết quả bên dưới</p>
            {top.slice(0,expanded ? 10 : 5).map(r => {
              const count = sort === 'people' ? r.people : r.uses;
              return <div className="ins-bar" key={r.name}>
                <span>{r.name}</span>
                <progress aria-label={r.name} value={count} max={Math.max(1,sort === 'people' ? top[0].people : top[0].uses)} />
                <b>{count}</b>
              </div>
            })}
            {!top.length && <p>Chưa có lượt gửi phù hợp.</p>}
            {top.length>5 && <button type="button" className="button small-button" style={{marginTop:14}} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Thu gọn':'Xem '+top.length+' mẫu'}</button>}
          </section>
          </div>
          <section className="panel">
            <h2>
              Kết quả theo biểu mẫu · {rows.length} / {report.rows.length}
            </h2>
            <div className="ins-line">
              <label>
                Tên biểu mẫu
                <input
                  value={search}
                  placeholder="Tìm theo tên đơn…"
                  onChange={(v) => d(v.target.value)}
                />
              </label>
              <label>
                Sắp xếp theo
                <select value={sort} onChange={(v) => e(v.target.value)}>
                  <option value="uses">Lượt gửi</option>
                  <option value="people">Số người dùng</option>
                  <option value="name">Tên A → Z</option>
                </select>
              </label>
              <label>
                Tần suất sử dụng
                <select value={idle} onChange={(v) => f(v.target.value)}>
                  <option value="0">Tất cả mẫu</option>
                  {[30, 60, 90].map((n) => (
                    <option key={n} value={n}>
                      Không dùng {n} ngày qua
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              Mỗi đơn tính một lần khi gửi lần đầu. Tỷ lệ duyệt tính trên các đơn đã duyệt hoặc từ
              chối. Chọn tên để xem phiên bản.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <details>
                          <summary>{r.name}</summary>
                          {r.uses
                            ? report.versions
                                .filter((v) => v.id === r.id)
                                .map((v) => (
                                  <p key={v.version}>
                                    Phiên bản {v.version} · {v.uses} lượt
                                  </p>
                                ))
                            : 'Chưa có lượt gửi'}
                        </details>
                      </td>
                      {cells(r)
                        .slice(1)
                        .map((v, i) => (
                          <td key={i}>{v}</td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && <p>Không có biểu mẫu phù hợp.</p>}
          </section>
        </>
      )}
    </div>
  );
}
