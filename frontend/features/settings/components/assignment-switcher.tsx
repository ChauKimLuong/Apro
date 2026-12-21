'use client';

import { useId, useRef, useState } from 'react';
import { TbArrowRight } from 'react-icons/tb';
import { ErrorBox } from '@/components/shared';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes-provider';
import { useSession } from '@/features/auth/hooks/use-session';
import { getSession } from '@/features/auth/api';
import { assignmentLabel } from '../assignment-label';

export default function AssignmentSwitcher() {
  const { actor, session, signIn, notify } = useSession();
  const { requestLeave } = useUnsavedChanges();
  const [selected, setSelected] = useState(actor.assignmentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const id = useId();
  const assignments = session?.assignments ?? [];
  const canSubmit = selected !== actor.assignmentId && assignments.some((item) => item.id === selected);

  return (
    <form
      className="assignment-switch-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending.current || !canSubmit) return;
        pending.current = true;
        setBusy(true);
        setError('');
        try {
          if (!(await requestLeave())) return;
          const updated = await getSession(selected);
          signIn(updated);
          notify('Đã chuyển phân công làm việc.');
        } catch (error) {
          setError((error as Error).message);
        } finally {
          pending.current = false;
          setBusy(false);
        }
      }}
    >
      <label className="field-label" htmlFor={id}>Phân công muốn chuyển</label>
      <select
        id={id}
        value={selected}
        disabled={busy}
        aria-describedby={`${id}-help`}
        onChange={(event) => setSelected(event.target.value)}
      >
        {assignments.map((assignment) => (
          <option key={assignment.id} value={assignment.id}>
            {assignment.positionName} · {assignment.unitName}
            {assignmentLabel(assignment) && ' · ' + assignmentLabel(assignment)}
            {assignment.id === actor.assignmentId ? ' (đang sử dụng)' : ''}
          </option>
        ))}
      </select>
      <p id={`${id}-help`} className="account-helper">
        Quyền và dữ liệu hiển thị sẽ cập nhật theo phân công được chọn.
      </p>
      <ErrorBox message={error} />
      <button type="submit" className="button primary" disabled={busy || !canSubmit}>
        {busy ? 'Đang chuyển…' : 'Chuyển phân công'}
        <TbArrowRight size={17} aria-hidden="true" />
      </button>
    </form>
  );
}
