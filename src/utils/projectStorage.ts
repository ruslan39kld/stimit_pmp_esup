import {
  ESTIMATE_LINES,
  INITIAL_CONSTRUCTION_SPECS,
  INITIAL_DELIVERIES,
  INITIAL_PASSPORT_INFO,
  INITIAL_PFF_ROWS,
  INITIAL_RISKS,
  INITIAL_STAGE_GATES,
} from '../data/staticData';
import {
  buildHospitalCumulativeEstimate,
} from '../data/cumulativeEstimateData';
import { buildInitialDailyReports } from '../data/dailyReportsSeed';
import type {
  ConstructionSpecItem,
  Contractor,
  CumulativeEstimateItem,
  DailySiteReport,
  DeliveryLogEntry,
  EstimateLine,
  PassportInfo,
  PffRow,
  PredecessorLink,
  ProjectMeta,
  ProjectOverdueSample,
  ProjectPortfolioRiskSummary,
  ProjectRegistryItem,
  ProjectSourceType,
  ProjectSummarySnapshot,
  RawProjectData,
  RiskItem,
  StageGate,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  addDaysIso,
  applyTemplateTransforms,
  diffDaysIso,
  formatCompactRub,
  recalculateSummaries,
  sanitizeResidentialText,
  verifyAndRepairScheduleIntegrity,
} from './projectEngine';
import { normalizeProjectObjectType } from './projectGenerator';

export const PORTFOLIO_INDEX_KEY = 'pmp_esup_portfolio_index_v1';
export const ACTIVE_PROJECT_KEY = 'pmp_esup_active_project_v1';
export const LEGACY_STATE_KEY = 'pmp_esup_state_v1';

export function getProjectStorageKey(projectId: string): string {
  return `pmp_esup_project_${projectId}`;
}

/**
 * Public Demo Mode: actively wipe any old localStorage keys from previous builds
 * and keep all visitor edits strictly in session memory.
 */
export function clearLegacyDemoStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('pmp_esup_') || k.startsWith('projectpro_'))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage access issues
  }
}

clearLegacyDemoStorage();

let memoryRegistry: ProjectRegistryItem[] | null = null;
let memoryActiveProjectId: string | null = null;
const memoryProjectRecords = new Map<string, PersistedProjectRecord>();

export function resetAllSessionDemoStorage(): void {
  memoryRegistry = null;
  memoryActiveProjectId = null;
  memoryProjectRecords.clear();
  clearLegacyDemoStorage();
}

export interface TaskPatch {
  name?: string;
  start?: string;
  finish?: string;
  factStart?: string;
  factFinish?: string;
  durationDays?: number;
  progress?: number;
  fact?: number;
  budget?: number;
  responsibleId?: string;
  contractorId?: string;
  estimateLineId?: string;
  milestone?: boolean;
  preds?: PredecessorLink[];
}

export interface PersistedProjectRecord {
  id: string;
  name: string;
  sourceType: ProjectSourceType;
  templateBudgetScale?: number;
  templateDateShiftDays?: number;
  customRawData?: RawProjectData;
  taskOverrides: Record<number, TaskPatch>;
  addedTasks: Task[];
  deletedTaskUids: number[];
  customTeam: TeamMember[];
  customContractors: Contractor[];
  risks?: RiskItem[];
  passport?: PassportInfo;
  pffRows?: PffRow[];
  gates?: StageGate[];
  estimateLines?: EstimateLine[];
  cumulativeItems?: CumulativeEstimateItem[];
  customSpecs?: ConstructionSpecItem[];
  specsVolumes?: Record<string, number>;
  specsPlannedVolumes?: Record<string, number>;
  specsDeliveries?: DeliveryLogEntry[];
  dailyReports?: DailySiteReport[];
  userModifiedUids?: number[];
  forecastCoefficient?: number;
  summarySnapshot?: ProjectSummarySnapshot;
}

export function clampForecastCoefficient(val: number): number {
  if (!Number.isFinite(val)) return 0.9;
  return Math.round(Math.min(1, Math.max(0.5, val)) * 100) / 100;
}

export function getDefaultForecastCoefficient(projectId: string): number {
  if (projectId === DEFAULT_HOSPITAL_PROJECT_ID) return 0.92;
  if (projectId === DEFAULT_ZHK_PROJECT_ID) return 0.88;
  return 0.9;
}

export const DEFAULT_HOSPITAL_PROJECT_ID = 'hospital-balashikha';
export const DEFAULT_ZHK_PROJECT_ID = 'zhk-severny-demo';

function buildZhkInitialGates(): StageGate[] {
  return INITIAL_STAGE_GATES.map((g, idx) => {
    const shiftedPlan = addDaysIso(g.planDate, 90);
    const cleanName = sanitizeResidentialText(g.name);
    const cleanCriteria = sanitizeResidentialText(g.criteria);
    if (idx === 0 || idx === 1 || idx === 2) {
      return {
        ...g,
        name: cleanName,
        criteria: cleanCriteria,
        status: 'Прошел',
        planDate: shiftedPlan,
        factDate: g.factDate ? addDaysIso(g.factDate, 90) : shiftedPlan,
      };
    }
    if (idx === 3) {
      return {
        ...g,
        name: 'Монолит жилых корпусов и инженерный контур',
        criteria: cleanCriteria,
        status: 'В процессе',
        planDate: shiftedPlan,
        factDate: undefined,
      };
    }
    return {
      ...g,
      name: cleanName,
      criteria: cleanCriteria,
      status: 'Ожидается',
      planDate: shiftedPlan,
      factDate: undefined,
    };
  });
}

function buildZhkInitialRisks(): RiskItem[] {
  return INITIAL_RISKS.slice(0, 12).map((r, idx) => {
    if (idx === 0) {
      return {
        ...r,
        title: 'Задержка поставки лифтового оборудования и фасадов для корпусов 1–3',
        description:
          'Сдвиг производственных слотов по высокоскоростным лифтам и витражным конструкциям ЖК «Северный квартал» (демо).',
        responsePlan: sanitizeResidentialText(r.responsePlan),
        triggers: sanitizeResidentialText(r.triggers),
        probability: 4,
        impact: 5,
      };
    }
    if (idx === 1) {
      return {
        ...r,
        title: 'Корректировка квартирографии и инженерии РД на верхних этажах',
        description: sanitizeResidentialText(r.description),
        responsePlan: sanitizeResidentialText(r.responsePlan),
        triggers: sanitizeResidentialText(r.triggers),
        probability: 4,
        impact: 4,
      };
    }
    return {
      ...r,
      title: sanitizeResidentialText(r.title),
      description: sanitizeResidentialText(r.description),
      responsePlan: sanitizeResidentialText(r.responsePlan),
      triggers: sanitizeResidentialText(r.triggers),
    };
  });
}

export function getDefaultRegistry(): ProjectRegistryItem[] {
  return [
    {
      id: DEFAULT_HOSPITAL_PROJECT_ID,
      name: INITIAL_PASSPORT_INFO.projectName,
      objectType: 'Медицина',
      sourceType: 'template_hospital',
      templateBudgetScale: 1,
      templateDateShiftDays: 0,
      createdAt: '2024-01-10T09:00:00Z',
    },
    {
      id: DEFAULT_ZHK_PROJECT_ID,
      name: 'ЖК «Северный квартал» (демо)',
      objectType: 'Жилищное строительство',
      sourceType: 'template_hospital',
      templateBudgetScale: 0.62,
      templateDateShiftDays: 90,
      createdAt: '2024-04-15T09:00:00Z',
    },
  ];
}

function sanitizeDemoName(str?: string): string | undefined {
  if (!str) return str;
  if (/балаших|\[мг\]/i.test(str)) return INITIAL_PASSPORT_INFO.projectName;
  if (str === 'ЖК Северный (демо)') return 'ЖК «Северный квартал» (демо)';
  if (str === 'ГК СеверДевелопмент (демо)') return 'ГК «Север-ДемоСтрой» (демо)';
  return str;
}

export function readPortfolioRegistry(): ProjectRegistryItem[] {
  if (memoryRegistry && memoryRegistry.length > 0) {
    return memoryRegistry.map((item) => ({
      ...item,
      name: sanitizeDemoName(item.name) || item.name,
    }));
  }
  const seeded = getDefaultRegistry();
  memoryRegistry = seeded;
  return seeded;
}

export function savePortfolioRegistry(items: ProjectRegistryItem[]): void {
  memoryRegistry = items.map((i) => ({ ...i }));
}

export function readActiveProjectId(registry: ProjectRegistryItem[]): string {
  if (memoryActiveProjectId && registry.some((r) => r.id === memoryActiveProjectId)) {
    return memoryActiveProjectId;
  }
  return registry[0]?.id || DEFAULT_HOSPITAL_PROJECT_ID;
}

export function saveActiveProjectId(projectId: string): void {
  memoryActiveProjectId = projectId;
}

export function readProjectRecord(projectId: string): PersistedProjectRecord | null {
  return memoryProjectRecords.get(projectId) ?? null;
}

export function writeProjectRecord(record: PersistedProjectRecord): void {
  memoryProjectRecords.set(record.id, record);
}

export function removeProjectRecord(projectId: string): void {
  memoryProjectRecords.delete(projectId);
}

export function serializePreds(preds?: PredecessorLink[]): string {
  if (!preds || preds.length === 0) return '';
  return preds.map((p) => `${p.uid}:${p.type}:${p.lag || 0}`).join('|');
}

export function computeCurrentGate(gates: StageGate[]): {
  code: StageGate['code'];
  name: string;
} {
  const inProgress = gates.find((g) => g.status === 'В процессе');
  if (inProgress) return { code: inProgress.code, name: inProgress.name };
  const passed = [...gates].reverse().find((g) => g.status === 'Прошел');
  if (passed) return { code: passed.code, name: passed.name };
  const first = gates[0] || { code: 'G1' as const, name: 'Инициация и ИРД' };
  return { code: first.code, name: first.name };
}

export function computeProjectSummarySnapshot(args: {
  id: string;
  name: string;
  objectType?: string;
  sourceType: ProjectSourceType;
  tasks: Task[];
  contractors?: Contractor[];
  passport: PassportInfo;
  risks: RiskItem[];
  gates: StageGate[];
  estimateLines: EstimateLine[];
  forecastCoefficient?: number;
}): ProjectSummarySnapshot {
  const leaves = args.tasks.filter((t) => !t.summary);
  const root = args.tasks.find((t) => t.level === 0);
  let planBudget = 0;
  let factBudget = 0;
  let overdueCount = 0;
  let overdueDaysTotal = 0;
  let maxOverdueDays = 0;
  const overdueList: ProjectOverdueSample[] = [];

  for (const t of leaves) {
    planBudget += t.budget;
    factBudget += t.fact;
    if (t.finish < REPORT_DATE && t.progress < 100) {
      overdueCount++;
      const lateDays = Math.max(1, diffDaysIso(t.finish, REPORT_DATE));
      overdueDaysTotal += lateDays;
      if (lateDays > maxOverdueDays) maxOverdueDays = lateDays;
      overdueList.push({
        uid: t.uid,
        path: t.path,
        name: t.name,
        finish: t.finish,
        lateDays,
        budget: t.budget,
      });
    }
  }

  overdueList.sort((a, b) => b.lateDays - a.lateDays || b.budget - a.budget);

  const activeRedRisks = args.risks.filter(
    (r) => r.probability * r.impact >= 15 && r.status !== 'Минимизирован'
  );
  const currentGate = computeCurrentGate(args.gates);

  const topRisks: ProjectPortfolioRiskSummary[] = [...args.risks]
    .filter((r) => r.status !== 'Минимизирован')
    .sort((a, b) => b.probability * b.impact - a.probability * a.impact)
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      projectId: args.id,
      projectName: args.passport.projectName || args.name,
      title: r.title,
      area: r.area,
      status: r.status,
      probability: r.probability,
      impact: r.impact,
      score: r.probability * r.impact,
    }));

  const contractorList = args.contractors ?? [];
  const generalContractor =
    contractorList.find((c) => /генподряд/i.test(c.role)) || contractorList[0];
  const resolvedObjectType = normalizeProjectObjectType(
    args.objectType || args.passport.objectType,
    args.passport.projectName || args.name
  );

  return {
    id: args.id,
    name: args.passport.projectName || args.name,
    customer: args.passport.customer || 'Не указан',
    objectType: resolvedObjectType,
    generalContractorName: generalContractor?.name,
    contractorNames: contractorList.map((c) => c.name),
    sourceType: args.sourceType,
    periodStart: args.passport.periodStart || root?.start || REPORT_DATE,
    periodFinish: args.passport.periodFinish || root?.finish || REPORT_DATE,
    totalTasks: args.tasks.length,
    progress: root?.progress ?? 0,
    planBudget,
    factBudget,
    overdueCount,
    overdueDaysTotal,
    maxOverdueDays,
    overdueTaskSamples: overdueList.slice(0, 15),
    criticalRisksCount: activeRedRisks.length,
    currentGateCode: currentGate.code,
    currentGateName: currentGate.name,
    gates: args.gates,
    topRisks,
    estimateLinesCount: args.estimateLines.length,
    forecastCoefficient: clampForecastCoefficient(
      args.forecastCoefficient ?? getDefaultForecastCoefficient(args.id)
    ),
  };
}

export interface HydratedProjectWorkspace {
  meta: ProjectMeta;
  baseTeam: TeamMember[];
  customTeam: TeamMember[];
  baseContractors: Contractor[];
  customContractors: Contractor[];
  baseRawTasks: Task[];
  initialTasks: Task[];
  tasks: Task[];
  risks: RiskItem[];
  passport: PassportInfo;
  pffRows: PffRow[];
  gates: StageGate[];
  estimateLines: EstimateLine[];
  cumulativeItems: CumulativeEstimateItem[];
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  dailyReports: DailySiteReport[];
  userModifiedUids: Set<number>;
  hasSavedEdits: boolean;
  forecastCoefficient: number;
  summarySnapshot: ProjectSummarySnapshot;
}

export function buildDefaultRecordForSeededProject(
  item: ProjectRegistryItem,
  templateData: RawProjectData
): PersistedProjectRecord {
  if (item.id === DEFAULT_ZHK_PROJECT_ID) {
    const scale = item.templateBudgetScale ?? 0.62;
    const shift = item.templateDateShiftDays ?? 90;
    const periodStart = addDaysIso(templateData.meta.periodStart, shift);
    const periodFinish = addDaysIso(templateData.meta.periodFinish, shift);
    const scaledBudget = Math.round(templateData.meta.budgetTotal * scale);
    return {
      id: item.id,
      name: item.name,
      sourceType: 'template_hospital',
      templateBudgetScale: scale,
      templateDateShiftDays: shift,
      taskOverrides: {},
      addedTasks: [],
      deletedTaskUids: [],
      customTeam: [],
      customContractors: [],
      risks: buildZhkInitialRisks(),
      passport: {
        projectName: item.name,
        customer: 'ГК «Север-ДемоСтрой» (демо)',
        source: `Эталонный шаблон графиков PMP ЕСУП · срез на ${REPORT_DATE}`,
        periodStart,
        periodFinish,
        currentStage: 'Этап 4 — Монолит жилых корпусов и инженерные сети',
        budgetNote: `Утверждённый лимит финансирования: ${formatCompactRub(scaledBudget)} без НДС.`,
        objectType: 'Жилищное строительство',
      },
      pffRows: INITIAL_PFF_ROWS.map((row) =>
        row.id === 'pff-budget'
          ? { ...row, plan: formatCompactRub(scaledBudget) }
          : row.id === 'pff-med'
            ? {
                ...row,
                param: 'Поставка лифтов, ИТП и фасадных систем',
                plan: formatCompactRub(Math.round(scaledBudget * 0.22)),
              }
            : row.id === 'pff-scope'
              ? {
                  ...row,
                  plan: 'Жилые корпуса 1–3, подземный паркинг, встроенный ДОУ, сети',
                }
              : { ...row }
      ),
      gates: buildZhkInitialGates(),
      estimateLines: ESTIMATE_LINES.map((e) => ({ ...e })),
      specsDeliveries: INITIAL_DELIVERIES.map((d) => ({
        ...d,
        date: addDaysIso(d.date, shift),
      })),
      userModifiedUids: [],
      forecastCoefficient: getDefaultForecastCoefficient(item.id),
    };
  }

  return {
    id: item.id,
    name: item.name,
    sourceType: item.sourceType,
    templateBudgetScale: item.templateBudgetScale ?? 1,
    templateDateShiftDays: item.templateDateShiftDays ?? 0,
    taskOverrides: {},
    addedTasks: [],
    deletedTaskUids: [],
    customTeam: [],
    customContractors: [],
    estimateLines: ESTIMATE_LINES.map((e) => ({ ...e })),
    userModifiedUids: [],
    forecastCoefficient: getDefaultForecastCoefficient(item.id),
  };
}

export function hydrateProjectFromRegistry(
  item: ProjectRegistryItem,
  templateData: RawProjectData
): HydratedProjectWorkspace {
  let persisted = readProjectRecord(item.id);
  if (!persisted) {
    persisted = buildDefaultRecordForSeededProject(item, templateData);
  }

  const isResidentialVariant =
    item.id === DEFAULT_ZHK_PROJECT_ID ||
    normalizeProjectObjectType(
      persisted.passport?.objectType || item.objectType,
      persisted.name || item.name
    ) === 'Жилищное строительство';

  const rawSource: RawProjectData =
    persisted.sourceType === 'template_hospital'
      ? {
          meta: {
            ...templateData.meta,
            projectName: persisted.name || item.name,
          },
          team: templateData.team,
          contractors: templateData.contractors,
          tasks: applyTemplateTransforms(templateData.tasks, {
            projectName:
              item.id === DEFAULT_HOSPITAL_PROJECT_ID
                ? undefined
                : persisted.passport?.projectName || persisted.name || item.name,
            budgetScale:
              persisted.templateBudgetScale ?? item.templateBudgetScale ?? 1,
            dateShiftDays:
              persisted.templateDateShiftDays ?? item.templateDateShiftDays ?? 0,
            variant: isResidentialVariant ? 'residential' : 'hospital',
          }),
        }
      : persisted.customRawData || {
          meta: templateData.meta,
          team: [],
          contractors: [],
          tasks: [],
        };

  const baseTeam = rawSource.team.map((m) => ({
    ...m,
    baseLoadPercent: m.loadPercent,
  }));
  const baseContractors = rawSource.contractors;
  const baseRolled = recalculateSummaries(rawSource.tasks);

  const deletedSet = new Set(persisted.deletedTaskUids || []);
  const overrides = persisted.taskOverrides || {};
  const merged = rawSource.tasks
    .filter((t) => !deletedSet.has(t.uid))
    .map((t) => {
      const ov = overrides[t.uid];
      return ov ? { ...t, ...ov } : t;
    });
  if (persisted.addedTasks && persisted.addedTasks.length > 0) {
    merged.push(...persisted.addedTasks);
  }
  const rawHydratedTasks = recalculateSummaries(merged);
  const templateShift =
    persisted.templateDateShiftDays ?? item.templateDateShiftDays ?? 0;
  const integrityCheck =
    persisted.sourceType === 'template_hospital'
      ? verifyAndRepairScheduleIntegrity(
          rawHydratedTasks,
          templateData.tasks,
          templateShift
        )
      : { tasks: rawHydratedTasks, repaired: false };
  const hydratedTasks = integrityCheck.tasks;

  const rawPassport = persisted.passport || {
    ...INITIAL_PASSPORT_INFO,
    projectName: rawSource.meta.projectName,
    source: rawSource.meta.source,
    periodStart: rawSource.meta.periodStart,
    periodFinish: rawSource.meta.periodFinish,
    budgetNote: rawSource.meta.budgetNote,
  };
  const passport: PassportInfo = {
    ...rawPassport,
    projectName: sanitizeDemoName(rawPassport.projectName) || INITIAL_PASSPORT_INFO.projectName,
    customer: /московской области/i.test(rawPassport.customer)
      ? INITIAL_PASSPORT_INFO.customer
      : sanitizeDemoName(rawPassport.customer) || rawPassport.customer,
    source: /балаших|\.mpp/i.test(rawPassport.source)
      ? INITIAL_PASSPORT_INFO.source
      : rawPassport.source,
    budgetNote: /реальной|24\.10\.2024/i.test(rawPassport.budgetNote)
      ? INITIAL_PASSPORT_INFO.budgetNote
      : rawPassport.budgetNote,
  };

  const resolvedObjectType = normalizeProjectObjectType(
    passport.objectType || item.objectType,
    passport.projectName || item.name
  );
  passport.objectType = resolvedObjectType;

  const risks: RiskItem[] = persisted.risks
    ? persisted.risks
    : persisted.sourceType === 'empty'
      ? []
      : INITIAL_RISKS;
  const pffRows: PffRow[] = persisted.pffRows ? persisted.pffRows : INITIAL_PFF_ROWS;
  const gates: StageGate[] = persisted.gates
    ? persisted.gates
    : INITIAL_STAGE_GATES.map((g) => ({ ...g }));
  const estimateLines: EstimateLine[] =
    persisted.estimateLines && persisted.estimateLines.length > 0
      ? persisted.estimateLines
      : persisted.sourceType === 'empty'
        ? []
        : ESTIMATE_LINES.map((e) => ({ ...e }));

  const templateScale =
    persisted.templateBudgetScale ?? item.templateBudgetScale ?? 1;
  const rawCumulativeItems: CumulativeEstimateItem[] =
    persisted.cumulativeItems && persisted.cumulativeItems.length > 0
      ? persisted.cumulativeItems
      : persisted.sourceType === 'empty'
        ? []
        : persisted.sourceType === 'template_hospital'
          ? buildHospitalCumulativeEstimate(templateScale)
          : [];
  const cumulativeItems: CumulativeEstimateItem[] = isResidentialVariant
    ? rawCumulativeItems.map((ci) => ({
        ...ci,
        sectionTitle: sanitizeResidentialText(ci.sectionTitle),
        name: sanitizeResidentialText(ci.name),
      }))
    : rawCumulativeItems;

  const byUid = new Map(hydratedTasks.map((t) => [t.uid, t]));
  const specsSource: ConstructionSpecItem[] =
    persisted.customSpecs && persisted.customSpecs.length > 0
      ? persisted.customSpecs
      : persisted.sourceType === 'empty'
        ? []
        : INITIAL_CONSTRUCTION_SPECS.map((sp) =>
            isResidentialVariant
              ? {
                  ...sp,
                  workName: sanitizeResidentialText(sp.workName),
                  materials: sp.materials.map((m) => ({
                    ...m,
                    name: sanitizeResidentialText(m.name),
                  })),
                }
              : sp
          );
  const specs: ConstructionSpecItem[] = specsSource.map((sp) => {
    let matched = byUid.get(sp.linkedTaskUid);
    if (!matched) {
      matched = hydratedTasks.find(
        (t) =>
          !t.summary &&
          t.name.toLowerCase().includes(sp.linkedTaskKeyword.toLowerCase())
      );
    }
    const uid = matched ? matched.uid : sp.linkedTaskUid;
    const targetPlanned =
      persisted.specsPlannedVolumes?.[sp.id] ?? sp.plannedVolume;
    const persistedVol = persisted.specsVolumes?.[sp.id];
    const computedVol =
      persistedVol !== undefined
        ? persistedVol
        : matched && matched.progress > 0
          ? Math.round((targetPlanned * matched.progress) / 100)
          : sp.completedVolume;
    return {
      ...sp,
      linkedTaskUid: uid,
      plannedVolume: targetPlanned,
      completedVolume: computedVol,
      materials: sp.materials.map((m, idx) =>
        idx === 0
          ? {
              ...m,
              plannedQty: m.unit === sp.unit ? targetPlanned : m.plannedQty,
              deliveredQty: m.unit === sp.unit ? computedVol : m.deliveredQty,
            }
          : m
      ),
    };
  });

  const deliveries: DeliveryLogEntry[] = persisted.specsDeliveries
    ? persisted.specsDeliveries
    : persisted.sourceType === 'empty'
      ? []
      : INITIAL_DELIVERIES;

  const dailyReports: DailySiteReport[] =
    persisted.dailyReports !== undefined
      ? persisted.dailyReports
      : persisted.sourceType === 'empty'
        ? []
        : buildInitialDailyReports(hydratedTasks, specs, templateShift, isResidentialVariant);

  const hasSavedEdits =
    Object.keys(overrides).length > 0 ||
    (persisted.addedTasks?.length ?? 0) > 0 ||
    deletedSet.size > 0 ||
    (persisted.customTeam?.length ?? 0) > 0 ||
    (persisted.customContractors?.length ?? 0) > 0;

  const forecastCoefficient = clampForecastCoefficient(
    persisted.forecastCoefficient ?? getDefaultForecastCoefficient(item.id)
  );

  const allContractors = [...baseContractors, ...(persisted.customContractors || [])];
  const summarySnapshot = computeProjectSummarySnapshot({
    id: item.id,
    name: item.name,
    objectType: resolvedObjectType,
    sourceType: item.sourceType,
    tasks: hydratedTasks,
    contractors: allContractors,
    passport,
    risks,
    gates,
    estimateLines,
    forecastCoefficient,
  });

  // Ensure seeded/missing record is written back with snapshot so portfolio is always synced
  if (!readProjectRecord(item.id) || !persisted.summarySnapshot || integrityCheck.repaired) {
    writeProjectRecord({
      ...persisted,
      estimateLines,
      cumulativeItems,
      dailyReports,
      forecastCoefficient,
      summarySnapshot,
    });
  }

  return {
    meta: {
      ...rawSource.meta,
      projectName: passport.projectName || item.name,
      periodStart: passport.periodStart || rawSource.meta.periodStart,
      periodFinish: passport.periodFinish || rawSource.meta.periodFinish,
    },
    baseTeam,
    customTeam: persisted.customTeam || [],
    baseContractors,
    customContractors: persisted.customContractors || [],
    baseRawTasks: rawSource.tasks,
    initialTasks: baseRolled,
    tasks: hydratedTasks,
    risks,
    passport,
    pffRows,
    gates,
    estimateLines,
    cumulativeItems,
    specs,
    deliveries,
    dailyReports,
    userModifiedUids: new Set(persisted.userModifiedUids || []),
    hasSavedEdits,
    forecastCoefficient,
    summarySnapshot,
  };
}

export function buildAllPortfolioSummaries(
  registry: ProjectRegistryItem[],
  templateData: RawProjectData
): ProjectSummarySnapshot[] {
  return registry.map((item) => {
    const existing = readProjectRecord(item.id);
    if (
      existing?.summarySnapshot &&
      existing.summarySnapshot.overdueDaysTotal !== undefined &&
      Array.isArray(existing.summarySnapshot.overdueTaskSamples) &&
      !/балаших|севердевелопмент|московской области/i.test(
        `${existing.summarySnapshot.name} ${existing.summarySnapshot.customer}`
      ) &&
      existing.summarySnapshot.name !== 'ЖК Северный (демо)'
    ) {
      return existing.summarySnapshot;
    }
    const hydrated = hydrateProjectFromRegistry(item, templateData);
    return hydrated.summarySnapshot;
  });
}
