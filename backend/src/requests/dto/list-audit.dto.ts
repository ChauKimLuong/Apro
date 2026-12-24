import { Type } from 'class-transformer';
import {
  IsDateString,
  IsString,
  MaxLength,
  IsEnum,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { AuditEventType } from '../../generated/prisma/client';

export class ListAuditDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  actor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  day?: string;

  @IsOptional()
  @IsEnum(AuditEventType)
  event?: AuditEventType;

  @IsOptional()
  @Matches(/^(?:YC-[0-9a-f]{8}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i)
  requestId?: string;
}
