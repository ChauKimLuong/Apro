import type {
  AuthError,
  CreateEmployeeResult,
  Payload,
  ProvisioningOptions,
} from './api';
import { Feedback, Field, Form, OptionField } from './forms';

export function EmployeeProvisioning({
  options,
  created,
  busy,
  error,
  onReload,
  onSubmit,
}: {
  options?: ProvisioningOptions;
  created?: CreateEmployeeResult;
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  const canSubmit =
    options?.organizationalUnits.length && options.positions.length;
  const employee = created?.data;
  const assignment = employee?.assignments[0];
  const organizationName = options?.organizationalUnits.find(
    (option) => option.id === assignment?.organizationalUnitId,
  )?.name;
  const positionName = options?.positions.find(
    (option) => option.id === assignment?.positionId,
  )?.name;
  const fields = error?.fields ?? {};

  return (
    <section className="card provisioning" aria-label="Cấp tài khoản">
      {created && employee ? (
        <div className="provisioning-result">
          <Feedback error={error} message={created.message} />
          <dl className="profile-details">
            <div>
              <dt>Họ và tên</dt>
              <dd>{employee.fullName}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{employee.email}</dd>
            </div>
            {organizationName && (
              <div>
                <dt>Đơn vị</dt>
                <dd>{organizationName}</dd>
              </div>
            )}
            {positionName && (
              <div>
                <dt>Chức danh</dt>
                <dd>{positionName}</dd>
              </div>
            )}
          </dl>
          {created.emailDelivery === 'FAILED' ? (
            <p role="alert" className="notice notice-error">
              Chưa gửi được email chào mừng. Tài khoản đã được tạo. Khi email
              hoạt động lại, nhân viên có thể chọn{' '}
              <strong>Quên mật khẩu</strong> để lấy mã đặt mật khẩu.
            </p>
          ) : (
            <p>
              Đã gửi email đến <strong>{employee.email}</strong>. Nhân viên dùng
              mật khẩu tạm trong thư để đăng nhập và đổi mật khẩu.
            </p>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void onReload()}
          >
            Cấp thêm tài khoản
          </button>
        </div>
      ) : options && canSubmit ? (
        <Form
          label="Cấp tài khoản"
          busy={busy}
          error={error}
          onSubmit={onSubmit}
        >
          <Field
            name="fullName"
            label="Họ và tên"
            placeholder="Nguyễn Văn An"
            error={fields.fullName}
          />
          <Field
            name="email"
            type="email"
            label="Email công việc"
            placeholder="ten@congty.vn"
            error={fields.email}
          />
          <div className="provisioning-selects">
            <OptionField
              label="Đơn vị"
              name="organizationalUnitId"
              options={options.organizationalUnits}
              error={fields.organizationalUnitId}
            />
            <OptionField
              label="Chức danh"
              name="positionId"
              options={options.positions}
              error={fields.positionId}
            />
          </div>
          <p>Mật khẩu tạm sẽ được gửi đến email công việc của nhân viên.</p>
        </Form>
      ) : (
        <div className="provisioning-result">
          <Feedback error={error} />
          {busy && <p role="status">Đang tải đơn vị và chức danh…</p>}
          {options && (
            <p>
              Cần có ít nhất một đơn vị và một chức danh đang hoạt động để cấp
              tài khoản.
            </p>
          )}
          {!busy && error?.status !== 403 && (
            <button
              type="button"
              className="secondary"
              onClick={() => void onReload()}
            >
              Tải lại danh sách
            </button>
          )}
        </div>
      )}
    </section>
  );
}
