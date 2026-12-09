import { useId, useState, type ReactNode } from 'react';
import type {
  AuthError,
  EmployeeDetails,
  EndedAssignment,
  ManagedEmployeeStatus,
} from './api';
import { AssignmentCard } from './AssignmentCard';
import { AssignmentRoles } from './AssignmentRoles';
import type { AssignmentFormKind } from './AssignmentForm';
import { EmployeeStatus } from './EmployeeDirectory';
import { Feedback } from './forms';

export function EmployeeDetail({
  employee,
  assignmentHistory,
  actorAssignmentId,
  busy,
  error,
  message,
  onChangeStatus,
  assignmentForm,
  onAddAssignment,
  onTransferAssignment,
  onUpdateManager,
  onEndAssignment,
  onReloadAssignmentHistory,
}: {
  employee?: EmployeeDetails;
  assignmentHistory?: { data?: EndedAssignment[]; error?: AuthError };
  actorAssignmentId?: string;
  busy: boolean;
  error?: AuthError;
  message: string;
  onChangeStatus: (id: string, status: ManagedEmployeeStatus) => Promise<void>;
  assignmentForm?: ReactNode;
  onAddAssignment: (kind: AssignmentFormKind) => Promise<void>;
  onTransferAssignment: (
    assignment: EmployeeDetails['assignments'][number],
  ) => Promise<void>;
  onUpdateManager: (assignment: EmployeeDetails['assignments'][number]) => void;
  onEndAssignment: (userId: string, assignmentId: string) => Promise<void>;
  onReloadAssignmentHistory: () => Promise<void>;
}) {
  const confirmationId = useId();
  const historyTitleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [endingAssignmentId, setEndingAssignmentId] = useState<string>();
  const assignments = employee?.assignments ?? [];
  const hasPrimaryAssignment = assignments.some(
    (assignment) => assignment.isPrimary,
  );
  const isLocking = employee?.status === 'ACTIVE';
  const canChangeStatus = employee && employee.status !== 'INACTIVE';
  const actionLabel = isLocking ? 'Khóa tài khoản' : 'Mở khóa tài khoản';

  return (
    <section
      className="card employee-detail"
      aria-label="Hồ sơ nhân viên"
      aria-busy={busy}
    >
      <Feedback error={error} message={message} />
      {busy && !employee && <p role="status">Đang tải hồ sơ nhân viên…</p>}
      {employee && (
        <>
          <header className="employee-detail-header">
            <div>
              <h2>{employee.fullName}</h2>
              <p>{employee.email}</p>
            </div>
            <EmployeeStatus status={employee.status} />
          </header>
          {canChangeStatus && !assignmentForm && (
            <div className="employee-status-actions">
              <button
                type="button"
                className={
                  isLocking ? 'secondary status-lock-action' : 'secondary'
                }
                disabled={busy}
                aria-expanded={confirming}
                aria-controls={confirmationId}
                onClick={() => setConfirming(!confirming)}
              >
                {busy ? 'Đang cập nhật…' : actionLabel}
              </button>
              <section
                id={confirmationId}
                className="employee-status-confirm"
                aria-label={actionLabel}
                hidden={!confirming}
              >
                <p>
                  {isLocking
                    ? 'Khóa tài khoản sẽ đăng xuất nhân viên khỏi tất cả thiết bị.'
                    : 'Sau khi mở khóa, nhân viên cần đăng nhập lại.'}
                </p>
                <div className="employee-status-confirm-buttons">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    className={
                      isLocking ? 'secondary status-lock-action' : 'secondary'
                    }
                    disabled={busy}
                    onClick={() => {
                      setConfirming(false);
                      void onChangeStatus(
                        employee.id,
                        isLocking ? 'LOCKED' : 'ACTIVE',
                      );
                    }}
                  >
                    {isLocking ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
                  </button>
                </div>
              </section>
            </div>
          )}
          <div className="employee-assignments-heading">
            <h3 id="active-assignments-title">Phân công đang hiệu lực</h3>
            {!assignmentForm && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setEndingAssignmentId(undefined);
                  void onAddAssignment(
                    hasPrimaryAssignment ? 'concurrent' : 'primary',
                  );
                }}
              >
                {hasPrimaryAssignment ? 'Thêm kiêm nhiệm' : 'Gán phân công chính'}
              </button>
            )}
          </div>
          {assignmentForm}
          {assignments.length === 0 ? (
            <p>Chưa có phân công đang hiệu lực.</p>
          ) : (
            <ul
              className="employee-assignments"
              aria-labelledby="active-assignments-title"
            >
              {assignments.map((assignment) => (
                <AssignmentCard key={assignment.id} assignment={assignment}>
                  {actorAssignmentId && !assignmentForm && (
                    <AssignmentRoles
                      assignmentId={assignment.id}
                      actorAssignmentId={actorAssignmentId}
                      unitName={assignment.organizationalUnit.name}
                      busy={busy}
                      canGrant={employee.status === 'ACTIVE' && assignment.canAct !== false}
                    />
                  )}
                  {!assignmentForm && (
                    <div className="employee-status-actions">
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => {
                          setEndingAssignmentId(undefined);
                          onUpdateManager(assignment);
                        }}
                      >
                        Quản lý trực tiếp
                      </button>
                    </div>
                  )}
                  {assignment.type !== 'TEMPORARY' &&
                    (assignment.isPrimary ||
                      assignment.type === 'CONCURRENT') &&
                    !assignmentForm && (
                      <div className="employee-status-actions">
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => {
                            setEndingAssignmentId(undefined);
                            void onTransferAssignment(assignment);
                          }}
                        >
                          {assignment.isPrimary
                            ? 'Chuyển phân công chính'
                            : 'Chuyển kiêm nhiệm'}
                        </button>
                      </div>
                    )}
                  {assignment.type === 'CONCURRENT' &&
                    !assignment.isPrimary &&
                    !assignmentForm && (
                      <div className="employee-status-actions">
                        <button
                          type="button"
                          className="secondary status-lock-action"
                          disabled={busy}
                          aria-expanded={endingAssignmentId === assignment.id}
                          aria-controls={'end-assignment-' + assignment.id}
                          onClick={() =>
                            setEndingAssignmentId((current) =>
                              current === assignment.id
                                ? undefined
                                : assignment.id,
                            )
                          }
                        >
                          Kết thúc kiêm nhiệm
                        </button>
                        <section
                          id={'end-assignment-' + assignment.id}
                          className="employee-status-confirm"
                          aria-label={'Kết thúc ' + assignment.position.name}
                          hidden={endingAssignmentId !== assignment.id}
                        >
                          <p>
                            Phân công sẽ kết thúc ngay và được lưu trong lịch
                            sử.
                          </p>
                          <div className="employee-status-confirm-buttons">
                            <button
                              type="button"
                              className="secondary"
                              disabled={busy}
                              onClick={() => setEndingAssignmentId(undefined)}
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              className="secondary status-lock-action"
                              disabled={busy}
                              onClick={() => {
                                setEndingAssignmentId(undefined);
                                void onEndAssignment(
                                  employee.id,
                                  assignment.id,
                                );
                              }}
                            >
                              Xác nhận kết thúc
                            </button>
                          </div>
                        </section>
                      </div>
                    )}
                </AssignmentCard>
              ))}
            </ul>
          )}
          <section
            aria-labelledby={historyTitleId}
            aria-busy={!assignmentHistory}
          >
            <div className="employee-assignments-heading">
              <h3 id={historyTitleId}>Lịch sử phân công</h3>
              {assignmentHistory?.error && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => void onReloadAssignmentHistory()}
                >
                  Tải lại lịch sử
                </button>
              )}
            </div>
            {!assignmentHistory && (
              <p role="status">Đang tải lịch sử phân công…</p>
            )}
            {assignmentHistory?.error && (
              <Feedback error={assignmentHistory.error} />
            )}
            {assignmentHistory?.data &&
              (assignmentHistory.data.length === 0 ? (
                <p>Chưa có phân công đã kết thúc.</p>
              ) : (
                <ul className="employee-assignments">
                  {assignmentHistory.data.map((assignment) => (
                    <AssignmentCard
                      key={assignment.id}
                      assignment={assignment}
                      endedAt={assignment.endedAt}
                    >
                      {actorAssignmentId && (
                        <AssignmentRoles
                          assignmentId={assignment.id}
                          actorAssignmentId={actorAssignmentId}
                          unitName={assignment.organizationalUnit.name}
                          busy={busy}
                        />
                      )}
                    </AssignmentCard>
                  ))}
                </ul>
              ))}
          </section>
        </>
      )}
    </section>
  );
}
