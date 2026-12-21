'use client';

import { DatePicker } from '@/components/shared/date-picker';
import { useState } from 'react';
import { TbChevronRight, TbCircleCheck, TbPlus, TbShieldCheck, TbUsers, TbX } from 'react-icons/tb';
import {
  Avatar,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  Pagination,
  Search,
} from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { activeAssignment } from '@/features/people/lib/active-assignment';
import { api } from '@/lib/api/client';
import { loadPeople } from '@/features/people/api';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { normalizeSearchText } from '@/lib/format/search-text';
import '@/components/shared/directory-page.css';
import './roles.css';

type Permission = { code: string; name: string };
type Role = {
  id: string;
  code: string;
  name: string;
  description?: string;
  is_active: boolean;
  permissions: Permission[];
};
type Grant = {
  id: string;
  code: string;
  name: string;
  scope_type: string;
  valid_from?: string;
  valid_until: string | null;
  revoked_at: string | null;
};
type Assignment = {
  id: string;
  unit_name: string;
  position_name: string;
  started_at?: string;
  ended_at: string | null;
  roles: Grant[];
};
import { AssignmentPicker } from '@/features/people/components/assignment-picker';
type Person = { employee_code:string; email:string;  id: string; full_name: string; assignments: Assignment[] };
const organizationRoles = ['SYSTEM_ADMIN', 'HR_OPERATOR', 'ORGANIZATION_MANAGER'];
const blankForm = {
  assignmentId: '',
  roleId: '',
  scopeType: 'ORGANIZATIONAL_UNIT',
  validUntil: '',
};
const statusLabels = {
  active: 'Đang hiệu lực',
  expired: 'Đã hết hạn',
  revoked: 'Đã thu hồi',
  scheduled: 'Chưa hiệu lực',
};

function grantStatus(grant: Grant) {
  if (grant.revoked_at) return 'revoked';
  if (grant.valid_until && new Date(grant.valid_until).getTime() <= Date.now()) return 'expired';
  if (grant.valid_from && new Date(grant.valid_from).getTime() > Date.now()) return 'scheduled';
  return 'active';
}
function PermissionList({ permissions }: { permissions: Permission[] }) {
  const names: Record<string,string> = {FORM:'Biểu mẫu',REQUEST:'Yêu cầu',WORKFLOW:'Quy trình',ROLE:'Phân quyền',EMPLOYEE:'Nhân sự',AI:'AI',AUDIT:'Nhật ký',METRICS:'Báo cáo',ORGANIZATION:'Cơ cấu tổ chức'};
  const groups = new Map<string,Permission[]>();
  for (const permission of permissions) {
    const title = names[permission.code.split('_')[0]] ?? 'Quản trị khác';
    groups.set(title,[...(groups.get(title) ?? []),permission]);
  }
  return permissions.length ? (
    <div>{[...groups].map(([label,items])=><section key={label}>
    <h4>{label} · {items.length}</h4>
    <ul className="roles-permissions">
      {items.map((permission) => (
        <li key={permission.code}>
          <TbCircleCheck size={17} aria-hidden="true" />
          <div>
            <span>{permission.name}</span>
            <code>{permission.code}</code>
          </div>
        </li>
      ))}
    </ul></section>)}</div>
  ) : (
    <p className="roles-note">Vai trò này chưa có quyền được cấu hình.</p>
  );
}

async function loadRoles(_path: string, signal: AbortSignal): Promise<Role[]> {
  const { data } = await api<{ data: (Omit<Role, 'is_active'> & { isActive: boolean })[] }>('system-roles', 'GET', undefined, { signal });
  return data.map((role) => ({ ...role, is_active: role.isActive }));
}

async function loadPermissionCatalog(path: string, signal: AbortSignal) {
  const { data } = await api<{ data: (Permission & { assignable: boolean })[] }>(path, 'GET', undefined, { signal });
  return data;
}

export function Roles() {
  const roles = useResource<Role[]>('system-roles', loadRoles);
  const people = useResource<Person[]>('people-with-roles', loadPeople);
  const { actor, confirm, refresh } = useSession();
  const action = useAction();
  const [tab, setTab] = useState<'assignments' | 'catalog'>('assignments');
  const [grant, setGrant] = useState(false);
  const [permissionSearch,setPermissionSearch]=useState('');
  const [roleEditor, setRoleEditor] = useState<{ id?: string; code: string; name: string; description: string; permissions: string[] } | null>(null);
  const permissionCatalog = useResource(roleEditor ? 'system-roles/permissions/catalog' : null, loadPermissionCatalog);
  const [form, setForm] = useState(blankForm);
  const [search, setSearch] = useState(() => typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('employee') ?? '');
  const [roleFilter, setRoleFilter] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [roleSearch, setRoleSearch] = useState('');
  const assignments = (people.data || []).flatMap((person) =>
    person.assignments
      .filter(
        (assignment) =>
          activeAssignment(assignment) &&
          (!assignment.started_at || new Date(assignment.started_at).getTime() <= Date.now()),
      )
      .map((assignment) => ({ ...assignment, employeeCode:person.employee_code,email:person.email, full_name: person.full_name, user_id: person.id })),
  );
  const grants = assignments.flatMap((assignment) =>
    assignment.roles.map((role) => ({ ...role, assignment })),
  );
  const query = normalizeSearchText(search.trim());
  const rows = grants.filter(
    (row) =>
      normalizeSearchText(
        `${row.assignment.employeeCode} ${row.assignment.email} ${row.assignment.full_name} ${row.assignment.position_name} ${row.assignment.unit_name} ${row.name} ${row.code}`,
      ).includes(query) &&
      (!roleFilter || row.code === roleFilter) &&
      (!status || grantStatus(row) === status),
  );
  const activePage = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const visibleRows=rows.slice((activePage-1)*10,activePage*10);
  const hasFilters = Boolean(query || roleFilter || status);
  const catalog = (roles.data || []).filter((role) =>
    normalizeSearchText(
      `${role.name} ${role.code} ${role.permissions.map((p) => `${p.name} ${p.code}`).join(' ')}`,
    ).includes(normalizeSearchText(roleSearch.trim())),
  );
  const selectedRole = catalog.find((role) => role.id === selectedRoleId) || catalog[0];
  const formRole = roles.data?.find((role) => role.id === form.roleId);
  const formAssignment = assignments.find((assignment) => assignment.id === form.assignmentId);
  const forcedScope = Boolean(formRole && organizationRoles.includes(formRole.code));
  const duplicate = Boolean(
    formRole &&
      formAssignment?.roles.some(
        (role) =>
          role.code === formRole.code && ['active', 'scheduled'].includes(grantStatus(role)),
      ),
  );
  const loading = roles.loading || people.loading;
  const error = roles.error || people.error;
  const tomorrow = new Date(Date.now() + 86400000);
  const minDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

  function clearFilters() {
    setSearch('');
    setRoleFilter('');
    setStatus('');
    setPage(1);
  }
  function openGrant(roleId = '') {
    action.setError('');
    const role = roles.data?.find((item) => item.id === roleId);
    setForm({
      ...blankForm,
      assignmentId: assignments.find(a=>a.employeeCode === search.trim().toUpperCase())?.id ?? '',
      roleId,
      scopeType:
        role && organizationRoles.includes(role.code) ? 'ORGANIZATION' : 'ORGANIZATIONAL_UNIT',
    });
    setGrant(true);
  }
  function closeGrant() {
    if (!action.busy) setGrant(false);
  }

  const pageActions = (
    <>
      {tab === 'catalog' && (
        <button
          type="button"
          className="button primary"
          onClick={() => {
            action.setError('');
            setPermissionSearch('');
            setRoleEditor({ code: '', name: '', description: '', permissions: [] });
          }}
        >
          <TbPlus size={18} aria-hidden="true" />
          Tạo vai trò
        </button>
      )}
      <HelpPopover label="Cách quản lý vai trò và quyền">
        Vai trò tập hợp các quyền sử dụng hệ thống. Cấp vai trò cho phân công đang hoạt động, với
        phạm vi và thời hạn cụ thể. Thu hồi vai trò để ngừng các quyền được cấp từ vai trò đó.
      </HelpPopover>
      {tab === 'assignments' && <button
        type="button"
        className="button primary"
        disabled={
          loading ||
          Boolean(error) ||
          !assignments.length ||
          !roles.data?.some((role) => role.is_active)
        }
        onClick={() => openGrant()}
      >
        <TbPlus size={18} aria-hidden="true" />
        Cấp vai trò
      </button>}
    </>
  );
  return (
    <section
      className="directory-page workspace-list roles-page"
      data-view={tab}
      aria-label="Vai trò và quyền"
    >
      <h1 className="sr-only">Vai trò & quyền</h1>
      <ErrorBox message={error || (!grant ? action.error : '')} />
      <div className="directory-tabs" role="group" aria-label="Nội dung phân quyền">
        <button
          type="button"
          aria-pressed={tab === 'assignments'}
          onClick={() => setTab('assignments')}
        >
          <TbUsers size={18} aria-hidden="true" />
          Lượt gán vai trò
          {people.data && <span className="directory-tab-count">{grants.length}</span>}
        </button>
        <button type="button" aria-pressed={tab === 'catalog'} onClick={() => setTab('catalog')}>
          <TbShieldCheck size={18} aria-hidden="true" />
          Danh mục vai trò
          {roles.data && <span className="directory-tab-count">{roles.data.length}</span>}
        </button>
      </div>
      {tab === 'assignments' ? (
        <>
          <div className="directory-toolbar" role="group" aria-label="Tìm và lọc phân quyền">
            <Search
              size="large"
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Mã nhân viên, tên, email, đơn vị…"
            />
            <FilterSelect
              size="large"
              label="Vai trò"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả vai trò</option>
              {roles.data?.map((role) => (
                <option key={role.id} value={role.code}>
                  {role.name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              size="large"
              label="Trạng thái phân quyền"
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
              {!loading && !error && `${rows.length} phân quyền`}
            </span>
            <div className="toolbar-actions">{pageActions}</div>
          </div>
          <div className="panel directory-results" aria-busy={loading}>
            {loading ? (
              <Loading />
            ) : error ? (
              <div className="directory-retry">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    roles.reload();
                    people.reload();
                  }}
                >
                  Thử lại
                </button>
              </div>
            ) : !rows.length ? (
              <Empty
                title={hasFilters ? 'Không tìm thấy phân quyền' : 'Chưa có phân quyền nhân sự'}
                description={
                  hasFilters
                    ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                    : 'Chọn một phân công đang hoạt động để cấp vai trò cho nhân sự.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className="button" onClick={clearFilters}>
                      Xóa bộ lọc
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Nhân sự / phân công</th>
                        <th>Vai trò</th>
                        <th>Phạm vi</th>
                        <th>Thời hạn</th>
                        <th>Trạng thái</th>
                        <th>
                          <span className="sr-only">Thao tác</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row,index) => {
                        const showPerson=visibleRows[index-1]?.assignment.id!==row.assignment.id;
                        let span=1;
                        while(showPerson && visibleRows[index+span]?.assignment.id===row.assignment.id)span++;
                        const rowStatus = grantStatus(row);
                        const ownAdmin =
                          row.assignment.id === actor.assignmentId && row.code === 'SYSTEM_ADMIN';
                        return (
                          <tr key={row.id}>
                            {showPerson && <td rowSpan={span}>
                              <div className="person-cell">
                                <Avatar id={row.assignment.id} name={row.assignment.full_name} small />
                                <div>
                                  <span className="person-name-row">
                                    <b>{row.assignment.full_name}</b>
                                    {row.assignment.employeeCode && (
                                      <span className="person-code">
                                        {row.assignment.employeeCode}
                                      </span>
                                    )}
                                  </span>
                                  <span className="subtext">{row.assignment.position_name}</span>
                                  <span className="subtext">{row.assignment.unit_name}</span>
                                </div>
                              </div>
                            </td>}
                            <td>
                              <b>{row.name}</b>
                            </td>
                            <td>
                              <span className="roles-scope">
                                {row.scope_type === 'ORGANIZATION'
                                  ? 'Toàn tổ chức'
                                  : row.assignment.unit_name}
                              </span>
                              <span className="subtext">
                                {row.scope_type === 'ORGANIZATION'
                                  ? 'Mọi đơn vị'
                                  : 'Đơn vị của phân công'}
                              </span>
                            </td>
                            <td>
                              <span className="nowrap">
                                {row.valid_until ? fmtDate(row.valid_until) : 'Không thời hạn'}
                              </span>
                              {row.valid_from && (
                                <span className="subtext">Từ {fmtDate(row.valid_from)}</span>
                              )}
                            </td>
                            <td>
                              <span className={`roles-status ${rowStatus}`}>
                                <span aria-hidden="true" />
                                {statusLabels[rowStatus]}
                              </span>
                            </td>
                            <td>
                              {['active', 'scheduled'].includes(rowStatus) && (
                                <button
                                  type="button"
                                  className="button small-button danger-outline roles-revoke"
                                  disabled={action.busy || ownAdmin}
                                  title={
                                    ownAdmin
                                      ? 'Không thể thu hồi quyền quản trị đang sử dụng'
                                      : undefined
                                  }
                                  aria-label={`Thu hồi ${row.name} của ${row.assignment.full_name} trên ${row.scope_type === 'ORGANIZATION' ? 'toàn tổ chức' : row.assignment.unit_name}`}
                                  onClick={async () => {
                                    if (
                                      await confirm(
                                        'Thu hồi vai trò?',
                                        `Thu hồi “${row.name}” của ${row.assignment.full_name} trên ${row.scope_type === 'ORGANIZATION' ? `toàn tổ chức (phân công tại ${row.assignment.unit_name})` : row.assignment.unit_name}? Các quyền từ vai trò này sẽ ngừng hiệu lực ngay.`,
                                      )
                                    )
                                      action.run(async () => {
                                        await api('employee-assignments/' + row.assignment.id + '/role-assignments/' + row.id + '/revoke', 'PATCH');
                                        people.reload();
                                        await refresh();
                                      }, 'Đã thu hồi vai trò.');
                                  }}
                                >
                                  Thu hồi
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={activePage}
                  total={rows.length}
                  pageSize={10}
                  onChange={setPage}
                />
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="directory-toolbar">
            <Search
              size="large"
              value={roleSearch}
              onChange={setRoleSearch}
              placeholder="Tìm tên vai trò, mã hoặc quyền…"
            />
            <span className="directory-count" role="status">
              {!roles.loading && !roles.error && `${catalog.length} vai trò`}
            </span>
            <div className="toolbar-actions">{pageActions}</div>
          </div>
          {roles.loading ? (
            <Loading />
          ) : roles.error ? (
            <div className="panel directory-retry">
              <button type="button" className="button" onClick={roles.reload}>
                Thử lại
              </button>
            </div>
          ) : !selectedRole ? (
            <div className="panel">
              <Empty
                title="Không có vai trò phù hợp"
                description="Thử tìm theo tên vai trò hoặc tên quyền khác."
              />
            </div>
          ) : (
            <div className="roles-catalog">
              <div className="panel roles-list" role="group" aria-label="Chọn vai trò">
                {catalog.map((role) => (
                  <button
                    type="button"
                    key={role.id}
                    aria-pressed={role.id === selectedRole.id}
                    onClick={() => setSelectedRoleId(role.id)}
                  >
                    <span className="roles-symbol">
                      <TbShieldCheck size={21} aria-hidden="true" />
                    </span>
                    <span>
                      <b>{role.name}</b>
                      <small>
                        {role.permissions.length} quyền ·{' '}
                        {role.is_active ? 'Đang sử dụng' : 'Ngừng sử dụng'}
                      </small>
                    </span>
                    <TbChevronRight size={17} aria-hidden="true" />
                  </button>
                ))}
              </div>
              <article className="panel roles-detail" aria-label={`Chi tiết ${selectedRole.name}`}>
                <div className="roles-detail-heading">
                  <div>
                    <span className="roles-code">{selectedRole.code}</span>
                    <h2>{selectedRole.name}</h2>
                    {selectedRole.description && selectedRole.description !== selectedRole.name && (
                      <p>{selectedRole.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button"
                    disabled={
                      !selectedRole.is_active || loading || Boolean(error) || !assignments.length
                    }
                    onClick={() => openGrant(selectedRole.id)}
                  >
                    <TbPlus size={17} aria-hidden="true" />
                    Cấp vai trò này
                  </button>
                </div>
                <div
                  key={selectedRole.id}
                  className="roles-detail-body"
                  role="region"
                  aria-label={`Quyền của ${selectedRole.name}`}
                  tabIndex={0}
                >
                  <h3>
                    Quyền được cấp <span>{selectedRole.permissions.length}</span>
                  </h3>
                  <PermissionList permissions={selectedRole.permissions} />
                  {selectedRole.code.startsWith('CUSTOM_') && <div className="actions">
                    <button type="button" className="button" onClick={() => {
                      action.setError('');
                      setPermissionSearch('');
                      setRoleEditor({ id: selectedRole.id, code: selectedRole.code, name: selectedRole.name, description: selectedRole.description ?? '', permissions: selectedRole.permissions.map((item) => item.code) });
                    }}>Sửa vai trò</button>
                    <button type="button" className="button" disabled={action.busy} onClick={async () => {
                      if (!(await confirm('Đổi trạng thái vai trò?', selectedRole.name))) return;
                      await action.run(async () => {
                        await api('system-roles/' + selectedRole.id + '/status', 'PATCH', { isActive: !selectedRole.is_active });
                        roles.reload();
                        people.reload();
                        await refresh();
                      }, 'Đã cập nhật trạng thái vai trò.');
                    }}>{selectedRole.is_active ? 'Ngừng vai trò' : 'Kích hoạt vai trò'}</button>
                  </div>}
                </div>
              </article>
            </div>
          )}
        </>
      )}

      {roleEditor && (
        <Modal title={roleEditor.id ? 'Sửa vai trò' : 'Tạo vai trò'} onClose={() => { if (!action.busy) setRoleEditor(null); }}>
          <form className="directory-dialog-form" onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              const { id, code, name, description, permissions } = roleEditor;
              await api(id ? 'system-roles/' + id : 'system-roles', id ? 'PATCH' : 'POST', {
                name, description: description || null, permissionCodes: permissions, ...(id ? {} : { code }),
              });
              roles.reload();
              people.reload();
              setRoleEditor(null);
              await refresh();
            }, 'Đã lưu vai trò.');
          }}>
            {!roleEditor.id && (
              <label className="field-label">
                Mã vai trò *
                <input
                  required
                  value={roleEditor.code}
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Z][A-Z0-9]*(_[A-Z0-9]+)*"
                  placeholder="VD: QUAN_LY_DU_AN"
                  onChange={(event) => setRoleEditor({ ...roleEditor, code: event.target.value.toUpperCase() })}
                />
              </label>
            )}
            <label className="field-label">
              Tên vai trò *
              <input
                required
                minLength={2}
                maxLength={100}
                value={roleEditor.name}
                onChange={(event) => setRoleEditor({ ...roleEditor, name: event.target.value })}
              />
            </label>
            <label className="field-label">
              Mô tả
              <textarea
                rows={2}
                maxLength={500}
                value={roleEditor.description}
                onChange={(event) => setRoleEditor({ ...roleEditor, description: event.target.value })}
              />
            </label>
            <fieldset disabled={action.busy || permissionCatalog.loading}>
              <legend>Quyền có thể cấp · Đã chọn {roleEditor.permissions.length}</legend>
              <Search
                label="Tìm quyền"
                placeholder="Tìm tên hoặc mã quyền…"
                value={permissionSearch}
                onChange={setPermissionSearch}
              />
              <div className="role-permission-options">
              {Object.entries(Object.groupBy((permissionCatalog.data ?? []).filter(item=>item.assignable &&
                (item.name+' '+item.code).toLowerCase().includes(permissionSearch.trim().toLowerCase())),item=>{
                  const groups:Record<string,string>={FORM:'Biểu mẫu',WORKFLOW:'Quy trình',TASK:'Nhiệm vụ',REQUEST:'Yêu cầu',USER:'Nhân sự',ROLE:'Vai trò',ORGANIZATION:'Cơ cấu',AUDIT:'Nhật ký',METRICS:'Báo cáo',SLA:'Thời hạn'};
                  return groups[item.code.split('_')[0]] || 'Khác';
                })).map(([group,items])=><section key={group}><strong>{group}</strong>
                {items?.map((item) => (
                <label className="checkbox-label" key={item.code}>
                  <input type="checkbox" checked={roleEditor.permissions.includes(item.code)} onChange={(event) => {
                    const permissions = event.target.checked ? [...roleEditor.permissions, item.code] : roleEditor.permissions.filter((code) => code !== item.code);
                    setRoleEditor({ ...roleEditor, permissions });
                  }} /> {item.name}
                </label>
              ))}</section>)}
              </div>
            </fieldset>
            <ErrorBox message={action.error || permissionCatalog.error} />
            <div className="modal-actions">
              <button type="button" className="button" disabled={action.busy} onClick={() => setRoleEditor(null)}>
                Hủy
              </button>
              <button className="button primary" disabled={action.busy || !roleEditor.permissions.length}>
                {action.busy ? 'Đang lưu…' : roleEditor.id ? 'Lưu thay đổi' : 'Tạo vai trò'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {grant && (
        <Modal title="Cấp vai trò" onClose={closeGrant}>
          <form
            className="directory-dialog-form roles-grant-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if ((form.validUntil && form.validUntil < minDate) || duplicate || action.busy || !formRole?.is_active || !formAssignment) return;
              if (
                await action.run(async () => {
                  await api('employee-assignments/' + form.assignmentId + '/role-assignments', 'POST', {
                    systemRoleId: form.roleId,
                    scopeType: form.scopeType === 'ORGANIZATION' ? 'GLOBAL' : form.scopeType,
                    ...(form.validUntil ? { validUntil: new Date(form.validUntil + 'T23:59:59+07:00').toISOString() } : {}),
                  });
                  people.reload();
                  await refresh();
                }, 'Đã cấp vai trò.')
              )
                setGrant(false);
            }}
          >
            <p className="roles-intro">
              Chọn người nhận và vai trò, sau đó kiểm tra phạm vi áp dụng.
            </p>
            <fieldset disabled={action.busy}>
              <AssignmentPicker label="Nhân sự / phân công *" items={assignments} required
                value={form.assignmentId} onChange={assignmentId=>setForm({...form,assignmentId})}/>
              <label className="field-label">
                Vai trò *
                <select
                  required
                  value={form.roleId}
                  onChange={(event) => {
                    const role = roles.data?.find((item) => item.id === event.target.value);
                    setForm({
                      ...form,
                      roleId: event.target.value,
                      scopeType:
                        role && organizationRoles.includes(role.code)
                          ? 'ORGANIZATION'
                          : 'ORGANIZATIONAL_UNIT',
                    });
                  }}
                >
                  <option value="">Chọn vai trò</option>
                  {roles.data
                    ?.filter((role) => role.is_active)
                    .map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                </select>
              </label>
              {formRole && (
                <details className="roles-grant-permissions">
                  <summary>Xem {formRole.permissions.length} quyền của vai trò</summary>
                  <PermissionList permissions={formRole.permissions} />
                </details>
              )}
              <div className="form-fields">
                <label className="field-label">
                  Phạm vi áp dụng
                  <select
                    disabled={forcedScope || action.busy}
                    value={form.scopeType}
                    onChange={(event) => setForm({ ...form, scopeType: event.target.value })}
                  >
                    <option value="ORGANIZATIONAL_UNIT">Đơn vị của phân công</option>
                    <option value="ORGANIZATION">Toàn tổ chức</option>
                  </select>
                  <small>
                    {forcedScope
                      ? 'Vai trò quản trị yêu cầu phạm vi toàn tổ chức.'
                      : form.scopeType === 'ORGANIZATION'
                        ? 'Quyền áp dụng trên mọi đơn vị trong tổ chức.'
                        : formAssignment
                          ? `Áp dụng tại ${formAssignment.unit_name}.`
                          : 'Phạm vi theo đơn vị của phân công được chọn.'}
                  </small>
                </label>
                <div className="field-label">
                  <label htmlFor="grant-expiry">Ngày hết hiệu lực</label>
                  <div className="roles-expiry-control">
                    <DatePicker
                      id="grant-expiry"
                      value={form.validUntil}
                      onChange={(value) => setForm({ ...form, validUntil: value })}
                    />
                    {form.validUntil && (
                      <button
                        className="icon-button"
                        type="button"
                        aria-label="Xóa ngày hết hiệu lực"
                        title="Xóa ngày"
                        onClick={() => setForm({ ...form, validUntil: '' })}
                      >
                        <TbX size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <small>{form.validUntil && form.validUntil < minDate ? 'Chọn từ ngày mai trở đi.' : 'Để trống nếu cấp không thời hạn.'}</small>
                </div>
              </div>
            </fieldset>
            {formRole && formAssignment && (
              <div className="roles-grant-summary">
                <TbShieldCheck size={21} aria-hidden="true" />
                <p>
                  <b>{formAssignment.full_name}</b> ({formAssignment.position_name} · {formAssignment.unit_name}) sẽ nhận vai trò <b>{formRole.name}</b> trong
                  phạm vi{' '}
                  <b>
                    {form.scopeType === 'ORGANIZATION' ? 'toàn tổ chức' : formAssignment.unit_name}
                  </b>
                  {form.validUntil
                    ? `, đến ngày ${fmtDate(form.validUntil)}.`
                    : ', không thời hạn.'}
                </p>
              </div>
            )}
            {duplicate && (
              <p className="roles-duplicate" role="alert">
                Phân công này đã có vai trò đang hoặc sắp có hiệu lực. Hãy kiểm tra lại danh sách
                phân quyền.
              </p>
            )}
            <ErrorBox message={action.error} />
            <div className="modal-actions">
              <button className="button" type="button" disabled={action.busy} onClick={closeGrant}>
                Hủy
              </button>
              <button
                className="button primary"
                disabled={!!(form.validUntil && form.validUntil < minDate) || action.busy || duplicate || !formRole || !formAssignment}
              >
                {action.busy ? 'Đang cấp vai trò…' : 'Cấp vai trò'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
