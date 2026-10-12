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
};
export type Assignment = {
  id: string;
  unitId: string;
  unitName: string;
  positionName: string;
  isPrimary: boolean;
};
export type Session = { actor: Actor; assignments: Assignment[]; mustChangePassword?: boolean };
