import type { AuthError, OrganizationChartUnit } from './api';
import { Feedback } from './forms';

const unitTypeLabels = {
  COMPANY: 'Công ty',
  DIVISION: 'Khối',
  DEPARTMENT: 'Phòng ban',
  TEAM: 'Nhóm',
} satisfies Record<OrganizationChartUnit['type'], string>;

function UnitTree({ units }: { units: OrganizationChartUnit[] }) {
  return (
    <ul className="organization-chart">
      {units.map((unit) => {
        const titleId = 'chart-unit-' + unit.id;
        return (
          <li key={unit.id}>
            <section
              className="organization-chart-unit"
              aria-labelledby={titleId}
            >
              <div
                className="organization-chart-node"
                data-unit-type={unit.type}
              >
                <header className="organization-chart-heading">
                  <div>
                    <span className="organization-chart-type">
                      {unitTypeLabels[unit.type]}
                    </span>
                    <h3 id={titleId}>{unit.name}</h3>
                  </div>
                  {unit.status === 'INACTIVE' && (
                    <span className="directory-status">Ngừng hoạt động</span>
                  )}
                </header>
                {unit.members.length > 0 ? (
                  <ul
                    className="organization-chart-people"
                    aria-label="Nhân viên của đơn vị"
                  >
                    {unit.members.map((member) => (
                      <li
                        key={member.employeeId}
                        className="organization-chart-person"
                      >
                        <strong>{member.fullName}</strong>
                        <ul className="organization-chart-positions">
                          {member.assignments.map((assignment) => (
                            <li key={assignment.id}>
                              {assignment.position.name}
                              {assignment.type === 'CONCURRENT' && (
                                <span className="organization-chart-assignment">
                                  Kiêm nhiệm
                                </span>
                              )}
                              {assignment.type === 'TEMPORARY' && (
                                <span className="organization-chart-assignment">
                                  Tạm quyền
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted organization-chart-empty">
                    Chưa có nhân viên được phân công trực tiếp.
                  </p>
                )}
              </div>
              {unit.children.length > 0 && <UnitTree units={unit.children} />}
            </section>
          </li>
        );
      })}
    </ul>
  );
}

export function OrganizationChart({
  units,
  busy,
  error,
  onReload,
}: {
  units?: OrganizationChartUnit[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
}) {
  return (
    <section
      className="card organization-panel"
      aria-labelledby="chart-title"
      aria-busy={busy}
    >
      <div className="directory-toolbar">
        <h2 id="chart-title">Sơ đồ nhân sự</h2>
        {error?.status !== 403 && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void onReload()}
          >
            Tải lại
          </button>
        )}
      </div>
      <Feedback error={error} />
      {busy && <p role="status">Đang tải sơ đồ nhân sự…</p>}
      {units?.length === 0 && <p>Chưa có đơn vị tổ chức.</p>}
      {units && units.length > 0 && (
        <>
          <p className="muted organization-chart-note">
            Đường nối thể hiện quan hệ cha–con. Mỗi nút hiển thị nhân viên được
            phân công trực tiếp vào đơn vị đó.
          </p>
          <UnitTree units={units} />
        </>
      )}
    </section>
  );
}
