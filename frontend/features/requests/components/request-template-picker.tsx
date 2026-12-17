'use client';

import { Empty, ErrorBox, Loading, PageHeader, Search } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import type { Template } from '@/features/forms/types';
import { normalizeSearchText } from '@/lib/format/search-text';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { TbPin, TbPinnedFilled } from 'react-icons/tb';
import Link from 'next/link';
import { useState } from 'react';
import {
  TbArrowLeft,
  TbArrowRight,
  TbBriefcase,
  TbCalendarOff,
  TbFileDescription,
  TbHistory,
  TbShoppingCart,
} from 'react-icons/tb';

const categories = [
  { label: 'Nghỉ phép', icon: TbCalendarOff },
  { label: 'Mua sắm', icon: TbShoppingCart },
  { label: 'Công tác', icon: TbBriefcase },
  { label: 'Khác', icon: TbFileDescription },
] as const;

function categoryFor(template: Template) {
  const key = normalizeSearchText(`${template.name} ${template.code}`);
  if (/\b(nghi phep|xin nghi|nghi viec rieng|nghi om|nghi khong luong|leave|bm-np)\b/.test(key))
    return categories[0];
  if (/\b(mua sam|mua hang|de nghi mua|dat mua|purchase|procurement|bm-ms)\b/.test(key))
    return categories[1];
  if (/\b(cong tac|business travel|travel|bm-ct)\b/.test(key)) return categories[2];
  return categories[3];
}

export function RequestTemplatePicker({
  templates,
  recentIds,
  loading,
  error,
  canCreateForm,
  onChoose,
}: {
  templates: Template[];
  recentIds: string[];
  loading: boolean;
  error: string;
  canCreateForm: boolean;
  onChoose: (template: Template) => void;
}) {
  const [search, setSearch] = useState('');
  const order = useResource<{ id: string; pinned: boolean }[]>('usage/order');
  const [sort, setSort] = useState('popular');
  const [pinning, setPinning] = useState('');
  const [pinError, setPinError] = useState('');
  const rank = new Map(order.data?.map((r, i) => [r.id, i]));
  const pinned = new Set(order.data?.filter((r) => r.pinned).map((r) => r.id));
  async function pin(id: string) {
    setPinning(id);
    setPinError('');
    try {
      const next = !pinned.has(id);
      await api('usage/favorites/' + id, 'POST', { pinned: next });
      order.setData((rows) => rows?.map((r) => (r.id === id ? { ...r, pinned: next } : r)) ?? null);
    } catch (e) {
      setPinError((e as Error).message);
    } finally {
      setPinning('');
    }
  }
  const query = normalizeSearchText(search.trim());
  const nameCounts = new Map<string, number>();
  for(const t of templates) {
    const key=normalizeSearchText(t.name);
    nameCounts.set(key,(nameCounts.get(key)??0)+1);
  }
  const matches = templates.filter((template) =>
    normalizeSearchText(`${template.name} ${template.targetUnitName ?? ''} ${template.description ?? ''}`).includes(
      query,
    ),
  );
  if (sort !== 'updated')
    matches.sort((a, b) =>
      sort === 'popular'
        ? (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)
        : a.name.localeCompare(b.name, 'vi') * (sort === 'asc' ? 1 : -1),
    );
  const recent = recentIds
    .flatMap((id) => templates.find((template) => template.id === id) ?? [])
    .slice(0, 3);
  const hasFilters = Boolean(query);

  return (
    <div className="request-picker">
      <Link href="/requests" className="back-link">
        <TbArrowLeft size={16} aria-hidden="true" /> Quay lại yêu cầu
      </Link>
      <PageHeader
        title="Chọn biểu mẫu"
        actions={
          <HelpPopover label="Cách tạo yêu cầu từ biểu mẫu">
            Chọn mẫu phù hợp, điền thông tin rồi lưu nháp hoặc gửi phê duyệt. Nếu cần thiết kế mẫu
            mới, hãy mở Thư viện biểu mẫu.
          </HelpPopover>
        }
      />
      <div className="request-picker-controls cloud-surface">
        <Search value={search} onChange={setSearch} size="large" placeholder="Tìm theo tên đơn…" />
        <select
          className="button"
          aria-label="Sắp xếp biểu mẫu"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="popular">Sử dụng nhiều nhất</option>
          <option value="updated">Mới cập nhật</option>
          <option value="asc">Tên A → Z</option>
          <option value="desc">Tên Z → A</option>
        </select>
      </div>
      <ErrorBox message={error || order.error || pinError} />
      {loading ? (
        <Loading />
      ) : (
        <>
          {!hasFilters && pinned.size > 0 && (
            <section className="request-recent">
              <h2>
                <TbPinnedFilled /> Đã ghim
              </h2>
              <div className="request-recent-list">
                {matches
                  .filter((t) => pinned.has(t.id))
                  .map((t) => (
                    <button
                      className="button request-recent-item"
                      key={t.id}
                      onClick={() => onChoose(t)}
                    >
                      <TbFileDescription />
                      <span>{t.name}</span>
                      <TbArrowRight />
                    </button>
                  ))}
              </div>
            </section>
          )}
          {!hasFilters && recent.length > 0 && (
            <section className="request-recent" aria-labelledby="request-recent-title">
              <h2 id="request-recent-title">
                <TbHistory size={19} aria-hidden="true" /> Dùng gần đây
              </h2>
              <div className="request-recent-list">
                {recent.map((template) => (
                  <button
                    key={template.id}
                    className="button request-recent-item"
                    type="button"
                    onClick={() => onChoose(template)}
                  >
                    <TbFileDescription size={19} aria-hidden="true" />
                    <span>
                      {template.name}
                      {template.workflow_status === 'MISSING' && <small>Chỉ lưu nháp</small>}
                    </span>
                    <TbArrowRight size={17} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}
          {(matches.length > 0 || !error) && (
            <section className="request-template-results" aria-labelledby="request-templates-title">
              <div className="request-results-heading">
                <h2 id="request-templates-title">
                  {hasFilters ? 'Kết quả tìm mẫu' : 'Biểu mẫu sẵn dùng'}
                </h2>
                <span role="status">{matches.length} biểu mẫu</span>
              </div>
              {matches.length > 0 ? (
                <div className="request-template-grid">
                  {matches.map((template) => {
                    const { label, icon: Icon } = categoryFor(template);
                    return (
                      <div key={template.id} className="pin-wrap">
                        <button
                          className="request-template-card cloud-card"
                          type="button"
                          onClick={() => onChoose(template)}
                        >
                          <span className="request-template-card-meta">
                            <span className="request-template-icon">
                              <Icon size={23} aria-hidden="true" />
                            </span>
                            <span>{label}</span>
                          </span>
                          <strong>{template.name}</strong>
                          {(nameCounts.get(normalizeSearchText(template.name))??0)>1 && (
                            <small style={{display:"grid",gap:4,color:"var(--muted)",fontSize:13}}>
                              {template.targetUnitName || 'Toàn tổ chức'}
                              {template.approvalPath?.length ? ' · '+template.approvalPath.join(' → ') : ''}
                              {template.reviewedAt && <span>Duyệt {new Date(template.reviewedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</span>}
                            </small>
                          )}
                          {template.description && (
                            <span className="request-template-description" title={template.description}>
                              {template.description}
                            </span>
                          )}
                          <span className="request-template-card-footer">
                            <span>
                              {template.fieldCount ?? template.fields.length} trường thông tin
                            </span>
                            <span>
                              {template.workflow_status === 'MISSING'
                                ? 'Chỉ lưu nháp · Chưa có quy trình'
                                : 'Chọn mẫu'}{' '}
                              <TbArrowRight size={17} aria-hidden="true" />
                            </span>
                          </span>
                        </button>
                        <button
                          className="pin-action"
                          type="button"
                          aria-label={
                            (pinned.has(template.id) ? 'Bỏ ghim ' : 'Ghim ') + template.name
                          }
                          aria-pressed={pinned.has(template.id)}
                          disabled={!!pinning || !rank.has(template.id)}
                          onClick={() => pin(template.id)}
                        >
                          {pinned.has(template.id) ? (
                            <TbPinnedFilled size={20} />
                          ) : (
                            <TbPin size={20} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="panel cloud-surface">
                  <Empty
                    title={hasFilters ? 'Không tìm thấy biểu mẫu' : 'Chưa có mẫu đơn sẵn dùng'}
                    description={
                      hasFilters
                        ? 'Thử từ khóa khác.'
                        : 'Mẫu đã ban hành và có quy trình hoạt động sẽ xuất hiện ở đây.'
                    }
                    action={
                      hasFilters ? (
                        <button
                          type="button"
                          className="button"
                          onClick={() => {
                            setSearch('');
                          }}
                        >
                          Xóa từ khóa
                        </button>
                      ) : (
                        canCreateForm && (
                          <Link className="button primary" href="/forms/new">
                            Tạo mẫu đơn mới
                          </Link>
                        )
                      )
                    }
                  />
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
