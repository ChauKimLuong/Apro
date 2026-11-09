import type { FormTemplateStatus, Prisma } from '../generated/prisma/client';

export async function lockFormTemplate(
  tx: Prisma.TransactionClient,
  id: string,
) {
  const [template] = await tx.$queryRaw<
    {
      version: number;
      status: FormTemplateStatus;
      targetOrganizationalUnitId: string;
      targetUnitActive: boolean;
    }[]
  >`
    SELECT ft."version", ft."status"::text AS "status",
           ft."target_organizational_unit_id" AS "targetOrganizationalUnitId",
           u."status" = 'ACTIVE' AS "targetUnitActive"
    FROM "form_templates" AS ft
    JOIN "organizational_units" AS u ON u."id" = ft."target_organizational_unit_id"
    WHERE ft."id" = ${id}::uuid AND ft."deleted_at" IS NULL
    FOR UPDATE OF ft
  `;

  return template;
}
