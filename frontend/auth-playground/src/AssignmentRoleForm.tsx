import { useEffect, useId, useState } from 'react';
import {
  AuthError,
  createAssignmentRole,
  getSystemRoles,
  type CreateAssignmentRoleResult,
  type Payload,
  type SystemRole,
} from './api';
import { Feedback, Field, Form, OptionField } from './forms';

export function AssignmentRoleForm({
  assignmentId,
  actorAssignmentId,
  unitName,
  disabled,
  onClose,
  onGranted,
}: {
  assignmentId: string;
  actorAssignmentId: string;
  unitName: string;
  disabled: boolean;
  onClose: () => void;
  onGranted: (result: CreateAssignmentRoleResult) => void;
}) {
  const titleId = useId();
  const [options, setOptions] = useState<SystemRole[]>();
  const [error, setError] = useState<AuthError>();
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    void getSystemRoles(actorAssignmentId).then(
      (roles) => {
        if (!ignore) setOptions(roles.filter((role) => role.isActive));
      },
      (failure: unknown) => {
        if (!ignore) {
          setError(
            failure instanceof AuthError
              ? failure
              : new AuthError('Không thể tải danh mục vai trò.'),
          );
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [actorAssignmentId, attempt]);

  async function grant({
    systemRoleId,
    scopeType,
    validFrom,
    validUntil,
  }: Payload) {
    setError(undefined);
    setSaving(true);
    try {
      const result = await createAssignmentRole(
        assignmentId,
        {
          systemRoleId,
          scopeType,
          ...(validFrom && { validFrom: validFrom + '+07:00' }),
          ...(validUntil && { validUntil: validUntil + '+07:00' }),
        },
        actorAssignmentId,
      );
      onGranted(result);
    } catch (failure) {
      setError(
        failure instanceof AuthError
          ? failure
          : new AuthError('Không thể hoàn tất việc cấp vai trò.'),
      );
    } finally {
      setSaving(false);
    }
  }

  const busy = disabled || saving;
  return (
    <section
      className="concurrent-assignment-form role-grant-form"
      aria-labelledby={titleId}
    >
      <div className="employee-assignment-header">
        <h4 id={titleId}>Cấp vai trò cho phân công</h4>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onClose}
        >
          Hủy
        </button>
      </div>
      {options && options.length > 0 ? (
        <Form label="Lưu lần cấp" busy={busy} error={error} onSubmit={grant}>
          <div className="provisioning-selects">
            <OptionField
              label="Vai trò"
              name="systemRoleId"
              options={options}
              error={error?.fields.systemRoleId}
            />
            <OptionField
              label="Phạm vi"
              name="scopeType"
              options={[
                { id: 'ORGANIZATIONAL_UNIT', name: unitName },
                { id: 'GLOBAL', name: 'Toàn tổ chức' },
              ]}
              error={error?.fields.scopeType}
            />
          </div>
          <div className="provisioning-selects">
            <Field
              label="Hiệu lực từ"
              name="validFrom"
              type="datetime-local"
              required={false}
              hint="Bỏ trống để có hiệu lực ngay."
              error={error?.fields.validFrom}
            />
            <Field
              label="Hết hạn lúc"
              name="validUntil"
              type="datetime-local"
              required={false}
              hint="Bỏ trống để dùng thời hạn của phân công."
              error={error?.fields.validUntil}
            />
          </div>
          <p className="muted">Thời gian tính theo giờ Việt Nam.</p>
        </Form>
      ) : error ? (
        <>
          <Feedback error={error} />
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setError(undefined);
              setAttempt((current) => current + 1);
            }}
          >
            Tải lại danh mục
          </button>
        </>
      ) : (
        <p role="status">
          {options
            ? 'Chưa có vai trò đang hoạt động để cấp.'
            : 'Đang tải danh mục vai trò…'}
        </p>
      )}
    </section>
  );
}
