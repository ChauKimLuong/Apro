import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { AuthorizationRepository } from '../authorization/authorization.repository';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import {
  attachmentDownloadSelect,
  streamAttachment,
  submissionAttachmentSelection,
} from '../common/files/request-attachment';
import { DatabaseService } from '../database/database.service';
import type { Prisma, RequestStatus } from '../generated/prisma/client';

const submittedStatuses = [
  'PENDING',
  'NEEDS_REVISION',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;
const decisions = ['APPROVED', 'REJECTED', 'REVISION_REQUESTED'] as const;
const pageSize = 20;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

class RequestLookupQuery {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(submittedStatuses)
  status?: RequestStatus;

  @IsOptional()
  @IsUUID()
  form?: string;

  @IsOptional()
  @IsUUID()
  unit?: string;

  @IsOptional()
  @Matches(dayPattern)
  @IsDateString({ strict: true })
  start?: string;

  @IsOptional()
  @Matches(dayPattern)
  @IsDateString({ strict: true })
  end?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
}

const rowSelect = {
  id: true,
  status: true,
  submittedAt: true,
  templateVersion: true,
  formTemplateId: true,
  templateRevision: { select: { name: true } },
  requester: {
    select: {
      user: { select: { fullName: true } },
      organizationalUnit: { select: { name: true } },
    },
  },
} satisfies Prisma.RequestSelect;

@Controller('request-lookup')
@UseGuards(AuthSessionGuard)
export class RequestLookupController {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  private read<T>(
    request: AuthenticatedRequest,
    operation: (
      tx: Prisma.TransactionClient,
      scope: Prisma.RequestWhereInput,
    ) => Promise<T>,
  ) {
    const assignmentId = readActorAssignmentId(request);
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          request.authUser.id,
          assignmentId,
          'REQUEST_LOOKUP',
          tx,
        );
        if (!grants.length)
          throw new ForbiddenException(
            'Chức danh đang chọn không có quyền tra cứu yêu cầu.',
          );

        const scope: Prisma.RequestWhereInput = {
          submittedAt: { not: null },
          status: { in: [...submittedStatuses] },
        };
        if (!grants.some((grant) => grant.scopeType === 'GLOBAL')) {
          const roots = [
            ...new Set(
              grants.map(
                (grant) => grant.employeeAssignment.organizationalUnitId,
              ),
            ),
          ];
          const branches = await Promise.all(
            roots.map((id) => collectOrganizationalBranchIds(tx, id)),
          );
          scope.requester = {
            organizationalUnitId: { in: [...new Set(branches.flat())] },
          };
        }
        return operation(tx, scope);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: RequestLookupQuery,
  ) {
    return this.read(request, async (tx, scope) => {
      if (query.start && query.end && query.start > query.end)
        throw new BadRequestException(
          'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
        );

      const start = query.start
        ? new Date(query.start + 'T00:00:00+07:00')
        : undefined;
      const end = query.end
        ? new Date(new Date(query.end + 'T00:00:00+07:00').getTime() + 86400000)
        : undefined;
      const term = query.search?.trim();
      const reference = term?.match(/^YC-([0-9a-f]{8})$/i)?.[1]?.toLowerCase();
      const uuid =
        term && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(term)
          ? term
          : undefined;
      // Resolve matching labels before pagination. The request query still enforces scope.
      const folded = term
        ?.normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replaceAll('đ', 'd')
        .replace(/\s+/g, ' ')
        .trim();
      const names =
        folded && !reference && !uuid
          ? await tx.$queryRaw<{ name: string }[]>`
            SELECT DISTINCT name FROM (
              SELECT name FROM form_template_revisions
              UNION ALL SELECT full_name FROM users
              UNION ALL SELECT name FROM organizational_units
            ) AS labels
            WHERE strpos(regexp_replace(translate(regexp_replace(normalize(name, NFD),
              '[\u0300-\u036f]', '', 'g'), 'ĐđABCDEFGHIJKLMNOPQRSTUVWXYZ',
              'ddabcdefghijklmnopqrstuvwxyz'), '\\s+', ' ', 'g'), ${folded}) > 0
          `
          : [];
      const matches = { in: names.map(({ name }) => name) };
      const where: Prisma.RequestWhereInput = {
        AND: [
          scope,
          {
            status: query.status,
            formTemplateId: query.form,
            requester: query.unit
              ? { organizationalUnitId: query.unit }
              : undefined,
            submissions:
              start || end
                ? { some: { round: 1, submittedAt: { gte: start, lt: end } } }
                : undefined,
            ...(reference
              ? {
                  id: {
                    gte: reference + '-0000-0000-0000-000000000000',
                    lte: reference + '-ffff-ffff-ffff-ffffffffffff',
                  },
                }
              : uuid
                ? { id: uuid }
                : term
                  ? {
                      OR: [
                        { templateRevision: { name: matches } },
                        { requester: { user: { fullName: matches } } },
                        {
                          requester: { organizationalUnit: { name: matches } },
                        },
                      ],
                    }
                  : {}),
          },
        ],
      };
      const total = await tx.request.count({ where });
      const page = Math.min(
        query.page ?? 1,
        Math.max(1, Math.ceil(total / pageSize)),
      );
      const items = await tx.request.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          ...rowSelect,
          submissions: {
            where: { round: 1 },
            take: 1,
            select: { submittedAt: true },
          },
        },
      });
      return {
        items: items.map(({ submissions, ...item }) => ({
          ...item,
          submittedAt: submissions[0]?.submittedAt ?? item.submittedAt,
        })),
        total,
        page,
        pageSize,
      };
    });
  }

  @Get('filters')
  @Header('Cache-Control', 'no-store')
  filters(@Req() request: AuthenticatedRequest) {
    return this.read(request, async (tx, scope) => {
      const forms = await tx.formTemplate.findMany({
        where: { revisions: { some: { requests: { some: scope } } } },
        select: { id: true, currentRevision: { select: { name: true } } },
        orderBy: [{ currentRevision: { name: 'asc' } }, { id: 'asc' }],
      });
      const units = await tx.organizationalUnit.findMany({
        where: { assignments: { some: { requests: { some: scope } } } },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return {
        forms: forms.map(({ id, currentRevision }) => ({
          id,
          name: currentRevision.name,
        })),
        units,
      };
    });
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.read(request, async (tx, scope) => {
      const record = await tx.request.findFirst({
        where: { AND: [scope, { id }] },
        select: {
          ...rowSelect,
          workflow: { select: { version: true } },
          submissions: {
            orderBy: { round: 'desc' },
            select: {
              round: true,
              submittedAt: true,
              formData: true,
              attachments: submissionAttachmentSelection,
            },
          },
          stepRuns: {
            orderBy: [{ round: 'desc' }, { enteredAt: 'asc' }, { id: 'asc' }],
            select: {
              round: true,
              step: { select: { name: true } },
              tasks: {
                where: { status: { in: [...decisions] } },
                orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
                select: {
                  id: true,
                  status: true,
                  decidedAt: true,
                  decisionComment: true,
                  feedback: true,
                  actor: { select: { user: { select: { fullName: true } } } },
                  assignee: {
                    select: { user: { select: { fullName: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!record)
        throw new NotFoundException(
          'Không tìm thấy yêu cầu trong phạm vi tra cứu.',
        );
      return record;
    });
  }

  @Get(':id/submissions/:round/attachments/:attachmentId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async attachment(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('round', ParseIntPipe) round: number,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    if (!Number.isSafeInteger(round) || round < 1 || round > 2147483647)
      throw new BadRequestException('Lần gửi không hợp lệ.');
    const file = await this.read(request, (tx, scope) =>
      tx.submissionAttachment.findFirst({
        where: {
          requestId: id,
          round,
          attachmentId,
          submission: { request: scope },
        },
        select: { attachment: { select: attachmentDownloadSelect } },
      }),
    );
    if (!file)
      throw new NotFoundException('Không tìm thấy tệp trong phạm vi tra cứu.');
    return streamAttachment(file.attachment);
  }
}
