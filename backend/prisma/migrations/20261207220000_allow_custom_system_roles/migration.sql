BEGIN;

ALTER TABLE "system_roles"
  ALTER COLUMN "code" TYPE TEXT USING "code"::TEXT;

DROP TYPE "system_role_code";

COMMIT;
