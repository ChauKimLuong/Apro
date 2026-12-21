'use client';

import {
  Avatar,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  Pagination,
  Search,
} from '@/components/shared';
import { DateTimePicker, parseLocalDateTime, type DateTimeValue } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { DelegationHistory } from './delegation-history';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import { TbCalendarTime, TbPlus } from 'react-icons/tb';
import { useEffect, useState } from 'react';
import '@/components/shared/directory-page.css';
import './operations-pages.css';

type Delegation = {
  id: string;
  delegate_name: string; delegate_id?:string;
  transferred:number;
  handled?:number;
  starts_at: string;
  ends_at: string;
  revoked_at: string | null;
  reason: string;
};
type DelegatePerson = { code:string; id: string; name: string; position: string; unit: string };
const blankDateTime: DateTimeValue = { date: '', time: '' };
const statusLabels = {
  ACTIVE: 'Đang hiệu lực',
  SCHEDULED: 'Sắp bắt đầu',
  EXPIRED: 'Đã hết hạn',
  REVOKED: 'Đã thu hồi',
};
function delegationStatus(item: Delegation) {
  if (item.revoked_at) return 'REVOKED';
  if (new Date(item.ends_at).getTime() <= Date.now()) return 'EXPIRED';
  return new Date(item.starts_at).getTime() > Date.now() ? 'SCHEDULED' : 'ACTIVE';
}

export function Delegations() {
  const { actor, confirm } = useSession(),
    action = useAction();
  const list = useResource<Delegation[]>('operations/delegations');
  const { reload } = list;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) reload(); }, 60000);
    return () => clearInterval(timer);
  }, [reload]);
  const [recall,setRecall]=useState<Record<string,boolean>>({});
  const [creating, setCreating] = useState(false),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const people = useResource<DelegatePerson[]>(creating ? 'operations/directory' : null);
  const [person, setPerson] = useState(''),
    [starts, setStarts] = useState(blankDateTime),
    [ends, setEnds] = useState(blankDateTime),
    [reason, setReason] = useState('');
  const [showDateTimeErrors, setShowDateTimeErrors] = useState(false);
  const editable = can(actor, 'TASK_DELEGATE', actor.unitId);
  const query = normalizeSearchText(search.trim());
  const rows = (list.data ?? []).filter(
    (item) =>
      normalizeSearchText(item.delegate_name + ' ' + item.reason).includes(query) &&
      (!status || delegationStatus(item) === status),
  );
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const hasFilters = Boolean(query || status);
  function clearFilters() {
    setSearch('');
    setStatus('');
    setPage(1);
  }
  function create() {
    action.setError('');
    setPerson('');
    setStarts(blankDateTime);
    setEnds(blankDateTime);
    setReason('');
    setShowDateTimeErrors(false);
    setCreating(true);
  }

  const pageActions = (
    <>
      <HelpPopover label="Cách sử dụng ủy quyền phê duyệt">
        Chọn quản lý cùng đơn vị hoặc người có quyền duyệt hay nhận ủy quyền. Mỗi lịch tối đa 90 ngày và
        không trùng lịch khác. Nhiệm vụ đã chuyển vẫn giữ lịch sử và thời hạn ban đầu; thu hồi chỉ
        dừng các lần chuyển tiếp theo.
      </HelpPopover>
      <DelegationHistory side="given"/>
      {editable && (
        <button type="button" className="button primary" disabled={action.busy} onClick={create}>
          <TbPlus size={18} aria-hidden="true" />
          Tạo lịch ủy quyền
        </button>
      )}
    </>
  );
  return (
    <section className="directory-page workspace-list delegations-page" aria-label="Ủy quyền phê duyệt">
      <h1 className="sr-only">Ủy quyền phê duyệt</h1>
      <ErrorBox message={list.error || (!creating ? action.error : '')} />
      <div className="directory-toolbar" role="group" aria-label="Tìm và lọc lịch ủy quyền">
        <Search
          size="large"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Tìm theo người nhận hoặc lý do…"
        />
        <FilterSelect
          size="large"
          label="Trạng thái lịch ủy quyền"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(statusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
        {hasFilters && (
          <button type="button" className="button" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}
        <span className="directory-count" role="status">
          {!list.loading && !list.error && `${rows.length} lịch ủy quyền`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel directory-results delegations-results" aria-busy={list.loading}>
        {list.loading ? (
          <Loading />
        ) : list.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={list.reload}>
              Thử lại
            </button>
          </div>
        ) : rows.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Người nhận ủy quyền</th>
                    <th scope="col">Thời gian</th>
                    <th scope="col">Lý do</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((current - 1) * 10, current * 10).map((item) => {
                    const state = delegationStatus(item);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="person-cell">
                            <Avatar id={item.delegate_id} name={item.delegate_name} small />
                            <div><b>{item.delegate_name}</b><small className="subtext">{item.handled==null ? item.transferred+' nhiệm vụ đã chuyển' : 'Đã xử lý '+item.handled+'/'+item.transferred+' nhiệm vụ'}</small></div>
                          </div>
                        </td>
                        <td>
                          <span className="delegation-time">
                            <span>
                              <small>Từ</small>
                              {fmtDate(item.starts_at, true)}
                            </span>
                            <span>
                              <small>Đến</small>
                              {fmtDate(item.ends_at, true)}
                            </span>
                          </span>
                        </td>
                        <td className="delegation-reason">{item.reason}</td>
                        <td>
                          <span className={`operation-status ${state.toLowerCase()}`}>
                            <span />
                            {statusLabels[state]}
                          </span>
                        </td>
                        <td>
                          {editable && (state === 'ACTIVE' || state === 'SCHEDULED') && (
                            <div className="delegation-revoke-actions">
                              <label className="delegation-recall-option">
                                <input
                                  type="checkbox"
                                  checked={!!recall[item.id]}
                                  onChange={(event) => setRecall({ ...recall, [item.id]: event.target.checked })}
                                />
                                <span>Nhận lại việc đang chờ</span>
                              </label>
                              <button
                                type="button"
                                className="button small-button danger-outline"
                                disabled={action.busy}
                                onClick={async () => {
                                  action.setError('');
                                  if (
                                    !(await confirm(
                                      'Thu hồi lịch ủy quyền?',
                                      recall[item.id]
                                        ? 'Nhận lại các nhiệm vụ chưa xử lý. Quyết định đã ghi nhận được giữ nguyên.'
                                        : 'Những nhiệm vụ đã chuyển vẫn thuộc người nhận. Lịch sẽ ngừng áp dụng cho các lần chuyển tiếp theo.',
                                    ))
                                  )
                                    return;
                                  await action.run(async () => {
                                    await api('operations/delegations/' + item.id + '/revoke', 'POST', {
                                      recall: !!recall[item.id],
                                    });
                                    list.reload();
                                  }, 'Đã thu hồi lịch ủy quyền.');
                                }}
                              >
                                Thu hồi
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={current} pageSize={10} total={rows.length} onChange={setPage} />
          </>
        ) : (
          <Empty
            title={hasFilters ? 'Không tìm thấy lịch ủy quyền' : 'Chưa có lịch ủy quyền'}
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                : 'Tạo lịch để bố trí người xử lý thay khi bạn vắng mặt.'
            }
            action={
              hasFilters ? (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              ) : undefined
            }
          />
        )}
      </div>
      {creating && (
        <Modal
          title="Tạo lịch ủy quyền"
          headerActions={
            <HelpPopover label="Hướng dẫn tạo lịch ủy quyền">
              Chọn người nhận và thời gian bạn cần được hỗ trợ. Quyền và phạm vi xử lý được kiểm
              tra trên từng hồ sơ.
            </HelpPopover>
          }
          onClose={() => {
            if (!action.busy) setCreating(false);
          }}
        >
          <form
            className="directory-dialog-form delegation-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (action.busy || !editable) return;
              const startDate = parseLocalDateTime(starts),
                endDate = parseLocalDateTime(ends);
              if (!startDate || !endDate) {
                action.setError('');
                setShowDateTimeErrors(true);
                const form = event.currentTarget;
                requestAnimationFrame(() => {
                  form.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
                });
                return;
              }
              if (endDate <= startDate) {
                action.setError('Thời gian kết thúc phải sau thời gian bắt đầu.');
                return;
              }
              if (
                endDate.getTime() <= Date.now() ||
                endDate.getTime() - startDate.getTime() > 90 * 86400000
              ) {
                action.setError('Lịch ủy quyền cần còn hiệu lực và dài tối đa 90 ngày.');
                return;
              }
              if (!reason.trim()) {
                action.setError('Vui lòng nhập lý do ủy quyền.');
                return;
              }
              if (
                await action.run(async () => {
                  await api('operations/delegations', 'POST', {
                    delegateAssignmentId: person,
                    startsAt: startDate.toISOString(),
                    endsAt: endDate.toISOString(),
                    reason: reason.trim(),
                  });
                  list.reload();
                }, 'Đã lưu lịch ủy quyền.')
              ) {
                setCreating(false);
                clearFilters();
              }
            }}
          >
            <ErrorBox message={people.error} />
            {people.error && (
              <button type="button" className="button small-button" onClick={people.reload}>
                Tải lại người nhận
              </button>
            )}
            <fieldset disabled={action.busy}>
              <label className="field-label">
                Người nhận ủy quyền *
                <small>Chọn quản lý cùng đơn vị hoặc người có quyền duyệt hay nhận ủy quyền.</small>
                <select
                  required
                  disabled={people.loading || Boolean(people.error)}
                  value={person}
                  onChange={(event) => setPerson(event.target.value)}
                >
                  <option value="">
                    {people.loading ? 'Đang tải người nhận…' : 'Chọn người nhận ủy quyền'}
                  </option>
                  {people.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.position} · {item.unit} ({item.code})
                    </option>
                  ))}
                </select>
              </label>
              {!people.loading && !people.error && !people.data?.length && (
                <p className="helper">Chưa có nhân sự phù hợp để nhận ủy quyền.</p>
              )}
              <p className="helper">Đơn do người nhận tự lập sẽ không được chuyển cho họ.</p>
              <div className="delegation-dates">
                <DateTimePicker
                  label="Bắt đầu"
                  required
                  value={starts}
                  showErrors={showDateTimeErrors}
                  onChange={setStarts}
                />
                <DateTimePicker
                  label="Kết thúc"
                  required
                  value={ends}
                  min={starts}
                  showErrors={showDateTimeErrors}
                  onChange={setEnds}
                />
                <small role="status">{(() => {
                  const start=parseLocalDateTime(starts),end=parseLocalDateTime(ends);
                  if (!start || !end) return 'Thời lượng tối đa 90 ngày.';
                  const minutes=(end.getTime()-start.getTime())/60000;
                  return minutes<=0 ? 'Kết thúc phải sau thời điểm bắt đầu.' : minutes>129600 ? 'Vượt giới hạn 90 ngày.' :
                    'Thời lượng '+Math.floor(minutes/1440)+' ngày '+Math.floor(minutes%1440/60)+' giờ '+minutes%60+' phút';
                })()}</small>
              </div>
              <label className="field-label">
                Lý do ủy quyền *
                <textarea
                  required
                  maxLength={1000}
                  rows={2}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Ví dụ: Nghỉ phép, công tác hoặc cần người xử lý thay…"
                />
              </label>
              <p className="delegation-form-hint">
                <TbCalendarTime size={16} aria-hidden="true" />
                {person && parseLocalDateTime(starts) && parseLocalDateTime(ends)
                  ? 'Người nhận · ' + people.data?.find(item=>item.id===person)?.name + ' · ' + fmtDate(parseLocalDateTime(starts)!.toISOString(),true) + ' – ' + fmtDate(parseLocalDateTime(ends)!.toISOString(),true)
                  : 'Hệ thống kiểm tra yêu cầu đang chờ mỗi phút.'}
              </p>
              <ErrorBox message={action.error} />
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setCreating(false)}>
                  Hủy
                </button>
                <button
                  type="submit"
                  className="button primary"
                  disabled={people.loading || Boolean(people.error) || !people.data?.length}
                >
                  {action.busy ? 'Đang lưu…' : 'Lưu lịch ủy quyền'}
                </button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}
    </section>
  );
}
