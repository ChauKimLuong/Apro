import {
  delegationSelect,
  mayActForOwner,
  describeDelegation,
  historyFields,
} from './delegation-policy';
import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  IsISO8601,
  IsUUID,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';
import { lockRequest } from '../database/lock-request';
import { Prisma } from '../generated/prisma/client';

export class ScheduleDto {
  @IsUUID('4') delegateAssignmentId!: string;
  @IsISO8601({ strict: true }) startsAt!: string;
  @IsISO8601({ strict: true }) endsAt!: string;
  @IsString() @Matches(/\S/) @MaxLength(1000) reason!: string;
}
type Tx = Prisma.TransactionClient;
const activeAt = (at: Date) => ({
  startsAt: { lte: at },
  endsAt: { gt: at },
  revokedAt: null,
});
@Injectable()
export class DelegationsService {
  constructor(
    private db: DatabaseService,
    private auth: AuthorizationRepository,
  ) {}
  async check(tx: Tx, user: string, owner: string) {
    for (const permission of ['TASK_DELEGATE', 'REQUEST_APPROVE'] as const)
      if (
        !(
          await this.auth.findAssignmentPermissionScopes(
            user,
            owner,
            permission,
            tx,
          )
        ).length
      )
        throw new ForbiddenException(
          'Phân công không có quyền ủy quyền duyệt.',
        );
  }
  async directory(tx: Tx, user: string, ownerId: string) {
    const owner = await tx.employeeAssignment.findUniqueOrThrow({
      where: { id: ownerId },
      select: { organizationalUnitId: true },
    });
    const now = new Date();
    const rows = await tx.employeeAssignment.findMany({
      where: {
        userId: { not: user },
        startedAt: { lte: now },
        OR: [{ endedAt: null }, { endedAt: { gt: now } }],
        user: { status: 'ACTIVE' },
        position: { status: 'ACTIVE' },
        organizationalUnit: { status: 'ACTIVE' },
        AND: [
          {
            OR: [
              {
                organizationalUnitId: owner.organizationalUnitId,
                position: { type: { in: ['MANAGER', 'LEADER', 'EXECUTIVE'] } },
              },
              {
                roleAssignments: {
                  some: {
                    revokedAt: null,
                    validFrom: { lte: now },
                    OR: [{ validUntil: null }, { validUntil: { gt: now } }],
                    systemRole: {
                      isActive: true,
                      rolePermissions: {
                        some: {
                          permission: {
                            code: { in: ['REQUEST_APPROVE', 'TASK_RECEIVE'] },
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        user: { select: { fullName: true, employeeCode: true } },
        position: { select: { name: true } },
        organizationalUnit: { select: { name: true } },
      },
      orderBy: { user: { fullName: 'asc' } },
    });
    return rows.map((a) => ({
      id: a.id,
      name: a.user.fullName,
      code: a.user.employeeCode,
      position: a.position.name,
      unit: a.organizationalUnit.name,
    }));
  }
  history(user: string, actor: string, side: 'received' | 'given') {
    return this.db.$transaction(async (tx) => {
      if (!(await this.auth.isActiveAssignmentForUser(user, actor, tx)))
        throw new ForbiddenException();
      const tasks = await tx.approvalTask.findMany({
        where:
          side === 'received'
            ? {
                actorAssignmentId: actor,
                assigneeAssignmentId: actor,
                assigneeUserId: user,
                delegation: { delegateId: actor },
              }
            : { delegation: { ownerId: actor } },
        orderBy: [{ delegatedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          requestId: true,
          status: true,
          decisionComment: true,
          feedback: true,
          decidedAt: true,
          ...historyFields,
          stepRun: {
            select: {
              round: true,
              step: { select: { name: true } },
              request: {
                select: {
                  templateRevision: { select: { name: true } },
                  requester: {
                    select: { user: { select: { fullName: true } } },
                  },
                },
              },
            },
          },
        },
      });
      return tasks.map((t) => ({
        taskId: t.id,
        requestId: t.requestId,
        round: t.stepRun.round,
        stepName: t.stepRun.step.name,
        formName: t.stepRun.request.templateRevision.name,
        requesterName: t.stepRun.request.requester.user.fullName,
        ...describeDelegation(t),
        status: t.status,
        comment: t.feedback ?? t.decisionComment,
        decidedAt: t.decidedAt,
      }));
    });
  }
  list(user: string, ownerId: string) {
    return this.db.$transaction(async (tx) => {
      await this.check(tx, user, ownerId);
      const rows = await tx.approvalDelegation.findMany({
        where: { ownerId },
        include: {
          delegate: { select: { user: { select: { fullName: true } } } },
          _count: { select: { tasks: true } },
        },
        orderBy: { startsAt: 'desc' },
      });
      const decisions = await tx.approvalTask.groupBy({
        by: ['delegationId'],
        where: {
          delegationId: { in: rows.map((row) => row.id) },
          status: { in: ['APPROVED', 'REJECTED', 'REVISION_REQUESTED'] },
        },
        _count: { _all: true },
      });
      const totals = new Map(
        decisions.map((row) => [row.delegationId, row._count._all]),
      );
      return rows.map((d) => ({
        id: d.id,
        handled: totals.get(d.id) ?? 0,
        delegate_name: d.delegate.user.fullName,
        delegate_id: d.delegateId,
        starts_at: d.startsAt,
        ends_at: d.endsAt,
        reason: d.reason,
        revoked_at: d.revokedAt,
        transferred: d._count.tasks,
      }));
    });
  }
  async create(user: string, ownerId: string, dto: ScheduleDto) {
    const startsAt = new Date(dto.startsAt),
      endsAt = new Date(dto.endsAt);
    if (!(
      startsAt < endsAt &&
      endsAt.getTime() > Date.now() &&
      +endsAt - +startsAt <= 90 * 86400000
    ))
      throw new BadRequestException(
        'Thời gian ủy quyền không hợp lệ hoặc vượt quá 90 ngày.',
      );
    const result = await this.db.$transaction(async (tx) => {
      await this.check(tx, user, ownerId);
      await tx.$queryRaw`SELECT id FROM employee_assignments WHERE id = ${ownerId}::uuid FOR UPDATE`;
      if (
        !(await this.directory(tx, user, ownerId)).some(
          (a) => a.id === dto.delegateAssignmentId,
        )
      )
        throw new BadRequestException(
          'Chọn quản lý cùng đơn vị hoặc người được phép nhận ủy quyền.',
        );
      const overlap = await tx.approvalDelegation.findFirst({
        where: {
          ownerId,
          revokedAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });
      if (overlap)
        throw new ConflictException(
          'Khoảng thời gian này đã có lịch ủy quyền.',
        );
      return tx.approvalDelegation.create({
        data: {
          ownerId,
          delegateId: dto.delegateAssignmentId,
          startsAt,
          endsAt,
          reason: dto.reason.trim(),
        },
        select: { id: true },
      });
    });
    return result;
  }
  revoke(user: string, ownerId: string, id: string, recall = false) {
    return this.db.$transaction(async (tx) => {
      await this.check(tx, user, ownerId);
      const updated = await tx.approvalDelegation.updateMany({
        where: { ownerId, id, revokedAt: null, endsAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      if (!updated.count)
        throw new NotFoundException('Không tìm thấy lịch còn hiệu lực.');
      let recalled = 0;
      if (recall) {
        const tasks = await tx.approvalTask.findMany({
          where: { delegationId: id, status: 'PENDING' },
          orderBy: { id: 'asc' },
        });
        for (const task of tasks) {
          const changed = await tx.approvalTask.updateMany({
            where: { id: task.id, delegationId: id, status: 'PENDING' },
            data: {
              delegationId: null,
              delegatedAt: null,
              delegationSnapshot: Prisma.DbNull,
              assigneeAssignmentId: ownerId,
              assigneeUserId: user,
            },
          });
          if (!changed.count) continue;
          recalled++;
          await tx.auditLog.create({
            data: {
              requestId: task.requestId,
              actorAssignmentId: ownerId,
              eventType: 'TASK_RECALLED',
              details: {
                taskId: task.id,
                delegationId: id,
                previous: task.delegationSnapshot,
              },
            },
          });
          await tx.notification.updateMany({
            where: {
              approvalTaskId: task.id,
              recipientAssignmentId: task.assigneeAssignmentId,
              readAt: null,
            },
            data: { readAt: new Date() },
          });
          const notice = {
            approvalTaskId: task.id,
            recipientAssignmentId: ownerId,
            type: 'APPROVAL_REQUIRED' as const,
          };
          const content = {
            readAt: null,
            createdAt: new Date(),
            title: 'Đã nhận lại nhiệm vụ',
            message: 'Đơn đang chờ bạn phê duyệt sau khi thu hồi ủy quyền.',
          };
          await tx.notification.upsert({
            where: { approvalTaskId_type_recipientAssignmentId: notice },
            create: { ...notice, ...content, requestId: task.requestId },
            update: content,
          });
        }
      }
      return { id, recalled };
    });
  }
  // Caller owns the request lock. Never forward a task more than once.
  async transfer(tx: Tx, stepRunId: string, at: Date) {
    const run = await tx.workflowStepRun.findFirst({
      where: {
        id: stepRunId,
        status: 'RUNNING',
        request: { status: 'PENDING' },
      },
      select: {
        round: true,
        step: { select: { name: true, stepIndex: true } },
        request: {
          select: {
            requester: { select: { userId: true, organizationalUnitId: true } },
          },
        },
        tasks: {
          select: {
            id: true,
            requestId: true,
            status: true,
            assigneeAssignmentId: true,
            assigneeUserId: true,
            delegationId: true,
          },
        },
      },
    });
    if (!run) return false;
    const used = new Set(run.tasks.map((t) => t.assigneeUserId));
    const requester = run.request.requester;
    let changed = false;
    for (const task of run.tasks) {
      if (task.status !== 'PENDING' || task.delegationId) continue;
      const ownerId = task.assigneeAssignmentId;
      const d = await tx.approvalDelegation.findFirst({
        where: { ownerId, ...activeAt(at) },
        select: delegationSelect,
      });
      if (
        !d ||
        used.has(d.delegate.userId) ||
        d.delegate.userId === requester.userId
      )
        continue;
      const unit = requester.organizationalUnitId;
      if (!(await mayActForOwner(tx, this.auth, d, unit))) continue;
      // Serialize revocation with the final reassignment check.
      const live = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM approval_delegations WHERE id=${d.id}::uuid AND revoked_at IS NULL AND starts_at<=${at} AND ends_at>${at} FOR SHARE`;
      if (!live.length) continue;
      const snapshot = {
        delegationId: d.id,
        taskId: task.id,
        delegatedBy: d.owner.user.fullName,
        delegatedTo: d.delegate.user.fullName,
        ownerAssignmentId: ownerId,
        delegateAssignmentId: d.delegateId,
        ownerCode: d.owner.user.employeeCode,
        delegateCode: d.delegate.user.employeeCode,
        startsAt: d.startsAt.toISOString(),
        endsAt: d.endsAt.toISOString(),
        delegatedAt: at.toISOString(),
        stepName: run.step.name,
        stepIndex: run.step.stepIndex,
        round: run.round,
      };
      const updated = await tx.approvalTask.updateMany({
        where: { id: task.id, status: 'PENDING', delegationId: null },
        data: {
          delegationId: d.id,
          delegatedAt: at,
          delegationSnapshot: snapshot,
          assigneeAssignmentId: d.delegateId,
          assigneeUserId: d.delegate.userId,
        },
      });
      if (!updated.count) continue;
      await tx.auditLog.create({
        data: {
          requestId: task.requestId,
          actorAssignmentId: ownerId,
          eventType: 'TASK_TRANSFERRED',
          details: snapshot,
          occurredAt: at,
        },
      });
      used.add(d.delegate.userId);
      changed = true;
      await tx.notification.updateMany({
        where: {
          approvalTaskId: task.id,
          recipientAssignmentId: ownerId,
          type: { in: ['APPROVAL_REQUIRED', 'APPROVAL_REMINDER'] },
          readAt: null,
        },
        data: { readAt: at },
      });
      await tx.notification.create({
        data: {
          approvalTaskId: task.id,
          requestId: task.requestId,
          recipientAssignmentId: d.delegateId,
          type: 'APPROVAL_REQUIRED',
          title: 'Đơn được ủy quyền',
          message:
            d.owner.user.fullName + ' đã ủy quyền cho bạn duyệt đơn này.',
          createdAt: at,
        },
      });
    }
    return changed;
  }
  async run(at: Date) {
    const schedules = await this.db.approvalDelegation.findMany({
      where: activeAt(at),
      select: { ownerId: true },
    });
    if (!schedules.length) return;
    const runs = await this.db.workflowStepRun.findMany({
      where: {
        status: 'RUNNING',
        tasks: {
          some: {
            status: 'PENDING',
            delegationId: null,
            assigneeAssignmentId: { in: schedules.map((d) => d.ownerId) },
          },
        },
      },
      select: { id: true, requestId: true },
    });
    for (const run of runs)
      await this.db.$transaction(async (tx) => {
        if (await lockRequest(tx, run.requestId))
          await this.transfer(tx, run.id, new Date());
      });
  }
}
