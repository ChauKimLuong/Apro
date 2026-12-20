ALTER TABLE "form_fields"
  ADD COLUMN "min" DOUBLE PRECISION,
  ADD COLUMN "max" DOUBLE PRECISION,
  ADD CONSTRAINT "form_fields_number_bounds_check" CHECK (
    ("type" = 'NUMBER' OR ("min" IS NULL AND "max" IS NULL))
    AND ("min" IS NULL OR "max" IS NULL OR "min" <= "max")
  );
