import {
  Controller,
  Get,
  Post,
  Req,
  Query,
  Param,
  Body,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  ParseUUIDPipe,
  ParseBoolPipe,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AiMeter, type AiReportPeriod } from '../common/ai/ai-meter';

function aiReportPeriod(
  days: string,
  start: string,
  end: string,
): AiReportPeriod {
  if (start === '' && end === '') {
    if (!['1', '7', '30', '90'].includes(days)) throw new BadRequestException();
    return Number(days);
  }

  for (const date of [start, end]) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('Chọn đủ ngày bắt đầu và ngày kết thúc.');
    }
    const utc = new Date(date);
    if (
      !Number.isFinite(+utc) ||
      utc.toISOString().slice(0, 10) !== date ||
      date.startsWith('0000')
    ) {
      throw new BadRequestException('Ngày không hợp lệ.');
    }
  }

  const from = new Date(start + 'T00:00:00+07:00');
  const to = new Date(+new Date(end + 'T00:00:00+07:00') + 86_400_000);
  if (!(from < to) || +to - +from > 366 * 86_400_000) {
    throw new BadRequestException('Khoảng báo cáo AI phải từ 1 đến 366 ngày.');
  }
  return { from, to };
}

@Controller('usage')
@UseGuards(AuthSessionGuard)
export class UsageController {
  constructor(
    private db: DatabaseService,
    private auth: AuthorizationRepository,
    private meter: AiMeter,
  ) {}
  private async admin(
    r: AuthenticatedRequest,
    code: 'AI_MANAGE' | 'FORM_STATS_VIEW',
  ) {
    const id = readActorAssignmentId(r);
    if (!(await this.auth.hasGlobalPermission(r.authUser.id, id, code)))
      throw new ForbiddenException('Cần quyền quản trị toàn hệ thống.');
    return id;
  }
  private async scope(r: AuthenticatedRequest) {
    const id = readActorAssignmentId(r),
      user = r.authUser.id;
    if (
      !(await this.auth.hasPermissionOnOwnAssignment(
        user,
        id,
        'REQUEST_CREATE',
      ))
    )
      throw new ForbiddenException();
    const units = await this.auth.listAssignmentUnitAncestors(
      id,
      this.db,
      user,
    );
    return units.map((x) => x.id);
  }
  @Get('order')
  async order(@Req() r: AuthenticatedRequest) {
    const units = await this.scope(r);
    return this.db.$queryRaw`
 SELECT t.id, f.user_id IS NOT NULL AS pinned,
        (dense_rank() OVER (ORDER BY COALESCE(c.uses,0)))::int AS rank
 FROM form_templates t
 LEFT JOIN form_favorites f ON f.template_id=t.id AND f.user_id=${r.authUser.id}::uuid
 LEFT JOIN (SELECT form_template_id,count(*) AS uses FROM requests q JOIN request_submissions rs ON rs.request_id=q.id AND rs.round=1 GROUP BY form_template_id) c ON c.form_template_id=t.id
 WHERE t.status='ACTIVE' AND t.deleted_at IS NULL AND t.target_organizational_unit_id=ANY(${units}::uuid[])
 ORDER BY c.uses DESC NULLS LAST,t.reviewed_at DESC NULLS LAST,t.id`;
  }
  @Post('favorites/:id')
  async pin(
    @Req() r: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('pinned', ParseBoolPipe) pinned: boolean,
  ) {
    const units = await this.scope(r);
    if (
      !(await this.db.formTemplate.findFirst({
        where: {
          id,
          status: 'ACTIVE',
          deletedAt: null,
          targetOrganizationalUnitId: { in: units },
        },
      }))
    )
      throw new ForbiddenException();
    const key = { userId: r.authUser.id, templateId: id };
    if (pinned)
      await this.db.formFavorite.createMany({
        data: [key],
        skipDuplicates: true,
      });
    else await this.db.formFavorite.deleteMany({ where: key });
    return { pinned };
  }
  @Get('forms')
  async forms(
    @Req() r: AuthenticatedRequest,
    @Query('start') start = '',
    @Query('end') end = '',
    @Query('unit') unit = '',
  ) {
    await this.admin(r, 'FORM_STATS_VIEW');
    for (const value of [start, end])
      if (
        value &&
        (!/^\d{4}-\d\d-\d\d$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
      )
        throw new BadRequestException('Ngày không hợp lệ');
    if (start && end && end < start)
      throw new BadRequestException('Kiểm tra lại khoảng ngày.');
    const data = await this.db.$queryRaw<{ report: unknown }[]>`
 WITH records AS (
 SELECT q.form_template_id,q.template_version,q.status,a.user_id,s.submitted_at AS sent,q.decided_at
 FROM requests q JOIN request_submissions s ON s.request_id=q.id AND s.round=1
 JOIN employee_assignments a ON a.id=q.requester_assignment_id
 WHERE (${unit}='' OR a.organizational_unit_id::text=${unit})
 AND s.submitted_at >= (coalesce(nullif(${start},'')::date,'-infinity'::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
 AND s.submitted_at < ((coalesce(nullif(${end},'')::date,'infinity'::date)+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
 ), stats AS (
 SELECT t.id,upper(v.name) AS name,t.status::text AS status,count(x.sent) AS uses,count(distinct x.user_id) AS people,
 max(x.sent) AS last,round(100.0*count(*) FILTER(WHERE x.status='APPROVED')/nullif(count(*) FILTER(WHERE x.status IN ('APPROVED','REJECTED')),0),1) AS rate,
 round(avg(extract(epoch FROM (x.decided_at-x.sent))/3600) FILTER(WHERE x.status IN ('APPROVED','REJECTED')),1) AS hours
 FROM form_templates t JOIN form_template_revisions v ON v.form_template_id=t.id AND v.version=t.version
 LEFT JOIN records x ON x.form_template_id=t.id WHERE t.deleted_at IS NULL AND t.status IN ('ACTIVE','INACTIVE') GROUP BY t.id,v.name
 )
 SELECT json_build_object('rows',coalesce((SELECT json_agg(stats ORDER BY uses DESC,name) FROM stats),'[]'),
 'people',(SELECT count(distinct user_id) FROM records JOIN stats ON stats.id=records.form_template_id),
 'versions',(SELECT coalesce(json_agg(d),'[]') FROM (
   SELECT r.form_template_id AS id,
     r.version,
     (r.version = t.version) AS "isCurrent",
     count(x.sent)::int AS uses,
     count(distinct x.user_id)::int AS people,
     round(100.0*count(*) FILTER(WHERE x.status='APPROVED')/nullif(count(*) FILTER(WHERE x.status IN ('APPROVED','REJECTED')),0),1) AS rate,
     round(avg(extract(epoch FROM (x.decided_at-x.sent))/3600) FILTER(WHERE x.status IN ('APPROVED','REJECTED')),1) AS hours
   FROM form_templates t
   JOIN form_template_revisions r ON r.form_template_id=t.id AND r.version<=t.version
   LEFT JOIN records x ON x.form_template_id=t.id AND x.template_version=r.version
   WHERE t.deleted_at IS NULL AND t.status IN ('ACTIVE','INACTIVE')
   GROUP BY r.form_template_id, r.version, t.version
   ORDER BY r.form_template_id, r.version DESC
 ) d),
 'trend',(SELECT coalesce(json_agg(d),'[]') FROM (SELECT to_char(sent AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM') AS month,count(*) AS uses FROM records JOIN stats ON stats.id=records.form_template_id GROUP BY 1 ORDER BY 1)d)
 ) AS report`;
    return {
      report: data[0].report,
      units: await this.db.organizationalUnit.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    };
  }
  @Get('ai')
  async ai(
    @Req() r: AuthenticatedRequest,
    @Query('days') days = '30',
    @Query('start') start = '',
    @Query('end') end = '',
    @Query('page') page = '1',
    @Query('summary') summary = '',
  ) {
    await this.admin(r, 'AI_MANAGE');
    if (!/^\d{1,6}$/.test(page) || +page < 1) throw new BadRequestException();
    return this.meter.report(
      aiReportPeriod(days, start, end),
      +page,
      summary !== '1',
    );
  }

  @Get('ai/logs')
  async aiLogs(
    @Req() r: AuthenticatedRequest,
    @Query('days') days = '30',
    @Query('start') start = '',
    @Query('end') end = '',
    @Query('page') page = '1',
    @Query('feature') feature = '',
    @Query('status') status = '',
    @Query('q') q = '',
  ) {
    await this.admin(r, 'AI_MANAGE');
    if (
      !/^\d{1,6}$/.test(page) ||
      +page < 1 ||
      !['', 'form', 'fill'].includes(feature) ||
      ![
        '',
        'OK',
        'ERROR',
        'INVALID',
        'LIMIT',
        'DISABLED',
        'PENDING',
        'BLOCKED',
        'TIMEOUT',
      ].includes(status) ||
      typeof q !== 'string' ||
      q.length > 120
    )
      throw new BadRequestException();
    return this.meter.logs(
      aiReportPeriod(days, start, end),
      +page,
      feature,
      status,
      q.trim(),
    );
  }
  @Post('ai')
  async save(@Req() r: AuthenticatedRequest, @Body() body: unknown) {
    return this.meter.save(await this.admin(r, 'AI_MANAGE'), body);
  }
}
