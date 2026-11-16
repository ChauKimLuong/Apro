BEGIN;

ALTER TABLE "approval_tasks"
  ADD COLUMN "actor_assignment_id" UUID,
  ADD COLUMN "decision_comment" TEXT,
  ADD COLUMN "decided_at" TIMESTAMPTZ(6),
  ADD CONSTRAINT "fk_approval_tasks_actor"
    FOREIGN KEY ("actor_assignment_id") REFERENCES "employee_assignments" ("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD CONSTRAINT "ck_approval_tasks_decision"
    CHECK (
      ("status" IN ('APPROVED', 'REJECTED') AND "actor_assignment_id" IS NOT NULL AND "decided_at" IS NOT NULL)
      OR
      ("status" IN ('PENDING', 'CANCELLED') AND "actor_assignment_id" IS NULL AND "decided_at" IS NULL AND "decision_comment" IS NULL)
    ),
  ADD CONSTRAINT "ck_approval_tasks_actor_assignee"
    CHECK ("actor_assignment_id" IS NULL OR "actor_assignment_id" = "assignee_assignment_id"),
  ADD CONSTRAINT "ck_approval_tasks_decided_at"
    CHECK ("decided_at" IS NULL OR "decided_at" >= "created_at");

COMMIT;
