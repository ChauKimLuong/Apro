import { useEffect, useId, useState } from 'react';
import { AuthError, getMyAssignments, type MyAssignment } from './api';
import { AssignmentCard } from './AssignmentCard';
import { Feedback } from './forms';

export function MyAssignments({
  actorAssignmentId,
  busy,
  onLoaded,
  onSelect,
}: {
  actorAssignmentId?: string;
  busy: boolean;
  onLoaded: (assignments: MyAssignment[]) => void;
  onSelect: (assignment: MyAssignment) => void;
}) {
  const titleId = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { data: MyAssignment[] } | { error: AuthError }
  >();

  useEffect(() => {
    let ignore = false;

    void getMyAssignments().then(
      (data) => {
        if (ignore) return;
        setResult({ data });
        onLoaded(data);
      },
      (failure: unknown) => {
        if (!ignore) {
          const error =
            failure instanceof AuthError
              ? failure
              : new AuthError('Không thể tải phân công của bạn.');
          setResult({ error });
        }
      },
    );

    return () => {
      ignore = true;
    };
  }, [attempt, onLoaded]);

  return (
    <section
      className="card my-assignments"
      aria-labelledby={titleId}
      aria-busy={!result}
    >
      <h2 id={titleId}>Phân công của tôi</h2>
      {!result ? (
        <p role="status">Đang tải phân công…</p>
      ) : 'error' in result ? (
        <>
          <Feedback error={result.error} />
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setResult(undefined);
              setAttempt((current) => current + 1);
            }}
          >
            Tải lại phân công
          </button>
        </>
      ) : result.data.length === 0 ? (
        <p>Bạn chưa có phân công đang hiệu lực.</p>
      ) : (
        <ul className="employee-assignments">
          {result.data.map((assignment) => (
            <AssignmentCard
              key={assignment.id}
              assignment={assignment}
              heading="h3"
            >
              {assignment.canAct && (
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={assignment.id === actorAssignmentId}
                  disabled={busy}
                  onClick={() => onSelect(assignment)}
                >
                  {assignment.id === actorAssignmentId ? 'Đang thao tác' : 'Chọn phân công'}
                </button>
              )}
            </AssignmentCard>
          ))}
        </ul>
      )}
    </section>
  );
}
