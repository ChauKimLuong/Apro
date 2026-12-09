export type Actor = {
  userId: string;
  assignmentId: string;
  fullName: string;
  email: string;
  unitId: string;
  unitName: string;
  positionName: string;
  permissions: Record<string, string[]>;
  roles: string[];
  roleNames?: Record<string, string>;
};
export type Assignment = {
  id: string;
  unitId: string;
  unitName: string;
  positionName: string;
  isPrimary: boolean;
};
export type ProfileAssignment = Assignment & {
  type: 'OFFICIAL' | 'CONCURRENT' | 'TEMPORARY';
  startedAt: string;
  endedAt: string | null;
  managerName: string | null;
  canAct: boolean;
};

export type Session = {
  actor: Actor;
  assignments: Assignment[];
  profileAssignments?: ProfileAssignment[];
  mustChangePassword?: boolean;
};
