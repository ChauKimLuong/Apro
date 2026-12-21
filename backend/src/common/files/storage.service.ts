import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PreparedAttachment } from './request-attachment';
import sharp from 'sharp';
import type { Prisma } from '../../generated/prisma/client';

export function checksum(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export class StorageService {
  // Called only after access, file limits and the unit's logical quota have been checked.
  static async storeAttachments(
    tx: Prisma.TransactionClient,
    files: PreparedAttachment[],
  ) {
    const unique = new Map(files.map((f) => [f.checksum, f]));
    if (unique.size) {
      const existing = await tx.attachmentBlob.findMany({
        where: { checksum: { in: [...unique.keys()] } },
        select: { checksum: true },
      });
      for (const row of existing) unique.delete(row.checksum);
      if (unique.size)
        await tx.attachmentBlob.createMany({
          data: [...unique.values()]
            .sort((a, b) => a.checksum.localeCompare(b.checksum))
            .map(({ checksum, sizeBytes, content }) => ({
              checksum,
              sizeBytes,
              content,
            })),
          skipDuplicates: true,
        });
    }
    return files.map(({ fileName, mimeType, sizeBytes, checksum }) => ({
      fileName,
      mimeType,
      sizeBytes,
      checksum,
    }));
  }

  static async encodeAvatar(image: unknown) {
    if (
      typeof image !== 'string' ||
      image.length > 96000 ||
      !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
    )
      throw new BadRequestException('Ảnh không hợp lệ hoặc quá lớn.');
    const src = sharp(Buffer.from(image.split(',')[1], 'base64'), {
      limitInputPixels: 1024 * 1024,
    });
    const meta = await src.metadata().catch(() => null);
    if (!meta || !['jpeg', 'webp', 'png'].includes(meta.format))
      throw new BadRequestException('Ảnh không hợp lệ.');
    const bytes = await src
      .rotate()
      .resize(320, 320)
      .webp({ quality: 85 })
      .toBuffer()
      .catch(() => null);
    if (!bytes) throw new BadRequestException('Không đọc được ảnh.');
    return {
      checksum: checksum(bytes),
      content: new Uint8Array(bytes),
      sizeBytes: bytes.length,
    };
  }

  static async saveAvatar(
    tx: Prisma.TransactionClient,
    userId: string,
    value: Awaited<ReturnType<typeof StorageService.encodeAvatar>> | null,
  ) {
    if (!value) return tx.userAvatar.deleteMany({ where: { userId } });
    return tx.userAvatar.upsert({
      where: { userId },
      create: { userId, ...value },
      update: value,
      select: { userId: true },
    });
  }
}
