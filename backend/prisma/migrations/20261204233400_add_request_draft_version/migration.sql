ALTER TABLE "requests"
  ADD COLUMN "draft_version" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT "ck_requests_draft_version_positive" CHECK ("draft_version" > 0);
