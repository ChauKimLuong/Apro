'use client';

import { Empty, ErrorBox, Loading, PageHeader, Pagination, Search } from '@/components/shared';
import { DatePicker } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';

import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { statusLabels } from '@/lib/format/labels';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import {
  TbAlertTriangle,
  TbArrowRight,
  TbChartBar,
  TbCircleCheck,
  TbClock,
  TbListDetails,
  TbRefresh,
} from 'react-icons/tb';
import Link from 'next/link';
import { useState } from 'react';
import '@/components/shared/directory-page.css';
import './operations-pages.css';

type Range = { from: string; to: string };
type Bottleneck = {
  step_id: string;
  form_name: string;
  templateVersion?: number;
  name: string;
  samples: number;
  waiting: number;
  returned: number;
  breached: number;
  avg_completed_minutes: number | null;
  p95_completed_minutes: number | null;
  longest_wait_minutes: number | null;
};
type PendingStep = {
  id: string;
  canOpen:boolean; blocked:boolean; dueAt?:string|null;
  request_id: string;
  enteredAt?: string;
  request_code: string;
  form_name: string;
  templateVersion?: number;
  name: string;
  duration_minutes: number | string;
  breached: boolean;
};
type MetricsReport = {
  from: string;
  to: string;
  summary: {
    requests: number;
    byStatus: Record<string, number>;
    avg_request_minutes: number | null;
    steps: number;
    active: number;
    breached: number;
    sla_completed: number;
    sla_on_time: number;
  };
  bottlenecks: Bottleneck[];
  pending: PendingStep[];
};

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function recentDays(days: number): Range {
  const today = new Date(),
    first = new Date(today);
  first.setDate(first.getDate() - days + 1);
  return { from: localDate(first), to: localDate(today) };
}
function boundaries(range: Range) {
  const start = new Date(range.from + 'T00:00:00'),
    end = new Date(range.to + 'T00:00:00');
  end.setDate(end.getDate() + 1);
  return { start, end };
}
function queryFor(range: Range) {
  const { start, end } = boundaries(range);
  return new URLSearchParams({ from: start.toISOString(), to: end.toISOString() });
}
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const duration = (value: number | string | null) => {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const minutes = Number(value);
  return minutes < 60
    ? `${number.format(minutes)} phút`
    : minutes < 1440
      ? `${number.format(minutes / 60)} giờ`
      : `${number.format(minutes / 1440)} ngày`;
};
const displayDate = (value: string) => value.split('-').reverse().join('/');

export function WorkflowMetrics() {
  const { actor } = useSession(),
    action = useAction();
  const [range, setRange] = useState<Range>(() => recentDays(30));
  const [from, setFrom] = useState(range.from),
    [to, setTo] = useState(range.to),
    [rangeError, setRangeError] = useState('');
  const [tab, setTab] = useState('bottlenecks'),
    [search, setSearch] = useState(''),
    [overdue, setOverdue] = useState(''),
    [page, setPage] = useState(1);
  const report = useResource<MetricsReport>('operations/metrics?' + queryFor(range));
  const summary = report.data?.summary;
  const dirty = from !== range.from || to !== range.to;
  const query = normalizeSearchText(search.trim());
  function matches(item: {
    form_name: string;
    name: string;
    request_code?: string;
    breached: number | boolean;
  }) {
    return (
      normalizeSearchText(`${item.form_name} ${item.name} ${item.request_code ?? ''}`).includes(
        query,
      ) &&
      (!overdue || Number(item.breached) > 0)
    );
  }
  const bottlenecks = (report.data?.bottlenecks ?? []).filter(matches),
    pending = (report.data?.pending ?? []).filter(matches);
  const total = tab === 'bottlenecks' ? bottlenecks.length : pending.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / 10)));
  function clearFilters() {
    setSearch('');
    setOverdue('');
    setPage(1);
  }
  function preset(days: number) {
    const next = recentDays(days);
    setFrom(next.from);
    setTo(next.to);
    setRange(next);
    setRangeError('');
    setPage(1);
  }

  const pageActions = (
    <>
      <HelpPopover label="Cách đọc báo cáo thời hạn">
        Tải lại chỉ tải lại số liệu.
        Báo cáo tính theo lượt chạy bước trong khoảng ngày đã áp dụng, không tính bước bỏ qua hoặc đã hủy. Trung
        bình và p95 chỉ tính bước đã kết thúc; p95 là mốc mà 95% lượt hoàn tất không vượt quá. Thời
        gian chờ dài nhất chỉ tính bước đang chạy.
      </HelpPopover>
      {actor.permissions.SLA_OPERATE?.includes('ORGANIZATION') && (
        <button
          type="button"
          className="button"
          disabled={action.busy || report.loading}
          title="Kiểm tra thời hạn và lịch ủy quyền trước khi tải lại số liệu"
          onClick={() =>
            action.run(async () => {
              await api('operations/sla/run', 'POST');
              report.reload();
            }, 'Đã kiểm tra thời hạn và lịch ủy quyền.')
          }
        >
          <TbClock size={18} aria-hidden="true" />
          {action.busy ? 'Đang kiểm tra…' : 'Chạy kiểm tra hạn'}
        </button>
      )}
      <button
        type="button"
        className="button"
        disabled={report.loading || action.busy}
        onClick={report.reload}
      >
        <TbRefresh size={18} aria-hidden="true" />
        Tải lại
      </button>
    </>
  );
  return (
    <section className="directory-page workspace-list metrics-page" aria-label="Báo cáo thời hạn">
      <PageHeader hideTitle title="Báo cáo thời hạn" />
      <form
        className="panel cloud-surface metrics-range-form"
        onSubmit={(event) => {
          event.preventDefault();
          const { start, end } = boundaries({ from, to });
          if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || from > to) {
            setRangeError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
            return;
          }
          if (end.getTime() - start.getTime() > 366 * 86400000) {
            setRangeError('Khoảng báo cáo tối đa 366 ngày.');
            return;
          }
          setRange({ from, to });
          setRangeError('');
          setPage(1);
        }}
      >
        <div className="metrics-date-range">
          <div className="metrics-date-field">
            <label htmlFor="metrics-from">Từ ngày</label>
            <DatePicker
              id="metrics-from"
              value={from}
              onChange={(value) => {
                setFrom(value);
                setRangeError('');
              }}
              invalid={Boolean(rangeError)}
              describedBy={rangeError ? 'metrics-range-error' : undefined}
            />
          </div>
          <div className="metrics-date-field">
            <label htmlFor="metrics-to">Đến ngày</label>
            <DatePicker
              id="metrics-to"
              value={to}
              onChange={(value) => {
                setTo(value);
                setRangeError('');
              }}
              invalid={Boolean(rangeError)}
              describedBy={rangeError ? 'metrics-range-error' : undefined}
            />
          </div>
        </div>
        <div className="metrics-range-options">
          <button type="submit" className="button primary" disabled={report.loading || action.busy}>
            Lọc
          </button>
          <div className="metrics-presets" role="group" aria-label="Khoảng báo cáo nhanh">
            {[7, 30, 90].map((days) => {
              const next = recentDays(days);
              return (
                <button
                  key={days}
                  type="button"
                  aria-pressed={range.from === next.from && range.to === next.to}
                  disabled={action.busy || report.loading}
                  onClick={() => preset(days)}
                >
                  {days} ngày
                </button>
              );
            })}
          </div>
        </div>
        <div className="toolbar-actions" style={{borderInlineStart:"1px solid var(--border)",paddingInlineStart:12}}>{pageActions}</div>
        {rangeError && (
          <p id="metrics-range-error" className="metrics-range-error" role="alert">
            {rangeError}
          </p>
        )}
        {dirty && (
          <p className="metrics-range-caption" role="status">
            <span>
              Đang xem <b>{displayDate(range.from)} – {displayDate(range.to)}</b>
            </span>
            <span className="metrics-draft-range">Chưa áp dụng thay đổi ngày</span>
          </p>
        )}
      </form>
      <ErrorBox message={report.error || action.error} />
      {report.loading ? (
        <Loading />
      ) : report.error ? (
        <div className="panel cloud-surface directory-retry">
          <button type="button" className="button" onClick={report.reload}>
            Tải lại báo cáo
          </button>
        </div>
      ) : (
        summary && (
          <>
            <section className="panel panel-pad cloud-surface" aria-label="Thống kê hồ sơ">
              <h2>Tổng số hồ sơ · {number.format(summary.requests)}</h2>
              <div className="actions">
                {Object.entries(summary.byStatus).map(([status, count]) => (
                  <span key={status}>
                    {status === 'NEEDS_REVISION' ? statusLabels.RETURNED : statusLabels[status] ?? status} · <b>{number.format(count)}</b>
                  </span>
                ))}
              </div>
              <p>Thời gian xử lý trung bình mỗi hồ sơ · <b>{duration(summary.avg_request_minutes)}</b></p>
              <p className="helper">
                Mỗi hồ sơ có bước xử lý trong kỳ được tính một lần theo trạng thái hiện tại.
                Thời gian tính từ khi gửi đến khi phê duyệt hoặc từ chối.
              </p>
            </section>
            <div className="metrics-kpis" aria-label="Tổng quan thời hạn">
              <article className="panel cloud-surface metrics-kpi">
                <div>
                  <span>Lượt bước xử lý</span>
                  <TbListDetails size={20} aria-hidden="true" />
                </div>
                <strong>{number.format(summary.steps)}</strong>
                <p>Không gồm bước bỏ qua hoặc đã hủy</p>
              </article>
              <article className="panel cloud-surface metrics-kpi">
                <div>
                  <span>Đang chờ xử lý</span>
                  <TbClock size={20} aria-hidden="true" />
                </div>
                <strong>{number.format(summary.active)}</strong>
                <p>Các bước đang hoạt động</p>
              </article>
              <article className={`panel cloud-surface metrics-kpi ${summary.breached > 0 ? 'is-alert' : ''}`}>
                <div>
                  <span>Có bước quá hạn</span>
                  <TbAlertTriangle size={20} aria-hidden="true" />
                </div>
                <strong><button type="button" style={{font:'inherit',background:'none',border:0,padding:0,color:'inherit',cursor:'pointer',textDecoration:'underline'}} aria-label={'Xem các nhóm có bước quá hạn · ' + summary.breached} onClick={()=>{
                  setTab('bottlenecks');setSearch('');setOverdue('breached');setPage(1);
                  requestAnimationFrame(()=>document.querySelector('.metrics-page .metrics-bottleneck-table')?.scrollIntoView({block:'center'}));
                }}>{number.format(summary.breached)}</button></strong>
                <p>Gồm bước đang chờ và đã kết thúc</p>
              </article>
              <article className="panel cloud-surface metrics-kpi is-success">
                <div>
                  <span>Hoàn tất đúng hạn</span>
                  <TbCircleCheck size={20} aria-hidden="true" />
                </div>
                <strong>
                  {summary.sla_completed
                    ? `${Math.round((100 * summary.sla_on_time) / summary.sla_completed)}%`
                    : '—'}
                </strong>
                <p>
                  {summary.sla_completed
                    ? `${summary.sla_on_time}/${summary.sla_completed} lượt kết thúc có thời hạn`
                    : 'Chưa có lượt kết thúc có thời hạn'}
                </p>
              </article>
            </div>
            <div className="directory-tabs" role="group" aria-label="Nội dung báo cáo">
              <button
                type="button"
                aria-pressed={tab === 'bottlenecks'}
                onClick={() => {
                  setTab('bottlenecks');
                  setPage(1);
                }}
              >
                <TbChartBar size={18} aria-hidden="true" />
                Thời gian xử lý theo bước
                <span className="directory-tab-count">{report.data!.bottlenecks.length}</span>
              </button>
              <button
                type="button"
                aria-pressed={tab === 'pending'}
                onClick={() => {
                  setTab('pending');
                  setPage(1);
                }}
              >
                <TbClock size={18} aria-hidden="true" />
                Hồ sơ đang chờ
                <span className="directory-tab-count">{report.data!.pending.length}</span>
              </button>
            </div>
            <div className="directory-toolbar" role="group" aria-label="Tìm và lọc kết quả báo cáo">
              <Search
                size="large"
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder={
                  tab === 'pending'
                    ? 'Tìm theo tên đơn hoặc bước…'
                    : 'Tìm theo tên đơn hoặc bước…'
                }
              />
              <FilterSelect
                size="large"
                label="Lọc vi phạm thời hạn"
                value={overdue}
                onChange={(event) => {
                  setOverdue(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Tất cả kết quả</option>
                <option value="breached">Có bước quá hạn</option>
              </FilterSelect>
              {(query || overdue) && (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )}
              <span className="directory-count" role="status">
                {total} {tab === 'bottlenecks' ? 'nhóm bước' : 'bước đang chờ'}
              </span>
            </div>
            <section
              className="panel cloud-surface metrics-results"
              aria-label={tab === 'bottlenecks' ? 'Thời gian xử lý theo bước' : 'Hồ sơ đang chờ'}
            >
              {total ? (
                <>
                  <div className="table-scroll">
                    {tab === 'bottlenecks' ? (
                      <table className="metrics-bottleneck-table">
                        <thead>
                          <tr>
                            <th scope="col">Biểu mẫu / bước</th>
                            <th scope="col">Số lượt</th>
                            <th scope="col">Đang chờ</th>
                            <th scope="col">Yêu cầu bổ sung</th>
                            <th scope="col">Quá hạn</th>
                            <th scope="col">Thời gian xử lý</th>
                            <th scope="col">Chờ lâu nhất</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bottlenecks
                            .slice((current - 1) * 10, current * 10)
                            .map((item, index) => (
                              <tr key={item.step_id + ':' + index}>
                                <td>
                                  <b>{item.form_name.toLocaleUpperCase('vi')}</b> {item.templateVersion && <small>v{item.templateVersion}</small>}
                                  <span className="subtext">{item.name}</span>
                                </td>
                                <td>{item.samples}</td>
                                <td>{item.waiting}</td>
                                <td>{item.returned}</td>
                                <td className={item.breached > 0 ? 'metrics-breached' : ''}>
                                  {item.breached}
                                </td>
                                <td>
                                  {duration(item.avg_completed_minutes)} <small>trung bình</small>
                                  <details><summary>P95</summary>
                                    {duration(item.p95_completed_minutes)} · 95% lượt hoàn tất trong thời gian này hoặc ngắn hơn. Dấu — nghĩa là chưa có dữ liệu.
                                  </details>
                                </td>
                                <td>{duration(item.longest_wait_minutes)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="metrics-pending-table">
                        <thead>
                          <tr>
                            <th scope="col">Yêu cầu</th>
                            <th scope="col">Bước đang chờ</th>
                            <th scope="col">Thời gian chờ</th>
                            <th scope="col">Thời hạn</th>
                            <th scope="col">
                              <span className="sr-only">Chi tiết</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pending.slice((current - 1) * 10, current * 10).map((item) => (
                            <tr key={item.id}>
                              <td>
                                {item.canOpen ? <Link className="table-title" href={'/requests/' + item.request_id}>
                                  {item.form_name.toLocaleUpperCase('vi')}
                                </Link> : <strong>{item.form_name.toLocaleUpperCase('vi')}</strong>}
                                <span className="subtext">{item.templateVersion && 'Mẫu v' + item.templateVersion}{item.enteredAt && ' · ' + fmtDate(item.enteredAt, true)}</span>
                              </td>
                              <td>{item.name}{item.blocked && <strong className="subtext">Tạm dừng xử lý</strong>}</td>
                              <td className={item.breached ? 'metrics-breached' : ''}>
                                {duration(item.duration_minutes)}
                              </td>
                              <td>
                                <span
                                  className={`operation-status ${item.breached ? 'overdue' : 'waiting'}`}
                                >
                                  <span />
                                  {item.breached ? 'Quá hạn' : item.dueAt ? 'Còn hạn' : 'Chưa đặt hạn'}
                                </span>
                                {item.dueAt && <span className="subtext">{new Date(item.dueAt).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'})}</span>}
                              </td>
                              <td>
                                {item.canOpen ? <Link
                                  className="icon-button"
                                  href={'/requests/' + item.request_id}
                                  aria-label={'Xem ' + item.form_name}
                                >
                                  <TbArrowRight size={18} aria-hidden="true" />
                                </Link> : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                  <Pagination page={current} pageSize={10} total={total} onChange={setPage} />
                </>
              ) : (
                <Empty
                  title={
                    query || overdue
                      ? 'Không tìm thấy kết quả'
                      : tab === 'bottlenecks'
                        ? 'Chưa có bước xử lý trong khoảng này'
                        : 'Không có bước đang chờ'
                  }
                  description={
                    query || overdue
                      ? 'Thử từ khóa khác hoặc xóa bộ lọc.'
                      : 'Thử chọn khoảng báo cáo khác để xem dữ liệu.'
                  }
                  action={
                    (query || overdue) && (
                      <button type="button" className="button" onClick={clearFilters}>
                        Xóa bộ lọc
                      </button>
                    )
                  }
                />
              )}
            </section>
          </>
        )
      )}
    </section>
  );
}
