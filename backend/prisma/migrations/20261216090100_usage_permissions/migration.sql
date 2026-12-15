BEGIN;
INSERT INTO permissions(code,name) VALUES ('AI_MANAGE','Quản lý AI và hạn mức'),('FORM_STATS_VIEW','Xem thống kê biểu mẫu');
INSERT INTO role_permissions(system_role_id,permission_id)
 SELECT r.id,p.id FROM system_roles r CROSS JOIN permissions p WHERE r.code='SYSTEM_ADMIN' AND p.code IN ('AI_MANAGE','FORM_STATS_VIEW');
ALTER TABLE "audit_logs"
  DROP CONSTRAINT "ck_audit_logs_event_target",
  ADD CONSTRAINT "ck_audit_logs_event_target" CHECK (
    "form_template_id" IS NOT NULL AND "workflow_id" IS NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text LIKE 'FORM_TEMPLATE_%'
    OR "form_template_id" IS NULL AND "workflow_id" IS NOT NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text = 'WORKFLOW_STATUS_CHANGED'
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NOT NULL AND "event_type"::text IN ('APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REJECTED', 'APPROVAL_TASK_REVISION_REQUESTED')
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NULL AND "event_type"::text IN ('REQUEST_RESUBMITTED', 'TASK_TRANSFERRED')
    OR (event_type = 'AI_SETTINGS_CHANGED' AND num_nonnulls(form_template_id,workflow_id,request_id,approval_task_id)=0)
  );

COMMIT;
