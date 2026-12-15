import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { policy } from '../common/workday';
export async function checkStorage(
  tx: Prisma.TransactionClient,
  assignment: string,
  files: { sizeBytes: number }[],
) {
  if (!files.length) return;
  const { quota } = await policy(tx);
  if (!quota) return;
  const { organizationalUnitId } =
    await tx.employeeAssignment.findUniqueOrThrow({
      where: { id: assignment },
      select: { organizationalUnitId: true },
    });
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationalUnitId}, 224))`;
  const used = await tx.requestAttachment.aggregate({
    where: { uploadedBy: { organizationalUnitId } },
    _sum: { sizeBytes: true },
  });
  if (
    files.reduce((n, f) => n + f.sizeBytes, used._sum.sizeBytes ?? 0) >
    quota * 1048576
  )
    throw new BadRequestException(
      'Đơn vị đã vượt hạn mức lưu tệp. Liên hệ quản trị viên.',
    );
}
