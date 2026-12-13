import type { RequestItem } from '@/features/requests/types';
import type { DocumentContext } from './types';

export function requestApprovalRecords(request?: RequestItem) {
  const round = request?.instance?.current_round ?? 1;
  return (request?.tasks ?? [])
    .filter(
      (task) => task.round === round && ['APPROVED', 'REJECTED', 'RETURNED'].includes(task.status),
    )
    .map((task) => ({
      id: task.id,
      name: task.assignee_snapshot?.name,
      step: task.step_name,
      status: task.status,
      occurredAt: task.decided_at ?? task.occurred_at ?? null,
    }));
}

export function requestDocumentContext(request: RequestItem): DocumentContext {
  return {
    code: request.request_code,
    status: request.blocked ? 'BLOCKED' : request.status,
    date: request.created_at,
    templateVersion: request.template_snapshot.version,
  };
}
