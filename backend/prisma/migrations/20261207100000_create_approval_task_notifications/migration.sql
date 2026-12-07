BEGIN;

CREATE TYPE "notification_type" AS ENUM ('APPROVAL_REQUIRED');

CREATE UNIQUE INDEX "ux_approval_tasks_id_request"
  ON "approval_tasks" ("id", "request_id");

CREATE TABLE "notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id" UUID NOT NULL,
  "approval_task_id" UUID,
  "recipient_assignment_id" UUID NOT NULL,
  "type" "notification_type" NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "read_at" TIMESTAMPTZ(6),
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_notifications_request"
    FOREIGN KEY ("request_id") REFERENCES "requests" ("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_notifications_task_request"
    FOREIGN KEY ("approval_task_id", "request_id")
    REFERENCES "approval_tasks" ("id", "request_id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_notifications_recipient"
    FOREIGN KEY ("recipient_assignment_id") REFERENCES "employee_assignments" ("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "ck_notifications_approval_required_task"
    CHECK ("type" <> 'APPROVAL_REQUIRED' OR "approval_task_id" IS NOT NULL)
);

CREATE UNIQUE INDEX "ux_notifications_task_type_recipient"
  ON "notifications" ("approval_task_id", "type", "recipient_assignment_id");

CREATE INDEX "ix_notifications_recipient_created"
  ON "notifications" ("recipient_assignment_id", "created_at" DESC);

COMMIT;
