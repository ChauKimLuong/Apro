import { PartialType, PickType } from '@nestjs/mapped-types';
import { CreateSystemRoleDto } from './create-system-role.dto';

export class UpdateSystemRoleDto extends PartialType(
  PickType(CreateSystemRoleDto, [
    'name',
    'description',
    'permissionCodes',
  ] as const),
  { skipNullProperties: false },
) {}
