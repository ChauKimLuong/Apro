'use client';

import { Empty, ErrorBox, Loading, PageHeader, Pagination, Search } from '@/components/shared';
import {
  recentReportPeriod,
  ReportDateFilter,
  vietnamDayStart,
  type ReportPeriod,
} from '@/components/shared/report-date-filter';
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

function queryFor({ from, to }: ReportPeriod) {
  return new URLSearchParams({
    from: vietnamDayStart(from),
    to: vietnamDayStart(to, 1),
  });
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

export function WorkflowMetrics() {
  const { actor } = useSession(),
    action = useAction();
  const [range, setRange] = useState(recentReportPeriod);
  const [tab, setTab] = useState('bottlenecks'),
    [search, setSearch] = useState(''),
    [overdue, setOverdue] = useState(''),
    [page, setPage] = useState(1);
  const report = useResource<MetricsReport>('operations/metrics?' + queryFor(range));
  const summary = report.data?.summary;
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
    <section className="directory-page workspace-list metrics-page" aria-label="Thời hạn và điểm chậm">
      <PageHeader hideTitle title="Thời hạn & điểm chậm" />
      <section className="panel cloud-surface report-filter-toolbar" aria-label="Phạm vi báo cáo">
        <ReportDateFilter
          period={range}
          maxDays={366}
          disabled={action.busy}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
        <div className="toolbar-actions metrics-report-actions">{pageActions}</div>
      </section>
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
            <section className="panel cloud-surface metrics-summary" aria-label="Thống kê hồ sơ">
              <div className="metrics-summary-grid">
                <div>
                  <h2>Tổng số hồ sơ</h2>
                  <strong>{number.format(summary.requests)}</strong>
                </div>
                <div>
                  <h2>Hồ sơ theo trạng thái</h2>
                  {Object.keys(summary.byStatus).length ? (
                    <dl className="metrics-statuses">
                      {Object.entries(summary.byStatus).map(([status, count]) => (
                        <div key={status}>
                          <dt>{status === 'NEEDS_REVISION' ? statusLabels.RETURNED : statusLabels[status] ?? status}</dt>
                          <dd>{number.format(count)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p>Chưa có hồ sơ trong kỳ.</p>}
                </div>
                <div>
                  <h2>Thời gian xử lý trung bình</h2>
                  <strong>{duration(summary.avg_request_minutes)}</strong>
                </div>
              </div>
              <p className="metrics-summary-note">
                Mỗi hồ sơ có bước xử lý trong kỳ được tính một lần.
                Thời gian trung bình tính từ lúc gửi đến khi hồ sơ được duyệt hoặc từ chối.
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
                  <span>Lượt bước đang xử lý</span>
                  <TbClock size={20} aria-hidden="true" />
                </div>
                <strong>{number.format(summary.active)}</strong>
              </article>
              <article className={`panel cloud-surface metrics-kpi ${summary.breached > 0 ? 'is-alert' : ''}`}>
                <div>
                  <span>Lượt bước quá hạn</span>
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
                Điểm chậm theo bước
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
                <option value="breached">Có vi phạm hạn</option>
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
              aria-label={tab === 'bottlenecks' ? 'Điểm chậm theo bước' : 'Hồ sơ đang chờ'}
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
                            <th scope="col">Trả bổ sung</th>
                            <th scope="col">Vi phạm hạn</th>
                            <th scope="col">TB hoàn tất</th>
                            <th scope="col">
                              P95 hoàn tất <HelpPopover label="Giải thích P95">95% lượt hoàn tất trong thời gian này hoặc ngắn hơn. Dấu — nghĩa là chưa có dữ liệu.</HelpPopover>
                            </th>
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
                                <td>{duration(item.avg_completed_minutes)}</td>
                                <td>{duration(item.p95_completed_minutes)}</td>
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
