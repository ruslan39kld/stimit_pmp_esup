export type RoleId =
  | 'director'
  | 'pm'
  | 'manager'
  | 'estimator'
  | 'bureau'
  | 'foreman'
  | 'admin';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  password: string;
  role: RoleId;
  title: string;
}

export interface RolePermissions {
  canViewAllModules: boolean;
  canEditSchedule: boolean;
  canEditTasks: boolean;
  canEditLinks: boolean;
  canEditSpecs: boolean;
  canEditTeamAssignments: boolean;
  canEditEstimate: boolean;
  canEditFinances: boolean;
  canEditRisks: boolean;
  canEditPassport: boolean;
  canManageDirectories: boolean;
  canManageUsers: boolean;
  canCreateProjects: boolean;
  canDeleteProjects: boolean;
  canApplyRecommendations: boolean;
  canSubmitDailyReport: boolean;
  canEditForecast: boolean;
}

export interface RoleDefinition {
  id: RoleId;
  label: string;
  shortDesc: string;
  permissionsSummary: string;
  visibleSections: string[];
  editableActions: string[];
  restrictedActions: string[];
  workScenarios: string[];
  demoEmail: string;
  demoPassword: string;
}
