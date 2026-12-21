'use client';
import { api } from '@/lib/api/client';

import {
  Modal,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useNotifications } from '../notifications-provider';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import {
  TbSettings,
  TbArrowRight,
  TbBell,
  TbChecks,
  TbCircleCheck,
  TbCircleX,
  TbMail,
  TbMailOpened,
} from 'react-icons/tb';
import { useState } from 'react';
import '@/components/shared/directory-page.css';
import './notifications.css';
import type { NotificationItem } from '../types';

import { useResource } from '@/lib/api/use-resource';
const choices = {
  APPROVAL_REQUIRED: 'Cần duyệt',
  APPROVAL_REMINDER: 'Nhắc hạn',
  APPROVAL_OVERDUE: 'Quá hạn',
  REQUEST_APPROVED: 'Đã duyệt',
  REQUEST_REJECTED: 'Từ chối',
  REQUEST_REVISION_REQUESTED: 'Cần bổ sung',
};
function Alerts() {
  const [open, setOpen] = useState(false);
  const info = useResource<{ noticeSettings: { types: string[]; desktop: boolean } | null }>(
      'profile',
    ),
    action = useAction();
  const settings = info.data?.noticeSettings ?? { types: ['APPROVAL_REQUIRED'], desktop: false };
  return (
    <>
      <button type="button" className="button" onClick={() => setOpen(true)}>
        <TbSettings size={19} />
        Tùy chọn thông báo nổi
      </button>
      {open && (
        <Modal
          title="Tùy chọn thông báo nổi"
          onClose={() => {
            if (!action.busy) setOpen(false);
          }}
        >
          <div className="notice-editor">
            <p className="helper">
              Chọn thông báo hiện khi đang mở Apro. Hộp thư vẫn lưu đầy đủ lịch sử.
            </p>
            {info.data && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void action.run(async () => {
                    const desktop = data.has('desktop');
                    if (
                      desktop &&
                      (!('Notification' in window) ||
                        (await Notification.requestPermission()) !== 'granted')
                    )
                      throw Error(
                        'Hãy cho phép Chrome hiện thông báo hoặc bỏ chọn màn hình máy tính.',
                      );
                    await api('profile/alerts', 'PATCH', { types: data.getAll('type'), desktop });
                    info.reload();
                    setOpen(false);
                  }, 'Đã lưu tùy chọn.');
                }}
                className="notice-choices"
              >
                <h3>Loại thông báo</h3>
                {Object.entries(choices).map(([k, v]) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      name="type"
                      value={k}
                      defaultChecked={settings.types.includes(k)}
                    />{' '}
                    {v}
                  </label>
                ))}
                <h3>Kênh hiển thị</h3>
                <label className="notice-channel">
                  <input type="checkbox" name="desktop" defaultChecked={settings.desktop} /> Hiện
                  trên màn hình máy tính
                </label>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={action.busy}
                    onClick={() => setOpen(false)}
                  >
                    Hủy
                  </button>
                  <button className="button primary" disabled={action.busy}>
                    Lưu tùy chọn
                  </button>
                </div>
              </form>
            )}
            <ErrorBox message={action.error || info.error} />
          </div>
        </Modal>
      )}
    </>
  );
}
export function Notifications() {
  const resource = useNotifications(),
    action = useAction();
  const [selectedKind, setKind] = useState('');
  const [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const data = resource.data || [];
  const unread = resource.unread;
  const query = normalizeSearchText(search.trim());
  const hasTemplateNotifications = data.some((item) => Boolean(item.form_template_id));
  const kind = selectedKind === 'templates' && !hasTemplateNotifications ? '' : selectedKind;
  const rows = data.filter(
    (item) =>
      (filter === 'all' || !item.read_at) &&
      (!kind || (kind === 'requests' ? !!item.request_id : !!item.form_template_id)) &&
      normalizeSearchText(item.title + ' ' + item.message).includes(query),
  );
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const visible = rows.slice((current - 1) * 10, current * 10);
  async function markAll() {
    await action.run(async () => {
      await api('profile/read-all', 'PATCH');
      resource.reload();
    }, 'Đã đánh dấu tất cả là đã đọc.');
  }
  async function open(item: NotificationItem) {
    await action.run(() => resource.open(item));
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách sử dụng thông báo">
        Mở thông báo để xem yêu cầu hoặc biểu mẫu liên quan. Thông báo chưa đọc được đánh dấu màu
        xanh. Bạn có thể lọc chưa đọc hoặc đánh dấu tất cả là đã đọc.
      </HelpPopover>
      {unread > 0 && <button
        type="button"
        className="button"
        disabled={action.busy || resource.loading || Boolean(resource.error)}
        onClick={markAll}
      >
        <TbChecks size={19} aria-hidden="true" />
        {action.busy ? 'Đang cập nhật…' : 'Đánh dấu tất cả đã đọc'}
      </button>}
    </>
  );
  return (
    <section className="directory-page notifications-page" aria-label="Thông báo">
      <PageHeader hideTitle title="Thông báo" />
      <ErrorBox message={resource.error || action.error} />
      <div className="notice-navigation">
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
        <Alerts />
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
        <select
          aria-label="Nhóm thông báo"
          className="button"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả nội dung</option>
          <option value="requests">Yêu cầu</option>
          {hasTemplateNotifications && <option value="templates">Biểu mẫu</option>}
        </select>
        {(query || kind) && <span className="directory-count" role="status">
          {!resource.loading && !resource.error && `${rows.length} thông báo`}
        </span>}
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
                      {item.due_at && <span className="tag">Hạn xử lý · {fmtDate(item.due_at,true)}</span>}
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
              query || kind
                ? 'Không tìm thấy thông báo'
                : filter === 'unread'
                  ? 'Bạn đã đọc hết thông báo'
                  : 'Chưa có thông báo'
            }
            description={
              query || kind
                ? 'Thử từ khóa khác hoặc chọn tất cả nội dung.'
                : 'Khi có cập nhật về yêu cầu hoặc công việc, thông báo sẽ xuất hiện tại đây.'
            }
            action={
              (query || kind) && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setKind('');
                    setSearch('');
                    setPage(1);
                  }}
                >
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
