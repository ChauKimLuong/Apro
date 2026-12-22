import { summarizeRuns } from './step-metrics';
describe('step SLA report', () => {
  const start = new Date('2026-12-12T00:00:00Z');
  const after = (minutes: number) => new Date(+start + minutes * 60000);
  const row = {
    id: 'run',
    requestId: 'abcde123-1234',
    enteredAt: start,
    status: 'APPROVED',
    step: { id: 'step', name: 'Review', slaMinutes: 60 },
    request: {
      requesterAssignmentId: 'owner',
      status: 'APPROVED',
      submittedAt: start,
      decidedAt: after(120),
      templateRevision: { name: 'Form' },
    },
  };
  it('separates waiting times, deadlines, late decisions, returns and steps without SLA', () => {
    const data = summarizeRuns(
      [
        { ...row, completedAt: after(60) },
        { ...row, status: 'REVISION_REQUESTED', completedAt: after(90) },
        { ...row, status: 'RUNNING', completedAt: null },
        {
          ...row,
          step: { ...row.step, id: 'other', slaMinutes: null },
          completedAt: after(150),
        },
      ],
      'viewer',
      after(120),
    );
    expect(data.summary).toEqual({
      requests: 1,
      byStatus: { APPROVED: 1 },
      avg_request_minutes: 120,
      steps: 4,
      active: 1,
      breached: 2,
      sla_completed: 2,
      sla_on_time: 1,
    });
    expect(data.bottlenecks[0]).toMatchObject({
      samples: 3,
      waiting: 1,
      returned: 1,
      avg_completed_minutes: 75,
      p95_completed_minutes: 90,
      longest_wait_minutes: 120,
    });
    expect(data.pending[0]).toMatchObject({
      request_code: 'YC-ABCDE123',
      duration_minutes: 120,
      canOpen: false,
    });
  });
  it('weights each decided request once and excludes pending durations', () => {
    const run = { ...row, completedAt: after(60) };
    const data = summarizeRuns(
      [
        run,
        { ...run, id: 'second' },
        {
          ...run,
          requestId: 'b',
          request: { ...row.request, status: 'REJECTED', decidedAt: after(30) },
        },
        {
          ...run,
          requestId: 'c',
          completedAt: null,
          request: { ...row.request, status: 'PENDING', decidedAt: null },
        },
      ],
      'viewer',
      after(130),
    );
    expect(data.summary).toMatchObject({
      requests: 3,
      byStatus: { APPROVED: 1, REJECTED: 1, PENDING: 1 },
      avg_request_minutes: 75,
    });
  });
  it('uses nearest rank for p95', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      ...row,
      completedAt: after(20 - i),
    }));
    expect(
      summarizeRuns(rows, 'owner', after(40)).bottlenecks[0]
        .p95_completed_minutes,
    ).toBe(19);
  });
  it('keeps an empty period empty', () => {
    expect(summarizeRuns([], 'owner', start)).toMatchObject({
      summary: {
        steps: 0,
        sla_completed: 0,
        requests: 0,
        byStatus: {},
        avg_request_minutes: null,
      },
      bottlenecks: [],
      pending: [],
    });
  });
});
