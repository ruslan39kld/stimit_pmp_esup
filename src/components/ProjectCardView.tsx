import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  GanttChartSquare,
  Maximize2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { RiskItem, Task } from '../types/project';
import {
  type DirectorProjectSource,
  type TimeframeGranularity,
  aggregateProjectTimeframe,
  computeDirectorAnalytics,
  computeProjectEarnedValueMetrics,
  computeTodayStatusMetrics,
  getPortfolioMonthBounds,
} from '../utils/directorAnalytics';
import {
  REPORT_DATE,
  diffDaysIso,
  formatDateRu,
  formatNumberRu,
} from '../utils/projectEngine';
import { normalizeProjectObjectType } from '../utils/projectGenerator';
import { PowerBiMatrixTable } from './PowerBiMatrixTable';
import { TodayStatusPanel } from './TodayStatusPanel';

interface ProjectCardViewProps {
  project: DirectorProjectSource;
  onBack: () => void;
  onOpenGantt: (projectId: string, options?: { locateTaskUid?: number }) => void;
  onSelectInFilter?: (projectId: string) => void;
  titleSuffix?: string;
  backLabel?: string;
}

function fmtPct(v: number, digits = 1): string {
  return `${v.toFixed(digits).replace('.', ',')}%`;
}

function fmtIndex(v: number): string {
  return v.toFixed(2).replace('.', ',');
}

const TIMEFRAME_LABELS: Record<TimeframeGranularity, string> = {
  month: 'Месяц',
  quarter: 'Квартал',
  year: 'Год',
};

const TIMEFRAME_PERIOD_NOUN: Record<TimeframeGranularity, string> = {
  month: 'помесячно',
  quarter: 'поквартально',
  year: 'по годам',
};

export function ProjectCardView({
  project,
  onBack,
  onOpenGantt,
  onSelectInFilter,
  titleSuffix,
  backLabel = 'Назад',
}: ProjectCardViewProps) {
  const { currentUser } = useAuth();
  const { hidePrices, displayCompactRub } = useDisplayPreferences();

  const [timeframe, setTimeframe] = useState<TimeframeGranularity>('quarter');
  const [chartExpanded, setChartExpanded] = useState(false);
  const [seriesVisible, setSeriesVisible] = useState({
    plan: true,
    fact: true,
    adjusted: false,
    cumPlan: false,
    cumFact: false,
  });

  const [showContractorsTable, setShowContractorsTable] = useState(false);
  const [showRisksTable, setShowRisksTable] = useState(false);

  // Build parent -> children map strictly for THIS project's tasks
  const wbsTree = useMemo(() => {
    const taskByUid = new Map<number, Task>();
    const childrenByPid = new Map<number | null, Task[]>();

    for (const t of project.tasks) {
      taskByUid.set(t.uid, t);
      const pidKey = t.pid ?? null;
      const arr = childrenByPid.get(pidKey) ?? [];
      arr.push(t);
      childrenByPid.set(pidKey, arr);
    }

    // Overdue metrics per task (leaf + rolled up for summary WBS nodes)
    const overdueCountMap = new Map<number, number>();
    const maxLateDaysMap = new Map<number, number>();

    const computeSubtreeOverdue = (uid: number): { count: number; maxLate: number } => {
      const cachedCount = overdueCountMap.get(uid);
      if (cachedCount !== undefined) {
        return { count: cachedCount, maxLate: maxLateDaysMap.get(uid) ?? 0 };
      }
      const task = taskByUid.get(uid);
      if (!task) return { count: 0, maxLate: 0 };
      if (!task.summary) {
        const isLate = task.finish < REPORT_DATE && task.progress < 100;
        const lateDays = isLate ? Math.max(1, diffDaysIso(task.finish, REPORT_DATE)) : 0;
        const count = isLate ? 1 : 0;
        overdueCountMap.set(uid, count);
        maxLateDaysMap.set(uid, lateDays);
        return { count, maxLate: lateDays };
      }
      const kids = childrenByPid.get(uid) ?? [];
      let count = 0;
      let maxLate = 0;
      for (const k of kids) {
        const sub = computeSubtreeOverdue(k.uid);
        count += sub.count;
        if (sub.maxLate > maxLate) maxLate = sub.maxLate;
      }
      overdueCountMap.set(uid, count);
      maxLateDaysMap.set(uid, maxLate);
      return { count, maxLate };
    };

    for (const t of project.tasks) {
      computeSubtreeOverdue(t.uid);
    }

    // Determine initial expanded nodes: level 0 and level 1 only (<= 15 rows by default)
    const defaultExpanded = new Set<number>();
    for (const t of project.tasks) {
      if (t.summary && t.level <= 1) {
        defaultExpanded.add(t.uid);
      }
    }

    // Determine root rows (level 1 if single root at level 0, otherwise level 0)
    const roots = childrenByPid.get(null) ?? [];
    let topNodes = roots;
    if (roots.length === 1 && roots[0].level === 0) {
      const l1 = childrenByPid.get(roots[0].uid) ?? [];
      if (l1.length === 1 && l1[0].level === 1) {
        const l2 = childrenByPid.get(l1[0].uid) ?? [];
        if (l2.length > 0) topNodes = l2;
        else topNodes = l1;
      } else if (l1.length > 0) {
        topNodes = l1;
      }
    }

    return {
      taskByUid,
      childrenByPid,
      overdueCountMap,
      maxLateDaysMap,
      defaultExpanded,
      topNodes,
    };
  }, [project.tasks]);

  const [expandedWbsUids, setExpandedWbsUids] = useState<Set<number>>(
    () => new Set(wbsTree.defaultExpanded)
  );

  // Reset expanded nodes when project changes
  useEffect(() => {
    setExpandedWbsUids(new Set(wbsTree.defaultExpanded));
  }, [project.id, wbsTree.defaultExpanded]);

  useEffect(() => {
    if (!chartExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChartExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chartExpanded]);

  const visibleWbsRows = useMemo(() => {
    const out: Task[] = [];
    const visit = (node: Task) => {
      out.push(node);
      if (node.summary && expandedWbsUids.has(node.uid)) {
        const kids = wbsTree.childrenByPid.get(node.uid) ?? [];
        for (const k of kids) {
          visit(k);
        }
      }
    };
    for (const top of wbsTree.topNodes) {
      visit(top);
    }
    return out;
  }, [wbsTree, expandedWbsUids]);

  const toggleWbsNode = (uid: number) => {
    setExpandedWbsUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  // Full project analytics via shared engine
  const projectAnalytics = useMemo(() => {
    const bounds = getPortfolioMonthBounds([project]);
    const res = computeDirectorAnalytics({
      projects: [project],
      selectedProjectId: project.id,
      monthFrom: bounds.minMonth,
      monthTo: bounds.maxMonth,
    });
    const ps = res.projectSummaries[0];
    const ev = computeProjectEarnedValueMetrics(project, ps?.contractorRows ?? []);
    return { ps, ev };
  }, [project]);

  const ps = projectAnalytics.ps;
  const ev = projectAnalytics.ev;

  const todayStatus = useMemo(
    () => computeTodayStatusMetrics([project], project.id),
    [project]
  );

  const periodSeries = useMemo(
    () => aggregateProjectTimeframe(ps?.monthly ?? [], timeframe),
    [ps?.monthly, timeframe]
  );

  const generalContractor = useMemo(() => {
    return (
      project.contractors.find((c) => /генподряд/i.test(c.role)) ||
      project.contractors[0] ||
      null
    );
  }, [project.contractors]);

  const resolvedObjectType = normalizeProjectObjectType(project.objectType, project.name);
  const projectRisks: RiskItem[] = useMemo(() => {
    return [...(project.risks ?? [])].sort(
      (a, b) => b.probability * b.impact - a.probability * a.impact
    );
  }, [project.risks]);

  const activeRisksCount = useMemo(
    () => projectRisks.filter((r) => r.status !== 'Минимизирован').length,
    [projectRisks]
  );

  const remainingBudget = Math.max(0, project.planBudget - project.factBudget);

  const formatAxisMoney = (val: number) => {
    if (hidePrices) return '•••';
    const abs = Math.abs(val);
    if (abs >= 1e9) return `${(val / 1e9).toFixed(1).replace('.', ',')} млрд`;
    if (abs >= 1e6) return `${Math.round(val / 1e6)} млн`;
    if (abs >= 1e3) return `${Math.round(val / 1e3)} т`;
    return `${Math.round(val)}`;
  };

  const renderTimeframeChartSvg = (heightPx: number) => {
    if (periodSeries.length === 0) {
      return (
        <div className="h-44 flex items-center justify-center text-xs text-slate-600">
          Нет данных для отображения в выбранной рамке времени
        </div>
      );
    }

    const svgW = Math.max(760, periodSeries.length * (timeframe === 'month' ? 38 : 96));
    const svgH = heightPx;
    const padL = 62;
    const padR = 24;
    const padT = 18;
    const padB = 40;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    let maxBarVal = 1;
    let maxCumVal = 1;
    for (const pt of periodSeries) {
      if (seriesVisible.plan && pt.plan > maxBarVal) maxBarVal = pt.plan;
      if (seriesVisible.fact && pt.fact > maxBarVal) maxBarVal = pt.fact;
      if (seriesVisible.adjusted && pt.adjusted > maxBarVal) maxBarVal = pt.adjusted;
      if (seriesVisible.cumPlan && pt.cumPlan > maxCumVal) maxCumVal = pt.cumPlan;
      if (seriesVisible.cumFact && pt.cumFact > maxCumVal) maxCumVal = pt.cumFact;
    }
    const useCumScale = seriesVisible.cumPlan || seriesVisible.cumFact;
    const maxVal = Math.max(
      1,
      useCumScale && !seriesVisible.plan && !seriesVisible.fact && !seriesVisible.adjusted
        ? maxCumVal
        : Math.max(maxBarVal, useCumScale ? maxCumVal : 0)
    );

    const stepW = plotW / periodSeries.length;
    const activeBars =
      (seriesVisible.plan ? 1 : 0) +
      (seriesVisible.fact ? 1 : 0) +
      (seriesVisible.adjusted ? 1 : 0);
    const barW = Math.min(24, Math.max(5, (stepW * 0.68) / Math.max(1, activeBars)));

    const yFor = (val: number) => padT + plotH - (val / maxVal) * plotH;
    const xCenter = (idx: number) => padL + idx * stepW + stepW / 2;

    const reportYear = REPORT_DATE.slice(0, 4);
    const reportMonth = REPORT_DATE.slice(0, 7);
    const reportMoNum = Number(REPORT_DATE.slice(5, 7)) || 1;
    const reportQuarterKey = `${reportYear}-Q${Math.ceil(reportMoNum / 3)}`;
    const currentPeriodKey =
      timeframe === 'month'
        ? reportMonth
        : timeframe === 'quarter'
          ? reportQuarterKey
          : reportYear;

    const todayIdx = periodSeries.findIndex((pt) => pt.key === currentPeriodKey);
    const todayFraction =
      timeframe === 'month' ? 21 / 31 : timeframe === 'quarter' ? 21 / 90 : 21 / 365;
    let xToday: number | null = null;
    if (todayIdx >= 0) {
      xToday = padL + (todayIdx + todayFraction) * stepW;
    } else if (
      periodSeries.length > 0 &&
      periodSeries[0].key <= currentPeriodKey &&
      periodSeries[periodSeries.length - 1].key >= currentPeriodKey
    ) {
      const insertIdx = periodSeries.findIndex((pt) => pt.key > currentPeriodKey);
      if (insertIdx >= 0) xToday = padL + insertIdx * stepW;
    }

    const cumPlanPoints = periodSeries
      .map((pt, i) => `${xCenter(i)},${yFor(pt.cumPlan)}`)
      .join(' ');
    const cumFactSeries = periodSeries.filter((pt) => pt.key <= currentPeriodKey);
    const cumFactPoints = cumFactSeries
      .map((pt) => {
        const origIdx = periodSeries.indexOf(pt);
        return `${xCenter(origIdx)},${yFor(pt.cumFact)}`;
      })
      .join(' ');

    const labelStep =
      timeframe === 'month' && periodSeries.length > 18
        ? Math.ceil(periodSeries.length / 16)
        : 1;

    const earnedPctStr =
      project.planBudget > 0
        ? ((project.factBudget / project.planBudget) * 100).toFixed(1).replace('.', ',')
        : '0,0';

    return (
      <div className="space-y-2">
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full min-w-[680px] select-none"
            style={{ height: `${svgH}px` }}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = maxVal * t;
              const y = yFor(val);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-600 text-[10px] font-mono"
                  >
                    {formatAxisMoney(val)}
                  </text>
                </g>
              );
            })}

            {periodSeries.map((pt, idx) => {
              const cx = xCenter(idx);
              const isPastOrCurrent = pt.key <= currentPeriodKey;
              const barList: Array<{
                key: string;
                val: number;
                color: string;
                opacity: number;
                dashed?: boolean;
              }> = [];
              if (seriesVisible.plan) {
                barList.push({
                  key: 'plan',
                  val: pt.plan,
                  color: isPastOrCurrent ? '#64748b' : '#cbd5e1',
                  opacity: isPastOrCurrent ? 0.85 : 0.75,
                  dashed: !isPastOrCurrent,
                });
              }
              if (seriesVisible.fact && pt.fact > 0) {
                barList.push({
                  key: 'fact',
                  val: pt.fact,
                  color: '#059669',
                  opacity: 1,
                });
              }
              if (seriesVisible.adjusted) {
                barList.push({
                  key: 'adj',
                  val: pt.adjusted,
                  color: isPastOrCurrent ? '#d97706' : '#fcd34d',
                  opacity: isPastOrCurrent ? 0.9 : 0.6,
                  dashed: !isPastOrCurrent,
                });
              }
              const groupW = barList.length * barW + Math.max(0, barList.length - 1) * 2;
              const startX = cx - groupW / 2;

              return (
                <g key={pt.key}>
                  {barList.map((b, bIdx) => {
                    const y = yFor(b.val);
                    const h = Math.max(0, padT + plotH - y);
                    return (
                      <rect
                        key={b.key}
                        x={startX + bIdx * (barW + 2)}
                        y={y}
                        width={barW}
                        height={h}
                        rx={2}
                        fill={b.color}
                        fillOpacity={b.opacity}
                        stroke={b.dashed ? '#94a3b8' : undefined}
                        strokeDasharray={b.dashed ? '3 2' : undefined}
                      >
                        <title>{`${pt.label}: ${formatAxisMoney(b.val)}`}</title>
                      </rect>
                    );
                  })}
                  {idx % labelStep === 0 && (
                    <text
                      x={cx}
                      y={svgH - 14}
                      textAnchor="middle"
                      className="fill-slate-700 text-[10px] font-medium"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}

            {seriesVisible.cumPlan && periodSeries.length > 1 && (
              <polyline
                fill="none"
                stroke="#475569"
                strokeWidth={2}
                strokeDasharray="5 3"
                points={cumPlanPoints}
              />
            )}
            {seriesVisible.cumFact && cumFactSeries.length > 1 && (
              <polyline
                fill="none"
                stroke="#047857"
                strokeWidth={2.5}
                points={cumFactPoints}
              />
            )}

            {xToday !== null && (
              <g pointerEvents="none">
                <line
                  x1={xToday}
                  y1={padT - 4}
                  x2={xToday}
                  y2={padT + plotH}
                  stroke="#dc2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={xToday > svgW - padR - 64 ? xToday - 5 : xToday + 5}
                  y={padT + 9}
                  textAnchor={xToday > svgW - padR - 64 ? 'end' : 'start'}
                  className="fill-red-600 text-[10px] font-bold"
                >
                  Сегодня
                </text>
              </g>
            )}
          </svg>
        </div>

        <div className="text-xs font-mono text-slate-700 tabular-nums pt-1 border-t border-slate-100">
          Сегодня: освоено{' '}
          <span className="font-bold text-[#111]">{displayCompactRub(project.factBudget)}</span> из{' '}
          <span className="font-bold text-[#111]">{displayCompactRub(project.planBudget)}</span> (
          {earnedPctStr}%)
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 text-[#111]">
      {/* Unified Header */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded text-[#111] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-[#111] leading-tight">
                {project.name}
                {titleSuffix ? ` — ${titleSuffix}` : ''}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
              <span>
                <span className="text-slate-500">Тип объекта:</span>{' '}
                <span className="font-semibold text-[#111]">{resolvedObjectType}</span>
              </span>
              <span>·</span>
              <span>
                <span className="text-slate-500">Заказчик:</span>{' '}
                <span className="font-semibold text-[#111]">{project.customer}</span>
              </span>
              <span>·</span>
              <span>
                <span className="text-slate-500">Генподрядчик:</span>{' '}
                <span className="font-semibold text-[#111]">
                  {generalContractor?.name || 'Не назначен'}
                </span>
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                <span className="text-slate-500 font-sans">Сроки:</span>{' '}
                {formatDateRu(project.periodStart)} — {formatDateRu(project.periodFinish)}
              </span>
              <span>·</span>
              <span>
                <span className="text-slate-500">Гейт:</span>{' '}
                <span className="font-mono font-bold text-blue-700">{project.currentGateCode}</span>{' '}
                <span>({project.currentGateName})</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSelectInFilter && (
            <button
              type="button"
              onClick={() => onSelectInFilter(project.id)}
              className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
            >
              Выбрать в фильтре
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenGantt(project.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
          >
            <GanttChartSquare className="w-3.5 h-3.5" />
            <span>Открыть в Ганте</span>
          </button>
        </div>
      </div>

      {/* Timeframe Switcher Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-700">
          <span className="font-bold text-[#111]">Рамка времени:</span>{' '}
          <span>
            график освоения и сводные таблицы пересчитываются{' '}
            <span className="font-semibold text-[#111]">{TIMEFRAME_PERIOD_NOUN[timeframe]}</span>{' '}
            ({periodSeries.length} пер.)
          </span>
        </div>

        <div
          role="group"
          aria-label="Переключатель рамки времени"
          className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5"
        >
          {(['month', 'quarter', 'year'] as TimeframeGranularity[]).map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-[#111] hover:bg-white'
                }`}
              >
                {TIMEFRAME_LABELS[tf]}
              </button>
            );
          })}
        </div>
      </div>

      {/* 12 Project KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Бюджет (план)</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {displayCompactRub(project.planBudget)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">Утверждённая сметная стоимость</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Освоено (факт)</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {displayCompactRub(project.factBudget)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Подтверждённое выполнение работ
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Осталось освоить</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {displayCompactRub(remainingBudget)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Невыполненный остаток лимита
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Готовность %</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {project.progress}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Общий физический прогресс графика
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Индекс сроков SPI</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              ev.spi >= 0.98 ? 'text-[#111]' : ev.spi >= 0.85 ? 'text-amber-700' : 'text-red-700'
            }`}
          >
            {fmtIndex(ev.spi)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            План-факт по времени на сегодня ({formatDateRu(REPORT_DATE)})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Индекс бюджета CPI</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              ev.cpi >= 0.98 ? 'text-[#111]' : ev.cpi >= 0.9 ? 'text-amber-700' : 'text-red-700'
            }`}
          >
            {fmtIndex(ev.cpi)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            План-факт по деньгам (эффективность затрат)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Просрочка, дн.</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              project.maxOverdueDays > 0 ? 'text-red-700' : 'text-[#111]'
            }`}
          >
            {formatNumberRu(project.maxOverdueDays)} дн.
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
            {project.overdueDaysTotal > 0
              ? `Сумма отставания: ${formatNumberRu(project.overdueDaysTotal)} дн.`
              : 'Отставание отсутствует'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Валовая маржа %</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {fmtPct(ps?.grossMarginPct ?? 0)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
            {displayCompactRub(ps?.grossMarginRub ?? 0)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Работ всего</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {formatNumberRu(ev.leafCount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
            Суммарно с разделами WBS: {formatNumberRu(project.tasks.length)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Просрочено работ</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              project.overdueCount > 0 ? 'text-red-700' : 'text-[#111]'
            }`}
          >
            {formatNumberRu(project.overdueCount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Нарушен плановый срок окончания
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Подрядчиков</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
            {formatNumberRu(ps?.contractorRows.length ?? project.contractors.length)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Организаций с назначенными работами
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-medium text-slate-600">Активных рисков</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              project.criticalRisksCount > 0 ? 'text-red-700' : 'text-[#111]'
            }`}
          >
            {formatNumberRu(activeRisksCount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Критических (P×I ≥ 15): {formatNumberRu(project.criticalRisksCount)}
          </div>
        </div>
      </div>

      {/* Today Status Block (hidden for Director per requirement) */}
      {currentUser?.role !== 'director' && (
        <TodayStatusPanel
          metrics={todayStatus}
          title="Статус объекта на сегодня"
          mode="operational"
          showProjectInRows={false}
        />
      )}

      {/* Main Chart: Plan vs Fact Absorption in Selected Timeframe */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111]">
              Освоение проекта: План vs Факт ({TIMEFRAME_LABELS[timeframe]})
            </h2>
            <p className="text-xs text-slate-600">
              Динамика освоения бюджета в выбранной рамке времени ({TIMEFRAME_PERIOD_NOUN[timeframe]})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
                <span>План</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                <span>Факт</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setChartExpanded(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Развернуть</span>
            </button>
          </div>
        </div>

        {renderTimeframeChartSvg(250)}
      </div>

      {/* Project Works (Expandable WBS Sections + Tasks) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111]">
              Работы проекта (разделы WBS)
            </h2>
            <p className="text-xs text-slate-600">
              Верхние разделы структуры работ этого объекта. Нажмите на раздел со стрелкой, чтобы раскрыть вложенные работы.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenGantt(project.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
          >
            <GanttChartSquare className="w-3.5 h-3.5" />
            <span>Открыть в Ганте</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <th className="py-2 px-3 w-28">WBS</th>
                <th className="py-2 px-3">Раздел / Работа</th>
                <th className="py-2 px-3 text-right">План ₽</th>
                <th className="py-2 px-3 text-right">Факт ₽</th>
                <th className="py-2 px-3 text-right">% готовности</th>
                <th className="py-2 px-3 text-right">Просрочка, дн.</th>
                <th className="py-2 px-3 text-right w-28">Гант</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleWbsRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-600">
                    Структура работ проекта пуста
                  </td>
                </tr>
              ) : (
                visibleWbsRows.map((row) => {
                  const hasChildren =
                    row.summary && (wbsTree.childrenByPid.get(row.uid)?.length ?? 0) > 0;
                  const isExpanded = expandedWbsUids.has(row.uid);
                  const lateDays = wbsTree.maxLateDaysMap.get(row.uid) ?? 0;
                  const lateCount = wbsTree.overdueCountMap.get(row.uid) ?? 0;
                  const indentPx = Math.max(0, (row.level - 1) * 16);

                  return (
                    <tr
                      key={row.uid}
                      className={
                        row.summary ? 'bg-slate-50/40 hover:bg-slate-100/70' : 'hover:bg-slate-50'
                      }
                    >
                      <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {row.path}
                      </td>
                      <td className="py-2 px-3">
                        <div
                          className="flex items-start gap-1.5"
                          style={{ paddingLeft: `${indentPx}px` }}
                        >
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleWbsNode(row.uid)}
                              aria-label={isExpanded ? 'Свернуть раздел' : 'Раскрыть раздел'}
                              className="mt-0.5 p-0.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="w-4 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (hasChildren) toggleWbsNode(row.uid);
                              else onOpenGantt(project.id, { locateTaskUid: row.uid });
                            }}
                            className={`text-left leading-snug cursor-pointer ${
                              row.summary
                                ? 'font-semibold text-[#111] hover:text-blue-700'
                                : 'text-slate-800 hover:text-blue-700'
                            }`}
                          >
                            {row.name}
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.budget)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.fact)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.progress}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {lateDays > 0 ? (
                          <span className="text-red-700 font-semibold">
                            {lateDays} дн.
                            {row.summary && lateCount > 0 ? ` (${lateCount})` : ''}
                          </span>
                        ) : (
                          <span className="text-emerald-700">В срок</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenGantt(project.id, { locateTaskUid: row.uid })}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <span>В Гант</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Power BI Matrix for Project */}
      <PowerBiMatrixTable
        projects={[project]}
        selectedProjectId={project.id}
        monthFrom=""
        monthTo=""
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        title="Финансовая матрица проекта (Проект → Раздел WBS → Работа)"
        onOpenGantt={onOpenGantt}
      />

      {/* Collapsible 2: Project Contractors */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowContractorsTable((v) => !v)}
          aria-expanded={showContractorsTable}
          className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#111]">
              Подрядчики проекта ({ps?.contractorRows.length ?? 0})
            </span>
            <span className="text-xs text-slate-600">
              · Договорные лимиты, освоение, просрочки и маржинальность
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 shrink-0">
            <span>{showContractorsTable ? 'Скрыть подрядчиков' : 'Показать подрядчиков'}</span>
            {showContractorsTable ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showContractorsTable && (
          <div className="border-t border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2 px-3">Подрядчик</th>
                  <th className="py-2 px-3">Вид работ / роль</th>
                  <th className="py-2 px-3 text-right">Договор ₽</th>
                  <th className="py-2 px-3 text-right">Освоено ₽</th>
                  <th className="py-2 px-3 text-right">% вып.</th>
                  <th className="py-2 px-3 text-right">Просрочено</th>
                  <th className="py-2 px-3 text-right">Прибыль / убыток</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(ps?.contractorRows ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-xs text-slate-600">
                      Подрядчики не назначены
                    </td>
                  </tr>
                ) : (
                  (ps?.contractorRows ?? []).map((c) => (
                    <tr key={c.contractorId} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-[#111]">{c.contractorName}</td>
                      <td className="py-2 px-3 text-xs text-slate-700">{c.contractorRole}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {displayCompactRub(c.contractPlan)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(c.earnedFact)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {fmtPct(c.completionPct)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {c.overdueCount > 0 ? (
                          <span className="text-red-700 font-semibold">{c.overdueCount}</span>
                        ) : (
                          <span className="text-emerald-700">0</span>
                        )}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          c.profit < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {displayCompactRub(c.profit)} ({fmtPct(c.marginPct)})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Collapsible 3: Project Risks */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRisksTable((v) => !v)}
          aria-expanded={showRisksTable}
          className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#111]">
              Риски проекта ({projectRisks.length})
            </span>
            <span className="text-xs text-slate-600">
              · Матрица вероятности и влияния (P×I) и статус реагирования
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 shrink-0">
            <span>{showRisksTable ? 'Скрыть риски' : 'Показать риски'}</span>
            {showRisksTable ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showRisksTable && (
          <div className="border-t border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2 px-3 w-20">Код</th>
                  <th className="py-2 px-3">Риск</th>
                  <th className="py-2 px-3">Область</th>
                  <th className="py-2 px-3 text-right">Оценка P×I</th>
                  <th className="py-2 px-3">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {projectRisks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-600">
                      Активные риски по проекту не зарегистрированы
                    </td>
                  </tr>
                ) : (
                  projectRisks.map((r) => {
                    const score = r.probability * r.impact;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {r.id}
                        </td>
                        <td className="py-2 px-3 font-medium text-[#111]">{r.title}</td>
                        <td className="py-2 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {r.area}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            score >= 15
                              ? 'text-red-700'
                              : score >= 8
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {r.probability}×{r.impact}={score}
                        </td>
                        <td className="py-2 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                          {r.status}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fullscreen Chart Overlay */}
      {chartExpanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setChartExpanded(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#111]">
                  {project.name} — План vs Факт ({TIMEFRAME_LABELS[timeframe]})
                </h3>
                <p className="text-xs text-slate-600">
                  Выберите отображаемые ряды данных или переключите рамку времени
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
                  {(['month', 'quarter', 'year'] as TimeframeGranularity[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                        timeframe === tf
                          ? 'bg-blue-600 text-white'
                          : 'text-[#111] hover:bg-slate-100'
                      }`}
                    >
                      {TIMEFRAME_LABELS[tf]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setChartExpanded(false)}
                  aria-label="Закрыть график"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seriesVisible.plan}
                  onChange={(e) =>
                    setSeriesVisible((prev) => ({ ...prev, plan: e.target.checked }))
                  }
                />
                <span className="font-semibold text-blue-700">План периода</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seriesVisible.fact}
                  onChange={(e) =>
                    setSeriesVisible((prev) => ({ ...prev, fact: e.target.checked }))
                  }
                />
                <span className="font-semibold text-emerald-700">Факт периода</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seriesVisible.adjusted}
                  onChange={(e) =>
                    setSeriesVisible((prev) => ({ ...prev, adjusted: e.target.checked }))
                  }
                />
                <span className="font-semibold text-amber-700">
                  Прогноз после корр. (×{project.forecastCoefficient.toFixed(2)})
                </span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seriesVisible.cumPlan}
                  onChange={(e) =>
                    setSeriesVisible((prev) => ({ ...prev, cumPlan: e.target.checked }))
                  }
                />
                <span className="font-semibold text-blue-800">Накопленный план (линия)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seriesVisible.cumFact}
                  onChange={(e) =>
                    setSeriesVisible((prev) => ({ ...prev, cumFact: e.target.checked }))
                  }
                />
                <span className="font-semibold text-emerald-800">Накопленный факт (линия)</span>
              </label>
            </div>

            <div className="p-5 overflow-y-auto">{renderTimeframeChartSvg(420)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
