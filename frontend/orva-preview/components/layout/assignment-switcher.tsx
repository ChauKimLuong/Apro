'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { TbArrowRight, TbBriefcase } from 'react-icons/tb';
import { ErrorBox, Modal } from '@/components/shared';
import { useSession } from '@/features/auth/hooks/use-session';
import type { Session } from '@/features/auth/types';
import { api } from '@/lib/api/client';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes-provider';

export default function AssignmentSwitcher({ onClose }: { onClose: () => void }) {
  const { actor, session, signIn, notify } = useSession();
  const router = useRouter();
  const { requestLeave } = useUnsavedChanges();
  const [selected, setSelected] = useState(actor.assignmentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const id = useId();
  const assignments = session?.assignments ?? [];
  return (
    <Modal
      title="Chuyển phân công làm việc"
      onClose={() => {
        if (!pending.current) onClose();
      }}
    >
      <form
        className="assignment-switch-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const dialog = event.currentTarget.closest('dialog');
          if (
            pending.current ||
            selected === actor.assignmentId ||
            !assignments.some((item) => item.id === selected)
          )
            return;
          pending.current = true;
          setBusy(true);
          setError('');
          try {
            if (!(await requestLeave())) return;
            const updated = await api<Session>('auth/assignment', 'POST', {
              assignmentId: selected,
            });
            dialog?.close();
            onClose();
            signIn(updated);
            router.replace('/dashboard');
            notify('Đã chuyển phân công làm việc.');
          } catch (error) {
            setError((error as Error).message);
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        <p className="assignment-switch-context">
          <TbBriefcase size={20} aria-hidden="true" />
          <span>
            Đang sử dụng{' '}
            <strong>
              {actor.positionName} · {actor.unitName}
            </strong>
          </span>
        </p>
        <label className="field-label" htmlFor={id}>
          Phân công muốn chuyển
        </label>
        <select
          id={id}
          value={selected}
          disabled={busy}
          onChange={(event) => setSelected(event.target.value)}
        >
          {assignments.map((assignment) => (
            <option key={assignment.id} value={assignment.id}>
              {assignment.positionName} · {assignment.unitName}
              {assignment.id === actor.assignmentId ? ' (đang sử dụng)' : ''}
            </option>
          ))}
        </select>
        <p className="assignment-switch-note">
          Bạn sẽ về trang Tổng quan với quyền và dữ liệu của phân công được chọn. Hãy lưu công việc
          trước khi chuyển; thay đổi chưa lưu có thể bị bỏ.
        </p>
        <ErrorBox message={error} />
        <div className="modal-actions">
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            Quay lại
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={busy || selected === actor.assignmentId}
          >
            {busy ? 'Đang chuyển…' : 'Chuyển phân công'}
            <TbArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </form>
    </Modal>
  );
}
