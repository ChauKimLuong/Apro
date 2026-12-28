'use client';
import {
  Badge,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { CatalogCardCanopy } from '@/components/shared/catalog-card-canopy';
import { PreviewLoading } from '@/features/documents/components/preview-loading';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';

import { useSession } from '@/features/auth/hooks/use-session';
import type { Template } from '@/features/forms/types';
import { compareTemplates, hasPublishedVersion } from '../catalog';
import { can } from '@/features/permissions/can';
import { api } from '@/lib/api/client';
import { statusLabels } from '@/lib/format/labels';
import { normalizeSearchText } from '@/lib/format/search-text';
import { loadEditableFormDetails, loadFormDetails, loadFormLibrary, loadLibraryUsage, submitTemplate } from '../api';
import { useResource } from '@/lib/api/use-resource';
import {
  TbArrowLeft as ArrowLeft,
  TbArrowRight as ArrowRight,
  TbArrowsSort,
  TbChartBar,
  TbLayoutGrid,
  TbList,
  TbCopy as Copy,
  TbEye as Eye,
  TbFileDescription as FileText,
  TbGitBranch as GitBranch,
  TbListDetails as ListBullets,
  TbPencil as PencilSimple,
  TbPlus as Plus,
  TbSend,
  TbDots,
  TbCircleCheck,
  TbCircleMinus,
} from 'react-icons/tb';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import './form-library.css';
import { useLibraryFilters } from '../hooks/use-library-filters';

const TemplateReview = lazy(() => import('./template-review').then((module) => ({ default: module.TemplateReview })));
const TemplatePreview = lazy(() => import('./template-preview'));

const PAGE_SIZE = 6;

function FormUsage({ count }: { count?: number }) {
  if (count === undefined) return null;
  return (
    <span className="form-card-usage" title="Số hồ sơ đã gửi lần đầu, tính trên tất cả phiên bản">
      <TbChartBar size={15} aria-hidden="true" />
      {count.toLocaleString('vi-VN')} lượt dùng
    </span>
  );
}

function FormCardCanopy({ template, count }: { template: Template; count?: number }) {
  return (
    <CatalogCardCanopy code={template.code} version={template.version} status={template.status}>
      {count !== undefined ? <FormUsage count={count} /> : (
        <div className="form-card-sheet" aria-hidden="true">
          <span><FileText size={14} /></span>
          <i />
          <i />
          <i />
        </div>
      )}
    </CatalogCardCanopy>
  );
}

function FormCardActions({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target !== menu.current) menu.current?.hidePopover();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="button form-card-more"
        aria-label={`Thao tác khác cho ${name}`}
        title="Thao tác khác"
        aria-expanded={open}
        popoverTarget={id}
      >
        <TbDots size={20} aria-hidden="true" />
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        className="form-card-menu"
        role="group"
        aria-label={`Quản trị ${name}`}
        onToggle={(event) => {
          const shown = event.newState === 'open';
          setOpen(shown);
          if (!shown || !trigger.current) return;
          const anchor = trigger.current.getBoundingClientRect();
          const popup = event.currentTarget;
          const height = popup.offsetHeight;
          const viewportHeight = document.documentElement.clientHeight;
          popup.style.left = `${Math.max(8, anchor.right - popup.offsetWidth)}px`;
          popup.style.top = `${anchor.bottom + height + 14 < viewportHeight ? anchor.bottom + 6 : Math.max(8, anchor.top - height - 6)}px`;
        }}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a, button:not(:disabled)')) {
            menu.current?.hidePopover();
          }
        }}
      >
        {children}
      </div>
    </>
  );
}

export function FormLibrary() {
  const { actor, confirm } = useSession();
  const load = useCallback(async (_path: string, signal: AbortSignal) => {
    const [templates, usage] = await Promise.all([
      loadFormLibrary(actor, signal),
      loadLibraryUsage(actor, signal).catch(() => null),
    ]);
    return { templates, usage };
  }, [actor]);
  const resource = useResource('forms:' + actor.assignmentId, load),
    action = useAction(),
    router = useRouter();
  const { search, filter, sort, page, setPage, changeSearch, changeFilter, changeSort, clear, committed } =
    useLibraryFilters();
  const [listView, setListView] = useState(false);
  const [copied, setCopied] = useState('');
  const [preview, setPreview] = useState<Template | null>(null),
    [review, setReview] = useState<Template | null>(null),
    [proposal, setProposal] = useState<Template | null>(null);
  const previewTitle = preview && proposal
    ? `${hasPublishedVersion(proposal) ? 'Bản chỉnh sửa' : 'Bản nháp'} v${preview.version} · ${preview.name}`
    : preview?.name;
  const creator = can(actor, 'FORM_CREATE'),
    reviewer = can(actor, 'FORM_REVIEW'),
    publisher = can(actor, 'FORM_REVIEW');
  const updating = action.busy || resource.refreshing;
  const proposalLabel = publisher ? 'Thẩm định / Ban hành' : 'Gửi thẩm định';
  const canPropose = (template: Template) =>
    creator && template.can_edit &&
    (hasPublishedVersion(template)
      ? template.workingDraft?.isOwner &&
        ['DRAFT', 'RETURNED'].includes(template.workingDraft.status)
      : ['DRAFT', 'RETURNED'].includes(template.status));
  const query = normalizeSearchText(search.trim());
  const usage = resource.data?.usage;
  const byId = new Map(usage?.items.map((row) => [row.id, row]));
  const byUsage = sort === 'popular' || sort === 'least';
  const getUsageCount = (template: Template) =>
    usage?.showCounts && hasPublishedVersion(template) ? (byId.get(template.id)?.uses ?? 0) : undefined;
  const templates = (resource.data?.templates ?? []).filter(
    (template) =>
      (filter === 'all' || template.status === filter ||
        (filter === 'RETURNED' && template.workingDraft?.isOwner && template.workingDraft.status === 'RETURNED') ||
        (filter === 'MISSING' && template.status === 'ACTIVE' && template.workflow_status === 'MISSING')) &&
      normalizeSearchText(`${template.name} ${template.targetUnitName ?? ''} ${template.description ?? ''}`).includes(query),
  );
  templates.sort(compareTemplates(sort, usage ? byId : undefined));
  const activePage = Math.min(page, Math.max(1, Math.ceil(templates.length / PAGE_SIZE)));
  const visibleTemplates = templates.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);
  const hasFilters = Boolean(query) || filter !== 'all';
  const correctPage = useEffectEvent(() => setPage(activePage, true));
  useEffect(() => {
    if (committed && !resource.loading && !resource.error && page !== activePage) correctPage();
  }, [committed, resource.loading, resource.error, page, activePage]);

  async function clone(f: Template) {
    const detail = await loadFormDetails(f);
    sessionStorage.setItem('flowpilot:template-copy', JSON.stringify(detail));
    router.push('/forms/new');
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách sử dụng thư viện biểu mẫu">
        {'Mỗi hồ sơ chỉ tính một lượt khi gửi lần đầu, kể cả trên phiên bản cũ. Các mẫu có cùng số lượt dùng được xếp theo tên. ' +
          (publisher
          ? 'Sau khi ban hành, hãy thiết lập quy trình để nhận đơn. Khi chỉnh sửa mẫu dùng chung, yêu cầu đã tạo vẫn giữ phiên bản cũ.'
          : creator
            ? 'Tạo mẫu nháp, sau đó chọn người thẩm định. Mẫu được duyệt sẽ xuất hiện trong thư viện dùng chung.'
            : 'Mở Xem mẫu để đọc nội dung, hoặc chọn Sử dụng trên mẫu đang hoạt động để tạo yêu cầu nếu bạn có quyền.')}
      </HelpPopover>
      {creator && (
        <Link href="/forms/new" className="button primary" aria-label="Tạo mẫu đơn mới" title="Tạo mẫu đơn mới">
          <Plus size={18} aria-hidden="true" />
          <span>Tạo mẫu đơn mới</span>
        </Link>
      )}
    </>
  );
  return (
    <>
      <section className="form-library" aria-label="Thư viện biểu mẫu">
        <PageHeader hideTitle title="Thư viện biểu mẫu" />
        <ErrorBox message={resource.error || action.error} />
        <div className="form-library-toolbar cloud-surface" role="group" aria-label="Tìm và lọc biểu mẫu">
          <div className="form-library-filters">
            <Search
              value={search}
              onChange={changeSearch}
              size="large"
              placeholder="Tìm theo tên đơn…"
            />
            {(creator || reviewer) && (
              <FilterSelect
                label="Trạng thái biểu mẫu"
                size="large"
                value={filter}
                onChange={(e) => changeFilter(e.target.value)}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="ACTIVE">Đang hoạt động</option>
                {creator && <option value="DRAFT">Bản nháp</option>}
                <option value="PENDING_REVIEW">Chờ thẩm định</option>
                {creator && <option value="RETURNED">Cần bổ sung</option>}
                <option value="MISSING">Chưa có quy trình</option>
                <option value="INACTIVE">Ngừng hoạt động</option>
              </FilterSelect>
            )}
            <FilterSelect
              label="Sắp xếp biểu mẫu"
              icon={TbArrowsSort}
              size="large"
              value={sort}
              onChange={(e) => changeSort(e.target.value)}
            >
              <option value="popular">Dùng nhiều nhất</option>
              <option value="least">Dùng ít nhất</option>
              <option value="asc">Tên A → Z</option>
              <option value="desc">Tên Z → A</option>
            </FilterSelect>
          </div>
          <span className="form-library-count" role="status">
            {resource.refreshing
              ? 'Đang cập nhật…'
              : !resource.loading && !resource.error && `${templates.length} biểu mẫu`}
          </span>
          <div className="toolbar-actions">
            <div className="library-mode" role="group" aria-label="Kiểu hiển thị">
              <button type="button" aria-label="Thẻ" title="Thẻ" aria-pressed={!listView} onClick={() => setListView(false)}>
                <TbLayoutGrid size={20} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Danh sách" title="Danh sách" aria-pressed={listView} onClick={() => setListView(true)}>
                <TbList size={21} aria-hidden="true" />
              </button>
            </div>
            {pageActions}
          </div>
        </div>
        {byUsage && resource.data?.templates.length && !usage && !resource.error ? (
          <div className="form-library-retry" role="status">
            Chưa tải được lượt dùng. Biểu mẫu tạm xếp theo tên A → Z.
            <button type="button" className="button" onClick={resource.reload} disabled={resource.refreshing}>
              Thử lại
            </button>
          </div>
        ) : null}
        {resource.error && !resource.loading && (
          <button type="button" className="button form-library-retry" onClick={resource.reload}>
            Thử tải lại biểu mẫu
          </button>
        )}
        {resource.initialLoading ? (
          <Loading />
        ) : visibleTemplates.length ? (
          <div className={'form-library-grid catalog-grid'+(listView?' form-list-mode':'')} aria-busy={resource.refreshing}>
            {visibleTemplates.map((f) => (
              <article className="form-library-card catalog-card cloud-surface" key={f.id + ':' + f.status}>
                {!listView && <FormCardCanopy template={f} count={getUsageCount(f)} />}
                <div className="form-card-copy">
                  <h2>
                    <button type="button" className="form-preview-name" onClick={() => action.run(async () => setPreview(await loadFormDetails(f)))}>
                      {f.name}
                    </button>
                  </h2>
                  {f.description && <p className="form-card-description">{f.description}</p>}
                </div>
                <div className="form-card-facts">
                  {listView && (
                    <>
                      <Badge status={f.status} />
                      <span>v{f.version}</span>
                      <FormUsage count={getUsageCount(f)} />
                    </>
                  )}
                  <span>
                    <ListBullets size={16} aria-hidden="true" />
                    {f.fieldCount ?? f.fields.length} trường thông tin
                  </span>
                  {hasPublishedVersion(f) && (
                    <span>
                      <GitBranch size={16} aria-hidden="true" />
                      {f.workflow_status === 'ACTIVE' ? 'Đã có quy trình' : 'Chưa có quy trình'}
                    </span>
                  )}
                </div>
                {hasPublishedVersion(f) && f.workingDraft && (
                  <p className="form-card-note">
                    Bản chỉnh sửa v{f.workingDraft.version} · {statusLabels[f.workingDraft.status] ?? f.workingDraft.status}
                  </p>
                )}
                {f.creator_name && (
                  <p className="form-card-note">Người thiết kế: {f.creator_name}</p>
                )}
                {f.status === 'PENDING_REVIEW' && f.reviewer_name && (
                  <p className="form-card-note">Đang chờ: {f.reviewer_name}</p>
                )}
                {f.review_comment && (f.status === 'RETURNED' ||
                  (f.workingDraft?.isOwner && f.workingDraft.status === 'RETURNED')) && (
                  <p className="form-card-feedback">
                    <b>Góp ý</b>
                    {f.review_comment}
                  </p>
                )}
                <div className="form-card-bottom">
                  {hasPublishedVersion(f) && (
                    <div className="form-card-published-actions">
                      {f.status === 'ACTIVE' && f.workflow_status === 'MISSING' && can(actor, 'WORKFLOW_UPDATE') && (
                        <Link href={'/workflows?form=' + f.id} className="button primary small-button">
                          Thiết lập quy trình
                        </Link>
                      )}
                      {f.status === 'ACTIVE' && f.workflow_status === 'ACTIVE' && can(actor, 'REQUEST_CREATE') && (
                        <Link
                          href={'/requests/new?template=' + f.id}
                          className="button primary small-button"
                          title={f.workingDraft ? `Sử dụng phiên bản ${f.version} đang hoạt động` : undefined}
                        >
                          Sử dụng <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                      )}
                      {canPropose(f) && (
                        <button
                          type="button"
                          className="button form-card-draft-action"
                          aria-label={`${proposalLabel} bản chỉnh sửa`}
                          title={`${proposalLabel} bản chỉnh sửa`}
                          disabled={updating}
                          onClick={() => setProposal(f)}
                        >
                          <TbSend size={17} aria-hidden="true" />
                          <span className="form-card-draft-label">Bản sửa</span>
                        </button>
                      )}
                    </div>
                  )}
                  {!hasPublishedVersion(f) && canPropose(f) && (
                    <button
                      type="button"
                      className="button small-button primary"
                      disabled={updating}
                      onClick={() => setProposal(f)}
                    >
                      {proposalLabel}{' '}
                      <TbSend className="tactile-icon" size={16} aria-hidden="true" />
                    </button>
                  )}
                  {reviewer &&
                    f.status === 'PENDING_REVIEW' &&
                    f.canReview && (
                      <button
                        type="button"
                        className="button small-button primary"
                        onClick={() => {
                          void action.run(async () => setReview(await loadFormDetails(f)));
                        }}
                      >
                        Thẩm định mẫu
                      </button>
                    )}
                  <button
                    type="button"
                    className="icon-button form-card-preview"
                    aria-label="Xem mẫu"
                    title="Xem mẫu"
                    onClick={() => action.run(async () => setPreview(await loadFormDetails(f)))}
                  >
                    <Eye size={17} aria-hidden="true" />
                  </button>
                  {(creator || reviewer) &&
                    (creator ||
                      f.can_edit ||
                      ((can(actor, 'WORKFLOW_UPDATE') || can(actor, 'FORM_MANAGE')) &&
                        hasPublishedVersion(f))) && (
                      <FormCardActions name={f.name}>
                        <button className="button form-card-menu-item" type="button" onClick={async () => {
                          if (await action.run(() => navigator.clipboard.writeText(f.code), 'Đã sao chép mã biểu mẫu.')) setCopied(f.id);
                        }}>{copied === f.id ? 'Sao chép lại mã' : 'Sao chép mã'}</button>
                        {f.can_edit && (
                          <Link
                            className="button form-card-menu-item"
                            href={'/forms/' + f.id}
                            aria-label={'Chỉnh sửa ' + f.name}
                            title="Chỉnh sửa"
                          >
                            <PencilSimple size={18} aria-hidden="true" />
                            Chỉnh sửa
                          </Link>
                        )}
                        {creator && (
                          <button
                            type="button"
                            className="button form-card-menu-item"
                            aria-label={'Nhân bản ' + f.name}
                            title="Nhân bản"
                            onClick={() => action.run(()=>clone(f))}
                          >
                            <Copy size={18} aria-hidden="true" /> Nhân bản
                          </button>
                        )}
                        {can(actor, 'WORKFLOW_UPDATE') &&
                          hasPublishedVersion(f) && (
                            <Link
                              className="button form-card-menu-item"
                              href={'/workflows?form=' + f.id}
                              aria-label={'Cấu hình duyệt ' + f.name}
                              title="Cấu hình duyệt"
                            >
                              <GitBranch size={18} aria-hidden="true" /> Cấu hình duyệt
                            </Link>
                          )}
                        {can(actor, 'FORM_MANAGE') && hasPublishedVersion(f) && (
                          <button
                            type="button"
                            className={
                              'button form-card-menu-item' +
                              (f.status === 'ACTIVE' ? ' danger-outline' : '')
                            }
                            disabled={updating}
                            onClick={async () => {
                              const next = f.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
                              if (
                                await confirm(
                                  next === 'ACTIVE'
                                    ? 'Kích hoạt biểu mẫu?'
                                    : 'Ngừng sử dụng biểu mẫu?',
                                  next === 'ACTIVE'
                                    ? 'Biểu mẫu sẽ xuất hiện trong thư viện để nhân viên tạo yêu cầu.'
                                    : 'Nhân viên sẽ không thể tạo hoặc gửi đơn mới từ mẫu này. Đơn đang chờ vẫn được xử lý.',
                                )
                              )
                                action.run(async () => {
                                  await api('form-templates/' + f.id + (next === 'ACTIVE' ? '/reactivate' : '/deactivate'), 'PATCH');
                                  resource.reload();
                                }, 'Đã cập nhật trạng thái biểu mẫu.');
                            }}
                          >
                            {f.status === 'ACTIVE' ? (
                              <>
                                <TbCircleMinus size={18} aria-hidden="true" /> Ngừng sử dụng
                              </>
                            ) : (
                              <>
                                <TbCircleCheck size={18} aria-hidden="true" /> Kích hoạt
                              </>
                            )}
                          </button>
                        )}
                      </FormCardActions>
                    )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          !resource.error && (
            <div className="form-library-empty cloud-surface">
              <Empty
                title={hasFilters ? 'Không tìm thấy biểu mẫu' : 'Chưa có biểu mẫu'}
                description={
                  hasFilters
                    ? 'Thử từ khóa khác hoặc thay đổi trạng thái.'
                    : 'Biểu mẫu sẽ xuất hiện ở đây khi có mẫu phù hợp với quyền của bạn.'
                }
                action={
                  hasFilters && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        clear();
                      }}
                    >
                      Xóa bộ lọc
                    </button>
                  )
                }
              />
            </div>
          )
        )}
        {templates.length > PAGE_SIZE && (
          <Pagination
            page={activePage}
            pageSize={PAGE_SIZE}
            total={templates.length}
            onChange={setPage}
          />
        )}
      </section>
      {preview && previewTitle && (
        <Suspense fallback={<PreviewLoading title={previewTitle} onClose={() => setPreview(null)} />}>
          <TemplatePreview
            template={preview}
            title={previewTitle}
            closeLabel={proposal ? 'Quay lại xác nhận' : undefined}
            onClose={() => setPreview(null)}
          />
        </Suspense>
      )}
      {review && (
        <Suspense
          fallback={<PreviewLoading title={'Thẩm định · ' + review.name} onClose={() => setReview(null)} />}
        >
          <TemplateReview
            template={review}
            onClose={() => setReview(null)}
            onReviewed={() => {
              setReview(null);
              resource.reload();
            }}
          />
        </Suspense>
      )}
      {proposal && !preview && (
        <Modal
          title={(publisher ? 'Thẩm định hoặc ban hành · ' : 'Gửi thẩm định · ') + proposal.name}
          onClose={() => { if (!action.busy) setProposal(null); }}
        >
          <ErrorBox message={action.error} />
          {hasPublishedVersion(proposal) && proposal.workingDraft && (
            <p>Thao tác này áp dụng cho bản chỉnh sửa v{proposal.workingDraft.version}.</p>
          )}
          <p>Người có quyền kiểm duyệt trong phạm vi đơn vị áp dụng sẽ thấy mẫu trong hàng chờ.</p>
          <div className="modal-actions form-proposal-actions">
            <button
              type="button"
              className="button form-proposal-utility"
              aria-label="Quay lại"
              title="Quay lại"
              disabled={action.busy}
              onClick={() => setProposal(null)}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              <span>Quay lại</span>
            </button>
            <button
              type="button"
              className="button form-proposal-utility"
              aria-label={hasPublishedVersion(proposal) ? 'Xem bản sửa' : 'Xem bản nháp'}
              title={hasPublishedVersion(proposal) ? 'Xem bản sửa' : 'Xem bản nháp'}
              disabled={action.busy}
              onClick={() => action.run(async () => {
                const draft = await loadEditableFormDetails(proposal);
                if (proposal.workingDraft && draft.version !== proposal.workingDraft.version) {
                  resource.reload();
                  throw new Error('Bản chỉnh sửa đã thay đổi. Hãy mở lại hộp thoại để xem phiên bản mới.');
                }
                setPreview(draft);
              })}
            >
              <Eye size={17} aria-hidden="true" />
              <span>{hasPublishedVersion(proposal) ? 'Xem bản sửa' : 'Xem bản nháp'}</span>
            </button>
            <button
              type="button"
              className={publisher ? 'button' : 'button primary'}
              aria-label="Gửi thẩm định"
              title="Gửi thẩm định"
              disabled={action.busy}
              onClick={() => action.run(async () => {
                await submitTemplate(proposal, false);
                setProposal(null);
                resource.reload();
              }, 'Đã gửi mẫu đi kiểm duyệt.')}
            >
              <TbSend size={17} aria-hidden="true" />
              <span>Gửi thẩm định</span>
            </button>
            {publisher && (
              <button
                type="button"
                className="button primary"
                aria-label="Ban hành mẫu"
                title="Ban hành mẫu"
                disabled={action.busy}
                onClick={() => action.run(async () => {
                  await submitTemplate(proposal, true);
                  if (can(actor, 'WORKFLOW_UPDATE')) router.push('/workflows?form=' + proposal.id);
                  setProposal(null);
                  resource.reload();
                }, 'Đã ban hành mẫu.')}
              >
                <TbCircleCheck size={17} aria-hidden="true" />
                <span>Ban hành mẫu</span>
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
