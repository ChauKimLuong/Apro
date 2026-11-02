import { Transform } from 'class-transformer';
import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

function normalizeIds(value: unknown) {
  return Array.isArray(value)
    ? value.map((id: unknown) =>
        typeof id === 'string' ? id.toLowerCase() : id,
      )
    : value;
}

export class ReorderWorkflowStepsDto {
  @Transform(({ value }) => normalizeIds(value))
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  expectedStepIds!: string[];

  @Transform(({ value }) => normalizeIds(value))
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  stepIds!: string[];
}
