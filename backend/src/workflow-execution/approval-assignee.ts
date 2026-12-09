import type { Prisma } from '../generated/prisma/client';

export const approvalAssigneeSelect = {
  user: { select: { fullName: true } },
  position: { select: { name: true } },
  organizationalUnit: { select: { name: true } },
} satisfies Prisma.EmployeeAssignmentSelect;

export function formatApprovalAssignee(
  assignee: Prisma.EmployeeAssignmentGetPayload<{
    select: typeof approvalAssigneeSelect;
  }>,
) {
  return {
    assigneeName: assignee.user.fullName,
    assigneePositionName: assignee.position.name,
    assigneeUnitName: assignee.organizationalUnit.name,
  };
}
