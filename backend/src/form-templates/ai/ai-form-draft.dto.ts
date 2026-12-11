import { PickType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CreateFormTemplateDto } from '../dto/create-form-template.dto';

function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class AiFormDraftDto extends PickType(CreateFormTemplateDto, [
  'name',
  'fields',
] as const) {}

export class GenerateAiFormDraftDto {
  @Type(() => Object)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message!: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Type(() => Object)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  previousMessage?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => AiFormDraftDto)
  currentDraft?: AiFormDraftDto;
}
