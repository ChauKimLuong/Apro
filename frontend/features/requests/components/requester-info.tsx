import type { Actor } from '@/features/auth/types';

export type RequesterInfoData = Pick<Actor, 'fullName' | 'employeeCode' | 'unitName' | 'positionName'>;

export function RequesterInfo({ profile }: { profile: RequesterInfoData }) {
  return (
    <dl className="requester-info" aria-label="Thông tin người đề nghị">
      {[
        ['Họ và tên', profile.fullName],
        ['Mã nhân viên', profile.employeeCode],
        ['Phòng ban', profile.unitName],
        ['Chức danh', profile.positionName],
      ].map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
