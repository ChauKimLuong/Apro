import type { Prisma } from '../generated/prisma/client';

export async function collectBranchIds(
  rootId: string,
  findChildren: (parentIds: string[]) => Promise<Array<{ id: string }>>,
) {
  const seen = new Set([rootId]);
  let level = [rootId];

  while (level.length > 0) {
    const children = await findChildren(level);
    level = [];

    for (const { id } of children) {
      if (seen.has(id)) continue;
      seen.add(id);
      level.push(id);
    }
  }

  return [...seen];
}

export function collectOrganizationalBranchIds(
  tx: Prisma.TransactionClient,
  unitId: string,
) {
  return collectBranchIds(unitId, (parentIds) =>
    tx.organizationalUnit.findMany({
      where: { parentId: { in: parentIds } },
      select: { id: true },
    }),
  );
}
