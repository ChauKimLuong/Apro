'use client';
import {PeopleSheet} from './people-sheet';
import {EditPerson} from '@/features/settings/components/account-tools';
import { AssignmentPicker } from './assignment-picker';
import {
  Avatar,
  Badge,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  Pagination,
  Search,
} from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { DirectoryTableScroll } from '@/components/shared/directory-table-scroll';
import { HelpPopover } from '@/components/shared/help-popover';
import '@/components/shared/directory-page.css';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { loadPeople, loadProvisioning, saveAssignment } from '../api';
import { loadOrganization } from '@/features/organization/api';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import {
  TbArrowRight as ArrowRight,
  TbLock as LockKey,
  TbPlus as Plus,
  TbUserPlus as UserPlus,
} from 'react-icons/tb';
import Link from 'next/link';
import { useState } from 'react';
import { activeAssignment } from '@/features/people/lib/active-assignment';

const currentRoles = (roles: any[] = []) =>
  roles.filter(
    (role) =>
      !role.revoked_at &&
      (!role.valid_from || new Date(role.valid_from) <= new Date()) &&
      (!role.valid_until || new Date(role.valid_until) > new Date()),
  );

function AccountAccessLinks({ mailpit = false }: { mailpit?: boolean }) {
  const isLocal =
    typeof window !== 'undefined' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);

  return (
    <div className="directory-account-links">
      <Link className="text-link" href="/login" target="_blank" rel="noreferrer">
        Trang đăng nhập
      </Link>
      <Link className="text-link" href="/forgot-password" target="_blank" rel="noreferrer">
        Quên mật khẩu
      </Link>
      {mailpit && isLocal && (
        <a className="text-link" href="http://127.0.0.1:8025" target="_blank" rel="noreferrer">
          Mở hộp thư Mailpit
        </a>
      )}
    </div>
  );
}

export function People() {
  const { actor, confirm } = useSession();
  const people = useResource<any[]>(can(actor, 'ROLE_ASSIGN') ? 'people-with-roles' : 'people', loadPeople),
    directory = useResource<any>(can(actor, 'ORGANIZATION_VIEW') ? 'organization' : null, loadOrganization),
    provisioning = useResource<any>(can(actor, 'USER_CREATE') ? 'users/provisioning-options' : null, loadProvisioning),
    options = useResource<any>(can(actor, 'USER_UPDATE') ? 'employee-assignments/options' : null, loadProvisioning),
    action = useAction();
  const [search, setSearch] = useState(''),
    [unit, setUnit] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [mode, setMode] = useState<string | null>(null),
    [form, setForm] = useState<any>({});
  const [createdAccount, setCreatedAccount] = useState<{
    email: string;
    emailDelivery: 'SENT' | 'FAILED';
    mailpit: boolean;
  } | null>(null);
  const selected = people.data?.find((p) => p.id === selectedId),
    editable = can(actor, 'USER_UPDATE');
  const query = normalizeSearchText(search.trim());
  const rows = (people.data || []).filter(
    (person) =>
      normalizeSearchText([person.employee_code, person.full_name, person.email].join(' ')).includes(query) &&
      (!status || person.status === status) &&
      (!unit ||
        person.assignments.some(
          (assignment: any) => assignment.unit_id === unit && activeAssignment(assignment),
        )),
  );
  const activePage = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const visibleRows = rows.slice((activePage - 1) * 10, activePage * 10);
  const hasFilters = Boolean(query || unit || status);
  function clearFilters() {
    setSearch('');
    setUnit('');
    setStatus('');
    setPage(1);
  }
  function openPerson(person: any) {
    action.setError('');
    setSelectedId(person.id);
    setMode('detail');
  }
  const assignments =
    people.data?.flatMap((p) =>
      p.assignments
        .filter(activeAssignment)
        .map((a: any) => ({ ...a, employeeCode: p.employee_code, email:p.email, isPrimary:a.is_primary, full_name: p.full_name, user_id: p.id })),
    ) || [];
  function newAssignment(person: any) {
    action.setError('');
    setSelectedId(person.id);
    setForm({
      userId: person.user_id,
      unitId: '',
      positionId: '',
      managerAssignmentId: '',
      isPrimary: !person.assignments.some((a: any) => a.is_primary && activeAssignment(a)),
      isUnitHead: false,
      type: 'REGULAR',
    });
    setMode('assignment');
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách quản lý nhân sự và phân công">
        Mở hồ sơ nhân sự để xem vị trí công tác, quản lý trực tiếp và lịch sử phân công. Sau khi tạo
        tài khoản, thêm phân công chính thức làm phân công chính để nhận quyền gửi yêu cầu mặc định.
      </HelpPopover>
      {people.data&&<PeopleSheet people={people.data} options={provisioning.data??undefined} reload={people.reload}/>}{can(actor, 'USER_CREATE') && (
        <button
          type="button"
          className="button primary"
          onClick={() => {
            action.setError('');
            setForm({ fullName: '', email: '' });
            setMode('new');
          }}
        >
          <UserPlus size={19} />
          Thêm nhân sự
        </button>
      )}
    </>
  );
  return (
    <section className="directory-page workspace-list people-directory" aria-label="Nhân sự và phân công">
      <h1 className="sr-only">Nhân sự & phân công</h1>
      <ErrorBox message={people.error || directory.error || action.error} />
      <div className="directory-toolbar" role="group" aria-label="Tìm và lọc nhân sự">
        <Search
          size="large"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Mã nhân viên, họ tên, email…"
        />
        <FilterSelect
          size="large"
          label="Đơn vị công tác"
          value={unit}
          disabled={directory.loading || Boolean(directory.error)}
          onChange={(event) => {
            setUnit(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả đơn vị</option>
          {directory.data?.units.map((item: any) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          size="large"
          label="Trạng thái tài khoản"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="INACTIVE">Chờ kích hoạt</option>
          <option value="LOCKED">Đã khóa</option>
        </FilterSelect>
        {hasFilters && <button type="button" className="button" onClick={clearFilters}>Xóa bộ lọc</button>}
        <span className="directory-count" role="status">
          {people.refreshing
            ? 'Đang cập nhật…'
            : !people.loading && !people.error && `${rows.length} nhân sự`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel directory-results" aria-busy={people.loading}>
        {people.initialLoading ? (
          <Loading />
        ) : people.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={people.reload}>
              Thử lại
            </button>
          </div>
        ) : !rows.length ? (
          <Empty
            title={hasFilters ? 'Không tìm thấy nhân sự' : 'Chưa có nhân sự'}
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                : 'Thêm tài khoản và phân công công tác để bắt đầu.'
            }
            action={
              hasFilters && (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )
            }
          />
        ) : (
          <>
            <DirectoryTableScroll label="Bảng nhân sự">
              <table>
                <thead>
                  <tr>
                    <th>Nhân sự</th>
                    <th>Đơn vị / chức danh</th>
                    <th>Quản lý trực tiếp</th>
                    <th>Vai trò đang có</th>
                    <th>Trạng thái</th>
                    <th>
                      <span className="sr-only">Chi tiết</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((p) => {
                    const activeAssignments = p.assignments.filter(activeAssignment);
                    const a =
                      activeAssignments.find((assignment: any) =>
                        unit ? assignment.unit_id === unit : assignment.is_primary,
                      ) || activeAssignments[0];
                    const roles = currentRoles(a?.roles);
                    return (
                      <tr key={p.id}>
                        <td>
                          <button
                            className="person-cell row-button"
                            type="button"
                            onClick={() => openPerson(p)}
                          >
                            <Avatar id={p.user_id} name={p.full_name} />
                            <div>
                              <span className="person-name-row">
                                <b>{p.full_name}</b>
                                {p.employee_code && (
                                  <span className="person-code">{p.employee_code}</span>
                                )}
                              </span>
                              <span className="subtext">{p.email}</span>
                            </div>
                          </button>
                        </td>
                        <td>
                          {a ? (
                            <>
                              <b>{a.unit_name}</b>
                              <span className="subtext">{a.position_name}</span>
                              {activeAssignments.length > 1 && (
                                <span className="directory-assignment-note">
                                  +{activeAssignments.length - 1} phân công khác
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="muted">Chưa phân công</span>
                          )}
                        </td>
                        <td>{a?.manager_name || <span className="muted">—</span>}</td>
                        <td>
                          <div className="tag-wrap">
                            {roles.length ? (
                              <>
                                {roles.slice(0, 2).map((r: any) => (
                                  <span className="tag" key={r.id}>
                                    {r.name}
                                  </span>
                                ))}
                                {roles.length > 2 && (
                                  <span
                                    className="tag tag-more"
                                    title={roles.map((r: any) => r.name).join(', ')}
                                  >
                                    +{roles.length - 2} vai trò
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="muted">Chưa có vai trò</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <Badge status={p.status} />
                        </td>
                        <td>
                          <button
                            className="icon-button"
                            type="button"
                            title={'Xem hồ sơ ' + p.full_name}
                            aria-label={'Chi tiết ' + p.full_name}
                            onClick={() => openPerson(p)}
                          >
                            <ArrowRight size={18} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DirectoryTableScroll>
            <Pagination page={activePage} total={rows.length} pageSize={10} onChange={setPage} />
          </>
        )}
      </div>
      {mode === 'new' && (
        <Modal title="Thêm nhân sự" onClose={() => setMode(null)}>
          <form
            className="directory-dialog-form"
            onSubmit={async (e) => {
              e.preventDefault();
              await action.run(async () => {
                const result = await api<{
                  data: { email: string };
                  emailDelivery: 'SENT' | 'FAILED';
                  mailpit: boolean;
                }>('users', 'POST', {
                  fullName: form.fullName,
                  email: form.email,
                  organizationalUnitId: form.unitId,
                  positionId: form.positionId,
                });
                people.reload();
                setMode(null);
                setCreatedAccount({
                  email: result.data.email,
                  emailDelivery: result.emailDelivery,
                  mailpit: result.mailpit,
                });
              });
            }}
          >
            <label className="field-label">
              Họ và tên *
              <input
                required
                maxLength={150}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </label>
            <label className="field-label">
              Email công việc *
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label className="field-label">Đơn vị *
              <select required value={form.unitId ?? ''} onChange={(e) => setForm({ ...form, unitId: e.target.value })}>
                <option value="">Chọn đơn vị</option>
                {provisioning.data?.units.map((item: { id: string; name: string }) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="field-label">Chức danh *
              <select required value={form.positionId ?? ''} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>
                <option value="">Chọn chức danh</option>
                {provisioning.data?.positions.map((item: { id: string; name: string }) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <ErrorBox message={provisioning.error} />
            <ErrorBox message={action.error} />
            <div className="modal-actions">
              <button className="button" type="button" disabled={action.busy} onClick={() => setMode(null)}>
                Hủy
              </button>
              <button className="button primary" disabled={action.busy}>
                {action.busy ? 'Đang tạo…' : 'Thêm nhân sự'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {createdAccount && (
        <Modal title="Tài khoản đã được tạo" onClose={() => setCreatedAccount(null)}>
          <div className="directory-account-access">
            <p>
              Email đăng nhập <strong>{createdAccount.email}</strong>
            </p>
            {createdAccount.emailDelivery === 'SENT' ? (
              <p>{createdAccount.mailpit
                ? 'Thư cấp tài khoản đã vào Mailpit trên máy thử nghiệm. Mật khẩu tạm có hiệu lực trong 24 giờ.'
                : 'Máy chủ email đã nhận thư cấp tài khoản. Mật khẩu tạm có hiệu lực trong 24 giờ.'}</p>
            ) : (
              <ErrorBox message="Chưa gửi được thư cấp mật khẩu. Khi dịch vụ email hoạt động lại, dùng Quên mật khẩu để đặt mật khẩu mới." />
            )}
            <AccountAccessLinks mailpit={createdAccount.mailpit} />
          </div>
          <div className="modal-actions">
            <button type="button" className="button primary" onClick={() => setCreatedAccount(null)}>
              Đóng
            </button>
          </div>
        </Modal>
      )}
      {(mode === 'assignment' || mode === 'transfer') && (
        <Modal
          title={'Phân công công tác' + (selected ? ' · ' + selected.full_name : '')}
          onClose={() => setMode(null)}
        >
          <form
            className="directory-dialog-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await action.run(async () => {
                  if (form.assignmentId) {
                    const path = 'employee-assignments/' + form.assignmentId;
                    if (form.unitId !== form.previousUnitId || form.positionId !== form.previousPositionId) {
                      await api(path + '/transfer', 'PATCH', { organizationalUnitId: form.unitId, positionId: form.positionId });
                    } else {
                      await api(path + '/manager', 'PATCH', { managerAssignmentId: form.managerAssignmentId || null });
                    }
                  } else await saveAssignment(form);
                  people.reload();
                }, 'Đã tạo phân công. Kiểm tra quyền gửi yêu cầu và cấp thêm vai trò nếu cần.')
              )
                setMode('detail');
            }}
          >
            <label className="field-label">
              Đơn vị *
              <select
                required
                value={form.unitId}
                onChange={(e) => setForm({ ...form, unitId: e.target.value })}
              >
                <option value="">Chọn đơn vị</option>
                {options.data?.units
                  .filter((u: any) => u.status === 'ACTIVE')
                  .map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field-label">
              Chức danh *
              <select
                required
                value={form.positionId}
                onChange={(e) => setForm({ ...form, positionId: e.target.value })}
              >
                <option value="">Chọn chức danh</option>
                {options.data?.positions
                  .filter((p: any) => p.status === 'ACTIVE')
                  .map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <fieldset disabled={!!form.assignmentId && (form.unitId !== form.previousUnitId || form.positionId !== form.previousPositionId)}>
              <AssignmentPicker label="Quản lý trực tiếp" placeholder="Không có" items={assignments.filter(a=>a.user_id!==form.userId)}
                value={form.managerAssignmentId || ''} onChange={managerAssignmentId=>setForm({...form,managerAssignmentId})}/>
            </fieldset>
            <label className="checkbox-label"><input type="checkbox" disabled={!!form.assignmentId} checked={form.isPrimary}
                onChange={(e) => setForm({ ...form, isPrimary: e.target.checked })}
              />
              Phân công chính
            </label>
            <ErrorBox message={action.error} />
            <div className="modal-actions">
              <button type="button" className="button" disabled={action.busy} onClick={() => setMode(null)}>
                Hủy
              </button>
              <button className="button primary" disabled={action.busy}>
                {action.busy ? 'Đang lưu…' : 'Lưu phân công'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {mode === 'detail' && selected && (
        <Modal title="Hồ sơ nhân sự" wide onClose={() => setMode(null)}>
          <div className="directory-person-profile">
            <div className="profile-heading">
              <Avatar id={selected.user_id} name={selected.full_name} />
              <div>
                <div className="person-name-row">
                  <h2>{selected.full_name}</h2>
                  {selected.employee_code && (
                    <span className="person-code">{selected.employee_code}</span>
                  )}
                </div>
                <p>{selected.email}</p>
              </div>
              <Badge status={selected.status} />
            </div>
            <div className="people-actions">
            {actor.permissions.USER_UPDATE?.includes('ORGANIZATION')&&<EditPerson person={selected} reload={people.reload}/>}
            </div>
            {(selected.status === 'ACTIVE' || actor.permissions.USER_UPDATE?.includes('ORGANIZATION')) && (
              <details className="people-access">
                <summary>Tài khoản và bảo mật</summary>
            {actor.permissions.USER_UPDATE?.includes('ORGANIZATION')&&<button className="button" disabled={action.busy} onClick={async()=>{if(await confirm('Gửi mã đặt lại mật khẩu?',selected.email))await action.run(async()=>{await api('auth/forgot-password','POST',{email:selected.email})},'Đã yêu cầu gửi mã đến email nhân viên.')}}>Gửi mã đặt lại mật khẩu</button>}
                {selected.status === 'ACTIVE' && <>
                <p>
                  Dùng email trong hồ sơ để đăng nhập. Mật khẩu tạm được gửi qua email khi cấp tài
                  khoản. Dùng Quên mật khẩu nếu chưa nhận được thư hoặc mật khẩu tạm đã hết hạn.
                </p>
                <AccountAccessLinks />
                </>}
              </details>
            )}
            <div className="section-heading">
              <h3>Lịch sử phân công</h3>
              {editable && (
                <button className="button small-button" onClick={() => newAssignment(selected)}>
                  <Plus size={17} />
                  Thêm phân công
                </button>
              )}
            </div>
            {selected.assignments.length ? (
              <div className="directory-assignment-list employee-history">
                {selected.assignments.map((a: any) => {
                  const assignedRoles = currentRoles(a.roles);
                  const canEditAssignment = editable && activeAssignment(a);
                  const canEndAssignment = canEditAssignment && !a.is_primary;
                  return (
                    <div className="assignment-card" key={a.id}>
                      <div className="section-heading">
                        <div>
                          <b>{a.position_name}</b>
                          <p>{a.unit_name}</p>
                        </div>
                        <Badge status={activeAssignment(a) ? 'ACTIVE' : 'INACTIVE'} />
                      </div>
                      <div className="assignment-card-meta">
                        <p className="muted">
                          Quản lý: {a.manager_name || 'Không có'} ·{' '}
                          {a.is_primary ? 'Phân công chính' : 'Kiêm nhiệm'}
                        </p>
                        <p className="subtext">
                          {fmtDate(a.started_at)} → {a.ended_at ? fmtDate(a.ended_at) : 'Hiện tại'}
                        </p>
                      </div>
                      {assignedRoles.length > 0 ? (
                        <div className="tag-wrap">
                          {assignedRoles.map((r: any) => (
                            <span className="tag" key={r.id}>
                              {r.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="assignment-card-empty muted">Chưa có vai trò</p>
                      )}
                      {canEditAssignment && (
                        <div className="assignment-card-actions">
                          <button
                            type="button"
                            className="button small-button"
                            onClick={() => {
                              action.setError('');
                              setForm({
                                assignmentId: a.id,
                                userId: selected.user_id,
                                unitId: a.unit_id,
                                positionId: a.position_id,
                                previousUnitId: a.unit_id,
                                previousPositionId: a.position_id,
                                managerAssignmentId: a.manager_assignment_id ?? '',
                                isPrimary: a.is_primary,
                              });
                              setMode('transfer');
                            }}
                          >
                            Sửa phân công
                          </button>
                          {canEndAssignment && (
                            <button
                              type="button"
                              className="button small-button danger-outline"
                              disabled={action.busy}
                              onClick={async () => {
                                if (
                                  await confirm(
                                    'Kết thúc phân công?',
                                    'Quyền gắn với phân công này sẽ được thu hồi. Lịch sử hồ sơ được giữ nguyên.',
                                  )
                                )
                                  action.run(async () => {
                                    await api('employee-assignments/' + a.id + '/end', 'PATCH');
                                    people.reload();
                                  }, 'Đã kết thúc phân công.');
                              }}
                            >
                              Kết thúc phân công
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty
                title="Chưa có phân công"
                description="Thêm phân công chính để nhân sự đăng nhập và nhận quyền theo vai trò."
              />
            )}
            <ErrorBox message={action.error} />
            <div className="modal-actions employee-actions">
              {editable && (
                <button
                  type="button"
                  className="button danger-outline profile-status-action"
                  disabled={action.busy || selected.id === actor.userId}
                  onClick={async () => {
                    const status = selected.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
                    if (
                      await confirm(
                        status === 'LOCKED' ? 'Khóa tài khoản?' : 'Mở tài khoản?',
                        status === 'LOCKED'
                          ? 'Nhân sự sẽ bị đăng xuất và không thể đăng nhập.'
                          : 'Nhân sự có thể đăng nhập với phân công đang hiệu lực.',
                      )
                    )
                      action.run(async () => {
                        await api('users/' + selected.user_id + '/status', 'PATCH', { status });
                        people.reload();
                      }, 'Đã cập nhật tài khoản.');
                  }}
                >
                  <LockKey size={17} />
                  {selected.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở tài khoản'}
                </button>
              )}
              <button type="button" className="button" onClick={() => setMode(null)}>
                Đóng hồ sơ
              </button>
              {can(actor, 'ROLE_ASSIGN') && (
                <Link className="button primary" href={'/roles?employee=' + encodeURIComponent(selected.employee_code)}>
                  Quản lý vai trò <ArrowRight size={17} />
                </Link>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
