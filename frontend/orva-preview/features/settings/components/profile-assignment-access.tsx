import { TbShieldCheck } from "react-icons/tb";

export type ProfileAssignmentAccess = {
  assignmentId: string;
  unit: { id: string; name: string };
  roles: Array<{
    grantId: string;
    code: string;
    name: string;
    description: string | null;
    scopeType: "GLOBAL" | "ORGANIZATIONAL_UNIT";
    validFrom: string;
    validUntil: string | null;
    permissions: Array<{ code: string; name: string }>;
  }>;
};

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const assignmentActions = [
  "Xem mẫu biểu áp dụng cho phân công",
  "Tạo mẫu và sửa mẫu nháp trong phạm vi được phép",
  "Xem đơn của phân công",
];

export function ProfileAccessDetails({
  access,
  current,
}: {
  access: ProfileAssignmentAccess;
  current: boolean;
}) {
  const permissions = new Set(
    access.roles.flatMap((role) => role.permissions.map(({ code }) => code)),
  );
  return (
    <details className="profile-access" open={current}>
      <summary>
        <span className="profile-access-label">
          <TbShieldCheck size={18} aria-hidden="true" /> Vai trò và quyền
        </span>
        <span className="profile-access-count">
          {access.roles.length} lần cấp · {permissions.size} quyền qua vai trò
        </span>
      </summary>
      <div className="profile-access-content">
        {access.roles.length ? (
          <div className="profile-access-roles">
            {access.roles.map((role) => (
              <section
                className="profile-access-role"
                key={role.grantId}
                aria-label={role.name}
              >
                <div className="profile-access-role-header">
                  <div>
                    <h3>{role.name}</h3>
                    <code>{role.code}</code>
                  </div>
                  <span className="tag">
                    {role.scopeType === "GLOBAL"
                      ? "Toàn tổ chức"
                      : "Theo đơn vị"}
                  </span>
                </div>
                {role.description && (
                  <p className="account-helper">{role.description}</p>
                )}
                <dl className="profile-access-facts">
                  <div>
                    <dt>Phạm vi cấp</dt>
                    <dd>
                      {role.scopeType === "GLOBAL"
                        ? "Toàn tổ chức"
                        : `${access.unit.name} và các đơn vị trực thuộc`}
                    </dd>
                  </div>
                  <div>
                    <dt>Hiệu lực từ</dt>
                    <dd>
                      <time dateTime={role.validFrom}>
                        {dateFormat.format(new Date(role.validFrom))}
                      </time>
                    </dd>
                  </div>
                  <div>
                    <dt>Hết hiệu lực</dt>
                    <dd>
                      {role.validUntil ? (
                        <time dateTime={role.validUntil}>
                          {dateFormat.format(new Date(role.validUntil))}
                        </time>
                      ) : (
                        "Không đặt ngày kết thúc"
                      )}
                    </dd>
                  </div>
                </dl>
                {role.permissions.length ? (
                  <ul
                    className="profile-access-permissions"
                    aria-label={`Quyền của ${role.name}`}
                  >
                    {role.permissions.map(({ code, name }) => (
                      <li key={code}>
                        <span>{name}</span>
                        <code>{code}</code>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="account-helper">
                    Vai trò này chưa có quyền trong danh mục.
                  </p>
                )}
              </section>
            ))}
          </div>
        ) : (
          <p className="account-helper">
            Phân công này chưa có vai trò đang hiệu lực.
          </p>
        )}
        <div className="profile-access-default">
          <h3>Thao tác có sẵn theo phân công</h3>
          <ul>
            {assignmentActions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
