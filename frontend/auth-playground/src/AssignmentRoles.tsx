import { useId, useState } from 'react';
import {
  AuthError,
  getAssignmentRoles,
  revokeAssignmentRole,
  type AssignmentRole,
} from './api';
import { AssignmentRoleForm } from './AssignmentRoleForm';
import { Feedback } from './forms';

const grantDate = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function GrantTime({ value }: { value: string }) {
  return <time dateTime={value}>{grantDate.format(new Date(value))}</time>;
}

export function AssignmentRoles({
  assignmentId,
  actorAssignmentId,
  unitName,
  busy,
  canGrant = false,
}: {
  assignmentId: string;
  actorAssignmentId: string;
  unitName: string;
  busy: boolean;
  canGrant?: boolean;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [roles, setRoles] = useState<AssignmentRole[]>();
  const [error, setError] = useState<AuthError>();
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState('');
  const [revokeTargetId, setRevokeTargetId] = useState<string>();
  const [revoking, setRevoking] = useState(false);
  const changing = busy || loading || revoking;

  async function loadRoles() {
    setLoading(true);
    setRoles(undefined);
    setError(undefined);
    try {
      setRoles(await getAssignmentRoles(assignmentId, actorAssignmentId));
    } catch (failure) {
      setError(
        failure instanceof AuthError
          ? failure
          : new AuthError('Không thể tải các lần cấp vai trò.'),
      );
    } finally {
      setLoading(false);
    }
  }

  async function revokeRole(grantId: string) {
    setError(undefined);
    setMessage('');
    setRevoking(true);
    try {
      const result = await revokeAssignmentRole(
        assignmentId,
        grantId,
        actorAssignmentId,
      );
      setRoles((current) =>
        current?.map((grant) => (grant.id === grantId ? result.data : grant)),
      );
      setRevokeTargetId(undefined);
      setMessage(result.message);
    } catch (failure) {
      setError(
        failure instanceof AuthError
          ? failure
          : new AuthError('Không thể thu hồi vai trò.'),
      );
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="employee-status-actions">
      <button
        type="button"
        className="secondary"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={changing}
        onClick={() => {
          setOpen(!open);
          setMessage('');
          setShowForm(false);
          setRevokeTargetId(undefined);
          if (!open) void loadRoles();
        }}
      >
        {open ? 'Ẩn vai trò' : 'Xem vai trò'}
      </button>
      <section
        id={panelId}
        className="employee-status-confirm"
        aria-label="Các lần cấp vai trò"
        aria-busy={loading || revoking}
        hidden={!open}
      >
        {loading && <p role="status">Đang tải các lần cấp vai trò…</p>}
        <Feedback error={error} message={message} />
        {error && !roles && error.status !== 403 && (
          <button
            type="button"
            className="secondary"
            disabled={changing}
            onClick={() => void loadRoles()}
          >
            Tải lại
          </button>
        )}
        {roles?.length === 0 && <p>Phân công này chưa được cấp vai trò.</p>}
        {roles && roles.length > 0 && (
          <ul className="assignment-role-list">
            {roles.map((grant) => (
              <li key={grant.id}>
                <div className="employee-assignment-header">
                  <strong>{grant.systemRole.name}</strong>
                  {grant.revokedAt && (
                    <span className="directory-status">Đã thu hồi</span>
                  )}
                </div>
                <dl className="profile-details">
                  <div>
                    <dt>Phạm vi</dt>
                    <dd>
                      {grant.scopeType === 'GLOBAL' ? 'Toàn tổ chức' : unitName}
                    </dd>
                  </div>
                  <div>
                    <dt>Hiệu lực từ</dt>
                    <dd>
                      <GrantTime value={grant.validFrom} />
                    </dd>
                  </div>
                  <div>
                    <dt>Hết hạn</dt>
                    <dd>
                      {grant.validUntil ? (
                        <GrantTime value={grant.validUntil} />
                      ) : (
                        'Không có ngày hết hạn'
                      )}
                    </dd>
                  </div>
                  {grant.revokedAt && (
                    <div>
                      <dt>Thu hồi lúc</dt>
                      <dd>
                        <GrantTime value={grant.revokedAt} />
                      </dd>
                    </div>
                  )}
                </dl>
                {!grant.revokedAt && !showForm && (
                  <div className="employee-status-actions">
                    <button
                      type="button"
                      className="secondary status-lock-action"
                      disabled={changing}
                      aria-expanded={revokeTargetId === grant.id}
                      aria-controls={
                        revokeTargetId === grant.id
                          ? panelId + '-revoke-' + grant.id
                          : undefined
                      }
                      onClick={() => {
                        setError(undefined);
                        setMessage('');
                        setRevokeTargetId(
                          revokeTargetId === grant.id ? undefined : grant.id,
                        );
                      }}
                    >
                      Thu hồi
                    </button>
                    {revokeTargetId === grant.id && (
                      <section
                        id={panelId + '-revoke-' + grant.id}
                        className="employee-status-confirm"
                        aria-label="Xác nhận thu hồi vai trò"
                      >
                        <p>
                          Thu hồi vai trò{' '}
                          <strong>{grant.systemRole.name}</strong> khỏi phân
                          công này?
                        </p>
                        <div className="employee-status-confirm-buttons">
                          <button
                            type="button"
                            className="secondary"
                            disabled={changing}
                            onClick={() => {
                              setError(undefined);
                              setRevokeTargetId(undefined);
                            }}
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            className="secondary status-lock-action"
                            disabled={changing}
                            onClick={() => void revokeRole(grant.id)}
                          >
                            Xác nhận thu hồi
                          </button>
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {open &&
          roles &&
          canGrant &&
          (showForm ? (
            <AssignmentRoleForm
              assignmentId={assignmentId}
              actorAssignmentId={actorAssignmentId}
              unitName={unitName}
              disabled={busy}
              onClose={() => setShowForm(false)}
              onGranted={({ data, message }) => {
                setRoles((current) =>
                  [...(current ?? []), data].sort(
                    (left, right) =>
                      right.validFrom.localeCompare(left.validFrom) ||
                      left.id.localeCompare(right.id),
                  ),
                );
                setMessage(message);
                setShowForm(false);
              }}
            />
          ) : (
            <button
              type="button"
              className="secondary role-grant-action"
              disabled={changing || Boolean(revokeTargetId)}
              onClick={() => {
                setError(undefined);
                setMessage('');
                setShowForm(true);
              }}
            >
              Cấp vai trò
            </button>
          ))}
      </section>
    </div>
  );
}
