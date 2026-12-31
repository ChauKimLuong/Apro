import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DatabaseService } from '../../database/database.service';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';

const defaults = {
  enabled: true,
  limit: 5,
  minutes: 1,
  daily: 50,
  tokens: 50000,
  formLimit: 3,
  formDaily: 20,
  formOutput: 8192,
  fillLimit: 5,
  fillDaily: 50,
  fillOutput: 2048,
  timeout: 30,
  warning: 80,
  inputPrice: 0,
  outputPrice: 0,
  budget: 0,
  strict: false,
};
type Override = {
  id: string;
  kind: 'user' | 'role';
  enabled: boolean;
  daily: number;
  limit: number;
  minutes: number;
  tokens: number;
  until: string;
};
type Policy = typeof defaults & { overrides: Override[] };
export type Caller = {
  user: string;
  assignment: string;
  feature: 'form' | 'fill';
};
export type Usage = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  thoughtsTokenCount?: number;
};

export type AiReportPeriod = number | { from: Date; to: Date };

function reportBounds(period: AiReportPeriod) {
  if (typeof period !== 'number') return period;
  const today = +midnight();
  return {
    from: new Date(today - (period - 1) * 86_400_000),
    to: new Date(today + 86_400_000),
  };
}

function validate(value: unknown): Policy {
  const fail = () => {
    throw new BadRequestException(
      'Kiểm tra các hạn mức, thời hạn và đối tượng áp dụng.',
    );
  };
  if (!value || typeof value !== 'object') return fail();
  const s = { strict: false, ...value } as Policy;
  if (
    typeof s.strict !== 'boolean' ||
    (s.strict && (!s.budget || !s.inputPrice || !s.outputPrice))
  )
    return fail();
  const limits = (v: Override | Policy) =>
    typeof v.enabled === 'boolean' &&
    [v.limit, v.minutes, v.daily, v.tokens].every(
      (x) => Number.isInteger(x) && x >= 1 && x <= 1e8,
    ) &&
    v.minutes <= 1440 &&
    v.limit <= 10000;
  if (
    !limits(s) ||
    !Array.isArray(s.overrides) ||
    s.overrides.length > 500 ||
    ![
      s.formLimit,
      s.formDaily,
      s.fillLimit,
      s.fillDaily,
      s.formOutput,
      s.fillOutput,
      s.timeout,
      s.warning,
    ].every((x) => Number.isInteger(x) && x >= 1 && x <= 100000) ||
    s.formOutput > 8192 ||
    s.fillOutput > 2048 ||
    s.timeout > 120 ||
    s.warning > 100 ||
    ![s.inputPrice, s.outputPrice, s.budget].every(
      (x) => Number.isFinite(x) && x >= 0 && x < 1e8,
    )
  )
    return fail();
  const seen = new Set<string>();
  for (const o of s.overrides) {
    if (
      !o ||
      !limits(o) ||
      !isUUID(o.id, '4') ||
      !['user', 'role'].includes(o.kind) ||
      seen.has(o.kind + o.id) ||
      typeof o.until !== 'string' ||
      (o.until &&
        (!/^\d{4}-\d\d-\d\d$/.test(o.until) ||
          !Number.isFinite(Date.parse(o.until)))) ||
      Object.keys(o).length !== 8
    )
      return fail();
    seen.add(o.kind + o.id);
  }
  if (Object.keys(s).length !== Object.keys(defaults).length + 1) return fail();
  return s;
}
function midnight() {
  const shift = 7 * 3600000;
  return new Date(
    Math.floor((Date.now() + shift) / 86400000) * 86400000 - shift,
  );
}
@Injectable()
export class AiMeter {
  constructor(
    private db: DatabaseService,
    private config: ConfigService,
  ) {}
  private async policy(tx: Prisma.TransactionClient) {
    const row = await tx.aiPolicy.findUnique({ where: { id: 1 } });
    return {
      revision: row?.revision ?? 0,
      settings: row
        ? validate(row.settings)
        : ({ ...defaults, overrides: [] } as Policy),
    };
  }
  async save(assignment: string, raw: unknown) {
    const body = raw as { revision: number; settings: unknown };
    const settings = validate(body?.settings);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8703133)`;
      const prev = await this.policy(tx);
      const userIds = settings.overrides
        .filter((o) => o.kind === 'user')
        .map((o) => o.id);
      const roleIds = settings.overrides
        .filter((o) => o.kind === 'role')
        .map((o) => o.id);
      if (
        (userIds.length &&
          (await tx.user.count({ where: { id: { in: userIds } } })) !==
            userIds.length) ||
        (roleIds.length &&
          (await tx.systemRole.count({ where: { id: { in: roleIds } } })) !==
            roleIds.length)
      )
        throw new BadRequestException('Nhân viên hoặc vai trò không tồn tại.');
      if (body.revision !== prev.revision)
        throw new ConflictException(
          'Cấu hình vừa thay đổi. Hãy tải lại trang.',
        );
      const revision = prev.revision + 1;
      await tx.aiPolicy.upsert({
        where: { id: 1 },
        create: { id: 1, settings, revision },
        update: { settings, revision },
      });
      await tx.auditLog.create({
        data: {
          actorAssignmentId: assignment,
          eventType: 'AI_SETTINGS_CHANGED',
          details: { revision, before: prev.settings, after: settings },
        },
      });
      return { revision };
    });
  }
  async reserve(c: Caller, model: string, estimate = 0) {
    const result = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${c.user}, 123))`;
      const now = new Date();
      const assignment = await tx.employeeAssignment.findFirst({
        where: {
          id: c.assignment,
          userId: c.user,
          startedAt: { lte: now },
          OR: [{ endedAt: null }, { endedAt: { gt: now } }],
        },
        select: {
          roleAssignments: {
            where: {
              revokedAt: null,
              validFrom: { lte: now },
              OR: [{ validUntil: null }, { validUntil: { gt: now } }],
              systemRole: { isActive: true },
            },
            select: { systemRoleId: true },
          },
        },
      });
      if (!assignment) throw new ForbiddenException();
      const { settings: s } = await this.policy(tx);
      const valid = s.overrides.filter(
        (o) =>
          !o.until ||
          Date.parse(o.until + 'T23:59:59.999+07:00') >= now.getTime(),
      );
      const personal = valid.find((o) => o.kind === 'user' && o.id === c.user);
      const roles = valid.filter(
        (o) =>
          o.kind === 'role' &&
          assignment.roleAssignments.some((a) => a.systemRoleId === o.id),
      );
      const rules = personal ? [personal] : roles.length ? roles : [s];
      const today = midnight().getTime();
      const logs = await tx.aiUsage.findMany({
        where: {
          assignment: { userId: c.user },
          started: { gte: new Date(now.getTime() - 86400000) },
          status: { notIn: ['LIMIT', 'DISABLED'] },
        },
        select: { started: true, total: true, feature: true, status: true },
        orderBy: { started: 'desc' },
      });
      const day = logs.filter((x) => +x.started >= today);
      const used = day.reduce((sum, x) => sum + (x.total ?? 0), 0);
      const same = logs.filter((x) => x.feature === c.feature);
      const disabled = !s.enabled || rules.some((o) => !o.enabled);
      let delay = 0;
      const check = (rows: typeof logs, n: number, mins: number) => {
        if (rows[n - 1])
          delay = Math.max(
            delay,
            +rows[n - 1].started + mins * 60000 - Date.now(),
          );
      };
      for (const rule of rules) {
        check(logs, rule.limit, rule.minutes);
        if (day.length >= rule.daily || used >= rule.tokens)
          delay = Math.max(delay, today + 86400000 - Date.now());
      }
      check(
        same,
        s[(c.feature + 'Limit') as 'formLimit' | 'fillLimit'],
        s.minutes,
      );
      if (
        day.filter((x) => x.feature === c.feature).length >=
        s[(c.feature + 'Daily') as 'formDaily' | 'fillDaily']
      )
        delay = Math.max(delay, today + 86400000 - Date.now());
      if (
        logs.some(
          (x) => x.status === 'PENDING' && +x.started > Date.now() - 125000,
        )
      )
        delay = Math.max(delay, 3000);
      const cap = Math.min(
        c.feature === 'form' ? s.formOutput : s.fillOutput,
        ...rules.map((o) => o.tokens - used - (s.strict ? estimate : 0)),
      );
      const reserveBudget = async () => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8837741)`;
        const month = new Date(today + 7 * 3600000);
        month.setUTCDate(1);
        const start = new Date(+month - 7 * 3600000);
        month.setUTCMonth(month.getUTCMonth() + 1);
        const sum = await tx.aiUsage.aggregate({
          where: { started: { gte: start } },
          _sum: { cost: true },
        });
        const cost = (estimate * s.inputPrice + cap * s.outputPrice) / 1e6;
        if (cap < 1) delay = today + 86400000 - Date.now();
        else if ((sum._sum.cost ?? 0) + cost > s.budget)
          delay = +month - 7 * 3600000 - Date.now();
        else return cost;
        return null;
      };
      const reserved =
        s.strict && !disabled && !delay ? await reserveBudget() : null;
      const status = disabled ? 'DISABLED' : delay > 0 ? 'LIMIT' : 'PENDING';
      const row = await tx.aiUsage.create({
        data: {
          assignmentId: c.assignment,
          model,
          feature: c.feature,
          status,
          cost: reserved,
          started: now,
        },
      });
      return {
        id: row.id,
        disabled,
        seconds: Math.ceil(delay / 1000),
        timeout: s.timeout,
        cap,
        reserved,
        input: s.inputPrice,
        output: s.outputPrice,
      };
    });
    if (result.disabled)
      throw new ForbiddenException(
        'AI đang tắt. Bạn vẫn có thể nhập thủ công.',
      );
    if (result.seconds)
      throw new HttpException(
        {
          message:
            'Đã đạt hạn mức hoặc đang xử lý yêu cầu AI. Thử lại sau ' +
            result.seconds +
            ' giây.',
          retryAfter: result.seconds,
          code: 'AI_LIMIT',
        },
        429,
      );
    return result;
  }
  async finish(
    ticket: Awaited<ReturnType<AiMeter['reserve']>>,
    status: string,
    duration: number,
    usage?: Usage,
  ) {
    const input = usage?.promptTokenCount;
    const output =
      usage?.totalTokenCount != null && input != null
        ? Math.max(0, usage.totalTokenCount - input)
        : usage?.candidatesTokenCount;
    const cost =
      input != null && output != null && (ticket.input || ticket.output)
        ? (input * ticket.input + output * ticket.output) / 1e6
        : null;
    await this.db.aiUsage.update({
      where: { id: ticket.id },
      data: {
        status,
        duration,
        input,
        output,
        total: usage?.totalTokenCount,
        cost: cost ?? ticket.reserved,
      },
    });
  }
  private logPage(
    where: Prisma.AiUsageWhereInput,
    page: number,
    pageSize: number,
  ) {
    return {
      where,
      orderBy: [
        { started: 'desc' },
        { id: 'desc' },
      ] as Prisma.AiUsageOrderByWithRelationInput[],
      take: pageSize,
      skip: (page - 1) * pageSize,
      include: {
        assignment: {
          select: {
            userId: true,
            organizationalUnit: { select: { name: true } },
          },
        },
      },
    } as const;
  }

  async logs(
    period: AiReportPeriod,
    page: number,
    feature: string,
    status: string,
    search: string,
  ) {
    const pageSize = 10;
    const { from, to } = reportBounds(period);
    const contains = search.replace(/[\\%_]/g, '\\$&');
    const match = { contains, mode: 'insensitive' as const };
    const where: Prisma.AiUsageWhereInput = {
      started: { gte: from, lt: to },
      feature: feature || undefined,
      status: status || undefined,
      OR: search
        ? [
            { assignment: { user: { fullName: match } } },
            { assignment: { user: { employeeCode: match } } },
            { assignment: { organizationalUnit: { name: match } } },
            { model: match },
          ]
        : undefined,
    };
    return this.db.$transaction(
      async (tx) => {
        const total = await tx.aiUsage.count({ where });
        const currentPage = Math.min(
          page,
          Math.max(1, Math.ceil(total / pageSize)),
        );
        const logs = await tx.aiUsage.findMany(
          this.logPage(where, currentPage, pageSize),
        );
        return { logs, total, page: currentPage, pageSize };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async report(period: AiReportPeriod, page: number, includeLogs = true) {
    const { from, to } = reportBounds(period);
    const policy = await this.policy(this.db);
    const groups = await this.db.$queryRaw`
 SELECT to_char(l.started AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') AS day,l.feature,l.status,a.user_id AS "userId",
 count(*)::int AS calls,sum(coalesce(input,0))::float AS input,sum(coalesce(output,0))::float AS output,sum(coalesce(total,0))::float AS total,sum(cost) AS cost
 FROM ai_usage_logs l JOIN employee_assignments a ON a.id=l.assignment_id
 WHERE started>=${from} AND started<${to} GROUP BY 1,2,3,4`;
    const logs = includeLogs
      ? await this.db.aiUsage.findMany(
          this.logPage({ started: { gte: from, lt: to } }, page, 25),
        )
      : undefined;
    const now = new Date();
    const rawUsers = await this.db.user.findMany({
      select: {
        id: true,
        fullName: true,
        employeeCode: true,
        assignments: {
          where: {
            startedAt: { lte: now },
            OR: [{ endedAt: null }, { endedAt: { gt: now } }],
          },
          orderBy: [{ isPrimary: 'desc' }, { startedAt: 'desc' }],
          select: {
            organizationalUnit: { select: { name: true } },
            roleAssignments: {
              where: {
                revokedAt: null,
                validFrom: { lte: now },
                OR: [{ validUntil: null }, { validUntil: { gt: now } }],
                systemRole: { isActive: true },
              },
              select: { systemRoleId: true },
            },
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });
    const users = rawUsers.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      employeeCode: u.employeeCode,
      unitName: u.assignments[0]?.organizationalUnit.name ?? null,
      roleIds: [
        ...new Set(
          u.assignments.flatMap((a) =>
            a.roleAssignments.map((ra) => ra.systemRoleId),
          ),
        ),
      ],
    }));
    const roles = await this.db.systemRole.findMany({
      select: { id: true, name: true },
      where: { isActive: true },
    });
    const month = new Date(+midnight() + 7 * 3600000);
    month.setUTCDate(1);
    const spent = await this.db.aiUsage.aggregate({
      where: { started: { gte: new Date(+month - 7 * 3600000) } },
      _sum: { cost: true },
    });
    return {
      feedback: await this.db.aiFeedback.groupBy({
        by: ['feature', 'action'],
        where: { createdAt: { gte: from, lt: to } },
        _count: true,
      }),
      ...policy,
      groups,
      logs,
      users,
      roles,
      spent: spent._sum.cost,
      configured: Boolean(this.config.get<string>('GEMINI_API_KEY')?.trim()),
      model:
        this.config.get<string>('GEMINI_FORM_MODEL')?.trim() ||
        'gemini-3.5-flash-lite',
    };
  }
}
