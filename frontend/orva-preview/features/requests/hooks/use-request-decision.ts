'use client';
import { useRef } from 'react';
import { api } from '@/lib/api/client';
import { uncertainOutcome } from '@/lib/api/errors';
import type { Decision, RequestDetail } from '../types';

type DecisionInput = {
  decision: Decision;
  comment: string;
  taskId: string;
  expectedRevision: number;
};
export function useRequestDecision(id: string) {
  const pending = useRef<{
    signature: string;
    body: DecisionInput & { idempotencyKey: string };
  } | null>(null);
  return async (input: DecisionInput): Promise<RequestDetail> => {
    const signature = JSON.stringify({ id, ...input });
    if (pending.current?.signature !== signature)
      pending.current = { signature, body: { ...input, idempotencyKey: crypto.randomUUID() } };
    try {
      const result = await api<RequestDetail>(
        'requests/' + id + '/decision',
        'POST',
        pending.current.body,
      );
      pending.current = null;
      return result;
    } catch (error) {
      if (uncertainOutcome(error)) {
        try {
          const current = await api<RequestDetail>('requests/' + id);
          if (
            current.tasks.some((task) => task.id === input.taskId && task.status === input.decision)
          ) {
            pending.current = null;
            return current;
          }
        } catch {
          /* An explicit retry reuses the same key and payload. */
        }
      } else pending.current = null;
      throw error;
    }
  };
}
