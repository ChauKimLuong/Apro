import type { ReactNode } from 'react';
import type { EmployeeDetails } from './api';

const assignmentLabels = {
  OFFICIAL: 'Chính thức',
  CONCURRENT: 'Kiêm nhiệm',
  TEMPORARY: 'Tạm thời',
};

const assignmentDate = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'long',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function AssignmentCard({
  assignment,
  endedAt,
  heading: Heading = 'h4',
  children,
}: {
  assignment: EmployeeDetails['assignments'][number];
  endedAt?: string;
  heading?: 'h3' | 'h4';
  children?: ReactNode;
}) {
  const endDate = endedAt ?? assignment.endedAt;
  return (
    <li>
      <div className="employee-assignment-header">
        <Heading>{assignment.position.name}</Heading>
        {assignment.isPrimary && (
          <span
            className="directory-status"
            data-status={endedAt ? undefined : 'ACTIVE'}
          >
            {endedAt ? 'Từng là phân công chính' : 'Phân công chính'}
          </span>
        )}
      </div>
      <dl className="profile-details">
        <div>
          <dt>Đơn vị</dt>
          <dd>{assignment.organizationalUnit.name}</dd>
        </div>
        <div>
          <dt>Loại phân công</dt>
          <dd>{assignmentLabels[assignment.type]}</dd>
        </div>
        <div>
          <dt>Ngày bắt đầu</dt>
          <dd>
            <time dateTime={assignment.startedAt}>
              {assignmentDate.format(new Date(assignment.startedAt))}
            </time>
          </dd>
        </div>
        {assignment.manager && (
          <div>
            <dt>Quản lý trực tiếp</dt>
            <dd>{assignment.manager.fullName}</dd>
          </div>
        )}
        {endDate && (
          <div>
            <dt>Ngày kết thúc</dt>
            <dd>
              <time dateTime={endDate}>
                {assignmentDate.format(new Date(endDate))}
              </time>
            </dd>
          </div>
        )}
      </dl>
      {children}
    </li>
  );
}
