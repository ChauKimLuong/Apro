BEGIN;

CREATE TYPE "request_status" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "form_template_id" UUID NOT NULL,
  "template_version" INTEGER NOT NULL,
  "workflow_id" UUID,
  "requester_assignment_id" UUID NOT NULL,
  "status" "request_status" NOT NULL DEFAULT 'DRAFT',
  "form_data" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submitted_at" TIMESTAMPTZ(6),
  "decided_at" TIMESTAMPTZ(6),

  CONSTRAINT "requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_requests_revision" FOREIGN KEY ("form_template_id", "template_version")
    REFERENCES "form_template_revisions" ("form_template_id", "version") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_requests_workflow" FOREIGN KEY ("workflow_id", "form_template_id", "template_version")
    REFERENCES "workflows" ("id", "form_template_id", "template_version") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_requests_requester" FOREIGN KEY ("requester_assignment_id")
    REFERENCES "employee_assignments" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "ck_requests_form_data" CHECK (
    jsonb_typeof("form_data") = 'object'
    AND jsonb_typeof("form_data" -> 'template') IS NOT DISTINCT FROM 'object'
    AND jsonb_typeof("form_data" -> 'values') IS NOT DISTINCT FROM 'object'
    AND ("form_data" #> '{template,id}') IS NOT DISTINCT FROM to_jsonb("form_template_id")
    AND ("form_data" #> '{template,version}') IS NOT DISTINCT FROM to_jsonb("template_version")
  ),
  CONSTRAINT "ck_requests_workflow_submission" CHECK (("workflow_id" IS NULL) = ("submitted_at" IS NULL)),
  CONSTRAINT "ck_requests_draft_submission" CHECK ("status" <> 'DRAFT' OR "submitted_at" IS NULL),
  CONSTRAINT "ck_requests_required_submission" CHECK (
    "status" NOT IN ('PENDING', 'APPROVED', 'REJECTED') OR "submitted_at" IS NOT NULL
  ),
  CONSTRAINT "ck_requests_decided_status" CHECK (("status" IN ('APPROVED', 'REJECTED')) = ("decided_at" IS NOT NULL)),
  CONSTRAINT "ck_requests_submitted_at" CHECK ("submitted_at" IS NULL OR "submitted_at" >= "created_at"),
  CONSTRAINT "ck_requests_decided_at" CHECK ("decided_at" IS NULL OR "decided_at" >= "submitted_at")
);

CREATE UNIQUE INDEX "ux_requests_id_workflow" ON "requests" ("id", "workflow_id");
CREATE INDEX "ix_requests_requester_created" ON "requests" ("requester_assignment_id", "created_at" DESC);
CREATE INDEX "ix_requests_workflow" ON "requests" ("workflow_id");
CREATE INDEX "ix_requests_revision" ON "requests" ("form_template_id", "template_version");

COMMIT;
