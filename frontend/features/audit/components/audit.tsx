'use client';

import { Empty, ErrorBox, Loading, Pagination, Search } from '@/components/shared';
import { DatePicker } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useSession } from '@/features/auth/hooks/use-session';
import { useResource } from '@/lib/api/use-resource';
import { downloadCsv } from '@/lib/format/csv';
import { requestReference } from '@/features/requests/api';
import { eventLabels, statusLabels } from '@/lib/format/labels';
import { TbClock, TbDownload, TbGitBranch } from 'react-icons/tb';
import Link from 'next/link';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import '@/components/shared/directory-page.css';
import './audit.css';

type AuditLog = {
  id: string;
  event_type: string;
  occurred_at: string;
  actor_name: string | null;
  canOpenRequest: boolean;
  request_id: string | null;
  request_code: string | null;
  form_name: string | null;
  details: Record<string, unknown> | null;
};
type AuditPage = { items: AuditLog[]; total: number; page: number; pageSize: number };

async function loadAudit(path: string, signal?: AbortSignal): Promise<AuditPage> {
  const params = new URLSearchParams(path);
  for (const key of ['event', 'requestId', 'search', 'actor', 'day']) if (!params.get(key)) params.delete(key);
  type Row = {
    id: string; actorName: string; eventType: string; occurredAt: string;
    canOpenRequest: boolean; requestId: string | null; templateName: string | null; details: AuditLog['details'];
  };
  const response = await api<Omit<AuditPage, 'items'> & {items: Row[]}>(
    'requests/audit-logs?' + params, 'GET', undefined, { signal },
  );
  return { ...response, items: response.items.map((item) => ({
    id: item.id, event_type: item.eventType, occurred_at: item.occurredAt, actor_name: item.actorName,
    canOpenRequest: item.canOpenRequest, request_id: item.requestId, request_code: item.requestId ? requestReference(item.requestId) : null,
    form_name: item.templateName?.toLocaleUpperCase('vi') ?? null, details: item.details,
  })) };
}
const detailLabels: Record<string, string> = {
  delegatedBy:'Người ủy quyền',delegatedTo:'Người nhận',actingName:'Người xử lý',decision:'Quyết định',
  ownerCode:'Mã người ủy quyền',delegateCode:'Mã người nhận',delegatedAt:'Chuyển lúc',startsAt:'Bắt đầu',endsAt:'Kết thúc',
  delegationId:'ID lịch',taskId:'ID nhiệm vụ',ownerAssignmentId:'Phân công gốc',delegateAssignmentId:'Phân công nhận',stepName:'Bước',stepIndex:'Thứ tự bước',
  templateVersion: 'Phiên bản mẫu',
  previousStatus: 'Trạng thái trước',
  baseVersion: 'Phiên bản gốc',
  targetOrganizationalUnitId: 'ID đơn vị áp dụng',
  submittedAt: 'Thời gian gửi',
  comment: 'Nhận xét',
  reason: 'Lý do',
  status: 'Trạng thái',
  from: 'Trước thay đổi',
  to: 'Sau thay đổi',
  version: 'Phiên bản',
  round: 'Vòng gửi',
  name: 'Tên',
};

const isId = (key:string) => /Id$/.test(key);
const auditTime = (value:string) => new Intl.DateTimeFormat('vi-VN',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Ho_Chi_Minh',
}).format(new Date(value));
function detailValue(key:string,value:string) {
  if (/^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))) return auditTime(value);
  if (['status','decision','previousStatus','from','to'].includes(key))
    return value==='REVISION_REQUESTED' ? 'Yêu cầu bổ sung' : statusLabels[value] ?? value;
  return value;
}

export function Audit() {
  const [advanced,setAdvanced]=useState(false);
  const [page, setPage] = useState(1),
    [actor,setActor] = useState(''), [day,setDay] = useState(''),
    [event, setEvent] = useState(''),
    [search, setSearch] = useState(()=>typeof window==='undefined' ? '' : new URLSearchParams(window.location.search).get('requestId') ?? ''),
    [query, setQuery] = useState('');
  const action = useAction();
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const validRequest = /^YC-[0-9a-f]{8}$/i.test(query) || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query);
  const paramsFor = (index: number) => new URLSearchParams({
    page: String(index), event, actor, day, [validRequest ? 'requestId' : 'search']: query,
  }).toString();
  const { refresh } = useSession();
  const [denied, setDenied] = useState(false);
  const readPage = useCallback(async (params: string, signal?: AbortSignal) => {
    try {
      return await loadAudit(params, signal);
    } catch (error) {
      if (!signal?.aborted && error instanceof ApiError && error.status === 403) setDenied(true);
      throw error;
    }
  }, []);
  const resource = useResource<AuditPage>(denied ? null : paramsFor(page), readPage);
  const refreshAccess = useEffectEvent(() => { void refresh(); });
  const reload = resource.reload;
  useEffect(() => {
    if (denied) {
      refreshAccess();
      return;
    }
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [denied, reload]);
  const loading = resource.loading || search.trim() !== query;
  const hasFilters = Boolean(actor || day || query || search.trim() || event);
  useEffect(() => {
    if (resource.loading || resource.error || !resource.data) return;
    const last = Math.max(1, Math.ceil(resource.data.total / resource.data.pageSize));
    if (page > last) setPage(last);
  }, [resource.data, resource.loading, resource.error, page]);
  if (denied) return <ErrorBox message="Phân công đang chọn không có quyền xem nhật ký." />;
  function clearFilters() {
    setActor(''); setDay('');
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
        const result = await readPage(paramsFor(next++));
        rows.push(...result.items);
        if (rows.length >= result.total || !result.items.length) break;
      }
      downloadCsv(
        'apro-nhat-ky.csv',
        ['Thời gian', 'Người thao tác', 'Sự kiện', 'Mã yêu cầu', 'Biểu mẫu', 'Chi tiết'],
        rows.map((log) => [
          auditTime(log.occurred_at),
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
        Nhật ký hiển thị các sự kiện trong phạm vi được cấp quyền. Tìm theo tên đơn có dấu hoặc không dấu. Xuất CSV áp dụng cho toàn bộ kết quả đang lọc.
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
      <ErrorBox message={resource.error || action.error} />

      <div className="directory-toolbar" role="group" aria-label="Tìm và lọc nhật ký">
        <Search
          size="large"
          value={search}
          onChange={value => setSearch(value.slice(0, 120))}
          placeholder="Tìm theo tên đơn hoặc biểu mẫu…"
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
          {Object.entries(eventLabels).filter(([key])=>['REQUEST_SUBMITTED','REQUEST_CANCELLED','TASK_RECALLED','ACCOUNT_CHANGED','SESSION_EVENT','ADMIN_CHANGE','AI_SETTINGS_CHANGED'].includes(key)||key==='TASK_TRANSFERRED' || key.startsWith('APPROVAL_TASK_') || key.startsWith('FORM_TEMPLATE_') || key==='WORKFLOW_STATUS_CHANGED' || key==='REQUEST_RESUBMITTED').map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
        <button className="button" type="button" aria-expanded={advanced} aria-controls="audit-options" onClick={()=>setAdvanced(!advanced)}>Lọc nâng cao {actor || day ? '· Đang lọc' : ''}</button>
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
      <div id="audit-options" hidden={!advanced} className="audit-more panel">
        <div className="actions">
          <label className="field-label">Người thao tác<input maxLength={120} type="search" value={actor} placeholder="Họ tên" onChange={e=>{setActor(e.target.value);setPage(1)}} /></label>
          <div className="field-label"><label htmlFor="audit-day">Ngày hoạt động (giờ Việt Nam)</label>
            <DatePicker id="audit-day" value={day} onChange={value=>{setDay(value);setPage(1)}}/>
          </div>
        </div>
      </div>
      {!advanced && (actor || day) && <small role="status" style={{overflowWrap:'anywhere'}}>{[actor && 'Người thao tác · ' + actor, day && 'Ngày · ' + day.split('-').reverse().join('/')].filter(Boolean).join(' / ')}</small>}
      <div className="panel audit-results" aria-busy={loading}>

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
                      <time dateTime={log.occurred_at}>{auditTime(log.occurred_at)}</time>
                    </div>
                    <div className="audit-event-meta">
                      <strong>{String(log.details?.actingName ?? log.actor_name ?? 'Hệ thống')}</strong>
                      {typeof log.details?.action==='string'&&<span>{log.details.action}</span>}
                      {log.event_type==='TASK_TRANSFERRED' && typeof log.details?.delegatedTo==='string' && <span>Chuyển cho {log.details.delegatedTo}</span>}
                      {log.event_type.startsWith('APPROVAL_TASK_') && typeof log.details?.delegatedBy==='string' && <span>Theo ủy quyền của {log.details.delegatedBy}</span>}
                      {log.form_name && <span>{log.form_name}</span>}
                      {log.request_code && log.request_id && (log.canOpenRequest ? (
                        <Link href={'/requests/' + log.request_id} className="audit-request-link">
                          Mở đơn
                        </Link>
                      ) : (
                        <button type="button" className="text-link" title="Lọc nhật ký theo đơn này"
                          onClick={() => { setSearch(log.request_code!); setEvent(''); setPage(1); }}>
                          Lọc theo đơn
                        </button>
                      ))}
                    </div>
                    {log.details && Object.keys(log.details).length > 0 && (
                      <details className="audit-event-details">
                        <summary>Xem chi tiết sự kiện</summary>
                        <dl>
                          {Object.entries(log.details).filter(([key])=>!isId(key)).map(([key, value]) => (
                            <div key={key}>
                              <dt>{detailLabels[key] || key}</dt>
                              <dd>
                                {value === null ? (
                                  '—'
                                ) : typeof value === 'object' ? (
                                  <pre>{JSON.stringify(value, null, 2)}</pre>
                                ) : (
                                  detailValue(key,String(value))
                                )}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        {Object.keys(log.details).some(isId) && <details>
                          <summary>Dữ liệu kỹ thuật</summary>
                          <dl>{Object.entries(log.details).filter(([key])=>isId(key)).map(([key,value])=>
                            <div key={key}><dt>{detailLabels[key] || key}</dt><dd><code>{String(value)}</code>
                            <button type="button" className="button" onClick={()=>action.run(()=>navigator.clipboard.writeText(String(value)), 'Đã sao chép mã.')}>Sao chép</button></dd></div>)}</dl>
                        </details>}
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
