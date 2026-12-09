import { useId, useState } from 'react';
import type {
  AuthError,
  EmployeeDetails,
  EmployeeSummary,
  Payload,
  ProvisioningOptions,
} from './api';
import { Feedback, Field, Form, OptionField } from './forms';

export function TransferAssignmentForm({
  assignment,
  options,
  candidates,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  assignment: EmployeeDetails['assignments'][number];
  options?: ProvisioningOptions;
  candidates: EmployeeSummary[];
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  const titleId = useId();
  const [appointActing, setAppointActing] = useState(false);
  const fields = error?.fields ?? {};
  const management =
    assignment.position.type && assignment.position.type !== 'STAFF';

  return (
    <section className="concurrent-assignment-form" aria-labelledby={titleId}>
      <div className="employee-assignment-header">
        <h4 id={titleId}>
          {assignment.isPrimary
            ? 'Chuyển phân công chính'
            : 'Chuyển kiêm nhiệm'}
        </h4>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
      </div>
      <p>Phân công hiện tại sẽ kết thúc ngay khi em xác nhận.</p>
      {options ? (
        <Form
          label="Xác nhận điều chuyển"
          busy={busy}
          error={error}
          onSubmit={onSubmit}
        >
          <div className="provisioning-selects">
            <OptionField
              name="organizationalUnitId"
              label="Đơn vị mới"
              options={options.organizationalUnits}
              error={fields.organizationalUnitId}
            />
            <OptionField
              name="positionId"
              label="Chức danh mới"
              options={options.positions}
              error={fields.positionId}
            />
          </div>
          {management && (
            <>
              <label className="acting-choice">
                <input
                  type="checkbox"
                  checked={appointActing}
                  disabled={busy || candidates.length === 0}
                  onChange={(event) => setAppointActing(event.target.checked)}
                />
                Chỉ định người tạm quyền cho vị trí cũ
              </label>
              {appointActing ? (
                <div className="provisioning-selects">
                  <OptionField
                    name="actingUserId"
                    label="Người tạm quyền"
                    options={candidates.map(({ id, fullName, email }) => ({
                      id,
                      name: fullName + ' · ' + email,
                    }))}
                    error={fields.actingUserId}
                  />
                  <Field
                    name="actingUntil"
                    label="Kết thúc tạm quyền"
                    type="datetime-local"
                    hint="Theo giờ Việt Nam."
                    error={fields.actingUntil}
                  />
                </div>
              ) : (
                <p>Cấp trên tiếp quản nếu đã có liên kết quản lý.</p>
              )}
            </>
          )}
        </Form>
      ) : (
        <>
          <Feedback error={error} />
          {busy && <p role="status">Đang tải đơn vị và chức danh…</p>}
        </>
      )}
    </section>
  );
}
