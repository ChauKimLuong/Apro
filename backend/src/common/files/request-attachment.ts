import { BadRequestException, StreamableFile } from '@nestjs/common';
import { checksum } from './storage.service';
import type { Prisma } from '../../generated/prisma/client';

export const maxAttachmentCount = 5;
export const maxAttachmentBytes = 2 * 1024 * 1024;
export const attachmentUploadLimits = {
  files: maxAttachmentCount,
  fileSize: maxAttachmentBytes + 1,
  fields: 1,
  fieldSize: 256 * 1024,
  parts: maxAttachmentCount + 2,
};

export type IncomingAttachment = { originalname: string; buffer: Buffer };

export type PreparedAttachment = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  content: Uint8Array<ArrayBuffer>;
};

export const attachmentMetadata = {
  id: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
} satisfies Prisma.RequestAttachmentSelect;

export const draftAttachmentSelection = {
  where: { archivedAt: null },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  select: attachmentMetadata,
} satisfies Prisma.Request$attachmentsArgs;

export const submissionAttachmentSelection = {
  orderBy: [{ attachment: { createdAt: 'asc' } }, { attachmentId: 'asc' }],
  select: { attachment: { select: attachmentMetadata } },
} satisfies Prisma.RequestSubmission$attachmentsArgs;

function fileError(code: string, message: string) {
  return new BadRequestException({ statusCode: 400, code, message });
}

function fileName(original: string) {
  // Multipart clients commonly send the name as UTF-8 in a Latin-1 header.
  let decoded = original;
  if ([...original].every((character) => character.charCodeAt(0) <= 255)) {
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(
        Buffer.from(original, 'latin1'),
      );
    } catch {
      decoded = original;
    }
  }
  const base = decoded.split(/[\\/]/).at(-1)?.normalize('NFC').trim();
  if (
    !base ||
    base.length > 255 ||
    [...base].some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    })
  ) {
    throw fileError(
      'ATTACHMENT_INVALID_NAME',
      'Tên tệp đính kèm không hợp lệ.',
    );
  }
  return base;
}

const formats = [
  {
    mimeType: 'application/pdf',
    signature: Buffer.from('%PDF-'),
    extensions: ['pdf'],
  },
  {
    mimeType: 'image/png',
    signature: Buffer.from('89504e470d0a1a0a', 'hex'),
    extensions: ['png'],
  },
  {
    mimeType: 'image/jpeg',
    signature: Buffer.from('ffd8ff', 'hex'),
    extensions: ['jpg', 'jpeg'],
  },
];

export function prepareAttachments(
  files: IncomingAttachment[] = [],
): PreparedAttachment[] {
  if (files.length > maxAttachmentCount) {
    throw fileError(
      'ATTACHMENT_LIMIT',
      'Mỗi đơn có thể đính kèm tối đa 5 tệp đang sử dụng.',
    );
  }
  return files.map(({ buffer, originalname }) => {
    const name = fileName(originalname);
    if (buffer.length === 0 || buffer.length > maxAttachmentBytes) {
      throw fileError(
        'ATTACHMENT_INVALID_SIZE',
        'Mỗi tệp phải có nội dung và không vượt quá 2 MiB.',
      );
    }
    const extension = name.split('.').at(-1)?.toLowerCase();
    const format = formats.find(
      ({ signature, extensions }) =>
        extension &&
        extensions.includes(extension) &&
        buffer.subarray(0, signature.length).equals(signature),
    );
    if (!format) {
      throw fileError(
        'ATTACHMENT_INVALID_TYPE',
        'Chỉ chấp nhận tệp PDF, PNG hoặc JPEG hợp lệ.',
      );
    }
    return {
      fileName: name,
      mimeType: format.mimeType,
      sizeBytes: buffer.length,
      checksum: checksum(buffer),
      content: new Uint8Array(
        buffer.buffer as ArrayBuffer,
        buffer.byteOffset,
        buffer.byteLength,
      ),
    };
  });
}

type Fingerprint = Pick<
  PreparedAttachment,
  'fileName' | 'mimeType' | 'checksum'
>;
export const attachmentFingerprintSelect = {
  fileName: true,
  mimeType: true,
  checksum: true,
} satisfies Prisma.RequestAttachmentSelect;

export function matchesAttachments(
  stored: Fingerprint[],
  submitted: Fingerprint[],
) {
  if (stored.length !== submitted.length) return false;
  const fingerprint = ({ fileName, mimeType, checksum }: Fingerprint) =>
    JSON.stringify([fileName, mimeType, checksum]);
  const remaining = new Map<string, number>();
  for (const attachment of submitted) {
    const key = fingerprint(attachment);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  for (const attachment of stored) {
    const key = fingerprint(attachment);
    const count = remaining.get(key);
    if (!count) return false;
    remaining.set(key, count - 1);
  }
  return true;
}

export const attachmentDownloadSelect = {
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  blob: { select: { content: true } },
} satisfies Prisma.RequestAttachmentSelect;

export function streamAttachment(
  file: Prisma.RequestAttachmentGetPayload<{
    select: typeof attachmentDownloadSelect;
  }>,
) {
  const encodedName = encodeURIComponent(file.fileName).replace(
    /[!'()*]/g,
    (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase(),
  );
  return new StreamableFile(file.blob.content, {
    type: file.mimeType,
    length: file.sizeBytes,
    disposition: "attachment; filename*=UTF-8''" + encodedName,
  });
}
