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
import { PreviewLoading } from '@/features/documents/components/preview-loading';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';

import { useSession } from '@/features/auth/hooks/use-session';
import { Template } from '@/features/forms/types';
import { can } from '@/features/permissions/can';
import { api } from '@/lib/api/client';
import { normalizeSearchText } from '@/lib/format/search-text';
import { loadFormDetails, loadFormLibrary, submitTemplate } from '../api';
import { useResource } from '@/lib/api/use-resource';
import {
  TbArrowRight as ArrowRight,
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
  const load = useCallback((_path: string, signal: AbortSignal) => loadFormLibrary(actor, signal), [actor]);
  const resource = useResource<Template[]>('forms', load),
    action = useAction(),
    router = useRouter();
  const { search, filter, page, setPage, changeSearch, changeFilter, clear, committed } =
    useLibraryFilters();
  const [listView,setListView]=useState(false);
  const [copied,setCopied]=useState('');
  const [preview, setPreview] = useState<Template | null>(null),
    [review, setReview] = useState<Template | null>(null),
    [proposal, setProposal] = useState<Template | null>(null);
  const creator = can(actor, 'FORM_CREATE'),
    reviewer = can(actor, 'FORM_REVIEW'),
    publisher = can(actor, 'FORM_REVIEW');
  const query = normalizeSearchText(search.trim());
  const templates = (resource.data ?? []).filter(
    (template) =>
      (filter === 'all' || template.status === filter) &&
      normalizeSearchText(`${template.name} ${template.code}`).includes(query),
  );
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
        {publisher
          ? 'Sau khi ban hành, hãy thiết lập quy trình để nhận đơn. Khi chỉnh sửa mẫu dùng chung, yêu cầu đã tạo vẫn giữ phiên bản cũ.'
          : creator
            ? 'Tạo mẫu nháp, sau đó chọn người thẩm định. Mẫu được duyệt sẽ xuất hiện trong thư viện dùng chung.'
            : 'Mở Xem mẫu để đọc nội dung, hoặc chọn Sử dụng trên mẫu đang hoạt động để tạo yêu cầu nếu bạn có quyền.'}
      </HelpPopover>
      {creator && (
        <Link href="/forms/new" className="button primary">
          <Plus size={18} aria-hidden="true" />
          Tạo mẫu đơn mới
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
          <Search
            value={search}
            onChange={changeSearch}
            size="large"
            placeholder="Tìm theo tên hoặc mã biểu mẫu…"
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
              <option value="INACTIVE">Ngừng hoạt động</option>
            </FilterSelect>
          )}
          <span className="form-library-count" role="status">
            {!resource.loading && !resource.error && `${templates.length} biểu mẫu`}
          </span>
          <div className="toolbar-actions"><button type="button" className="button" aria-pressed={listView} onClick={()=>setListView(!listView)}>{listView?'Dạng thẻ':'Danh sách'}</button>{pageActions}</div>
        </div>
        {resource.loading ? (
          <Loading />
        ) : visibleTemplates.length ? (
          <div className={'form-library-grid'+(listView?' form-list-mode':'')}>
            {visibleTemplates.map((f) => (
              <article className="form-library-card cloud-card" key={f.id + ':' + f.status}>
                <div className="form-card-top">
                  <span className="form-card-icon">
                    <FileText size={23} aria-hidden="true" />
                  </span>
                  <div className="form-card-identifiers">
                    <h2 title={f.name}>{f.name}</h2>
                    <small>Phiên bản {f.version}</small>
                  </div>
                  <Badge status={f.status} />
                </div>
                <button className="form-code-copy" type="button" title={f.code+' · Sao chép mã'} onClick={async()=>{
                  if(await action.run(()=>navigator.clipboard.writeText(f.code))) setCopied(f.id);
                }}><span>{f.code}</span><small>{copied===f.id?'Đã chép':'Sao chép'}</small></button>
                {f.description && <p className="form-card-description">{f.description}</p>}
                <div className="form-card-facts">
                  <span>
                    <ListBullets size={16} aria-hidden="true" />
                    {f.fieldCount ?? f.fields.length} trường thông tin
                  </span>
                  {['ACTIVE', 'INACTIVE'].includes(f.status) && (
                    <span>
                      <GitBranch size={16} aria-hidden="true" />
                      {f.workflow_status === 'ACTIVE' ? 'Đã có quy trình' : 'Chưa có quy trình'}
                    </span>
                  )}
                </div>
                {f.creator_name && (
                  <p className="form-card-note">Người thiết kế: {f.creator_name}</p>
                )}
                {f.status === 'PENDING_REVIEW' && f.reviewer_name && (
                  <p className="form-card-note">Đang chờ: {f.reviewer_name}</p>
                )}
                {f.review_comment && f.status === 'RETURNED' && (
                  <p className="form-card-feedback">
                    <b>Góp ý</b>
                    {f.review_comment}
                  </p>
                )}
                <div className="form-card-bottom">
                  <button
                    type="button"
                    className="button small-button"
                    onClick={() => action.run(async () => setPreview(await loadFormDetails(f)))}
                  >
                    <Eye size={17} aria-hidden="true" />
                    Xem mẫu
                  </button>
                  {f.status==='ACTIVE' && f.workflow_status==='MISSING' && can(actor,'WORKFLOW_UPDATE') &&
                    <Link href={'/workflows?form='+f.id} className="button primary small-button">Thiết lập quy trình</Link>}
                  {f.status === 'ACTIVE' &&
                    f.workflow_status === 'ACTIVE' &&
                    can(actor, 'REQUEST_CREATE') && (
                      <Link
                        href={'/requests/new?template=' + f.id}
                        className="button primary small-button"
                      >
                        Sử dụng <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  {creator &&
                    f.can_edit &&
                    (['DRAFT', 'RETURNED'].includes(f.status) || (f.workingDraft?.isOwner && ['DRAFT','RETURNED'].includes(f.workingDraft.status))) && (
                      <button
                        type="button"
                        className="button small-button primary"
                        disabled={action.busy}
                        onClick={() => {
                          setProposal(f);
                        }}
                      >
                        {publisher ? 'Thẩm định / Ban hành' : 'Gửi thẩm định'}{' '}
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
                  {(creator || reviewer) &&
                    (creator ||
                      f.can_edit ||
                      ((can(actor, 'WORKFLOW_UPDATE') || can(actor, 'FORM_MANAGE')) &&
                        ['ACTIVE', 'INACTIVE'].includes(f.status))) && (
                      <FormCardActions name={f.name}>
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
                          ['ACTIVE', 'INACTIVE'].includes(f.status) && (
                            <Link
                              className="button form-card-menu-item"
                              href={'/workflows?form=' + f.id}
                              aria-label={'Cấu hình duyệt ' + f.name}
                              title="Cấu hình duyệt"
                            >
                              <GitBranch size={18} aria-hidden="true" /> Cấu hình duyệt
                            </Link>
                          )}
                        {can(actor, 'FORM_MANAGE') && ['ACTIVE', 'INACTIVE'].includes(f.status) && (
                          <button
                            type="button"
                            className={
                              'button form-card-menu-item' +
                              (f.status === 'ACTIVE' ? ' danger-outline' : '')
                            }
                            disabled={action.busy}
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
        {!resource.loading && templates.length > PAGE_SIZE && (
          <Pagination
            page={activePage}
            pageSize={PAGE_SIZE}
            total={templates.length}
            onChange={setPage}
          />
        )}
      </section>
      {preview && (
        <Suspense fallback={<PreviewLoading title={preview.name} onClose={() => setPreview(null)} />}>
          <TemplatePreview template={preview} onClose={() => setPreview(null)} />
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
      {proposal && (
        <Modal title={(publisher ? 'Thẩm định hoặc ban hành · ' : 'Gửi thẩm định · ') + proposal.name} onClose={() => setProposal(null)}>
          <ErrorBox message={action.error} />
          <p>Người có quyền kiểm duyệt trong phạm vi đơn vị áp dụng sẽ thấy mẫu trong hàng chờ.</p>
          <div className="modal-actions">
            <button type="button" className="button" onClick={() => setProposal(null)}>Quay lại</button>
            <button type="button" className="button" disabled={action.busy} onClick={() => action.run(async () => {
              await submitTemplate(proposal, false);
              setProposal(null);
              resource.reload();
            }, 'Đã gửi mẫu đi kiểm duyệt.')}>Gửi thẩm định</button>
            {publisher && <button type="button" className="button primary" disabled={action.busy} onClick={() => action.run(async () => {
              await submitTemplate(proposal, true);
              if(can(actor,'WORKFLOW_UPDATE')) router.push('/workflows?form='+proposal.id);
              setProposal(null);
              resource.reload();
            }, 'Đã ban hành mẫu.')}>Ban hành mẫu</button>}
          </div>
        </Modal>
      )}
    </>
  );
}
