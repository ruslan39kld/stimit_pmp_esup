import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  ClipboardList,
  Crown,
  Eye,
  EyeOff,
  FileBadge,
  FileSpreadsheet,
  GanttChartSquare,
  Hammer,
  Info,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { AiConsultantView } from './components/AiConsultantView';
import { AllProjectsView } from './components/AllProjectsView';
import { AssessmentView } from './components/AssessmentView';
import {
  BureauIntakeView,
  type BureauProjectDraft,
  createInitialBureauDraft,
} from './components/BureauIntakeView';
import { ConstructionSpecsView } from './components/ConstructionSpecsView';
import { ContractorsView } from './components/ContractorsView';
import {
  CumulativeEstimateView,
  type CumulativeItemDraft,
} from './components/CumulativeEstimateView';
import { DailyReportsJournalView } from './components/DailyReportsJournalView';
import { DashboardView } from './components/DashboardView';
import { DirectorDashboardView } from './components/DirectorDashboardView';
import { FinancesView } from './components/FinancesView';
import { ForemanDailyReportView } from './components/ForemanDailyReportView';
import { GanttView } from './components/GanttView';
import { LoginScreen } from './components/LoginScreen';
import { MethodologyLibraryView } from './components/MethodologyLibraryView';
import {
  NewProjectWizardModal,
  type NewProjectWizardPayload,
} from './components/NewProjectWizardModal';
import { PassportView } from './components/PassportView';
import { RisksView } from './components/RisksView';
import { SplashScreen } from './components/SplashScreen';
import { TaskDetailDrawer } from './components/TaskDetailDrawer';
import { TaskRecommendationsModal } from './components/TaskRecommendationsModal';
import { TasksView } from './components/TasksView';
import { TeamView } from './components/TeamView';
import { UsersRolesModal } from './components/UsersRolesModal';
import { AuthProvider, getRoleLabel, useAuth } from './context/AuthContext';
import {
  DisplayPreferencesProvider,
  useDisplayPreferences,
} from './context/DisplayPreferencesContext';
import {
  CUMULATIVE_SECTIONS,
  DEFAULT_CUMULATIVE_MONTH,
  buildHospitalCumulativeEstimate,
  computeCumulativeRowMetrics,
  syncCumulativeFromScheduleDelta,
  syncCumulativeItemsWithSchedule,
} from './data/cumulativeEstimateData';
import { buildDefaultDailyDraft } from './data/dailyReportsSeed';
import {
  ESTIMATE_LINES,
  INITIAL_CONSTRUCTION_SPECS,
  INITIAL_DELIVERIES,
  INITIAL_PASSPORT_INFO,
  INITIAL_PFF_ROWS,
  INITIAL_RISKS,
  INITIAL_STAGE_GATES,
} from './data/staticData';
import type {
  ConstructionSpecItem,
  Contractor,
  CumulativeEstimateItem,
  DailyReportDraft,
  DailySiteReport,
  DeliveryLogEntry,
  EstimateLine,
  FontScale,
  LinkType,
  ModuleId,
  PassportInfo,
  PffRow,
  ProjectMeta,
  ProjectRegistryItem,
  ProjectSummarySnapshot,
  RawProjectData,
  RiskItem,
  StageGate,
  Task,
  TeamMember,
} from './types/project';
import {
  REPORT_DATE,
  addDaysIso,
  buildBaselineOverlapMap,
  buildIndices,
  cascadeTaskEdit,
  computeAttentionItems,
  computeDynamicTeam,
  createEmptyProjectRawData,
  dayToIso,
  detectConflicts,
  diffDaysIso,
  formatCompactRub,
  formatDateRu,
  generateNextTaskIdentifiers,
  parseDateToDay,
  recalculateSummaries,
  wouldCreateCycle,
} from './utils/projectEngine';
import {
  DEFAULT_HOSPITAL_PROJECT_ID,
  type HydratedProjectWorkspace,
  type PersistedProjectRecord,
  type TaskPatch,
  buildAllPortfolioSummaries,
  clampForecastCoefficient,
  computeProjectSummarySnapshot,
  getDefaultForecastCoefficient,
  hydrateProjectFromRegistry,
  readActiveProjectId,
  readPortfolioRegistry,
  readProjectRecord,
  removeProjectRecord,
  saveActiveProjectId,
  savePortfolioRegistry,
  serializePreds,
  writeProjectRecord,
} from './utils/projectStorage';
import {
  type DirectorProjectSource,
  computeTodayStatusMetrics,
} from './utils/directorAnalytics';
import type { TaskRecommendation } from './utils/recommendationsEngine';
import { getAllowedModulesForRole, getHomeModuleForRole } from './utils/roleAccess';

const DATA_URL = './assets/aistudio/project-data__3__3509e6dc.json';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'director', label: 'Дашборд директора', icon: Crown },
  { id: 'intake', label: 'Загрузка данных', icon: UploadCloud },
  { id: 'daily_report', label: 'Ежедневный отчёт', icon: ClipboardList },
  { id: 'daily_journal', label: 'Факт работ за период', icon: ScrollText },
  { id: 'dashboard', label: 'Дашборд', icon: LayoutDashboard },
  { id: 'gantt', label: 'Диаграмма Ганта', icon: GanttChartSquare },
  { id: 'tasks', label: 'Задачник (WBS)', icon: ListTodo },
  { id: 'team', label: 'Команда', icon: Users },
  { id: 'contractors', label: 'Подрядчики', icon: Building2 },
  { id: 'cumulative', label: 'Накопительная ведомость', icon: FileSpreadsheet },
  { id: 'finances', label: 'Финансы', icon: BarChart3 },
  { id: 'risks', label: 'Риски (5×5)', icon: ShieldAlert },
  { id: 'passport', label: 'Паспорт проекта', icon: FileBadge },
  { id: 'assessment', label: 'Оценка проекта', icon: Activity },
  { id: 'specs', label: 'Стройспецифика', icon: Hammer },
  { id: 'ai', label: 'AI-консультант', icon: Bot },
  { id: 'methodology', label: 'Методология', icon: BookOpen },
];

export default function App() {
  return (
    <AuthProvider>
      <DisplayPreferencesProvider>
        <AppInner />
      </DisplayPreferencesProvider>
    </AuthProvider>
  );
}

function AppInner() {
  const { currentUser, permissions, logout } = useAuth();
  const { fontScale, setFontScale, hidePrices, toggleHidePrices } = useDisplayPreferences();
  const [showSplash, setShowSplash] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [templateData, setTemplateData] = useState<RawProjectData | null>(null);
  const [registry, setRegistry] = useState<ProjectRegistryItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(DEFAULT_HOSPITAL_PROJECT_ID);
  const [portfolioSummaries, setPortfolioSummaries] = useState<ProjectSummarySnapshot[]>([]);
  const [showNewProjectWizard, setShowNewProjectWizard] = useState(false);

  const [meta, setMeta] = useState<ProjectMeta | null>(null);
  const [baseTeam, setBaseTeam] = useState<TeamMember[]>([]);
  const [customTeam, setCustomTeam] = useState<TeamMember[]>([]);
  const [baseContractors, setBaseContractors] = useState<Contractor[]>([]);
  const [customContractors, setCustomContractors] = useState<Contractor[]>([]);

  const [baseRawTasks, setBaseRawTasks] = useState<Task[]>([]);
  const [initialTasks, setInitialTasks] = useState<Task[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [undoStack, setUndoStack] = useState<Task[][]>([]);
  const [userModifiedUids, setUserModifiedUids] = useState<Set<number>>(new Set());
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null);

  const [risks, setRisks] = useState<RiskItem[]>(INITIAL_RISKS);
  const [passport, setPassport] = useState<PassportInfo>(INITIAL_PASSPORT_INFO);
  const [pffRows, setPffRows] = useState<PffRow[]>(INITIAL_PFF_ROWS);
  const [gates, setGates] = useState<StageGate[]>(INITIAL_STAGE_GATES);
  const [estimateLines, setEstimateLines] = useState<EstimateLine[]>(ESTIMATE_LINES);
  const [cumulativeItems, setCumulativeItems] = useState<CumulativeEstimateItem[]>(() =>
    buildHospitalCumulativeEstimate(1)
  );
  const [selectedCumulativeMonth, setSelectedCumulativeMonth] = useState<string>(
    DEFAULT_CUMULATIVE_MONTH
  );
  const [specs, setSpecs] = useState<ConstructionSpecItem[]>(INITIAL_CONSTRUCTION_SPECS);
  const [deliveries, setDeliveries] = useState<DeliveryLogEntry[]>(INITIAL_DELIVERIES);
  const [dailyReports, setDailyReports] = useState<DailySiteReport[]>([]);
  const [dailyDraftsByProject, setDailyDraftsByProject] = useState<
    Record<string, DailyReportDraft>
  >({});
  const [dailySubmitNotice, setDailySubmitNotice] = useState<string | null>(null);
  const [hasSavedEdits, setHasSavedEdits] = useState(false);
  const [forecastCoefficient, setForecastCoefficient] = useState<number>(0.92);

  const [activeModule, setActiveModule] = useState<ModuleId>('portfolio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bureauDrafts, setBureauDrafts] = useState<BureauProjectDraft[]>(() => [
    createInitialBureauDraft(),
  ]);

  // Cross-module drilldown state
  const [drawerTaskUid, setDrawerTaskUid] = useState<number | null>(null);
  const [ganttFocusRequest, setGanttFocusRequest] = useState<{
    uid?: number;
    nonce: number;
    onlyCritical?: boolean;
  } | null>(null);
  const [tasksFilterPreset, setTasksFilterPreset] = useState<string | undefined>(undefined);
  const [tasksSectionPreset, setTasksSectionPreset] = useState<string | null>(null);
  const [selectedPersonPreset, setSelectedPersonPreset] = useState<string | null>(null);
  const [selectedContractorPreset, setSelectedContractorPreset] = useState<string | null>(null);
  const [selectedRiskPreset, setSelectedRiskPreset] = useState<string | null>(null);
  const [selectedRiskCellPreset, setSelectedRiskCellPreset] = useState<{
    p: number;
    i: number;
  } | null>(null);
  const [recommendationTaskUid, setRecommendationTaskUid] = useState<number | null>(null);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [methodologyArticleId, setMethodologyArticleId] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    setActiveModule(getHomeModuleForRole(currentUser.role));
    setMobileMenuOpen(false);
  }, [currentUser?.id, currentUser?.role]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ articleId?: string }>).detail;
      if (detail?.articleId) setMethodologyArticleId(detail.articleId);
      setActiveModule('methodology');
      setMobileMenuOpen(false);
    };
    window.addEventListener('pmp-esup:open-methodology', handler);
    return () => window.removeEventListener('pmp-esup:open-methodology', handler);
  }, []);

  const applyHydratedWorkspace = useCallback((ws: HydratedProjectWorkspace) => {
    setMeta(ws.meta);
    setBaseTeam(ws.baseTeam);
    setCustomTeam(ws.customTeam);
    setBaseContractors(ws.baseContractors);
    setCustomContractors(ws.customContractors);
    setBaseRawTasks(ws.baseRawTasks);
    setInitialTasks(ws.initialTasks);
    setTasks(ws.tasks);
    setRisks(ws.risks);
    setPassport(ws.passport);
    setPffRows(ws.pffRows);
    setGates(ws.gates);
    setEstimateLines(ws.estimateLines);
    setCumulativeItems(ws.cumulativeItems);
    setSpecs(ws.specs);
    setDeliveries(ws.deliveries);
    setDailyReports(ws.dailyReports);
    setDailySubmitNotice(null);
    setUserModifiedUids(ws.userModifiedUids);
    setHasSavedEdits(ws.hasSavedEdits);
    setForecastCoefficient(ws.forecastCoefficient);
    setUndoStack([]);
    setDrawerTaskUid(null);
    setGanttFocusRequest(null);
    setTasksFilterPreset(undefined);
    setTasksSectionPreset(null);
    setSelectedPersonPreset(null);
    setSelectedContractorPreset(null);
    setSelectedRiskPreset(null);
  }, []);

  const loadProjectData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(DATA_URL);
      if (!res.ok) {
        throw new Error(`Ошибка загрузки графика (${res.status})`);
      }
      const raw = (await res.json()) as RawProjectData;
      setTemplateData(raw);

      const reg = readPortfolioRegistry();
      const activeId = readActiveProjectId(reg);
      saveActiveProjectId(activeId);

      const summaries = buildAllPortfolioSummaries(reg, raw);
      const activeItem = reg.find((r) => r.id === activeId) || reg[0];
      const workspace = hydrateProjectFromRegistry(activeItem, raw);

      setRegistry(reg);
      setActiveProjectId(activeItem.id);
      setPortfolioSummaries(summaries);
      applyHydratedWorkspace(workspace);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Не удалось загрузить данные проекта'
      );
    } finally {
      setLoading(false);
    }
  }, [applyHydratedWorkspace]);

  useEffect(() => {
    loadProjectData();
  }, [loadProjectData]);

  // Keep compact delta state in session memory and update live portfolio summary
  useEffect(() => {
    if (loading || !meta || baseRawTasks.length === 0) return;
    const currentItem = registry.find((r) => r.id === activeProjectId);
    if (!currentItem) return;

    const baseByUid = new Map(baseRawTasks.map((t) => [t.uid, t]));
    const currentByUid = new Map(tasks.map((t) => [t.uid, t]));

    const deletedTaskUids: number[] = [];
    const taskOverrides: Record<number, TaskPatch> = {};
    const addedTasks: Task[] = [];

    for (const bt of baseRawTasks) {
      const cur = currentByUid.get(bt.uid);
      if (!cur) {
        deletedTaskUids.push(bt.uid);
        continue;
      }
      if (bt.summary && cur.summary) continue;

      const patch: TaskPatch = {};
      let dirty = false;
      if (cur.name !== bt.name) { patch.name = cur.name; dirty = true; }
      if (cur.start !== bt.start) { patch.start = cur.start; dirty = true; }
      if (cur.finish !== bt.finish) { patch.finish = cur.finish; dirty = true; }
      if (cur.factStart !== bt.factStart) { patch.factStart = cur.factStart; dirty = true; }
      if (cur.factFinish !== bt.factFinish) { patch.factFinish = cur.factFinish; dirty = true; }
      if (cur.durationDays !== bt.durationDays) { patch.durationDays = cur.durationDays; dirty = true; }
      if (cur.progress !== bt.progress) { patch.progress = cur.progress; dirty = true; }
      if (cur.fact !== bt.fact) { patch.fact = cur.fact; dirty = true; }
      if (cur.budget !== bt.budget) { patch.budget = cur.budget; dirty = true; }
      if (cur.responsibleId !== bt.responsibleId) { patch.responsibleId = cur.responsibleId; dirty = true; }
      if (cur.contractorId !== bt.contractorId) { patch.contractorId = cur.contractorId; dirty = true; }
      if (cur.estimateLineId !== bt.estimateLineId) { patch.estimateLineId = cur.estimateLineId; dirty = true; }
      if (cur.milestone !== bt.milestone) { patch.milestone = cur.milestone; dirty = true; }
      if (serializePreds(cur.preds) !== serializePreds(bt.preds)) {
        patch.preds = cur.preds ?? [];
        dirty = true;
      }
      if (dirty) taskOverrides[bt.uid] = patch;
    }

    for (const cur of tasks) {
      if (!baseByUid.has(cur.uid)) {
        addedTasks.push(cur);
      }
    }

    const specsVolumes: Record<string, number> = {};
    const specsPlannedVolumes: Record<string, number> = {};
    for (const sp of specs) {
      specsVolumes[sp.id] = sp.completedVolume;
      specsPlannedVolumes[sp.id] = sp.plannedVolume;
    }

    const summarySnapshot = computeProjectSummarySnapshot({
      id: activeProjectId,
      name: passport.projectName || currentItem.name,
      objectType: passport.objectType || currentItem.objectType,
      sourceType: currentItem.sourceType,
      tasks,
      contractors,
      passport,
      risks,
      gates,
      estimateLines,
      forecastCoefficient,
    });

    const record: PersistedProjectRecord = {
      id: activeProjectId,
      name: passport.projectName || currentItem.name,
      sourceType: currentItem.sourceType,
      templateBudgetScale: currentItem.templateBudgetScale,
      templateDateShiftDays: currentItem.templateDateShiftDays,
      customRawData:
        currentItem.sourceType === 'template_hospital'
          ? undefined
          : {
              meta,
              team: baseTeam,
              contractors: baseContractors,
              tasks: baseRawTasks,
            },
      taskOverrides,
      addedTasks,
      deletedTaskUids,
      customTeam,
      customContractors,
      risks,
      passport,
      pffRows,
      gates,
      estimateLines,
      cumulativeItems,
      specsVolumes,
      specsPlannedVolumes,
      specsDeliveries: deliveries,
      dailyReports,
      userModifiedUids: [...userModifiedUids],
      forecastCoefficient,
      summarySnapshot,
    };

    writeProjectRecord(record);

    setPortfolioSummaries((prev) =>
      prev.map((s) => (s.id === activeProjectId ? summarySnapshot : s))
    );

    const anyTaskChanges =
      Object.keys(taskOverrides).length > 0 ||
      addedTasks.length > 0 ||
      deletedTaskUids.length > 0;
    setHasSavedEdits(
      anyTaskChanges ||
        customTeam.length > 0 ||
        customContractors.length > 0 ||
        passport.projectName !== currentItem.name
    );
  }, [
    loading,
    activeProjectId,
    registry,
    baseTeam,
    baseContractors,
    baseRawTasks,
    tasks,
    customTeam,
    customContractors,
    risks,
    passport,
    pffRows,
    gates,
    estimateLines,
    cumulativeItems,
    specs,
    deliveries,
    dailyReports,
    userModifiedUids,
    forecastCoefficient,
    meta,
  ]);

  const allTeamRaw = useMemo(
    () => [...baseTeam, ...customTeam],
    [baseTeam, customTeam]
  );

  const contractors = useMemo(
    () => [...baseContractors, ...customContractors],
    [baseContractors, customContractors]
  );

  const initialTaskCountsByPerson = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of baseRawTasks) {
      if (t.summary || !t.responsibleId) continue;
      map.set(t.responsibleId, (map.get(t.responsibleId) ?? 0) + 1);
    }
    return map;
  }, [baseRawTasks]);

  const dynamicTeam = useMemo(
    () => computeDynamicTeam(allTeamRaw, tasks, initialTaskCountsByPerson),
    [allTeamRaw, tasks, initialTaskCountsByPerson]
  );

  const baselineOverlaps = useMemo(
    () => buildBaselineOverlapMap(baseRawTasks),
    [baseRawTasks]
  );

  const indices = useMemo(() => buildIndices(tasks), [tasks]);

  const conflicts = useMemo(
    () =>
      detectConflicts(tasks, indices.taskMap, userModifiedUids, baselineOverlaps),
    [tasks, indices.taskMap, userModifiedUids, baselineOverlaps]
  );

  const attentionItems = useMemo(
    () => computeAttentionItems(tasks, dynamicTeam, conflicts),
    [tasks, dynamicTeam, conflicts]
  );

  const pushUndo = useCallback((snapshot: Task[]) => {
    setUndoStack((prev) => [...prev.slice(-14), snapshot]);
  }, []);

  const syncCumulativeFromTasks = useCallback(
    (prevTasksSnapshot: Task[], rolledTasks: Task[], prefixNotice?: string) => {
      const { nextItems, autoUpdatedCodes, autoClosedCodes } =
        syncCumulativeFromScheduleDelta(
          cumulativeItems,
          prevTasksSnapshot,
          rolledTasks,
          selectedCumulativeMonth
        );
      if (nextItems !== cumulativeItems) {
        setCumulativeItems(nextItems);
      }
      if (autoClosedCodes.length > 0) {
        const closedMsg = `Автозакрытие накопительной (${autoClosedCodes.join(', ')}): работы выполнены на 100%, остаток 0 ₽.`;
        setLastActionNotice(prefixNotice ? `${prefixNotice} ${closedMsg}` : closedMsg);
        return true;
      }
      if (autoUpdatedCodes.length > 0) {
        const autoMsg = `В накопительной (${selectedCumulativeMonth}) пересчитаны строки: ${autoUpdatedCodes.join(', ')}.`;
        setLastActionNotice(prefixNotice ? `${prefixNotice} ${autoMsg}` : autoMsg);
        return true;
      }
      return false;
    },
    [cumulativeItems, selectedCumulativeMonth]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setTasks(last);
    if (!syncCumulativeFromTasks(tasks, last, 'Последнее изменение графика отменено.')) {
      setLastActionNotice('Последнее изменение графика отменено.');
    }
  }, [undoStack, tasks, syncCumulativeFromTasks]);

  const handleSwitchProject = useCallback(
    (
      projectId: string,
      targetModule: ModuleId = 'dashboard',
      options?: { taskFilter?: string; locateTaskUid?: number }
    ) => {
      if (!templateData) return;
      const item = registry.find((r) => r.id === projectId);
      if (!item) return;
      saveActiveProjectId(projectId);
      const ws = hydrateProjectFromRegistry(item, templateData);
      setActiveProjectId(projectId);
      applyHydratedWorkspace(ws);
      setPortfolioSummaries((prev) =>
        prev.map((s) => (s.id === projectId ? ws.summarySnapshot : s))
      );
      if (options?.taskFilter) {
        setTasksFilterPreset(options.taskFilter);
      }
      if (targetModule === 'gantt') {
        setDrawerTaskUid(null);
        setGanttFocusRequest((prev) => ({
          uid: options?.locateTaskUid,
          onlyCritical: false,
          nonce: (prev?.nonce ?? 0) + 1,
        }));
      } else if (options?.locateTaskUid !== undefined) {
        setDrawerTaskUid(options.locateTaskUid);
      }
      setActiveModule(targetModule);
      setMobileMenuOpen(false);
    },
    [registry, templateData, applyHydratedWorkspace]
  );

  const handleCreateProject = useCallback(
    (payload: NewProjectWizardPayload) => {
      if (!templateData) return;
      const newId = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

      const templateLeafBudget = templateData.tasks
        .filter((t) => !t.summary)
        .reduce((s, t) => s + t.budget, 0);
      const budgetScale =
        templateLeafBudget > 0 && payload.budget > 0
          ? payload.budget / templateLeafBudget
          : 1;
      const dateShiftDays = diffDaysIso(templateData.meta.periodStart, payload.periodStart);

      const useScaledTemplate = payload.sourceType === 'template_hospital';

      const newRegistryItem: ProjectRegistryItem = {
        id: newId,
        name: payload.name,
        objectType: payload.objectType,
        sourceType: payload.sourceType,
        templateBudgetScale: useScaledTemplate ? budgetScale : undefined,
        templateDateShiftDays: useScaledTemplate ? dateShiftDays : undefined,
        createdAt: new Date().toISOString(),
      };

      const hasGeneratedTasks =
        payload.generatedTasks && payload.generatedTasks.length > 0;

      let newRecord: PersistedProjectRecord;

      if (payload.sourceType === 'empty' && !hasGeneratedTasks) {
        const emptyRaw = createEmptyProjectRawData({
          projectName: payload.name,
          periodStart: payload.periodStart,
          periodFinish: payload.periodFinish,
          budget: payload.budget,
        });
        newRecord = {
          id: newId,
          name: payload.name,
          sourceType: 'empty',
          customRawData: emptyRaw,
          taskOverrides: {},
          addedTasks: [],
          deletedTaskUids: [],
          customTeam: [],
          customContractors: [],
          risks: [],
          passport: {
            projectName: payload.name,
            customer: payload.customer,
            source: 'Создан в PMP ЕСУП с нуля',
            periodStart: payload.periodStart,
            periodFinish: payload.periodFinish,
            currentStage: 'Этап 1 — Инициация и подготовка площадки',
            budgetNote: `Утверждённый лимит финансирования: ${formatCompactRub(payload.budget)} без НДС.`,
            objectType: payload.objectType,
            floors: payload.floors,
            areaSqm: payload.areaSqm,
            description: payload.description,
          },
          pffRows: INITIAL_PFF_ROWS.map((row) =>
            row.id === 'pff-budget'
              ? { ...row, plan: formatCompactRub(payload.budget) }
              : row.id === 'pff-time'
                ? { ...row, plan: formatDateRu(payload.periodFinish) }
                : row.id === 'pff-scope'
                  ? { ...row, plan: `${payload.name} (5 стартовых работ)` }
                  : { ...row }
          ),
          gates: INITIAL_STAGE_GATES.map((g, idx) => ({
            ...g,
            status: idx === 0 ? 'В процессе' : 'Ожидается',
            planDate: addDaysIso(payload.periodStart, idx * 90),
            factDate: undefined,
          })),
          estimateLines: payload.estimateLines,
          userModifiedUids: [],
        };
      } else if (
        payload.sourceType !== 'template_hospital' &&
        hasGeneratedTasks &&
        payload.generatedTasks
      ) {
        const sourceLabel =
          payload.sourceType === 'ai_generated'
            ? `ИИ-генерация (${payload.objectType}, ${payload.floors} эт., ${payload.areaSqm} м²)`
            : payload.sourceType === 'boq_ai'
              ? 'ИИ-структурирование ведомости объёмов (Excel/CSV)'
              : payload.sourceType === 'empty'
                ? 'Стартовый каркас (пустой проект)'
                : 'Импорт готового графика (Excel/CSV)';

        const generatedRaw: RawProjectData = {
          meta: {
            ...templateData.meta,
            projectName: payload.name,
            source: sourceLabel,
            periodStart: payload.periodStart,
            periodFinish: payload.periodFinish,
            budgetTotal: payload.budget,
            totalTasks: payload.generatedTasks.length,
            factTotal: payload.generatedTasks
              .filter((t) => !t.summary)
              .reduce((s, t) => s + t.fact, 0),
            budgetNote: `${sourceLabel}. Статей сметы: ${payload.estimateLines.length}.`,
          },
          team: templateData.team,
          contractors: templateData.contractors,
          tasks: payload.generatedTasks,
        };

        newRecord = {
          id: newId,
          name: payload.name,
          sourceType: payload.sourceType,
          customRawData: generatedRaw,
          taskOverrides: {},
          addedTasks: [],
          deletedTaskUids: [],
          customTeam: [],
          customContractors: [],
          risks: INITIAL_RISKS.slice(0, 6).map((r) => ({ ...r })),
          passport: {
            projectName: payload.name,
            customer: payload.customer,
            source: sourceLabel,
            periodStart: payload.periodStart,
            periodFinish: payload.periodFinish,
            currentStage: 'Этап 2 — Планирование и мобилизация',
            budgetNote: `Утверждённый лимит: ${formatCompactRub(payload.budget)} без НДС (${payload.objectType}).`,
            objectType: payload.objectType,
            floors: payload.floors,
            areaSqm: payload.areaSqm,
            description: payload.description,
          },
          pffRows: INITIAL_PFF_ROWS.map((row) =>
            row.id === 'pff-budget'
              ? { ...row, plan: formatCompactRub(payload.budget) }
              : row.id === 'pff-time'
                ? { ...row, plan: formatDateRu(payload.periodFinish) }
                : row.id === 'pff-scope'
                  ? {
                      ...row,
                      plan: `${payload.objectType} · ${payload.floors} эт. · ${payload.areaSqm} м² (${payload.generatedTasks?.length ?? 0} работ)`,
                    }
                  : { ...row }
          ),
          gates: INITIAL_STAGE_GATES.map((g, idx) => ({
            ...g,
            status: idx === 0 ? 'Прошел' : idx === 1 ? 'В процессе' : 'Ожидается',
            planDate: addDaysIso(payload.periodStart, idx * 90),
            factDate: idx === 0 ? payload.periodStart : undefined,
          })),
          estimateLines: payload.estimateLines,
          cumulativeItems: payload.generatedCumulativeItems,
          customSpecs: payload.generatedSpecs,
          userModifiedUids: [],
        };
      } else {
        newRecord = {
          id: newId,
          name: payload.name,
          sourceType: 'template_hospital',
          templateBudgetScale: budgetScale,
          templateDateShiftDays: dateShiftDays,
          taskOverrides: {},
          addedTasks: [],
          deletedTaskUids: [],
          customTeam: [],
          customContractors: [],
          risks: INITIAL_RISKS.map((r) => ({ ...r })),
          passport: {
            projectName: payload.name,
            customer: payload.customer,
            source: 'Копия эталонного шаблона PMP ЕСУП (после утверждения черновика)',
            periodStart: payload.periodStart,
            periodFinish: payload.periodFinish,
            currentStage: 'Этап 3 — Строительно-монтажные работы и РД',
            budgetNote: `Масштабировано под лимит ${formatCompactRub(payload.budget)} без НДС.`,
            objectType: payload.objectType,
            floors: payload.floors,
            areaSqm: payload.areaSqm,
            description: payload.description,
          },
          pffRows: INITIAL_PFF_ROWS.map((row) =>
            row.id === 'pff-budget'
              ? { ...row, plan: formatCompactRub(payload.budget) }
              : row.id === 'pff-time'
                ? { ...row, plan: formatDateRu(payload.periodFinish) }
                : row.id === 'pff-scope'
                  ? { ...row, plan: `${payload.name} (${templateData.tasks.length} работ)` }
                  : { ...row }
          ),
          gates: INITIAL_STAGE_GATES.map((g) => ({
            ...g,
            planDate: addDaysIso(g.planDate, dateShiftDays),
            factDate: g.factDate ? addDaysIso(g.factDate, dateShiftDays) : undefined,
          })),
          estimateLines: payload.estimateLines,
          specsDeliveries: INITIAL_DELIVERIES.map((d) => ({
            ...d,
            date: addDaysIso(d.date, dateShiftDays),
          })),
          userModifiedUids: [],
        };
      }

      writeProjectRecord(newRecord);
      const nextRegistry = [...registry, newRegistryItem];
      savePortfolioRegistry(nextRegistry);
      const hydrated = hydrateProjectFromRegistry(newRegistryItem, templateData);

      setRegistry(nextRegistry);
      setPortfolioSummaries((prev) => [...prev, hydrated.summarySnapshot]);
      setActiveProjectId(newId);
      saveActiveProjectId(newId);
      applyHydratedWorkspace(hydrated);
      setLastActionNotice(
        `Проект «${payload.name}» утверждён и добавлен в портфель (${formatCompactRub(
          hydrated.summarySnapshot.planBudget
        )}).`
      );
    },
    [templateData, registry, applyHydratedWorkspace]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (registry.length <= 1 || !templateData) return;
      const nextReg = registry.filter((r) => r.id !== projectId);
      removeProjectRecord(projectId);
      savePortfolioRegistry(nextReg);
      setRegistry(nextReg);
      setPortfolioSummaries((prev) => prev.filter((p) => p.id !== projectId));

      if (activeProjectId === projectId) {
        const fallback = nextReg[0];
        saveActiveProjectId(fallback.id);
        const ws = hydrateProjectFromRegistry(fallback, templateData);
        setActiveProjectId(fallback.id);
        applyHydratedWorkspace(ws);
      }
    },
    [registry, templateData, activeProjectId, applyHydratedWorkspace]
  );

  const handleResetDemo = useCallback(() => {
    if (!templateData) return;
    const currentItem = registry.find((r) => r.id === activeProjectId);
    if (!currentItem) return;
    removeProjectRecord(activeProjectId);
    const ws = hydrateProjectFromRegistry(currentItem, templateData);
    applyHydratedWorkspace(ws);
    setDailyDraftsByProject((prev) => {
      const next = { ...prev };
      delete next[activeProjectId];
      return next;
    });
    setPortfolioSummaries((prev) =>
      prev.map((s) => (s.id === activeProjectId ? ws.summarySnapshot : s))
    );
    setLastActionNotice('Все изменения текущего проекта сброшены к исходным.');
  }, [templateData, registry, activeProjectId, applyHydratedWorkspace]);

  const handleTaskDateChange = useCallback(
    (uid: number, newStart: string, newFinish: string) => {
      const target = indices.taskMap.get(uid);
      if (!target || target.summary) return;

      pushUndo(tasks);

      // Check predecessor constraint violations caused by moving this task earlier
      let violationMsg: string | null = null;
      if (target.preds) {
        for (const p of target.preds) {
          const pred = indices.taskMap.get(p.uid);
          if (!pred) continue;
          if (p.type === 'FS' && newStart < pred.finish) {
            violationMsg = `Внимание: задача «${target.name}» сдвинута на ${formatDateRu(
              newStart
            )}, что раньше окончания предшественника «${pred.name}» (${formatDateRu(
              pred.finish
            )}) по связи FS.`;
            break;
          }
          if (p.type === 'SS' && newStart < pred.start) {
            violationMsg = `Внимание: задача «${target.name}» начинается (${formatDateRu(
              newStart
            )}) раньше старта предшественника «${pred.name}» (${formatDateRu(
              pred.start
            )}) по связи SS.`;
            break;
          }
        }
      }

      const res = cascadeTaskEdit(
        tasks,
        uid,
        newStart,
        newFinish,
        true,
        baselineOverlaps
      );
      setTasks(res.tasks);
      setUserModifiedUids((prev) => {
        const next = new Set(prev);
        for (const s of res.shiftedUids) next.add(s);
        return next;
      });

      const baseMsg = violationMsg
        ? violationMsg
        : res.shiftedUids.length > 1
          ? `Даты обновлены. Автоматически пересчитано зависимых задач по цепочке: ${
              res.shiftedUids.length - 1
            }.`
          : `Сроки задачи «${target.name}» обновлены.`;

      if (!syncCumulativeFromTasks(tasks, res.tasks, baseMsg)) {
        setLastActionNotice(baseMsg);
      }
    },
    [indices.taskMap, tasks, pushUndo, baselineOverlaps, syncCumulativeFromTasks]
  );

  const handleUpdateTaskFields = useCallback(
    (uid: number, patch: Partial<Task>) => {
      pushUndo(tasks);
      const updated = tasks.map((t) => {
        if (t.uid !== uid) return t;
        const next = { ...t, ...patch };
        if (patch.progress !== undefined) {
          const clamped = Math.max(0, Math.min(100, patch.progress));
          next.progress = clamped;
          // Auto-recalculate fact money when progress changes (unless fact was explicitly edited too)
          if (patch.fact === undefined && next.budget > 0) {
            next.fact = Math.round((next.budget * clamped) / 100);
          }
          if (clamped > 0 && !next.factStart) {
            next.factStart = next.start <= REPORT_DATE ? next.start : REPORT_DATE;
          }
          if (clamped >= 100 && !next.factFinish) {
            next.factFinish = next.finish <= REPORT_DATE ? next.finish : REPORT_DATE;
          }
        }
        return next;
      });
      const rolled = recalculateSummaries(updated);
      setTasks(rolled);
      if (
        patch.progress !== undefined ||
        patch.fact !== undefined ||
        patch.factStart !== undefined ||
        patch.factFinish !== undefined
      ) {
        setUserModifiedUids((prev) => {
          const next = new Set(prev);
          next.add(uid);
          return next;
        });
      }
      syncCumulativeFromTasks(tasks, rolled);

      if (patch.progress !== undefined) {
        const clamped = Math.max(0, Math.min(100, patch.progress));
        setSpecs((prev) =>
          prev.map((sp) => {
            if (sp.linkedTaskUid !== uid) return sp;
            const nextCompleted = Math.round((sp.plannedVolume * clamped) / 100);
            return {
              ...sp,
              completedVolume: nextCompleted,
              materials: sp.materials.map((m, idx) =>
                idx === 0 && m.unit === sp.unit
                  ? { ...m, deliveredQty: nextCompleted }
                  : m
              ),
            };
          })
        );
      }
    },
    [tasks, pushUndo, syncCumulativeFromTasks]
  );

  const handleAddTask = useCallback(
    (newTask: {
      parentUid: number;
      name: string;
      start: string;
      finish: string;
      responsibleId: string;
      contractorId: string;
      budget: number;
      milestone: boolean;
      afterUid?: number;
    }) => {
      pushUndo(tasks);
      const { uid, level, path } = generateNextTaskIdentifiers(tasks, newTask.parentUid);
      const startIso = newTask.start;
      const finishIso = newTask.milestone ? startIso : newTask.finish < startIso ? startIso : newTask.finish;
      const durationDays = newTask.milestone
        ? 0
        : Math.max(1, diffDaysIso(startIso, finishIso) + 1);

      const created: Task = {
        uid,
        pid: newTask.parentUid,
        level,
        path,
        name: newTask.name,
        start: startIso,
        finish: finishIso,
        durationDays,
        progress: 0,
        summary: false,
        milestone: newTask.milestone,
        critical: false,
        contractorId: newTask.contractorId,
        responsibleId: newTask.responsibleId,
        budget: newTask.budget,
        fact: 0,
        preds: [],
        estimateLineId: estimateLines[0]?.id,
      };

      // Insert right after anchor task (and its descendants) or at the end of parentUid subtree
      let insertIdx = tasks.length;
      if (newTask.afterUid !== undefined) {
        const anchorIdx = tasks.findIndex((t) => t.uid === newTask.afterUid);
        if (anchorIdx !== -1) {
          const anchorLevel = tasks[anchorIdx].level;
          insertIdx = anchorIdx + 1;
          while (insertIdx < tasks.length && tasks[insertIdx].level > anchorLevel) {
            insertIdx++;
          }
        }
      } else {
        const parentIdx = tasks.findIndex((t) => t.uid === newTask.parentUid);
        if (parentIdx !== -1) {
          const parentLevel = tasks[parentIdx].level;
          insertIdx = parentIdx + 1;
          while (insertIdx < tasks.length && tasks[insertIdx].level > parentLevel) {
            insertIdx++;
          }
        }
      }

      const nextList = [
        ...tasks.slice(0, insertIdx),
        created,
        ...tasks.slice(insertIdx),
      ];
      setTasks(recalculateSummaries(nextList));
      setLastActionNotice(`Добавлена новая работа ${path} «${newTask.name}».`);
      return uid;
    },
    [tasks, pushUndo, estimateLines]
  );

  const handleDeleteTask = useCallback(
    (uid: number) => {
      const target = indices.taskMap.get(uid);
      if (!target || target.level === 0) return;

      pushUndo(tasks);
      // Collect uid and all descendants
      const toDelete = new Set<number>([uid]);
      let added = true;
      while (added) {
        added = false;
        for (const t of tasks) {
          if (t.pid !== null && toDelete.has(t.pid) && !toDelete.has(t.uid)) {
            toDelete.add(t.uid);
            added = true;
          }
        }
      }

      const remaining = tasks
        .filter((t) => !toDelete.has(t.uid))
        .map((t) =>
          t.preds && t.preds.some((p) => toDelete.has(p.uid))
            ? { ...t, preds: t.preds.filter((p) => !toDelete.has(p.uid)) }
            : t
        );

      setTasks(recalculateSummaries(remaining));
      if (drawerTaskUid !== null && toDelete.has(drawerTaskUid)) {
        setDrawerTaskUid(null);
      }
      setLastActionNotice(`Задача «${target.name}» удалена из графика.`);
    },
    [indices.taskMap, tasks, pushUndo, drawerTaskUid]
  );

  const handleCreateLink = useCallback(
    (predUid: number, succUid: number, type: LinkType) => {
      if (!permissions.canEditLinks) return;
      if (wouldCreateCycle(tasks, predUid, succUid)) {
        setLastActionNotice(
          'Невозможно создать связь: обнаружена циклическая зависимость в сетевом графике.'
        );
        return;
      }
      const succ = indices.taskMap.get(succUid);
      const pred = indices.taskMap.get(predUid);
      if (!succ || !pred) return;

      const exists = (succ.preds ?? []).some((p) => p.uid === predUid);
      if (exists) {
        setLastActionNotice('Связь между выбранными задачами уже существует.');
        return;
      }

      pushUndo(tasks);
      const withLink = tasks.map((t) => {
        if (t.uid !== succUid) return t;
        return {
          ...t,
          preds: [...(t.preds ?? []), { uid: predUid, type, lag: 0 }],
        };
      });

      // Cascade if needed to satisfy newly added link
      const res = cascadeTaskEdit(
        withLink,
        predUid,
        pred.start,
        pred.finish,
        true,
        baselineOverlaps
      );
      setTasks(res.tasks);
      setUserModifiedUids((prev) => {
        const next = new Set(prev);
        next.add(predUid);
        next.add(succUid);
        for (const s of res.shiftedUids) next.add(s);
        return next;
      });
      const shiftedCount = Math.max(0, res.shiftedUids.length - 1);
      const linkMsg = `Создана связь ${type}: ${pred.path} → ${succ.path}.${
        shiftedCount > 0
          ? ` Пересчитано зависимых работ по цепочке: ${shiftedCount}.`
          : ' Даты последователей проверены.'
      }${
        res.newConflicts.length > 0
          ? ` Обнаружено конфликтов сроков: ${res.newConflicts.length}.`
          : ''
      }`;
      if (!syncCumulativeFromTasks(tasks, res.tasks, linkMsg)) {
        setLastActionNotice(linkMsg);
      }
    },
    [
      permissions.canEditLinks,
      tasks,
      indices.taskMap,
      pushUndo,
      baselineOverlaps,
      syncCumulativeFromTasks,
    ]
  );

  const handleDeleteLink = useCallback(
    (predUid: number, succUid: number) => {
      if (!permissions.canEditLinks) return;
      const pred = indices.taskMap.get(predUid);
      const succ = indices.taskMap.get(succUid);
      pushUndo(tasks);
      const updated = tasks.map((t) => {
        if (t.uid !== succUid || !t.preds) return t;
        return {
          ...t,
          preds: t.preds.filter((p) => p.uid !== predUid),
        };
      });
      const rolled = recalculateSummaries(updated);
      setTasks(rolled);
      setLastActionNotice(
        pred && succ
          ? `Логическая связь ${pred.path} → ${succ.path} удалена, сводные показатели пересчитаны.`
          : 'Логическая связь между задачами удалена.'
      );
    },
    [permissions.canEditLinks, indices.taskMap, tasks, pushUndo]
  );

  const handleAutoAlignConflicts = useCallback(() => {
    pushUndo(tasks);
    const cloned = tasks.map((t) => ({ ...t }));
    const map = new Map(cloned.map((t) => [t.uid, t]));
    let aligned = 0;

    // Multi-pass relaxation over DAG edges enforcing FS (start >= pred.finish) and SS (start >= pred.start)
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      for (const t of cloned) {
        if (t.summary || !t.preds || t.preds.length === 0) continue;
        let minAllowedStart = parseDateToDay(t.start);
        for (const p of t.preds) {
          const pred = map.get(p.uid);
          if (!pred || pred.summary) continue;
          const req =
            p.type === 'FS'
              ? parseDateToDay(pred.finish) + (p.lag || 0)
              : parseDateToDay(pred.start) + (p.lag || 0);
          if (req > minAllowedStart) {
            minAllowedStart = req;
          }
        }
        const curStart = parseDateToDay(t.start);
        if (minAllowedStart > curStart) {
          const span = Math.max(0, parseDateToDay(t.finish) - curStart);
          t.start = dayToIso(minAllowedStart);
          t.finish = t.milestone ? t.start : dayToIso(minAllowedStart + span);
          t.durationDays = t.milestone ? 0 : span + 1;
          aligned++;
          changed = true;
        }
      }
      if (!changed) break;
    }

    const rolled = recalculateSummaries(cloned);
    setTasks(rolled);
    setUserModifiedUids(new Set());
    const msg = `Автовыравнивание выполнено: скорректировано сдвигов ${aligned}.`;
    if (!syncCumulativeFromTasks(tasks, rolled, msg)) {
      setLastActionNotice(msg);
    }
  }, [tasks, pushUndo, syncCumulativeFromTasks]);

  const handleUpdateVolume = useCallback(
    (
      specId: string,
      newCompletedVolume: number,
      newPlannedVolume?: number,
      deliveryDate?: string
    ) => {
      const targetSpec = specs.find((s) => s.id === specId);
      if (!targetSpec) return;

      const targetPlanned =
        newPlannedVolume !== undefined
          ? Math.max(1, newPlannedVolume)
          : targetSpec.plannedVolume;
      const clampedCompleted = Math.max(0, Math.min(targetPlanned, newCompletedVolume));

      const nextProgress = Math.min(
        100,
        Math.max(0, Math.round((clampedCompleted / Math.max(1, targetPlanned)) * 100))
      );

      const delta = clampedCompleted - targetSpec.completedVolume;
      if (delta > 0) {
        const entry: DeliveryLogEntry = {
          id: `del-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          date: deliveryDate || REPORT_DATE,
          specId,
          materialName: targetSpec.materialName,
          quantity: Number(delta.toFixed(2)),
          unit: targetSpec.unit,
          linkedTaskUid: targetSpec.linkedTaskUid,
          note: 'Фиксация выполненного объёма',
        };
        setDeliveries((prev) => [entry, ...prev]);
      }

      setSpecs((prev) =>
        prev.map((s) =>
          s.id === specId
            ? {
                ...s,
                completedVolume: clampedCompleted,
                plannedVolume: targetPlanned,
                materials: s.materials.map((m, idx) =>
                  idx === 0 && m.unit === s.unit
                    ? { ...m, plannedQty: targetPlanned, deliveredQty: clampedCompleted }
                    : m
                ),
              }
            : s
        )
      );

      pushUndo(tasks);
      const effectiveDate = deliveryDate || REPORT_DATE;
      const updatedTasks = tasks.map((t) => {
        if (t.uid !== targetSpec.linkedTaskUid) return t;
        const nextFact =
          t.budget > 0 ? Math.round((t.budget * nextProgress) / 100) : t.fact;
        return {
          ...t,
          progress: nextProgress,
          fact: nextFact,
          factStart:
            nextProgress > 0
              ? t.factStart
                ? effectiveDate < t.factStart
                  ? effectiveDate
                  : t.factStart
                : effectiveDate
              : t.factStart,
          factFinish:
            nextProgress >= 100 ? effectiveDate || t.factFinish || t.finish : t.factFinish,
        };
      });
      const rolled = recalculateSummaries(updatedTasks);
      setTasks(rolled);
      const notice = `Обновлён объём «${targetSpec.materialName}»: ${clampedCompleted} из ${targetPlanned} ${targetSpec.unit} (${nextProgress}%).`;
      if (!syncCumulativeFromTasks(tasks, rolled, notice)) {
        setLastActionNotice(notice);
      }
    },
    [specs, tasks, pushUndo, syncCumulativeFromTasks]
  );

  const handleAddDelivery = useCallback(
    (specId: string, date: string, quantity: number, note?: string) => {
      const targetSpec = specs.find((s) => s.id === specId);
      if (!targetSpec || quantity <= 0) return;

      const nextCompleted = Math.min(
        targetSpec.plannedVolume,
        Number((targetSpec.completedVolume + quantity).toFixed(2))
      );
      const nextProgress = Math.min(
        100,
        Math.max(
          0,
          Math.round((nextCompleted / Math.max(1, targetSpec.plannedVolume)) * 100)
        )
      );

      const entry: DeliveryLogEntry = {
        id: `del-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        date: date || REPORT_DATE,
        specId,
        materialName: targetSpec.materialName,
        quantity: Number(quantity.toFixed(2)),
        unit: targetSpec.unit,
        linkedTaskUid: targetSpec.linkedTaskUid,
        note: note?.trim() || 'Поставка и выработка на площадке',
      };
      setDeliveries((prev) => [entry, ...prev]);

      setSpecs((prev) =>
        prev.map((s) =>
          s.id === specId
            ? {
                ...s,
                completedVolume: nextCompleted,
                materials: s.materials.map((m, idx) =>
                  idx === 0 && m.unit === s.unit
                    ? { ...m, deliveredQty: nextCompleted }
                    : m
                ),
              }
            : s
        )
      );

      pushUndo(tasks);
      const updatedTasks = tasks.map((t) => {
        if (t.uid !== targetSpec.linkedTaskUid) return t;
        const nextFact =
          t.budget > 0 ? Math.round((t.budget * nextProgress) / 100) : t.fact;
        return {
          ...t,
          progress: nextProgress,
          fact: nextFact,
          factStart:
            nextProgress > 0
              ? t.factStart
                ? date < t.factStart
                  ? date
                  : t.factStart
                : date
              : t.factStart,
          factFinish:
            nextProgress >= 100 ? date || t.factFinish || t.finish : t.factFinish,
        };
      });
      const rolled = recalculateSummaries(updatedTasks);
      setTasks(rolled);
      const notice = `Поставка ${quantity} ${targetSpec.unit} «${targetSpec.materialName}» учтена (${nextProgress}%).`;
      if (!syncCumulativeFromTasks(tasks, rolled, notice)) {
        setLastActionNotice(notice);
      }
    },
    [specs, tasks, pushUndo, syncCumulativeFromTasks]
  );

  const handleDeleteDelivery = useCallback(
    (deliveryId: string) => {
      const targetEntry = deliveries.find((d) => d.id === deliveryId);
      if (!targetEntry) return;

      const targetSpec = specs.find((s) => s.id === targetEntry.specId);
      setDeliveries((prev) => prev.filter((d) => d.id !== deliveryId));
      if (!targetSpec) return;

      const nextCompleted = Math.max(
        0,
        Number((targetSpec.completedVolume - targetEntry.quantity).toFixed(2))
      );
      const nextProgress = Math.min(
        100,
        Math.max(
          0,
          Math.round((nextCompleted / Math.max(1, targetSpec.plannedVolume)) * 100)
        )
      );

      setSpecs((prev) =>
        prev.map((s) =>
          s.id === targetSpec.id
            ? {
                ...s,
                completedVolume: nextCompleted,
                materials: s.materials.map((m, idx) =>
                  idx === 0 && m.unit === s.unit
                    ? { ...m, deliveredQty: nextCompleted }
                    : m
                ),
              }
            : s
        )
      );

      pushUndo(tasks);
      const updatedTasks = tasks.map((t) => {
        if (t.uid !== targetSpec.linkedTaskUid) return t;
        const nextFact =
          t.budget > 0 ? Math.round((t.budget * nextProgress) / 100) : t.fact;
        return {
          ...t,
          progress: nextProgress,
          fact: nextFact,
          factStart: nextProgress === 0 ? undefined : t.factStart,
          factFinish: nextProgress < 100 ? undefined : t.factFinish,
        };
      });
      const rolled = recalculateSummaries(updatedTasks);
      setTasks(rolled);
      const notice = `Запись о поставке «${targetEntry.materialName}» удалена, объём и факт пересчитаны.`;
      if (!syncCumulativeFromTasks(tasks, rolled, notice)) {
        setLastActionNotice(notice);
      }
    },
    [deliveries, specs, tasks, pushUndo, syncCumulativeFromTasks]
  );

  const handleAddTeamMember = useCallback((member: Omit<TeamMember, 'id'>) => {
    const id = `tm-${Date.now().toString(36)}`;
    const created: TeamMember = {
      ...member,
      id,
      baseLoadPercent: member.loadPercent,
    };
    setCustomTeam((prev) => [...prev, created]);
    return id;
  }, []);

  const handleAddContractor = useCallback((contractor: Omit<Contractor, 'id'>) => {
    const id = `ct-${Date.now().toString(36)}`;
    const created: Contractor = { ...contractor, id };
    setCustomContractors((prev) => [...prev, created]);
    return id;
  }, []);

  const handleDeleteRisk = useCallback((riskId: string) => {
    setRisks((prev) => prev.filter((r) => r.id !== riskId));
  }, []);

  const handleUpdatePassport = useCallback((patch: Partial<PassportInfo>) => {
    setPassport((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdatePffRow = useCallback((id: string, patch: Partial<PffRow>) => {
    setPffRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);

  const applyCumulativeFactDeltaToTasks = useCallback(
    (targetItem: CumulativeEstimateItem, monthKey: string, deltaRub: number) => {
      if (deltaRub === 0) return;

      const leafUidSet = new Set<number>();
      const collectLeaves = (uid: number) => {
        const t = indices.taskMap.get(uid);
        if (!t) return;
        if (!t.summary) {
          leafUidSet.add(uid);
          return;
        }
        const kids = indices.childrenMap.get(uid) || [];
        for (const kidUid of kids) collectLeaves(kidUid);
      };
      for (const uid of targetItem.linkedTaskUids) {
        collectLeaves(uid);
      }

      const targetLeafUids = [...leafUidSet];
      if (targetLeafUids.length === 0) return;

      const totalLinkedBudget = targetLeafUids.reduce(
        (sum, uid) => sum + Math.max(0, indices.taskMap.get(uid)?.budget ?? 0),
        0
      );
      const shareByUid = new Map<number, number>();
      let allocated = 0;

      targetLeafUids.forEach((uid, idx) => {
        if (idx === targetLeafUids.length - 1) {
          shareByUid.set(uid, deltaRub - allocated);
        } else {
          const b = Math.max(0, indices.taskMap.get(uid)?.budget ?? 0);
          const rawShare =
            totalLinkedBudget > 0
              ? (deltaRub * b) / totalLinkedBudget
              : deltaRub / targetLeafUids.length;
          const share = deltaRub >= 0 ? Math.floor(rawShare) : Math.ceil(rawShare);
          shareByUid.set(uid, share);
          allocated += share;
        }
      });

      const updatedTasks = tasks.map((t) => {
        const share = shareByUid.get(t.uid);
        if (share === undefined) return t;
        const nextFact = Math.max(0, t.fact + share);
        const nextProgress =
          t.budget > 0
            ? Math.min(100, Math.max(0, Math.round((nextFact / t.budget) * 100)))
            : t.progress;
        return {
          ...t,
          fact: nextFact,
          progress: nextProgress,
          factStart:
            nextFact > 0
              ? t.factStart || t.start || `${monthKey}-01`
              : t.factStart,
          factFinish: nextProgress >= 100 ? t.factFinish || t.finish : t.factFinish,
        };
      });
      const rolled = recalculateSummaries(updatedTasks);
      setTasks(rolled);

      const updatedByUid = new Map(rolled.map((t) => [t.uid, t]));
      setSpecs((prev) =>
        prev.map((sp) => {
          if (!leafUidSet.has(sp.linkedTaskUid)) return sp;
          const lt = updatedByUid.get(sp.linkedTaskUid);
          if (!lt) return sp;
          const nextCompleted = Math.round((sp.plannedVolume * lt.progress) / 100);
          return {
            ...sp,
            completedVolume: nextCompleted,
            materials: sp.materials.map((m, idx) =>
              idx === 0 && m.unit === sp.unit
                ? { ...m, deliveredQty: nextCompleted }
                : m
            ),
          };
        })
      );
    },
    [indices.taskMap, indices.childrenMap, tasks]
  );

  const handleUpdateCumulativeMonthFact = useCallback(
    (itemId: string, monthKey: string, monthlyRub: number) => {
      if (!permissions.canEditEstimate) return;
      const targetItem = cumulativeItems.find((it) => it.id === itemId);
      if (!targetItem) return;

      const cleanMonthly = Math.max(0, Math.round(monthlyRub));
      const prevMonthly = targetItem.monthlyFacts?.[monthKey] ?? 0;
      const deltaRub = cleanMonthly - prevMonthly;

      setCumulativeItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? {
                ...it,
                monthlyFacts: {
                  ...(it.monthlyFacts || {}),
                  [monthKey]: cleanMonthly,
                },
                manualMonthlyMonths: {
                  ...(it.manualMonthlyMonths || {}),
                  [monthKey]: true,
                },
              }
            : it
        )
      );

      applyCumulativeFactDeltaToTasks(targetItem, monthKey, deltaRub);

      setLastActionNotice(
        `Позиция ${targetItem.cbsCode} за ${monthKey} (ручной ввод): учтено ${formatCompactRub(cleanMonthly)} (${deltaRub >= 0 ? '+' : ''}${formatCompactRub(deltaRub)} в факт графика и финансов).`
      );
    },
    [permissions.canEditEstimate, cumulativeItems, applyCumulativeFactDeltaToTasks]
  );

  const handleResetCumulativeMonthAuto = useCallback(
    (itemId: string, monthKey: string) => {
      if (!permissions.canEditEstimate) return;
      const targetItem = cumulativeItems.find((it) => it.id === itemId);
      if (!targetItem) return;

      const prevMonthly = targetItem.monthlyFacts?.[monthKey] ?? 0;
      let autoRub = targetItem.autoMonthlyFacts?.[monthKey] ?? 0;

      const metrics = computeCumulativeRowMetrics(
        targetItem,
        indices.taskMap,
        indices.childrenMap
      );
      if (metrics.allLinkedCompleted) {
        let otherMonthsSum = 0;
        for (const [mKey, mVal] of Object.entries(targetItem.monthlyFacts || {})) {
          if (mKey !== monthKey) otherMonthsSum += Number(mVal) || 0;
        }
        const needed = Math.max(
          0,
          targetItem.costNoVat - (targetItem.baseCumulativeFact + otherMonthsSum)
        );
        if (autoRub < needed) {
          autoRub = needed;
        }
      }

      const deltaRub = autoRub - prevMonthly;

      setCumulativeItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          const nextManual = { ...(it.manualMonthlyMonths || {}) };
          delete nextManual[monthKey];
          return {
            ...it,
            monthlyFacts: {
              ...(it.monthlyFacts || {}),
              [monthKey]: autoRub,
            },
            autoMonthlyFacts: {
              ...(it.autoMonthlyFacts || {}),
              [monthKey]: autoRub,
            },
            manualMonthlyMonths: nextManual,
          };
        })
      );

      applyCumulativeFactDeltaToTasks(targetItem, monthKey, deltaRub);

      setLastActionNotice(
        `Позиция ${targetItem.cbsCode} за ${monthKey}: возвращён авторасчёт из графика (${formatCompactRub(autoRub)}).`
      );
    },
    [
      permissions.canEditEstimate,
      cumulativeItems,
      indices.taskMap,
      indices.childrenMap,
      applyCumulativeFactDeltaToTasks,
    ]
  );

  const handleAddCumulativeItem = useCallback(
    (payload: CumulativeItemDraft) => {
      if (!permissions.canEditEstimate) return;
      const sectionTitle =
        CUMULATIVE_SECTIONS.find((s) => s.id === payload.sectionId)?.title || 'Прочее';
      const costNoVat = Math.round(payload.quantity * payload.unitPriceNoVat);
      const vatAmount = Math.round(costNoVat * 0.2);
      const costWithVat = costNoVat + vatAmount;
      const created: CumulativeEstimateItem = {
        id: `cum-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        sectionId: payload.sectionId,
        sectionTitle,
        cbsCode: payload.cbsCode,
        name: payload.name,
        unit: payload.unit,
        quantity: payload.quantity,
        unitPriceNoVat: payload.unitPriceNoVat,
        costNoVat,
        vatAmount,
        costWithVat,
        contractorId: payload.contractorId,
        baseCumulativeFact: 0,
        monthlyFacts: {},
        autoMonthlyFacts: {},
        manualMonthlyMonths: {},
        linkedTaskUids: [],
      };
      setCumulativeItems((prev) => [...prev, created]);
      setLastActionNotice(
        `Добавлена позиция накопительной ведомости ${created.cbsCode} «${created.name}» (${formatCompactRub(costNoVat)} без НДС).`
      );
    },
    [permissions.canEditEstimate]
  );

  const handleUpdateCumulativeItem = useCallback(
    (itemId: string, patch: Partial<CumulativeItemDraft>) => {
      if (!permissions.canEditEstimate) return;
      let updatedCode = '';
      let updatedName = '';
      const updatedList = cumulativeItems.map((it) => {
        if (it.id !== itemId) return it;
        const nextSectionId = patch.sectionId ?? it.sectionId;
        const nextSectionTitle =
          CUMULATIVE_SECTIONS.find((s) => s.id === nextSectionId)?.title ||
          it.sectionTitle;
        const nextCbsCode = patch.cbsCode !== undefined ? patch.cbsCode : it.cbsCode;
        const nextName = patch.name !== undefined ? patch.name : it.name;
        const nextUnit = patch.unit !== undefined ? patch.unit : it.unit;
        const nextQty = patch.quantity !== undefined ? patch.quantity : it.quantity;
        const nextPrice =
          patch.unitPriceNoVat !== undefined ? patch.unitPriceNoVat : it.unitPriceNoVat;
        const nextContractorId =
          patch.contractorId !== undefined ? patch.contractorId : it.contractorId;
        const costNoVat = Math.round(nextQty * nextPrice);
        const vatAmount = Math.round(costNoVat * 0.2);
        const costWithVat = costNoVat + vatAmount;
        updatedCode = nextCbsCode;
        updatedName = nextName;
        return {
          ...it,
          sectionId: nextSectionId,
          sectionTitle: nextSectionTitle,
          cbsCode: nextCbsCode,
          name: nextName,
          unit: nextUnit,
          quantity: nextQty,
          unitPriceNoVat: nextPrice,
          costNoVat,
          vatAmount,
          costWithVat,
          contractorId: nextContractorId,
        };
      });
      const { nextItems } = syncCumulativeItemsWithSchedule(
        updatedList,
        tasks,
        selectedCumulativeMonth
      );
      setCumulativeItems(nextItems);
      if (updatedCode) {
        setLastActionNotice(`Обновлена позиция ${updatedCode} «${updatedName}».`);
      }
    },
    [permissions.canEditEstimate, cumulativeItems, tasks, selectedCumulativeMonth]
  );

  const handleDeleteCumulativeItem = useCallback(
    (itemId: string) => {
      if (!permissions.canEditEstimate) return;
      const target = cumulativeItems.find((it) => it.id === itemId);
      setCumulativeItems((prev) => prev.filter((it) => it.id !== itemId));
      if (target) {
        setLastActionNotice(`Позиция ${target.cbsCode} «${target.name}» удалена.`);
      }
    },
    [permissions.canEditEstimate, cumulativeItems]
  );

  const handleToggleCumulativeTaskLink = useCallback(
    (itemId: string, taskUid: number) => {
      if (!permissions.canEditEstimate) return;
      const nextList = cumulativeItems.map((it) => {
        if (it.id !== itemId) return it;
        const exists = it.linkedTaskUids.includes(taskUid);
        return {
          ...it,
          linkedTaskUids: exists
            ? it.linkedTaskUids.filter((u) => u !== taskUid)
            : [...it.linkedTaskUids, taskUid],
        };
      });
      const { nextItems, autoClosedCodes } = syncCumulativeItemsWithSchedule(
        nextList,
        tasks,
        selectedCumulativeMonth
      );
      setCumulativeItems(nextItems);
      if (autoClosedCodes.length > 0) {
        setLastActionNotice(
          `Позиция ${autoClosedCodes.join(', ')} автоматически закрыта по выполнению привязанных работ на 100%.`
        );
      }
    },
    [permissions.canEditEstimate, cumulativeItems, tasks, selectedCumulativeMonth]
  );

  const handleLocateOnGantt = useCallback(
    (uid?: number, options?: { onlyCritical?: boolean }) => {
      setGanttFocusRequest((prev) => ({
        uid,
        onlyCritical: options?.onlyCritical,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      setActiveModule('gantt');
      setDrawerTaskUid(null);
    },
    []
  );

  const handleOpenCriticalInGantt = useCallback(
    (uid?: number) => {
      handleLocateOnGantt(uid, { onlyCritical: true });
    },
    [handleLocateOnGantt]
  );

  const handleNavigate = useCallback(
    (module: ModuleId, options?: { taskFilter?: string }) => {
      if (options?.taskFilter) {
        setTasksFilterPreset(options.taskFilter);
        setTasksSectionPreset(null);
      }
      setActiveModule(module);
      setMobileMenuOpen(false);
    },
    []
  );

  const handleApplyRecommendation = useCallback(
    (task: Task, rec: TaskRecommendation): string => {
      if (!permissions.canApplyRecommendations) {
        return 'Недостаточно прав для применения рекомендации.';
      }

      if (rec.type === 'assign_free_person' && rec.personId) {
        pushUndo(tasks);
        const updated = tasks.map((t) =>
          t.uid === task.uid ? { ...t, responsibleId: rec.personId! } : t
        );
        setTasks(recalculateSummaries(updated));
        const msg = `Назначен специалист ${rec.personName || rec.personId} на работу «${task.name}».`;
        setLastActionNotice(msg);
        return msg;
      }

      if (rec.type === 'transfer_from_noncritical' && rec.donorTaskUid !== undefined) {
        pushUndo(tasks);
        const shift = rec.shiftDays ?? 14;
        const updated = tasks.map((t) => {
          if (t.uid === task.uid && rec.personId) {
            return { ...t, responsibleId: rec.personId };
          }
          if (t.uid === rec.donorTaskUid) {
            return {
              ...t,
              start: addDaysIso(t.start, shift),
              finish: addDaysIso(t.finish, shift),
            };
          }
          return t;
        });
        setTasks(recalculateSummaries(updated));
        const msg = `Ресурс ${rec.personName || ''} переключён на «${task.name}», донорская работа сдвинута на +${shift} дн.`;
        setLastActionNotice(msg);
        return msg;
      }

      if (rec.type === 'transfer_material' && rec.donorSpecId && rec.transferQty) {
        const qty = rec.transferQty;
        const donorSpec = specs.find((s) => s.id === rec.donorSpecId);
        setSpecs((prev) =>
          prev.map((sp) => {
            if (sp.id === rec.donorSpecId) {
              const nextDone = Math.max(0, sp.completedVolume - qty);
              return { ...sp, completedVolume: nextDone };
            }
            if (rec.targetSpecId && sp.id === rec.targetSpecId) {
              const nextDone = Math.min(sp.plannedVolume, sp.completedVolume + qty);
              return { ...sp, completedVolume: nextDone };
            }
            return sp;
          })
        );
        if (donorSpec) {
          const transferEntry: DeliveryLogEntry = {
            id: `del-tr-${Date.now().toString(36)}`,
            date: REPORT_DATE,
            specId: rec.targetSpecId || donorSpec.id,
            materialName: donorSpec.materialName,
            quantity: qty,
            unit: donorSpec.unit,
            linkedTaskUid: task.uid,
            note: `Переброска из блока (${donorSpec.workName}) по рекомендации`,
          };
          setDeliveries((prev) => [transferEntry, ...prev]);
        }
        pushUndo(tasks);
        const updated = tasks.map((t) => {
          if (t.uid !== task.uid) return t;
          const nextProg = Math.min(100, t.progress + 15);
          return {
            ...t,
            progress: nextProg,
            fact: t.budget > 0 ? Math.round((t.budget * nextProg) / 100) : t.fact,
            factStart: t.factStart || t.start,
          };
        });
        const rolled = recalculateSummaries(updated);
        setTasks(rolled);
        const msg = `Материал (${qty} ${rec.transferUnit || 'ед.'}) перенесён на работу «${task.name}».`;
        if (!syncCumulativeFromTasks(tasks, rolled, msg)) {
          setLastActionNotice(msg);
        }
        return msg;
      }

      if (rec.type === 'shift_parallel_tasks' && rec.parallelTaskUids?.length) {
        pushUndo(tasks);
        const shift = rec.shiftDays ?? 14;
        const uidSet = new Set(rec.parallelTaskUids);
        const updated = tasks.map((t) => {
          if (!uidSet.has(t.uid)) return t;
          return {
            ...t,
            start: addDaysIso(t.start, shift),
            finish: addDaysIso(t.finish, shift),
          };
        });
        setTasks(recalculateSummaries(updated));
        const msg = `Сдвинуто ${rec.parallelTaskUids.length} параллельных некритичных работ на +${shift} дн.`;
        setLastActionNotice(msg);
        return msg;
      }

      if (rec.type === 'split_task') {
        pushUndo(tasks);
        const parentUid = task.pid ?? tasks.find((t) => t.level === 0)?.uid ?? 0;
        const { uid: part2Uid, level, path: part2Path } = generateNextTaskIdentifiers(
          tasks,
          parentUid
        );
        const startDay = parseDateToDay(task.start);
        const finishDay = parseDateToDay(task.finish);
        const totalSpan = Math.max(1, finishDay - startDay);
        const halfSpan = Math.max(1, Math.floor(totalSpan / 2));
        const part1Finish = dayToIso(startDay + halfSpan);
        const part2Start = dayToIso(startDay + halfSpan + 1);
        const part2Finish =
          finishDay > startDay + halfSpan ? task.finish : dayToIso(startDay + halfSpan + 2);

        const part1Budget = Math.round(task.budget / 2);
        const part2Budget = Math.max(0, task.budget - part1Budget);
        const part1Fact = Math.min(part1Budget, task.fact);

        const part2Task: Task = {
          uid: part2Uid,
          pid: task.pid,
          level,
          path: part2Path,
          name: `${task.name} (Захватка 2)`,
          start: part2Start,
          finish: part2Finish,
          durationDays: Math.max(1, diffDaysIso(part2Start, part2Finish) + 1),
          progress: 0,
          summary: false,
          milestone: false,
          critical: false,
          contractorId: task.contractorId,
          responsibleId: task.responsibleId,
          budget: part2Budget,
          fact: 0,
          preds: [{ uid: task.uid, type: 'FS', lag: 0 }],
          estimateLineId: task.estimateLineId,
        };

        const taskIdx = tasks.findIndex((t) => t.uid === task.uid);
        const updatedList = tasks.map((t) =>
          t.uid === task.uid
            ? {
                ...t,
                name: `${t.name} (Захватка 1)`,
                finish: part1Finish,
                durationDays: Math.max(1, diffDaysIso(t.start, part1Finish) + 1),
                budget: part1Budget,
                fact: part1Fact,
                progress: part1Budget > 0 ? Math.min(100, Math.round((part1Fact / part1Budget) * 100)) : t.progress,
              }
            : t
        );
        const spliced =
          taskIdx >= 0
            ? [
                ...updatedList.slice(0, taskIdx + 1),
                part2Task,
                ...updatedList.slice(taskIdx + 1),
              ]
            : [...updatedList, part2Task];

        setTasks(recalculateSummaries(spliced));
        const msg = `Работа «${task.name}» разделена на 2 захватки (${task.path} и ${part2Path}).`;
        setLastActionNotice(msg);
        return msg;
      }

      return 'Рекомендация учтена.';
    },
    [permissions.canApplyRecommendations, pushUndo, tasks, specs, syncCumulativeFromTasks]
  );

  const activeDailyDraft = useMemo(
    () =>
      dailyDraftsByProject[activeProjectId] ??
      buildDefaultDailyDraft(tasks, specs, contractors),
    [dailyDraftsByProject, activeProjectId, tasks, specs, contractors]
  );

  const handleChangeDailyDraft = useCallback(
    (updater: (prev: DailyReportDraft) => DailyReportDraft) => {
      setDailyDraftsByProject((prev) => {
        const cur =
          prev[activeProjectId] ??
          buildDefaultDailyDraft(tasks, specs, contractors);
        return {
          ...prev,
          [activeProjectId]: updater(cur),
        };
      });
    },
    [activeProjectId, tasks, specs, contractors]
  );

  const handleResetDailyDraft = useCallback(() => {
    setDailyDraftsByProject((prev) => ({
      ...prev,
      [activeProjectId]: buildDefaultDailyDraft(tasks, specs, contractors),
    }));
    setDailySubmitNotice(null);
  }, [activeProjectId, tasks, specs, contractors]);

  const handleSubmitDailyReport = useCallback(
    (resolvedDraft: DailyReportDraft) => {
      if (!permissions.canSubmitDailyReport) return;

      const newReport: DailySiteReport = {
        id: `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        date: resolvedDraft.date,
        siteName: resolvedDraft.siteName.trim(),
        foremanId: currentUser?.id || 'u-foreman',
        foremanName: currentUser?.name || 'Комаров Илья Фёдорович',
        weather: { ...resolvedDraft.weather },
        headcount: { ...resolvedDraft.headcount },
        equipment: resolvedDraft.equipment.map((e) => ({ ...e })),
        subcontractors: [...resolvedDraft.subcontractors],
        works: resolvedDraft.works.map((w) => ({ ...w })),
        comment: resolvedDraft.comment.trim() || undefined,
        submittedAt: new Date().toISOString(),
      };

      setDailyReports((prev) => [newReport, ...prev]);

      const activeRows = resolvedDraft.works.filter((w) => w.dailyVolume > 0);
      if (activeRows.length > 0) {
        pushUndo(tasks);

        const rowByTaskUid = new Map(activeRows.map((w) => [w.taskUid, w]));
        const nextDeliveries: DeliveryLogEntry[] = [];

        setSpecs((prev) =>
          prev.map((sp) => {
            const matchRow = activeRows.find(
              (w) => w.specId === sp.id || w.taskUid === sp.linkedTaskUid
            );
            if (!matchRow) return sp;
            const cumVol = Math.min(
              sp.plannedVolume,
              Number((matchRow.completedBefore + matchRow.dailyVolume).toFixed(2))
            );
            nextDeliveries.push({
              id: `del-rep-${Date.now().toString(36)}-${sp.id}`,
              date: resolvedDraft.date,
              specId: sp.id,
              materialName: sp.materialName,
              quantity: Number(matchRow.dailyVolume.toFixed(2)),
              unit: sp.unit,
              linkedTaskUid: sp.linkedTaskUid,
              note: `Ежедневный отчёт прораба (${resolvedDraft.siteName})`,
            });
            return {
              ...sp,
              completedVolume: cumVol,
              materials: sp.materials.map((m, idx) =>
                idx === 0 && m.unit === sp.unit
                  ? { ...m, deliveredQty: cumVol }
                  : m
              ),
            };
          })
        );

        if (nextDeliveries.length > 0) {
          setDeliveries((prev) => [...nextDeliveries, ...prev]);
        }

        const updatedTasks = tasks.map((t) => {
          const row = rowByTaskUid.get(t.uid);
          if (!row) return t;
          const cumVol = row.completedBefore + row.dailyVolume;
          const nextPct =
            row.totalVolume > 0
              ? Math.min(100, Math.max(0, Math.round((cumVol / row.totalVolume) * 100)))
              : t.progress;
          const nextFact =
            t.budget > 0 ? Math.round((t.budget * nextPct) / 100) : t.fact;
          const nextFactStart =
            nextPct > 0
              ? t.factStart
                ? resolvedDraft.date < t.factStart
                  ? resolvedDraft.date
                  : t.factStart
                : resolvedDraft.date
              : t.factStart;
          const nextFactFinish =
            nextPct >= 100
              ? resolvedDraft.date
              : t.factFinish;
          return {
            ...t,
            progress: nextPct,
            fact: nextFact,
            factStart: nextFactStart,
            factFinish: nextFactFinish,
          };
        });

        const rolled = recalculateSummaries(updatedTasks);
        setTasks(rolled);
        setUserModifiedUids((prev) => {
          const next = new Set(prev);
          for (const r of activeRows) next.add(r.taskUid);
          return next;
        });

        const msg = `Отчёт прораба за ${formatDateRu(
          resolvedDraft.date
        )} принят: обновлено работ ${activeRows.length}, график Ганта, Стройспецифика и Накопительная ведомость пересчитаны.`;
        if (!syncCumulativeFromTasks(tasks, rolled, msg)) {
          setLastActionNotice(msg);
        }
        setDailySubmitNotice(msg);
      } else {
        const msg = `Отчёт прораба за ${formatDateRu(
          resolvedDraft.date
        )} (участок «${resolvedDraft.siteName}») сохранён в журнале.`;
        setDailySubmitNotice(msg);
        setLastActionNotice(msg);
      }

      // Advance completedBefore and clear dailyVolume for next shift while preserving session choices
      setDailyDraftsByProject((prev) => ({
        ...prev,
        [activeProjectId]: {
          ...resolvedDraft,
          comment: '',
          works: resolvedDraft.works.map((w) => ({
            ...w,
            completedBefore: Number((w.completedBefore + w.dailyVolume).toFixed(2)),
            dailyVolume: 0,
          })),
        },
      }));
    },
    [
      permissions.canSubmitDailyReport,
      currentUser,
      pushUndo,
      tasks,
      syncCumulativeFromTasks,
      activeProjectId,
    ]
  );

  const allowedModules = useMemo<Set<ModuleId>>(() => {
    if (!currentUser?.role) return new Set<ModuleId>(['portfolio']);
    return getAllowedModulesForRole(currentUser.role);
  }, [currentUser?.role]);

  const roleHomeModule = useMemo<ModuleId>(() => {
    if (!currentUser?.role) return 'portfolio';
    return getHomeModuleForRole(currentUser.role);
  }, [currentUser?.role]);

  const sidebarNavItems = useMemo(() => {
    const items = NAV_ITEMS.filter((n) => allowedModules.has(n.id));
    if (currentUser?.role === 'estimator') {
      const cum = items.find((n) => n.id === 'cumulative');
      const rest = items.filter((n) => n.id !== 'cumulative');
      return cum ? [cum, ...rest] : items;
    }
    return items;
  }, [currentUser?.role, allowedModules]);

  const drawerTask =
    drawerTaskUid !== null ? indices.taskMap.get(drawerTaskUid) ?? null : null;
  const recommendationTask =
    recommendationTaskUid !== null ? indices.taskMap.get(recommendationTaskUid) ?? null : null;

  const activeNavMeta =
    activeModule === 'portfolio'
      ? { id: 'portfolio' as const, label: 'Все проекты' }
      : NAV_ITEMS.find((n) => n.id === activeModule);

  const handleUpdateForecastCoefficient = useCallback(
    (nextVal: number) => {
      if (!permissions.canEditForecast) return;
      setForecastCoefficient(clampForecastCoefficient(nextVal));
    },
    [permissions.canEditForecast]
  );

  const directorProjectSources = useMemo<DirectorProjectSource[]>(() => {
    if (!templateData || registry.length === 0) return [];
    return registry.map((item) => {
      if (item.id === activeProjectId) {
        const snap = computeProjectSummarySnapshot({
          id: item.id,
          name: passport.projectName || item.name,
          objectType: passport.objectType || item.objectType,
          sourceType: item.sourceType,
          tasks,
          contractors,
          passport,
          risks,
          gates,
          estimateLines,
          forecastCoefficient,
        });
        return {
          id: item.id,
          name: snap.name,
          customer: snap.customer,
          objectType: snap.objectType || passport.objectType || item.objectType,
          periodStart: snap.periodStart,
          periodFinish: snap.periodFinish,
          currentGateCode: snap.currentGateCode,
          currentGateName: snap.currentGateName,
          progress: snap.progress,
          planBudget: snap.planBudget,
          factBudget: snap.factBudget,
          forecastCoefficient,
          overdueCount: snap.overdueCount,
          overdueDaysTotal: snap.overdueDaysTotal,
          maxOverdueDays: snap.maxOverdueDays,
          overdueTaskSamples: snap.overdueTaskSamples,
          criticalRisksCount: snap.criticalRisksCount,
          tasks,
          contractors,
          risks,
          gates,
          dailyReports,
          cumulativeItems,
          userModifiedUids: [...userModifiedUids],
        };
      }

      const cached = readProjectRecord(item.id);
      const ws = hydrateProjectFromRegistry(item, templateData);
      const snap = ws.summarySnapshot;
      return {
        id: item.id,
        name: snap.name,
        customer: snap.customer,
        objectType: snap.objectType || ws.passport.objectType || item.objectType,
        periodStart: snap.periodStart,
        periodFinish: snap.periodFinish,
        currentGateCode: snap.currentGateCode,
        currentGateName: snap.currentGateName,
        progress: snap.progress,
        planBudget: snap.planBudget,
        factBudget: snap.factBudget,
        forecastCoefficient:
          cached?.forecastCoefficient ??
          snap.forecastCoefficient ??
          getDefaultForecastCoefficient(item.id),
        overdueCount: snap.overdueCount,
        overdueDaysTotal: snap.overdueDaysTotal,
        maxOverdueDays: snap.maxOverdueDays,
        overdueTaskSamples: snap.overdueTaskSamples,
        criticalRisksCount: snap.criticalRisksCount,
        tasks: ws.tasks,
        contractors: [...ws.baseContractors, ...ws.customContractors],
        risks: ws.risks,
        gates: ws.gates,
        dailyReports: ws.dailyReports,
        cumulativeItems: ws.cumulativeItems,
        userModifiedUids: [...ws.userModifiedUids],
      };
    });
  }, [
    templateData,
    registry,
    activeProjectId,
    portfolioSummaries,
    tasks,
    contractors,
    passport,
    risks,
    gates,
    estimateLines,
    cumulativeItems,
    forecastCoefficient,
    dailyReports,
    userModifiedUids,
  ]);

  const activeTodayStatus = useMemo(
    () => computeTodayStatusMetrics(directorProjectSources, activeProjectId),
    [directorProjectSources, activeProjectId]
  );

  const splashMetrics = useMemo(() => {
    const sourceTasks = templateData?.tasks ?? tasks;
    const sourceContractors = templateData?.contractors ?? baseContractors;
    const leafBudget = sourceTasks
      .filter((t) => !t.summary)
      .reduce((sum, t) => sum + (t.budget || 0), 0);
    return {
      taskCount: sourceTasks.length,
      linksCount: sourceTasks.reduce((sum, t) => sum + (t.preds?.length ?? 0), 0),
      contractorsCount: sourceContractors.length,
      totalBudget: templateData?.meta?.budgetTotal || leafBudget,
    };
  }, [templateData, tasks, baseContractors]);

  if (!currentUser && showSplash) {
    return (
      <SplashScreen
        taskCount={splashMetrics.taskCount}
        linksCount={splashMetrics.linksCount}
        contractorsCount={splashMetrics.contractorsCount}
        totalBudget={splashMetrics.totalBudget}
        isLoadingData={loading}
        onEnterDemo={() => setShowSplash(false)}
      />
    );
  }

  if (!currentUser) {
    return <LoginScreen />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-[#111]">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="px-2 py-1.5 rounded bg-blue-600 text-white flex items-center justify-center font-bold text-xs tracking-wide shrink-0">
              PMP
            </div>
            <div>
              <div className="text-sm font-bold text-[#111]">PMP ЕСУП</div>
              <div className="text-xs text-slate-700">
                Загрузка портфеля и графиков проектов...
              </div>
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-3 bg-slate-100 rounded animate-pulse" />
            <div className="h-3 bg-slate-100 rounded w-4/5 animate-pulse" />
            <div className="h-3 bg-slate-100 rounded w-3/5 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !meta) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-[#111]">
        <div className="bg-white border border-red-200 rounded-lg p-6 max-w-md w-full space-y-3">
          <h2 className="text-sm font-semibold text-red-700">Ошибка загрузки данных проекта</h2>
          <p className="text-xs text-slate-700">{loadError || 'Файл данных не найден.'}</p>
          <button
            type="button"
            onClick={loadProjectData}
            className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded cursor-pointer"
          >
            Повторить загрузку
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-50 text-[#111] flex flex-col">
      {/* Public Demo Mode Top Banner */}
      <div className="h-7 px-4 bg-amber-50 border-b border-amber-200 text-amber-950 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
        <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>Демо-режим: изменения не сохраняются после обновления страницы</span>
      </div>

      <div className="flex-1 min-h-0 flex relative">
      {/* Desktop Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-3.5 py-3 border-b border-slate-200 flex items-start justify-between gap-2 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="px-2 py-1.5 rounded bg-blue-600 text-white flex items-center justify-center font-bold text-xs tracking-wide shrink-0 mt-0.5">
              PMP
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-[#111] leading-none">
                PMP ЕСУП
              </div>
              <div className="text-[10px] font-medium text-slate-700 mt-1 leading-snug">
                Единая система управления проектами · Project Management Professional (PMP)
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                Система управления строительными проектами уровня PMP · демонстрационные данные
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-600 hover:text-[#111] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {allowedModules.has('portfolio') && (
            <>
              <button
                type="button"
                onClick={() => handleNavigate('portfolio')}
                className={`w-full px-3 py-2 rounded-md text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeModule === 'portfolio'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-[#111] hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Briefcase
                    className={`w-4 h-4 shrink-0 ${
                      activeModule === 'portfolio' ? 'text-blue-600' : 'text-slate-600'
                    }`}
                  />
                  <span className="truncate">Все проекты</span>
                </span>
                <span className="font-mono text-xs text-slate-700 font-semibold tabular-nums">
                  {portfolioSummaries.length}
                </span>
              </button>

              <div className="my-1.5 border-b border-slate-200" />
            </>
          )}

          {sidebarNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full px-3 py-2 rounded-md text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-[#111] hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-blue-600' : 'text-slate-600'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'dashboard' && attentionItems.length > 0 && (
                  <span className="font-mono text-xs text-red-700 font-semibold tabular-nums">
                    {attentionItems.length}
                  </span>
                )}
              </button>
            );
          })}

          {permissions.canManageUsers && (
            <>
              <div className="my-1.5 border-b border-slate-200" />
              <button
                type="button"
                onClick={() => {
                  setShowUsersModal(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-2.5 text-[#111] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 text-blue-600" />
                <span className="truncate">Пользователи и роли</span>
              </button>
            </>
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 text-xs text-slate-700 space-y-1">
          <div className="font-semibold text-[#111] truncate">{passport.projectName}</div>
          <div className="font-mono tabular-nums">
            Сегодня: {formatDateRu(REPORT_DATE)} · {tasks.length} работ
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb + Project Switcher on left; Font Scale, Hide Prices & CTA on right */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#111] hover:bg-slate-100 rounded cursor-pointer"
              aria-label="Открыть меню"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-bold text-[#111] whitespace-nowrap">
                {activeNavMeta?.label}
              </span>
              {activeModule !== 'portfolio' &&
                activeModule !== 'intake' &&
                activeModule !== 'director' && (
                  <>
                    <span className="text-slate-400 hidden sm:inline">/</span>
                    <select
                      aria-label="Активный проект"
                      value={activeProjectId}
                      onChange={(e) => handleSwitchProject(e.target.value, activeModule)}
                      className="hidden sm:inline-block max-w-[260px] px-2 py-1 text-xs font-semibold text-[#111] bg-slate-50 border border-slate-300 rounded focus:border-blue-600 outline-none truncate cursor-pointer"
                    >
                      {portfolioSummaries.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              <span className="text-slate-400 hidden xl:inline">·</span>
              <span className="text-slate-700 hidden xl:inline truncate" title="PMP ЕСУП — Единая система управления проектами · Project Management Professional (PMP)">
                PMP ЕСУП · Единая система управления проектами · сегодня {formatDateRu(REPORT_DATE)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Active user & role */}
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs">
              <span className="font-semibold text-[#111] max-w-[140px] truncate">
                {currentUser.name.split(' ').slice(0, 2).join(' ')}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold text-blue-700 whitespace-nowrap">
                {getRoleLabel(currentUser.role)}
              </span>
            </div>

            {/* Font size switcher А− / А / А+ */}
            <div
              className="inline-flex items-center border border-slate-300 rounded overflow-hidden bg-white"
              role="group"
              aria-label="Размер шрифта"
            >
              {(
                [
                  { key: 'sm' as FontScale, label: 'А−', title: 'Мелкий шрифт' },
                  { key: 'md' as FontScale, label: 'А', title: 'Стандартный шрифт' },
                  { key: 'lg' as FontScale, label: 'А+', title: 'Крупный шрифт' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  title={opt.title}
                  onClick={() => setFontScale(opt.key)}
                  className={`px-2 py-1 text-xs font-bold cursor-pointer transition-colors ${
                    fontScale === opt.key
                      ? 'bg-blue-600 text-white'
                      : 'text-[#111] hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Hide Prices toggle */}
            {currentUser.role !== 'foreman' && (
              <button
                type="button"
                onClick={toggleHidePrices}
                title={
                  hidePrices
                    ? 'Показать денежные значения'
                    : 'Скрыть все цены и бюджеты'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  hidePrices
                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                    : 'bg-white border-slate-300 text-[#111] hover:bg-slate-50'
                }`}
              >
                {hidePrices ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">
                  {hidePrices ? 'Цены скрыты' : 'Скрыть цены'}
                </span>
              </button>
            )}

            {activeModule !== 'portfolio' &&
              (permissions.canEditSchedule ||
                permissions.canEditEstimate ||
                permissions.canSubmitDailyReport) && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  title="Сбросить все изменения текущего проекта к исходным демо-данным"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 rounded whitespace-nowrap shrink-0 cursor-pointer ${
                    undoStack.length > 0 || hasSavedEdits
                      ? 'text-[#111]'
                      : 'text-slate-700'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Сбросить</span>
                </button>
              )}

            {activeModule === 'portfolio' ? (
              <button
                type="button"
                disabled={!permissions.canCreateProjects}
                title={
                  !permissions.canCreateProjects ? 'недоступно для вашей роли' : undefined
                }
                onClick={() => setShowNewProjectWizard(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Новый проект</span>
              </button>
            ) : allowedModules.has('gantt') ? (
              <button
                type="button"
                onClick={() => handleNavigate('gantt')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GanttChartSquare className="w-3.5 h-3.5" />
                <span>Открыть Гант</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={logout}
              title="Выйти и сменить роль"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#111] bg-white hover:bg-slate-100 border border-slate-300 rounded whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Выйти</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 min-h-0 p-4 overflow-y-auto">
          {!allowedModules.has(activeModule) && activeModule !== 'gantt' ? (
            <div className="max-w-lg mx-auto mt-16 bg-white border border-slate-200 rounded-lg p-6 text-center space-y-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-[#111]">
                Раздел недоступен для вашей роли
              </h2>
              <p className="text-xs text-slate-700 leading-relaxed">
                Для роли «{getRoleLabel(currentUser.role)}» этот раздел скрыт, чтобы в интерфейсе оставались только рабочие инструменты вашей зоны ответственности.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => handleNavigate(roleHomeModule)}
                  className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                >
                  Вернуться на рабочий стол
                </button>
              </div>
            </div>
          ) : (
            <>
          {activeModule === 'director' && (
            <DirectorDashboardView
              projects={directorProjectSources}
              onOpenProject={(projId, targetMod, options) =>
                handleSwitchProject(projId, targetMod || roleHomeModule, options)
              }
            />
          )}

          {activeModule === 'portfolio' && (
            <AllProjectsView
              projects={directorProjectSources}
              snapshots={portfolioSummaries}
              activeProjectId={activeProjectId}
              onOpenProject={(projId, targetMod, options) =>
                handleSwitchProject(projId, targetMod || roleHomeModule, options)
              }
              onOpenNewProjectWizard={() => setShowNewProjectWizard(true)}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {activeModule === 'intake' && (
            <BureauIntakeView
              drafts={bureauDrafts}
              onAddDraft={(draft) => setBureauDrafts((prev) => [draft, ...prev])}
              onUpdateDraft={(draftId, updater) =>
                setBureauDrafts((prev) =>
                  prev.map((d) => (d.id === draftId ? updater(d) : d))
                )
              }
              onDeleteDraft={(draftId) =>
                setBureauDrafts((prev) => prev.filter((d) => d.id !== draftId))
              }
              onPublishDraft={(payload, draftId) => {
                handleCreateProject(payload);
                setBureauDrafts((prev) =>
                  prev.map((d) => (d.id === draftId ? { ...d, published: true } : d))
                );
              }}
              onOpenWizard={() => setShowNewProjectWizard(true)}
            />
          )}

          {activeModule === 'daily_report' && (
            <ForemanDailyReportView
              key={activeProjectId}
              projectName={passport.projectName}
              foremanName={currentUser.name}
              tasks={tasks}
              taskMap={indices.taskMap}
              specs={specs}
              contractors={contractors}
              draft={activeDailyDraft}
              lastSubmittedNotice={dailySubmitNotice}
              onChangeDraft={handleChangeDailyDraft}
              onResetDraft={handleResetDailyDraft}
              onSubmitReport={handleSubmitDailyReport}
              onOpenJournal={() => handleNavigate('daily_journal')}
            />
          )}

          {activeModule === 'daily_journal' && (
            <DailyReportsJournalView
              key={activeProjectId}
              projectName={passport.projectName}
              reports={dailyReports}
              taskMap={indices.taskMap}
              userRole={currentUser.role}
              currentUserId={currentUser.id}
              currentUserName={currentUser.name}
              canInspectSchedule={allowedModules.has('gantt') || allowedModules.has('tasks')}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
              onLocateOnGantt={handleLocateOnGantt}
              onOpenDailyReportForm={
                allowedModules.has('daily_report')
                  ? () => handleNavigate('daily_report')
                  : undefined
              }
            />
          )}

          {activeModule === 'dashboard' && (
            <DashboardView
              key={activeProjectId}
              passport={passport}
              tasks={tasks}
              team={dynamicTeam}
              risks={risks}
              conflicts={conflicts}
              attentionItems={attentionItems}
              criticalSet={indices.cpmCriticalUids}
              gates={gates}
              todayStatus={activeTodayStatus}
              forecastCoefficient={forecastCoefficient}
              onUpdateForecastCoefficient={handleUpdateForecastCoefficient}
              onNavigate={handleNavigate}
              onLocateTask={handleLocateOnGantt}
              onOpenSectionInTasks={(sectionPath) => {
                setTasksSectionPreset(sectionPath);
                setTasksFilterPreset('all');
                setActiveModule('tasks');
              }}
              onOpenCriticalInGantt={handleOpenCriticalInGantt}
              onInspectPerson={(personId) => {
                setSelectedPersonPreset(personId);
                setActiveModule('team');
              }}
              onSelectRisk={(riskId) => {
                setSelectedRiskCellPreset(null);
                setSelectedRiskPreset(riskId);
                setActiveModule('risks');
              }}
              onSelectRiskCell={(p, i) => {
                setSelectedRiskPreset(null);
                setSelectedRiskCellPreset({ p, i });
                setActiveModule('risks');
              }}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
              onOpenRecommendations={(uid) => setRecommendationTaskUid(uid)}
            />
          )}

          {activeModule === 'gantt' && (
            <GanttView
              key={activeProjectId}
              tasks={tasks}
              taskMap={indices.taskMap}
              childrenMap={indices.childrenMap}
              successorsMap={indices.successorsMap}
              criticalSet={indices.cpmCriticalUids}
              conflicts={conflicts}
              team={dynamicTeam}
              contractors={contractors}
              focusRequest={ganttFocusRequest}
              canUndo={undoStack.length > 0}
              lastActionNotice={lastActionNotice}
              onUndo={handleUndo}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
              onTaskDateChange={handleTaskDateChange}
              onUpdateTaskFields={handleUpdateTaskFields}
              onCreateLink={handleCreateLink}
              onDeleteLink={handleDeleteLink}
              onAddTask={handleAddTask}
              onDeleteTask={handleDeleteTask}
              onAutoAlignConflicts={handleAutoAlignConflicts}
              onInspectPerson={(personId) => {
                setSelectedPersonPreset(personId);
                setActiveModule('team');
              }}
              onInspectContractor={(contractorId) => {
                setSelectedContractorPreset(contractorId);
                setActiveModule('contractors');
              }}
            />
          )}

          {activeModule === 'tasks' && (
            <TasksView
              key={activeProjectId}
              tasks={tasks}
              team={dynamicTeam}
              contractors={contractors}
              estimateLines={estimateLines}
              conflicts={conflicts}
              criticalSet={indices.cpmCriticalUids}
              successorsMap={indices.successorsMap}
              initialFilter={tasksFilterPreset}
              initialSectionFilter={tasksSectionPreset}
              onClearSectionFilter={() => setTasksSectionPreset(null)}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
              onLocateOnGantt={handleLocateOnGantt}
              onUpdateTaskFields={handleUpdateTaskFields}
              onUpdateTaskDates={handleTaskDateChange}
              onCreateLink={handleCreateLink}
              onDeleteLink={handleDeleteLink}
              onAddTask={handleAddTask}
              onDeleteTask={handleDeleteTask}
            />
          )}

          {activeModule === 'team' && (
            <TeamView
              key={activeProjectId}
              team={dynamicTeam}
              tasks={tasks}
              taskMap={indices.taskMap}
              initialPersonId={selectedPersonPreset}
              onSelectTask={(uid) => setDrawerTaskUid(uid)}
              onLocateOnGantt={handleLocateOnGantt}
              onAddTeamMember={handleAddTeamMember}
              onUpdateTaskFields={handleUpdateTaskFields}
            />
          )}

          {activeModule === 'contractors' && (
            <ContractorsView
              key={activeProjectId}
              contractors={contractors}
              tasks={tasks}
              taskMap={indices.taskMap}
              initialContractorId={selectedContractorPreset}
              onSelectTask={(uid) => setDrawerTaskUid(uid)}
              onLocateOnGantt={handleLocateOnGantt}
              onAddContractor={handleAddContractor}
              onUpdateTaskFields={handleUpdateTaskFields}
            />
          )}

          {activeModule === 'cumulative' && (
            <CumulativeEstimateView
              key={activeProjectId}
              items={cumulativeItems}
              tasks={tasks}
              taskMap={indices.taskMap}
              childrenMap={indices.childrenMap}
              contractors={contractors}
              selectedMonth={selectedCumulativeMonth}
              onSelectMonth={setSelectedCumulativeMonth}
              lastActionNotice={lastActionNotice}
              onUpdateMonthlyFact={handleUpdateCumulativeMonthFact}
              onResetMonthlyAuto={handleResetCumulativeMonthAuto}
              onAddItem={handleAddCumulativeItem}
              onUpdateItem={handleUpdateCumulativeItem}
              onDeleteItem={handleDeleteCumulativeItem}
              onToggleTaskLink={handleToggleCumulativeTaskLink}
              onLocateTask={handleLocateOnGantt}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
            />
          )}

          {activeModule === 'finances' && (
            <FinancesView
              key={activeProjectId}
              tasks={tasks}
              estimateLines={estimateLines}
              forecastCoefficient={forecastCoefficient}
              onUpdateForecastCoefficient={handleUpdateForecastCoefficient}
              onUpdateEstimateLines={setEstimateLines}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
              onLocateTask={handleLocateOnGantt}
              onOpenSectionInTasks={(sectionPath) => {
                setTasksSectionPreset(sectionPath);
                setTasksFilterPreset('all');
                setActiveModule('tasks');
              }}
            />
          )}

          {activeModule === 'risks' && (
            <RisksView
              key={activeProjectId}
              risks={risks}
              team={dynamicTeam}
              tasks={tasks}
              taskMap={indices.taskMap}
              initialRiskId={selectedRiskPreset}
              initialRiskCell={selectedRiskCellPreset}
              onUpdateRisk={(updated) =>
                setRisks((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
              }
              onAddRisk={(created) => setRisks((prev) => [created, ...prev])}
              onDeleteRisk={handleDeleteRisk}
              onLocateTask={handleLocateOnGantt}
            />
          )}

          {activeModule === 'passport' && (
            <PassportView
              key={activeProjectId}
              passport={passport}
              pffRows={pffRows}
              tasks={tasks}
              gates={gates}
              onUpdatePassport={handleUpdatePassport}
              onUpdatePffRow={handleUpdatePffRow}
              onToggleGateStatus={(code) =>
                setGates((prev) =>
                  prev.map((g) => {
                    if (g.code !== code) return g;
                    const order: StageGate['status'][] = [
                      'Прошел',
                      'В процессе',
                      'Ожидается',
                    ];
                    const nextStatus =
                      order[(order.indexOf(g.status) + 1) % order.length];
                    return {
                      ...g,
                      status: nextStatus,
                      factDate:
                        nextStatus === 'Прошел'
                          ? g.factDate || REPORT_DATE
                          : undefined,
                    };
                  })
                )
              }
            />
          )}

          {activeModule === 'assessment' && (
            <AssessmentView
              key={activeProjectId}
              tasks={tasks}
              team={dynamicTeam}
              risks={risks}
              conflicts={conflicts}
              onNavigate={handleNavigate}
            />
          )}

          {activeModule === 'specs' && (
            <ConstructionSpecsView
              key={activeProjectId}
              specs={specs}
              deliveries={deliveries}
              taskMap={indices.taskMap}
              onUpdateVolume={handleUpdateVolume}
              onAddDelivery={handleAddDelivery}
              onDeleteDelivery={handleDeleteDelivery}
              onLocateTaskOnGantt={handleLocateOnGantt}
              onSelectTaskForDrawer={(uid) => setDrawerTaskUid(uid)}
            />
          )}

          {activeModule === 'ai' && (
            <AiConsultantView
              key={activeProjectId}
              meta={{ ...meta, projectName: passport.projectName }}
              tasks={tasks}
              team={dynamicTeam}
              contractors={contractors}
              cumulativeItems={cumulativeItems}
              estimateLines={estimateLines}
              risks={risks}
              conflicts={conflicts}
              specs={specs}
              deliveries={deliveries}
              selectedMonth={selectedCumulativeMonth}
              allowedModules={allowedModules}
              onNavigateModule={(mod, opts) => handleNavigate(mod, opts)}
              onLocateTaskOnGantt={handleLocateOnGantt}
              onInspectPerson={(personId) => {
                setSelectedPersonPreset(personId);
                setActiveModule('team');
              }}
              onSelectRisk={(riskId) => {
                setSelectedRiskCellPreset(null);
                setSelectedRiskPreset(riskId);
                setActiveModule('risks');
              }}
            />
          )}

          {activeModule === 'methodology' && (
            <MethodologyLibraryView
              initialArticleId={methodologyArticleId}
              allowedModules={allowedModules}
              projects={directorProjectSources}
              onNavigateModule={(mod) => handleNavigate(mod)}
            />
          )}
            </>
          )}
        </main>
      </div>
      </div>

      {/* Shared Task Detail Sliding Drawer */}
      <TaskDetailDrawer
        task={drawerTask}
        allTasks={tasks}
        taskMap={indices.taskMap}
        childrenMap={indices.childrenMap}
        successorsMap={indices.successorsMap}
        team={dynamicTeam}
        contractors={contractors}
        estimateLines={estimateLines}
        cumulativeItems={cumulativeItems}
        conflicts={conflicts}
        criticalSet={indices.cpmCriticalUids}
        onClose={() => setDrawerTaskUid(null)}
        onSelectTask={(uid) => setDrawerTaskUid(uid)}
        onLocateOnGantt={handleLocateOnGantt}
        onUpdateTaskFields={handleUpdateTaskFields}
        onUpdateTaskDates={handleTaskDateChange}
        onRemoveLink={handleDeleteLink}
        onAddTask={handleAddTask}
        onDeleteTask={handleDeleteTask}
        onInspectPerson={(personId) => {
          setSelectedPersonPreset(personId);
          setActiveModule('team');
          setDrawerTaskUid(null);
        }}
        onInspectContractor={(contractorId) => {
          setSelectedContractorPreset(contractorId);
          setActiveModule('contractors');
          setDrawerTaskUid(null);
        }}
        onOpenRecommendations={(uid) => setRecommendationTaskUid(uid)}
        onOpenCumulative={() => handleNavigate('cumulative')}
      />

      {/* Actionable Recommendations Modal («Что делать») */}
      <TaskRecommendationsModal
        task={recommendationTask}
        allTasks={tasks}
        team={dynamicTeam}
        criticalSet={indices.cpmCriticalUids}
        specs={specs}
        deliveries={deliveries}
        taskMap={indices.taskMap}
        onClose={() => setRecommendationTaskUid(null)}
        onApplyRecommendation={handleApplyRecommendation}
      />

      {/* Admin Users & Roles Management Modal */}
      <UsersRolesModal
        open={showUsersModal}
        onClose={() => setShowUsersModal(false)}
      />

      {/* New Project Creation Wizard (with Excel/CSV Import) */}
      <NewProjectWizardModal
        open={showNewProjectWizard}
        templateData={templateData}
        onClose={() => setShowNewProjectWizard(false)}
        onCreate={handleCreateProject}
      />
    </div>
  );
}
