export type LinkType = 'FS' | 'SS';

export interface PredecessorLink {
  uid: number;
  type: LinkType;
  lag: number;
}

export interface ProjectMeta {
  projectName: string;
  source: string;
  periodStart: string;
  periodFinish: string;
  totalTasks: number;
  budgetTotal: number;
  factTotal: number;
  disclaimer: string;
  generated: string;
  budgetNote: string;
}

export interface PassportInfo {
  projectName: string;
  customer: string;
  source: string;
  periodStart: string;
  periodFinish: string;
  currentStage: string;
  budgetNote: string;
  objectType?: string;
  floors?: number;
  areaSqm?: number;
  description?: string;
}

export interface PffRow {
  id: string;
  param: string;
  plan: string;
  forecast: string;
  priority: 'Критический' | 'Высокий' | 'Средний' | 'Низкий';
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  hourlyRate: number;
  loadPercent: number;
  baseLoadPercent?: number;
}

export interface Contractor {
  id: string;
  name: string;
  role: string;
}

export interface Task {
  uid: number;
  pid: number | null;
  level: number;
  name: string;
  start: string;
  finish: string;
  factStart?: string;
  factFinish?: string;
  durationDays: number;
  progress: number;
  summary: boolean;
  milestone: boolean;
  critical: boolean;
  contractorId: string;
  responsibleId: string;
  budget: number;
  fact: number;
  path: string;
  preds?: PredecessorLink[];
  estimateLineId?: string;
}

export interface RawProjectData {
  meta: ProjectMeta;
  team: TeamMember[];
  contractors: Contractor[];
  tasks: Task[];
}

export type TaskStatus = 'completed' | 'overdue' | 'in_progress' | 'planned';

export type ModuleId =
  | 'director'
  | 'portfolio'
  | 'intake'
  | 'daily_report'
  | 'daily_journal'
  | 'dashboard'
  | 'gantt'
  | 'tasks'
  | 'team'
  | 'contractors'
  | 'cumulative'
  | 'finances'
  | 'risks'
  | 'passport'
  | 'assessment'
  | 'specs'
  | 'methodology'
  | 'ai';

export type FontScale = 'sm' | 'md' | 'lg';

export type ProjectSourceType =
  | 'template_hospital'
  | 'empty'
  | 'json'
  | 'documents'
  | 'ai_generated'
  | 'boq_ai';

export type ProjectObjectType =
  | 'Медицина'
  | 'Жилищное строительство'
  | 'Производство'
  | 'Инфраструктура';

export interface ProjectRegistryItem {
  id: string;
  name: string;
  objectType?: ProjectObjectType | string;
  sourceType: ProjectSourceType;
  templateBudgetScale?: number;
  templateDateShiftDays?: number;
  createdAt: string;
}

export interface ProjectPortfolioRiskSummary {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  area: RiskArea;
  status: RiskStatus;
  probability: number;
  impact: number;
  score: number;
}

export interface ProjectOverdueSample {
  uid: number;
  path: string;
  name: string;
  finish: string;
  lateDays: number;
  budget: number;
}

export interface ProjectSummarySnapshot {
  id: string;
  name: string;
  customer: string;
  objectType?: ProjectObjectType | string;
  generalContractorName?: string;
  contractorNames?: string[];
  sourceType: ProjectSourceType;
  periodStart: string;
  periodFinish: string;
  totalTasks: number;
  progress: number;
  planBudget: number;
  factBudget: number;
  overdueCount: number;
  overdueDaysTotal: number;
  maxOverdueDays: number;
  overdueTaskSamples: ProjectOverdueSample[];
  criticalRisksCount: number;
  currentGateCode: StageGate['code'];
  currentGateName: string;
  gates: StageGate[];
  topRisks: ProjectPortfolioRiskSummary[];
  estimateLinesCount: number;
  forecastCoefficient?: number;
}

export interface ScheduleConflict {
  id: string;
  taskUid: number;
  taskName: string;
  taskPath: string;
  predUid: number;
  predName: string;
  predPath: string;
  type: LinkType;
  violationDays: number;
  taskStart: string;
  predDate: string;
  userTriggered?: boolean;
}

export interface AttentionItem {
  id: string;
  category: 'overdue' | 'conflict' | 'overload' | 'overbudget';
  severity: 'critical' | 'warning';
  title: string;
  subtitle: string;
  metric: string;
  taskUid?: number;
  personId?: string;
}

export type RiskStatus = 'Открыт' | 'В работе' | 'Мониторинг' | 'Минимизирован';
export type RiskArea =
  | 'Сроки и график'
  | 'Геотехника и конструктив'
  | 'Инженерные системы'
  | 'Оборудование и поставки'
  | 'Бюджет и смета'
  | 'Документация и ГГЭ'
  | 'Подрядчики и ресурсы'
  | 'Безопасность и регуляторика';

export interface RiskItem {
  id: string;
  title: string;
  description: string;
  area: RiskArea;
  status: RiskStatus;
  probability: 1 | 2 | 3 | 4 | 5;
  impact: 1 | 2 | 3 | 4 | 5;
  responsePlan: string;
  triggers: string;
  ownerId: string;
  linkedTaskUid?: number;
}

export interface StageGate {
  code: 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6';
  name: string;
  status: 'Прошел' | 'В процессе' | 'Ожидается';
  planDate: string;
  factDate?: string;
  criteria: string;
}

export interface EstimateLine {
  id: string;
  code: string;
  chapter: string;
  name: string;
  plannedBudget?: number;
}

export type CumulativeSectionId =
  | 'pir'
  | 'prep'
  | 'main'
  | 'pak'
  | 'networks'
  | 'blag';

export interface CumulativeEstimateItem {
  id: string;
  sectionId: CumulativeSectionId;
  sectionTitle: string;
  cbsCode: string;
  name: string;
  unit: string;
  quantity: number;
  unitPriceNoVat: number;
  costNoVat: number;
  vatAmount: number;
  costWithVat: number;
  contractorId: string;
  baseCumulativeFact: number;
  monthlyFacts: Record<string, number>;
  autoMonthlyFacts?: Record<string, number>;
  manualMonthlyMonths?: Record<string, boolean>;
  linkedTaskUids: number[];
}

export interface MaterialItem {
  name: string;
  unit: string;
  plannedQty: number;
  deliveredQty: number;
}

export interface ConstructionSpecItem {
  id: string;
  category: 'Монолит' | 'Кладка' | 'Кровля' | 'Фасады и окна' | 'Отделка' | 'Инженерные сети';
  materialName: string;
  workName: string;
  unit: 'м³' | 'м²' | 'т' | 'п.м.' | 'шт.';
  plannedVolume: number;
  completedVolume: number;
  linkedTaskUid: number;
  linkedTaskKeyword: string;
  materials: MaterialItem[];
}

export interface DeliveryLogEntry {
  id: string;
  date: string;
  specId: string;
  materialName: string;
  quantity: number;
  unit: string;
  linkedTaskUid: number;
  note?: string;
}

export interface TaskMonthlyPoint {
  month: string;
  label: string;
  planMonthly: number;
  factMonthly: number;
}

export interface MonthlyCashflowPoint {
  month: string;
  label: string;
  planMonthly: number;
  factMonthly: number;
  planCumulative: number;
  factCumulative: number;
}

export interface HealthDimension {
  key: 'schedule' | 'budget' | 'risks' | 'team' | 'docs';
  label: string;
  score: number;
  status: 'Норма' | 'Внимание' | 'Критично';
  summary: string;
  formulaText: string;
  formulaValues: Array<{ label: string; value: string }>;
  recommendations: string[];
  targetModule: ModuleId;
}

export interface MethodologyGuide {
  title: string;
  subtitle: string;
  steps: string[];
  hospitalExample: string;
  articleId?: string;
}

export interface MethodologyArticle {
  id: string;
  title: string;
  category: string;
  targetModule: ModuleId;
  targetModuleLabel: string;
  readMinutes: number;
  summary: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
  }>;
  formulas?: Array<{
    metric: string;
    formula: string;
    meaning: string;
  }>;
  inSystem: string[];
}

export type WeatherPrecipitation =
  | 'Без осадков'
  | 'Небольшой снег'
  | 'Снегопад'
  | 'Дождь'
  | 'Сильный ветер';

export interface DailyReportEquipment {
  id: string;
  name: string;
  count: number;
}

export interface DailyReportWorkRow {
  id: string;
  taskUid: number;
  specId?: string;
  blockName: string;
  workName: string;
  unit: string;
  totalVolume: number;
  completedBefore: number;
  dailyVolume: number;
}

export interface DailySiteReport {
  id: string;
  date: string;
  siteName: string;
  foremanId: string;
  foremanName: string;
  weather: {
    tempDay: number;
    tempNight: number;
    precipitation: WeatherPrecipitation;
  };
  headcount: {
    itr: number;
    workers: number;
    drivers: number;
    shifts: number;
  };
  equipment: DailyReportEquipment[];
  subcontractors: string[];
  works: DailyReportWorkRow[];
  comment?: string;
  submittedAt: string;
}

export interface DailyReportDraft {
  date: string;
  siteName: string;
  weather: {
    tempDay: number;
    tempNight: number;
    precipitation: WeatherPrecipitation;
  };
  headcount: {
    itr: number;
    workers: number;
    drivers: number;
    shifts: number;
  };
  equipment: DailyReportEquipment[];
  subcontractors: string[];
  works: DailyReportWorkRow[];
  comment: string;
}

