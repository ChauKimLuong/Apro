BEGIN;
ALTER TABLE "audit_logs"
  DROP CONSTRAINT "ck_audit_logs_event_target",
  ADD CONSTRAINT "ck_audit_logs_event_target" CHECK (
    "form_template_id" IS NOT NULL AND "workflow_id" IS NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text LIKE 'FORM_TEMPLATE_%'
    OR "form_template_id" IS NULL AND "workflow_id" IS NOT NULL AND "request_id" IS NULL AND "approval_task_id" IS NULL AND "event_type"::text = 'WORKFLOW_STATUS_CHANGED'
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NOT NULL AND "event_type"::text IN ('APPROVAL_TASK_APPROVED', 'APPROVAL_TASK_REJECTED', 'APPROVAL_TASK_REVISION_REQUESTED')
    OR "form_template_id" IS NULL AND "workflow_id" IS NULL AND "request_id" IS NOT NULL AND "approval_task_id" IS NULL AND "event_type"::text IN ('REQUEST_RESUBMITTED','REQUEST_SUBMITTED','REQUEST_CANCELLED','TASK_RECALLED', 'TASK_TRANSFERRED')
    OR (event_type IN ('AI_SETTINGS_CHANGED','ACCOUNT_CHANGED','ADMIN_CHANGE','SESSION_EVENT') AND num_nonnulls(form_template_id,workflow_id,request_id,approval_task_id)=0)
  );


CREATE FUNCTION record_request_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='request_submissions' THEN
   IF NEW.round=1 THEN
     INSERT INTO audit_logs(request_id,actor_assignment_id,event_type,occurred_at)
      SELECT NEW.request_id,requester_assignment_id,'REQUEST_SUBMITTED',NEW.submitted_at FROM requests WHERE id=NEW.request_id;
   END IF;
 ELSIF NEW.status='CANCELLED' AND OLD.status IS DISTINCT FROM NEW.status THEN
   INSERT INTO audit_logs(request_id,actor_assignment_id,event_type,details)
   VALUES(NEW.id,NEW.requester_assignment_id,'REQUEST_CANCELLED',jsonb_build_object('previous',OLD.status));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER request_first_submission AFTER INSERT ON request_submissions FOR EACH ROW EXECUTE FUNCTION record_request_transition();
CREATE TRIGGER request_cancellation AFTER UPDATE OF status ON requests FOR EACH ROW EXECUTE FUNCTION record_request_transition();
COMMIT;
