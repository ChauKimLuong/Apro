BEGIN;

ALTER TYPE "notification_type" ADD VALUE 'APPROVAL_REMINDER';
ALTER TYPE "notification_type" ADD VALUE 'APPROVAL_OVERDUE';

ALTER TABLE "notifications"
  ADD CONSTRAINT "ck_notifications_deadline_task"
  CHECK (
    "type"::text NOT IN ('APPROVAL_REMINDER', 'APPROVAL_OVERDUE')
    OR "approval_task_id" IS NOT NULL
  );

COMMIT;
