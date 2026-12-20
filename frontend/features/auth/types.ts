export type Actor = {
  userId: string;
  employeeCode?: string;
  assignmentId: string;
  fullName: string;
  email: string;
  unitId: string;
  unitName: string;
  positionName: string;
  permissions: Record<string, string[]>;
  roles: string[];
  hasDelegatedTasks?:boolean;
};
export type Assignment = {
  id: string;
  type?: 'OFFICIAL' | 'CONCURRENT' | 'TEMPORARY';
  unitId: string;
  unitName: string;
  positionName: string;
  isPrimary: boolean;
};
export type Session = { actor: Actor; assignments: Assignment[]; mustChangePassword?: boolean };
