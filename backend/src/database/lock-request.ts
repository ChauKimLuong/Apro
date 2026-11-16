import type { Prisma } from '../generated/prisma/client';

export async function lockRequest(
  tx: Prisma.TransactionClient,
  requestId: string,
) {
  const [request] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "requests" WHERE "id" = ${requestId}::uuid FOR UPDATE
  `;
  return request;
}
