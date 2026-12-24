'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  TbArrowLeft,
  TbArrowRight,
  TbBuilding,
  TbDownload,
  TbFileDescription,
  TbPaperclip,
  TbPrinter,
  TbShieldCheck,
  TbStack,
} from 'react-icons/tb';
import {
  Avatar,
  Badge,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { DirectoryTableScroll } from '@/components/shared/directory-table-scroll';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import {
  offsetReportDate,
  ReportDateFilter,
  vietnamToday,
  type ReportPeriod,
} from '@/components/shared/report-date-filter';
import { useAction } from '@/components/shared/use-action';
import '@/components/shared/directory-page.css';
import '@/components/shared/workspace-list.css';
import { useSession } from '@/features/auth/hooks/use-session';
import { DocumentViewport } from '@/features/documents/components/document-viewport';
import type { PrintConfig } from '@/features/documents/types';
import { toField, type ApiField } from '@/features/forms/catalog';
import { Paper } from '@/features/forms/components/paper';
import { can } from '@/features/permissions/can';
import { RequestDetailSections } from '@/features/requests/components/request-detail-sections';
import '@/features/requests/components/request-detail.css';
import { api, aproFetch } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { downloadCsv } from '@/lib/format/csv';
import { statusLabels } from '@/lib/format/labels';
import { requestReference } from '../api';
import './request-lookup.css';

const route = '/request-lookup';
const apiPath = 'request-lookup';
const statuses = ['PENDING', 'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
type Status = (typeof statuses)[number];
const displayStatus = (status: Status | 'REVISION_REQUESTED') =>
  status === 'NEEDS_REVISION' || status === 'REVISION_REQUESTED' ? 'RETURNED' : status;

type LookupRow = {
  id: string;
  status: Status;
  submittedAt: string;
  templateVersion: number;
  templateRevision: { name: string };
  requester: { user: { fullName: string }; organizationalUnit: { name: string } };
};
type Result = { items: LookupRow[]; total: number; page: number; pageSize: number };
type Option = { id: string; name: string };
type Filters = { forms: Option[]; units: Option[] };
type Detail = LookupRow & {
  workflow: { version: number } | null;
  submissions: {
    round: number;
    submittedAt: string;
    formData: {
      template: {
        name: string;
        code: string;
        fields: ApiField[];
        printConfig?: Partial<PrintConfig>;
      };
      values: Record<string, unknown>;
      requesterSnapshot?: {
        fullName: string;
        unitName?: string;
        employeeCode?: string;
        positionName?: string;
      };
    };
    attachments: { attachment: { id: string; fileName: string } }[];
  }[];
  stepRuns: {
    round: number;
    step: { name: string };
    tasks: {
      id: string;
      status: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED';
      decidedAt: string;
      decisionComment: string | null;
      feedback: string | null;
      actor: { user: { fullName: string } } | null;
      assignee: { user: { fullName: string } };
    }[];
  }[];
};

function parsePeriod(start: string, end: string): ReportPeriod {
  if (!start && !end) return { preset: 'all', from: '', to: '' };
  const from = start || end;
  const to = end || start;
  const today = vietnamToday();
  if (to === today) {
    for (const days of [1, 7, 30, 90] as const) {
      if (from === offsetReportDate(today, 1 - days)) {
        return { preset: days, from, to };
      }
    }
  }
  return { preset: 'custom', from, to };
}

export function RequestLookup({ id }: { id?: string }) {
  const { actor } = useSession();
  if (!actor.permissions.REQUEST_LOOKUP?.length) {
    return (
      <div className="empty">
        <TbShieldCheck size={40} aria-hidden="true" />
        <h1>Bạn không có quyền tra cứu yêu cầu</h1>
        <p>Chọn chức danh được cấp quyền tra cứu yêu cầu để mở mục này.</p>
        <Link className="button" href={can(actor, 'FORM_STATS_VIEW') ? '/form-stats' : '/dashboard'}>
          {can(actor, 'FORM_STATS_VIEW') ? 'Về thống kê biểu mẫu' : 'Về tổng quan'}
        </Link>
      </div>
    );
  }
  return id ? (
    <LookupDetail key={actor.assignmentId + ':' + id} id={id} />
  ) : (
    <LookupList key={actor.assignmentId} />
  );
}

function LookupList() {
  const { actor } = useSession();
  const action = useAction();
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlSearch = (searchParams.get('search') ?? '').trim().slice(0, 120);
  const statusParam = searchParams.get('status') ?? '';
  const status = statuses.includes(statusParam as Status) ? statusParam : '';
  const form = searchParams.get('form') ?? '';
  const unit = searchParams.get('unit') ?? '';
  const start = searchParams.get('start') ?? '';
  const end = searchParams.get('end') ?? '';
  const rawPage = searchParams.get('page') ?? '1';
  const page = /^\d+$/.test(rawPage) ? Math.max(1, Math.min(1000000, Number(rawPage))) : 1;

  const [search, setSearch] = useState(urlSearch);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    setSearch(urlSearch);
  }, [urlSearch, searchParams]);

  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const query = new URLSearchParams();
  for (const [key, value] of [
    ['search', urlSearch],
    ['status', status],
    ['form', form],
    ['unit', unit],
    ['start', start],
    ['end', end],
    ['page', page > 1 ? String(page) : ''],
  ] as const) {
    if (value) query.set(key, value);
  }

  const queryString = query.toString();
  const currentHref = route + (queryString ? '?' + queryString : '');
  const data = useResource<Result>(apiPath + (queryString ? '?' + queryString : ''));
  const options = useResource<Filters>(apiPath + '/filters');

  const period = parsePeriod(start, end);
  const hasFilters = Boolean(search.trim() || status || form || unit || start || end);
  const loading = data.loading || search.trim() !== urlSearch;
  const canViewStats = can(actor, 'FORM_STATS_VIEW');

  function updateFilters(updates: Record<string, string>, replace = false) {
    clearTimeout(searchTimer.current);
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries({
      search: search.trim().slice(0, 120),
      ...updates,
    })) {
      if (!value || (key === 'page' && value === '1')) next.delete(key);
      else next.set(key, value);
    }
    const href = route + (next.size ? '?' + next.toString() : '');
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }

  function changeSearch(value: string) {
    const trimmed = value.slice(0, 120);
    setSearch(trimmed);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => updateFilters({ search: trimmed.trim(), page: '1' }, true),
      250,
    );
  }

  function clearFilters() {
    setSearch('');
    updateFilters({ search: '', status: '', form: '', unit: '', start: '', end: '', page: '1' });
  }

  async function exportAll() {
    await action.run(async () => {
      const rows: LookupRow[] = [];
      let nextPage = 1;
      while (true) {
        const params = new URLSearchParams();
        for (const [key, value] of [
          ['search', urlSearch],
          ['status', status],
          ['form', form],
          ['unit', unit],
          ['start', start],
          ['end', end],
          ['page', String(nextPage++)],
        ] as const) {
          if (value) params.set(key, value);
        }
        const result = await api<Result>(apiPath + '?' + params.toString());
        rows.push(...result.items);
        if (rows.length >= result.total || !result.items.length) break;
      }
      downloadCsv(
        'apro-tra-cuu-yeu-cau.csv',
        ['Mã yêu cầu', 'Biểu mẫu', 'Phiên bản', 'Người gửi', 'Đơn vị', 'Trạng thái', 'Gửi lần đầu'],
        rows.map((row) => [
          requestReference(row.id),
          row.templateRevision.name,
          'v' + row.templateVersion,
          row.requester.user.fullName,
          row.requester.organizationalUnit.name,
          statusLabels[displayStatus(row.status)],
          fmtDate(row.submittedAt, true),
        ]),
      );
    }, 'Đã xuất danh sách yêu cầu.');
  }

  const forms = options.data?.forms ?? [];
  const units = options.data?.units ?? [];

  return (
    <section className="directory-page workspace-list lookup-page" aria-label="Tra cứu yêu cầu">
      <PageHeader hideTitle title="Tra cứu yêu cầu" />

      <section
        className="panel cloud-surface report-filter-toolbar lookup-report-bar"
        aria-label="Phạm vi thời gian tra cứu"
      >
        {canViewStats && (
          <Link className="button primary lookup-back-btn" href="/form-stats">
            <TbArrowLeft size={17} aria-hidden="true" />
            Thống kê biểu mẫu
          </Link>
        )}
        <ReportDateFilter
          period={period}
          allowAll
          onChange={(next) =>
            updateFilters({
              start: next.preset === 'all' ? '' : next.from,
              end: next.preset === 'all' ? '' : next.to,
              page: '1',
            })
          }
        />
        <div className="toolbar-actions lookup-toolbar-help">
          <HelpPopover label="Cách tra cứu yêu cầu">
            Tra cứu các yêu cầu đã gửi trong phạm vi quyền của chức danh đang chọn. Khoảng thời
            gian được lọc theo thời điểm gửi lần đầu. Xuất CSV áp dụng cho toàn bộ kết quả đang
            lọc.
          </HelpPopover>
        </div>
      </section>

      <ErrorBox message={data.error || options.error || action.error} />

      <div className="directory-toolbar lookup-filter-toolbar" role="group" aria-label="Tìm và lọc yêu cầu">
        <Search
          size="large"
          value={search}
          onChange={changeSearch}
          placeholder="Tìm mã YC-..., biểu mẫu hoặc người gửi…"
        />

        <FilterSelect
          size="large"
          icon={TbStack}
          label="Biểu mẫu"
          value={form}
          onChange={(event) => updateFilters({ form: event.target.value, page: '1' })}
        >
          <option value="">Tất cả biểu mẫu</option>
          {form && !forms.some((item) => item.id === form) && (
            <option value={form}>Biểu mẫu đang chọn</option>
          )}
          {forms.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </FilterSelect>

        <FilterSelect
          size="large"
          icon={TbBuilding}
          label="Đơn vị gửi"
          value={unit}
          onChange={(event) => updateFilters({ unit: event.target.value, page: '1' })}
        >
          <option value="">Tất cả đơn vị</option>
          {unit && !units.some((item) => item.id === unit) && (
            <option value={unit}>Đơn vị đang chọn</option>
          )}
          {units.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </FilterSelect>

        <FilterSelect
          size="large"
          label="Trạng thái yêu cầu"
          value={status}
          onChange={(event) => updateFilters({ status: event.target.value, page: '1' })}
        >
          <option value="">Tất cả trạng thái</option>
          {statuses.map((item) => (
            <option key={item} value={item}>
              {statusLabels[displayStatus(item)]}
            </option>
          ))}
        </FilterSelect>

        {hasFilters && (
          <button type="button" className="button" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}

        <span className="directory-count" role="status">
          {!loading &&
            !data.error &&
            data.data &&
            `${data.data.total.toLocaleString('vi-VN')} yêu cầu`}
        </span>

        {!!data.data?.total && (
          <div className="toolbar-actions">
            <button
              type="button"
              className="button"
              disabled={action.busy || loading || Boolean(data.error)}
              onClick={exportAll}
            >
              <TbDownload size={18} aria-hidden="true" />
              {action.busy ? 'Đang xuất…' : 'Xuất CSV'}
            </button>
          </div>
        )}
      </div>

      <div className="panel directory-results lookup-results" aria-busy={loading}>
        {loading ? (
          <Loading />
        ) : data.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={data.reload}>
              Thử lại
            </button>
          </div>
        ) : !data.data?.items.length ? (
          <Empty
            title={hasFilters ? 'Không tìm thấy yêu cầu' : 'Chưa có yêu cầu đã gửi'}
            description={
              hasFilters
                ? 'Thử thay đổi từ khóa, khoảng ngày hoặc xóa bộ lọc để xem lại danh sách.'
                : 'Các yêu cầu đã gửi trong phạm vi tra cứu sẽ hiển thị tại đây.'
            }
            action={
              hasFilters ? (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <DirectoryTableScroll label="Kết quả tra cứu yêu cầu" stickyActions={false}>
              <table className="lookup-table">
                <thead>
                  <tr>
                    <th scope="col">Yêu cầu</th>
                    <th scope="col">Người gửi</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Gửi lần đầu</th>
                    <th scope="col">
                      <span className="sr-only">Chi tiết</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.items.map((row) => {
                    const detailHref =
                      route +
                      '/' +
                      row.id +
                      '?' +
                      new URLSearchParams({ returnTo: currentHref }).toString();
                    const code = requestReference(row.id);
                    const requesterName = row.requester.user.fullName;
                    const unitName = row.requester.organizationalUnit.name;

                    return (
                      <tr
                        key={row.id}
                        onClick={(event) => {
                          if (
                            event.defaultPrevented ||
                            event.ctrlKey ||
                            event.metaKey ||
                            window.getSelection()?.toString() ||
                            (event.target as HTMLElement).closest('a,button,input')
                          )
                            return;
                          event.currentTarget
                            .querySelector<HTMLAnchorElement>('a.table-title')
                            ?.click();
                        }}
                      >
                        <td>
                          <Link className="table-title" href={detailHref}>
                            {row.templateRevision.name.toLocaleUpperCase('vi')}
                          </Link>
                          <span className="subtext">
                            <span className="mono">{code}</span> · Phiên bản {row.templateVersion}
                          </span>
                        </td>
                        <td>
                          <div className="person-cell">
                            <Avatar name={requesterName} small />
                            <div>
                              <b>{requesterName}</b>
                              <span className="subtext">{unitName}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <Badge status={displayStatus(row.status)} />
                        </td>
                        <td className="nowrap muted">{fmtDate(row.submittedAt, true)}</td>
                        <td>
                          <Link
                            className="icon-button"
                            href={detailHref}
                            aria-label={`Xem ${code} - ${row.templateRevision.name}`}
                          >
                            <TbArrowRight size={18} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DirectoryTableScroll>
            <Pagination
              {...data.data}
              onChange={(nextPage) => updateFilters({ page: String(nextPage) })}
            />
          </>
        )}
      </div>
    </section>
  );
}

function LookupDetail({ id }: { id: string }) {
  const resource = useResource<Detail>(apiPath + '/' + encodeURIComponent(id));
  const searchParams = useSearchParams();
  const returnTo = searchParams.get('returnTo');
  const back = returnTo === route || returnTo?.startsWith(route + '?') ? returnTo : route;
  const [round, setRound] = useState<number>();
  const action = useAction();

  if (resource.initialLoading) return <Loading />;

  const data = resource.data;
  if (resource.error || !data) {
    return (
      <section className="directory-page workspace-list lookup-page" aria-label="Chi tiết tra cứu">
        <ErrorBox message={resource.error || 'Không tìm thấy yêu cầu trong phạm vi tra cứu.'} />
        <div className="lookup-error-actions">
          <button type="button" className="button" onClick={resource.reload}>
            Thử lại
          </button>
          <Link href={back} className="button">
            Về tra cứu yêu cầu
          </Link>
        </div>
      </section>
    );
  }

  const submission =
    data.submissions.find((item) => item.round === round) ?? data.submissions[0];
  const steps = data.stepRuns.filter((step) => step.round === submission?.round);
  const decisions = steps.flatMap(({ step, tasks }) =>
    tasks.map((task) => ({ stepName: step.name, task })),
  );
  const code = requestReference(data.id);
  const requesterName = data.requester.user.fullName;
  const unitName = data.requester.organizationalUnit.name;

  return (
    <section className="request-detail lookup-detail" aria-busy={resource.loading}>
      <div className="request-detail-header cloud-surface no-print">
        <Link href={back} className="back-link">
          <TbArrowLeft size={18} aria-hidden="true" />
          Về tra cứu yêu cầu
        </Link>
        <PageHeader
          eyebrow={code}
          title={data.templateRevision.name}
          description={`Người gửi: ${requesterName} · ${unitName} · Gửi lần đầu ${fmtDate(data.submittedAt, true)}`}
          actions={
            <>
              <HelpPopover label="Chế độ tra cứu hồ sơ">
                Chế độ chỉ đọc theo từng lần gửi. Khi hồ sơ có nhiều vòng bổ sung, chọn lần gửi ở
                khung bên phải để đối chiếu biểu mẫu, tệp đính kèm và quyết định của vòng đó.
              </HelpPopover>
              {submission && (
                <button type="button" className="button" onClick={() => window.print()}>
                  <TbPrinter size={18} aria-hidden="true" />
                  In / Lưu PDF
                </button>
              )}
            </>
          }
        />
      </div>

      {!submission ? (
        <div className="panel">
          <Empty
            title="Chưa có bản đã gửi"
            description="Hồ sơ này chưa ghi nhận dữ liệu lần gửi."
          />
        </div>
      ) : (
        <div className="request-detail-layout">
          <RequestDetailSections
            key={`${data.id}:${submission.round}`}
            sections={[
              {
                id: 'document',
                label: 'Nội dung đã gửi',
                printable: true,
                content: (
                  <div className="document-canvas request-detail-canvas cloud-surface">
                    <div className="document-toolbar no-print">
                      <span>
                        <TbFileDescription size={17} aria-hidden="true" />
                        Bản xem trước tài liệu · Lần gửi {submission.round}
                      </span>
                      <span>A4 · 210 × 297 mm</span>
                    </div>
                    <DocumentViewport>
                      <Paper
                        name={submission.formData.template.name}
                        code={submission.formData.template.code}
                        fields={submission.formData.template.fields.map(toField)}
                        values={submission.formData.values}
                        requester={{
                          ...submission.formData.requesterSnapshot,
                          fullName:
                            submission.formData.requesterSnapshot?.fullName ?? requesterName,
                          unitName: submission.formData.requesterSnapshot?.unitName ?? unitName,
                          positionName:
                            submission.formData.requesterSnapshot?.positionName ?? '',
                        }}
                        printConfig={submission.formData.template.printConfig}
                        context={{
                          code,
                          date: submission.submittedAt,
                          templateVersion: data.templateVersion,
                        }}
                        showNumber
                      />
                    </DocumentViewport>
                  </div>
                ),
              },
              {
                id: 'collaboration',
                label: submission.attachments.length
                  ? `Tệp đính kèm (${submission.attachments.length})`
                  : 'Tệp đính kèm',
                content: (
                  <section className="panel panel-pad">
                    <ErrorBox message={action.error} />
                    {submission.attachments.length ? (
                      <ul className="lookup-file-list" aria-label="Tệp đính kèm của lần gửi">
                        {submission.attachments.map(({ attachment }) => (
                          <li key={attachment.id}>
                            <div className="lookup-file-info">
                              <span className="lookup-file-icon" aria-hidden="true">
                                <TbPaperclip size={17} />
                              </span>
                              <span>{attachment.fileName}</span>
                            </div>
                            <button
                              type="button"
                              className="button"
                              disabled={action.busy}
                              onClick={() =>
                                action.run(async () => {
                                  const response = await aproFetch(
                                    `${apiPath}/${id}/submissions/${submission.round}/attachments/${attachment.id}`,
                                  );
                                  const url = URL.createObjectURL(await response.blob());
                                  const link = document.createElement('a');
                                  link.href = url;
                                  link.download = attachment.fileName;
                                  link.click();
                                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                                })
                              }
                            >
                              <TbDownload size={16} aria-hidden="true" />
                              Tải xuống
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Empty
                        title="Không có tệp đính kèm"
                        description={`Lần gửi ${submission.round} không đính kèm tệp tài liệu.`}
                      />
                    )}
                  </section>
                ),
              },
              {
                id: 'activity',
                label: decisions.length ? `Lịch sử xử lý (${decisions.length})` : 'Lịch sử xử lý',
                content: (
                  <section className="panel panel-pad request-detail-history">
                    <h2>Quyết định phê duyệt · Lần gửi {submission.round}</h2>
                    {decisions.length ? (
                      <ol className="timeline">
                        {decisions.map(({ stepName, task }) => (
                          <li key={task.id}>
                            <span className="timeline-dot" />
                            <div className="lookup-timeline-head">
                              <b>{stepName}</b>
                              <Badge status={displayStatus(task.status)} />
                            </div>
                            <p>{task.actor?.user.fullName ?? task.assignee.user.fullName}</p>
                            <time>{fmtDate(task.decidedAt, true)}</time>
                            {(task.feedback || task.decisionComment) && (
                              <blockquote>{task.feedback || task.decisionComment}</blockquote>
                            )}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <Empty
                        title="Chưa có quyết định phê duyệt"
                        description={`Lần gửi ${submission.round} chưa ghi nhận quyết định hoàn tất.`}
                      />
                    )}
                  </section>
                ),
              },
            ]}
          />

          <aside className="request-detail-aside no-print">
            <section className="panel panel-pad request-detail-summary cloud-surface">
              <div className="request-detail-status">
                <h2>Thông tin hồ sơ</h2>
                <Badge status={displayStatus(data.status)} />
              </div>

              {data.submissions.length > 1 && (
                <div className="lookup-round-box">
                  <label className="field-label">
                    Lần gửi đang xem
                    <select
                      value={submission.round}
                      onChange={(event) => setRound(Number(event.target.value))}
                    >
                      {data.submissions.map((item, index) => (
                        <option key={item.round} value={item.round}>
                          Lần {item.round}
                          {index === 0 ? ' (mới nhất)' : ''} · {fmtDate(item.submittedAt, true)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <dl className="definition-list">
                <div>
                  <dt>
                    <span>Mã yêu cầu</span>
                  </dt>
                  <dd>
                    <b className="mono">{code}</b>
                  </dd>
                </div>
                <div>
                  <dt>
                    <span>Người gửi</span>
                  </dt>
                  <dd>
                    <b>{requesterName}</b>
                  </dd>
                </div>
                <div>
                  <dt>
                    <span>Đơn vị</span>
                  </dt>
                  <dd>
                    <b>{unitName}</b>
                  </dd>
                </div>
                <div>
                  <dt>
                    <span>Phiên bản mẫu</span>
                  </dt>
                  <dd>
                    <b>Phiên bản {data.templateVersion}</b>
                  </dd>
                </div>
                {data.workflow && (
                  <div>
                    <dt>
                      <span>Quy trình áp dụng</span>
                    </dt>
                    <dd>
                      <b>Phiên bản {data.workflow.version}</b>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>
                    <span>Thời điểm gửi lần {submission.round}</span>
                  </dt>
                  <dd>
                    <b>{fmtDate(submission.submittedAt, true)}</b>
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      )}
    </section>
  );
}
