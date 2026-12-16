'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, ErrorBox, Loading, Modal, Pagination } from '@/components/shared';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { requestReference } from '@/features/requests/api';

type Entry = {
  taskId: string;
  requestId: string;
  formName?: string;
  requesterName?: string;
  stepName: string;
  round: number;
  delegatedBy: string;
  delegatedTo: string;
  delegatedAt: string | null;
  status: string;
  comment: string | null;
  decidedAt: string | null;
};
const decisions: Record<string, string> = {
  APPROVED: 'đã duyệt',
  REJECTED: 'đã từ chối',
  REVISION_REQUESTED: 'đã yêu cầu bổ sung',
  PENDING: 'đang chờ xử lý',
  CANCELLED: 'đã dừng xử lý',
};
export function DelegationHistory({ side }: { side: 'given' | 'received' }) {
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState(1);
  const title = side === 'given' ? 'Lịch sử ủy quyền' : 'Lịch sử duyệt thay';
  const rows = useResource<Entry[]>(visible ? 'operations/delegations/history?side=' + side : null);
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={() => {
          setPage(1);
          setVisible(true);
        }}
      >
        {title}
      </button>
      {visible && (
        <Modal title={title} onClose={() => setVisible(false)}>
          <ErrorBox message={rows.error} />
          {rows.loading ? (
            <Loading />
          ) : !rows.data?.length ? (
            !rows.error && (
              <Empty
                title="Chưa có lịch sử"
                description={
                  side === 'given'
                    ? 'Các nhiệm vụ đã chuyển sẽ hiện tại đây.'
                    : 'Các quyết định bạn thực hiện thay người khác sẽ hiện tại đây.'
                }
              />
            )
          ) : (
            <>
              <ol className="timeline">
                {rows.data.slice((page - 1) * 6, page * 6).map((t) => (
                  <li key={t.taskId}>
                    <b>
                      {side === 'received' ? (
                        <Link className="text-link" href={'/inbox/' + t.taskId}>
                          {(t.formName || 'Yêu cầu').toLocaleUpperCase('vi')}
                        </Link>
                      ) : (
                        (t.formName || 'Yêu cầu').toLocaleUpperCase('vi')
                      )}{' '}
                    </b>
                    <p>
                      {t.requesterName && t.requesterName + ' · '}
                      {t.stepName} · Vòng {t.round}
                    </p>
                    <details className="subtext">
                      <summary>Thông tin tra cứu</summary>
                      {requestReference(t.requestId)}
                    </details>
                    <p>
                      {t.delegatedTo} {decisions[t.status] ?? t.status} theo ủy quyền của{' '}
                      {t.delegatedBy}
                    </p>
                    {t.delegatedAt && (
                      <p className="subtext">Chuyển lúc {fmtDate(t.delegatedAt, true)}</p>
                    )}
                    {t.decidedAt && (
                      <p className="subtext">Quyết định lúc {fmtDate(t.decidedAt, true)}</p>
                    )}
                    {t.comment && (
                      <blockquote style={{ overflowWrap: 'anywhere' }}>{t.comment}</blockquote>
                    )}
                  </li>
                ))}
              </ol>
              <Pagination total={rows.data.length} page={page} pageSize={6} onChange={setPage} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
