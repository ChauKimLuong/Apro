'use client';

import Link from 'next/link';
import {
  TbArrowRight,
  TbArrowUpRight,
  TbCheck,
  TbFileDescription,
  TbFiles,
  TbInbox,
  TbPlus,
} from 'react-icons/tb';
import { Badge, ErrorBox, Loading } from '@/components/shared';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { requestHref } from '@/features/requests/request-navigation';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import styles from './dashboard.module.css';
import { WorkloadChart } from './workload-chart';
import { useCallback } from 'react';
import type { DashboardData } from '../api';
import { loadAproDashboard } from '../apro-dashboard';

const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value);

export function Dashboard() {
  const { actor } = useSession();
  const permanent = can(actor, 'REQUEST_APPROVE');
  const loader = useCallback(
    (_path: string, signal: AbortSignal) => loadAproDashboard(actor, signal),
    [actor],
  );
  const { data: d, error, loading, reload } = useResource<DashboardData>('dashboard', loader);
  if (loading) return <Loading />;
  if (error || !d)
    return (
      <div className={`${styles.desk} ${styles.error}`}>
        <ErrorBox message={error || 'Chưa tải được tổng quan công việc.'} />
        <button className={styles.textLink} onClick={reload}>
          Thử lại
        </button>
      </div>
    );

  const approver = permanent || (actor.hasDelegatedTasks && d.pendingInbox>0);
  const queue = approver ? d.inbox : d.personalQueue;
  const stats = [
    {
      value: approver ? d.pendingInbox : d.mine.DRAFT,
      label: approver ? 'Cần bạn xử lý' : 'Bản nháp của tôi',
      icon: approver ? TbInbox : TbFileDescription,
    },
    {
      value: Object.values(d.mine).reduce((sum, value) => sum + value, 0),
      label: 'Yêu cầu của tôi',
      icon: TbFiles,
    },
  ];

  return (
    <div className={styles.desk}>
      <header className={styles.intro}>
        <h1>Tổng quan công việc</h1>
        {can(actor, 'REQUEST_CREATE') && (
          <Link className={styles.create} href="/requests/new">
            <TbPlus size={18} aria-hidden="true" /> Tạo yêu cầu
          </Link>
        )}
        <dl className={styles.stats} aria-label="Chỉ số công việc">
          {stats.map(({ icon: Icon, label, value }, index) => (
            <div key={label} className={index === 0 ? styles.statLead : undefined}>
              <dt>
                <Icon size={19} aria-hidden="true" />
                {label}
              </dt>
              <dd><Link aria-label={label} href={index===1?'/requests':approver?'/inbox':'/requests?status=DRAFT'}>{number(value).padStart(2,'0')}</Link></dd>
            </div>
          ))}
        </dl>
      </header>
      <nav aria-label="Yêu cầu theo trạng thái" className={styles.breakdown}>
      {([['PENDING','Chờ duyệt'],['BLOCKED','Tạm dừng'],['RETURNED','Cần bổ sung'],['APPROVED','Đã duyệt'],['REJECTED','Từ chối'],['CANCELLED','Đã hủy']] as const).map(([key,label])=>
       <Link key={key} href={'/requests?status='+key}>{label}<b>{d.mine[key]??0}</b></Link>)}
      </nav>

      {!(approver && queue.length) && <WorkloadChart activity={d} />}

      <div className={styles.workarea}>
        <div className={styles.queueColumn}>
        <section className={styles.focus} aria-labelledby="desk-focus-title">
          <div className={styles.sectionHead}>
            <h2 id="desk-focus-title">
              {approver ? 'Cần bạn phê duyệt' : 'Yêu cầu đang theo dõi'}
            </h2>
            <Link className={styles.textLink} href={approver ? '/inbox' : '/requests'}>
              {approver ? 'Mở hộp duyệt' : 'Xem yêu cầu'}{' '}
              <TbArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <p className={styles.sectionNote}>
            {approver
              ? 'Các hồ sơ đang chờ quyết định của bạn.'
              : 'Các yêu cầu gần đây của bạn chưa hoàn tất.'}
          </p>
          {queue.length ? (
            <ol className={styles.queue}>
              {queue.map((request) => (
                <li key={request.id}>
                  <Link
                    className={styles.queueRow}
                    href={requestHref(request.id, approver ? 'inbox' : 'requests')}
                  >
                    <TbFileDescription
                      className={styles.requestIcon}
                      size={19}
                      aria-hidden="true"
                    />
                    <div className={styles.requestInfo}>
                      <h3>{request.form_name}</h3>
                      <p>
                        {request.requester_name}
                        <span aria-hidden="true"> · </span>
                        {request.submitted_at ? 'Gửi ' : 'Tạo '}
                        {fmtDate(request.submitted_at || request.created_at)}
                        {request.dueAt && <> · Hạn {fmtDate(request.dueAt, true)}</>}
                      </p>
                    </div>
                    <span className={styles.openRequest}>
                      <span>Mở yêu cầu</span>
                      <TbArrowUpRight size={21} aria-hidden="true" />
                    </span>
                  </Link>
                  {!approver && (
                    <div className={styles.queueStatus}>
                      <Badge status={request.blocked ? 'BLOCKED' : request.status} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <div className={styles.cleared}>
              <span className={styles.checkmark}>
                <TbCheck size={25} aria-hidden="true" />
              </span>
              <h3>
                {approver ? 'Mọi việc đã được xử lý.' : 'Chưa có yêu cầu trong cập nhật gần đây.'}
              </h3>
              <p>
                {approver
                  ? 'Khi có yêu cầu cần bạn duyệt, hồ sơ sẽ xuất hiện ở đây.'
                  : 'Mở danh sách yêu cầu để xem toàn bộ hồ sơ của bạn.'}
              </p>
              <Link className={styles.textLink} href="/requests">
                Xem yêu cầu của tôi <TbArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          )}
          {queue.length > 0 && (
            <div className={styles.queueFoot}>
              <span>
                {approver
                  ? `${queue.length} / ${number(d.pendingInbox)} yêu cầu chờ bạn duyệt`
                  : `${queue.length} yêu cầu trong cập nhật gần đây`}
              </span>
            </div>
          )}
        </section>
        <section className={styles.recent} aria-labelledby="desk-recent-title">
        <div className={styles.sectionHead}>
          <h2 id="desk-recent-title">Yêu cầu gần đây</h2>
          <Link className={styles.textLink} href="/requests">
            Xem tất cả <TbArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        {d.recent.length ? (
          <div className={styles.ledger}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Hồ sơ yêu cầu</th>
                  <th scope="col">Người gửi</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Ngày tạo</th>
                  <th scope="col">
                    <span className="sr-only">Chi tiết</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.recent.map((request) => (
                  <tr key={request.id}>
                    <td>
                      <Link className={styles.ledgerTitle} href={'/requests/' + request.id}>
                        {request.form_name}
                      </Link>
                    </td>
                    <td className={styles.sender}>{request.requester_name}</td>
                    <td>
                      <Badge status={request.blocked ? 'BLOCKED' : request.status} />
                    </td>
                    <td className={styles.date}>{fmtDate(request.created_at)}</td>
                    <td>
                      <Link
                        className={styles.detailLink}
                        href={'/requests/' + request.id}
                        aria-label={'Xem ' + request.form_name}
                      >
                        <TbArrowUpRight size={19} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.noRecent}>
            <p>Chưa có yêu cầu trong không gian của bạn.</p>
            {can(actor, 'REQUEST_CREATE') && (
              <Link className={styles.textLink} href="/requests/new">
                Tạo yêu cầu đầu tiên <TbPlus size={17} aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </section>
        </div>
        <aside className={styles.rail} aria-label="Góc làm việc và thống kê">
          {approver && <dl className={styles.indicators}>
            <div><dt>Nhiệm vụ quá hạn</dt><dd>{d.overdueInbox??0}</dd></div>
          </dl>}
          <section aria-labelledby="desk-shortcuts-title">
            <h2 id="desk-shortcuts-title" className={styles.railTitle}>
              Tiếp tục từ đây
            </h2>
            <nav className={styles.shortcuts} aria-label="Lối tắt công việc">
              <Link href="/requests">
                <span>Theo dõi yêu cầu</span>
                <TbArrowUpRight size={18} aria-hidden="true" />
              </Link>
              {can(actor, 'FORM_VIEW') && (
                <Link href="/forms">
                  <span>Chọn biểu mẫu</span>
                  <TbArrowUpRight size={18} aria-hidden="true" />
                </Link>
              )}
              {can(actor, 'FORM_CREATE') && (
                <Link href="/forms/new">
                  <span>Tạo mẫu đơn mới</span>
                  <TbPlus size={18} aria-hidden="true" />
                </Link>
              )}
              {can(actor,'TASK_DELEGATE') && <Link href="/delegations">Ủy quyền phê duyệt<TbArrowUpRight size={18}/></Link>}
              {can(actor,'METRICS_VIEW') && <Link href="/metrics">Báo cáo thời hạn<TbArrowUpRight size={18}/></Link>}
              <Link href="/notifications">
                <span>Thông báo của bạn</span>
                <TbArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </nav>
          </section>
        </aside>
      </div>
      {approver && queue.length > 0 && <WorkloadChart activity={d} />}
    </div>
  );
}
