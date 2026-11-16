BEGIN;

ALTER TYPE "system_role_code" ADD VALUE 'REQUEST_APPROVER';

CREATE TYPE "step_run_status" AS ENUM ('RUNNING', 'BLOCKED', 'SKIPPED', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "approval_task_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "workflow_step_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id" UUID NOT NULL,
  "workflow_id" UUID NOT NULL,
  "workflow_step_id" UUID NOT NULL,
  "status" "step_run_status" NOT NULL,
  "condition_matched" BOOLEAN,
  "blocked_reason" TEXT,
  "entered_at" TIMESTAMPTZ(6) NOT NULL,
  "completed_at" TIMESTAMPTZ(6),
  CONSTRAINT "workflow_step_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_step_runs_request_workflow" FOREIGN KEY ("request_id", "workflow_id") REFERENCES "requests" ("id", "workflow_id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_step_runs_workflow_step" FOREIGN KEY ("workflow_step_id", "workflow_id") REFERENCES "workflow_steps" ("id", "workflow_id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "ux_step_runs_request_step" ON "workflow_step_runs" ("request_id", "workflow_step_id");
CREATE UNIQUE INDEX "ux_step_runs_id_request" ON "workflow_step_runs" ("id", "request_id");
CREATE UNIQUE INDEX "ux_step_runs_one_open_per_request" ON "workflow_step_runs" ("request_id") WHERE "status" IN ('RUNNING', 'BLOCKED');

CREATE TABLE "approval_tasks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "step_run_id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "assignee_assignment_id" UUID NOT NULL,
  "assignee_user_id" UUID NOT NULL,
  "status" "approval_task_status" NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL,
  "due_at" TIMESTAMPTZ(6),
  "remind_at" TIMESTAMPTZ(6),
  CONSTRAINT "approval_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_approval_tasks_step_run" FOREIGN KEY ("step_run_id", "request_id") REFERENCES "workflow_step_runs" ("id", "request_id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_approval_tasks_assignee" FOREIGN KEY ("assignee_assignment_id", "assignee_user_id") REFERENCES "employee_assignments" ("id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "ux_approval_tasks_step_user" ON "approval_tasks" ("step_run_id", "assignee_user_id");
CREATE INDEX "ix_approval_tasks_assignee_status" ON "approval_tasks" ("assignee_assignment_id", "status");
CREATE INDEX "ix_approval_tasks_request" ON "approval_tasks" ("request_id");

COMMIT;
