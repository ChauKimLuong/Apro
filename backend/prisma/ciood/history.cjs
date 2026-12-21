const { policy, deadline } = require('../../dist/common/workday.js');
const plus = (ts, minutes) => new Date(+ts + minutes * 60000);

// Space synthetic completed examples over working days without altering new pending tasks.
module.exports = async function history(db, created) {
  const p = await policy(db);
  const earlier = new Date(Date.now() - 45 * 86400000);
  await db.$transaction(async (tx) => {
    await tx.formTemplate.updateMany({
      data: { createdAt: earlier, submittedAt: plus(earlier, 30), reviewedAt: plus(earlier, 60) },
    });
    await tx.formTemplateRevision.updateMany({ data: { createdAt: earlier } });
    await tx.workflow.updateMany({ data: { createdAt: plus(earlier, 90) } });
    await tx.auditLog.updateMany({
      where: { eventType: 'FORM_TEMPLATE_PUBLISHED' },
      data: { occurredAt: plus(earlier, 60) },
    });
    await tx.auditLog.updateMany({
      where: { eventType: 'WORKFLOW_STATUS_CHANGED' },
      data: { occurredAt: plus(earlier, 105) },
    });
  });
  const done = created.filter((r) =>
    ['APPROVED', 'REJECTED', 'CANCELLED', 'NEEDS_REVISION'].includes(r.status),
  );
  const day = new Date(Date.now() + 7 * 3600000);
  day.setUTCHours(2, 0, 0, 0);
  for (const [i, r] of done.reverse().entries()) {
    do {
      day.setUTCDate(day.getUTCDate() - 1);
    } while ([0, 6].includes(day.getUTCDay()));
    const sent = plus(day, (i * 17) % 100),
      requestId = r.id;
    await db.$transaction(async (tx) => {
      let cursor = sent;
      const runs = await tx.workflowStepRun.findMany({
        where: { requestId },
        include: { step: true, tasks: true },
      });
      for (const run of runs.sort((a, b) => a.step.stepIndex - b.step.stepIndex)) {
        const start = cursor;
        const finish = plus(start, run.tasks.length ? 18 + ((i * 11 + run.step.stepIndex * 7) % 39) : 0);
        for (const task of run.tasks) {
          const dueAt = deadline(start, run.step.slaMinutes, p);
          const decidedAt = task.decidedAt
            ? plus(
                finish,
                task.status === 'APPROVED' &&
                  run.step.mode === 'ALL' &&
                  run.tasks.length > 1 &&
                  task.assigneeAssignmentId !== run.tasks.findLast((t) => t.decidedAt)?.assigneeAssignmentId
                  ? -6
                  : 0,
              )
            : null;
          await tx.approvalTask.update({
            where: { id: task.id },
            data: { createdAt: start, decidedAt, dueAt, remindAt: plus(dueAt, -30) },
          });
          await tx.auditLog.updateMany({
            where: { approvalTaskId: task.id },
            data: { occurredAt: decidedAt || finish },
          });
          await tx.notification.updateMany({
            where: { approvalTaskId: task.id, type: 'APPROVAL_REQUIRED' },
            data: { createdAt: start, readAt: plus(start, 5) },
          });
        }
        cursor = run.status === 'CANCELLED' ? plus(start, 10) : finish;
        await tx.workflowStepRun.update({
          where: { id: run.id },
          data: { enteredAt: start, completedAt: run.completedAt ? cursor : null },
        });
      }
      await tx.requestSubmission.updateMany({ where: { requestId }, data: { submittedAt: sent } });
      await tx.request.update({
        where: { id: requestId },
        data: { createdAt: plus(sent, -8), submittedAt: sent, decidedAt: r.decidedAt ? cursor : null },
      });
      await tx.auditLog.updateMany({
        where: { requestId, eventType: 'REQUEST_SUBMITTED' },
        data: { occurredAt: sent },
      });
      await tx.auditLog.updateMany({
        where: { requestId, eventType: 'REQUEST_CANCELLED' },
        data: { occurredAt: cursor },
      });
      await tx.notification.updateMany({
        where: {
          requestId,
          type: { in: ['REQUEST_APPROVED', 'REQUEST_REJECTED', 'REQUEST_REVISION_REQUESTED'] },
        },
        data: { createdAt: cursor, readAt: i < 2 ? null : plus(cursor, 12) },
      });
    });
  }
};
