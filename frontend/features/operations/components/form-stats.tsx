'use client';

import Link from 'next/link';
import { Empty, ErrorBox, Loading, PageHeader, Pagination, Search } from '@/components/shared';
import { recentReportPeriod, ReportDateFilter, vietnamToday } from '@/components/shared/report-date-filter';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import '@/components/shared/directory-page.css';
import '@/components/shared/workspace-list.css';
import { useSession } from '@/features/auth/hooks/use-session';
import { useResource } from '@/lib/api/use-resource';
import { downloadCsv } from '@/lib/format/csv';
import { normalizeSearchText } from '@/lib/format/search-text';
import { Fragment, useRef, useState } from 'react';
import {
  TbArrowDown,
  TbArrowUp,
  TbArrowsSort,
  TbBuilding,
  TbChartBar,
  TbChartLine,
  TbChevronDown,
  TbChevronRight,
  TbDownload,
  TbFileSearch,
} from 'react-icons/tb';
import '../insights.css';
import { TrendPlot } from '@/features/dashboard/components/trend-chart';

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

type VersionStat = {
  id: string;
  version: number;
  isCurrent?: boolean;
  uses: number;
  people?: number;
  rate?: number | null;
  hours?: number | null;
};

type Report = {
  report: {
    rows: Row[];
    people: number;
    trend: { month: string; uses: number }[];
    versions: VersionStat[];
  };
  units: { id: string; name: string }[];
};

type SortCol = 'uses' | 'people' | 'name' | 'rate' | 'hours';

const csvHeaders = [
  'Biểu mẫu',
  'Lượt gửi',
  'Người gửi',
  'Tỷ lệ duyệt',
  'Xử lý TB (giờ)',
  'Gửi gần nhất',
];

const numberFmt = new Intl.NumberFormat('vi-VN');

function formatVNDate(iso: string | null) {
  if (!iso) return '—';
  if (/^\d{4}-\d\d-\d\d$/.test(iso)) return iso.split('-').reverse().join('/');
  return new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function formatHours(hours: number | null) {
  if (hours === null || !Number.isFinite(Number(hours))) return '—';
  const h = Number(hours);
  if (h > 0 && h < 1) return `${Math.max(1, Math.round(h * 60))}p`;
  return `${String(h).replace('.', ',')}h`;
}

function toCsvCells(r: Row) {
  return [
    r.name,
    Number(r.uses) || 0,
    Number(r.people) || 0,
    r.rate === null ? '—' : `${r.rate}%`,
    r.hours ?? '—',
    formatVNDate(r.last),
  ];
}

function monthIndex(iso: string) {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

function monthlyTrend(trend: Report['report']['trend'], start: string, end: string) {
  if (!trend.length && !start && !end) return [];

  const counts = new Map(trend.map(({ month, uses }) => [month, Number(uses) || 0]));
  const last = monthIndex(end || (!start && trend.at(-1)?.month) || vietnamToday());
  const first = start
    ? monthIndex(start)
    : Math.min(last - 5, monthIndex(trend[0]?.month || end));
  const from = Math.max(12, first, last - 11);

  return Array.from({ length: last - from + 1 }, (_, index) => {
    const month = from + index;
    const year = String(Math.floor(month / 12)).padStart(4, '0');
    const number = (month % 12) + 1;
    const paddedMonth = String(number).padStart(2, '0');
    const key = `${year}-${paddedMonth}`;
    return {
      key,
      label: `T${number}/${year.slice(2)}`,
      detail: `Tháng ${paddedMonth}/${year}`,
      count: counts.get(key) ?? 0,
    };
  });
}

export function FormStats() {
  const { notify, actor } = useSession();
  const tableRef = useRef<HTMLElement>(null);

  const [period, setPeriod] = useState(recentReportPeriod);
  const { from: start, to: end } = period;
  const [unit, setUnit] = useState({ id: '', name: '' });

  const [search, setSearch] = useState('');
  const [activityFilter, setActivityFilter] = useState<'' | 'zero' | '30' | '60' | '90'>('');
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortCol>('uses');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [topMetric, setTopMetric] = useState<'uses' | 'people'>('uses');
  const [chartMode, setChartMode] = useState<'line' | 'bar'>('line');

  const { data, error, loading } = useResource<Report>(
    'usage/forms?' + new URLSearchParams({ start, end, unit: unit.id }),
  );

  const report = data?.report;
  const units = data?.units ?? (unit.id ? [unit] : []);
  const allRows = report?.rows ?? [];

  const totalForms = allRows.length;
  const activeForms = allRows.filter((r) => r.status === 'ACTIVE').length;
  const totalUses = allRows.reduce((s, r) => s + (Number(r.uses) || 0), 0);
  const uniquePeople = Number(report?.people) || 0;
  const zeroForms = allRows.filter((r) => !(Number(r.uses) || 0)).length;

  const query = normalizeSearchText(search.trim());
  const hasTableFilters = Boolean(query || activityFilter);
  const dirFactor = sortDir === 'asc' ? 1 : -1;

  const rows = allRows
    .filter((r) => {
      if (query && !normalizeSearchText(r.name).includes(query)) return false;
      if (activityFilter === 'zero' && (Number(r.uses) || 0) !== 0) return false;
      if (
        activityFilter &&
        activityFilter !== 'zero' &&
        r.last &&
        new Date(r.last).getTime() >= Date.now() - Number(activityFilter) * 86_400_000
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'vi') * dirFactor;
      if (sortBy === 'people') {
        return (
          ((Number(a.people) || 0) - (Number(b.people) || 0)) * dirFactor ||
          a.name.localeCompare(b.name, 'vi')
        );
      }
      if (sortBy === 'rate') {
        return ((a.rate ?? -1) - (b.rate ?? -1)) * dirFactor || a.name.localeCompare(b.name, 'vi');
      }
      if (sortBy === 'hours') {
        const av = a.hours ?? Number.POSITIVE_INFINITY;
        const bv = b.hours ?? Number.POSITIVE_INFINITY;
        return (av - bv) * dirFactor || a.name.localeCompare(b.name, 'vi');
      }
      return (
        ((Number(a.uses) || 0) - (Number(b.uses) || 0)) * dirFactor ||
        a.name.localeCompare(b.name, 'vi')
      );
    });

  const pageSize = 10;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const visibleRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const trendPoints = monthlyTrend(report?.trend ?? [], start, end);

  const topList = [...allRows]
    .filter((r) => (topMetric === 'people' ? Number(r.people) > 0 : Number(r.uses) > 0))
    .sort((a, b) =>
      topMetric === 'people'
        ? (Number(b.people) || 0) - (Number(a.people) || 0) || a.name.localeCompare(b.name, 'vi')
        : (Number(b.uses) || 0) - (Number(a.uses) || 0) || a.name.localeCompare(b.name, 'vi'),
    )
    .slice(0, 8);
  const maxTopVal = Math.max(
    1,
    ...topList.map((r) => (topMetric === 'people' ? Number(r.people) || 0 : Number(r.uses) || 0)),
  );

  function toggleSort(col: SortCol) {
    setPage(1);
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' || col === 'hours' ? 'asc' : 'desc');
    }
  }

  function renderSortIcon(col: SortCol) {
    if (sortBy !== col) return <TbArrowsSort size={13} aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <TbArrowUp size={13} aria-hidden="true" />
    ) : (
      <TbArrowDown size={13} aria-hidden="true" />
    );
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function clearTableFilters() {
    setSearch('');
    setActivityFilter('');
    setPage(1);
  }

  const canLookup = Boolean(actor.permissions.REQUEST_LOOKUP?.length);
  function buildLookupHref(formId?: string) {
    const params = new URLSearchParams();
    if (formId) params.set('form', formId);
    if (formId && start) params.set('start', start);
    if (formId && end) params.set('end', end);
    if (formId && unit.id) params.set('unit', unit.id);
    const qs = params.toString();
    return '/request-lookup' + (qs ? '?' + qs : '');
  }

  return (
    <section
      className="directory-page workspace-list usage-page"
      aria-label="Thống kê biểu mẫu"
    >
      <PageHeader hideTitle title="Thống kê biểu mẫu" />

      <section className="panel cloud-surface report-filter-toolbar" aria-label="Phạm vi báo cáo">
        <ReportDateFilter period={period} allowAll onChange={setPeriod} />
        <FilterSelect
          className="stats-unit-select"
          icon={TbBuilding}
          label="Đơn vị người gửi"
          value={unit.id}
          onChange={(e) => {
            const id = e.currentTarget.value;
            const name = e.currentTarget.selectedOptions[0]?.text ?? '';
            setUnit({ id, name });
          }}
        >
          <option value="">Tất cả đơn vị</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </FilterSelect>
        <div className="toolbar-actions stats-filter-help">
          <HelpPopover label="Cách tính thống kê">
            Tính vòng gửi đầu tiên của mỗi đơn. Tỷ lệ duyệt và thời gian xử lý tính trên đơn đã
            duyệt hoặc từ chối.
          </HelpPopover>
          {canLookup && (
            <Link className="button primary" href={buildLookupHref()}>
              <TbFileSearch size={18} aria-hidden="true" />
              Tra cứu yêu cầu
            </Link>
          )}
        </div>
      </section>

      <ErrorBox message={error} />
      {loading && <Loading />}

      {report && (
        <>
          <section className="panel cloud-surface usage-skyline stats-skyline" aria-label="Tổng hợp biểu mẫu">
            <div className="usage-skyline-metrics">
              <div className="usage-metric-cell">
                <span className="usage-metric-label">Biểu mẫu</span>
                <strong className="usage-metric-value">{numberFmt.format(totalForms)}</strong>
                {activeForms < totalForms && (
                  <span className="usage-metric-tags">{numberFmt.format(activeForms)} hoạt động</span>
                )}
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">Lượt gửi</span>
                <strong className="usage-metric-value">{numberFmt.format(totalUses)}</strong>
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">Nhân sự đã gửi</span>
                <strong className="usage-metric-value">{numberFmt.format(uniquePeople)}</strong>
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">Biểu mẫu chưa dùng</span>
                <strong className="usage-metric-value">{numberFmt.format(zeroForms)}</strong>
              </div>
            </div>
          </section>

          <div className="usage-bento">
            <section className="panel cloud-surface usage-card usage-trend usage-span-7" aria-labelledby="form-trend-title">
              <div className="usage-card-head">
                <h2 id="form-trend-title">Lượt gửi theo tháng</h2>
                <div className="usage-segmented" role="group" aria-label="Dạng biểu đồ">
                  <button
                    type="button"
                    aria-label="Biểu đồ đường"
                    aria-pressed={chartMode === 'line'}
                    onClick={() => setChartMode('line')}
                  >
                    <TbChartLine size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Biểu đồ cột"
                    aria-pressed={chartMode === 'bar'}
                    onClick={() => setChartMode('bar')}
                  >
                    <TbChartBar size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <TrendPlot
                buckets={trendPoints}
                unit="lượt gửi"
                mode={chartMode}
                emptyText="Chưa phát sinh lượt gửi"
              />
            </section>
            <section className="panel cloud-surface usage-card usage-span-5">
              <div className="usage-card-head">
                <h2>Biểu mẫu phổ biến</h2>
                <div className="usage-segmented" role="group" aria-label="Tiêu chí xếp hạng">
                  <button
                    type="button"
                    aria-pressed={topMetric === 'uses'}
                    onClick={() => setTopMetric('uses')}
                  >
                    Lượt
                  </button>
                  <button
                    type="button"
                    aria-pressed={topMetric === 'people'}
                    onClick={() => setTopMetric('people')}
                  >
                    Người
                  </button>
                </div>
              </div>

              {topList.length === 0 ? (
                <div className="usage-chart-empty">Chưa có dữ liệu</div>
              ) : (
                <div className="usage-top-list">
                  {topList.map((item, idx) => {
                    const val =
                      topMetric === 'people' ? Number(item.people) || 0 : Number(item.uses) || 0;
                    const pct = Math.max(8, Math.round((val / maxTopVal) * 100));
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="usage-top-item"
                        onClick={() => {
                          clearTableFilters();
                          setSearch(item.name);
                          tableRef.current?.focus({ preventScroll: true });
                          tableRef.current?.scrollIntoView({ block: 'start' });
                        }}
                      >
                        <span className="usage-top-rank">{idx + 1}</span>
                        <span className="usage-top-name">{item.name}</span>
                        <span className="usage-progress-track" aria-hidden="true">
                          <span
                            className={`usage-progress-fill ${idx >= 3 ? 'is-secondary' : ''}`}
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                        <span className="usage-top-val">{numberFmt.format(val)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section
            ref={tableRef}
            className="panel cloud-surface usage-table-card stats-forms-table"
            aria-labelledby="stats-table-title"
            tabIndex={-1}
          >
            <div className="usage-table-toolbar stats-table-head">
              <div className="stats-table-heading">
                <h2 id="stats-table-title">Danh sách biểu mẫu</h2>
                <span className="usage-summary-text">
                  {rows.length === totalForms
                    ? `${numberFmt.format(totalForms)} biểu mẫu`
                    : `${numberFmt.format(rows.length)}/${numberFmt.format(totalForms)} biểu mẫu`}
                </span>
              </div>

              <div className="stats-table-controls">
                <Search
                  value={search}
                  onChange={(value) => {
                    setSearch(value);
                    setPage(1);
                  }}
                  placeholder="Tìm tên biểu mẫu…"
                  label="Tìm biểu mẫu"
                />

                <FilterSelect
                  label="Tình trạng sử dụng"
                  value={activityFilter}
                  onChange={(e) => {
                    setActivityFilter(e.target.value as '' | 'zero' | '30' | '60' | '90');
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="zero">Chưa có lượt gửi</option>
                  <option value="30">Không gửi quá 30 ngày</option>
                  <option value="60">Không gửi quá 60 ngày</option>
                  <option value="90">Không gửi quá 90 ngày</option>
                </FilterSelect>

                {hasTableFilters && (
                  <button
                    type="button"
                    className="button"
                    onClick={clearTableFilters}
                  >
                    Xóa lọc
                  </button>
                )}

                <button
                  type="button"
                  className="button"
                  disabled={!rows.length || loading}
                  onClick={() => {
                    downloadCsv(
                      `thong-ke-bieu-mau-${start || 'all'}_${end || 'all'}.csv`,
                      csvHeaders,
                      rows.map(toCsvCells),
                    );
                    notify(`Đã xuất ${rows.length} biểu mẫu.`);
                  }}
                >
                  <TbDownload size={16} aria-hidden="true" />
                  Xuất CSV
                </button>
              </div>
            </div>

            {rows.length === 0 ? (
              <Empty
                title="Không có biểu mẫu phù hợp"
                description="Thử đổi từ khóa hoặc đặt lại bộ lọc bảng."
                action={
                  hasTableFilters ? (
                    <button type="button" className="button" onClick={clearTableFilters}>
                      Xóa lọc
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">
                          <button
                            type="button"
                            className={`usage-sort-btn ${sortBy === 'name' ? 'is-active' : ''}`}
                            onClick={() => toggleSort('name')}
                          >
                            Biểu mẫu {renderSortIcon('name')}
                          </button>
                        </th>
                        <th scope="col" className="num">
                          <button
                            type="button"
                            className={`usage-sort-btn ${sortBy === 'uses' ? 'is-active' : ''}`}
                            onClick={() => toggleSort('uses')}
                          >
                            Lượt gửi {renderSortIcon('uses')}
                          </button>
                        </th>
                        <th scope="col" className="num">
                          <button
                            type="button"
                            className={`usage-sort-btn ${sortBy === 'people' ? 'is-active' : ''}`}
                            onClick={() => toggleSort('people')}
                          >
                            Người gửi {renderSortIcon('people')}
                          </button>
                        </th>
                        <th
                          scope="col"
                          className="num"
                          title="Tính trên các đơn đã duyệt hoặc từ chối"
                        >
                          <button
                            type="button"
                            className={`usage-sort-btn ${sortBy === 'rate' ? 'is-active' : ''}`}
                            onClick={() => toggleSort('rate')}
                          >
                            Tỷ lệ duyệt {renderSortIcon('rate')}
                          </button>
                        </th>
                        <th scope="col" className="num">
                          <button
                            type="button"
                            className={`usage-sort-btn ${sortBy === 'hours' ? 'is-active' : ''}`}
                            onClick={() => toggleSort('hours')}
                          >
                            Xử lý TB {renderSortIcon('hours')}
                          </button>
                        </th>
                        <th scope="col" className="num">
                          Gần nhất
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((r) => {
                        const usesCount = Number(r.uses) || 0;
                        const peopleCount = Number(r.people) || 0;
                        const versions = report.versions.filter((v) => v.id === r.id);
                        const hasVersions = versions.length > 0;
                        const isExpanded = hasVersions && expandedIds.includes(r.id);

                        return (
                          <Fragment key={r.id}>
                            <tr className={isExpanded ? 'stats-row-expanded' : undefined}>
                              <td>
                                {hasVersions ? (
                                  <button
                                    type="button"
                                    className={`stats-form-toggle ${isExpanded ? 'is-open' : ''}`}
                                    aria-expanded={isExpanded}
                                    onClick={() => toggleExpand(r.id)}
                                  >
                                    {isExpanded ? (
                                      <TbChevronDown
                                        size={15}
                                        className="stats-form-chevron"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <TbChevronRight
                                        size={15}
                                        className="stats-form-chevron"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="stats-form-name">{r.name}</span>
                                    {r.status !== 'ACTIVE' && (
                                      <span className="usage-pill is-muted">Ngừng</span>
                                    )}
                                  </button>
                                ) : (
                                  <div className="stats-form-static">
                                    <span className="stats-form-name">{r.name}</span>
                                    {r.status !== 'ACTIVE' && (
                                      <span className="usage-pill is-muted">Ngừng</span>
                                    )}
                                  </div>
                                )}
                              </td>

                              <td className={`num ${usesCount > 0 ? 'usage-emp-strong' : 'usage-emp-muted'}`}>
                                {usesCount > 0 && canLookup ? (
                                  <Link
                                    className="text-link"
                                    aria-label={`Tra cứu yêu cầu dùng mẫu ${r.name}`}
                                    href={buildLookupHref(r.id)}
                                  >
                                    {numberFmt.format(usesCount)}
                                  </Link>
                                ) : numberFmt.format(usesCount)}
                              </td>

                              <td className="num usage-emp-muted">{numberFmt.format(peopleCount)}</td>

                              <td className="num">
                                {r.rate !== null ? (
                                  <span
                                    className={
                                      Number(r.rate) >= 80 ? 'stats-rate-good' : 'stats-rate-warn'
                                    }
                                  >
                                    {String(r.rate).replace('.', ',')}%
                                  </span>
                                ) : (
                                  <span className="usage-emp-muted">—</span>
                                )}
                              </td>

                              <td className="num usage-emp-muted">{formatHours(r.hours)}</td>

                              <td className="num usage-emp-muted">
                                {formatVNDate(r.last)}
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="stats-expand-row">
                                <td colSpan={6}>
                                  <div className="stats-version-card">
                                    {versions.map((v) => {
                                      const vUses = Number(v.uses) || 0;
                                      const vPeople = Number(v.people) || 0;
                                      const sharePct =
                                        usesCount > 0 && vUses > 0
                                          ? Math.max(4, Math.round((vUses / usesCount) * 100))
                                          : 0;

                                      return (
                                        <div className="stats-version-row" key={v.version}>
                                          <div className="stats-version-left">
                                            <strong>Phiên bản {v.version}</strong>
                                            <span className="stats-version-dot" aria-hidden="true">·</span>
                                            <span className={`stats-version-uses ${vUses === 0 ? 'is-zero' : ''}`}>
                                              {numberFmt.format(vUses)} lượt gửi
                                            </span>
                                            {v.isCurrent && (
                                              <span className="stats-version-current">Hiện tại</span>
                                            )}
                                          </div>

                                          <div className="stats-version-bar" aria-hidden="true">
                                            <div className="stats-version-track">
                                              {sharePct > 0 && (
                                                <div
                                                  className="stats-version-fill"
                                                  style={{ width: `${sharePct}%` }}
                                                />
                                              )}
                                            </div>
                                          </div>

                                          <div className="stats-version-metrics">
                                            <span>
                                              Người gửi <strong>{numberFmt.format(vPeople)}</strong>
                                            </span>
                                            <span>
                                              Duyệt{' '}
                                              <strong>
                                                {v.rate != null
                                                  ? `${String(v.rate).replace('.', ',')}%`
                                                  : '—'}
                                              </strong>
                                            </span>
                                            <span>
                                              TB <strong>{formatHours(v.hours ?? null)}</strong>
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {rows.length > pageSize && (
                  <Pagination
                    page={currentPage}
                    pageSize={pageSize}
                    total={rows.length}
                    onChange={setPage}
                  />
                )}
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
