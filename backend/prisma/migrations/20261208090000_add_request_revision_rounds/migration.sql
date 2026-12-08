BEGIN;

ALTER TYPE "request_status" ADD VALUE 'NEEDS_REVISION';
ALTER TYPE "step_run_status" ADD VALUE 'REVISION_REQUESTED';
ALTER TYPE "approval_task_status" ADD VALUE 'REVISION_REQUESTED';
ALTER TYPE "audit_event_type" ADD VALUE 'APPROVAL_TASK_REVISION_REQUESTED';
ALTER TYPE "audit_event_type" ADD VALUE 'REQUEST_RESUBMITTED';
ALTER TYPE "notification_type" ADD VALUE 'REQUEST_REVISION_REQUESTED';

ALTER TABLE "requests" ADD COLUMN "current_round" INTEGER NOT NULL DEFAULT 0;
UPDATE "requests" SET "current_round" = 1 WHERE "submitted_at" IS NOT NULL;
ALTER TABLE "requests"
  ADD CONSTRAINT "ck_requests_current_round" CHECK (
    ("submitted_at" IS NULL AND "current_round" = 0)
    OR ("submitted_at" IS NOT NULL AND "current_round" > 0)
  ),
  ADD CONSTRAINT "ck_requests_revision_submission" CHECK (
    "status"::text <> 'NEEDS_REVISION' OR "submitted_at" IS NOT NULL
  );

CREATE TABLE "request_submissions" (
  "request_id" UUID NOT NULL,
  "round" INTEGER NOT NULL,
  "form_data" JSONB NOT NULL,
  "submitted_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "request_submissions_pkey" PRIMARY KEY ("request_id", "round"),
  CONSTRAINT "ck_request_submissions_round" CHECK ("round" > 0),
  CONSTRAINT "fk_request_submissions_request" FOREIGN KEY ("request_id") REFERENCES "requests" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

INSERT INTO "request_submissions" ("request_id", "round", "form_data", "submitted_at")
SELECT "id", 1, "form_data", "submitted_at" FROM "requests" WHERE "submitted_at" IS NOT NULL;

ALTER TABLE "workflow_step_runs" ADD COLUMN "round" INTEGER;
UPDATE "workflow_step_runs" SET "round" = 1;
ALTER TABLE "workflow_step_runs"
  ALTER COLUMN "round" SET NOT NULL,
  ADD CONSTRAINT "fk_step_runs_submission" FOREIGN KEY ("request_id", "round")
    REFERENCES "request_submissions" ("request_id", "round") ON DELETE NO ACTION ON UPDATE NO ACTION;

DROP INDEX "ux_step_runs_request_step";
CREATE UNIQUE INDEX "ux_step_runs_request_round_step" ON "workflow_step_runs" ("request_id", "round", "workflow_step_id");

ALTER TABLE "approval_tasks"
  DROP CONSTRAINT "ck_approval_tasks_decision",
  ADD CONSTRAINT "ck_approval_tasks_decision" CHECK (
    ("status"::text IN ('APPROVED', 'REJECTED', 'REVISION_REQUESTED') AND "actor_assignment_id" IS NOT NULL AND "decided_at" IS NOT NULL)
    OR ("status"::text IN ('PENDING', 'CANCELLED') AND "actor_assignment_id" IS NULL AND "decided_at" IS NULL AND "decision_comment" IS NULL)
  ),
  ADD CONSTRAINT "ck_approval_tasks_revision_comment" CHECK (
    "status"::text <> 'REVISION_REQUESTED' OR ("decision_comment" IS NOT NULL AND "decision_comment" ~ '[^[:space:]]')
  );

ALTER TABLE "audit_logs"
  DROP CONSTRAINT "ck_audit_logs_event_target",
  ADD CONSTRAINT "ck_audit_logs_event_target" CHECK (
    "form_template_id" IS NOT NULL AND "workflow_id" IS NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text LIKE 'FORM_TEMPLATE_%'
    OR "form_template_id" IS NULL AND "workflow_id" IS NOT NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text = 'WORKFLOW_STATUS_CHANGED'
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NOT NULL AND "event_type"::text IN ('APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REJECTED', 'APPROVAL_TASK_REVISION_REQUESTED')
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NULL AND "event_type"::text = 'REQUEST_RESUBMITTED'
  );

ALTER TABLE "notifications"
  ADD CONSTRAINT "ck_notifications_revision_task" CHECK (
    "type"::text <> 'REQUEST_REVISION_REQUESTED' OR "approval_task_id" IS NOT NULL
  );

COMMIT;
