'use client';

import {
  Badge,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { normalizeSearchText } from '@/lib/format/search-text';
import { workflowStepName } from '../lib/workflow-graph';
import type { WorkflowListItem } from '../types';
import { TbArrowRight, TbGitBranch, TbListDetails, TbVersions } from 'react-icons/tb';
import '@/components/shared/directory-page.css';

export type WorkflowLibraryFilters = { search: string; status: string; page: number };

export function WorkflowLibrary({
  workflows,
  busy,
  error,
  loading,
  canEdit,
  onOpen,
  onRetry,
  filters,
  onFiltersChange,
}: {
  workflows: WorkflowListItem[];
  busy: boolean;
  error: string;
  loading: boolean;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onRetry: () => void;
  filters: WorkflowLibraryFilters;
  onFiltersChange: (filters: WorkflowLibraryFilters) => void;
}) {
  const { search, status, page } = filters;
  const query = normalizeSearchText(search.trim());
  const filtered = workflows.filter(
    (item) =>
      normalizeSearchText(item.name + ' ' + item.code).includes(query) &&
      (!status || (status === 'UNPUBLISHED' ? !item.published_version : item.status === status)),
  );
  const groups = new Map<string,WorkflowListItem[]>();
  for (const item of filtered) {
    const key=item.form_template_id+':'+item.template_version;
    groups.set(key,[...(groups.get(key) ?? []),item]);
  }
  const rows = Array.from(groups.values());
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 6)));
  const hasFilters = Boolean(query || status);
  function clearFilters() {
    onFiltersChange({ search: '', status: '', page: 1 });
  }
  const pageActions = (
    <HelpPopover label="Cách quản lý quy trình phê duyệt">
      Mỗi biểu mẫu có quy trình riêng. Mở quy trình để xem hoặc cấu hình các bước, người duyệt và
      điều kiện. Kiểm tra, mô phỏng bản đang soạn rồi lưu nháp và ban hành; yêu cầu đang xử lý vẫn
      giữ phiên bản đã gửi.
    </HelpPopover>
  );
  return (
    <section className="directory-page workspace-list workflow-library-page" aria-label="Quy trình phê duyệt">
      <PageHeader hideTitle title="Quy trình phê duyệt" />
      <ErrorBox message={error} />
      <div className="directory-toolbar cloud-surface" role="group" aria-label="Tìm và lọc quy trình">
        <Search
          size="large"
          value={search}
          onChange={(value) => {
            onFiltersChange({ ...filters, search: value, page: 1 });
          }}
          placeholder="Tìm theo tên hoặc mã biểu mẫu…"
        />
        <FilterSelect
          size="large"
          label="Trạng thái quy trình"
          value={status}
          onChange={(event) => {
            onFiltersChange({ ...filters, status: event.target.value, page: 1 });
          }}
        >
          <option value="">Tất cả quy trình</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="INACTIVE">Ngừng hoạt động</option>
          <option value="UNPUBLISHED">Chưa ban hành</option>
        </FilterSelect>
        {hasFilters && (
          <button type="button" className="button workflow-filter-clear" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}
        <div className="toolbar-actions">
          <span className="directory-count" role="status">
            {!loading && !error && `${rows.length} quy trình`}
          </span>
          {pageActions}
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : error && !workflows.length ? (
        <div className="panel cloud-surface directory-retry">
          <button type="button" className="button" onClick={onRetry}>
            Thử lại
          </button>
        </div>
      ) : rows.length ? (
        <>
          <div className="workflow-catalog-grid">
            {rows.slice((current - 1) * 6, current * 6).map((versions) => {
              const item = versions.find(v=>v.status==='ACTIVE') ?? versions.find(v=>v.status==='DRAFT') ?? versions[0];
              const drafts = versions.filter(v=>v.status==='DRAFT' && v.id!==item.id);
              const steps = (item.published_definition || item.draft_definition)?.steps ?? [];
              const available = ['ACTIVE', 'INACTIVE'].includes(item.form_status);
              return (
                <article className="cloud-card workflow-catalog-card" key={item.id}>
                  <div className="workflow-catalog-top">
                    <span className="workflow-catalog-icon">
                      <TbGitBranch size={23} aria-hidden="true" />
                    </span>
                    <div>
                      <span className="mono">{item.code}</span>
                      <small>Mẫu phiên bản {item.template_version}</small>
                    </div>
                    <Badge status={item.status} />
                  </div>
                  <h2>{item.name}</h2>
                  <div className="workflow-catalog-facts">
                    <span>
                      <TbListDetails size={16} aria-hidden="true" />
                      {item.status === 'ACTIVE' ? 'Đang dùng' : item.status === 'DRAFT' ? 'Bản nháp' : 'Đã ngừng'} · {steps.length} bước
                    </span>
                    <span>
                      <TbVersions size={16} aria-hidden="true" />
                      {item.published_version
                        ? `Quy trình v${item.published_version}`
                        : 'Chưa ban hành'}
                    </span>
                  </div>
                  {steps.length ? (
                    <ol className="workflow-catalog-steps">
                      {steps.slice(0, 3).map((step, index) => (
                        <li key={step.id}>
                          <span>{index + 1}</span>
                          <div>
                            <b title={workflowStepName(step.name)}>{workflowStepName(step.name)}</b>
                            <small>
                              {step.mode === 'ALL'
                                ? 'Tất cả người duyệt đồng ý'
                                : 'Một người duyệt đồng ý'}
                              {step.when ? ' · Có điều kiện' : ''}
                            </small>
                          </div>
                        </li>
                      ))}
                      {steps.length > 3 && (
                        <li className="workflow-catalog-more">+{steps.length - 3} bước khác</li>
                      )}
                    </ol>
                  ) : (
                    <p className="workflow-catalog-no-steps">
                      Chưa có bước phê duyệt được cấu hình.
                    </p>
                  )}
                  <p className="workflow-catalog-note">
                    {item.form_status === 'INACTIVE' ? 'Biểu mẫu đang ngừng hoạt động.' :
                      item.status==='DRAFT' ? 'Lưu nháp và ban hành để nhận đơn.' :
                      item.status==='ACTIVE' ? 'Đang nhận đơn' : 'Đã ngừng nhận đơn'}
                  </p>
                  {drafts.map(d=><button key={d.id} type="button" className="button primary"
                    disabled={busy} onClick={()=>onOpen(d.id)}>
                    {canEdit ? 'Tiếp tục sửa nháp' : 'Xem nháp'} · {d.draft_definition?.steps.length} bước
                  </button>)}
                  <button
                    type="button"
                    className="button workflow-catalog-open"
                    disabled={busy || !available}
                    onClick={() => onOpen(item.id)}
                  >
                    {item.status==='ACTIVE' ? `Xem bản đang dùng v${item.published_version} · ${steps.length} bước` : canEdit && item.status==='DRAFT' ? 'Cấu hình quy trình' : 'Xem quy trình'}
                    <TbArrowRight size={17} aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
          <div className="panel cloud-surface workflow-catalog-pagination">
            <Pagination
              page={current}
              pageSize={6}
              total={rows.length}
              onChange={(next) => onFiltersChange({ ...filters, page: next })}
            />
          </div>
        </>
      ) : (
        <div className="panel cloud-surface">
          <Empty
            title={hasFilters ? 'Không tìm thấy quy trình' : 'Chưa có quy trình'}
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                : 'Quy trình của biểu mẫu đã được thẩm định sẽ xuất hiện tại đây để cấu hình.'
            }
            action={
              hasFilters && (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )
            }
          />
        </div>
      )}
    </section>
  );
}
