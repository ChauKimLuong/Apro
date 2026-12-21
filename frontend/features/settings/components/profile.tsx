'use client';

import { TbBriefcase, TbCheck, TbUser } from 'react-icons/tb';
import {Photo,Phone} from './account-tools';
import { PageHeader } from '@/components/shared';
import { useSession } from '@/features/auth/hooks/use-session';
import AssignmentSwitcher from './assignment-switcher';
import { assignmentLabel } from '../assignment-label';
import '@/components/shared/directory-page.css';
import './settings.css';

export function Profile() {
  const { actor, session } = useSession();
  const canSwitch = (session?.assignments.length ?? 0) > 1;
  return (
    <section className="directory-page account-profile" aria-label="Hồ sơ cá nhân">
      <PageHeader hideTitle title="Hồ sơ cá nhân" />
      <div className="account-profile-sheet panel cloud-surface">
        <div className="profile-overview">
          <div className="account-identity">
            <Photo/>
            <div>
              <h2>{actor.fullName}</h2>
              <p>{actor.employeeCode && actor.employeeCode + " · "}{actor.email}</p>
            </div>
          </div>
          <section className="profile-information" aria-labelledby="profile-title">
            <div className="account-section-heading">
              <span className="account-section-icon">
                <TbUser size={20} aria-hidden="true" />
              </span>
              <div>
                <h2 id="profile-title">Thông tin cá nhân</h2>
              </div>
            </div>
            {canSwitch && <dl className="account-profile-facts">
              <div>
                <dt>Đơn vị</dt>
                <dd>{actor.unitName}</dd>
              </div>
              <div>
                <dt>Chức danh</dt>
                <dd>{actor.positionName}</dd>
              </div>
            </dl>}<Phone/>
          </section>
        </div>
        <div className="profile-details-grid">
          <section className="account-panel" aria-labelledby="assignments-title">
            <div className="account-section-heading">
              <span className="account-section-icon">
                <TbBriefcase size={20} aria-hidden="true" />
              </span>
              <div>
                <h2 id="assignments-title">{canSwitch ? 'Chuyển phân công làm việc' : 'Phân công làm việc'}</h2>
                <p>Các vị trí đang được cấp cho tài khoản của bạn</p>
              </div>
            </div>
            <ul className="profile-assignments">
              {(session?.assignments.length
                ? session.assignments
                : [
                    {
                      id: actor.assignmentId,
                      positionName: actor.positionName,
                      unitName: actor.unitName,
                      isPrimary: false,
                    },
                  ]
              ).map((assignment) => (
                <li key={assignment.id} data-current={assignment.id === actor.assignmentId}>
                  <span className="profile-assignment-icon">
                    <TbBriefcase size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{assignment.positionName}</strong>
                    <span>{assignment.unitName}</span>
                    {assignmentLabel(assignment) && <small>{assignmentLabel(assignment)}</small>}
                    {assignment.id === actor.assignmentId && (
                      <div className="tag-wrap" aria-label="Vai trò hiện tại">
                        {actor.roles.length ? actor.roles.map(role => <span key={role} className="tag">{role}</span>) : 'Chưa được cấp vai trò'}
                      </div>
                    )}
                  </div>
                  {assignment.id === actor.assignmentId && (
                    <span className="profile-current">
                      <TbCheck size={14} aria-hidden="true" /> Đang sử dụng
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {canSwitch && <AssignmentSwitcher key={actor.assignmentId} />}
          </section>
        </div>
        <p className="account-helper profile-note">
          Liên hệ quản trị viên khi cần cập nhật họ tên, email hoặc thông tin phân công.
        </p>
      </div>
    </section>
  );
}
