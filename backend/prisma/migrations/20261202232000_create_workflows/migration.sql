CREATE TYPE "workflow_status" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE');

CREATE TABLE "workflows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "form_template_id" UUID NOT NULL,
    "template_version" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "workflow_status" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_workflows_version" CHECK ("version" > 0),
    CONSTRAINT "fk_workflows_template_revision" FOREIGN KEY ("form_template_id", "template_version")
        REFERENCES "form_template_revisions"("form_template_id", "version") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "ux_workflows_template_revision_version" ON "workflows"("form_template_id", "template_version", "version");
CREATE UNIQUE INDEX "ux_workflows_id_template_revision" ON "workflows"("id", "form_template_id", "template_version");
