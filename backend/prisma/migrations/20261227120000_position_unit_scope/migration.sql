-- Roles shared across the organization keep a null scope.
ALTER TABLE "positions" ADD COLUMN "organizational_unit_id" UUID;
ALTER TABLE "positions" ADD CONSTRAINT "fk_positions_unit"
  FOREIGN KEY ("organizational_unit_id") REFERENCES "organizational_units" ("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ix_positions_unit" ON "positions" ("organizational_unit_id");
