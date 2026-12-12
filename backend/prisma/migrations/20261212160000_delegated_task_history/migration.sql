BEGIN;
ALTER TYPE permission_code ADD VALUE 'TASK_RECEIVE';
ALTER TYPE audit_event_type ADD VALUE 'TASK_TRANSFERRED';
ALTER TABLE approval_tasks ADD COLUMN delegated_at timestamptz(6), ADD COLUMN delegation_snapshot jsonb;
ALTER TABLE "audit_logs"
  DROP CONSTRAINT "ck_audit_logs_event_target",
  ADD CONSTRAINT "ck_audit_logs_event_target" CHECK (
    "form_template_id" IS NOT NULL AND "workflow_id" IS NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text LIKE 'FORM_TEMPLATE_%'
    OR "form_template_id" IS NULL AND "workflow_id" IS NOT NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text = 'WORKFLOW_STATUS_CHANGED'
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NOT NULL AND "event_type"::text IN ('APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REJECTED', 'APPROVAL_TASK_REVISION_REQUESTED')
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NULL AND "event_type"::text IN ('REQUEST_RESUBMITTED', 'TASK_TRANSFERRED')
  );

COMMIT;
