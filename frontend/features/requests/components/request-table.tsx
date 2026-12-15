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
  source = 'requests',
  returnTo,
}: {
  items: RequestSummary[];
  compact?: boolean;
  showApprover?: boolean;
  source?: RequestSource;
  returnTo?: string;
}) {
  if (!items.length)
    return (
      <Empty
        title="Chưa có yêu cầu"
        description="Tạo yêu cầu đầu tiên hoặc thay đổi bộ lọc để xem kết quả."
      />
    );
  const detailHref = (id: string) => requestHref(id, source, { returnTo });
  return (
    <>
      <div className="table-scroll request-table">
        <table>
          <thead>
            <tr>
              <th>Yêu cầu</th>
              {!compact && <th>{showApprover ? 'Bước hiện tại' : 'Người gửi'}</th>}
              <th>Trạng thái</th>
              {showApprover && <th>Người xử lý</th>}
              {source==='inbox' && <th>Hạn xử lý</th>}
              <th>Ngày tạo</th>
              <th>
                <span className="sr-only">Chi tiết</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} onClick={event=>{
                if(event.defaultPrevented || event.ctrlKey || event.metaKey || window.getSelection()?.toString() ||
                  (event.target as HTMLElement).closest('a,button,input')) return;
                event.currentTarget.querySelector<HTMLAnchorElement>('a.table-title')?.click();
              }}>
                <td>
                  <Link className="table-title" href={detailHref(r.id)}>
                    {r.form_name}
                  </Link>
                  <span className="subtext mono">{r.request_code || 'Chưa cấp mã · Bản nháp'}</span>
                </td>
                {!compact && (showApprover ? <td>{r.currentStep || (r.blocked ? 'Chưa thể bắt đầu' : '—')}</td> : (
                  <td>
                    <div className="person-cell">
                      <Avatar name={r.requester_name} small />
                      <div>
                        {r.requester_name}
                        <span className="subtext">{r.unit_name}</span>
                      </div>
                    </div>
                  </td>
                ))}
                <td>
                  <Badge status={r.blocked ? 'BLOCKED' : r.status} />
                  {!showApprover && r.currentStep && <span className="subtext">{r.currentStep}</span>}

                </td>
                {showApprover && (
                  <td className="request-approver">
                    {r.blocked ? 'Chưa thể phân công' : r.status === 'PENDING' ? r.approver_name || 'Xem tiến trình' : '—'}
                  </td>
                )}
                {source==='inbox' && <td>{r.dueAt ? fmtDate(r.dueAt,true) : 'Chưa đặt hạn'}</td>}
                <td className="nowrap muted">{fmtDate(r.created_at)}</td>
                <td>
                  <Link
                    className="icon-button"
                    href={detailHref(r.id)}
                    aria-label={'Xem ' + (r.request_code || r.form_name)}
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
            <Link href={detailHref(request.id)} className="request-card-link">
              <span>
                <strong>{request.form_name}</strong>
                <span className="subtext mono">{request.request_code || 'Chưa cấp mã · Bản nháp'}</span>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <div className="request-card-meta">
              <Badge status={request.blocked ? 'BLOCKED' : request.status} />
              <span className="muted">{fmtDate(request.created_at)}</span>
            </div>
            {!compact && (
              <p className="subtext">{request.requester_name} · {request.unit_name}</p>
            )}
            {showApprover && !request.blocked && request.status === 'PENDING' && (
              <p className="subtext">Đang chờ duyệt · {request.approver_name || 'Đang phân công'}</p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
