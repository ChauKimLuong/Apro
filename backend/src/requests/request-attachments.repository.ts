import { StorageService } from '../common/files/storage.service';
import { checkStorage } from './storage';
import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import {
  attachmentDownloadSelect,
  draftAttachmentSelection,
  maxAttachmentCount,
  type PreparedAttachment,
} from '../common/files/request-attachment';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';
import type { Prisma } from '../generated/prisma/client';

type FileChange = { files: PreparedAttachment[] } | { archiveId: string };

@Injectable()
export class RequestAttachmentsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  changeDraftFiles(
    requestId: string,
    expectedDraftVersion: number,
    userId: string,
    actorAssignmentId: string,
    change: FileChange,
  ) {
    return this.database.$transaction(async (tx) => {
      const grants = await this.authorization.findAssignmentPermissionScopes(
        userId,
        actorAssignmentId,
        'REQUEST_CREATE',
        tx,
      );
      if (!grants.length) return { kind: 'forbidden' } as const;

      const owner = { id: requestId, requesterAssignmentId: actorAssignmentId };
      const owned = await tx.request.findUnique({
        where: owner,
        select: { id: true },
      });
      if (!owned || !(await lockRequest(tx, owned.id)))
        return { kind: 'not_found' } as const;
      const draft = await tx.request.findUniqueOrThrow({
        where: owner,
        select: { status: true, draftVersion: true },
      });
      if (draft.status !== 'DRAFT' && draft.status !== 'NEEDS_REVISION')
        return { kind: 'not_editable' } as const;
      if (draft.draftVersion !== expectedDraftVersion)
        return { kind: 'stale' } as const;

      const active = { requestId, archivedAt: null };
      if ('files' in change) {
        const count = await tx.requestAttachment.count({ where: active });
        if (count + change.files.length > maxAttachmentCount)
          return { kind: 'file_limit' } as const;
        await checkStorage(tx, actorAssignmentId, change.files);
        const storedFiles = await StorageService.storeAttachments(
          tx,
          change.files,
        );
        await tx.requestAttachment.createMany({
          data: storedFiles.map((file) => ({
            ...file,
            requestId,
            uploadedByAssignmentId: actorAssignmentId,
          })),
        });
      } else {
        const archived = await tx.requestAttachment.updateMany({
          where: { ...active, id: change.archiveId },
          data: { archivedAt: new Date() },
        });
        if (!archived.count) return { kind: 'not_found' } as const;
      }

      const result = await tx.request.update({
        where: owner,
        data: { draftVersion: { increment: 1 } },
        select: { draftVersion: true, attachments: draftAttachmentSelection },
      });
      return { kind: 'changed', result } as const;
    });
  }

  findOwnerFile(
    requestId: string,
    attachmentId: string,
    userId: string,
    actorAssignmentId: string,
    round?: number,
  ) {
    return this.database.$transaction(
      async (tx) => {
        const active = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!active) return { kind: 'forbidden' } as const;

        const where: Prisma.RequestAttachmentWhereInput = {
          requestId,
          id: attachmentId,
          request: {
            requesterAssignmentId: actorAssignmentId,
            ...(round === undefined && {
              status: { in: ['DRAFT', 'NEEDS_REVISION'] },
            }),
          },
          ...(round === undefined
            ? { archivedAt: null }
            : { submissions: { some: { requestId, round } } }),
        };
        const file = await tx.requestAttachment.findFirst({
          where,
          select: attachmentDownloadSelect,
        });
        return file
          ? ({ kind: 'found', file } as const)
          : ({ kind: 'not_found' } as const);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
