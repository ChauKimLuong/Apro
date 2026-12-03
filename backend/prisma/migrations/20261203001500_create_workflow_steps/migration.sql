CREATE TYPE "step_mode" AS ENUM ('ALL', 'ANY');
CREATE TYPE "condition_mode" AS ENUM ('ALL', 'ANY');

CREATE TABLE "workflow_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workflow_id" UUID NOT NULL,
    "step_index" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "step_mode" NOT NULL,
    "approver_rules" JSONB NOT NULL,
    "condition_mode" "condition_mode" NOT NULL DEFAULT 'ALL',
    "conditions" JSONB,
    "sla_minutes" INTEGER,
    "remind_before_minutes" INTEGER,
    "escalation_assignment_id" UUID,

    CONSTRAINT "workflow_steps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_workflow_steps_workflow" FOREIGN KEY ("workflow_id")
        REFERENCES "workflows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "fk_workflow_steps_escalation" FOREIGN KEY ("escalation_assignment_id")
        REFERENCES "employee_assignments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "ck_workflow_steps_index" CHECK ("step_index" > 0),
    CONSTRAINT "ck_workflow_steps_name" CHECK (btrim("name") <> ''),
    CONSTRAINT "ck_workflow_steps_approver_rules" CHECK (
        CASE WHEN jsonb_typeof("approver_rules") = 'array' THEN jsonb_array_length("approver_rules") > 0 ELSE false END
    ),
    CONSTRAINT "ck_workflow_steps_conditions" CHECK (
        "conditions" IS NULL OR CASE WHEN jsonb_typeof("conditions") = 'array' THEN jsonb_array_length("conditions") > 0 ELSE false END
    ),
    CONSTRAINT "ck_workflow_steps_sla" CHECK ("sla_minutes" IS NULL OR "sla_minutes" > 0),
    CONSTRAINT "ck_workflow_steps_reminder" CHECK (
        "remind_before_minutes" IS NULL OR (
            "sla_minutes" IS NOT NULL AND "remind_before_minutes" > 0 AND "remind_before_minutes" < "sla_minutes"
        )
    ),
    CONSTRAINT "ck_workflow_steps_escalation" CHECK ("escalation_assignment_id" IS NULL OR "sla_minutes" IS NOT NULL)
);

CREATE UNIQUE INDEX "ux_workflow_steps_workflow_index" ON "workflow_steps"("workflow_id", "step_index");
CREATE UNIQUE INDEX "ux_workflow_steps_id_workflow" ON "workflow_steps"("id", "workflow_id");
