BEGIN;

ALTER TYPE "audit_event_type" ADD VALUE 'APPROVAL_TASK_APPROVED';
ALTER TYPE "audit_event_type" ADD VALUE 'APPROVAL_TASK_REJECTED';

ALTER TABLE "audit_logs"
  ADD COLUMN "approval_task_id" UUID,
  DROP CONSTRAINT "ck_audit_logs_form_or_workflow_target",
  ADD CONSTRAINT "fk_audit_logs_request"
    FOREIGN KEY ("request_id") REFERENCES "requests" ("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD CONSTRAINT "fk_audit_logs_approval_task"
    FOREIGN KEY ("approval_task_id") REFERENCES "approval_tasks" ("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD CONSTRAINT "ck_audit_logs_event_target" CHECK (
    (
      "event_type"::text LIKE 'FORM_TEMPLATE_%'
      AND "form_template_id" IS NOT NULL
      AND "workflow_id" IS NULL
      AND "request_id" IS NULL
      AND "approval_task_id" IS NULL
    ) OR (
      "event_type"::text = 'WORKFLOW_STATUS_CHANGED'
      AND "form_template_id" IS NULL
      AND "workflow_id" IS NOT NULL
      AND "request_id" IS NULL
      AND "approval_task_id" IS NULL
    ) OR (
      "event_type"::text IN ('APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REJECTED')
      AND "form_template_id" IS NULL
      AND "workflow_id" IS NULL
      AND "request_id" IS NOT NULL
      AND "approval_task_id" IS NOT NULL
    )
  );

CREATE UNIQUE INDEX "ux_audit_logs_approval_task"
  ON "audit_logs" ("approval_task_id");

CREATE INDEX "ix_audit_logs_request_occurred"
  ON "audit_logs" ("request_id", "occurred_at");

COMMIT;
