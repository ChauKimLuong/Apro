import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsISO8601 } from 'class-validator';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import { DatabaseService } from '../database/database.service';
import { DelegationsService, ScheduleDto } from './delegations.service';
import { ApprovalDeadlinesService } from './approval-deadlines.service';
import { summarizeRuns } from './step-metrics';

class RangeDto {
  @IsISO8601({ strict: true }) from!: string;
  @IsISO8601({ strict: true }) to!: string;
}
@Controller('operations')
@UseGuards(AuthSessionGuard)
export class OperationsController {
  constructor(
    private db: DatabaseService,
    private auth: AuthorizationRepository,
    private schedules: DelegationsService,
    private deadlines: ApprovalDeadlinesService,
  ) {}
  @Get('delegations/history')
  @Header('Cache-Control', 'no-store')
  history(@Req() req: AuthenticatedRequest, @Query('side') side: string) {
    if (side !== 'received' && side !== 'given')
      throw new BadRequestException('Chọn loại lịch sử ủy quyền.');
    return this.schedules.history(
      req.authUser.id,
      readActorAssignmentId(req),
      side,
    );
  }
  @Get('directory')
  @Header('Cache-Control', 'no-store')
  directory(@Req() req: AuthenticatedRequest) {
    return this.db.$transaction(async (tx) => {
      await this.schedules.check(
        tx,
        req.authUser.id,
        readActorAssignmentId(req),
      );
      return this.schedules.directory(
        tx,
        req.authUser.id,
        readActorAssignmentId(req),
      );
    });
  }
  @Get('delegations')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AuthenticatedRequest) {
    return this.schedules.list(req.authUser.id, readActorAssignmentId(req));
  }
  @Post('delegations')
  create(@Req() req: AuthenticatedRequest, @Body() dto: ScheduleDto) {
    return this.schedules.create(
      req.authUser.id,
      readActorAssignmentId(req),
      dto,
    );
  }
  @Post('delegations/:id/revoke')
  revoke(
    @Body('recall') recall: boolean,
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedules.revoke(
      req.authUser.id,
      readActorAssignmentId(req),
      id,
      recall === true,
    );
  }
  @Post('sla/run')
  async run(@Req() req: AuthenticatedRequest) {
    if (
      !(await this.auth.hasGlobalPermission(
        req.authUser.id,
        readActorAssignmentId(req),
        'SLA_OPERATE',
      ))
    )
      throw new ForbiddenException('Cần quyền kiểm tra hạn toàn tổ chức.');
    await this.deadlines.run();
    return { checkedAt: new Date() };
  }
  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  async report(@Req() req: AuthenticatedRequest, @Query() range: RangeDto) {
    const from = new Date(range.from),
      to = new Date(range.to);
    if (!(from < to && +to - +from <= 366 * 86400000))
      throw new BadRequestException('Khoảng báo cáo phải từ 1 đến 366 ngày.');
    const actor = readActorAssignmentId(req);
    const rows = await this.db.$transaction(
      async (tx) => {
        const grants = await this.auth.findAssignmentPermissionScopes(
          req.authUser.id,
          actor,
          'METRICS_VIEW',
          tx,
        );
        if (!grants.length)
          throw new ForbiddenException('Bạn không có quyền xem báo cáo.');
        const units = grants.some((g) => g.scopeType === 'GLOBAL')
          ? undefined
          : await collectOrganizationalBranchIds(
              tx,
              grants[0].employeeAssignment.organizationalUnitId,
            );
        return tx.workflowStepRun.findMany({
          where: {
            enteredAt: { gte: from, lt: to },
            status: { notIn: ['SKIPPED', 'CANCELLED'] },
            ...(units && {
              request: { requester: { organizationalUnitId: { in: units } } },
            }),
          },
          select: {
            id: true,
            requestId: true,
            enteredAt: true,
            tasks: { select: { dueAt: true }, take: 1 },
            completedAt: true,
            status: true,
            step: { select: { id: true, name: true, slaMinutes: true } },
            request: {
              select: {
                requesterAssignmentId: true,
                status: true,
                submittedAt: true,
                decidedAt: true,
                templateRevision: { select: { name: true, version: true } },
              },
            },
          },
          orderBy: [{ enteredAt: 'asc' }, { id: 'asc' }],
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
    return { ...range, ...summarizeRuns(rows, actor, new Date()) };
  }
}
