import { policy, parsePolicy, type Policy } from '../common/workday';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isEmail, isUUID } from 'class-validator';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { DatabaseService } from '../database/database.service';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import {
  readAuthSessionCookie,
  type AuthenticatedRequest as R,
} from '../auth/auth-session';

const folder = () => resolve(process.env.APRO_AVATAR_DIR || '.apro-avatars');
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
async function cloud(key: string, bytes?: Buffer) {
  const {
    CLOUDINARY_API_SECRET: secret,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_CLOUD_NAME: name,
  } = process.env;
  if (!secret || !apiKey || !name)
    throw new ServiceUnavailableException('Thiếu cấu hình Cloudinary.');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash('sha256')
    .update('public_id=' + key + '&timestamp=' + timestamp + secret)
    .digest('hex');
  const form = new FormData();
  for (const [k, v] of Object.entries({
    timestamp,
    public_id: key,
    signature,
    api_key: apiKey,
  }))
    form.append(k, v);
  if (bytes)
    form.append(
      'file',
      new Blob([new Uint8Array(bytes)], { type: 'image/webp' }),
      'avatar.webp',
    );
  const response = await fetch(
    'https://api.cloudinary.com/v1_1/' +
      encodeURIComponent(name) +
      '/image/' +
      (bytes ? 'upload' : 'destroy'),
    { method: 'POST', body: form, signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok)
    throw new ServiceUnavailableException(
      'Không thể lưu ảnh. Vui lòng thử lại.',
    );
}
async function remove(key: string) {
  if (key.startsWith('apro/')) await cloud(key);
  else if (/^[a-f0-9-]+\.webp$/.test(key)) await unlink(resolve(folder(), key));
}
@Controller('profile')
@UseGuards(AuthSessionGuard)
export class ProfileController {
  constructor(
    private db: DatabaseService,
    private auth: AuthorizationRepository,
  ) {}
  private async actor(r: R) {
    const id = readActorAssignmentId(r);
    if (
      !(await this.auth.listAssignmentUnitAncestors(id, this.db, r.authUser.id))
        .length
    )
      throw new ForbiddenException();
    return id;
  }
  private async manager(r: R) {
    const id = await this.actor(r);
    if (
      !(await this.auth.hasGlobalPermission(
        r.authUser.id,
        id,
        'ORGANIZATION_MANAGE',
      ))
    )
      throw new ForbiddenException();
    return id;
  }
  @Post('feedback')
  async feedback(
    @Req() r: R,
    @Body('feature') feature: string,
    @Body('action') action: string,
  ) {
    const assignmentId = await this.actor(r);
    if (
      !['form', 'fill'].includes(feature) ||
      !['positive', 'negative', 'apply'].includes(action)
    )
      throw new BadRequestException();
    if (
      !(await this.db.aiUsage.findFirst({
        where: { assignmentId, feature, status: 'OK' },
        select: { id: true },
      }))
    )
      throw new ForbiddenException();
    return this.db.aiFeedback.create({
      data: { userId: r.authUser.id, feature, action },
      select: { id: true },
    });
  }
  @Get('leaders')
  async leaders(@Req() r: R) {
    const actor = await this.actor(r);
    if (
      !(
        await this.auth.findAssignmentPermissionScopes(
          r.authUser.id,
          actor,
          'ORGANIZATION_VIEW',
          this.db,
        )
      ).length
    )
      throw new ForbiddenException();
    return (
      (await this.db.workplaceSetting.findUnique({ where: { id: 2 } }))
        ?.settings ?? {}
    );
  }
  @Patch('leaders/:unit')
  async leader(
    @Req() r: R,
    @Param('unit', ParseUUIDPipe) unit: string,
    @Body('assignment') assignment: string,
  ) {
    const actorAssignmentId = await this.manager(r);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(728420)`;
      const now = new Date();
      if (
        assignment !== '' &&
        (!isUUID(assignment) ||
          !(await tx.employeeAssignment.findFirst({
            where: {
              id: assignment,
              organizationalUnitId: unit,
              user: { status: 'ACTIVE' },
              startedAt: { lte: now },
              OR: [{ endedAt: null }, { endedAt: { gt: now } }],
            },
          })))
      )
        throw new BadRequestException(
          'Hãy chọn nhân sự đang làm việc tại đơn vị.',
        );
      const row = await tx.workplaceSetting.findUnique({ where: { id: 2 } });
      const settings = {
        ...(row?.settings as Record<string, string>),
        [unit]: assignment,
      };
      await tx.workplaceSetting.upsert({
        where: { id: 2 },
        create: { id: 2, settings },
        update: { settings },
      });
      await tx.auditLog.create({
        data: {
          actorAssignmentId,
          eventType: 'ADMIN_CHANGE',
          details: { action: 'Đổi người phụ trách đơn vị', unit, assignment },
        },
      });
      return settings;
    });
  }
  @Get('storage')
  async storage(@Req() r: R) {
    await this.manager(r);
    const { retention } = await policy(this.db);
    return this.db
      .$queryRaw`SELECT u.name, count(a.id)::int AS files,coalesce(sum(a.size_bytes),0)::float8 AS bytes,count(a.id) FILTER (WHERE ${retention}::int>0 AND a.created_at<now()-make_interval(days=>${retention}::int))::int AS review FROM organizational_units u LEFT JOIN employee_assignments e ON e.organizational_unit_id=u.id LEFT JOIN request_attachments a ON a.uploaded_by_assignment_id=e.id GROUP BY u.id,u.name ORDER BY bytes DESC,u.name`;
  }
  @Get('calendar')
  async calendar(@Req() r: R) {
    await this.actor(r);
    return policy(this.db);
  }
  @Patch('calendar')
  async setCalendar(@Req() r: R, @Body() input: Policy) {
    const actorAssignmentId = await this.manager(r),
      settings = parsePolicy(input);
    return this.db.$transaction(async (tx) => {
      await tx.workplaceSetting.upsert({
        where: { id: 1 },
        create: { id: 1, settings },
        update: { settings },
      });
      await tx.auditLog.create({
        data: {
          actorAssignmentId,
          eventType: 'ADMIN_CHANGE',
          details: { action: 'Cập nhật lịch và hạn mức lưu trữ', settings },
        },
      });
      return settings;
    });
  }
  @Get()
  async me(@Req() r: R) {
    return this.db.user.findUniqueOrThrow({
      where: { id: r.authUser.id },
      select: { phone: true, avatarKey: true, noticeSettings: true },
    });
  }
  @Patch('read-all')
  async readAll(@Req() r: R) {
    return this.db.notification.updateMany({
      where: { recipientAssignmentId: await this.actor(r), readAt: null },
      data: { readAt: new Date() },
    });
  }
  @Patch('alerts')
  async alerts(
    @Req() r: R,
    @Body('types') types: string[],
    @Body('desktop') desktop: boolean,
  ) {
    const allowed = [
      'APPROVAL_REQUIRED',
      'APPROVAL_REMINDER',
      'APPROVAL_OVERDUE',
      'REQUEST_APPROVED',
      'REQUEST_REJECTED',
      'REQUEST_REVISION_REQUESTED',
    ];
    if (
      typeof desktop !== 'boolean' ||
      !Array.isArray(types) ||
      types.some((t) => !allowed.includes(t))
    )
      throw new BadRequestException();
    return this.db.user.update({
      where: { id: r.authUser.id },
      data: { noticeSettings: { desktop, types: [...new Set(types)] } },
      select: { noticeSettings: true },
    });
  }
  @Get('photo/:id')
  async photo(@Param('id', ParseUUIDPipe) id: string) {
    const u = await this.db.user.findFirst({
      where: { OR: [{ id }, { assignments: { some: { id } } }] },
      select: { avatarKey: true },
    });
    const key = u?.avatarKey;
    if (!key) return { url: null };
    if (key.startsWith('apro/'))
      return {
        url:
          'https://res.cloudinary.com/' +
          process.env.CLOUDINARY_CLOUD_NAME +
          '/image/upload/' +
          key +
          '.webp',
      };
    if (!/^[a-f0-9-]+\.webp$/.test(key)) return { url: null };
    const { readFile } = await import('node:fs/promises');
    const file = await readFile(resolve(folder(), key)).catch(() => null);
    return {
      url: file ? 'data:image/webp;base64,' + file.toString('base64') : null,
    };
  }
  @Post('photo')
  async change(@Req() r: R, @Body('image') image: unknown) {
    const actorAssignmentId = await this.actor(r);
    const id = r.authUser.id;
    let avatarKey: string | null = null;
    if (image !== null) {
      if (
        typeof image !== 'string' ||
        !/^data:image\/(webp|jpeg|png);base64,/.test(image) ||
        image.length > 96000
      )
        throw new BadRequestException('Ảnh không hợp lệ hoặc quá lớn.');
      const src = sharp(Buffer.from(image.split(',')[1], 'base64'), {
        limitInputPixels: 1024 * 1024,
      });
      const meta = await src.metadata().catch(() => null);
      if (!meta || !['jpeg', 'webp', 'png'].includes(meta.format))
        throw new BadRequestException('Ảnh không hợp lệ.');
      const bytes = await src
        .resize(320, 320)
        .webp({ quality: 85 })
        .toBuffer()
        .catch(() => null);
      if (!bytes) throw new BadRequestException('Không đọc được ảnh.');
      if (process.env.CLOUDINARY_API_SECRET) {
        avatarKey = 'apro/' + randomUUID();
        await cloud(avatarKey, bytes);
      } else {
        avatarKey = randomUUID() + '.webp';
        await mkdir(folder(), { recursive: true });
        await writeFile(resolve(folder(), avatarKey), bytes, { flag: 'wx' });
      }
    }
    const old = await this.db
      .$transaction(async (tx) => {
        const before = await tx.user.findUniqueOrThrow({
          where: { id },
          select: { avatarKey: true },
        });
        const result = await tx.user.updateMany({
          where: { id, avatarKey: before.avatarKey },
          data: { avatarKey },
        });
        if (!result.count)
          throw new ConflictException('Ảnh vừa thay đổi. Vui lòng tải lại.');
        await tx.auditLog.create({
          data: {
            actorAssignmentId,
            eventType: 'ACCOUNT_CHANGED',
            details: {
              action: avatarKey ? 'Đổi ảnh đại diện' : 'Gỡ ảnh đại diện',
            },
          },
        });
        return before.avatarKey;
      })
      .catch(async (e) => {
        if (avatarKey) await remove(avatarKey).catch(() => undefined);
        throw e;
      });
    if (old)
      await remove(old).catch(() => console.warn('Không dọn được ảnh cũ'));
    return { updated: true };
  }
  @Patch('phone')
  async phone(@Req() r: R, @Body('phone') phone: string) {
    const actorAssignmentId = await this.actor(r);
    if (typeof phone !== 'string' || (phone && !/^\+?[0-9]{8,15}$/.test(phone)))
      throw new BadRequestException('Số điện thoại cần từ 8 đến 15 chữ số.');
    await this.db.$transaction([
      this.db.user.update({
        where: { id: r.authUser.id },
        data: { phone: phone || null },
      }),
      this.db.auditLog.create({
        data: {
          actorAssignmentId,
          eventType: 'ACCOUNT_CHANGED',
          details: { action: 'Đổi số điện thoại' },
        },
      }),
    ]);
    return { updated: true };
  }
  @Patch('employee/:id')
  async edit(
    @Req() r: R,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { fullName: string; email: string },
  ) {
    const actorAssignmentId = await this.actor(r);
    if (
      !(await this.auth.hasGlobalPermission(
        r.authUser.id,
        actorAssignmentId,
        'USER_UPDATE',
      ))
    )
      throw new ForbiddenException(
        'Cần quyền chỉnh sửa nhân sự toàn hệ thống.',
      );
    const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
      fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (!isEmail(email) || !fullName || fullName.length > 100)
      throw new BadRequestException('Kiểm tra họ tên và email.');
    return this.db
      .$transaction(async (tx) => {
        const before = await tx.user.findUniqueOrThrow({
          where: { id },
          select: { email: true, fullName: true, employeeCode: true },
        });
        if (before.email !== email) {
          await tx.passwordResetCode.deleteMany({ where: { userId: id } });
          await tx.authSession.deleteMany({ where: { userId: id } });
        }
        await tx.user.update({ where: { id }, data: { email, fullName } });
        await tx.auditLog.create({
          data: {
            actorAssignmentId,
            eventType: 'ACCOUNT_CHANGED',
            details: {
              action: 'Sửa nhân sự',
              employee: before.employeeCode,
              nameChanged: before.fullName !== fullName,
              emailChanged: before.email !== email,
            },
          },
        });
        return { updated: true };
      })
      .catch((e) => {
        if (e.code === 'P2002')
          throw new ConflictException('Email này đã được sử dụng.');
        throw e;
      });
  }
  @Get('sessions')
  async sessions(@Req() r: R) {
    const current = hash(String(readAuthSessionCookie(r)));
    return (
      await this.db.authSession.findMany({
        where: { userId: r.authUser.id, expiresAt: { gt: new Date() } },
        orderBy: { signedInAt: 'desc' },
      })
    ).map((s) => ({
      id: hash(s.tokenHash),
      device: s.device,
      current: s.tokenHash === current,
      signedInAt: s.signedInAt,
      expiresAt: s.expiresAt,
    }));
  }
  @Post('revoke')
  async revoke(@Req() r: R, @Body('id') id: string) {
    const actorAssignmentId = await this.actor(r);
    const sessions = await this.db.authSession.findMany({
      where: {
        userId: r.authUser.id,
        tokenHash: { not: hash(String(readAuthSessionCookie(r))) },
      },
    });
    const targets = sessions.filter(
      (s) => id === 'others' || hash(s.tokenHash) === id,
    );
    await this.db.$transaction([
      this.db.authSession.deleteMany({
        where: {
          userId: r.authUser.id,
          tokenHash: { in: targets.map((s) => s.tokenHash) },
        },
      }),
      this.db.auditLog.create({
        data: {
          actorAssignmentId,
          eventType: 'SESSION_EVENT',
          details: { action: 'Thu hồi phiên', count: targets.length },
        },
      }),
    ]);
    return { updated: true };
  }
}
