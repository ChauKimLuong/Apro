'use client';

import { Avatar, Badge, Empty } from '@/components/shared';
import { RequestSummary } from '@/features/requests/types';
import { requestHref, type RequestSource } from '../request-navigation';
import { fmtDate } from '@/lib/format';
import { TbArrowRight as ArrowRight } from 'react-icons/tb';
import Link from 'next/link';
export function RequestTable({
  items,
  compact = false,
  showApprover = false,
  handled = false,
  source = 'requests',
  returnTo,
  selection,
}: {
  items: RequestSummary[];
  compact?: boolean;
  showApprover?: boolean;
  handled?: boolean;
  source?: RequestSource;
  returnTo?: string;
  selection?: {
    summaries: Record<string, string>;
    pending: string[];
    choose: (r: RequestSummary) => void;
    describe: (r: RequestSummary) => string;
  };
}) {
  if (!items.length)
    return (
      <Empty
        title="Chưa có yêu cầu"
        description="Tạo yêu cầu đầu tiên hoặc thay đổi bộ lọc để xem kết quả."
      />
    );
  const detailHref = (id: string) => requestHref(id, source, { returnTo });
  const progressLabel = (r: (typeof items)[number]) => {
    if (r.blocked) return 'Chưa thể bắt đầu';
    if (r.status==='DRAFT') return 'Chưa gửi';
    if (r.status==='RETURNED') return 'Bổ sung hồ sơ';
    if (r.status==='PENDING') return 'Đang xử lý';
    if (r.decidedAt) return 'Hoàn tất ' + fmtDate(r.decidedAt,true);
    return 'Đã kết thúc';
  };
  return (
    <>
      <div className="table-scroll request-table">
        <table>
          <thead>
            <tr>
              <th>Yêu cầu</th>
              {!compact && <th>{showApprover ? 'Tiến trình' : 'Người gửi'}</th>}
              <th>{handled ? 'Quyết định' : 'Trạng thái'}</th>
              {showApprover && <th>Người xử lý</th>}
              {source === 'inbox' && !handled && <th>Hạn xử lý</th>}
              <th>{handled ? 'Ngày xử lý' : 'Ngày tạo'}</th>
              <th>
                <span className="sr-only">Chi tiết</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((r, index) => (
              <tr
                key={r.id}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.ctrlKey ||
                    event.metaKey ||
                    window.getSelection()?.toString() ||
                    (event.target as HTMLElement).closest('a,button,input')
                  )
                    return;
                  event.currentTarget.querySelector<HTMLAnchorElement>('a.table-title')?.click();
                }}
              >
                <td>
                  {selection && (
                    <label className="batch-check" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={selection.describe(r)}
                        checked={selection.pending.includes(r.id) || !!selection.summaries[r.id]}
                        disabled={selection.pending.includes(r.id)}
                        onChange={() => selection.choose(r)}
                      />{' '}
                      Dòng {index + 1}
                    </label>
                  )}
                  <Link
                    className="table-title"
                    target={selection ? '_blank' : undefined}
                    rel={selection ? 'noopener' : undefined}
                    href={detailHref(r.id)}
                  >
                    {r.form_name}
                  </Link>
                  {handled && r.request_code && <span className="subtext mono">{r.request_code}</span>}
                  {r.dateSummary && <span className="subtext">{r.dateSummary}</span>}
                  {selection?.summaries[r.id] && (
                    <span className="subtext">{selection.summaries[r.id]}</span>
                  )}
                </td>
                {!compact &&
                  (showApprover ? (
                    <td>{r.currentStep || (progressLabel(r))}</td>
                  ) : (
                    <td>
                      <div className="person-cell">
                        <Avatar id={r.requester_assignment_id} name={r.requester_name} small />
                        <div>
                          {r.requester_name}
                          <span className="subtext">{r.unit_name}</span>
                        </div>
                      </div>
                    </td>
                  ))}
                <td>
                  <Badge status={r.blocked ? 'BLOCKED' : r.status} />
                  {!showApprover && r.currentStep && (
                    <span className="subtext">{r.currentStep}</span>
                  )}
                </td>
                {showApprover && (
                  <td className="request-approver">
                    {r.blocked
                      ? 'Chưa thể phân công'
                      : r.status === 'PENDING'
                        ? r.approver_name || 'Xem tiến trình'
                        : ['DRAFT','RETURNED'].includes(r.status) ? 'Bạn' : r.approver_name || '—'}
                  </td>
                )}
                {source === 'inbox' && !handled && <td>{r.dueAt ? fmtDate(r.dueAt, true) : 'Chưa đặt hạn'}</td>}
                <td className="nowrap muted">{fmtDate(handled ? r.decidedAt : r.created_at, true)}</td>
                <td>
                  <Link
                    target={selection ? '_blank' : undefined}
                    rel={selection ? 'noopener' : undefined}
                    className="icon-button"
                    href={detailHref(r.id)}
                    aria-label={'Xem ' + r.form_name}
                  >
                    <ArrowRight size={18} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="request-cards" aria-label="Danh sách yêu cầu">
        {items.map((request) => (
          <li className="request-card" key={request.id}>
            {selection && (
              <label className="batch-check">
                <input
                  type="checkbox"
                  disabled={selection.pending.includes(request.id)}
                  checked={selection.pending.includes(request.id) || !!selection.summaries[request.id]}
                  onChange={() => selection.choose(request)}
                />
                {selection.describe(request)} {selection.summaries[request.id]}
              </label>
            )}
            <Link href={detailHref(request.id)} className="request-card-link">
              <span>
                <strong>{request.form_name}</strong>{request.dateSummary&&<small>{request.dateSummary}</small>}
                {handled && request.request_code && <small>{request.request_code}</small>}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <div className="request-card-meta">
              <Badge status={request.blocked ? 'BLOCKED' : request.status} />
              <span className="muted">{fmtDate(handled ? request.decidedAt : request.created_at)}</span>
            </div>
            {!compact && (
              <p className="subtext">
                {request.requester_name} · {request.unit_name}
              </p>
            )}
            {showApprover && !request.blocked && request.status === 'PENDING' && (
              <p className="subtext">
                Đang chờ duyệt · {request.approver_name || 'Đang phân công'}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
