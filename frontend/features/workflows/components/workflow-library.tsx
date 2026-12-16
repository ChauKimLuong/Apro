'use client';

import {
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { CatalogCardCanopy } from '@/components/shared/catalog-card-canopy';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { normalizeSearchText } from '@/lib/format/search-text';
import { workflowStepName } from '../lib/workflow-graph';
import type { Step, WorkflowListItem } from '../types';
import { TbArrowRight, TbChevronRight, TbCircleCheck, TbFileDescription, TbGitBranch } from 'react-icons/tb';
import '@/components/shared/directory-page.css';

export type WorkflowLibraryFilters = { search: string; status: string; page: number };

function WorkflowStepStrip({ steps }: { steps: Step[] }) {
  const names = steps.map((step) => workflowStepName(step.name));
  const items = steps.map((step, index) => {
    const rule = step.mode === 'ALL' ? 'Tất cả người duyệt đồng ý' : 'Một người duyệt đồng ý';
    const detail = rule + (step.when ? ' · Có điều kiện' : '');
    return (
      <li key={step.id} title={`${names[index]} · ${detail}`}>
        {index > 0 && <TbChevronRight size={13} aria-hidden="true" />}
        <span className="workflow-catalog-step-number" aria-hidden="true">{index + 1}</span>
        <span className="workflow-catalog-step-name">{names[index]}</span>
        <span className="sr-only">{detail}</span>
      </li>
    );
  });
  const duration = Math.max(5.5, names.reduce((total, name) => total + name.length + 6, 0) * 0.16);

  return (
    <div className="workflow-catalog-route" tabIndex={0}>
      <ol className="workflow-catalog-steps workflow-step-summary" aria-hidden="true">
        {items.slice(0, 2)}
      </ol>
      {steps.length > 2 && (
        <span className="workflow-catalog-more" aria-hidden="true">+{steps.length - 2}</span>
      )}
      <div className="workflow-step-marquee">
        <div className="workflow-step-track" style={{ animationDuration: `${duration}s` }}>
          <ol className="workflow-catalog-steps" role="list" aria-label="Các bước phê duyệt">
            {items}
          </ol>
          <ol className="workflow-catalog-steps" aria-hidden="true">{items}</ol>
        </div>
      </div>
    </div>
  );
}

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
          placeholder="Tìm theo tên đơn…"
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
          <div className="workflow-catalog-grid catalog-grid">
            {rows.slice((current - 1) * 6, current * 6).map((versions) => {
              const item = versions.find(v=>v.status==='ACTIVE') ?? versions.find(v=>v.status==='DRAFT') ?? versions[0];
              const drafts = versions.filter(v=>v.status==='DRAFT' && v.id!==item.id);
              const steps = (item.published_definition || item.draft_definition)?.steps ?? [];
              const available = ['ACTIVE', 'INACTIVE'].includes(item.form_status);
              const receiving = item.status === 'ACTIVE' && item.form_status !== 'INACTIVE';
              const displayStatus = receiving
                ? 'ACTIVE'
                : item.form_status === 'INACTIVE' || item.published_version
                  ? 'INACTIVE'
                  : 'DRAFT';
              const receivingLabel = item.form_status === 'INACTIVE'
                ? 'Biểu mẫu ngừng hoạt động'
                : receiving
                  ? 'Đang nhận đơn'
                  : item.published_version
                    ? 'Đã ngừng nhận đơn'
                    : 'Chưa ban hành';
              return (
                <article className="workflow-catalog-card catalog-card cloud-surface" key={item.id}>
                  <CatalogCardCanopy
                    code={item.code}
                    version={item.published_version}
                    status={displayStatus}
                    statusLabel={receivingLabel}
                  >
                    <div className="workflow-catalog-flow" aria-hidden="true">
                      <span><TbFileDescription size={15} /></span>
                      <i />
                      <span><TbGitBranch size={15} /></span>
                      <i />
                      <span><TbCircleCheck size={15} /></span>
                    </div>
                  </CatalogCardCanopy>
                  <h2 tabIndex={0} title={item.name}>{item.name}</h2>
                  <p className="workflow-catalog-facts">
                    <span>{item.status === 'ACTIVE' ? 'Đang dùng' : item.status === 'DRAFT' ? 'Bản nháp' : 'Đã ngừng'} · {steps.length} bước</span> <span aria-hidden="true">·</span> Mẫu v{item.template_version}
                  </p>
                  {steps.length ? (
                    <WorkflowStepStrip steps={steps} />
                  ) : (
                    <p className="workflow-catalog-no-steps">
                      Chưa có bước phê duyệt được cấu hình.
                    </p>
                  )}
                  <div className="workflow-catalog-footer">
                  {drafts.map((draft) => (
                    <button key={draft.id} type="button" className="button workflow-catalog-draft"
                      disabled={busy} onClick={() => onOpen(draft.id)}>
                      {canEdit ? 'Tiếp tục sửa nháp' : 'Xem nháp'} · {draft.draft_definition?.steps.length ?? 0} bước
                    </button>
                  ))}
                    <button
                      type="button"
                      className={'button workflow-catalog-open' + (item.status === 'ACTIVE' ? ' primary' : '')}
                      disabled={busy || !available}
                      onClick={() => onOpen(item.id)}
                    >
                      {item.status === 'ACTIVE' ? `Xem bản đang dùng v${item.published_version} · ${steps.length} bước` : canEdit && item.status === 'DRAFT' ? 'Cấu hình quy trình' : 'Xem quy trình'}
                      <TbArrowRight size={17} aria-hidden="true" />
                    </button>
                  </div>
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
