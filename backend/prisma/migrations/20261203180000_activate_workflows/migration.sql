ALTER TYPE "audit_event_type" ADD VALUE 'WORKFLOW_STATUS_CHANGED';

CREATE UNIQUE INDEX "ux_workflows_active_template"
    ON "workflows" ("form_template_id") WHERE ("status" = 'ACTIVE');

ALTER TABLE "audit_logs"
    DROP CONSTRAINT "ck_audit_logs_form_target",
    ADD CONSTRAINT "fk_audit_logs_workflow" FOREIGN KEY ("workflow_id")
        REFERENCES "workflows" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    ADD CONSTRAINT "ck_audit_logs_form_or_workflow_target" CHECK (
        "request_id" IS NULL AND (
            ("event_type"::text = 'WORKFLOW_STATUS_CHANGED' AND "workflow_id" IS NOT NULL AND "form_template_id" IS NULL)
            OR
            ("event_type"::text LIKE 'FORM_TEMPLATE_%' AND "form_template_id" IS NOT NULL AND "workflow_id" IS NULL)
        )
    );

CREATE INDEX "ix_audit_logs_workflow_occurred"
    ON "audit_logs" ("workflow_id", "occurred_at");
