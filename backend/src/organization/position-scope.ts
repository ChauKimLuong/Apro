import type {
  OrganizationalUnit,
  Position,
  Prisma,
} from '../generated/prisma/client';

type Unit = Pick<OrganizationalUnit, 'id' | 'type'>;
type Scope = Pick<Position, 'type' | 'organizationalUnitId'>;

export function positionFitsUnit(position: Scope, unit: Unit) {
  return (
    (position.type !== 'EXECUTIVE' || unit.type === 'COMPANY') &&
    (position.organizationalUnitId === null ||
      position.organizationalUnitId === unit.id)
  );
}

// Run in the write transaction, even if the client previously loaded the dropdown.
export async function canAssignPosition(
  tx: Prisma.TransactionClient,
  {
    organizationalUnitId,
    positionId,
  }: { organizationalUnitId: string; positionId: string },
) {
  const unit = await tx.organizationalUnit.findUnique({
    where: { id: organizationalUnitId, status: 'ACTIVE' },
    select: { id: true, type: true },
  });
  if (!unit) return false;
  const position = await tx.position.findUnique({
    where: { id: positionId, status: 'ACTIVE' },
    select: { type: true, organizationalUnitId: true },
  });
  return position !== null && positionFitsUnit(position, unit);
}

export async function validPositionScope(
  tx: Prisma.TransactionClient,
  scope: Scope,
) {
  if (scope.organizationalUnitId === null) return true;
  const unit = await tx.organizationalUnit.findUnique({
    where: { id: scope.organizationalUnitId, status: 'ACTIVE' },
    select: { id: true, type: true },
  });
  return unit !== null && positionFitsUnit(scope, unit);
}
