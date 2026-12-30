import {
  delegationSelect,
  mayActForOwner,
} from '../workflow-execution/delegation-policy';
import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, Matches } from 'class-validator';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';
import type { Prisma } from '../generated/prisma/client';

class CommentDto {
  @IsString() @MaxLength(1000) @Matches(/\S/) body!: string;
}
@Controller('requests/:id/comments')
@UseGuards(AuthSessionGuard)
export class CommentsController {
  constructor(
    private db: DatabaseService,
    private auth: AuthorizationRepository,
  ) {}
  private async participant(
    tx: Prisma.TransactionClient,
    req: AuthenticatedRequest,
    id: string,
  ) {
    const actor = readActorAssignmentId(req),
      user = req.authUser.id;
    const row = await tx.request.findFirst({
      where: { id, submittedAt: { not: null } },
      select: {
        requesterAssignmentId: true,
        requester: { select: { organizationalUnitId: true } },
        stepRuns: {
          where: {
            tasks: {
              some: {
                assigneeAssignmentId: actor,
                assigneeUserId: user,
                status: { not: 'CANCELLED' },
              },
            },
          },
          select: {
            tasks: {
              where: {
                assigneeAssignmentId: actor,
                assigneeUserId: user,
                status: { not: 'CANCELLED' },
              },
              select: {
                delegation: { select: delegationSelect },
                actorAssignmentId: true,
              },
            },
          },
        },
      },
    });
    if (!row || !(await this.auth.isActiveAssignmentForUser(user, actor, tx))) {
      throw new NotFoundException('Không tìm thấy cuộc trao đổi cho đơn này.');
    }
    if (row.requesterAssignmentId === actor) return actor;
    const unit = row.requester.organizationalUnitId;
    for (const run of row.stepRuns) {
      for (const task of run.tasks) {
        if (task.delegation) {
          if (
            task.delegation.delegateId === actor &&
            (task.actorAssignmentId === actor ||
              (await mayActForOwner(tx, this.auth, task.delegation, unit)))
          )
            return actor;
        } else if (
          await this.auth.hasPermissionForUnit(
            user,
            actor,
            'REQUEST_APPROVE',
            unit,
            tx,
          )
        )
          return actor;
      }
    }
    throw new NotFoundException('Không tìm thấy cuộc trao đổi cho đơn này.');
  }
  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) requestId: string,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await this.participant(tx, req, requestId);
        return tx.requestComment.findMany({
          where: { requestId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            body: true,
            createdAt: true,
            author: { select: { user: { select: { fullName: true } } } },
          },
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Post()
  add(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) requestId: string,
    @Body() body: CommentDto,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockRequest(tx, requestId);
      const authorId = await this.participant(tx, req, requestId);
      return tx.requestComment.create({
        data: { authorId, requestId, body: body.body.trim() },
        select: { id: true },
      });
    });
  }
}
