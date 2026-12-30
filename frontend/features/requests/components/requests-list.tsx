'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { Modal, Empty, ErrorBox, Loading, Pagination, Search } from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { DelegationHistory } from '@/features/operations/components/delegation-history';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { RequestTable } from '@/features/requests/components/request-table';
import { RequestSummary } from '@/features/requests/types';
import { api } from '@/lib/api/client';
import { loadRequestList, loadTask } from '../api';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { downloadCsv } from '@/lib/format/csv';
import { statusLabels } from '@/lib/format/labels';
import { TbDownload as DownloadSimple, TbPlus as Plus } from 'react-icons/tb';
import '@/components/shared/directory-page.css';
import './requests-list.css';

type RequestListResponse = import('../types').RequestListResponse;

export function RequestsList({ inbox }: { inbox: boolean }) {
  const { actor } = useSession(),
    action = useAction(),
    router = useRouter(),
    pathname = usePathname(),
    searchParams = useSearchParams();
  const query = (searchParams.get('search') || '').trim().slice(0, 120);
  const handled = inbox && searchParams.get('view') === 'handled';
  const selectedStatus = searchParams.get('status') || '';
  const statuses = handled
    ? ['RETURNED', 'APPROVED', 'REJECTED']
    : ['DRAFT', 'PENDING', 'BLOCKED', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED'];
  const selectedFilter = () => {
    if (inbox && !handled) return 'PENDING';
    if (statuses.includes(selectedStatus)) return selectedStatus;
    return '';
  };
  const status = selectedFilter();
  const rawPage = searchParams.get('page') || '1';
  const page = /^\d+$/.test(rawPage) ? Math.max(1, Math.min(100000, Number(rawPage))) : 1;
  const requestView = () => {
    if (handled) return 'handled';
    if (inbox) return 'inbox';
    return 'mine';
  };
  const view = requestView();
  const [search, setSearch] = useState(query);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(searchTimer.current);
    setSearch(query);
  }, [query, searchParams]);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  function updateFilters(updates: Record<string, string>, replace = false) {
    clearTimeout(searchTimer.current);
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries({
      search: search.trim().slice(0, 120),
      ...updates,
    })) {
      if (!value || (key === 'page' && value === '1') || (key === 'view' && value === 'mine'))
        next.delete(key);
      else next.set(key, value);
    }
    const href = pathname + (next.size ? '?' + next.toString() : '');
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }
  function changeSearch(value: string) {
    value = value.slice(0, 120);
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => updateFilters({ search: value.trim().slice(0, 120), page: '1' }, true),
      250,
    );
  }
  const load = useCallback(
    (path: string, signal: AbortSignal) => loadRequestList(path, actor, signal),
    [actor],
  );
  const params = new URLSearchParams({ view, status, search: query, page: String(page) }),
    resource = useResource<RequestListResponse>('requests?' + params, load);
  const inboxFilter = !handled ? 'PENDING' : status || 'HANDLED';
  const hasStatusFilter = (!inbox || handled) && Boolean(status);
  const hasQueryOrStatus = Boolean(search.trim()) || hasStatusFilter;
  const hasFilters = hasQueryOrStatus || handled;
  const loading = resource.loading || search.trim() !== query;
  const correctPage = useEffectEvent((lastPage: number) => {
    updateFilters({ page: String(lastPage), search: query }, true);
  });
  useEffect(() => {
    if (resource.loading || resource.error || !resource.data) return;
    const lastPage = Math.max(1, Math.ceil(resource.data.total / resource.data.pageSize));
    if (resource.data.page === page && page > lastPage) correctPage(lastPage);
  }, [resource.data, resource.loading, resource.error, page]);

  function clearFilters() {
    setSearch('');
    updateFilters({ search: '', view: '', status: '', page: '1' });
  }
  async function exportAll() {
    await action.run(async () => {
      let rows: RequestSummary[] = [];
      let p = 1;
      while (true) {
        const x = await loadRequestList(
          'requests?' + new URLSearchParams({ view, status, search: query, page: String(p++) }),
          actor,
        );
        rows.push(...x.items);
        if (rows.length >= x.total || !x.items.length) break;
      }
      downloadCsv(
        handled ? 'apro-yeu-cau-da-xu-ly.csv' : inbox ? 'apro-hop-phe-duyet.csv' : 'apro-yeu-cau-cua-toi.csv',
        ['Mã yêu cầu', 'Biểu mẫu', 'Người gửi', 'Trạng thái', 'Ngày gửi', 'Người duyệt'],
        rows.map((r) => [
          r.request_code,
          r.form_name,
          r.requester_name,
          statusLabels[r.blocked ? 'BLOCKED' : r.status],
          fmtDate(r.submitted_at, true),
          r.approver_name,
        ]),
      );
    }, 'Đã xuất danh sách yêu cầu.');
  }
  const pageActions = (
    <>
      {inbox && actor.hasDelegatedTasks && <DelegationHistory side="received" />}
      <HelpPopover label={inbox ? 'Cách sử dụng hộp phê duyệt' : 'Cách theo dõi yêu cầu'}>
        {inbox
          ? 'Mặc định hiển thị yêu cầu Chờ xử lý. Dùng bộ lọc trạng thái để xem lại các quyết định đã xử lý của chức danh đang chọn.'
          : 'Theo dõi trạng thái các yêu cầu đã gửi và mở lại bản nháp để tiếp tục. Yêu cầu cần bổ sung có thể chỉnh sửa rồi gửi lại.'}
      </HelpPopover>
      {!!resource.data?.total && <button
        type="button"
        className="button"
        disabled={action.busy || loading || Boolean(resource.error)}
        onClick={exportAll}
      >
        <DownloadSimple size={18} aria-hidden="true" />
        Xuất CSV
      </button>}
      {!inbox && can(actor, 'REQUEST_CREATE') && (
        <Link href="/requests/new" className="button primary">
          <Plus size={18} aria-hidden="true" />
          Tạo yêu cầu
        </Link>
      )}
    </>
  );
  const countLabel = () => {
    if (handled) return 'nhiệm vụ đã xử lý';
    if (inbox) return 'yêu cầu chờ xử lý';
    return 'yêu cầu';
  };

  const emptyTitle = () => {
    if (hasQueryOrStatus) return 'Không tìm thấy yêu cầu';
    if (inbox) {
      if (handled) return 'Chưa có nhiệm vụ đã xử lý';
      return 'Không có yêu cầu chờ xử lý';
    }
    return 'Chưa có yêu cầu';
  };

  const emptyDescription = () => {
    if (hasQueryOrStatus) return 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.';
    if (inbox) {
      if (handled) return 'Các quyết định của chức danh đang chọn sẽ xuất hiện tại đây.';
      return 'Yêu cầu được giao sẽ xuất hiện tại đây khi cần bạn phê duyệt.';
    }
    return 'Chọn biểu mẫu và tạo yêu cầu đầu tiên của bạn.';
  };

  const renderRequests = () => {
    if (loading) {
      return (
        <Loading />
      );
    }
    if (resource.error) {
      return (
        <div className="requests-retry">
          <button type="button" className="button" onClick={resource.reload}>
            Thử lại
          </button>
        </div>
      );
    }
    return (
      resource.data &&
      (resource.data.items.length ? (
        <>
          <RequestRows
            key={params.toString()}
            rows={resource.data.items}
            inbox={inbox}
            handled={handled}
            reload={resource.reload}
            returnTo={pathname + (searchParams.size ? '?' + searchParams.toString() : '')}
          />
          <Pagination
            {...resource.data}
            onChange={(nextPage) => updateFilters({ page: String(nextPage) })}
          />
        </>
      ) : (
        <Empty
          title={
            emptyTitle()
          }
          description={
            emptyDescription()
          }
          action={
            !hasFilters && !inbox && can(actor, 'REQUEST_CREATE') ? (
              <Link href="/requests/new" className="button primary">
                <Plus size={18} aria-hidden="true" />
                Tạo yêu cầu
              </Link>
            ) : undefined
          }
        />
      ))
    );
  };
  return (
    <section
      className="workspace-list requests-list"
      data-inbox={inbox}
      aria-label={inbox ? 'Hộp phê duyệt' : 'Yêu cầu của tôi'}
    >
      <h1 className="sr-only">{inbox ? 'Hộp phê duyệt' : 'Yêu cầu của tôi'}</h1>
      <ErrorBox message={action.error} />
      <div className="requests-toolbar" role="group" aria-label="Tìm và lọc yêu cầu">
        <Search
          value={search}
          onChange={changeSearch}
          size="large"
          placeholder={
            inbox ? 'Tìm theo tên đơn, người gửi, đơn vị…' : 'Tìm theo tên đơn hoặc bước xử lý…'
          }
        />
        {inbox ? (
          <FilterSelect
            label="Trạng thái xử lý"
            size="large"
            value={inboxFilter}
            onChange={(e) => {
              const next = e.target.value;
              if (next === 'PENDING') {
                updateFilters({ view: '', status: '', page: '1' });
              } else if (next === 'HANDLED') {
                updateFilters({ view: 'handled', status: '', page: '1' });
              } else {
                updateFilters({ view: 'handled', status: next, page: '1' });
              }
            }}
          >
            <option value="PENDING">Chờ xử lý</option>
            <option value="HANDLED">Đã xử lý (tất cả)</option>
            {(['APPROVED', 'RETURNED', 'REJECTED'] as const).map((s) => (
              <option value={s} key={s}>
                {statusLabels[s]}
              </option>
            ))}
          </FilterSelect>
        ) : (
          <FilterSelect
            label="Trạng thái yêu cầu"
            size="large"
            value={status}
            onChange={(e) => {
              updateFilters({ status: e.target.value, page: '1' });
            }}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(statusLabels)
              .filter(([s]) => statuses.includes(s))
              .map(([s, l]) => (
                <option value={s} key={s}>
                  {l}
                </option>
              ))}
          </FilterSelect>
        )}
        {hasFilters && (
          <button type="button" className="button requests-clear" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}
        <span className="requests-count" role="status">
          {!loading &&
            !resource.error &&
            resource.data &&
            `${resource.data.total} ${countLabel()}`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel requests-results" aria-busy={loading}>
        <ErrorBox message={resource.error} />
        {renderRequests()}
      </div>
    </section>
  );
}

function RequestRows({
  rows,
  inbox,
  handled,
  reload,
  returnTo,
}: {
  rows: RequestSummary[];
  inbox: boolean;
  handled: boolean;
  reload: () => void;
  returnTo: string;
}) {
  const { actor } = useSession();
  const action = useAction();
  const [active, toggle] = useState(false);
  const [review, setReview] = useState(false);
  const [summaries, set] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string[]>([]);
  const [notice, report] = useState('');
  const selected = rows.filter((r) => summaries[r.id]);
  const busy = action.busy || pending.length > 0;
  const describe = (r: RequestSummary) =>
    'Dòng ' +
    (rows.indexOf(r) + 1) +
    ' · ' +
    r.form_name +
    ' · ' +
    r.requester_name +
    ' · ' +
    fmtDate(r.created_at, true);
  async function choose(r: RequestSummary) {
    if (summaries[r.id]) {
      set((old) => {
        const copy = { ...old };
        delete copy[r.id];
        return copy;
      });
      return;
    }
    setPending((p) => [...p, r.id]);
    report('');
    try {
      const detail = await loadTask(r.id, actor);
      if (!detail.canApprove) throw Error('Hồ sơ chưa thể duyệt. Hãy mở chi tiết để kiểm tra.');
      const values = detail.fields.flatMap((f) => {
        const v = detail.form_data[f.key];
        if ((typeof v !== 'number' && typeof v !== 'string') || !String(v).trim()) return [];
        const display = f.type === 'DATE' ? String(v).split('-').reverse().join('/') : String(v);
        return [f.label + ' ' + (display.length > 80 ? display.slice(0, 80) + '…' : display)];
      });
      set((old) => ({
        ...old,
        [r.id]: values.slice(0, 3).join(' · ') || r.currentStep || 'Xem chi tiết hồ sơ',
      }));
    } catch (e) {
      report(describe(r) + ' — ' + (e as Error).message);
    } finally {
      setPending((p) => p.filter((id) => id !== r.id));
    }
  }
  async function approve() {
    await action.run(async () => {
      const failed: string[] = [];
      for (const r of selected) {
        try {
          await api('approval-tasks/' + r.id + '/approve', 'POST', {});
        } catch (e) {
          failed.push(describe(r) + ' — ' + (e as Error).message);
        }
      }
      setReview(false);
      set({});
      toggle(false);
      if (failed.length)
        window.alert(
          'Đã duyệt ' +
            (selected.length - failed.length) +
            '/' +
            selected.length +
            '. Chưa duyệt được ' +
            failed.join(', '),
        );
      reload();
    });
  }
  return (
    <>
      {inbox && !handled && rows.length > 1 && (
        <div className="batch-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            aria-pressed={active}
            onClick={() => {
              toggle(!active);
              set({});
              report('');
            }}
          >
            {active ? 'Hủy chọn' : 'Duyệt nhiều đơn'}
          </button>
          {active && (
            <>
              <span className="helper" role="status">
                {pending.length
                  ? 'Đang tải tóm tắt…'
                  : 'Chọn từng dòng để xem tóm tắt trước khi duyệt.'}
              </span>
              <button
                type="button"
                className="button primary"
                disabled={busy || !selected.length}
                onClick={() => setReview(true)}
              >
                Duyệt {selected.length} đơn
              </button>
            </>
          )}
        </div>
      )}
      <ErrorBox message={notice || action.error} />
      <RequestTable
        items={rows}
        source={inbox ? 'inbox' : 'requests'}
        handled={handled}
        showApprover={!inbox}
        returnTo={returnTo}
        selection={active ? { summaries, pending, choose, describe } : undefined}
      />
      {review && (
        <Modal
          title={'Phê duyệt ' + selected.length + ' đơn?'}
          onClose={() => {
            if (!busy) setReview(false);
          }}
        >
          <div className="batch-review">
            {selected.map((r) => (
              <section key={r.id}>
                <strong>{describe(r)}</strong>
                <p>{summaries[r.id]}</p>
                <Link className="text-link" target="_blank" rel="noopener" href={'/inbox/' + r.id}>
                  Mở hồ sơ trong tab mới
                </Link>
              </section>
            ))}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => setReview(false)}
            >
              Quay lại
            </button>
            <button type="button" className="button primary" disabled={busy} onClick={approve}>
              Xác nhận
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
