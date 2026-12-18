'use client';

import { Empty, ErrorBox, Loading, PageHeader, Search } from '@/components/shared';
import { CatalogCardCanopy } from '@/components/shared/catalog-card-canopy';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { Pagination } from '@/components/shared/pagination';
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

const PAGE_SIZE = 9;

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
  const [page, setPage] = useState(1);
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
  const usableTemplates = templates.filter((t) => t.workflow_status !== 'MISSING');
  const query = normalizeSearchText(search.trim());
  const nameCounts = new Map<string, number>();
  for(const t of usableTemplates) {
    const key=normalizeSearchText(t.name);
    nameCounts.set(key,(nameCounts.get(key)??0)+1);
  }
  const matches = usableTemplates.filter((template) =>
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
    .flatMap((id) => usableTemplates.find((template) => template.id === id) ?? [])
    .slice(0, 3);
  const hasFilters = Boolean(query);
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleTemplates = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function changeSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  return (
    <section className="request-picker" aria-label="Chọn biểu mẫu tạo yêu cầu">
      <PageHeader hideTitle title="Chọn biểu mẫu" />

      <div className="request-picker-toolbar cloud-surface" role="group" aria-label="Tìm và sắp xếp biểu mẫu">
        <Link
          href="/requests"
          className="icon-button request-picker-back"
          aria-label="Quay lại danh sách yêu cầu"
          title="Quay lại yêu cầu"
        >
          <TbArrowLeft size={18} aria-hidden="true" />
        </Link>

        <Search value={search} onChange={changeSearch} size="large" placeholder="Tìm theo tên đơn…" />

        <FilterSelect
          size="large"
          label="Sắp xếp biểu mẫu"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
        >
          <option value="popular">Sử dụng nhiều nhất</option>
          <option value="updated">Mới cập nhật</option>
          <option value="asc">Tên A → Z</option>
          <option value="desc">Tên Z → A</option>
        </FilterSelect>

        {!loading && !error && (
          <span className="request-picker-count" role="status">
            {matches.length} biểu mẫu
          </span>
        )}

        <div className="toolbar-actions">
          <HelpPopover label="Cách tạo yêu cầu từ biểu mẫu">
            Chỉ hiển thị các biểu mẫu đã ban hành và có quy trình phê duyệt đang hoạt động. Chọn
            mẫu để điền thông tin và gửi yêu cầu.
          </HelpPopover>
        </div>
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
                    <span>{template.name}</span>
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
                <div className="request-template-grid catalog-grid">
                  {visibleTemplates.map((template) => {
                    const { label, icon: Icon } = categoryFor(template);
                    const duplicateName = (nameCounts.get(normalizeSearchText(template.name)) ?? 0) > 1;
                    const isPinned = pinned.has(template.id);
                    return (
                      <article key={template.id} className="request-template-card catalog-card cloud-surface">
                        <CatalogCardCanopy code={template.code} statusLabel={label}>
                          <div className="request-picker-sheet" aria-hidden="true">
                            <span><Icon size={14} /></span>
                            <i /><i /><i />
                          </div>
                        </CatalogCardCanopy>
                        <h3 className="request-template-title" title={template.name}>{template.name}</h3>
                        {duplicateName && (
                          <div className="request-template-disambig">
                            <span>
                              {template.targetUnitName || 'Toàn tổ chức'}
                              {template.approvalPath?.length ? ' · ' + template.approvalPath.join(' → ') : ''}
                            </span>
                            {template.reviewedAt && (
                              <span>Duyệt {new Date(template.reviewedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</span>
                            )}
                          </div>
                        )}
                        {template.description && <p className="request-template-description">{template.description}</p>}
                        <div className="request-template-facts">
                          <span>{template.fieldCount ?? template.fields.length} trường thông tin</span>
                        </div>
                        <div className="request-template-card-footer">
                          <button
                            className="button request-template-choose"
                            type="button"
                            aria-label={'Tạo yêu cầu từ mẫu ' + template.name}
                            onClick={() => onChoose(template)}
                          >
                            Tạo yêu cầu <TbArrowRight size={17} aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          className="pin-action"
                          type="button"
                          aria-label={(isPinned ? 'Bỏ ghim ' : 'Ghim ') + template.name}
                          aria-pressed={isPinned}
                          disabled={!!pinning || !rank.has(template.id)}
                          onClick={() => pin(template.id)}
                        >
                          {isPinned ? <TbPinnedFilled size={17} aria-hidden="true" /> : <TbPin size={17} aria-hidden="true" />}
                        </button>
                      </article>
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
                          onClick={() => changeSearch('')}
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
              <Pagination totalPages={totalPages} currentPage={currentPage} onPageChange={setPage} />
            </section>
          )}
        </>
      )}
    </section>
  );
}
