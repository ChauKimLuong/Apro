import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FieldType } from '../../generated/prisma/client';

function trimText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateFormFieldDto {
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z][a-z0-9_]*$/)
  key!: string;

  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  label!: string;

  @Type(() => Object)
  @IsEnum(FieldType)
  type!: FieldType;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isRequired?: boolean;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  fullWidth?: boolean;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value != null)
  @IsNumber()
  min?: number | null;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value != null)
  @IsNumber()
  max?: number | null;

  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map(trimText) : value,
  )
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(120, { each: true })
  options?: string[];
}

export class LeaveDaysConfigDto {
  @Type(() => Object)
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z][a-z0-9_]*$/)
  startFieldKey!: string;

  @Type(() => Object)
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z][a-z0-9_]*$/)
  endFieldKey!: string;

  @Type(() => Object)
  @Matches(/^WEEKDAYS$/)
  method!: 'WEEKDAYS';
}

class PrintConfigDto {
  @IsIn([1]) version!: number;
  @IsIn(['business', 'formal', 'delivery']) layout!: string;
  @IsIn(['navy', 'terracotta', 'slate']) accent!: string;
  @IsIn(['none', 'band', 'geometric', 'frame']) decoration!: string;
  @IsIn(['standard', 'compact']) density!: string;
  @Type(() => Object) @IsBoolean() economy!: boolean;
  @IsString() @MaxLength(500) organization!: string;
  @IsString() @MaxLength(500) contact!: string;
  @IsString() @MaxLength(500) recipient!: string;
  @IsString() @MaxLength(2000) introduction!: string;
  @IsString() @MaxLength(1000) footer!: string;
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  signatures!: string[];
}

export class CreateFormTemplateDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(500)
  description?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => PrintConfigDto)
  printConfig?: PrintConfigDto;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => LeaveDaysConfigDto)
  leaveDaysConfig?: LeaveDaysConfigDto | null;

  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Z][A-Z0-9_]*$/)
  code!: string;

  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().normalize('NFC').toLocaleUpperCase('vi')
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID('4', { message: 'Vui lòng chọn lại đơn vị áp dụng.' })
  targetOrganizationalUnitId?: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CreateFormFieldDto)
  fields!: CreateFormFieldDto[];
}
