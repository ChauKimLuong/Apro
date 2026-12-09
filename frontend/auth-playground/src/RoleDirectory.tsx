import { Fragment, useEffect, useId, useRef, useState } from 'react';
import {
  AuthError,
  getRolePermissionCatalog,
  updateSystemRoleStatus,
  type RoleCatalogPermission,
  type SystemRoleWithPermissions,
} from './api';
import { SystemRoleForm } from './SystemRoleForm';
import { Feedback } from './forms';
import { groupPermissions, permissionNotes } from './permission-groups';
import './role-directory.css';

type RoleEditor =
  | { kind: 'create' }
  | { kind: 'edit' | 'status'; role: SystemRoleWithPermissions };

function searchable(text: string) {
  return text.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

export function RoleDirectory({
  roles, busy, error, actorAssignmentId, onSaved, onReload,
}: {
  roles?: SystemRoleWithPermissions[];
  busy: boolean;
  error?: AuthError;
  actorAssignmentId?: string;
  onSaved: (role: SystemRoleWithPermissions) => void;
  onReload: () => Promise<void>;
}) {
  const editorId = useId();
  const mounted = useRef(false);
  const [view, setView] = useState<'roles' | 'permissions'>('roles');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [editor, setEditor] = useState<RoleEditor>();
  const [message, setMessage] = useState('');
  const [statusError, setStatusError] = useState<AuthError>();
  const [savingStatus, setSavingStatus] = useState(false);
  const [catalog, setCatalog] = useState<RoleCatalogPermission[]>();
  const [catalogError, setCatalogError] = useState<AuthError>();
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const canManage = Boolean(actorAssignmentId && roles && !error);
  const showCreateForm = editor?.kind === 'create';
  const editingRole = editor?.kind === 'edit' ? editor.role : undefined;
  const confirmingRole = editor?.kind === 'status' ? editor.role : undefined;
  const actionsBusy = busy || savingStatus;
  const catalogBusy = !catalog && !catalogError && Boolean(actorAssignmentId);
  const term = searchable(query.trim());
  const filteredRoles = roles?.filter(({ name, code }) => searchable(name + ' ' + code).includes(term));
  const filteredPermissions = catalog?.filter(({ name, code }) => searchable(name + ' ' + code).includes(term));

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (view !== 'permissions' || !actorAssignmentId) return;
    let current = true;
    void getRolePermissionCatalog(actorAssignmentId).then(
      (result) => { if (current) setCatalog(result); },
      (failure: unknown) => {
        if (current) setCatalogError(failure instanceof AuthError ? failure : new AuthError('Không tải được danh mục quyền.'));
      },
    );
    return () => { current = false; };
  }, [view, actorAssignmentId, catalogAttempt]);

  function switchView(next: typeof view) {
    setView(next);
    setQuery('');
    setMessage('');
    if (next === 'permissions') {
      setCatalog(undefined);
      setCatalogError(undefined);
    }
  }

  function openEditor(next?: RoleEditor) {
    setMessage('');
    setStatusError(undefined);
    setEditor(next);
  }

  function saveResult(role: SystemRoleWithPermissions, notice: string) {
    onSaved(role);
    setMessage(notice);
    setEditor(undefined);
    setExpandedId(role.id);
    setQuery('');
  }

  async function changeStatus(role: SystemRoleWithPermissions) {
    if (!actorAssignmentId || actionsBusy) return;
    setStatusError(undefined);
    setSavingStatus(true);
    try {
      const result = await updateSystemRoleStatus(role.id, !role.isActive, actorAssignmentId);
      if (mounted.current) saveResult(result.data, result.message);
    } catch (failure) {
      if (mounted.current) {
        setStatusError(failure instanceof AuthError ? failure : new AuthError('Không thể đổi trạng thái vai trò.'));
      }
    } finally {
      if (mounted.current) setSavingStatus(false);
    }
  }

  const roleForm = canManage && actorAssignmentId && editor && editor.kind !== 'status' && (
    <SystemRoleForm key={editingRole?.id ?? 'create'} actorAssignmentId={actorAssignmentId}
      role={editingRole} onSaved={saveResult} />
  );

  return (
    <div className="role-workspace">
      <nav className="role-catalog-tabs" aria-label="Vai trò và quyền">
        <button type="button" className="secondary" aria-pressed={view === 'roles'} disabled={!!editor}
          onClick={() => { if (view !== 'roles') switchView('roles'); }}>Vai trò</button>
        <button type="button" className="secondary" aria-pressed={view === 'permissions'} disabled={!!editor}
          onClick={() => { if (view !== 'permissions') switchView('permissions'); }}>Danh mục quyền</button>
      </nav>

      {view === 'roles' ? (
        <section className="card role-catalog" aria-label="Danh mục vai trò" aria-busy={actionsBusy}>
          <div className="role-catalog-toolbar">
            <input type="search" aria-label="Tìm vai trò" placeholder="Tìm theo tên hoặc mã vai trò"
              value={query} onChange={(event) => setQuery(event.currentTarget.value)} disabled={!!editor} />
            <div className="role-directory-actions">
              {canManage && (
                <button type="button" className={showCreateForm ? 'secondary' : 'primary'} disabled={actionsBusy}
                  aria-expanded={showCreateForm} aria-controls={editorId}
                  onClick={() => openEditor(showCreateForm ? undefined : { kind: 'create' })}>
                  {showCreateForm ? 'Đóng form' : 'Tạo vai trò'}
                </button>
              )}
              {error?.status !== 403 && (
                <button type="button" className="secondary" disabled={actionsBusy || !!editor} onClick={() => void onReload()}>
                  Tải lại
                </button>
              )}
            </div>
          </div>
          <Feedback error={error} message={message} />
          <div id={editorId} hidden={!showCreateForm || !canManage}>{showCreateForm && roleForm}</div>
          {busy && <p role="status">Đang tải danh mục vai trò…</p>}
          {filteredRoles?.length === 0 && <p role="status">{query.trim() ? 'Không có vai trò phù hợp.' : 'Chưa có vai trò trong danh mục.'}</p>}
          {!!filteredRoles?.length && (
            <div className="directory-table-wrap" role="region" aria-label="Danh sách vai trò" tabIndex={0}>
              <table className="directory-table role-catalog-table">
                <thead>
                  <tr><th scope="col">Vai trò</th><th scope="col">Loại</th><th scope="col">Quyền</th>
                    <th scope="col">Trạng thái</th><th scope="col"><span className="visually-hidden">Thao tác</span></th></tr>
                </thead>
                <tbody>
                  {filteredRoles.map((role) => {
                    const custom = role.code.startsWith('CUSTOM_');
                    const expanded = expandedId === role.id;
                    const controlsId = 'role-details-' + role.id;
                    const editing = editingRole?.id === role.id;
                    const confirming = confirmingRole?.id === role.id;
                    return (
                      <Fragment key={role.id}>
                        <tr>
                          <th scope="row"><strong>{role.name}</strong><code>{role.code}</code></th>
                          <td>{custom ? 'Tùy chỉnh' : 'Hệ thống'}</td>
                          <td>{role.permissions.length} quyền</td>
                          <td><span className="directory-status" data-status={role.isActive ? 'ACTIVE' : 'INACTIVE'}>
                            {role.isActive ? 'Đang hoạt động' : 'Ngừng sử dụng'}
                          </span></td>
                          <td><button type="button" className="secondary role-row-action" aria-controls={controlsId}
                            aria-expanded={expanded} disabled={actionsBusy || !!editor} onClick={() => setExpandedId(expanded ? '' : role.id)}>
                            {expanded ? 'Thu gọn' : 'Xem quyền'}
                          </button></td>
                        </tr>
                        <tr id={controlsId} className="role-catalog-detail" hidden={!expanded}>
                          <td colSpan={5}>
                            {role.description && <p>{role.description}</p>}
                            <div className="role-permissions">
                              {role.permissions.length ? (
                                <ul>
                                  {role.permissions.map((permission) => (
                                    <li key={permission.code}><span>{permission.name}</span><code>{permission.code}</code></li>
                                  ))}
                                </ul>
                              ) : <p>Vai trò này chưa có quyền.</p>}
                            </div>
                            {canManage && custom && (
                              <div className="role-directory-actions">
                                <button type="button" className="secondary" disabled={actionsBusy} aria-expanded={editing}
                                  onClick={() => openEditor(editing ? undefined : { kind: 'edit', role })}>
                                  {editing ? 'Đóng form' : 'Sửa vai trò'}
                                </button>
                                <button type="button" className={role.isActive ? 'secondary status-lock-action' : 'secondary'}
                                  disabled={actionsBusy} aria-expanded={confirming}
                                  onClick={() => openEditor(confirming ? undefined : { kind: 'status', role })}>
                                  {role.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
                                </button>
                              </div>
                            )}
                            {editing && roleForm}
                            {confirming && (
                              <section className="employee-status-confirm" aria-label="Xác nhận đổi trạng thái vai trò">
                                <Feedback error={statusError} />
                                <p>{role.isActive
                                  ? 'Các quyền từ vai trò này sẽ mất hiệu lực với mọi phân công đã được cấp.'
                                  : 'Các lần cấp còn hạn và chưa bị thu hồi sẽ có hiệu lực trở lại.'}</p>
                                <div className="employee-status-confirm-buttons">
                                  <button type="button" className="secondary" disabled={actionsBusy} onClick={() => openEditor()}>Hủy</button>
                                  <button type="button" className={role.isActive ? 'secondary status-lock-action' : 'primary'}
                                    disabled={actionsBusy} onClick={() => void changeStatus(role)}>
                                    {savingStatus ? 'Đang cập nhật…' : role.isActive ? 'Xác nhận ngừng sử dụng' : 'Xác nhận kích hoạt lại'}
                                  </button>
                                </div>
                              </section>
                            )}
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="card role-catalog" aria-label="Danh mục quyền" aria-busy={catalogBusy}>
          <div className="role-catalog-toolbar">
            <input type="search" aria-label="Tìm quyền" placeholder="Tìm theo tên hoặc mã quyền"
              value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
            <button type="button" className="secondary" disabled={catalogBusy} onClick={() => {
              setCatalog(undefined);
              setCatalogError(undefined);
              setCatalogAttempt((attempt) => attempt + 1);
            }}>Tải lại</button>
          </div>
          <Feedback error={catalogError} />
          {catalogBusy && <p role="status">Đang tải danh mục quyền…</p>}
          {filteredPermissions?.length === 0 && <p role="status">{query.trim() ? 'Không có quyền phù hợp.' : 'Chưa có quyền trong danh mục.'}</p>}
          {filteredPermissions && (
            <div className="role-permission-groups">
              {groupPermissions(filteredPermissions).map((group) => (
                <section key={group.prefix} className="role-permission-group">
                  <h2>{group.name} <span>{group.permissions.length}</span></h2>
                  <ul>
                    {group.permissions.map(({ code, name, assignable }) => (
                      <li key={code}>
                        <strong>{name}</strong><code>{code}</code>
                        {!assignable && <p>Dành cho vai trò hệ thống.</p>}
                        {permissionNotes[code] && <p>{permissionNotes[code]}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
