BEGIN;

CREATE TABLE "request_attachments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id" UUID NOT NULL,
  "uploaded_by_assignment_id" UUID NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "content" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archived_at" TIMESTAMPTZ(6),
  CONSTRAINT "request_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_request_attachments_content_size" CHECK (
    "size_bytes" BETWEEN 1 AND 2097152 AND "size_bytes" = octet_length("content")
  ),
  CONSTRAINT "fk_request_attachments_request" FOREIGN KEY ("request_id")
    REFERENCES "requests" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_request_attachments_uploader" FOREIGN KEY ("uploaded_by_assignment_id")
    REFERENCES "employee_assignments" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "ux_request_attachments_request_id"
  ON "request_attachments" ("request_id", "id");
CREATE INDEX "ix_request_attachments_request_archived"
  ON "request_attachments" ("request_id", "archived_at");

CREATE TABLE "submission_attachments" (
  "request_id" UUID NOT NULL,
  "round" INTEGER NOT NULL,
  "attachment_id" UUID NOT NULL,
  CONSTRAINT "submission_attachments_pkey" PRIMARY KEY ("request_id", "round", "attachment_id"),
  CONSTRAINT "fk_submission_attachments_round" FOREIGN KEY ("request_id", "round")
    REFERENCES "request_submissions" ("request_id", "round") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "fk_submission_attachments_file" FOREIGN KEY ("request_id", "attachment_id")
    REFERENCES "request_attachments" ("request_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE INDEX "ix_submission_attachments_file"
  ON "submission_attachments" ("request_id", "attachment_id");

COMMIT;
