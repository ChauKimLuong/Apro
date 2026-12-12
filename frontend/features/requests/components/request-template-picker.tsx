'use client';

import { Empty, ErrorBox, Loading, PageHeader, Search } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import type { Template } from '@/features/forms/types';
import { normalizeSearchText } from '@/lib/format/search-text';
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
  const query = normalizeSearchText(search.trim());
  const matches = templates.filter((template) =>
    normalizeSearchText(`${template.name} ${template.code} ${template.description ?? ''}`).includes(
      query,
    ),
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
        title="Bạn muốn đề xuất điều gì?"
        actions={
          <HelpPopover label="Cách tạo yêu cầu từ biểu mẫu">
            Chọn mẫu phù hợp, điền thông tin rồi lưu nháp hoặc gửi phê duyệt. Nếu cần thiết kế mẫu
            mới, hãy mở Thư viện biểu mẫu.
          </HelpPopover>
        }
      />
      <div className="request-picker-controls cloud-surface">
        <Search
          value={search}
          onChange={setSearch}
          size="large"
          placeholder="Tìm theo tên hoặc mã biểu mẫu…"
        />
      </div>
      <ErrorBox message={error} />
      {loading ? (
        <Loading />
      ) : (
        <>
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
                      <small>{template.code}{template.workflow_status==='MISSING' && ' · Chỉ lưu nháp'}</small>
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
                      <button
                        className="request-template-card cloud-card"
                        type="button"
                        key={template.id}
                        onClick={() => onChoose(template)}
                      >
                        <span className="request-template-card-meta">
                          <span className="request-template-icon">
                            <Icon size={23} aria-hidden="true" />
                          </span>
                          <span>{label}</span>
                          <small>{template.code}</small>
                        </span>
                        <strong>{template.name}</strong>
                        {template.description && (
                          <span className="request-template-description">
                            {template.description}
                          </span>
                        )}
                        <span className="request-template-card-footer">
                          <span>
                            {template.fieldCount ?? template.fields.length}{' '}
                            trường thông tin
                          </span>
                          <span>
                            {template.workflow_status==='MISSING' ? 'Chỉ lưu nháp · Chưa có quy trình' : 'Chọn mẫu'} <TbArrowRight size={17} aria-hidden="true" />
                          </span>
                        </span>
                      </button>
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
