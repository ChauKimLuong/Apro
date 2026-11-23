'use client';

import { Empty, ErrorBox, Loading, Pagination, Search } from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { downloadCsv } from '@/lib/format/csv';
import { eventLabels } from '@/lib/format/labels';
import { TbClock, TbDownload, TbGitBranch, TbShieldCheck } from 'react-icons/tb';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import '@/components/shared/directory-page.css';
import './audit.css';

type AuditLog = {
  id: string;
  event_type: string;
  occurred_at: string;
  actor_name: string | null;
  request_id: string | null;
  request_code: string | null;
  form_name: string | null;
  details: Record<string, unknown> | null;
};
type AuditPage = { items: AuditLog[]; total: number; page: number; pageSize: number };

async function loadAudit(path: string, signal?: AbortSignal): Promise<AuditPage> {
  const params = new URLSearchParams(path);
  const requestId = params.get('requestId');
  const event = params.get('event');
  const page = Number(params.get('page')) || 1;
  const pageSize = 10;
  const response = await api<{ data: { id: string; actorName: string; eventType: string; occurredAt: string; details?: Record<string, unknown> }[] }>(
    'requests/' + encodeURIComponent(requestId ?? '') + '/audit-logs', 'GET', undefined, { signal },
  );
  const logs: AuditLog[] = response.data.filter((item) => !event || item.eventType === event).map((item) => ({
    id: item.id, event_type: item.eventType, occurred_at: item.occurredAt, actor_name: item.actorName,
    request_id: requestId, request_code: requestId, form_name: null, details: item.details ?? null,
  }));
  return { items: logs.slice((page - 1) * pageSize, page * pageSize), total: logs.length, page, pageSize };
}
const detailLabels: Record<string, string> = {
  comment: 'Nhận xét',
  reason: 'Lý do',
  status: 'Trạng thái',
  from: 'Trước thay đổi',
  to: 'Sau thay đổi',
  version: 'Phiên bản',
  round: 'Vòng gửi',
  name: 'Tên',
};

export function Audit() {
  const [page, setPage] = useState(1),
    [event, setEvent] = useState(''),
    [search, setSearch] = useState(''),
    [query, setQuery] = useState('');
  const action = useAction();
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const validRequest = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query);
  const resource = useResource<AuditPage>(validRequest
    ? new URLSearchParams({ page: String(page), event, requestId: query }).toString()
    : null, loadAudit);
  const loading = resource.loading || search.trim() !== query;
  const hasFilters = Boolean(query || search.trim() || event);
  useEffect(() => {
    if (resource.loading || resource.error || !resource.data) return;
    const last = Math.max(1, Math.ceil(resource.data.total / resource.data.pageSize));
    if (page > last) setPage(last);
  }, [resource.data, resource.loading, resource.error, page]);
  function clearFilters() {
    setSearch('');
    setQuery('');
    setEvent('');
    setPage(1);
  }
  async function exportLogs() {
    await action.run(async () => {
      const rows: AuditLog[] = [];
      let next = 1;
      while (true) {
        const result = await loadAudit(new URLSearchParams({ page: String(next++), event, requestId: query }).toString());
        rows.push(...result.items);
        if (rows.length >= result.total || !result.items.length) break;
      }
      downloadCsv(
        'orva-nhat-ky.csv',
        ['Thời gian', 'Người thao tác', 'Sự kiện', 'Mã yêu cầu', 'Biểu mẫu', 'Chi tiết'],
        rows.map((log) => [
          fmtDate(log.occurred_at, true),
          log.actor_name,
          eventLabels[log.event_type] || log.event_type,
          log.request_code,
          log.form_name,
          JSON.stringify(log.details || {}),
        ]),
      );
    }, 'Đã xuất nhật ký.');
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách tra cứu nhật ký hoạt động">
        Dán ID từ đường dẫn chi tiết đơn để xem các sự kiện trong phạm vi được cấp quyền. Xuất CSV áp dụng cho toàn bộ kết quả đang lọc.
      </HelpPopover>
      <button
        type="button"
        className="button"
        disabled={action.busy || loading || Boolean(resource.error) || !resource.data?.total}
        onClick={exportLogs}
      >
        <TbDownload size={18} aria-hidden="true" />
        {action.busy ? 'Đang xuất…' : 'Xuất CSV'}
      </button>
    </>
  );
  return (
    <section className="directory-page workspace-list activity-audit" aria-label="Nhật ký hoạt động">
      <h1 className="sr-only">Nhật ký hoạt động</h1>
      <ErrorBox message={resource.error || action.error || (query && !validRequest ? 'Vui lòng nhập ID đơn hợp lệ.' : '')} />
      <div className="directory-toolbar" role="group" aria-label="Tìm và lọc nhật ký">
        <Search
          size="large"
          value={search}
          onChange={setSearch}
          placeholder="Nhập ID đơn để xem nhật ký"
        />
        <FilterSelect
          size="large"
          label="Loại sự kiện"
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả sự kiện</option>
          {Object.entries(eventLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
        {hasFilters && (
          <button type="button" className="button" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}
        <span className="directory-count" role="status">
          {!loading && !resource.error && resource.data && `${resource.data.total} hoạt động`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel audit-results" aria-busy={loading}>
        <div className="audit-results-heading">
          <h2>Hoạt động đã ghi nhận</h2>
          <span>
            <TbShieldCheck size={16} aria-hidden="true" />
            Chỉ xem
          </span>
        </div>
        {loading ? (
          <Loading />
        ) : resource.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={resource.reload}>
              Thử lại
            </button>
          </div>
        ) : resource.data?.items.length ? (
          <>
            <div className="audit-events">
              {resource.data.items.map((log) => (
                <article className="audit-event" key={log.id}>
                  <span className="audit-event-icon">
                    {log.event_type.startsWith('WORKFLOW') ? (
                      <TbGitBranch size={20} aria-hidden="true" />
                    ) : (
                      <TbClock size={20} aria-hidden="true" />
                    )}
                  </span>
                  <div className="audit-event-content">
                    <div className="audit-event-heading">
                      <h3>{eventLabels[log.event_type] || log.event_type}</h3>
                      <time dateTime={log.occurred_at}>{fmtDate(log.occurred_at, true)}</time>
                    </div>
                    <div className="audit-event-meta">
                      <strong>{log.actor_name || 'Hệ thống'}</strong>
                      {log.form_name && <span>{log.form_name}</span>}
                      {log.request_code && log.request_id && (
                        <Link href={'/requests/' + log.request_id} className="audit-request-link">
                          {log.request_code}
                        </Link>
                      )}
                    </div>
                    {log.details && Object.keys(log.details).length > 0 && (
                      <details className="audit-event-details">
                        <summary>Xem chi tiết sự kiện</summary>
                        <dl>
                          {Object.entries(log.details).map(([key, value]) => (
                            <div key={key}>
                              <dt>{detailLabels[key] || key}</dt>
                              <dd>
                                {value === null ? (
                                  '—'
                                ) : typeof value === 'object' ? (
                                  <pre>{JSON.stringify(value, null, 2)}</pre>
                                ) : (
                                  String(value)
                                )}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <Pagination {...resource.data} onChange={setPage} />
          </>
        ) : (
          <Empty
            title={hasFilters ? 'Không tìm thấy hoạt động' : 'Chưa có hoạt động'}
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại nhật ký.'
                : 'Những thay đổi trên yêu cầu và quy trình sẽ được ghi nhận tại đây.'
            }
            action={
              hasFilters && (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )
            }
          />
        )}
      </div>
    </section>
  );
}
