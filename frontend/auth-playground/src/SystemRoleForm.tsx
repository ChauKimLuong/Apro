import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  AuthError,
  createSystemRole,
  getAssignableRolePermissions,
  updateSystemRole,
  type SystemRolePermission,
  type SystemRoleWithPermissions,
} from "./api";
import { Feedback, Field } from "./forms";

export function SystemRoleForm({
  actorAssignmentId,
  role,
  onSaved,
}: {
  actorAssignmentId: string;
  role?: SystemRoleWithPermissions;
  onSaved: (role: SystemRoleWithPermissions, message: string) => void;
}) {
  const descriptionId = useId();
  const permissionsErrorId = useId();
  const mounted = useRef(false);
  const [permissions, setPermissions] = useState<SystemRolePermission[]>();
  const [catalogError, setCatalogError] = useState<AuthError>();
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [error, setError] = useState<AuthError>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    void getAssignableRolePermissions(actorAssignmentId).then(
      (catalog) => {
        if (current) setPermissions(catalog);
      },
      (failure: unknown) => {
        if (current) {
          setCatalogError(
            failure instanceof AuthError
              ? failure
              : new AuthError("Không tải được danh mục quyền."),
          );
        }
      },
    );
    return () => {
      current = false;
    };
  }, [actorAssignmentId, catalogAttempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !permissions?.length) return;

    const fields = new FormData(event.currentTarget);
    const permissionCodes = fields.getAll("permissionCodes").map(String);
    if (!permissionCodes.length) {
      setError(
        new AuthError("Vui lòng chọn ít nhất một quyền.", 400, undefined, {
          permissionCodes: "Chọn ít nhất một quyền.",
        }),
      );
      return;
    }

    const name = String(fields.get("name") ?? "").trim();
    const description = String(fields.get("description") ?? "").trim() || null;
    const permissionsChanged =
      role &&
      (role.permissions.length !== permissionCodes.length ||
        role.permissions.some(({ code }) => !permissionCodes.includes(code)));
    const update = role && {
      ...(role.name !== name && { name }),
      ...(role.description !== description && { description }),
      ...(permissionsChanged && { permissionCodes }),
    };
    if (update && Object.keys(update).length === 0) {
      setError(new AuthError("Vui lòng thay đổi thông tin cần cập nhật."));
      return;
    }

    setError(undefined);
    setBusy(true);
    try {
      const result =
        role && update
          ? await updateSystemRole(role.id, update, actorAssignmentId)
          : await createSystemRole(
              {
                code: String(fields.get("code") ?? ""),
                name,
                description: description ?? undefined,
                permissionCodes,
              },
              actorAssignmentId,
            );
      if (mounted.current) onSaved(result.data, result.message);
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof AuthError
            ? failure
            : new AuthError("Không thể lưu vai trò."),
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <form
      className="form role-create-form"
      onSubmit={(event) => void submit(event)}
      aria-busy={busy}
    >
      <Feedback error={error} />
      <div className="role-create-fields">
        <Field
          name="name"
          defaultValue={role?.name}
          label="Tên vai trò"
          minLength={2}
          maxLength={100}
          error={error?.fields.name}
          disabled={busy}
        />
        <Field
          name="code"
          label="Mã vai trò"
          defaultValue={role?.code}
          minLength={role ? undefined : 2}
          maxLength={role ? undefined : 40}
          spellCheck={false}
          placeholder="INTERNAL_REQUEST_APPROVER"
          hint={role ? undefined : "Apro tự thêm tiền tố CUSTOM_ khi lưu."}
          error={error?.fields.code}
          readOnly={!!role}
          disabled={busy}
        />
      </div>
      <div className="field">
        <label htmlFor={descriptionId}>Mô tả</label>
        <textarea
          id={descriptionId}
          name="description"
          defaultValue={role?.description ?? ""}
          maxLength={500}
          rows={2}
          disabled={busy}
          aria-invalid={error?.fields.description ? true : undefined}
          aria-describedby={
            error?.fields.description ? descriptionId + "-error" : undefined
          }
        />
        {error?.fields.description && (
          <p id={descriptionId + "-error"} className="field-error">
            {error.fields.description}
          </p>
        )}
      </div>
      <fieldset
        className="role-create-permissions"
        disabled={busy}
        aria-describedby={
          error?.fields.permissionCodes ? permissionsErrorId : undefined
        }
      >
        <legend>Quyền được cấp</legend>
        {error?.fields.permissionCodes && (
          <p id={permissionsErrorId} className="field-error">
            {error.fields.permissionCodes}
          </p>
        )}
        <Feedback error={catalogError} />
        {catalogError && catalogError.status !== 403 && (
          <button
            className="secondary"
            type="button"
            onClick={() => {
              setCatalogError(undefined);
              setCatalogAttempt((attempt) => attempt + 1);
            }}
          >
            Tải lại danh mục quyền
          </button>
        )}
        {!permissions && !catalogError && (
          <p role="status">Đang tải danh mục quyền…</p>
        )}
        {permissions?.length === 0 && <p>Chưa có quyền để chọn.</p>}
        {!!permissions?.length && (
          <div className="role-create-permission-list">
            {permissions.map(({ code, name }) => (
              <label className="role-create-permission" key={code}>
                <input
                  type="checkbox"
                  name="permissionCodes"
                  value={code}
                  defaultChecked={role?.permissions.some(
                    (permission) => permission.code === code,
                  )}
                />
                <span>
                  {name}
                  <code>{code}</code>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <button
        type="submit"
        className="primary"
        disabled={busy || !permissions?.length}
      >
        {busy ? "Đang lưu vai trò…" : role ? "Lưu thay đổi" : "Lưu vai trò"}
      </button>
    </form>
  );
}
