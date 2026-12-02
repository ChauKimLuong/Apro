CREATE TYPE "form_template_working_draft_status" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'RETURNED');

CREATE TABLE "form_template_working_drafts" (
    "form_template_id" UUID NOT NULL,
    "base_version" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "author_assignment_id" UUID NOT NULL,
    "status" "form_template_working_draft_status" NOT NULL DEFAULT 'DRAFT',
    "submitted_at" TIMESTAMPTZ(6),
    "review_comment" TEXT,

    CONSTRAINT "form_template_working_drafts_pkey" PRIMARY KEY ("form_template_id"),
    CONSTRAINT "ck_working_drafts_version" CHECK ("base_version" > 0 AND "version" >= "base_version"),
    CONSTRAINT "ck_working_drafts_pending_review" CHECK (
        "status" <> 'PENDING_REVIEW' OR ("submitted_at" IS NOT NULL AND "version" > "base_version")
    ),
    CONSTRAINT "fk_working_drafts_template" FOREIGN KEY ("form_template_id")
        REFERENCES "form_templates"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "fk_working_drafts_revision" FOREIGN KEY ("form_template_id", "version")
        REFERENCES "form_template_revisions"("form_template_id", "version") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "fk_working_drafts_author" FOREIGN KEY ("author_assignment_id")
        REFERENCES "employee_assignments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "ux_working_drafts_template_version" ON "form_template_working_drafts"("form_template_id", "version");
