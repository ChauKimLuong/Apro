type Row = {
  tasks?: { dueAt: Date | null }[];
  id: string;
  requestId: string;
  enteredAt: Date;
  completedAt: Date | null;
  status: string;
  step: { id: string; name: string; slaMinutes: number | null };
  request: {
    requesterAssignmentId: string;
    status: string;
    submittedAt: Date | null;
    decidedAt: Date | null;
    templateRevision: { name: string; version?: number };
  };
};
type Group = {
  name: string;
  form_name: string;
  templateVersion?: number;
  step_id: string;
  samples: number;
  waiting: number;
  returned: number;
  breached: number;
  times: number[];
  longest_wait_minutes: number | null;
};
function requestSummary(rows: Row[]) {
  // Use the same date and unit scope as the step metrics, once per request.
  const requests = new Map(rows.map((row) => [row.requestId, row.request]));
  const byStatus: Record<string, number> = {};
  let elapsed = 0;
  let completed = 0;
  for (const { status, submittedAt, decidedAt } of requests.values()) {
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    if (
      (status === 'APPROVED' || status === 'REJECTED') &&
      submittedAt &&
      decidedAt &&
      decidedAt >= submittedAt
    ) {
      elapsed += +decidedAt - +submittedAt;
      completed++;
    }
  }
  return {
    requests: requests.size,
    byStatus,
    avg_request_minutes: completed ? elapsed / completed / 60000 : null,
    steps: rows.length,
    active: 0,
    breached: 0,
    sla_completed: 0,
    sla_on_time: 0,
  };
}
function isBreached(row: Row, minutes: number, now: Date) {
  const { completedAt, step } = row;
  const due = row.tasks?.[0]?.dueAt;
  return due
    ? completedAt
      ? completedAt > due
      : now >= due
    : step.slaMinutes !== null &&
        (completedAt ? minutes > step.slaMinutes : minutes >= step.slaMinutes);
}
function recordBreach(
  summary: ReturnType<typeof requestSummary>,
  group: Group,
  row: Row,
  breached: boolean,
) {
  if (breached) {
    summary.breached++;
    group.breached++;
  }
  if (row.status === 'REVISION_REQUESTED') group.returned++;
  if (row.completedAt && row.step.slaMinutes !== null) {
    summary.sla_completed++;
    if (!breached) summary.sla_on_time++;
  }
}
export function summarizeRuns(rows: Row[], actor: string, now: Date) {
  const summary = requestSummary(rows);
  const groups = new Map<string, Group>();
  const pending = [];
  for (const row of rows) {
    const { step, request, completedAt } = row;
    const form_name = request.templateRevision.name;
    const minutes = Math.max(
      0,
      (+(completedAt ?? now) - +row.enteredAt) / 60000,
    );
    const due = row.tasks?.[0]?.dueAt;
    const breached = isBreached(row, minutes, now);
    const group: Group = groups.get(step.id) ?? {
      templateVersion: request.templateRevision.version,
      step_id: step.id,
      name: step.name,
      form_name,
      samples: 0,
      waiting: 0,
      returned: 0,
      breached: 0,
      times: [],
      longest_wait_minutes: null,
    };
    groups.set(step.id, group);
    group.samples++;
    recordBreach(summary, group, row, breached);
    if (completedAt) {
      group.times.push(minutes);
    } else {
      summary.active++;
      group.waiting++;
      group.longest_wait_minutes = Math.max(
        group.longest_wait_minutes ?? 0,
        minutes,
      );
      pending.push({
        id: row.id,
        enteredAt: row.enteredAt.toISOString(),
        templateVersion: request.templateRevision.version,
        request_id: row.requestId,
        request_code: 'YC-' + row.requestId.slice(0, 8).toUpperCase(),
        canOpen: request.requesterAssignmentId === actor,
        form_name,
        name: step.name,
        dueAt:
          due?.toISOString() ??
          (step.slaMinutes == null
            ? null
            : new Date(
                row.enteredAt.getTime() + step.slaMinutes * 60000,
              ).toISOString()),
        duration_minutes: minutes,
        breached,
        blocked: row.status === 'BLOCKED',
      });
    }
  }
  const bottlenecks = [...groups.values()]
    .map(({ times, ...group }) => {
      times.sort((a, b) => a - b);
      return {
        ...group,
        avg_completed_minutes: times.length
          ? times.reduce((a, b) => a + b, 0) / times.length
          : null,
        p95_completed_minutes:
          times[Math.ceil(times.length * 0.95) - 1] ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.breached - a.breached ||
        b.waiting - a.waiting ||
        (b.p95_completed_minutes ?? 0) - (a.p95_completed_minutes ?? 0),
    );
  return { summary, pending, bottlenecks };
}
