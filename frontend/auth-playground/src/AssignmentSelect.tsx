import { useId } from 'react';
import type { MyAssignment } from './api';

export function AssignmentSelect({ assignments, actorAssignmentId, busy, onSelect }: {
  assignments: MyAssignment[];
  actorAssignmentId?: string;
  busy: boolean;
  onSelect: (assignment: MyAssignment) => void;
}) {
  const id = useId();
  if (assignments.length < 2) return null;

  return (
    <div className="field">
      <label htmlFor={id}>Phân công đang thao tác</label>
      <select
        id={id}
        value={actorAssignmentId ?? ''}
        disabled={busy}
        onChange={(event) => {
          const selected = assignments.find(({ id }) => id === event.target.value);
          if (selected) onSelect(selected);
        }}
      >
        {assignments.map((assignment) => (
          <option key={assignment.id} value={assignment.id}>
            {assignment.position.name} · {assignment.organizationalUnit.name}
          </option>
        ))}
      </select>
    </div>
  );
}
