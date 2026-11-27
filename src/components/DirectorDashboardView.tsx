import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  BarChart3,
  Building2,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Maximize2,
  Percent,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { ModuleId, Task } from '../types/project';
import {
  type ContractorAnalyticsRow,
  type DirectorProjectSource,
  type TimeframeGranularity,
  buildProjectMonthlySeries,
  computeDirectorAnalytics,
  getMonthTasksAcrossProjects,
  getPortfolioMonthBounds,
  runPortfolioAudit,
} from '../utils/directorAnalytics';
import {
  REPORT_DATE,
  formatDateRu,
  formatMonthLabelRu,
  formatNumberRu,
} from '../utils/projectEngine';
import { getAllowedModulesForRole } from '../utils/roleAccess';
import { PowerBiMatrixTable } from './PowerBiMatrixTable';
import { ProjectCardView } from './ProjectCardView';

interface DirectorDashboardViewProps {
  projects: DirectorProjectSource[];
  onOpenProject: (
    projectId: string,
    targetModule?: ModuleId,
    options?: { taskFilter?: string; locateTaskUid?: number }
  ) => void;
}

type FinancialSectionId =
  | 'summary'
  | 'plan_fact'
  | 'uu_bu'
  | 'forecast_adj'
  | 'annual_plan'
  | 'gross_margin'
  | 'pnl_rating'
  | 'cashflow_timeline'
  | 'overdue'
  | 'contractors';

type ExpandableChartId = 'summary' | 'plan_fact' | 'uu_bu' | 'cashflow_timeline';

interface NavSectionDef {
  id: FinancialSectionId;
  label: string;
  icon: typeof BarChart3;
}

const NAV_SECTIONS: NavSectionDef[] = [
  { id: 'summary', label: 'Сводная', icon: BarChart3 },
  { id: 'plan_fact', label: 'Выручка план-факт', icon: TrendingUp },
  { id: 'uu_bu', label: 'УУ / БУ', icon: FileSpreadsheet },
  { id: 'forecast_adj', label: 'Корректировка прогноза', icon: SlidersHorizontal },
  { id: 'annual_plan', label: 'Выполнение годового плана', icon: CalendarRange },
  { id: 'gross_margin', label: 'Валовая маржа', icon: Percent },
  { id: 'pnl_rating', label: 'Прибыль/убыток — рейтинг', icon: TrendingDown },
  { id: 'cashflow_timeline', label: 'Деньги по срокам', icon: DollarSign },
  { id: 'overdue', label: 'Просрочки', icon: Clock },
  { id: 'contractors', label: 'Генподряд / Субподряд', icon: Building2 },
];

type DrilldownState =
  | null
  | { type: 'kpi'; key: 'plan' | 'fact_forecast' | 'adjusted' | 'margin' | 'adj_margin' }
  | { type: 'project'; projectId: string; titleSuffix?: string }
  | { type: 'month'; monthKey: string; mode?: 'plan_fact' | 'uu_bu' | 'cashflow' }
  | { type: 'contractor'; contractorId: string }
  | { type: 'task'; projectId: string; projectName: string; task: Task; lateDays: number };

function fmtPct(v: number, digits = 1): string {
  return `${v.toFixed(digits).replace('.', ',')}%`;
}

function fmtSignedPct(v: number, digits = 1): string {
  const prefix = v > 0 ? '+' : '';
  return `${prefix}${v.toFixed(digits).replace('.', ',')}%`;
}

function CollapsibleDetailPanel({
  title,
  hint,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  hint?: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 transition-colors flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-sm font-bold text-[#111]">{title}</span>
          {hint && <span className="text-xs text-slate-600">· {hint}</span>}
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
          <span>{isOpen ? 'Скрыть детализацию' : 'Показать детализацию'}</span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>
      {isOpen && <div className="border-t border-slate-200">{children}</div>}
    </div>
  );
}

export function DirectorDashboardView({
  projects,
  onOpenProject,
}: DirectorDashboardViewProps) {
  const { currentUser } = useAuth();
  const { hidePrices, displayCompactRub, displayMoneyRub } = useDisplayPreferences();
  const allowedModules = useMemo(
    () => (currentUser ? getAllowedModulesForRole(currentUser.role) : new Set<ModuleId>()),
    [currentUser]
  );
  const canOpenTasks = allowedModules.has('tasks');

  const bounds = useMemo(() => getPortfolioMonthBounds(projects), [projects]);
  const defaultDateFrom = `${bounds.minMonth}-01`;
  const defaultDateTo = `${bounds.maxMonth}-28`;

  const [activeSection, setActiveSection] = useState<FinancialSectionId>('summary');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>(defaultDateFrom);
  const [dateTo, setDateTo] = useState<string>(defaultDateTo);
  const [selectedYear, setSelectedYear] = useState<string>(REPORT_DATE.slice(0, 4));
  const [marginSortAsc, setMarginSortAsc] = useState<boolean>(false);
  const [drilldown, setDrilldown] = useState<DrilldownState>(null);

  // Collapsible details per section (collapsed by default: "сначала ключевое")
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const toggleDetail = (key: string) => {
    setExpandedDetails((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Power BI matrix timeframe (default = Quarter) & Annual Plan timeframe (default = Year)
  const [matrixTimeframe, setMatrixTimeframe] = useState<TimeframeGranularity>('quarter');
  const [annualMatrixTimeframe, setAnnualMatrixTimeframe] = useState<TimeframeGranularity>('year');

  // Selected contractor for collapsible preview in Section 10
  const [selectedContractorId, setSelectedContractorId] = useState<string>('');

  // Fullscreen chart overlay & series toggles
  const [expandedChart, setExpandedChart] = useState<ExpandableChartId | null>(null);
  const [summarySeries, setSummarySeries] = useState({
    plan: true,
    factForecast: true,
    adjusted: true,
    marginPct: true,
  });
  const [planFactSeries, setPlanFactSeries] = useState({
    plan: true,
    fact: true,
    cumPlan: true,
    cumFact: true,
  });
  const [uuBuSeries, setUuBuSeries] = useState({
    uu: true,
    bu: true,
    diff: true,
    plan: false,
  });
  const [cashflowSeries, setCashflowSeries] = useState({
    cumPlan: true,
    cumFact: true,
    cumAdjusted: true,
    cashGap: false,
  });

  useEffect(() => {
    if (!expandedChart) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedChart(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedChart]);

  const monthFrom = dateFrom ? dateFrom.slice(0, 7) : bounds.minMonth;
  const monthTo = dateTo ? dateTo.slice(0, 7) : bounds.maxMonth;
  const effMonthFrom = monthFrom <= monthTo ? monthFrom : monthTo;
  const effMonthTo = monthFrom <= monthTo ? monthTo : monthFrom;

  const audit = useMemo(() => runPortfolioAudit(projects), [projects]);

  const analytics = useMemo(
    () =>
      computeDirectorAnalytics({
        projects,
        selectedProjectId,
        monthFrom: effMonthFrom,
        monthTo: effMonthTo,
      }),
    [projects, selectedProjectId, effMonthFrom, effMonthTo]
  );

  // Available years 2023-2028 merged with any data years
  const availableYears = useMemo(() => {
    const yrs = new Set<string>(['2023', '2024', '2025', '2026', '2027', '2028']);
    for (const m of bounds.allMonths) {
      yrs.add(m.slice(0, 4));
    }
    return [...yrs].sort();
  }, [bounds.allMonths]);

  // Multi-year summary for Annual Plan bar chart
  const yearlyChartRows = useMemo(() => {
    const reportYear = REPORT_DATE.slice(0, 4);
    const reportMonth = REPORT_DATE.slice(0, 7);
    const map = new Map<
      string,
      { year: string; plan: number; fact: number; forecastRem: number }
    >();
    for (const yr of availableYears) {
      map.set(yr, { year: yr, plan: 0, fact: 0, forecastRem: 0 });
    }
    for (const row of analytics.monthlyRows) {
      const yr = row.month.slice(0, 4);
      const cur = map.get(yr) ?? { year: yr, plan: 0, fact: 0, forecastRem: 0 };
      cur.plan += row.planMonthly;
      const isYtd = yr < reportYear || (yr === reportYear && row.month <= reportMonth);
      const isRem = yr > reportYear || (yr === reportYear && row.month >= reportMonth);
      if (isYtd) cur.fact += row.factMonthly;
      if (isRem) cur.forecastRem += Math.max(0, row.planMonthly - row.factMonthly);
      map.set(yr, cur);
    }
    return [...map.values()].sort((a, b) => a.year.localeCompare(b.year));
  }, [analytics.monthlyRows, availableYears]);

  const handleSelectSection = (id: FinancialSectionId) => {
    setActiveSection(id);
    setDrilldown(null);
  };

  const handleResetPeriod = () => {
    setDateFrom(defaultDateFrom);
    setDateTo(defaultDateTo);
    setSelectedProjectId('all');
    setDrilldown(null);
  };

  const formatAxisMoney = (val: number) => {
    if (hidePrices) return '•••';
    const abs = Math.abs(val);
    if (abs >= 1e9) return `${(val / 1e9).toFixed(1).replace('.', ',')} млрд`;
    if (abs >= 1e6) return `${Math.round(val / 1e6)} млн`;
    return `${Math.round(val / 1e3)} т`;
  };

  // Annual plan breakdown for Section 5 (full project series + monthly table for selectedYear)
  const annualData = useMemo(() => {
    const reportYear = REPORT_DATE.slice(0, 4);
    const reportMonth = REPORT_DATE.slice(0, 7);
    const prefix = `${selectedYear}-`;

    const monthMap = new Map<
      string,
      { month: string; label: string; plan: number; fact: number; forecastRem: number }
    >();
    for (let mo = 1; mo <= 12; mo++) {
      const mKey = `${selectedYear}-${String(mo).padStart(2, '0')}`;
      monthMap.set(mKey, {
        month: mKey,
        label: formatMonthLabelRu(mKey),
        plan: 0,
        fact: 0,
        forecastRem: 0,
      });
    }

    const list = analytics.projectSummaries.map((ps) => {
      const fullSeries = buildProjectMonthlySeries(
        ps.project.tasks,
        ps.project.userModifiedUids
      );
      let yearPlan = 0;
      let yearFactYtd = 0;
      let yearForecastRem = 0;

      for (const [m, b] of fullSeries.entries()) {
        if (!m.startsWith(prefix)) continue;
        if (m < effMonthFrom || m > effMonthTo) continue;
        yearPlan += b.plan;
        const row = monthMap.get(m);
        const isYtd =
          selectedYear < reportYear || (selectedYear === reportYear && m <= reportMonth);
        const isRem =
          selectedYear > reportYear || (selectedYear === reportYear && m >= reportMonth);

        const mFact = isYtd ? b.fact : 0;
        const mRem = isRem ? Math.max(0, b.plan - b.fact) : 0;

        if (isYtd) yearFactYtd += b.fact;
        if (isRem) yearForecastRem += Math.max(0, b.plan - b.fact);

        if (row) {
          row.plan += b.plan;
          row.fact += mFact;
          row.forecastRem += mRem;
        }
      }

      const yearExpected = yearFactYtd + yearForecastRem;
      const pctFact = yearPlan > 0 ? (yearFactYtd / yearPlan) * 100 : 0;
      return {
        project: ps.project,
        yearPlan,
        yearFactYtd,
        yearForecastRem,
        yearExpected,
        pctFact,
      };
    });

    const totals = list.reduce(
      (acc, r) => ({
        yearPlan: acc.yearPlan + r.yearPlan,
        yearFactYtd: acc.yearFactYtd + r.yearFactYtd,
        yearForecastRem: acc.yearForecastRem + r.yearForecastRem,
        yearExpected: acc.yearExpected + r.yearExpected,
      }),
      { yearPlan: 0, yearFactYtd: 0, yearForecastRem: 0, yearExpected: 0 }
    );

    const monthlyRows = [...monthMap.values()];

    return {
      rows: list,
      monthlyRows,
      totals: {
        ...totals,
        pctFact: totals.yearPlan > 0 ? (totals.yearFactYtd / totals.yearPlan) * 100 : 0,
      },
    };
  }, [analytics.projectSummaries, selectedYear, effMonthFrom, effMonthTo]);

  // All overdue samples + exact overdue budget totals across selected project(s)
  const overdueData = useMemo(() => {
    const samples: Array<{
      projectId: string;
      projectName: string;
      uid: number;
      path: string;
      name: string;
      finish: string;
      lateDays: number;
      budget: number;
      task?: Task;
    }> = [];

    const byProjectBudget = new Map<string, number>();
    let totalOverdueBudget = 0;

    for (const ps of analytics.projectSummaries) {
      let projBudget = 0;
      for (const t of ps.project.tasks) {
        if (!t.summary && t.finish < REPORT_DATE && t.progress < 100) {
          projBudget += t.budget;
        }
      }
      byProjectBudget.set(ps.project.id, projBudget);
      totalOverdueBudget += projBudget;

      const taskMap = new Map(ps.project.tasks.map((t) => [t.uid, t]));
      for (const s of ps.project.overdueTaskSamples || []) {
        samples.push({
          projectId: ps.project.id,
          projectName: ps.project.name,
          ...s,
          task: taskMap.get(s.uid),
        });
      }
    }

    samples.sort((a, b) => b.lateDays - a.lateDays || b.budget - a.budget);

    return {
      samples,
      byProjectBudget,
      totalOverdueBudget,
    };
  }, [analytics.projectSummaries]);

  // Drilldown renderer (always includes prominent Back button)
  const renderDrilldown = () => {
    if (!drilldown) return null;

    if (drilldown.type === 'kpi') {
      return (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded text-[#111] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  {drilldown.key === 'plan' && 'Детализация KPI: Выручка план'}
                  {drilldown.key === 'fact_forecast' && 'Детализация KPI: Выручка факт+прогноз'}
                  {drilldown.key === 'adjusted' && 'Детализация KPI: Выручка после корректировки'}
                  {drilldown.key === 'margin' && 'Детализация KPI: Валовая маржа текущая'}
                  {drilldown.key === 'adj_margin' && 'Детализация KPI: Валовая маржа после корректировки'}
                </h2>
                <p className="text-xs text-slate-600">
                  Разбивка показателя по объектам за выбранный период ({formatDateRu(dateFrom)} — {formatDateRu(dateTo)})
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2.5 px-4">Проект</th>
                  <th className="py-2.5 px-3 text-right">План ₽</th>
                  <th className="py-2.5 px-3 text-right">Факт ₽</th>
                  <th className="py-2.5 px-3 text-right">Факт+прогноз ₽</th>
                  <th className="py-2.5 px-3 text-right">Коэф.</th>
                  <th className="py-2.5 px-3 text-right">После корр. ₽</th>
                  <th className="py-2.5 px-3 text-right">Маржа %</th>
                  <th className="py-2.5 px-4 text-right">Маржа корр. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.projectSummaries.map((ps) => (
                  <tr
                    key={ps.project.id}
                    onClick={() => setDrilldown({ type: 'project', projectId: ps.project.id })}
                    className="hover:bg-blue-50/40 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-semibold text-blue-700 hover:underline">
                      {ps.project.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                      {displayCompactRub(ps.periodPlan)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {displayCompactRub(ps.periodFact)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                      {displayCompactRub(ps.periodFactPlusForecast)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {ps.project.forecastCoefficient.toFixed(2).replace('.', ',')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                      {displayCompactRub(ps.periodAdjusted)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {fmtPct(ps.grossMarginPct)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {fmtPct(ps.adjustedMarginPct)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold border-t-2 border-slate-300">
                  <td className="py-2.5 px-4">Итого</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {displayCompactRub(analytics.totals.planRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {displayCompactRub(analytics.totals.factRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {displayCompactRub(analytics.totals.factPlusForecastRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">—</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {displayCompactRub(analytics.totals.adjustedRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {fmtPct(analytics.totals.grossMarginPct)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {fmtPct(analytics.totals.adjustedMarginPct)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (drilldown.type === 'project') {
      const targetProj = projects.find((p) => p.id === drilldown.projectId);
      if (!targetProj) return null;

      return (
        <ProjectCardView
          project={targetProj}
          titleSuffix={drilldown.titleSuffix}
          backLabel="Назад в Финансовый центр"
          onBack={() => setDrilldown(null)}
          onSelectInFilter={(projId) => {
            setSelectedProjectId(projId);
            setDrilldown(null);
          }}
          onOpenGantt={(projId, opts) => onOpenProject(projId, 'gantt', opts)}
        />
      );
    }

    if (drilldown.type === 'month') {
      const monthTasks = getMonthTasksAcrossProjects(
        projects,
        selectedProjectId,
        drilldown.monthKey
      );
      const totalPlanM = monthTasks.reduce((s, r) => s + r.planInMonth, 0);
      const totalFactM = monthTasks.reduce((s, r) => s + r.factInMonth, 0);

      return (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded text-[#111] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Работы за месяц: {formatMonthLabelRu(drilldown.monthKey)} ({formatNumberRu(monthTasks.length)})
                </h2>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  План за месяц: {displayCompactRub(totalPlanM)} · Факт за месяц: {displayCompactRub(totalFactM)}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2 px-3">Проект</th>
                  <th className="py-2 px-3">WBS</th>
                  <th className="py-2 px-3">Наименование работы</th>
                  <th className="py-2 px-3">Срок</th>
                  <th className="py-2 px-3 text-right">% гот.</th>
                  <th className="py-2 px-3 text-right">План в мес. ₽</th>
                  <th className="py-2 px-3 text-right">Факт в мес. ₽</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {monthTasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-600">
                      В этом месяце активных работ с бюджетом не найдено
                    </td>
                  </tr>
                ) : (
                  monthTasks.slice(0, 120).map((row) => (
                    <tr key={`${row.projectId}-${row.task.uid}`} className="hover:bg-slate-50">
                      <td className="py-2 px-3 text-xs font-semibold text-blue-700 max-w-[180px] truncate">
                        {row.projectName}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {row.task.path}
                      </td>
                      <td className="py-2 px-3 text-[#111] font-medium">{row.task.name}</td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatDateRu(row.task.start)} — {formatDateRu(row.task.finish)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.task.progress}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.planInMonth)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.factInMonth > 0 ? displayCompactRub(row.factInMonth) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (drilldown.type === 'contractor') {
      const contractor: ContractorAnalyticsRow | undefined = analytics.contractors.find(
        (c) => c.contractorId === drilldown.contractorId
      );
      if (!contractor) return null;
      const sortedTasks = [...contractor.tasks].sort(
        (a, b) => b.task.budget - a.task.budget
      );

      return (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded text-[#111] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Подрядчик: {contractor.contractorName}
                </h2>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  {contractor.contractorRole} · Договор: {displayCompactRub(contractor.contractPlan)} · Освоено:{' '}
                  {displayCompactRub(contractor.earnedFact)} ({fmtPct(contractor.completionPct)}) · Работ:{' '}
                  {formatNumberRu(contractor.tasks.length)}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2 px-3">Проект</th>
                  <th className="py-2 px-3">WBS</th>
                  <th className="py-2 px-3">Работа</th>
                  <th className="py-2 px-3">План сроки</th>
                  <th className="py-2 px-3 text-right">% гот.</th>
                  <th className="py-2 px-3 text-right">Бюджет ₽</th>
                  <th className="py-2 px-3 text-right">Освоено ₽</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedTasks.slice(0, 120).map((row) => {
                  const isLate = row.task.finish < REPORT_DATE && row.task.progress < 100;
                  return (
                    <tr key={`${row.projectId}-${row.task.uid}`} className="hover:bg-slate-50">
                      <td className="py-2 px-3 text-xs font-semibold text-blue-700 max-w-[180px] truncate">
                        {row.projectName}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {row.task.path}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#111]">{row.task.name}</td>
                      <td
                        className={`py-2 px-3 font-mono text-xs whitespace-nowrap tabular-nums ${
                          isLate ? 'text-red-700 font-semibold' : 'text-slate-700'
                        }`}
                      >
                        {formatDateRu(row.task.start)} — {formatDateRu(row.task.finish)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.task.progress}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.task.budget)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.task.fact)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (drilldown.type === 'task') {
      const t = drilldown.task;
      return (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded text-[#111] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Карточка просроченной работы · WBS {t.path}
                </h2>
                <p className="text-xs text-slate-600">{drilldown.projectName}</p>
              </div>
            </div>
            {canOpenTasks && (
              <button
                type="button"
                onClick={() =>
                  onOpenProject(drilldown.projectId, 'tasks', {
                    taskFilter: 'overdue',
                    locateTaskUid: t.uid,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
              >
                <span>Открыть в Задачнике</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            <div className="text-base font-bold text-[#111]">{t.name}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-xs text-slate-600">Плановые сроки</div>
                <div className="font-mono text-sm font-bold mt-1 tabular-nums">
                  {formatDateRu(t.start)} — {formatDateRu(t.finish)}
                </div>
              </div>
              <div className="p-3 bg-red-50 border border-red-200 rounded">
                <div className="text-xs text-red-800">Просрочка на сегодня</div>
                <div className="font-mono text-sm font-bold text-red-700 mt-1 tabular-nums">
                  +{drilldown.lateDays} дн.
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-xs text-slate-600">Выполнение</div>
                <div className="font-mono text-sm font-bold mt-1 tabular-nums">{t.progress}%</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-xs text-slate-600">Бюджет / Факт</div>
                <div className="font-mono text-sm font-bold mt-1 tabular-nums">
                  {displayCompactRub(t.budget)} / {displayCompactRub(t.fact)}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  // Fullscreen Chart Overlay Renderer
  const renderExpandedChartModal = () => {
    if (!expandedChart) return null;

    const monthly = analytics.monthlyRows;
    const svgW = 1080;
    const svgH = 400;
    const padL = 68;
    const padR = 54;
    const padT = 24;
    const padB = 42;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const reportMonth = REPORT_DATE.slice(0, 7);

    const handleMonthPick = (monthKey: string, mode?: 'plan_fact' | 'uu_bu' | 'cashflow') => {
      setExpandedChart(null);
      setDrilldown({ type: 'month', monthKey, mode });
    };

    let title = '';
    let subtitle = '';
    let checkboxes: React.ReactNode = null;
    let svgContent: React.ReactNode = null;

    if (expandedChart === 'summary') {
      title = 'Помесячная динамика выручки и маржинальности';
      subtitle = 'Включайте и отключайте аналитические серии; нажмите на месяц для списка работ';
      const maxMoney = Math.max(
        1,
        ...monthly.map((m) =>
          Math.max(
            summarySeries.plan ? m.planMonthly : 0,
            summarySeries.factForecast ? m.factPlusForecastMonthly : 0,
            summarySeries.adjusted ? m.adjustedMonthly : 0
          )
        )
      );
      const baseMargin = analytics.totals.grossMarginPct;
      const adjMargin = analytics.totals.adjustedMarginPct;
      const marginMin = 0;
      const marginMax = Math.max(30, Math.ceil(Math.max(baseMargin, adjMargin) + 8));
      const marginPath = monthly
        .map((m, idx) => {
          const x = padL + (idx + 0.5) * (plotW / Math.max(1, monthly.length));
          const ratio = m.planMonthly > 0 ? m.adjustedMonthly / m.planMonthly : 1;
          const localMargin = Math.max(
            0,
            Math.min(marginMax, baseMargin * (0.85 + 0.15 * ratio))
          );
          const y = padT + plotH - ((localMargin - marginMin) / (marginMax - marginMin)) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

      checkboxes = (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={summarySeries.plan}
              onChange={(e) => setSummarySeries((s) => ({ ...s, plan: e.target.checked }))}
              className="accent-slate-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-slate-400 inline-block rounded-xs" />
            <span>План</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={summarySeries.factForecast}
              onChange={(e) =>
                setSummarySeries((s) => ({ ...s, factForecast: e.target.checked }))
              }
              className="accent-blue-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
            <span>Факт+прогноз</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={summarySeries.adjusted}
              onChange={(e) => setSummarySeries((s) => ({ ...s, adjusted: e.target.checked }))}
              className="accent-emerald-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-emerald-600 inline-block rounded-xs" />
            <span>После корректировки</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={summarySeries.marginPct}
              onChange={(e) => setSummarySeries((s) => ({ ...s, marginPct: e.target.checked }))}
              className="accent-amber-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-amber-600 inline-block" />
            <span>Маржа % (правая ось)</span>
          </label>
        </div>
      );

      const reportIdxM = monthly.findIndex((m) => m.month === reportMonth);
      const slotWM = plotW / Math.max(1, monthly.length);
      const xTodayModalSummary =
        reportIdxM >= 0 ? padL + (reportIdxM + 21 / 31) * slotWM : null;

      svgContent = (
        <div className="space-y-2">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[760px] h-[420px] select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={r > 0 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-600 text-[11px] font-mono"
                  >
                    {formatAxisMoney(maxMoney * r)}
                  </text>
                  {summarySeries.marginPct && (
                    <text
                      x={svgW - padR + 8}
                      y={y + 4}
                      textAnchor="start"
                      className="fill-amber-700 text-[11px] font-mono"
                    >
                      {Math.round(marginMin + (marginMax - marginMin) * r)}%
                    </text>
                  )}
                </g>
              );
            })}
            {monthly.map((m, idx) => {
              const slotW = plotW / Math.max(1, monthly.length);
              const slotX = padL + idx * slotW;
              const barW = Math.max(3, (slotW * 0.78) / 3);
              const x0 = slotX + (slotW - barW * 3) / 2;
              const hPlan = (m.planMonthly / maxMoney) * plotH;
              const hFF = (m.factPlusForecastMonthly / maxMoney) * plotH;
              const hAdj = (m.adjustedMonthly / maxMoney) * plotH;
              const isPastOrCurrent = m.month <= reportMonth;

              return (
                <g
                  key={m.month}
                  onClick={() => handleMonthPick(m.month)}
                  className="cursor-pointer"
                >
                  <rect x={slotX} y={padT} width={slotW} height={plotH} fill="transparent">
                    <title>{`${m.label} · План: ${displayCompactRub(m.planMonthly)} · Факт+прогноз: ${displayCompactRub(m.factPlusForecastMonthly)} · После корр.: ${displayCompactRub(m.adjustedMonthly)}`}</title>
                  </rect>
                  {summarySeries.plan && (
                    <rect
                      x={x0}
                      y={padT + plotH - hPlan}
                      width={barW}
                      height={hPlan}
                      fill={isPastOrCurrent ? '#94a3b8' : '#cbd5e1'}
                      fillOpacity={isPastOrCurrent ? 0.9 : 0.65}
                    />
                  )}
                  {summarySeries.factForecast && (
                    <rect
                      x={x0 + barW}
                      y={padT + plotH - hFF}
                      width={barW}
                      height={hFF}
                      fill={isPastOrCurrent ? '#2563eb' : '#93c5fd'}
                      fillOpacity={isPastOrCurrent ? 1 : 0.7}
                      stroke={!isPastOrCurrent ? '#60a5fa' : undefined}
                      strokeDasharray={!isPastOrCurrent ? '2 2' : undefined}
                    />
                  )}
                  {summarySeries.adjusted && (
                    <rect
                      x={x0 + barW * 2}
                      y={padT + plotH - hAdj}
                      width={barW}
                      height={hAdj}
                      fill={isPastOrCurrent ? '#059669' : '#6ee7b7'}
                      fillOpacity={isPastOrCurrent ? 1 : 0.65}
                      stroke={!isPastOrCurrent ? '#34d399' : undefined}
                      strokeDasharray={!isPastOrCurrent ? '2 2' : undefined}
                    />
                  )}
                  {(monthly.length <= 20 || idx % 3 === 0) && (
                    <text
                      x={slotX + slotW / 2}
                      y={svgH - 12}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-mono"
                    >
                      {m.label}
                    </text>
                  )}
                </g>
              );
            })}
            {summarySeries.marginPct && marginPath && (
              <path d={marginPath} fill="none" stroke="#d97706" strokeWidth={2.5} />
            )}
            {xTodayModalSummary !== null && (
              <g pointerEvents="none">
                <line
                  x1={xTodayModalSummary}
                  y1={padT - 6}
                  x2={xTodayModalSummary}
                  y2={padT + plotH}
                  stroke="#dc2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={xTodayModalSummary + 5}
                  y={padT + 10}
                  textAnchor="start"
                  className="fill-red-600 text-[11px] font-bold"
                >
                  Сегодня
                </text>
              </g>
            )}
          </svg>
          <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
            Сегодня: освоено{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.factRevenue)}
            </span>{' '}
            из{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.planRevenue)}
            </span>{' '}
            ({analytics.totals.planRevenue > 0
              ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                  .toFixed(1)
                  .replace('.', ',')
              : '0,0'}
            %)
          </div>
        </div>
      );
    }

    if (expandedChart === 'plan_fact') {
      title = 'Выручка план-факт: помесячные объёмы и накопленный итог';
      subtitle = 'Наложение накопленного плана и факта на общую динамику месяцев';
      const maxMonthly = Math.max(
        1,
        ...monthly.map((m) =>
          Math.max(
            planFactSeries.plan ? m.planMonthly : 0,
            planFactSeries.fact ? m.factMonthly : 0
          )
        )
      );
      const lastM = monthly[monthly.length - 1];
      const maxCum = Math.max(1, lastM?.planCumulative ?? 1, lastM?.factCumulative ?? 1);
      const xStep = plotW / Math.max(1, monthly.length - 1);

      const cumPlanPath = monthly
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.planCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
      const cumFactPath = monthly
        .filter((m) => m.month <= reportMonth)
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.factCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

      checkboxes = (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={planFactSeries.plan}
              onChange={(e) => setPlanFactSeries((s) => ({ ...s, plan: e.target.checked }))}
              className="accent-slate-500 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-slate-300 inline-block rounded-xs" />
            <span>План месяца</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={planFactSeries.fact}
              onChange={(e) => setPlanFactSeries((s) => ({ ...s, fact: e.target.checked }))}
              className="accent-blue-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
            <span>Факт месяца</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={planFactSeries.cumPlan}
              onChange={(e) => setPlanFactSeries((s) => ({ ...s, cumPlan: e.target.checked }))}
              className="accent-slate-700 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-slate-600 inline-block" />
            <span>Нарастающий план (правая ось)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={planFactSeries.cumFact}
              onChange={(e) => setPlanFactSeries((s) => ({ ...s, cumFact: e.target.checked }))}
              className="accent-emerald-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
            <span>Нарастающий факт (правая ось)</span>
          </label>
        </div>
      );

      const reportIdxPF = monthly.findIndex((m) => m.month === reportMonth);
      const slotWPF = plotW / Math.max(1, monthly.length);
      const xTodayModalPF =
        reportIdxPF >= 0 ? padL + (reportIdxPF + 21 / 31) * slotWPF : null;

      svgContent = (
        <div className="space-y-2">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[760px] h-[420px] select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={r > 0 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-600 text-[11px] font-mono"
                  >
                    {formatAxisMoney(maxMonthly * r)}
                  </text>
                  {(planFactSeries.cumPlan || planFactSeries.cumFact) && (
                    <text
                      x={svgW - padR + 8}
                      y={y + 4}
                      textAnchor="start"
                      className="fill-slate-500 text-[11px] font-mono"
                    >
                      {formatAxisMoney(maxCum * r)}
                    </text>
                  )}
                </g>
              );
            })}
            {monthly.map((m, idx) => {
              const slotW = plotW / Math.max(1, monthly.length);
              const slotX = padL + idx * slotW;
              const barW = Math.max(4, slotW * 0.68);
              const x = slotX + (slotW - barW) / 2;
              const hPlan = (m.planMonthly / maxMonthly) * plotH;
              const hFact = (m.factMonthly / maxMonthly) * plotH;
              const isPastOrCurrent = m.month <= reportMonth;
              return (
                <g
                  key={m.month}
                  onClick={() => handleMonthPick(m.month, 'plan_fact')}
                  className="cursor-pointer"
                >
                  <rect x={slotX} y={padT} width={slotW} height={plotH} fill="transparent">
                    <title>{`${m.label} · План: ${displayCompactRub(m.planMonthly)} · Факт: ${displayCompactRub(m.factMonthly)}`}</title>
                  </rect>
                  {planFactSeries.plan && (
                    <rect
                      x={x}
                      y={padT + plotH - hPlan}
                      width={barW}
                      height={hPlan}
                      fill={isPastOrCurrent ? '#94a3b8' : '#cbd5e1'}
                      fillOpacity={isPastOrCurrent ? 0.9 : 0.65}
                      stroke={!isPastOrCurrent ? '#94a3b8' : undefined}
                      strokeDasharray={!isPastOrCurrent ? '3 2' : undefined}
                    />
                  )}
                  {planFactSeries.fact && hFact > 0 && (
                    <rect x={x} y={padT + plotH - hFact} width={barW} height={hFact} fill="#2563eb" />
                  )}
                  {(monthly.length <= 20 || idx % 3 === 0) && (
                    <text
                      x={slotX + slotW / 2}
                      y={svgH - 12}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-mono"
                    >
                      {m.label}
                    </text>
                  )}
                </g>
              );
            })}
            {planFactSeries.cumPlan && cumPlanPath && (
              <path
                d={cumPlanPath}
                fill="none"
                stroke="#475569"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
            )}
            {planFactSeries.cumFact && cumFactPath && (
              <path d={cumFactPath} fill="none" stroke="#059669" strokeWidth={2.5} />
            )}
            {xTodayModalPF !== null && (
              <g pointerEvents="none">
                <line
                  x1={xTodayModalPF}
                  y1={padT - 6}
                  x2={xTodayModalPF}
                  y2={padT + plotH}
                  stroke="#dc2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={xTodayModalPF + 5}
                  y={padT + 10}
                  textAnchor="start"
                  className="fill-red-600 text-[11px] font-bold"
                >
                  Сегодня
                </text>
              </g>
            )}
          </svg>
          <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
            Сегодня: освоено{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.factRevenue)}
            </span>{' '}
            из{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.planRevenue)}
            </span>{' '}
            ({analytics.totals.planRevenue > 0
              ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                  .toFixed(1)
                  .replace('.', ',')
              : '0,0'}
            %)
          </div>
        </div>
      );
    }

    if (expandedChart === 'uu_bu') {
      const uuRows = monthly.filter((m) => m.uuMonthly > 0 || m.buMonthly > 0);
      title = 'Динамика контуров учёта: УУ, БУ и расхождение';
      subtitle = 'Сравнение оперативного управленческого учёта (УУ) и закрытых актов КС-2/КС-3 (БУ)';
      const maxVal = Math.max(
        1,
        ...uuRows.map((m) =>
          Math.max(
            uuBuSeries.uu ? m.uuMonthly : 0,
            uuBuSeries.bu ? m.buMonthly : 0,
            uuBuSeries.diff ? Math.abs(m.diffUuBu) : 0,
            uuBuSeries.plan ? m.planMonthly : 0
          )
        )
      );
      const xStep = plotW / Math.max(1, uuRows.length - 1);

      const mkLine = (getter: (m: (typeof uuRows)[number]) => number) =>
        uuRows
          .map((m, idx) => {
            const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
            const y = padT + plotH - (Math.max(0, getter(m)) / maxVal) * plotH;
            return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ');

      checkboxes = (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={uuBuSeries.uu}
              onChange={(e) => setUuBuSeries((s) => ({ ...s, uu: e.target.checked }))}
              className="accent-blue-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-blue-600 inline-block" />
            <span>УУ (управленческий)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={uuBuSeries.bu}
              onChange={(e) => setUuBuSeries((s) => ({ ...s, bu: e.target.checked }))}
              className="accent-emerald-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
            <span>БУ (бухгалтерский КС-2/КС-3)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={uuBuSeries.diff}
              onChange={(e) => setUuBuSeries((s) => ({ ...s, diff: e.target.checked }))}
              className="accent-red-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-red-400/70 inline-block rounded-xs" />
            <span>Разница |УУ − БУ|</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={uuBuSeries.plan}
              onChange={(e) => setUuBuSeries((s) => ({ ...s, plan: e.target.checked }))}
              className="accent-slate-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-slate-500 inline-block" />
            <span>План месяца</span>
          </label>
        </div>
      );

      const reportIdxUu = uuRows.findIndex((m) => m.month === reportMonth);
      const xTodayModalUu =
        uuRows.length > 0 && reportIdxUu >= 0
          ? uuRows.length === 1
            ? padL + plotW / 2
            : padL + reportIdxUu * xStep
          : uuRows.length > 0 && uuRows[uuRows.length - 1].month <= reportMonth
            ? padL + (uuRows.length - 1) * xStep
            : null;

      svgContent = (
        <div className="space-y-2">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[760px] h-[420px] select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={r > 0 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-600 text-[11px] font-mono"
                  >
                    {formatAxisMoney(maxVal * r)}
                  </text>
                </g>
              );
            })}
            {uuBuSeries.diff &&
              uuRows.map((m, idx) => {
                const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                const barW = Math.min(26, (plotW / Math.max(1, uuRows.length)) * 0.45);
                const hDiff = (Math.abs(m.diffUuBu) / maxVal) * plotH;
                return (
                  <rect
                    key={`diff-${m.month}`}
                    x={x - barW / 2}
                    y={padT + plotH - hDiff}
                    width={barW}
                    height={hDiff}
                    fill={m.isHighVarianceUuBu ? 'rgba(220,38,38,0.28)' : 'rgba(148,163,184,0.28)'}
                  />
                );
              })}
            {uuBuSeries.plan && (
              <path
                d={mkLine((m) => m.planMonthly)}
                fill="none"
                stroke="#64748b"
                strokeWidth={1.8}
                strokeDasharray="5 3"
              />
            )}
            {uuBuSeries.uu && (
              <path d={mkLine((m) => m.uuMonthly)} fill="none" stroke="#2563eb" strokeWidth={2.8} />
            )}
            {uuBuSeries.bu && (
              <path d={mkLine((m) => m.buMonthly)} fill="none" stroke="#059669" strokeWidth={2.8} />
            )}
            {uuRows.map((m, idx) => {
              const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
              return (
                <g
                  key={m.month}
                  onClick={() => handleMonthPick(m.month, 'uu_bu')}
                  className="cursor-pointer"
                >
                  <circle
                    cx={x}
                    cy={padT + plotH - (m.uuMonthly / maxVal) * plotH}
                    r={4}
                    fill={m.isHighVarianceUuBu ? '#dc2626' : '#2563eb'}
                  >
                    <title>{`${m.label} · УУ: ${displayCompactRub(m.uuMonthly)} · БУ: ${displayCompactRub(m.buMonthly)} · Разница: ${fmtSignedPct(m.diffUuBuPct)}`}</title>
                  </circle>
                  {(uuRows.length <= 18 || idx % 2 === 0) && (
                    <text
                      x={x}
                      y={svgH - 12}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-mono"
                    >
                      {m.label}
                    </text>
                  )}
                </g>
              );
            })}
            {xTodayModalUu !== null && (
              <g pointerEvents="none">
                <line
                  x1={xTodayModalUu}
                  y1={padT - 6}
                  x2={xTodayModalUu}
                  y2={padT + plotH}
                  stroke="#dc2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={xTodayModalUu > svgW - padR - 64 ? xTodayModalUu - 5 : xTodayModalUu + 5}
                  y={padT + 10}
                  textAnchor={xTodayModalUu > svgW - padR - 64 ? 'end' : 'start'}
                  className="fill-red-600 text-[11px] font-bold"
                >
                  Сегодня
                </text>
              </g>
            )}
          </svg>
          <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
            Сегодня: освоено{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.factRevenue)}
            </span>{' '}
            из{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.planRevenue)}
            </span>{' '}
            ({analytics.totals.planRevenue > 0
              ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                  .toFixed(1)
                  .replace('.', ',')
              : '0,0'}
            %)
          </div>
        </div>
      );
    }

    if (expandedChart === 'cashflow_timeline') {
      title = 'S-кривая освоения бюджета и накопленный кассовый разрыв';
      subtitle = 'Включайте нужные кривые нарастающего итога; нажмите на точку для просмотра работ месяца';
      const last = monthly[monthly.length - 1];
      let cumAdjRunning = 0;
      const cumAdjSeries = monthly.map((m) => {
        cumAdjRunning += m.adjustedMonthly;
        return cumAdjRunning;
      });
      const maxCum = Math.max(
        1,
        last?.planCumulative ?? 1,
        last?.factCumulative ?? 1,
        cumAdjRunning
      );
      const xStep = plotW / Math.max(1, monthly.length - 1);

      const planPath = monthly
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.planCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
      const factPath = monthly
        .filter((m) => m.month <= reportMonth)
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.factCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
      const adjPath = cumAdjSeries
        .map((val, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (val / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

      checkboxes = (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={cashflowSeries.cumPlan}
              onChange={(e) => setCashflowSeries((s) => ({ ...s, cumPlan: e.target.checked }))}
              className="accent-slate-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-slate-500 inline-block" />
            <span>План нарастающим</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={cashflowSeries.cumFact}
              onChange={(e) => setCashflowSeries((s) => ({ ...s, cumFact: e.target.checked }))}
              className="accent-blue-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-blue-600 inline-block" />
            <span>Факт нарастающим</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={cashflowSeries.cumAdjusted}
              onChange={(e) =>
                setCashflowSeries((s) => ({ ...s, cumAdjusted: e.target.checked }))
              }
              className="accent-emerald-600 cursor-pointer"
            />
            <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
            <span>Прогноз после корр. нарастающим</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
            <input
              type="checkbox"
              checked={cashflowSeries.cashGap}
              onChange={(e) => setCashflowSeries((s) => ({ ...s, cashGap: e.target.checked }))}
              className="accent-red-600 cursor-pointer"
            />
            <span className="w-3 h-2.5 bg-red-400/70 inline-block rounded-xs" />
            <span>|Кассовый разрыв|</span>
          </label>
        </div>
      );

      const reportIdxCF = monthly.findIndex((m) => m.month === reportMonth);
      const xTodayModalCF = reportIdxCF >= 0 ? padL + reportIdxCF * xStep : null;

      svgContent = (
        <div className="space-y-2">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[760px] h-[420px] select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={r > 0 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-600 text-[11px] font-mono"
                  >
                    {formatAxisMoney(maxCum * r)}
                  </text>
                </g>
              );
            })}
            {cashflowSeries.cashGap &&
              monthly.map((m, idx) => {
                const x = padL + idx * xStep;
                const barW = Math.max(3, (plotW / Math.max(1, monthly.length)) * 0.55);
                const hGap = (Math.abs(m.cashGap) / maxCum) * plotH;
                return (
                  <rect
                    key={`gap-${m.month}`}
                    x={x - barW / 2}
                    y={padT + plotH - hGap}
                    width={barW}
                    height={hGap}
                    fill="rgba(220,38,38,0.22)"
                  />
                );
              })}
            {cashflowSeries.cumPlan && planPath && (
              <path
                d={planPath}
                fill="none"
                stroke="#64748b"
                strokeWidth={2.2}
                strokeDasharray="5 3"
              />
            )}
            {cashflowSeries.cumAdjusted && adjPath && (
              <path
                d={adjPath}
                fill="none"
                stroke="#059669"
                strokeWidth={2.2}
                strokeDasharray="6 3"
              />
            )}
            {cashflowSeries.cumFact && factPath && (
              <path d={factPath} fill="none" stroke="#2563eb" strokeWidth={3} />
            )}
            {monthly.map((m, idx) => {
              const x = padL + idx * xStep;
              return (
                <g
                  key={m.month}
                  onClick={() => handleMonthPick(m.month, 'cashflow')}
                  className="cursor-pointer"
                >
                  <circle
                    cx={x}
                    cy={padT + plotH - (m.planCumulative / maxCum) * plotH}
                    r={3.5}
                    fill="#64748b"
                  >
                    <title>{`${m.label} · Накоп. план: ${displayCompactRub(m.planCumulative)} · Накоп. факт: ${displayCompactRub(m.factCumulative)} · Разрыв: ${displayCompactRub(m.cashGap)}`}</title>
                  </circle>
                  {(monthly.length <= 20 || idx % 3 === 0) && (
                    <text
                      x={x}
                      y={svgH - 12}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-mono"
                    >
                      {m.label}
                    </text>
                  )}
                </g>
              );
            })}
            {xTodayModalCF !== null && (
              <g pointerEvents="none">
                <line
                  x1={xTodayModalCF}
                  y1={padT - 6}
                  x2={xTodayModalCF}
                  y2={padT + plotH}
                  stroke="#dc2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={xTodayModalCF + 5}
                  y={padT + 10}
                  textAnchor="start"
                  className="fill-red-600 text-[11px] font-bold"
                >
                  Сегодня
                </text>
              </g>
            )}
          </svg>
          <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
            Сегодня: освоено{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.factRevenue)}
            </span>{' '}
            из{' '}
            <span className="font-bold text-[#111]">
              {displayCompactRub(analytics.totals.planRevenue)}
            </span>{' '}
            ({analytics.totals.planRevenue > 0
              ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                  .toFixed(1)
                  .replace('.', ',')
              : '0,0'}
            %)
          </div>
        </div>
      );
    }

    return (
      <div
        role="dialog"
        aria-modal="true"
        onClick={() => setExpandedChart(null)}
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4 sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-6xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 text-[#111]"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-[#111]">{title}</h2>
              <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
            </div>
            <button
              type="button"
              aria-label="Закрыть график"
              onClick={() => setExpandedChart(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span>Закрыть</span>
            </button>
          </div>

          <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            {checkboxes}
          </div>

          <div className="w-full overflow-x-auto">{svgContent}</div>
        </div>
      </div>
    );
  };

  // Render active section content (ONE KPI row + ONE primary chart/table + collapsible details)
  const renderActiveSection = () => {
    const monthly = analytics.monthlyRows;

    // 1. СВОДНАЯ
    if (activeSection === 'summary') {
      const svgW = 920;
      const svgH = 240;
      const padL = 62;
      const padR = 16;
      const padT = 18;
      const padB = 34;
      const plotW = svgW - padL - padR;
      const plotH = svgH - padT - padB;
      const maxVal = Math.max(
        1,
        ...monthly.map((m) =>
          Math.max(m.planMonthly, m.factPlusForecastMonthly, m.adjustedMonthly)
        )
      );

      return (
        <div className="space-y-4">
          {/* 5 Summary KPI Cards (Strictly only in Summary section) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'plan' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Выручка план
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.planRevenue)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums truncate">
                {hidePrices ? 'Скрыто' : displayMoneyRub(analytics.totals.planRevenue)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'fact_forecast' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Выручка факт+прогноз
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.factPlusForecastRevenue)}
              </div>
              <div
                className={`mt-1 text-xs font-mono font-semibold tabular-nums ${
                  analytics.totals.deviationPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                Откл.: {fmtSignedPct(analytics.totals.deviationPct)} · Факт{' '}
                {displayCompactRub(analytics.totals.factRevenue)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'adjusted' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Выручка после корректировки
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.adjustedRevenue)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                План × Коэф. проектов
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'margin' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Валовая маржа текущая %
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {fmtPct(analytics.totals.grossMarginPct)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                {displayCompactRub(analytics.totals.grossMarginRub)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'adj_margin' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Валовая маржа после корр. %
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {fmtPct(analytics.totals.adjustedMarginPct)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                С учётом постоянных расходов
              </div>
            </button>
          </div>

          {/* Primary Chart */}
          {(() => {
            const reportMonth = REPORT_DATE.slice(0, 7);
            const reportIdx = monthly.findIndex((m) => m.month === reportMonth);
            const slotW = plotW / Math.max(1, monthly.length);
            const xToday = reportIdx >= 0 ? padL + (reportIdx + 0.5) * slotW : null;
            const summaryPct =
              analytics.totals.planRevenue > 0
                ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                    .toFixed(1)
                    .replace('.', ',')
                : '0,0';
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      Помесячная динамика: План / Факт+прогноз / После корректировки
                    </h2>
                    <p className="text-xs text-slate-600">
                      Нажмите на любой месяц для детализации работ и сумм
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-slate-400 inline-block rounded-xs" />
                      <span>План</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
                      <span>Факт+прогноз</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-emerald-600 inline-block rounded-xs" />
                      <span>После корректировки</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedChart('summary')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Развернуть</span>
                    </button>
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-60 select-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                      const y = padT + plotH - r * plotH;
                      return (
                        <g key={r}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={r > 0 ? '3 3' : undefined}
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-600 text-[10px] font-mono"
                          >
                            {formatAxisMoney(maxVal * r)}
                          </text>
                        </g>
                      );
                    })}
                    {monthly.map((m, idx) => {
                      const slotX = padL + idx * slotW;
                      const barW = Math.max(2, (slotW * 0.76) / 3);
                      const x0 = slotX + (slotW - barW * 3) / 2;
                      const hPlan = (m.planMonthly / maxVal) * plotH;
                      const hFF = (m.factPlusForecastMonthly / maxVal) * plotH;
                      const hAdj = (m.adjustedMonthly / maxVal) * plotH;
                      const isFuture = m.month > reportMonth;

                      return (
                        <g
                          key={m.month}
                          onClick={() => setDrilldown({ type: 'month', monthKey: m.month })}
                          className="cursor-pointer"
                        >
                          <rect x={slotX} y={padT} width={slotW} height={plotH} fill="transparent">
                            <title>{`${m.label} · План: ${displayCompactRub(m.planMonthly)} · Факт+прогноз: ${displayCompactRub(m.factPlusForecastMonthly)} · После корр.: ${displayCompactRub(m.adjustedMonthly)}`}</title>
                          </rect>
                          <rect
                            x={x0}
                            y={padT + plotH - hPlan}
                            width={barW}
                            height={hPlan}
                            fill={isFuture ? '#cbd5e1' : '#64748b'}
                            fillOpacity={isFuture ? 0.65 : 1}
                          />
                          <rect
                            x={x0 + barW}
                            y={padT + plotH - hFF}
                            width={barW}
                            height={hFF}
                            fill={isFuture ? '#93c5fd' : '#2563eb'}
                            fillOpacity={isFuture ? 0.65 : 1}
                          />
                          <rect
                            x={x0 + barW * 2}
                            y={padT + plotH - hAdj}
                            width={barW}
                            height={hAdj}
                            fill={isFuture ? '#6ee7b7' : '#059669'}
                            fillOpacity={isFuture ? 0.65 : 1}
                          />
                          {(monthly.length <= 16 || idx % 4 === 0) && (
                            <text
                              x={slotX + slotW / 2}
                              y={svgH - 10}
                              textAnchor="middle"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {m.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {xToday !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={xToday}
                          y1={padT - 6}
                          x2={xToday}
                          y2={padT + plotH}
                          stroke="#dc2626"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                        <text
                          x={xToday > svgW - padR - 58 ? xToday - 5 : xToday + 5}
                          y={padT + 10}
                          textAnchor={xToday > svgW - padR - 58 ? 'end' : 'start'}
                          className="fill-red-600 text-[10px] font-bold"
                        >
                          Сегодня
                        </text>
                      </g>
                    )}
                  </svg>
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: освоено{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.factRevenue)}
                  </span>{' '}
                  из{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.planRevenue)}
                  </span>{' '}
                  ({summaryPct}%)
                </div>
              </div>
            );
          })()}

          {/* Primary Summary Table by Projects */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#111]">Сводная таблица по проектам</h2>
              <span className="text-xs text-slate-600">Клик по проекту → сводная объекта</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Проект</th>
                    <th className="py-2.5 px-3 text-right">План</th>
                    <th className="py-2.5 px-3 text-right">Факт+прогноз</th>
                    <th className="py-2.5 px-3 text-right">После корректировки</th>
                    <th className="py-2.5 px-4 text-right">Отклонение %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {analytics.projectSummaries.map((ps) => (
                    <tr
                      key={ps.project.id}
                      onClick={() =>
                        setDrilldown({
                          type: 'project',
                          projectId: ps.project.id,
                          titleSuffix: 'Сводная проекта',
                        })
                      }
                      className="hover:bg-blue-50/50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-blue-700 hover:underline">
                        {ps.project.name}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.periodPlan)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.periodFactPlusForecast)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.periodAdjusted)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          ps.deviationPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {fmtSignedPct(ps.deviationPct)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.planRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.factPlusForecastRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.adjustedRevenue)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        analytics.totals.deviationPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fmtSignedPct(analytics.totals.deviationPct)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            title="Матрица показателей по периодам (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />
        </div>
      );
    }

    // 2. ВЫРУЧКА ПЛАН-ФАКТ
    if (activeSection === 'plan_fact') {
      const svgW = 920;
      const svgH = 240;
      const padL = 62;
      const padR = 16;
      const padT = 18;
      const padB = 34;
      const plotW = svgW - padL - padR;
      const plotH = svgH - padT - padB;
      const maxVal = Math.max(
        1,
        ...monthly.map((m) => Math.max(m.planMonthly, m.factMonthly))
      );
      const totalDev = analytics.totals.factRevenue - analytics.totals.planRevenue;
      const totalDevPct =
        analytics.totals.planRevenue > 0
          ? (totalDev / analytics.totals.planRevenue) * 100
          : 0;

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'plan' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                План периода
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.planRevenue)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Бюджет выбранного периода</div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'fact_forecast' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Факт периода
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.factRevenue)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Освоено на сегодня
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'fact_forecast' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Отклонение ₽
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  totalDev < 0 ? 'text-red-700' : totalDev > 0 ? 'text-emerald-700' : 'text-[#111]'
                }`}
              >
                {displayCompactRub(totalDev)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Факт минус План периода</div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'fact_forecast' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Отклонение %
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  totalDevPct < 0 ? 'text-red-700' : totalDevPct > 0 ? 'text-emerald-700' : 'text-[#111]'
                }`}
              >
                {fmtSignedPct(totalDevPct)}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Выполнение плана: {fmtPct(100 + totalDevPct)}
              </div>
            </button>
          </div>

          {/* Expanded Thematic Chart ABOVE Matrix */}
          {(() => {
            const reportMonth = REPORT_DATE.slice(0, 7);
            const reportIdx = monthly.findIndex((m) => m.month === reportMonth);
            const slotW = plotW / Math.max(1, monthly.length);
            const xToday = reportIdx >= 0 ? padL + (reportIdx + 0.5) * slotW : null;
            const pfPct =
              analytics.totals.planRevenue > 0
                ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                    .toFixed(1)
                    .replace('.', ',')
                : '0,0';
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      Выручка план-факт по месяцам
                    </h2>
                    <p className="text-xs text-slate-600">
                      Гистограмма плановых и фактических объёмов · клик по столбцу открывает работы месяца
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-slate-400 inline-block rounded-xs" />
                      <span>План ₽</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
                      <span>Факт ₽</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedChart('plan_fact')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Развернуть</span>
                    </button>
                  </div>
                </div>
                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-60 select-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                      const y = padT + plotH - r * plotH;
                      return (
                        <g key={r}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={r > 0 ? '3 3' : undefined}
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-600 text-[10px] font-mono"
                          >
                            {formatAxisMoney(maxVal * r)}
                          </text>
                        </g>
                      );
                    })}
                    {monthly.map((m, idx) => {
                      const slotX = padL + idx * slotW;
                      const barW = Math.max(3, slotW * 0.68);
                      const x = slotX + (slotW - barW) / 2;
                      const hPlan = (m.planMonthly / maxVal) * plotH;
                      const hFact = (m.factMonthly / maxVal) * plotH;
                      const isFuture = m.month > reportMonth;
                      return (
                        <g
                          key={m.month}
                          onClick={() =>
                            setDrilldown({ type: 'month', monthKey: m.month, mode: 'plan_fact' })
                          }
                          className="cursor-pointer"
                        >
                          <rect x={slotX} y={padT} width={slotW} height={plotH} fill="transparent">
                            <title>{`${m.label} · План: ${displayCompactRub(m.planMonthly)} · Факт: ${displayCompactRub(m.factMonthly)}`}</title>
                          </rect>
                          <rect
                            x={x}
                            y={padT + plotH - hPlan}
                            width={barW}
                            height={hPlan}
                            fill={isFuture ? '#e2e8f0' : '#94a3b8'}
                            stroke={isFuture ? '#94a3b8' : undefined}
                            strokeDasharray={isFuture ? '3 2' : undefined}
                            fillOpacity={isFuture ? 0.65 : 0.85}
                          />
                          {hFact > 0 && (
                            <rect
                              x={x}
                              y={padT + plotH - hFact}
                              width={barW}
                              height={hFact}
                              fill="#2563eb"
                            />
                          )}
                          {(monthly.length <= 16 || idx % 4 === 0) && (
                            <text
                              x={slotX + slotW / 2}
                              y={svgH - 10}
                              textAnchor="middle"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {m.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {xToday !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={xToday}
                          y1={padT - 6}
                          x2={xToday}
                          y2={padT + plotH}
                          stroke="#dc2626"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                        <text
                          x={xToday > svgW - padR - 58 ? xToday - 5 : xToday + 5}
                          y={padT + 10}
                          textAnchor={xToday > svgW - padR - 58 ? 'end' : 'start'}
                          className="fill-red-600 text-[10px] font-bold"
                        >
                          Сегодня
                        </text>
                      </g>
                    )}
                  </svg>
                </div>
                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: освоено{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.factRevenue)}
                  </span>{' '}
                  из{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.planRevenue)}
                  </span>{' '}
                  ({pfPct}%)
                </div>
              </div>
            );
          })()}

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="plan_fact"
            title="Матрица выручки план-факт (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Collapsible 2: Project Breakdown */}
          <CollapsibleDetailPanel
            title="Разрез план-факт по проектам"
            hint={`${analytics.projectSummaries.length} объекта · клик по строке → карточка проекта`}
            isOpen={Boolean(expandedDetails['plan_fact_projects'])}
            onToggle={() => toggleDetail('plan_fact_projects')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Проект</th>
                    <th className="py-2.5 px-3 text-right">План периода ₽</th>
                    <th className="py-2.5 px-3 text-right">Факт периода ₽</th>
                    <th className="py-2.5 px-3 text-right">Отклонение ₽</th>
                    <th className="py-2.5 px-4 text-right">Выполнение %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {analytics.projectSummaries.map((ps) => {
                    const pDev = ps.periodFact - ps.periodPlan;
                    const pPct = ps.periodPlan > 0 ? (ps.periodFact / ps.periodPlan) * 100 : 0;
                    return (
                      <tr
                        key={ps.project.id}
                        onClick={() =>
                          setDrilldown({
                            type: 'project',
                            projectId: ps.project.id,
                            titleSuffix: 'План-факт по проекту',
                          })
                        }
                        className="hover:bg-blue-50/40 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-bold text-blue-700 hover:underline">
                          {ps.project.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.periodPlan)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.periodFact)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            pDev < 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {displayCompactRub(pDev)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          {fmtPct(pPct)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-2.5 px-4">Итого</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.planRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.factRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(totalDev)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtPct(
                        analytics.totals.planRevenue > 0
                          ? (analytics.totals.factRevenue / analytics.totals.planRevenue) * 100
                          : 0
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 3. УУ / БУ
    if (activeSection === 'uu_bu') {
      const uuRows = monthly.filter((m) => m.uuMonthly > 0 || m.buMonthly > 0);
      const totalUu = uuRows.reduce((s, r) => s + r.uuMonthly, 0);
      const totalBu = uuRows.reduce((s, r) => s + r.buMonthly, 0);
      const totalDiff = totalUu - totalBu;
      const totalDiffPct = totalUu > 0 ? (totalDiff / totalUu) * 100 : 0;
      const highVarianceMonths = uuRows.filter((m) => m.isHighVarianceUuBu).length;

      const svgW = 920;
      const svgH = 240;
      const padL = 62;
      const padR = 16;
      const padT = 18;
      const padB = 34;
      const plotW = svgW - padL - padR;
      const plotH = svgH - padT - padB;
      const maxVal = Math.max(
        1,
        ...uuRows.map((m) => Math.max(m.uuMonthly, m.buMonthly, Math.abs(m.diffUuBu)))
      );
      const xStep = plotW / Math.max(1, uuRows.length - 1);
      const mkLine = (getter: (m: (typeof uuRows)[number]) => number) =>
        uuRows
          .map((m, idx) => {
            const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
            const y = padT + plotH - (getter(m) / maxVal) * plotH;
            return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ');

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                УУ всего
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(totalUu)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Оперативный факт + авансы</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                БУ всего
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(totalBu)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Закрыто актами КС-2/КС-3 (Накопительная)</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Разница УУ-БУ
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(totalDiff)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                {fmtSignedPct(totalDiffPct)} от УУ
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Месяцев с расхождением &gt;5%
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  highVarianceMonths > 0 ? 'text-red-700' : 'text-[#111]'
                }`}
              >
                {formatNumberRu(highVarianceMonths)} из {formatNumberRu(uuRows.length)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Требуют закрытия КС-2/КС-3</div>
            </div>
          </div>

          {/* Primary Dual-Curve Chart (УУ and БУ) + Variance Bars ABOVE Matrix */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Сравнение контуров УУ и БУ + столбцы разницы УУ−БУ
                </h2>
                <p className="text-xs text-slate-600">
                  БУ = закрытые акты из Накопительной ведомости · красные столбцы — расхождение свыше 5%
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-blue-600 inline-block" />
                  <span>УУ</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
                  <span>БУ (КС-2/КС-3)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-2.5 bg-red-400/75 inline-block rounded-xs" />
                  <span>Разница |УУ−БУ|</span>
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedChart('uu_bu')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Развернуть</span>
                </button>
              </div>
            </div>

            {uuRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-600">
                За выбранный период закрытых операций УУ/БУ нет
              </div>
            ) : (() => {
              const reportMonthUu = REPORT_DATE.slice(0, 7);
              const cutIdxUu = uuRows.findIndex((m) => m.month === reportMonthUu);
              const xTodayUu =
                cutIdxUu >= 0
                  ? uuRows.length === 1
                    ? padL + plotW / 2
                    : padL + cutIdxUu * xStep
                  : uuRows[uuRows.length - 1].month < reportMonthUu
                    ? padL + plotW
                    : null;
              return (
                <div className="space-y-2">
                  <div className="w-full overflow-x-auto">
                    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-60 select-none">
                      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                        const y = padT + plotH - r * plotH;
                        return (
                          <g key={r}>
                            <line
                              x1={padL}
                              y1={y}
                              x2={svgW - padR}
                              y2={y}
                              stroke="#e2e8f0"
                              strokeDasharray={r > 0 ? '3 3' : undefined}
                            />
                            <text
                              x={padL - 6}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {formatAxisMoney(maxVal * r)}
                            </text>
                          </g>
                        );
                      })}
                      {/* Variance bars |УУ - БУ| */}
                      {uuRows.map((m, idx) => {
                        const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                        const barW = Math.min(24, (plotW / Math.max(1, uuRows.length)) * 0.48);
                        const hDiff = (Math.abs(m.diffUuBu) / maxVal) * plotH;
                        return (
                          <rect
                            key={`diffbar-${m.month}`}
                            x={x - barW / 2}
                            y={padT + plotH - hDiff}
                            width={barW}
                            height={hDiff}
                            fill={m.isHighVarianceUuBu ? 'rgba(220,38,38,0.28)' : 'rgba(148,163,184,0.28)'}
                          />
                        );
                      })}
                      <path d={mkLine((m) => m.uuMonthly)} fill="none" stroke="#2563eb" strokeWidth={2.6} />
                      <path d={mkLine((m) => m.buMonthly)} fill="none" stroke="#059669" strokeWidth={2.6} />
                      {uuRows.map((m, idx) => {
                        const x = uuRows.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                        return (
                          <g
                            key={m.month}
                            onClick={() =>
                              setDrilldown({ type: 'month', monthKey: m.month, mode: 'uu_bu' })
                            }
                            className="cursor-pointer"
                          >
                            <circle
                              cx={x}
                              cy={padT + plotH - (m.uuMonthly / maxVal) * plotH}
                              r={3.5}
                              fill={m.isHighVarianceUuBu ? '#dc2626' : '#2563eb'}
                            >
                              <title>{`${m.label} · УУ: ${displayCompactRub(m.uuMonthly)} · БУ: ${displayCompactRub(m.buMonthly)} · Разница: ${fmtSignedPct(m.diffUuBuPct)}`}</title>
                            </circle>
                            <circle
                              cx={x}
                              cy={padT + plotH - (m.buMonthly / maxVal) * plotH}
                              r={3}
                              fill="#059669"
                            />
                            {(uuRows.length <= 14 || idx % 2 === 0) && (
                              <text
                                x={x}
                                y={svgH - 10}
                                textAnchor="middle"
                                className="fill-slate-600 text-[10px] font-mono"
                              >
                                {m.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {xTodayUu !== null && (
                        <g pointerEvents="none">
                          <line
                            x1={xTodayUu}
                            y1={padT - 6}
                            x2={xTodayUu}
                            y2={padT + plotH}
                            stroke="#dc2626"
                            strokeWidth={2}
                            strokeDasharray="4 3"
                          />
                          <text
                            x={xTodayUu > svgW - padR - 58 ? xTodayUu - 5 : xTodayUu + 5}
                            y={padT + 10}
                            textAnchor={xTodayUu > svgW - padR - 58 ? 'end' : 'start'}
                            className="fill-red-600 text-[10px] font-bold"
                          >
                            Сегодня
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>
                  <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                    Сегодня: УУ{' '}
                    <span className="font-bold text-[#111]">{displayCompactRub(totalUu)}</span> · БУ
                    (акты КС-2/КС-3){' '}
                    <span className="font-bold text-emerald-700">{displayCompactRub(totalBu)}</span>{' '}
                    · разница{' '}
                    <span className="font-bold text-red-700">
                      {displayCompactRub(totalDiff)} ({fmtSignedPct(totalDiffPct)})
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="uu_bu"
            title="Матрица показателей УУ / БУ по периодам (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Collapsible 2: Explanation of Contours */}
          <CollapsibleDetailPanel
            title="Пояснение контуров УУ и БУ"
            hint="Методика учёта и причины расхождений"
            isOpen={Boolean(expandedDetails['uu_bu_info'])}
            onToggle={() => toggleDetail('uu_bu_info')}
          >
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-bold text-[#111]">Управленческий учёт (УУ)</div>
                <p>
                  Отражает оперативное выполнение работ с площадки, подтверждённое прорабами и менеджером в графике, а также выданные подрядчикам авансы в реальном времени.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-bold text-[#111]">Бухгалтерский учёт (БУ)</div>
                <p>
                  Фиксирует только документально закрытые и подписанные заказчиком/подрядчиком акты выполненных работ по формам КС-2 и КС-3. Разница более 5% сигнализирует о незакрытом актировании.
                </p>
              </div>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 4. КОРРЕКТИРОВКА ПРОГНОЗА
    if (activeSection === 'forecast_adj') {
      const avgCoeff =
        analytics.totals.planRevenue > 0
          ? analytics.totals.adjustedRevenue / analytics.totals.planRevenue
          : 1;
      const cutRub = analytics.totals.planRevenue - analytics.totals.adjustedRevenue;

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Средний коэффициент
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {avgCoeff.toFixed(2).replace('.', ',')}
              </div>
              <div className="mt-1 text-xs text-slate-600">Взвешенный по портфелю</div>
            </div>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'plan' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                План
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.planRevenue)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Базовый план выручки</div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'adjusted' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Прогноз после корр.
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.adjustedRevenue)}
              </div>
              <div className="mt-1 text-xs text-slate-600">План × Коэффициент</div>
            </button>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Срезано ₽
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-red-700 tabular-nums">
                {displayCompactRub(cutRub)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Резерв корректировки ({fmtPct((1 - avgCoeff) * 100)})
              </div>
            </div>
          </div>

          {/* Expanded Line Chart: Plan vs Adjusted Forecast over Time */}
          {(() => {
            const svgW = 920;
            const svgH = 230;
            const padL = 62;
            const padR = 16;
            const padT = 18;
            const padB = 34;
            const plotW = svgW - padL - padR;
            const plotH = svgH - padT - padB;
            const maxVal = Math.max(
              1,
              ...monthly.map((m) => Math.max(m.planMonthly, m.adjustedMonthly))
            );
            const xStep = plotW / Math.max(1, monthly.length - 1);
            const reportMonth = REPORT_DATE.slice(0, 7);
            const reportIdx = monthly.findIndex((m) => m.month === reportMonth);
            const xToday =
              reportIdx >= 0
                ? monthly.length === 1
                  ? padL + plotW / 2
                  : padL + reportIdx * xStep
                : null;
            const mkLine = (getter: (m: (typeof monthly)[number]) => number) =>
              monthly
                .map((m, idx) => {
                  const x = monthly.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                  const y = padT + plotH - (getter(m) / maxVal) * plotH;
                  return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                })
                .join(' ');
            const planPastPath = monthly
              .filter((m) => m.month <= reportMonth)
              .map((m, idx) => {
                const x = monthly.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                const y = padT + plotH - (m.planMonthly / maxVal) * plotH;
                return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
              })
              .join(' ');
            const adjPastPath = monthly
              .filter((m) => m.month <= reportMonth)
              .map((m, idx) => {
                const x = monthly.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                const y = padT + plotH - (m.adjustedMonthly / maxVal) * plotH;
                return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
              })
              .join(' ');

            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      Динамика: Базовый план vs Прогноз после корректировки
                    </h2>
                    <p className="text-xs text-slate-600">
                      Сравнение базового плана графика и скорректированного прогноза во времени
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-0.5 bg-slate-500 inline-block" />
                      <span>План ₽</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
                      <span>После корректировки ₽</span>
                    </span>
                  </div>
                </div>
                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-56 select-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                      const y = padT + plotH - r * plotH;
                      return (
                        <g key={r}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={r > 0 ? '3 3' : undefined}
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-600 text-[10px] font-mono"
                          >
                            {formatAxisMoney(maxVal * r)}
                          </text>
                        </g>
                      );
                    })}
                    {/* Future portion dashed/lighter */}
                    <path
                      d={mkLine((m) => m.planMonthly)}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                    />
                    <path
                      d={mkLine((m) => m.adjustedMonthly)}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                    {/* Past up to cutoff saturated solid */}
                    {planPastPath && (
                      <path d={planPastPath} fill="none" stroke="#475569" strokeWidth={2.4} />
                    )}
                    {adjPastPath && (
                      <path d={adjPastPath} fill="none" stroke="#059669" strokeWidth={2.6} />
                    )}
                    {monthly.map((m, idx) => {
                      const x = monthly.length === 1 ? padL + plotW / 2 : padL + idx * xStep;
                      return (
                        <g
                          key={m.month}
                          onClick={() => setDrilldown({ type: 'month', monthKey: m.month })}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={x}
                            cy={padT + plotH - (m.planMonthly / maxVal) * plotH}
                            r={2.5}
                            fill={m.month <= reportMonth ? '#475569' : '#94a3b8'}
                          >
                            <title>{`${m.label} · План: ${displayCompactRub(m.planMonthly)} · После корр.: ${displayCompactRub(m.adjustedMonthly)}`}</title>
                          </circle>
                          {(monthly.length <= 16 || idx % 4 === 0) && (
                            <text
                              x={x}
                              y={svgH - 10}
                              textAnchor="middle"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {m.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {xToday !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={xToday}
                          y1={padT - 6}
                          x2={xToday}
                          y2={padT + plotH}
                          stroke="#dc2626"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                        <text
                          x={xToday > svgW - padR - 58 ? xToday - 5 : xToday + 5}
                          y={padT + 10}
                          textAnchor={xToday > svgW - padR - 58 ? 'end' : 'start'}
                          className="fill-red-600 text-[10px] font-bold"
                        >
                          Сегодня
                        </text>
                      </g>
                    )}
                  </svg>
                </div>
                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: план{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.planRevenue)}
                  </span>{' '}
                  · после корректировки (коэф. {avgCoeff.toFixed(2).replace('.', ',')}){' '}
                  <span className="font-bold text-emerald-700">
                    {displayCompactRub(analytics.totals.adjustedRevenue)}
                  </span>{' '}
                  · срезано <span className="font-bold text-red-700">{displayCompactRub(cutRub)}</span>
                </div>
              </div>
            );
          })()}

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="forecast_adj"
            title="Матрица скорректированного прогноза (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Projects Coefficients Summary Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Корректировка прогноза выручки по коэффициенту (0,50–1,00)
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Редактирование коэффициента доступно только Руководителю проекта и Менеджеру в их разделах.
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-700">Только просмотр</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Проект</th>
                    <th className="py-2.5 px-3 text-right">Коэффициент</th>
                    <th className="py-2.5 px-3 text-right">План ₽</th>
                    <th className="py-2.5 px-3 text-right">Прогноз после корр. ₽</th>
                    <th className="py-2.5 px-4 text-right">Корректировка ₽</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {analytics.projectSummaries.map((ps) => {
                    const delta = ps.periodAdjusted - ps.periodPlan;
                    return (
                      <tr
                        key={ps.project.id}
                        onClick={() =>
                          setDrilldown({
                            type: 'project',
                            projectId: ps.project.id,
                            titleSuffix: 'Скорректированный прогноз',
                          })
                        }
                        className="hover:bg-blue-50/40 cursor-pointer"
                      >
                        <td className="py-3 px-4 font-bold text-blue-700 hover:underline">
                          {ps.project.name}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums">
                          {ps.project.forecastCoefficient.toFixed(2).replace('.', ',')}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.periodPlan)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.periodAdjusted)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                          {displayCompactRub(delta)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {avgCoeff.toFixed(2).replace('.', ',')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.planRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.adjustedRevenue)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(
                        analytics.totals.adjustedRevenue - analytics.totals.planRevenue
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    // 5. ВЫПОЛНЕНИЕ ГОДОВОГО ПЛАНА
    if (activeSection === 'annual_plan') {
      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                План года ({selectedYear})
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(annualData.totals.yearPlan)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Годовой объём по графику</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Факт с начала года
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(annualData.totals.yearFactYtd)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Освоено за {selectedYear} год</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Прогноз до конца года
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(annualData.totals.yearForecastRem)}
              </div>
              <div className="mt-1 text-xs text-slate-600">План остатка до 31.12.{selectedYear}</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                % выполнения
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {fmtPct(annualData.totals.pctFact)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Ожидание: {displayCompactRub(annualData.totals.yearExpected)}
              </div>
            </div>
          </div>

          {/* Year Switcher Bar */}
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#111]">
                Выполнение годового плана ({selectedYear} год)
              </h2>
              <p className="text-xs text-slate-600">
                Сравнение годового лимита, факта с начала года и прогноза освоения до 31.12.{selectedYear}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {availableYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    selectedYear === yr
                      ? 'bg-white text-[#111] shadow-xs'
                      : 'text-slate-700 hover:text-[#111]'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Expanded Charts ABOVE Matrix: By Years + Monthly inside Selected Year */}
          {(() => {
            const reportMonth = REPORT_DATE.slice(0, 7);
            const reportYear = REPORT_DATE.slice(0, 4);
            const maxYearBar = Math.max(
              1,
              ...yearlyChartRows.map((y) => Math.max(y.plan, y.fact + y.forecastRem))
            );
            const yrPlotW = 460 - 54 - 12;
            const yrSlotW = yrPlotW / Math.max(1, yearlyChartRows.length);
            const cutYearIdx = yearlyChartRows.findIndex((y) => y.year === reportYear);
            const xTodayYears = cutYearIdx >= 0 ? 54 + (cutYearIdx + 0.5) * yrSlotW : null;

            const maxMoVal = Math.max(
              1,
              ...annualData.monthlyRows.map((m) => Math.max(m.plan, m.fact + m.forecastRem))
            );
            const moPlotW = 540 - 54 - 12;
            const moSlotW = moPlotW / 12;
            const yrCutIdx =
              selectedYear === reportYear
                ? annualData.monthlyRows.findIndex((m) => m.month === reportMonth)
                : -1;
            const xTodayMo = yrCutIdx >= 0 ? 54 + (yrCutIdx + 0.5) * moSlotW : null;

            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      План / Факт / Прогноз по годам и внутри {selectedYear} года
                    </h2>
                    <p className="text-xs text-slate-600">
                      Клик по столбцу года переключает детализацию месяцев выбранного года
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-slate-400 inline-block rounded-xs" />
                      <span>План</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
                      <span>Факт</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-emerald-500/80 inline-block rounded-xs" />
                      <span>Прогноз остатка</span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {/* Left: All Years */}
                  <div className="border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-[#111] mb-1">По годам портфеля</div>
                    <svg viewBox="0 0 460 210" className="w-full h-52 select-none">
                      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                        const y = 16 + 155 * (1 - r);
                        return (
                          <g key={r}>
                            <line
                              x1={54}
                              y1={y}
                              x2={448}
                              y2={y}
                              stroke="#e2e8f0"
                              strokeDasharray={r > 0 ? '3 3' : undefined}
                            />
                            <text
                              x={48}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {formatAxisMoney(maxYearBar * r)}
                            </text>
                          </g>
                        );
                      })}
                      {yearlyChartRows.map((yRow, idx) => {
                        const sx = 54 + idx * yrSlotW;
                        const bw = Math.min(16, yrSlotW * 0.27);
                        const x0 = sx + (yrSlotW - bw * 3 - 4) / 2;
                        const hPlan = (yRow.plan / maxYearBar) * 155;
                        const hFact = (yRow.fact / maxYearBar) * 155;
                        const hFore = (yRow.forecastRem / maxYearBar) * 155;
                        const isSelected = yRow.year === selectedYear;
                        return (
                          <g
                            key={yRow.year}
                            onClick={() => setSelectedYear(yRow.year)}
                            className="cursor-pointer"
                          >
                            {isSelected && (
                              <rect
                                x={sx + 2}
                                y={12}
                                width={yrSlotW - 4}
                                height={162}
                                fill="rgba(37,99,235,0.06)"
                                stroke="#93c5fd"
                                rx={4}
                              />
                            )}
                            <rect
                              x={x0}
                              y={16 + 155 - hPlan}
                              width={bw}
                              height={hPlan}
                              fill="#94a3b8"
                            >
                              <title>{`${yRow.year} · План: ${displayCompactRub(yRow.plan)}`}</title>
                            </rect>
                            <rect
                              x={x0 + bw + 2}
                              y={16 + 155 - hFact}
                              width={bw}
                              height={hFact}
                              fill="#2563eb"
                            >
                              <title>{`${yRow.year} · Факт: ${displayCompactRub(yRow.fact)}`}</title>
                            </rect>
                            <rect
                              x={x0 + (bw + 2) * 2}
                              y={16 + 155 - hFore}
                              width={bw}
                              height={hFore}
                              fill="#10b981"
                              fillOpacity={0.75}
                            >
                              <title>{`${yRow.year} · Прогноз: ${displayCompactRub(yRow.forecastRem)}`}</title>
                            </rect>
                            <text
                              x={sx + yrSlotW / 2}
                              y={192}
                              textAnchor="middle"
                              className={`text-[10px] font-mono ${
                                isSelected ? 'fill-blue-700 font-bold' : 'fill-slate-600'
                              }`}
                            >
                              {yRow.year}
                            </text>
                          </g>
                        );
                      })}
                      {xTodayYears !== null && (
                        <g pointerEvents="none">
                          <line
                            x1={xTodayYears}
                            y1={10}
                            x2={xTodayYears}
                            y2={171}
                            stroke="#dc2626"
                            strokeWidth={2}
                            strokeDasharray="4 3"
                          />
                          <text
                            x={xTodayYears + 4}
                            y={22}
                            textAnchor="start"
                            className="fill-red-600 text-[10px] font-bold"
                          >
                            Сегодня
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>

                  {/* Right: Selected Year Monthly */}
                  <div className="border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-[#111] mb-1">
                      Внутри {selectedYear} года по месяцам
                    </div>
                    <svg viewBox="0 0 540 210" className="w-full h-52 select-none">
                      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                        const y = 16 + 155 * (1 - r);
                        return (
                          <g key={r}>
                            <line
                              x1={54}
                              y1={y}
                              x2={528}
                              y2={y}
                              stroke="#e2e8f0"
                              strokeDasharray={r > 0 ? '3 3' : undefined}
                            />
                            <text
                              x={48}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {formatAxisMoney(maxMoVal * r)}
                            </text>
                          </g>
                        );
                      })}
                      {annualData.monthlyRows.map((m, idx) => {
                        const slotX = 54 + idx * moSlotW;
                        const barW = Math.min(11, moSlotW * 0.27);
                        const x0 = slotX + (moSlotW - barW * 3 - 2) / 2;
                        const hPlan = (m.plan / maxMoVal) * 155;
                        const hFact = (m.fact / maxMoVal) * 155;
                        const hFore = (m.forecastRem / maxMoVal) * 155;
                        return (
                          <g
                            key={m.month}
                            onClick={() => setDrilldown({ type: 'month', monthKey: m.month })}
                            className="cursor-pointer"
                          >
                            <rect
                              x={x0}
                              y={16 + 155 - hPlan}
                              width={barW}
                              height={hPlan}
                              fill="#94a3b8"
                            />
                            <rect
                              x={x0 + barW + 1}
                              y={16 + 155 - hFact}
                              width={barW}
                              height={hFact}
                              fill="#2563eb"
                            />
                            <rect
                              x={x0 + (barW + 1) * 2}
                              y={16 + 155 - hFore}
                              width={barW}
                              height={hFore}
                              fill="#10b981"
                              fillOpacity={0.75}
                            />
                            <text
                              x={slotX + moSlotW / 2}
                              y={192}
                              textAnchor="middle"
                              className="fill-slate-600 text-[9px] font-mono"
                            >
                              {m.label.slice(0, 3)}
                            </text>
                          </g>
                        );
                      })}
                      {xTodayMo !== null && (
                        <g pointerEvents="none">
                          <line
                            x1={xTodayMo}
                            y1={10}
                            x2={xTodayMo}
                            y2={171}
                            stroke="#dc2626"
                            strokeWidth={2}
                            strokeDasharray="4 3"
                          />
                          <text
                            x={xTodayMo + 4}
                            y={22}
                            textAnchor="start"
                            className="fill-red-600 text-[10px] font-bold"
                          >
                            Сегодня
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня ({selectedYear} г.): план{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(annualData.totals.yearPlan)}
                  </span>{' '}
                  · факт{' '}
                  <span className="font-bold text-blue-700">
                    {displayCompactRub(annualData.totals.yearFactYtd)}
                  </span>{' '}
                  · прогноз до конца года{' '}
                  <span className="font-bold text-emerald-700">
                    {displayCompactRub(annualData.totals.yearForecastRem)}
                  </span>{' '}
                  ({fmtPct(annualData.totals.pctFact)})
                </div>
              </div>
            );
          })()}

          {/* Primary Power BI Hierarchy Matrix (Year frame across all years OR Quarter/Month inside selectedYear) */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            yearFilter={annualMatrixTimeframe === 'year' ? undefined : selectedYear}
            timeframe={annualMatrixTimeframe}
            onTimeframeChange={setAnnualMatrixTimeframe}
            mode="annual_plan"
            title={
              annualMatrixTimeframe === 'year'
                ? 'Матрица годового плана по годам (Портфель → Проект → Раздел → Работа)'
                : `Матрица годового плана ${selectedYear} (Портфель → Проект → Раздел → Работа)`
            }
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Collapsed Detail 1: Project Breakdown */}
          <CollapsibleDetailPanel
            title={`Сводка годового плана ${selectedYear} по объектам`}
            hint={`${annualData.rows.length} объекта · клик по строке → карточка проекта`}
            isOpen={Boolean(expandedDetails['annual_projects'])}
            onToggle={() => toggleDetail('annual_projects')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Проект</th>
                    <th className="py-2.5 px-3 text-right">План {selectedYear} года ₽</th>
                    <th className="py-2.5 px-3 text-right">Факт с начала года ₽</th>
                    <th className="py-2.5 px-3 text-right">Прогноз до конца года ₽</th>
                    <th className="py-2.5 px-3 text-right">Ожидание за год ₽</th>
                    <th className="py-2.5 px-4 text-right">% выполнения факта</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {annualData.rows.map((r) => (
                    <tr
                      key={r.project.id}
                      onClick={() =>
                        setDrilldown({
                          type: 'project',
                          projectId: r.project.id,
                          titleSuffix: `Годовой план ${selectedYear}`,
                        })
                      }
                      className="hover:bg-blue-50/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-blue-700 hover:underline">
                        {r.project.name}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(r.yearPlan)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(r.yearFactYtd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(r.yearForecastRem)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(r.yearExpected)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                        {fmtPct(r.pctFact)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(annualData.totals.yearPlan)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-blue-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(annualData.totals.yearFactYtd)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(annualData.totals.yearForecastRem)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(annualData.totals.yearExpected)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtPct(annualData.totals.pctFact)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 6. ВАЛОВАЯ МАРЖА
    if (activeSection === 'gross_margin') {
      const sortedMargin = [...analytics.projectSummaries].sort((a, b) =>
        marginSortAsc
          ? a.grossMarginPct - b.grossMarginPct
          : b.grossMarginPct - a.grossMarginPct
      );
      const bestFirst = [...analytics.projectSummaries].sort(
        (a, b) => b.grossMarginPct - a.grossMarginPct
      );
      const bestProject = bestFirst[0];
      const worstProject = bestFirst[bestFirst.length - 1];

      const factMarginTotal = sortedMargin.reduce((s, r) => s + r.factMarginRub, 0);
      const remMarginTotal = sortedMargin.reduce(
        (s, r) => s + r.forecastRemainingMarginRub,
        0
      );

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'margin' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Маржа портфеля %
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {fmtPct(analytics.totals.grossMarginPct)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Выручка минус прямые расходы</div>
            </button>

            <button
              type="button"
              onClick={() => setDrilldown({ type: 'kpi', key: 'margin' })}
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Маржа ₽
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.grossMarginRub)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Прямые расходы: {displayCompactRub(analytics.totals.directCost)}
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                bestProject &&
                setDrilldown({
                  type: 'project',
                  projectId: bestProject.project.id,
                  titleSuffix: 'Валовая маржа',
                })
              }
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Лучший проект
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-emerald-700 tabular-nums">
                {bestProject ? fmtPct(bestProject.grossMarginPct) : '—'}
              </div>
              <div className="mt-1 text-xs text-[#111] font-medium truncate">
                {bestProject?.project.name || '—'}
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                worstProject &&
                setDrilldown({
                  type: 'project',
                  projectId: worstProject.project.id,
                  titleSuffix: 'Валовая маржа',
                })
              }
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Худший проект
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  worstProject && worstProject.grossMarginPct < 0 ? 'text-red-700' : 'text-[#111]'
                }`}
              >
                {worstProject ? fmtPct(worstProject.grossMarginPct) : '—'}
              </div>
              <div className="mt-1 text-xs text-[#111] font-medium truncate">
                {worstProject?.project.name || '—'}
              </div>
            </button>
          </div>

          {/* Expanded Charts ABOVE Matrix: Margin % by Project + Waterfall */}
          {(() => {
            const rev = analytics.totals.planRevenue;
            const cost = analytics.totals.directCost;
            const margin = analytics.totals.grossMarginRub;
            const maxBar = Math.max(1, rev, cost, Math.abs(margin));
            const maxPct = Math.max(
              25,
              ...sortedMargin.map((p) => Math.ceil(Math.abs(p.grossMarginPct) + 5))
            );
            const hRev = (rev / maxBar) * 135;
            const hCost = (cost / maxBar) * 135;
            const hMargin = (Math.abs(margin) / maxBar) * 135;
            const yMarginTop = margin >= 0 ? 155 - hMargin : 155;

            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left: Margin % by Project */}
                  <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="text-xs font-bold text-[#111]">
                      Валовая маржа % по проектам
                    </div>
                    <div className="space-y-2 pt-1">
                      {sortedMargin.map((ps) => {
                        const wPct = Math.min(100, (Math.abs(ps.grossMarginPct) / maxPct) * 100);
                        const isNeg = ps.grossMarginPct < 0;
                        return (
                          <button
                            key={ps.project.id}
                            type="button"
                            onClick={() =>
                              setDrilldown({
                                type: 'project',
                                projectId: ps.project.id,
                                titleSuffix: 'Валовая маржа',
                              })
                            }
                            className="w-full text-left space-y-1 cursor-pointer hover:bg-slate-50 p-1 rounded"
                          >
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="font-semibold text-[#111] truncate">
                                {ps.project.name}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums shrink-0 ${
                                  isNeg ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {fmtPct(ps.grossMarginPct)} ({displayCompactRub(ps.grossMarginRub)})
                              </span>
                            </div>
                            <div className="h-3 w-full bg-slate-100 rounded overflow-hidden">
                              <div
                                className={`h-full rounded ${
                                  isNeg ? 'bg-red-600' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${Math.max(3, wPct)}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Waterfall Выручка -> Прямые расходы -> Маржа */}
                  <div className="border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-[#111] mb-1">
                      Водопад: Выручка → Прямые расходы → Валовая маржа
                    </div>
                    <svg viewBox="0 0 420 195" className="w-full h-44 select-none">
                      {[0, 0.5, 1].map((r) => {
                        const y = 20 + 135 * (1 - r);
                        return (
                          <g key={r}>
                            <line
                              x1={56}
                              y1={y}
                              x2={406}
                              y2={y}
                              stroke="#e2e8f0"
                              strokeDasharray={r > 0 ? '3 3' : undefined}
                            />
                            <text
                              x={50}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {formatAxisMoney(maxBar * r)}
                            </text>
                          </g>
                        );
                      })}
                      {/* Bar 1: Revenue */}
                      <rect x={85} y={155 - hRev} width={68} height={hRev} fill="#2563eb" rx={2} />
                      <text
                        x={119}
                        y={155 - hRev - 5}
                        textAnchor="middle"
                        className="fill-[#111] text-[10px] font-mono font-bold"
                      >
                        {displayCompactRub(rev)}
                      </text>
                      <text x={119} y={175} textAnchor="middle" className="fill-slate-700 text-[10px]">
                        Выручка
                      </text>

                      {/* Connector 1 -> 2 */}
                      <line
                        x1={153}
                        y1={155 - hRev}
                        x2={200}
                        y2={155 - hRev}
                        stroke="#94a3b8"
                        strokeDasharray="3 2"
                      />

                      {/* Bar 2: Direct Cost step down */}
                      <rect
                        x={200}
                        y={155 - hRev}
                        width={68}
                        height={Math.min(hCost, hRev)}
                        fill="#f59e0b"
                        rx={2}
                      />
                      <text
                        x={234}
                        y={155 - hRev - 5}
                        textAnchor="middle"
                        className="fill-amber-800 text-[10px] font-mono font-bold"
                      >
                        −{displayCompactRub(cost)}
                      </text>
                      <text x={234} y={175} textAnchor="middle" className="fill-slate-700 text-[10px]">
                        Прямые расх.
                      </text>

                      {/* Connector 2 -> 3 */}
                      <line
                        x1={268}
                        y1={155 - hMargin}
                        x2={315}
                        y2={155 - hMargin}
                        stroke="#94a3b8"
                        strokeDasharray="3 2"
                      />

                      {/* Bar 3: Gross Margin */}
                      <rect
                        x={315}
                        y={yMarginTop}
                        width={68}
                        height={Math.max(4, hMargin)}
                        fill={margin >= 0 ? '#059669' : '#dc2626'}
                        rx={2}
                      />
                      <text
                        x={349}
                        y={yMarginTop - 5}
                        textAnchor="middle"
                        className={`text-[10px] font-mono font-bold ${
                          margin >= 0 ? 'fill-emerald-700' : 'fill-red-700'
                        }`}
                      >
                        {displayCompactRub(margin)}
                      </text>
                      <text x={349} y={175} textAnchor="middle" className="fill-slate-700 text-[10px]">
                        Маржа ({fmtPct(analytics.totals.grossMarginPct)})
                      </text>
                    </svg>
                  </div>
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: выручка{' '}
                  <span className="font-bold text-[#111]">{displayCompactRub(rev)}</span> · прямые
                  расходы <span className="font-bold text-[#111]">{displayCompactRub(cost)}</span> ·
                  валовая маржа{' '}
                  <span className="font-bold text-emerald-700">
                    {displayCompactRub(margin)} ({fmtPct(analytics.totals.grossMarginPct)})
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="gross_margin"
            title="Матрица валовой маржи (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Primary Table: Gross Margin Rating */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Рейтинг валовой маржи по проектам
                </h2>
                <p className="text-xs text-slate-600">
                  Нажмите на проект для анализа маржинальности по разделам WBS
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarginSortAsc((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded text-[#111] cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowDownUp className="w-3.5 h-3.5" />
                <span>{marginSortAsc ? 'Сначала низкая маржа' : 'Сначала высокая маржа'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Проект</th>
                    <th className="py-2.5 px-3 text-right">Выручка (План) ₽</th>
                    <th className="py-2.5 px-3 text-right">Прямые расходы ₽</th>
                    <th className="py-2.5 px-3 text-right">Валовая маржа ₽</th>
                    <th className="py-2.5 px-4 text-right">Маржа %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedMargin.map((ps) => (
                    <tr
                      key={ps.project.id}
                      onClick={() =>
                        setDrilldown({
                          type: 'project',
                          projectId: ps.project.id,
                          titleSuffix: 'Валовая маржа и разделы WBS',
                        })
                      }
                      className="hover:bg-blue-50/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-blue-700 hover:underline">
                        {ps.project.name}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.periodPlan)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.directCost)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          ps.grossMarginRub >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {displayCompactRub(ps.grossMarginRub)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          ps.grossMarginPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {fmtPct(ps.grossMarginPct)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.planRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.directCost)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.grossMarginRub)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {fmtPct(analytics.totals.grossMarginPct)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Collapsible 1: Direct Costs Structure */}
          <CollapsibleDetailPanel
            title="Структура прямых расходов по подрядчикам"
            hint={`Топ ${Math.min(10, analytics.contractors.length)} пакетов`}
            isOpen={Boolean(expandedDetails['margin_costs'])}
            onToggle={() => toggleDetail('margin_costs')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2 px-4">Подрядчик</th>
                    <th className="py-2 px-3 text-right">Договор ₽</th>
                    <th className="py-2 px-3 text-right">Прямые расходы ₽</th>
                    <th className="py-2 px-4 text-right">Доля расходов %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[...analytics.contractors]
                    .sort((a, b) => b.directCost - a.directCost)
                    .slice(0, 10)
                    .map((c) => {
                      const costShare =
                        c.contractPlan > 0 ? (c.directCost / c.contractPlan) * 100 : 0;
                      return (
                        <tr
                          key={c.contractorId}
                          onClick={() =>
                            setDrilldown({ type: 'contractor', contractorId: c.contractorId })
                          }
                          className="hover:bg-blue-50/40 cursor-pointer"
                        >
                          <td className="py-2 px-4 font-semibold text-blue-700 hover:underline">
                            {c.contractorName}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {displayCompactRub(c.contractPlan)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {displayCompactRub(c.directCost)}
                          </td>
                          <td
                            className={`py-2 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                              costShare > 100 ? 'text-red-700' : 'text-[#111]'
                            }`}
                          >
                            {fmtPct(costShare)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>

          {/* Collapsible 2: Remaining Margin Forecast */}
          <CollapsibleDetailPanel
            title="Прогноз маржи на остаток работ"
            hint="Разделение маржи на уже освоенный факт и остаток графика"
            isOpen={Boolean(expandedDetails['margin_remaining'])}
            onToggle={() => toggleDetail('margin_remaining')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2 px-4">Проект</th>
                    <th className="py-2 px-3 text-right">Маржа факт ₽</th>
                    <th className="py-2 px-3 text-right">Прогноз маржи на остаток ₽</th>
                    <th className="py-2 px-4 text-right">Всего валовая маржа ₽</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedMargin.map((ps) => (
                    <tr key={ps.project.id} className="hover:bg-slate-50">
                      <td className="py-2 px-4 font-semibold text-[#111]">{ps.project.name}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.factMarginRub)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.forecastRemainingMarginRub)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {displayCompactRub(ps.grossMarginRub)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-2.5 px-4">Итого</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(factMarginTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(remMarginTotal)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(analytics.totals.grossMarginRub)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 7. ПРИБЫЛЬ / УБЫТОК — РЕЙТИНГ
    if (activeSection === 'pnl_rating') {
      const worstProjects = [...analytics.projectSummaries].sort(
        (a, b) => a.grossMarginRub - b.grossMarginRub
      );
      const worstContractors = [...analytics.contractors].sort(
        (a, b) => a.profit - b.profit
      );
      const lossProjectsCount = worstProjects.filter((p) => p.grossMarginRub < 0).length;
      const lossContractorsCount = worstContractors.filter((c) => c.profit < 0).length;
      const bestProjectOrContractor = [...worstProjects].reverse()[0];
      const worstEntity =
        worstContractors[0] && worstContractors[0].profit < 0
          ? {
              label: worstContractors[0].contractorName,
              profit: worstContractors[0].profit,
              marginPct: worstContractors[0].marginPct,
            }
          : worstProjects[0]
            ? {
                label: worstProjects[0].project.name,
                profit: worstProjects[0].grossMarginRub,
                marginPct: worstProjects[0].grossMarginPct,
              }
            : null;

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Прибыль портфеля
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.grossMarginRub)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Рентабельность: {fmtPct(analytics.totals.grossMarginPct)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Убыточных объектов / пакетов
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  lossProjectsCount > 0 || lossContractorsCount > 0
                    ? 'text-red-700'
                    : 'text-[#111]'
                }`}
              >
                {lossProjectsCount} об. / {lossContractorsCount} подр.
              </div>
              <div className="mt-1 text-xs text-slate-600">Отрицательная маржа</div>
            </div>

            <button
              type="button"
              onClick={() =>
                bestProjectOrContractor &&
                setDrilldown({
                  type: 'project',
                  projectId: bestProjectOrContractor.project.id,
                })
              }
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Лучший результат
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-emerald-700 tabular-nums">
                {bestProjectOrContractor
                  ? displayCompactRub(bestProjectOrContractor.grossMarginRub)
                  : '—'}
              </div>
              <div className="mt-1 text-xs text-[#111] font-medium truncate">
                {bestProjectOrContractor?.project.name || '—'}
              </div>
            </button>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Худший результат
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  worstEntity && worstEntity.profit < 0 ? 'text-red-700' : 'text-[#111]'
                }`}
              >
                {worstEntity ? displayCompactRub(worstEntity.profit) : '—'}
              </div>
              <div className="mt-1 text-xs text-[#111] font-medium truncate">
                {worstEntity ? `${worstEntity.label} (${fmtPct(worstEntity.marginPct)})` : '—'}
              </div>
            </div>
          </div>

          {/* Expanded Horizontal Bar Chart: Profit/Loss Rating (Projects & Contractors, losses in red) */}
          {(() => {
            const maxAbsProj = Math.max(
              1,
              ...worstProjects.map((p) => Math.abs(p.grossMarginRub))
            );
            const maxAbsContr = Math.max(
              1,
              ...worstContractors.map((c) => Math.abs(c.profit))
            );
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Projects Horizontal Bars */}
                  <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="text-xs font-bold text-[#111]">
                      Прибыль / убыток по проектам
                    </div>
                    <div className="space-y-2">
                      {worstProjects.map((ps) => {
                        const isLoss = ps.grossMarginRub < 0;
                        const wPct = Math.min(100, (Math.abs(ps.grossMarginRub) / maxAbsProj) * 100);
                        return (
                          <button
                            key={ps.project.id}
                            type="button"
                            onClick={() =>
                              setDrilldown({ type: 'project', projectId: ps.project.id })
                            }
                            className="w-full text-left space-y-1 cursor-pointer hover:bg-slate-50 p-1 rounded"
                          >
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="font-semibold text-[#111] truncate">
                                {ps.project.name}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums shrink-0 ${
                                  isLoss ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {displayCompactRub(ps.grossMarginRub)} ({fmtPct(ps.grossMarginPct)})
                              </span>
                            </div>
                            <div className="h-3 w-full bg-slate-100 rounded overflow-hidden">
                              <div
                                className={`h-full rounded ${
                                  isLoss ? 'bg-red-600' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${Math.max(3, wPct)}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Contractors Horizontal Bars (Diverging around 0, loss-makers in red) */}
                  <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#111]">
                        Прибыль / убыток по подрядчикам (убыточные — красные)
                      </span>
                      <span className="text-[11px] text-slate-600">Худшие сверху</span>
                    </div>
                    <div className="space-y-1.5">
                      {worstContractors.slice(0, 8).map((c) => {
                        const isLoss = c.profit < 0;
                        const halfW = Math.min(48, (Math.abs(c.profit) / maxAbsContr) * 48);
                        return (
                          <button
                            key={c.contractorId}
                            type="button"
                            onClick={() =>
                              setDrilldown({ type: 'contractor', contractorId: c.contractorId })
                            }
                            className="w-full text-left grid grid-cols-[minmax(0,1fr)_140px_86px] items-center gap-2 text-xs hover:bg-slate-50 px-1 py-0.5 rounded cursor-pointer"
                          >
                            <span
                              className={`truncate font-medium ${
                                isLoss ? 'text-red-800 font-bold' : 'text-[#111]'
                              }`}
                            >
                              {c.contractorName}
                            </span>
                            <div className="relative h-3 bg-slate-100 rounded overflow-hidden">
                              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-400" />
                              <div
                                className={`absolute top-0 bottom-0 rounded-xs ${
                                  isLoss ? 'bg-red-600' : 'bg-emerald-600'
                                }`}
                                style={{
                                  left: isLoss ? `${50 - halfW}%` : '50%',
                                  width: `${Math.max(2, halfW)}%`,
                                }}
                              />
                            </div>
                            <span
                              className={`font-mono text-right tabular-nums font-bold ${
                                isLoss ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {displayCompactRub(c.profit)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: прибыль портфеля{' '}
                  <span className="font-bold text-emerald-700">
                    {displayCompactRub(analytics.totals.grossMarginRub)}
                  </span>{' '}
                  · убыточных объектов: {lossProjectsCount}, убыточных подрядчиков:{' '}
                  <span className="font-bold text-red-700">{lossContractorsCount}</span>
                </div>
              </div>
            );
          })()}

          {/* Primary Table: Projects Rating (Worst first) */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#111]">
                Рейтинг проектов по прибыли / убытку (худшие сверху)
              </h2>
              <span className="text-xs text-slate-600">Клик по строке → детализация объекта</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4 w-12">#</th>
                    <th className="py-2.5 px-3">Проект</th>
                    <th className="py-2.5 px-3 text-right">Выручка ₽</th>
                    <th className="py-2.5 px-3 text-right">Прямые расходы ₽</th>
                    <th className="py-2.5 px-3 text-right">Прибыль / Убыток ₽</th>
                    <th className="py-2.5 px-3 text-right">Рентабельность %</th>
                    <th className="py-2.5 px-4 text-right">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {worstProjects.map((ps, idx) => {
                    const isLoss = ps.grossMarginRub < 0;
                    return (
                      <tr
                        key={ps.project.id}
                        onClick={() =>
                          setDrilldown({ type: 'project', projectId: ps.project.id })
                        }
                        className={`cursor-pointer ${
                          isLoss ? 'bg-red-50/70 hover:bg-red-100/60' : 'hover:bg-blue-50/40'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-bold text-blue-700 hover:underline">
                          {ps.project.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.periodPlan)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {displayCompactRub(ps.directCost)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {displayCompactRub(ps.grossMarginRub)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtPct(ps.grossMarginPct)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right text-xs font-bold whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {isLoss ? 'Убыток' : 'Прибыль'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Collapsed Detail: Contractors Rating (Worst first) */}
          <CollapsibleDetailPanel
            title="Рейтинг подрядчиков по прибыли и убыткам"
            hint={`Убыточных подрядчиков: ${lossContractorsCount} · клик по строке → работы подрядчика`}
            isOpen={Boolean(expandedDetails['pnl_contractors'])}
            onToggle={() => toggleDetail('pnl_contractors')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4 w-12">#</th>
                    <th className="py-2.5 px-3">Подрядчик</th>
                    <th className="py-2.5 px-3 text-right">Договор ₽</th>
                    <th className="py-2.5 px-3 text-right">Прямые расходы ₽</th>
                    <th className="py-2.5 px-3 text-right">Прибыль / Убыток ₽</th>
                    <th className="py-2.5 px-3 text-right">Маржа %</th>
                    <th className="py-2.5 px-4 text-right">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {worstContractors.map((c, idx) => {
                    const isLoss = c.profit < 0;
                    return (
                      <tr
                        key={c.contractorId}
                        onClick={() =>
                          setDrilldown({ type: 'contractor', contractorId: c.contractorId })
                        }
                        className={`cursor-pointer ${
                          isLoss ? 'bg-red-50/75 hover:bg-red-100/60' : 'hover:bg-blue-50/40'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div
                            className={`font-bold hover:underline ${
                              isLoss ? 'text-red-800' : 'text-blue-700'
                            }`}
                          >
                            {c.contractorName}
                          </div>
                          <div className="text-xs text-slate-600">{c.contractorRole}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {displayCompactRub(c.contractPlan)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {displayCompactRub(c.directCost)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {displayCompactRub(c.profit)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtPct(c.marginPct)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right text-xs font-bold whitespace-nowrap ${
                            isLoss ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {isLoss ? 'Убыток' : 'Прибыль'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 8. ДЕНЬГИ ПО СРОКАМ
    if (activeSection === 'cashflow_timeline') {
      const remainingToSpend = Math.max(
        0,
        analytics.totals.planRevenue - analytics.totals.factRevenue
      );
      const reportMonth = REPORT_DATE.slice(0, 7);
      const cutoffRows = monthly.filter((m) => m.month <= reportMonth);
      const cutoffGapRow = cutoffRows[cutoffRows.length - 1] ?? null;
      const peakMonthRow = [...monthly].sort((a, b) => b.planMonthly - a.planMonthly)[0];

      const svgW = 920;
      const svgH = 250;
      const padL = 62;
      const padR = 16;
      const padT = 18;
      const padB = 34;
      const plotW = svgW - padL - padR;
      const plotH = svgH - padT - padB;
      const last = monthly[monthly.length - 1];
      const maxCum = Math.max(1, last?.planCumulative ?? 1, last?.factCumulative ?? 1);
      const xStep = plotW / Math.max(1, monthly.length - 1);

      const planPath = monthly
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.planCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

      const factPoints = monthly.filter((m) => m.month <= reportMonth);
      const factPath = factPoints
        .map((m, idx) => {
          const x = padL + idx * xStep;
          const y = padT + plotH - (m.factCumulative / maxCum) * plotH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Освоено всего
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(analytics.totals.factRevenue)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Фактическое финансирование</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Осталось освоить
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(remainingToSpend)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Потребность до конца периода</div>
            </div>

            <button
              type="button"
              onClick={() =>
                cutoffGapRow &&
                setDrilldown({ type: 'month', monthKey: cutoffGapRow.month, mode: 'cashflow' })
              }
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Кассовый разрыв на сегодня ({formatDateRu(REPORT_DATE)})
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  cutoffGapRow && cutoffGapRow.cashGap < 0
                    ? 'text-red-700'
                    : cutoffGapRow && cutoffGapRow.cashGap > 0
                      ? 'text-emerald-700'
                      : 'text-[#111]'
                }`}
              >
                {cutoffGapRow ? displayCompactRub(cutoffGapRow.cashGap) : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {cutoffGapRow ? `На ${cutoffGapRow.label} (накоп. факт − план)` : 'Нет месяцев до текущей даты'}
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                peakMonthRow &&
                setDrilldown({ type: 'month', monthKey: peakMonthRow.month, mode: 'cashflow' })
              }
              className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Пиковая потребность в месяц
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {peakMonthRow ? displayCompactRub(peakMonthRow.planMonthly) : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {peakMonthRow ? `Месяц ${peakMonthRow.label}` : '—'}
              </div>
            </button>
          </div>

          {/* Expanded S-Curve + Monthly Financing Need Bars ABOVE Matrix */}
          {(() => {
            const reportIdxCF = monthly.findIndex((m) => m.month === reportMonth);
            const xTodayCF = reportIdxCF >= 0 ? padL + reportIdxCF * xStep : null;
            const maxMonthlyNeed = Math.max(1, ...monthly.map((m) => m.planMonthly));
            const cfPct =
              analytics.totals.planRevenue > 0
                ? ((analytics.totals.factRevenue / analytics.totals.planRevenue) * 100)
                    .toFixed(1)
                    .replace('.', ',')
                : '0,0';
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      S-кривая освоения и помесячная потребность в финансировании
                    </h2>
                    <p className="text-xs text-slate-600">
                      Нажмите на точку графика для просмотра работ месяца и сумм финансирования
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-slate-300 inline-block rounded-xs" />
                      <span>Потребность в месяц</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-0.5 bg-slate-500 inline-block" />
                      <span>План нарастающим</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-0.5 bg-blue-600 inline-block" />
                      <span>Факт нарастающим</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedChart('cashflow_timeline')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Развернуть</span>
                    </button>
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-64 select-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                      const y = padT + plotH - r * plotH;
                      return (
                        <g key={r}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={r > 0 ? '3 3' : undefined}
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-600 text-[10px] font-mono"
                          >
                            {formatAxisMoney(maxCum * r)}
                          </text>
                        </g>
                      );
                    })}
                    {/* Monthly financing need bars (scaled to bottom 45% of plot) */}
                    {monthly.map((m, idx) => {
                      const x = padL + idx * xStep;
                      const barW = Math.max(3, (plotW / Math.max(1, monthly.length)) * 0.6);
                      const hBar = (m.planMonthly / maxMonthlyNeed) * (plotH * 0.45);
                      return (
                        <rect
                          key={`need-${m.month}`}
                          x={x - barW / 2}
                          y={padT + plotH - hBar}
                          width={barW}
                          height={hBar}
                          fill={m.month <= reportMonth ? 'rgba(100,116,139,0.28)' : 'rgba(148,163,184,0.2)'}
                        />
                      );
                    })}
                    {planPath && (
                      <path
                        d={planPath}
                        fill="none"
                        stroke="#64748b"
                        strokeWidth={2.2}
                        strokeDasharray="5 3"
                      />
                    )}
                    {factPath && <path d={factPath} fill="none" stroke="#2563eb" strokeWidth={2.8} />}
                    {monthly.map((m, idx) => {
                      const x = padL + idx * xStep;
                      return (
                        <g
                          key={m.month}
                          onClick={() =>
                            setDrilldown({ type: 'month', monthKey: m.month, mode: 'cashflow' })
                          }
                          className="cursor-pointer"
                        >
                          <circle
                            cx={x}
                            cy={padT + plotH - (m.planCumulative / maxCum) * plotH}
                            r={3}
                            fill="#64748b"
                          >
                            <title>{`${m.label} · План мес.: ${displayCompactRub(m.planMonthly)} · Накоп. план: ${displayCompactRub(m.planCumulative)}`}</title>
                          </circle>
                          {(monthly.length <= 16 || idx % 4 === 0) && (
                            <text
                              x={x}
                              y={svgH - 10}
                              textAnchor="middle"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {m.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {xTodayCF !== null && (
                      <g pointerEvents="none">
                        <line
                          x1={xTodayCF}
                          y1={padT - 6}
                          x2={xTodayCF}
                          y2={padT + plotH}
                          stroke="#dc2626"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                        <text
                          x={xTodayCF + 5}
                          y={padT + 10}
                          textAnchor="start"
                          className="fill-red-600 text-[10px] font-bold"
                        >
                          Сегодня
                        </text>
                      </g>
                    )}
                  </svg>
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: освоено{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.factRevenue)}
                  </span>{' '}
                  из{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(analytics.totals.planRevenue)}
                  </span>{' '}
                  ({cfPct}%) · кассовый разрыв{' '}
                  <span className="font-bold text-red-700">
                    {cutoffGapRow ? displayCompactRub(cutoffGapRow.cashGap) : '—'}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Primary Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="cashflow_timeline"
            title="Матрица финансирования по срокам (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />
        </div>
      );
    }

    // 9. ПРОСРОЧКИ
    if (activeSection === 'overdue') {
      const sortedByOverdue = [...analytics.projectSummaries].sort(
        (a, b) =>
          b.project.overdueCount - a.project.overdueCount ||
          b.project.overdueDaysTotal - a.project.overdueDaysTotal
      );
      const maxDelay = Math.max(
        0,
        ...sortedByOverdue.map((p) => p.project.maxOverdueDays)
      );

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Просрочено работ
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-red-700 tabular-nums">
                {formatNumberRu(analytics.totals.overdueWorks)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Не завершены на сегодня</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Макс. отставание, дн.
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {formatNumberRu(maxDelay)} дн.
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Суммарно: {formatNumberRu(analytics.totals.overdueDaysTotal)} дн.
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Сумма просроченных работ
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(overdueData.totalOverdueBudget)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Объём бюджета в отставании</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Критических рисков
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {formatNumberRu(analytics.totals.criticalRisks)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Зона 5×5 (балл ≥ 15)</div>
            </div>
          </div>

          {/* Expanded Chart ABOVE Matrix: Overdue Days by Project */}
          {(() => {
            const maxProjDays = Math.max(
              1,
              ...sortedByOverdue.map((ps) => ps.project.overdueDaysTotal)
            );
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      Просрочки по проектам (дней отставания)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Нажмите на проект для перехода к перечню просроченных работ
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-700 tabular-nums">
                    Срез: {formatDateRu(REPORT_DATE)}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {sortedByOverdue.map((ps) => {
                    const wPct = Math.min(
                      100,
                      (ps.project.overdueDaysTotal / maxProjDays) * 100
                    );
                    return (
                      <button
                        key={ps.project.id}
                        type="button"
                        onClick={() =>
                          setDrilldown({
                            type: 'project',
                            projectId: ps.project.id,
                            titleSuffix: 'Сводка просрочек',
                          })
                        }
                        className="w-full text-left space-y-1 cursor-pointer hover:bg-slate-50 p-1.5 rounded"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#111] truncate">
                            {ps.project.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            работ:{' '}
                            <span className="font-bold text-red-700">
                              {formatNumberRu(ps.project.overdueCount)}
                            </span>{' '}
                            · сумма:{' '}
                            <span className="font-semibold text-[#111]">
                              {displayCompactRub(overdueData.byProjectBudget.get(ps.project.id) ?? 0)}
                            </span>{' '}
                            ·{' '}
                            <span className="font-bold text-red-700">
                              {formatNumberRu(ps.project.overdueDaysTotal)} дн.
                            </span>{' '}
                            (макс. {ps.project.maxOverdueDays} дн.)
                          </span>
                        </div>
                        <div className="h-3.5 w-full bg-slate-100 rounded overflow-hidden">
                          <div
                            className="h-full bg-red-600 rounded"
                            style={{ width: `${Math.max(2, wPct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: просрочено{' '}
                  <span className="font-bold text-red-700">
                    {formatNumberRu(analytics.totals.overdueWorks)}
                  </span>{' '}
                  работ на сумму{' '}
                  <span className="font-bold text-[#111]">
                    {displayCompactRub(overdueData.totalOverdueBudget)}
                  </span>{' '}
                  · суммарное отставание{' '}
                  <span className="font-bold text-red-700">
                    {formatNumberRu(analytics.totals.overdueDaysTotal)} дн.
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="overdue"
            title="Матрица просрочек по периодам (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Primary Table: Concrete Overdue Tasks */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#111]">
                Просроченные работы ({overdueData.samples.length})
              </h2>
              <span className="text-xs text-slate-600">Клик по работе → карточка отставания</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2 px-3">Проект</th>
                    <th className="py-2 px-3">WBS</th>
                    <th className="py-2 px-3">Наименование работы</th>
                    <th className="py-2 px-3">План ок.</th>
                    <th className="py-2 px-3 text-right">Просрочка</th>
                    <th className="py-2 px-4 text-right">Бюджет работы</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {overdueData.samples.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-600">
                        Просроченных работ не зафиксировано
                      </td>
                    </tr>
                  ) : (
                    overdueData.samples.slice(0, 30).map((row) => (
                      <tr
                        key={`${row.projectId}-${row.uid}`}
                        onClick={() => {
                          if (!row.task) return;
                          setDrilldown({
                            type: 'task',
                            projectId: row.projectId,
                            projectName: row.projectName,
                            task: row.task,
                            lateDays: row.lateDays,
                          });
                        }}
                        className="hover:bg-blue-50/40 cursor-pointer"
                      >
                        <td className="py-2 px-3 text-xs font-semibold text-blue-700 max-w-[190px] truncate">
                          {row.projectName}
                        </td>
                        <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {row.path}
                        </td>
                        <td className="py-2 px-3 font-medium text-[#111]">{row.name}</td>
                        <td className="py-2 px-3 font-mono text-xs text-[#111] whitespace-nowrap tabular-nums">
                          {formatDateRu(row.finish)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-red-700 whitespace-nowrap tabular-nums">
                          +{row.lateDays} дн.
                        </td>
                        <td className="py-2 px-4 text-right font-mono text-[#111] whitespace-nowrap tabular-nums">
                          {displayCompactRub(row.budget)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Collapsed Detail: Breakdown by Projects */}
          <CollapsibleDetailPanel
            title="Разрез просрочек по объектам портфеля"
            hint={`${sortedByOverdue.length} объекта · клик по строке → сводка проекта`}
            isOpen={Boolean(expandedDetails['overdue_projects'])}
            onToggle={() => toggleDetail('overdue_projects')}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Объект портфеля</th>
                    <th className="py-2.5 px-3">Гейт / Прогресс</th>
                    <th className="py-2.5 px-3 text-right">Сумма просроченных работ ₽</th>
                    <th className="py-2.5 px-3 text-right">Просрочено работ</th>
                    <th className="py-2.5 px-4 text-right">Сумм. / Макс. дней</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedByOverdue.map((ps) => (
                    <tr
                      key={ps.project.id}
                      onClick={() =>
                        setDrilldown({
                          type: 'project',
                          projectId: ps.project.id,
                          titleSuffix: 'Сводка просрочек',
                        })
                      }
                      className="hover:bg-blue-50/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-blue-700 hover:underline">
                        {ps.project.name}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {ps.project.currentGateCode} · {ps.project.progress}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(overdueData.byProjectBudget.get(ps.project.id) ?? 0)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          ps.project.overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatNumberRu(ps.project.overdueCount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-red-700">
                          {formatNumberRu(ps.project.overdueDaysTotal)} дн.
                        </span>{' '}
                        <span className="text-xs text-slate-600">
                          (макс. {ps.project.maxOverdueDays} дн.)
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3">—</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(overdueData.totalOverdueBudget)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {formatNumberRu(analytics.totals.overdueWorks)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {formatNumberRu(analytics.totals.overdueDaysTotal)} дн.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CollapsibleDetailPanel>
        </div>
      );
    }

    // 10. ГЕНПОДРЯД / СУБПОДРЯД
    if (activeSection === 'contractors') {
      const sortedContractors = [...analytics.contractors].sort(
        (a, b) => b.contractPlan - a.contractPlan
      );
      const totalContract = sortedContractors.reduce((s, c) => s + c.contractPlan, 0);
      const totalFactC = sortedContractors.reduce((s, c) => s + c.earnedFact, 0);
      const totalRemC = sortedContractors.reduce((s, c) => s + c.remaining, 0);
      const totalPctC = totalContract > 0 ? (totalFactC / totalContract) * 100 : 0;

      const activeContractorForDetail =
        sortedContractors.find((c) => c.contractorId === selectedContractorId) ??
        sortedContractors[0];

      return (
        <div className="space-y-4">
          {/* 4 Thematic KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Подрядчиков
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {formatNumberRu(sortedContractors.length)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Генподрядчик и субподрядчики</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Сумма договоров
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(totalContract)}
              </div>
              <div className="mt-1 text-xs text-slate-600">Сверка с планом портфеля</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Освоено
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(totalFactC)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Выполнение: {fmtPct(totalPctC)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Просрочка у подрядчиков, дн.
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono text-red-700 tabular-nums">
                {formatNumberRu(analytics.totals.overdueDaysTotal)} дн.
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
                Просрочено работ: {formatNumberRu(analytics.totals.overdueWorks)}
              </div>
            </div>
          </div>

          {/* Expanded Chart ABOVE Matrix: Contract vs Earned by Contractors */}
          {(() => {
            const maxContract = Math.max(
              1,
              ...sortedContractors.map((c) => Math.max(c.contractPlan, c.earnedFact))
            );
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#111]">
                      Исполнение договоров по подрядчикам: Договор vs Освоено
                    </h2>
                    <p className="text-xs text-slate-600">
                      Клик по подрядчику открывает список его работ
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-slate-300 inline-block rounded-xs" />
                      <span>Договор ₽</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" />
                      <span>Освоено ₽</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {sortedContractors.map((c) => {
                    const contractW = Math.min(100, (c.contractPlan / maxContract) * 100);
                    const factW = Math.min(100, (c.earnedFact / maxContract) * 100);
                    return (
                      <button
                        key={c.contractorId}
                        type="button"
                        onClick={() => {
                          setSelectedContractorId(c.contractorId);
                          setDrilldown({ type: 'contractor', contractorId: c.contractorId });
                        }}
                        className="w-full text-left space-y-1 cursor-pointer hover:bg-slate-50 p-1 rounded"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#111] truncate">
                            {c.contractorName}
                          </span>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            дог.:{' '}
                            <span className="font-bold text-[#111]">
                              {displayCompactRub(c.contractPlan)}
                            </span>{' '}
                            · осв.:{' '}
                            <span className="font-bold text-blue-700">
                              {displayCompactRub(c.earnedFact)}
                            </span>{' '}
                            ({fmtPct(c.completionPct)})
                          </span>
                        </div>
                        <div className="relative h-3 w-full bg-slate-100 rounded overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 bg-slate-300 rounded"
                            style={{ width: `${Math.max(2, contractW)}%` }}
                          />
                          {c.earnedFact > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 bg-blue-600 rounded"
                              style={{ width: `${Math.max(1.5, factW)}%` }}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="text-xs font-mono text-slate-700 tabular-nums pt-2 border-t border-slate-100">
                  Сегодня: по {sortedContractors.length} подрядчикам освоено{' '}
                  <span className="font-bold text-blue-700">{displayCompactRub(totalFactC)}</span> из{' '}
                  <span className="font-bold text-[#111]">{displayCompactRub(totalContract)}</span>{' '}
                  ({fmtPct(totalPctC)})
                </div>
              </div>
            );
          })()}

          {/* Power BI Hierarchy Matrix */}
          <PowerBiMatrixTable
            projects={projects}
            selectedProjectId={selectedProjectId}
            monthFrom={effMonthFrom}
            monthTo={effMonthTo}
            timeframe={matrixTimeframe}
            onTimeframeChange={setMatrixTimeframe}
            mode="contractors"
            title="Матрица исполнения договоров (Портфель → Проект → Раздел → Работа)"
            onOpenGantt={(pid, options) => onOpenProject(pid, 'gantt', options)}
          />

          {/* Primary Table: Contractors Summary */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Сводка по подрядчикам (Генподряд / Субподряд)
                </h2>
                <p className="text-xs text-slate-600">
                  Клик по любому подрядчику открывает список его работ по графику
                </p>
              </div>
              <span className="text-xs font-mono text-slate-700">
                Всего подрядчиков: {sortedContractors.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <th className="py-2.5 px-4">Подрядчик</th>
                    <th className="py-2.5 px-3 text-right">Договор ₽</th>
                    <th className="py-2.5 px-3 text-right">Освоено ₽</th>
                    <th className="py-2.5 px-3 text-right">Остаток ₽</th>
                    <th className="py-2.5 px-3 text-right">% вып.</th>
                    <th className="py-2.5 px-3 text-right">Просрочено раб.</th>
                    <th className="py-2.5 px-4 text-right">Просрочка дн.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedContractors.map((c) => (
                    <tr
                      key={c.contractorId}
                      onClick={() => {
                        setSelectedContractorId(c.contractorId);
                        setDrilldown({ type: 'contractor', contractorId: c.contractorId });
                      }}
                      className="hover:bg-blue-50/40 cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-blue-700 hover:underline">
                          {c.contractorName}
                        </div>
                        <div className="text-xs text-slate-600">{c.contractorRole}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(c.contractPlan)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(c.earnedFact)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(c.remaining)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {fmtPct(c.completionPct)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          c.overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatNumberRu(c.overdueCount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-red-700 tabular-nums whitespace-nowrap">
                        {formatNumberRu(c.overdueDaysTotal)} дн.
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300 text-[#111]">
                    <td className="py-3 px-4">Итого</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(totalContract)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-blue-700 tabular-nums whitespace-nowrap">
                      {displayCompactRub(totalFactC)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayCompactRub(totalRemC)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtPct(totalPctC)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {formatNumberRu(analytics.totals.overdueWorks)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {formatNumberRu(analytics.totals.overdueDaysTotal)} дн.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Collapsed Detail: Selected Contractor's Tasks */}
          {activeContractorForDetail && (
            <CollapsibleDetailPanel
              title={`Работы подрядчика: ${activeContractorForDetail.contractorName}`}
              hint={`${formatNumberRu(activeContractorForDetail.tasks.length)} работ`}
              isOpen={Boolean(expandedDetails['contractor_tasks'])}
              onToggle={() => toggleDetail('contractor_tasks')}
            >
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <span>Подрядчик:</span>
                  <select
                    value={activeContractorForDetail.contractorId}
                    onChange={(e) => setSelectedContractorId(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white text-[#111] text-xs font-semibold"
                  >
                    {sortedContractors.map((c) => (
                      <option key={c.contractorId} value={c.contractorId}>
                        {c.contractorName} ({formatNumberRu(c.tasks.length)} раб.)
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDrilldown({
                      type: 'contractor',
                      contractorId: activeContractorForDetail.contractorId,
                    })
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Открыть полный список →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                      <th className="py-2 px-3">Проект</th>
                      <th className="py-2 px-3">WBS</th>
                      <th className="py-2 px-3">Работа</th>
                      <th className="py-2 px-3">Срок</th>
                      <th className="py-2 px-3 text-right">% гот.</th>
                      <th className="py-2 px-4 text-right">Бюджет ₽</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {[...activeContractorForDetail.tasks]
                      .sort((a, b) => b.task.budget - a.task.budget)
                      .slice(0, 25)
                      .map((row) => (
                        <tr key={`${row.projectId}-${row.task.uid}`} className="hover:bg-slate-50">
                          <td className="py-2 px-3 text-xs font-semibold text-blue-700 max-w-[180px] truncate">
                            {row.projectName}
                          </td>
                          <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {row.task.path}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#111]">{row.task.name}</td>
                          <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                            {formatDateRu(row.task.start)} — {formatDateRu(row.task.finish)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {row.task.progress}%
                          </td>
                          <td className="py-2 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {displayCompactRub(row.task.budget)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </CollapsibleDetailPanel>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start text-[#111]">
      {/* Left Narrow Power BI Navigator */}
      <aside className="w-full lg:w-60 shrink-0 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-600 shrink-0" />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#111]">
              Финансовый центр
            </div>
            <div className="text-[11px] text-slate-600">10 аналитических разделов</div>
          </div>
        </div>

        <nav className="p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible">
          {NAV_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id && !drilldown;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleSelectSection(sec.id)}
                className={`px-3 py-2 rounded-md text-xs flex items-center gap-2.5 text-left transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSection === sec.id
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-[#111] hover:bg-slate-100 font-medium'
                } ${active ? 'ring-1 ring-blue-200' : ''}`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeSection === sec.id ? 'text-blue-600' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{sec.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Workspace Area */}
      <section className="flex-1 min-w-0 w-full space-y-4">
        {/* Persistent Top Filter Bar (Always visible) */}
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[#111] leading-tight">
              {NAV_SECTIONS.find((s) => s.id === activeSection)?.label || 'Сводная'}
            </h1>
            <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span>Только просмотр</span>
              <span>·</span>
              <span>Сегодня: {formatDateRu(REPORT_DATE)}</span>
              <span>·</span>
              <span>
                {selectedProjectId === 'all'
                  ? `Весь портфель (${projects.length} объекта)`
                  : projects.find((p) => p.id === selectedProjectId)?.name}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="font-semibold">Период с</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setDrilldown(null);
                }}
                className="px-2 py-1 border border-slate-300 rounded bg-white text-[#111] font-mono text-xs"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="font-semibold">по</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setDrilldown(null);
                }}
                className="px-2 py-1 border border-slate-300 rounded bg-white text-[#111] font-mono text-xs"
              />
            </label>

            <select
              aria-label="Фильтр проекта"
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setDrilldown(null);
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-[#111] font-semibold text-xs max-w-[230px]"
            >
              <option value="all">Все проекты ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            {(selectedProjectId !== 'all' ||
              dateFrom !== defaultDateFrom ||
              dateTo !== defaultDateTo) && (
              <button
                type="button"
                onClick={handleResetPeriod}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                Сбросить фильтры
              </button>
            )}
          </div>
        </div>

        {/* Internal Audit Red Banner (shown ONLY if an integrity discrepancy is detected) */}
        {!audit.ok && (
          <div
            role="alert"
            className="bg-red-50 border border-red-300 rounded-lg px-4 py-3 flex items-start gap-3 text-red-900"
          >
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-sm text-red-900">
                Ошибка целостности данных
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {audit.discrepancies.map((d, i) => (
                  <li key={i} className="font-mono">
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Single Active View OR Drill-down */}
        {drilldown ? renderDrilldown() : renderActiveSection()}
      </section>

      {/* Fullscreen Chart Overlay */}
      {renderExpandedChartModal()}
    </div>
  );
}
