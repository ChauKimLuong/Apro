"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { TbBriefcase, TbCheck, TbLock, TbUser } from "react-icons/tb";
import AssignmentSwitcher from "@/components/layout/assignment-switcher";
import { Avatar, ErrorBox, PageHeader } from "@/components/shared";
import { useSession } from "@/features/auth/hooks/use-session";
import type { Assignment, ProfileAssignment } from "@/features/auth/types";
import { api } from "@/lib/api/client";
import {
  ProfileAccessDetails,
  type ProfileAssignmentAccess,
} from "./profile-assignment-access";
import "@/components/shared/directory-page.css";
import "./settings.css";

const typeLabels = {
  OFFICIAL: "Chính thức",
  CONCURRENT: "Kiêm nhiệm",
  TEMPORARY: "Tạm thời",
};

const displayDate = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

export function Profile() {
  const { actor, session } = useSession();
  const [switching, setSwitching] = useState(false);
  const [access, setAccess] = useState<ProfileAssignmentAccess[]>();
  const [accessError, setAccessError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const switchButton = useRef<HTMLButtonElement>(null);
  const assignments: Array<Assignment & Partial<ProfileAssignment>> =
    session?.profileAssignments ?? session?.assignments ?? [];
  const hasActionableAssignment = Boolean(session?.assignments.length);
  const accessByAssignment = new Map(
    access?.map((item) => [item.assignmentId, item]),
  );
  const currentRoles = accessByAssignment.get(actor.assignmentId)?.roles;
  const activeRoleNames = currentRoles
    ? new Map(currentRoles.map(({ code, name }) => [code, name]))
    : new Map(
        actor.roles.map((role) => [role, actor.roleNames?.[role] ?? role]),
      );

  useEffect(() => {
    if (!hasActionableAssignment) return;
    const controller = new AbortController();
    void api<{ data: ProfileAssignmentAccess[] }>(
      "profile/access",
      "GET",
      undefined,
      { signal: controller.signal },
    ).then(
      ({ data }) => {
        if (!controller.signal.aborted) setAccess(data);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setAccessError(
            error instanceof Error
              ? error.message
              : "Không tải được vai trò và quyền.",
          );
        }
      },
    );
    return () => controller.abort();
  }, [actor.userId, hasActionableAssignment, attempt]);

  return (
    <section
      className="directory-page account-profile"
      aria-label="Thông tin cá nhân"
    >
      <PageHeader
        title="Thông tin cá nhân"
        actions={
          <Link href="/settings" className="button">
            <TbLock size={17} aria-hidden="true" /> Đổi mật khẩu
          </Link>
        }
      />
      <div className="account-profile-sheet panel cloud-surface">
        <div className="profile-overview">
          <div className="account-identity">
            <Avatar name={actor.fullName} />
            <div>
              <h2>{actor.fullName}</h2>
              <p>{actor.email}</p>
            </div>
          </div>
          <section
            className="profile-information"
            aria-labelledby="profile-title"
          >
            <div className="account-section-heading">
              <span className="account-section-icon">
                <TbUser size={20} aria-hidden="true" />
              </span>
              <h2 id="profile-title">Thông tin tài khoản</h2>
            </div>
            <dl className="account-profile-facts">
              <div>
                <dt>Họ và tên</dt>
                <dd>{actor.fullName}</dd>
              </div>
              <div>
                <dt>Email công việc</dt>
                <dd>{actor.email}</dd>
              </div>
              <div>
                <dt>Đơn vị đang thao tác</dt>
                <dd>{actor.unitName || "Chưa có phân công"}</dd>
              </div>
              <div>
                <dt>Chức danh</dt>
                <dd>{actor.positionName}</dd>
              </div>
              <div>
                <dt>Vai trò hiện tại</dt>
                <dd className="tag-wrap">
                  {activeRoleNames.size
                    ? [...activeRoleNames].map(([role, name]) => (
                        <span className="tag" key={role}>
                          {name}
                        </span>
                      ))
                    : "Chưa được cấp vai trò"}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="profile-details-grid">
          <section
            className="account-panel"
            aria-labelledby="assignments-title"
          >
            <div className="profile-assignment-toolbar">
              <div className="account-section-heading">
                <span className="account-section-icon">
                  <TbBriefcase size={20} aria-hidden="true" />
                </span>
                <h2 id="assignments-title">Phân công của tôi</h2>
              </div>
              {(session?.assignments.length ?? 0) > 1 && (
                <button
                  ref={switchButton}
                  className="button"
                  type="button"
                  onClick={() => setSwitching(true)}
                >
                  Chuyển phân công
                </button>
              )}
            </div>
            {hasActionableAssignment && !access && !accessError && (
              <p className="account-helper" role="status">
                Đang tải vai trò và quyền của các phân công…
              </p>
            )}
            {accessError && (
              <div className="profile-access-error">
                <ErrorBox message={accessError} />
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setAccessError("");
                    setAttempt((value) => value + 1);
                  }}
                >
                  Tải lại quyền
                </button>
              </div>
            )}
            {assignments.length > 0 ? (
              <ul className="profile-assignments">
                {assignments.map((assignment) => {
                  const details = accessByAssignment.get(assignment.id);
                  const current = assignment.id === actor.assignmentId;
                  return (
                    <li key={assignment.id} data-current={current}>
                      <div className="profile-assignment-heading">
                        <span className="profile-assignment-icon">
                          <TbBriefcase size={19} aria-hidden="true" />
                        </span>
                        <div>
                          <strong>{assignment.positionName}</strong>
                          <span>{assignment.unitName}</span>
                          <small>
                            {[
                              assignment.isPrimary && "Phân công chính",
                              assignment.type && typeLabels[assignment.type],
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          {assignment.startedAt && (
                            <small>
                              Bắt đầu{" "}
                              <time dateTime={assignment.startedAt}>
                                {displayDate.format(
                                  new Date(assignment.startedAt),
                                )}
                              </time>
                              {assignment.endedAt && (
                                <>
                                  {" "}
                                  · Kết thúc{" "}
                                  <time dateTime={assignment.endedAt}>
                                    {displayDate.format(
                                      new Date(assignment.endedAt),
                                    )}
                                  </time>
                                </>
                              )}
                            </small>
                          )}
                          {assignment.managerName && (
                            <small>
                              Quản lý trực tiếp · {assignment.managerName}
                            </small>
                          )}
                          {assignment.canAct === false && (
                            <small>Chưa thể thao tác với phân công này</small>
                          )}
                        </div>
                        {current && (
                          <span className="profile-current">
                            <TbCheck size={14} aria-hidden="true" /> Đang sử
                            dụng
                          </span>
                        )}
                      </div>
                      {details && (
                        <ProfileAccessDetails
                          access={details}
                          current={current}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="account-helper">
                Bạn chưa có phân công đang hiệu lực.
              </p>
            )}
          </section>
        </div>
        <p className="account-helper profile-note">
          Liên hệ quản trị viên khi cần cập nhật họ tên, email hoặc thông tin
          phân công.
        </p>
      </div>
      {switching && (
        <AssignmentSwitcher
          onClose={() => {
            setSwitching(false);
            switchButton.current?.focus();
          }}
        />
      )}
    </section>
  );
}
