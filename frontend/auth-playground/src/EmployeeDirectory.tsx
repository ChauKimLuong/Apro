import type { AuthError, EmployeeSummary } from './api';
import { Feedback } from './forms';

const statusLabels = {
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Chưa hoạt động',
  LOCKED: 'Đã khóa',
};

export function EmployeeStatus({
  status,
}: {
  status: EmployeeSummary['status'];
}) {
  return (
    <span className="directory-status" data-status={status}>
      {statusLabels[status]}
    </span>
  );
}

export function EmployeeDirectory({
  employees,
  busy,
  error,
  onReload,
  onOpen,
}: {
  employees?: EmployeeSummary[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
}) {
  return (
    <section
      className="card employee-directory"
      aria-label="Danh sách nhân viên"
      aria-busy={busy}
    >
      <Feedback error={error} />
      {busy && <p role="status">Đang tải danh sách nhân viên…</p>}
      {!busy && error?.status !== 403 && (
        <div className="directory-toolbar">
          {employees && <p>{employees.length} tài khoản</p>}
          <button
            type="button"
            className="secondary"
            onClick={() => void onReload()}
          >
            Tải lại
          </button>
        </div>
      )}
      {employees?.length === 0 && <p>Chưa có tài khoản nhân viên.</p>}
      {!!employees?.length && (
        <div
          className="directory-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Bảng nhân viên"
        >
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Họ tên và email</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Đơn vị</th>
                <th scope="col">Chức danh</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(
                ({ id, fullName, email, status, primaryAssignment }) => (
                  <tr key={id}>
                    <th scope="row">
                      <button
                        type="button"
                        className="text-link employee-name"
                        disabled={busy}
                        onClick={() => void onOpen(id)}
                      >
                        {fullName}
                      </button>
                      <span>{email}</span>
                    </th>
                    <td>
                      <EmployeeStatus status={status} />
                    </td>
                    <td>
                      {primaryAssignment?.organizationalUnit.name ??
                        'Chưa phân công'}
                    </td>
                    <td>{primaryAssignment?.position.name ?? '—'}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
