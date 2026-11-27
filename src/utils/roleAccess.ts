import type { RoleId } from '../types/auth';
import type { ModuleId } from '../types/project';

export const ROLE_HOME_MODULE: Record<RoleId, ModuleId> = {
  director: 'director',
  pm: 'dashboard',
  manager: 'dashboard',
  estimator: 'cumulative',
  bureau: 'intake',
  foreman: 'daily_report',
  admin: 'portfolio',
};

const ALL_MODULES: ModuleId[] = [
  'director',
  'portfolio',
  'intake',
  'daily_journal',
  'dashboard',
  'gantt',
  'tasks',
  'team',
  'contractors',
  'cumulative',
  'finances',
  'risks',
  'passport',
  'assessment',
  'specs',
  'ai',
  'methodology',
];

const ROLE_ALLOWED_LIST: Record<RoleId, ModuleId[]> = {
  director: ['director', 'portfolio', 'methodology'],
  pm: ALL_MODULES,
  manager: [
    'dashboard',
    'daily_journal',
    'gantt',
    'tasks',
    'team',
    'contractors',
    'specs',
    'risks',
    'ai',
    'finances',
    'cumulative',
  ],
  estimator: ['cumulative', 'finances', 'tasks', 'gantt'],
  bureau: ['intake', 'portfolio', 'methodology'],
  foreman: ['daily_report', 'daily_journal', 'gantt', 'tasks'],
  admin: [
    'portfolio',
    'intake',
    'daily_journal',
    'director',
    'dashboard',
    'gantt',
    'tasks',
    'team',
    'contractors',
    'cumulative',
    'finances',
    'risks',
    'passport',
    'assessment',
    'specs',
    'ai',
    'methodology',
  ],
};

export function getAllowedModulesForRole(role: RoleId): Set<ModuleId> {
  return new Set<ModuleId>(ROLE_ALLOWED_LIST[role] ?? ['portfolio']);
}

export function getHomeModuleForRole(role: RoleId): ModuleId {
  return ROLE_HOME_MODULE[role] ?? 'portfolio';
}

export const MODULE_LABELS: Record<ModuleId, string> = {
  director: 'Дашборд директора',
  portfolio: 'Все проекты',
  intake: 'Загрузка данных',
  daily_report: 'Ежедневный отчёт',
  daily_journal: 'Факт работ за период',
  dashboard: 'Дашборд',
  gantt: 'Диаграмма Ганта',
  tasks: 'Задачник (WBS)',
  team: 'Команда',
  contractors: 'Подрядчики',
  cumulative: 'Накопительная ведомость',
  finances: 'Финансы',
  risks: 'Риски (5×5)',
  passport: 'Паспорт проекта',
  assessment: 'Оценка проекта',
  specs: 'Стройспецифика',
  ai: 'AI-консультант',
  methodology: 'Методология',
};
