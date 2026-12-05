import { IsIn } from 'class-validator';

export class CancelRequestDto {
  @IsIn(['DRAFT', 'PENDING'], {
    message: 'Vui lòng mở lại đơn trước khi hủy.',
  })
  expectedStatus!: 'DRAFT' | 'PENDING';
}
