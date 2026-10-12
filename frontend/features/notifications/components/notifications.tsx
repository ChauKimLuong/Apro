'use client';

import { Empty, ErrorBox, Loading, PageHeader, Pagination, Search } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { api } from '@/lib/api/client';
import { useNotifications } from '../notifications-provider';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import {
  TbArrowRight,
  TbBell,
  TbChecks,
  TbCircleCheck,
  TbCircleX,
  TbMail,
  TbMailOpened,
} from 'react-icons/tb';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import '@/components/shared/directory-page.css';
import './notifications.css';
import type { NotificationItem } from '../types';

export function Notifications() {
  const resource = useNotifications(),
    action = useAction(),
    router = useRouter();
  const [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const data = resource.data || [];
  const unread = data.filter((item) => !item.read_at).length;
  const query = normalizeSearchText(search.trim());
  const rows = data.filter(
    (item) =>
      (filter === 'all' || !item.read_at) &&
      normalizeSearchText(item.title + ' ' + item.message).includes(query),
  );
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const visible = rows.slice((current - 1) * 10, current * 10);
  function changed() {
    window.dispatchEvent(new Event('flowpilot:notifications-changed'));
  }
  async function markAll() {
    await action.run(async () => {
      await api('notifications/all/read', 'POST');
      const readAt = new Date().toISOString();
      resource.setData(
        (items) => items?.map((item) => ({ ...item, read_at: item.read_at || readAt })) ?? null,
      );
      changed();
    }, 'Đã đánh dấu tất cả là đã đọc.');
  }
  async function open(item: NotificationItem) {
    await action.run(async () => {
      if (!item.read_at) {
        await api('notifications/' + item.id + '/read', 'POST');
        resource.setData(
          (items) =>
            items?.map((row) =>
              row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row,
            ) ?? null,
        );
        changed();
      }
      if (item.form_template_id) router.push('/forms');
      else if (item.request_id) router.push('/requests/' + item.request_id);
    });
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách sử dụng thông báo">
        Mở thông báo để xem yêu cầu hoặc biểu mẫu liên quan. Thông báo chưa đọc được đánh dấu màu
        xanh. Bạn có thể lọc chưa đọc hoặc đánh dấu tất cả là đã đọc.
      </HelpPopover>
      <button
        type="button"
        className="button"
        disabled={action.busy || resource.loading || Boolean(resource.error) || unread === 0}
        onClick={markAll}
      >
        <TbChecks size={19} aria-hidden="true" />
        {action.busy ? 'Đang cập nhật…' : 'Đánh dấu tất cả đã đọc'}
      </button>
    </>
  );
  return (
    <section className="directory-page notifications-page" aria-label="Thông báo">
      <PageHeader hideTitle title="Thông báo" />
      <ErrorBox message={resource.error || action.error} />
      <div className="directory-tabs" role="group" aria-label="Lọc trạng thái thông báo">
        <button
          type="button"
          aria-pressed={filter === 'all'}
          onClick={() => {
            setFilter('all');
            setPage(1);
          }}
        >
          <TbMailOpened size={18} aria-hidden="true" />
          Tất cả
          {!resource.loading && !resource.error && (
            <span className="directory-tab-count">{data.length}</span>
          )}
        </button>
        <button
          type="button"
          aria-pressed={filter === 'unread'}
          onClick={() => {
            setFilter('unread');
            setPage(1);
          }}
        >
          <TbMail size={18} aria-hidden="true" />
          Chưa đọc
          {!resource.loading && !resource.error && (
            <span className="directory-tab-count">{unread}</span>
          )}
        </button>
      </div>
      <div className="directory-toolbar" role="group" aria-label="Tìm thông báo">
        <Search
          size="large"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Tìm theo tiêu đề hoặc nội dung thông báo…"
        />
        <span className="directory-count" role="status">
          {!resource.loading && !resource.error && `${rows.length} thông báo`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel notices-results" aria-busy={resource.loading}>
        {resource.loading ? (
          <Loading />
        ) : resource.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={resource.reload}>
              Thử lại
            </button>
          </div>
        ) : visible.length ? (
          <>
            <div>
              {visible.map((item) => {
                const approved = item.type.includes('APPROVED'),
                  rejected = item.type.includes('REJECTED');
                const Icon = approved ? TbCircleCheck : rejected ? TbCircleX : TbBell;
                return (
                  <button
                    type="button"
                    className={`notice-row ${!item.read_at ? 'is-unread' : ''}`}
                    disabled={action.busy}
                    key={item.id}
                    onClick={() => open(item)}
                  >
                    <span
                      className={`notice-icon ${approved ? 'is-approved' : rejected ? 'is-rejected' : ''}`}
                    >
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <span className="notice-content">
                      <span className="notice-heading">
                        <strong>{item.title}</strong>
                        {!item.read_at && <span className="notice-unread-label">Chưa đọc</span>}
                      </span>
                      <span className="notice-message">{item.message}</span>
                      <time dateTime={item.created_at}>{fmtDate(item.created_at, true)}</time>
                    </span>
                    {(item.request_id || item.form_template_id) && (
                      <TbArrowRight className="notice-arrow" size={18} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
            <Pagination page={current} total={rows.length} pageSize={10} onChange={setPage} />
          </>
        ) : (
          <Empty
            title={
              query
                ? 'Không tìm thấy thông báo'
                : filter === 'unread'
                  ? 'Bạn đã đọc hết thông báo'
                  : 'Chưa có thông báo'
            }
            description={
              query
                ? 'Thử từ khóa khác để tìm lại thông báo.'
                : 'Khi có cập nhật về yêu cầu hoặc công việc, thông báo sẽ xuất hiện tại đây.'
            }
            action={
              query && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                >
                  Xóa từ khóa
                </button>
              )
            }
          />
        )}
      </div>
    </section>
  );
}
