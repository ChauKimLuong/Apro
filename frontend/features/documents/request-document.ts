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
  const submission = [...(request.submissions ?? [])].sort((a, b) => b.round - a.round)[0];
  const person = submission?.requester_snapshot;
  return {
    code: request.request_code,
    status: request.status,
    date: request.created_at,
    requester: person?.name ?? request.requester_name,
    unit: person?.unit ?? request.unit_name,
    position: person?.position ?? request.requester_position,
    templateVersion: request.template_snapshot.version,
  };
}
