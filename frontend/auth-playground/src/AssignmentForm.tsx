import type { AuthError, Payload, ProvisioningOptions } from './api';
import { Feedback, Field, Form, OptionField } from './forms';

export type AssignmentFormKind = 'primary' | 'concurrent';

export function AssignmentForm({
  kind,
  options,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  kind: AssignmentFormKind;
  options?: ProvisioningOptions;
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  const isPrimary = kind === 'primary';
  const fields = error?.fields ?? {};
  const hasOptions =
    options &&
    options.organizationalUnits.length > 0 &&
    options.positions.length > 0;

  return (
    <section
      className="concurrent-assignment-form"
      aria-labelledby="assignment-form-title"
    >
      <div className="employee-assignment-header">
        <h4 id="assignment-form-title">
          {isPrimary ? 'Gán phân công chính' : 'Thêm phân công kiêm nhiệm'}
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
      {hasOptions ? (
        <Form
          label="Lưu phân công"
          busy={busy}
          error={error}
          onSubmit={onSubmit}
        >
          <div className="provisioning-selects">
            <OptionField
              name="organizationalUnitId"
              label="Đơn vị"
              options={options.organizationalUnits}
              error={fields.organizationalUnitId}
            />
            <OptionField
              name="positionId"
              label="Chức danh"
              options={options.positions}
              error={fields.positionId}
            />
          </div>
          {isPrimary ? (
            <p>Phân công chính có hiệu lực ngay khi lưu.</p>
          ) : (
            <>
              <div className="provisioning-selects">
                <Field
                  name="startedAt"
                  label="Ngày giờ bắt đầu"
                  type="datetime-local"
                  required={false}
                  hint="Bỏ trống để bắt đầu ngay."
                  error={fields.startedAt}
                />
                <Field
                  name="endedAt"
                  label="Ngày giờ kết thúc"
                  type="datetime-local"
                  required={false}
                  hint="Bỏ trống nếu chưa có ngày kết thúc."
                  error={fields.endedAt}
                />
              </div>
              <p>Thời gian tính theo giờ Việt Nam.</p>
            </>
          )}
        </Form>
      ) : (
        <>
          <Feedback error={error} />
          {busy && <p role="status">Đang tải đơn vị và chức danh…</p>}
          {options && (
            <p>Cần có đơn vị và chức danh đang hoạt động để thêm phân công.</p>
          )}
        </>
      )}
    </section>
  );
}
