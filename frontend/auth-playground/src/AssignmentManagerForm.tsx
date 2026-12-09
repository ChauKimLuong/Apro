import { useEffect, useId, useState } from "react";
import {
  AuthError,
  getEmployee,
  type EmployeeDetails,
  type EmployeeSummary,
  type ProvisioningOption,
} from "./api";
import { Form, OptionField } from "./forms";

export function AssignmentManagerForm({
  assignment,
  actorAssignmentId,
  candidates,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  assignment: EmployeeDetails["assignments"][number];
  actorAssignmentId: string;
  candidates: EmployeeSummary[];
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (managerAssignmentId: string | null) => Promise<void>;
}) {
  const titleId = useId();
  const [managerUserId, setManagerUserId] = useState(
    assignment.managerUserId ?? "",
  );
  const [managerAssignmentId, setManagerAssignmentId] = useState(
    assignment.managerAssignmentId ?? "",
  );
  const [result, setResult] = useState<{
    userId: string;
    options?: ProvisioningOption[];
    error?: AuthError;
  }>();

  useEffect(() => {
    if (!managerUserId) return;
    let ignore = false;

    void getEmployee(managerUserId, actorAssignmentId).then(
      (employee) => {
        if (ignore) return;
        const options = employee.assignments
          .filter((item) => employee.status === "ACTIVE" && item.canAct)
          .map((item) => ({
            id: item.id,
            name: `${item.position.name} · ${item.organizationalUnit.name}`,
          }));
        setResult({ userId: managerUserId, options });
      },
      (failure: unknown) => {
        if (ignore) return;
        setResult({
          userId: managerUserId,
          error:
            failure instanceof AuthError
              ? failure
              : new AuthError("Không thể tải phân công của người quản lý."),
        });
      },
    );

    return () => {
      ignore = true;
    };
  }, [managerUserId, actorAssignmentId]);

  const selectedResult = result?.userId === managerUserId ? result : undefined;
  const options = selectedResult?.options ?? [];
  const loading = Boolean(managerUserId && !selectedResult);

  return (
    <section className="concurrent-assignment-form" aria-labelledby={titleId}>
      <div className="employee-assignment-header">
        <h4 id={titleId}>Quản lý trực tiếp</h4>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
      </div>
      <p>
        {assignment.position.name} · {assignment.organizationalUnit.name}
      </p>
      <Form
        label="Lưu quản lý"
        busy={busy || loading}
        error={error ?? selectedResult?.error}
        onSubmit={({ managerAssignmentId }) =>
          onSubmit(managerAssignmentId || null)
        }
      >
        <OptionField
          name="managerUserId"
          label="Người quản lý"
          required={false}
          emptyLabel="Không có quản lý trực tiếp"
          options={candidates
            .filter(
              (employee) =>
                employee.status === "ACTIVE" || employee.id === managerUserId,
            )
            .map(({ id, fullName, email }) => ({
              id,
              name: `${fullName} · ${email}`,
            }))}
          value={managerUserId}
          onChange={(userId) => {
            setResult(undefined);
            setManagerUserId(userId);
            setManagerAssignmentId("");
          }}
        />
        {managerUserId && (
          <OptionField
            name="managerAssignmentId"
            label="Phân công của người quản lý"
            options={options}
            value={
              options.some((option) => option.id === managerAssignmentId)
                ? managerAssignmentId
                : ""
            }
            onChange={setManagerAssignmentId}
            error={error?.fields.managerAssignmentId}
          />
        )}
        {loading && <p role="status">Đang tải phân công của người quản lý…</p>}
        {selectedResult?.options?.length === 0 && (
          <p>Người này chưa có phân công có thể chọn.</p>
        )}
      </Form>
    </section>
  );
}
