ALTER TABLE "form_templates" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

ALTER TABLE "form_templates"
  ADD CONSTRAINT "ck_form_templates_deleted_draft"
  CHECK ("deleted_at" IS NULL OR "status" IN ('DRAFT', 'RETURNED'));
