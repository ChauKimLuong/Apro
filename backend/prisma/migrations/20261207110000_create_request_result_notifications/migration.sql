BEGIN;

ALTER TYPE "notification_type" ADD VALUE 'REQUEST_APPROVED';
ALTER TYPE "notification_type" ADD VALUE 'REQUEST_REJECTED';

ALTER TABLE "notifications"
  ADD CONSTRAINT "ck_notifications_request_result_without_task"
  CHECK (
    "type"::text NOT IN ('REQUEST_APPROVED', 'REQUEST_REJECTED')
    OR "approval_task_id" IS NULL
  );

CREATE UNIQUE INDEX "ux_notifications_request_type_recipient"
  ON "notifications" ("request_id", "type", "recipient_assignment_id")
  WHERE "approval_task_id" IS NULL;

COMMIT;
