import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Flag,
  GitBranch,
  ShieldAlert,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  AttentionItem,
  ModuleId,
  PassportInfo,
  RiskItem,
  ScheduleConflict,
  StageGate,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  addDaysIso,
  computeMonthlyCashflow,
  diffDaysIso,
  formatDateRu,
  formatMonthLabelRu,
  formatNumberRu,
  getMonthContributingTasks,
  getTaskFactFinish,
  getTaskStatus,
} from '../utils/projectEngine';
import type { TodayStatusMetrics } from '../utils/directorAnalytics';
import { MethodologyPanel } from './MethodologyPanel';
import { TodayStatusPanel } from './TodayStatusPanel';

interface DashboardViewProps {
  passport: PassportInfo;
  tasks: Task[];
  team: TeamMember[];
  risks: RiskItem[];
  conflicts: ScheduleConflict[];
  attentionItems: AttentionItem[];
  criticalSet?: Set<number>;
  gates?: StageGate[];
  onNavigate: (module: ModuleId, options?: { taskFilter?: string }) => void;
  onLocateTask: (uid: number) => void;
  onOpenSectionInTasks?: (sectionPath: string) => void;
  onOpenCriticalInGantt?: (uid?: number) => void;
  onInspectPerson: (personId: string) => void;
  onSelectRisk: (riskId: string) => void;
  onSelectRiskCell?: (p: number, i: number) => void;
  onSelectTaskForDrawer?: (uid: number) => void;
  onOpenRecommendations: (taskUid: number) => void;
  forecastCoefficient?: number;
  onUpdateForecastCoefficient?: (val: number) => void;
  todayStatus?: TodayStatusMetrics;
}

export function DashboardView({
  passport,
  tasks,
  team,
  risks,
  conflicts,
  attentionItems,
  criticalSet,
  gates = [],
  onNavigate,
  onLocateTask,
  onOpenSectionInTasks,
  onOpenCriticalInGantt,
  onInspectPerson,
  onSelectRisk,
  onSelectRiskCell,
  onSelectTaskForDrawer,
  onOpenRecommendations,
  forecastCoefficient = 0.92,
  onUpdateForecastCoefficient,
  todayStatus,
}: DashboardViewProps) {
  const { permissions } = useAuth();
  const { hidePrices, displayCompactRub } = useDisplayPreferences();
  const [attentionTab, setAttentionTab] = useState<'all' | AttentionItem['category']>('all');

  // Interactive chart states
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [hoveredDonutFilter, setHoveredDonutFilter] = useState<string | null>(null);
  const [hoveredSectionUid, setHoveredSectionUid] = useState<number | null>(null);
  const [hoveredOverdueIdx, setHoveredOverdueIdx] = useState<number | null>(null);
  const [hoveredTeamId, setHoveredTeamId] = useState<string | null>(null);
  const [hoveredRiskCell, setHoveredRiskCell] = useState<{ p: number; i: number } | null>(null);
  const [selectedGateCode, setSelectedGateCode] = useState<string>(() => {
    const active = gates.find((g) => g.status === 'В процессе');
    return active?.code ?? gates[0]?.code ?? 'G3';
  });
  const [checkedCriteriaKeys, setCheckedCriteriaKeys] = useState<Record<string, boolean>>({});

  const stats = useMemo(() => {
    const leaves = tasks.filter((t) => !t.summary);
    let completed = 0;
    let overdue = 0;
    let inProgress = 0;
    let planned = 0;
    let totalBudget = 0;
    let totalFact = 0;

    for (const t of leaves) {
      totalBudget += t.budget;
      totalFact += t.fact;
      const st = getTaskStatus(t);
      if (st === 'completed') completed++;
      else if (st === 'overdue') overdue++;
      else if (st === 'in_progress') inProgress++;
      else planned++;
    }

    const root = tasks.find((t) => t.level === 0);
    const overallProgress = root ? root.progress : 0;
    const budgetPct = totalBudget > 0 ? (totalFact / totalBudget) * 100 : 0;

    return {
      totalLeaves: leaves.length,
      completed,
      overdue,
      inProgress,
      planned,
      totalBudget,
      totalFact,
      overallProgress,
      budgetPct,
    };
  }, [tasks]);

  // 1. S-curve data
  const cashflow = useMemo(() => computeMonthlyCashflow(tasks), [tasks]);
  const selectedMonthTasks = useMemo(() => {
    if (!selectedMonthKey) return [];
    return getMonthContributingTasks(tasks, selectedMonthKey).slice(0, 14);
  }, [tasks, selectedMonthKey]);

  // 2. Donut data
  const donutSegments = useMemo(() => {
    const total = Math.max(1, stats.totalLeaves);
    return [
      {
        label: 'Завершены',
        val: stats.completed,
        pct: Math.round((stats.completed / total) * 1000) / 10,
        color: '#10b981',
        filter: 'completed',
      },
      {
        label: 'В работе',
        val: stats.inProgress,
        pct: Math.round((stats.inProgress / total) * 1000) / 10,
        color: '#2563eb',
        filter: 'in_progress',
      },
      {
        label: 'Просрочены',
        val: stats.overdue,
        pct: Math.round((stats.overdue / total) * 1000) / 10,
        color: '#dc2626',
        filter: 'overdue',
      },
      {
        label: 'По плану',
        val: stats.planned,
        pct: Math.round((stats.planned / total) * 1000) / 10,
        color: '#94a3b8',
        filter: 'planned',
      },
    ];
  }, [stats]);

  // 3. Top-level WBS sections
  const topWbsSections = useMemo(() => {
    const lvl2 = tasks.filter((t) => t.level === 2 && t.budget > 0);
    if (lvl2.length > 0) return lvl2;
    return tasks.filter((t) => t.level === 1 && t.budget > 0);
  }, [tasks]);

  const maxSectionBudget = useMemo(
    () => Math.max(1, ...topWbsSections.map((s) => Math.max(s.budget, s.fact))),
    [topWbsSections]
  );

  // 4. Weekly overdue trend (10 weekly snapshots ending on REPORT_DATE)
  const weeklyOverdueSeries = useMemo(() => {
    const leaves = tasks.filter((t) => !t.summary);
    const points: Array<{ dateIso: string; label: string; count: number }> = [];
    for (let i = 9; i >= 0; i--) {
      const dateIso = addDaysIso(REPORT_DATE, -i * 7);
      let count = 0;
      for (const t of leaves) {
        if (!t.finish || t.finish >= dateIso) continue;
        if (dateIso === REPORT_DATE) {
          if (t.progress < 100) count++;
        } else {
          const fFin = getTaskFactFinish(t);
          if (t.progress < 100 || (fFin && fFin > dateIso)) {
            count++;
          }
        }
      }
      points.push({
        dateIso,
        label: formatDateRu(dateIso).slice(0, 5),
        count,
      });
    }
    return points;
  }, [tasks]);

  // 5. Team workload sorted desc
  const sortedTeamLoad = useMemo(() => {
    return [...team].sort((a, b) => b.loadPercent - a.loadPercent).slice(0, 8);
  }, [team]);

  // 6. Critical path summary
  const criticalSummary = useMemo(() => {
    const critLeaves = tasks.filter(
      (t) => !t.summary && (criticalSet ? criticalSet.has(t.uid) : t.critical)
    );
    if (critLeaves.length === 0) {
      return {
        count: 0,
        chainDays: 0,
        weightedPct: 0,
        overdueCount: 0,
        burning: [] as Task[],
        firstUid: undefined as number | undefined,
      };
    }
    let minStart = critLeaves[0].start;
    let maxFinish = critLeaves[0].finish;
    let wSum = 0;
    let pSum = 0;
    let overdueCount = 0;

    for (const t of critLeaves) {
      if (t.start && t.start < minStart) minStart = t.start;
      if (t.finish && t.finish > maxFinish) maxFinish = t.finish;
      const w = Math.max(1, t.budget || t.durationDays || 1);
      wSum += w;
      pSum += w * t.progress;
      if (t.finish < REPORT_DATE && t.progress < 100) overdueCount++;
    }

    const burning = critLeaves
      .filter((t) => t.progress < 100)
      .sort((a, b) => {
        const aOver = a.finish < REPORT_DATE ? 1 : 0;
        const bOver = b.finish < REPORT_DATE ? 1 : 0;
        if (aOver !== bOver) return bOver - aOver;
        return a.finish.localeCompare(b.finish);
      })
      .slice(0, 4);

    return {
      count: critLeaves.length,
      chainDays: Math.max(1, diffDaysIso(minStart, maxFinish) + 1),
      weightedPct: Math.round((pSum / Math.max(1, wSum)) * 10) / 10,
      overdueCount,
      burning,
      firstUid: burning[0]?.uid ?? critLeaves[0]?.uid,
    };
  }, [tasks, criticalSet]);

  // 7. 5x5 risk grid lookup
  const riskGrid = useMemo(() => {
    const map = new Map<string, RiskItem[]>();
    for (const r of risks) {
      const key = `${r.probability}-${r.impact}`;
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return map;
  }, [risks]);

  // 8. Active gate selection & criteria checklist
  const activeGate = useMemo(() => {
    return (
      gates.find((g) => g.code === selectedGateCode) ??
      gates.find((g) => g.status === 'В процессе') ??
      gates[0]
    );
  }, [gates, selectedGateCode]);

  const gateChecklistItems = useMemo(() => {
    if (!activeGate) return [];
    const parts = activeGate.criteria
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.map((text, idx) => {
      const key = `${activeGate.code}:${idx}`;
      const defaultChecked = activeGate.status === 'Прошел';
      return {
        key,
        text,
        checked:
          checkedCriteriaKeys[key] !== undefined
            ? checkedCriteriaKeys[key]
            : defaultChecked,
      };
    });
  }, [activeGate, checkedCriteriaKeys]);

  const top5Risks = useMemo(() => {
    return [...risks]
      .sort((a, b) => b.probability * b.impact - a.probability * a.impact)
      .slice(0, 5);
  }, [risks]);

  const filteredAttention = useMemo(() => {
    if (attentionTab === 'all') return attentionItems.slice(0, 16);
    return attentionItems.filter((a) => a.category === attentionTab).slice(0, 16);
  }, [attentionItems, attentionTab]);

  const countsByCategory = useMemo(() => {
    return {
      all: attentionItems.length,
      overdue: attentionItems.filter((a) => a.category === 'overdue').length,
      conflict: attentionItems.filter((a) => a.category === 'conflict').length,
      overload: attentionItems.filter((a) => a.category === 'overload').length,
      overbudget: attentionItems.filter((a) => a.category === 'overbudget').length,
    };
  }, [attentionItems]);

  // S-curve SVG coordinate math
  const sCurveGeom = useMemo(() => {
    const w = 680;
    const h = 215;
    const padL = 56;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxVal = Math.max(
      1,
      ...cashflow.map((p) => Math.max(p.planCumulative, p.factCumulative))
    );
    const n = cashflow.length;
    const getX = (i: number) =>
      n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;
    const getY = (val: number) => padT + plotH - (val / maxVal) * plotH;

    const planPts = cashflow.map((p, i) => `${getX(i).toFixed(1)},${getY(p.planCumulative).toFixed(1)}`).join(' ');
    const factPts = cashflow.map((p, i) => `${getX(i).toFixed(1)},${getY(p.factCumulative).toFixed(1)}`).join(' ');
    const factArea =
      n > 0
        ? `${getX(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${factPts} ${getX(n - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`
        : '';

    const reportMonthKey = REPORT_DATE.slice(0, 7);
    const cutIdx = cashflow.findIndex((p) => p.month === reportMonthKey);

    return { w, h, padL, padR, padT, padB, plotW, plotH, maxVal, getX, getY, planPts, factPts, factArea, cutIdx };
  }, [cashflow]);

  // Donut geometry
  const donutGeom = useMemo(() => {
    const r = 64;
    const circ = 2 * Math.PI * r;
    const total = Math.max(1, stats.totalLeaves);
    let acc = 0;
    return donutSegments.map((seg) => {
      const len = (seg.val / total) * circ;
      const offset = -acc;
      acc += len;
      return { ...seg, r, circ, len, offset };
    });
  }, [donutSegments, stats.totalLeaves]);

  const activeDonutSeg = useMemo(() => {
    if (!hoveredDonutFilter) return null;
    return donutSegments.find((s) => s.filter === hoveredDonutFilter) ?? null;
  }, [hoveredDonutFilter, donutSegments]);

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="dashboard" />

      {permissions.canEditForecast && onUpdateForecastCoefficient && (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#111]">
          <div>
            <div className="font-bold text-[#111]">
              Коэффициент корректировки прогноза выручки (для Финансового центра директора)
            </div>
            <div className="text-slate-600 mt-0.5">
              Диапазон 0,50–1,00 · Прогноз после корректировки:{' '}
              <span className="font-mono font-bold text-[#111]">
                {displayCompactRub(Math.round(stats.totalBudget * forecastCoefficient))}
              </span>{' '}
              от плана {displayCompactRub(stats.totalBudget)}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0.5}
              max={1.0}
              step={0.01}
              aria-label="Коэффициент корректировки прогноза"
              value={forecastCoefficient}
              onChange={(e) => onUpdateForecastCoefficient(Number(e.target.value))}
              className="w-36 accent-blue-600 cursor-pointer"
            />
            <input
              type="number"
              min={0.5}
              max={1.0}
              step={0.01}
              value={forecastCoefficient}
              onChange={(e) => onUpdateForecastCoefficient(Number(e.target.value))}
              className="w-20 px-2 py-1 border border-slate-300 rounded font-mono font-bold text-right text-[#111]"
            />
          </div>
        </div>
      )}

      {/* Primary Clickable KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-[#111]">
        <button
          type="button"
          onClick={() => onNavigate('gantt')}
          className="bg-white border border-slate-200 hover:border-blue-400 rounded-lg p-4 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Общий прогресс проекта</span>
            <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-[#111] tabular-nums">
              {stats.overallProgress}%
            </span>
            <span className="text-xs text-slate-700 font-mono tabular-nums">
              {formatNumberRu(tasks.length)} работ
            </span>
          </div>
          <div className="mt-2.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${Math.min(100, stats.overallProgress)}%` }}
              className="h-full bg-blue-600"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finances')}
          className="bg-white border border-slate-200 hover:border-blue-400 rounded-lg p-4 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Освоение бюджета (План / Факт)</span>
            <DollarSign className="w-4 h-4 text-slate-500 group-hover:text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-[#111] tabular-nums">
              {displayCompactRub(stats.totalFact)}
            </span>
            <span className="text-xs font-mono text-blue-700 font-semibold tabular-nums">
              {stats.budgetPct.toFixed(2).replace('.', ',')}%
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-700 font-mono tabular-nums">
            из {displayCompactRub(stats.totalBudget)} ({passport.periodStart.slice(0, 4)}–{passport.periodFinish.slice(0, 4)})
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks', { taskFilter: 'overdue' })}
          className="bg-white border border-slate-200 hover:border-red-400 rounded-lg p-4 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Просрочено на {formatDateRu(REPORT_DATE)}</span>
            <Clock className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-red-600 tabular-nums">
              {stats.overdue}
            </span>
            <span className="text-xs text-slate-700 font-mono tabular-nums">
              конфликтов связей: {conflicts.length}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-700">
            Завершено {stats.completed} · В работе {stats.inProgress}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('risks')}
          className="bg-white border border-slate-200 hover:border-amber-400 rounded-lg p-4 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Активные критические риски</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-[#111] tabular-nums">
              {risks.filter((r) => r.probability * r.impact >= 15 && r.status !== 'Минимизирован').length}
            </span>
            <span className="text-xs text-slate-700 font-mono tabular-nums">
              всего в реестре: {risks.length}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-700">
            Перегруженных ИТР (≥90%): {team.filter((m) => m.loadPercent >= 90).length}
          </div>
        </button>
      </div>

      {todayStatus && (
        <TodayStatusPanel
          metrics={todayStatus}
          title="Статус на сегодня и рапорты с площадки"
          mode="operational"
          showProjectInRows={false}
          onOpenJournal={() => onNavigate('daily_journal')}
        />
      )}

      {/* UPPER SECTION: 8 Interactive Executive Charts */}
      <div className="space-y-4">
        {/* Charts Row 1: S-Curve (8 cols) + Status Donut (4 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* 1. S-Curve */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  S-кривая освоения (План / Факт накопленно)
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Наведите для точных цифр · Нажмите на точку месяца, чтобы открыть работы за этот месяц
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#111]">
                  <span className="w-3 h-0.5 bg-slate-500 inline-block" />
                  План
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#111]">
                  <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                  Факт
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('finances')}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Финансы →
                </button>
              </div>
            </div>

            {cashflow.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-700">
                Нет данных о распределении бюджета по месяцам
              </div>
            ) : (
              <div className="relative">
                <svg
                  viewBox={`0 0 ${sCurveGeom.w} ${sCurveGeom.h}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="S-кривая освоения бюджета по месяцам"
                >
                  {/* Horizontal grid */}
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = sCurveGeom.padT + sCurveGeom.plotH * (1 - t);
                    const val = sCurveGeom.maxVal * t;
                    return (
                      <g key={t}>
                        <line
                          x1={sCurveGeom.padL}
                          y1={y}
                          x2={sCurveGeom.w - sCurveGeom.padR}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeWidth="1"
                        />
                        <text
                          x={sCurveGeom.padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-700 text-[9px] font-mono"
                        >
                          {hidePrices ? '•••' : displayCompactRub(val).replace(' ₽', '')}
                        </text>
                      </g>
                    );
                  })}

                  {/* Report date vertical cut line */}
                  {sCurveGeom.cutIdx >= 0 && (
                    <g>
                      <line
                        x1={sCurveGeom.getX(sCurveGeom.cutIdx)}
                        y1={sCurveGeom.padT}
                        x2={sCurveGeom.getX(sCurveGeom.cutIdx)}
                        y2={sCurveGeom.padT + sCurveGeom.plotH}
                        stroke="#dc2626"
                        strokeWidth="1.25"
                        strokeDasharray="4 3"
                      />
                      <text
                        x={sCurveGeom.getX(sCurveGeom.cutIdx) + 4}
                        y={sCurveGeom.padT + 10}
                        className="fill-red-700 text-[9px] font-semibold"
                      >
                        Сегодня {formatDateRu(REPORT_DATE)}
                      </text>
                    </g>
                  )}

                  {/* Fact area + lines */}
                  {sCurveGeom.factArea && (
                    <polygon points={sCurveGeom.factArea} fill="#2563eb" fillOpacity="0.08" />
                  )}
                  <polyline
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                    points={sCurveGeom.planPts}
                  />
                  <polyline
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2.5"
                    points={sCurveGeom.factPts}
                  />

                  {/* Hovered crosshair */}
                  {hoveredMonthIdx !== null && cashflow[hoveredMonthIdx] && (
                    <line
                      x1={sCurveGeom.getX(hoveredMonthIdx)}
                      y1={sCurveGeom.padT}
                      x2={sCurveGeom.getX(hoveredMonthIdx)}
                      y2={sCurveGeom.padT + sCurveGeom.plotH}
                      stroke="#94a3b8"
                      strokeWidth="1"
                    />
                  )}

                  {/* Interactive monthly points + X-labels */}
                  {cashflow.map((p, i) => {
                    const cx = sCurveGeom.getX(i);
                    const cyFact = sCurveGeom.getY(p.factCumulative);
                    const cyPlan = sCurveGeom.getY(p.planCumulative);
                    const isSelected = selectedMonthKey === p.month;
                    const isHovered = hoveredMonthIdx === i;
                    const step = Math.max(1, Math.ceil(cashflow.length / 10));
                    const showLabel = i % step === 0 || i === cashflow.length - 1;
                    return (
                      <g key={p.month}>
                        {showLabel && (
                          <text
                            x={cx}
                            y={sCurveGeom.h - 8}
                            textAnchor="middle"
                            className="fill-slate-700 text-[9px] font-mono"
                          >
                            {p.label}
                          </text>
                        )}
                        <circle
                          cx={cx}
                          cy={cyPlan}
                          r={isHovered || isSelected ? 4 : 2.5}
                          fill="#64748b"
                        />
                        <circle
                          cx={cx}
                          cy={cyFact}
                          r={isHovered || isSelected ? 5.5 : 3.5}
                          fill={isSelected ? '#1d4ed8' : '#2563eb'}
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        />
                        {/* Hit target column for easy clicking/hovering */}
                        <rect
                          x={cx - Math.max(8, sCurveGeom.plotW / Math.max(1, cashflow.length) / 2)}
                          y={sCurveGeom.padT}
                          width={Math.max(16, sCurveGeom.plotW / Math.max(1, cashflow.length))}
                          height={sCurveGeom.plotH}
                          fill="transparent"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredMonthIdx(i)}
                          onMouseLeave={() => setHoveredMonthIdx(null)}
                          onClick={() =>
                            setSelectedMonthKey((prev) => (prev === p.month ? null : p.month))
                          }
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Hover Tooltip */}
                {hoveredMonthIdx !== null && cashflow[hoveredMonthIdx] && (() => {
                  const pt = cashflow[hoveredMonthIdx];
                  const delta = pt.factCumulative - pt.planCumulative;
                  return (
                    <div className="mt-1 px-3 py-2 bg-slate-900 text-white rounded text-xs flex flex-wrap items-center justify-between gap-3 font-mono tabular-nums">
                      <span className="font-semibold font-sans">{formatMonthLabelRu(pt.month)}</span>
                      <span>План накоп.: {displayCompactRub(pt.planCumulative)}</span>
                      <span>Факт накоп.: {displayCompactRub(pt.factCumulative)}</span>
                      <span className={delta < 0 ? 'text-amber-300' : 'text-emerald-300'}>
                        Откл.: {hidePrices ? '•••' : `${delta >= 0 ? '+' : ''}${displayCompactRub(delta)}`}
                      </span>
                      <span className="text-slate-300 font-sans">Клик → работы месяца</span>
                    </div>
                  );
                })()}

                {/* Clicked Month Contributing Tasks Drawer */}
                {selectedMonthKey && (
                  <div className="mt-3 border border-blue-200 bg-blue-50/40 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[#111]">
                        Работы месяца {formatMonthLabelRu(selectedMonthKey)} ({selectedMonthTasks.length})
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedMonthKey(null)}
                        className="inline-flex items-center gap-1 text-xs text-slate-700 hover:text-[#111] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Скрыть</span>
                      </button>
                    </div>
                    {selectedMonthTasks.length === 0 ? (
                      <div className="text-xs text-slate-700">
                        Нет активных работ с бюджетом в выбранном месяце.
                      </div>
                    ) : (
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded">
                        {selectedMonthTasks.map((row) => (
                          <button
                            key={row.task.uid}
                            type="button"
                            onClick={() =>
                              onSelectTaskForDrawer
                                ? onSelectTaskForDrawer(row.task.uid)
                                : onLocateTask(row.task.uid)
                            }
                            className="w-full px-3 py-1.5 text-left hover:bg-blue-50 flex items-center justify-between gap-3 text-xs cursor-pointer"
                          >
                            <span className="text-[#111] truncate">
                              <span className="font-mono text-slate-700 mr-1.5">{row.task.path}</span>
                              {row.task.name}
                            </span>
                            <span className="font-mono text-[#111] shrink-0 tabular-nums">
                              {row.task.progress}% · План {displayCompactRub(row.planInMonth)} / Факт{' '}
                              {displayCompactRub(row.factInMonth)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Donut Chart: Статусы работ */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#111]">Статусы работ</h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Клик по сектору открывает Задачник
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Все ({formatNumberRu(stats.totalLeaves)}) →
              </button>
            </div>

            <div className="flex items-center justify-center py-1">
              <div className="relative w-44 h-44">
                <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
                  <circle
                    cx="90"
                    cy="90"
                    r="64"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="22"
                  />
                  {donutGeom.map((seg) => {
                    const isHover = hoveredDonutFilter === seg.filter;
                    return (
                      <circle
                        key={seg.filter}
                        cx="90"
                        cy="90"
                        r={seg.r}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isHover ? 26 : 22}
                        strokeDasharray={`${seg.len} ${seg.circ}`}
                        strokeDashoffset={seg.offset}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setHoveredDonutFilter(seg.filter)}
                        onMouseLeave={() => setHoveredDonutFilter(null)}
                        onClick={() => onNavigate('tasks', { taskFilter: seg.filter })}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
                  <span className="text-xl font-bold font-mono text-[#111] tabular-nums">
                    {activeDonutSeg ? formatNumberRu(activeDonutSeg.val) : formatNumberRu(stats.totalLeaves)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-700 leading-tight">
                    {activeDonutSeg
                      ? `${activeDonutSeg.label} (${activeDonutSeg.pct}%)`
                      : 'листовых работ'}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {donutSegments.map((seg) => (
                <button
                  key={seg.filter}
                  type="button"
                  onMouseEnter={() => setHoveredDonutFilter(seg.filter)}
                  onMouseLeave={() => setHoveredDonutFilter(null)}
                  onClick={() => onNavigate('tasks', { taskFilter: seg.filter })}
                  className={`px-2.5 py-1.5 rounded border text-left text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                    hoveredDonutFilter === seg.filter
                      ? 'bg-slate-100 border-slate-400'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate text-[#111] font-medium">{seg.label}</span>
                  </span>
                  <span className="font-mono font-semibold text-[#111] tabular-nums shrink-0">
                    {seg.val}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Charts Row 2: Sections Paired Bars (6 cols) + Weekly Overdue Trend (6 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* 3. Освоение по разделам верхнего уровня */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Освоение по разделам верхнего уровня (План / Факт)
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Клик по разделу открывает Задачник (WBS) с фильтром по разделу
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#111]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-slate-300 inline-block rounded-xs" />
                  План
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-blue-600 inline-block rounded-xs" />
                  Факт
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {topWbsSections.map((sec) => {
                const planW = (sec.budget / maxSectionBudget) * 100;
                const factW = (sec.fact / maxSectionBudget) * 100;
                const pct = sec.budget > 0 ? Math.round((sec.fact / sec.budget) * 1000) / 10 : 0;
                const isHover = hoveredSectionUid === sec.uid;
                return (
                  <button
                    key={sec.uid}
                    type="button"
                    onMouseEnter={() => setHoveredSectionUid(sec.uid)}
                    onMouseLeave={() => setHoveredSectionUid(null)}
                    onClick={() =>
                      onOpenSectionInTasks ? onOpenSectionInTasks(sec.path) : onLocateTask(sec.uid)
                    }
                    className={`w-full text-left p-1.5 rounded transition-colors cursor-pointer ${
                      isHover ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2 mb-1">
                      <span className="font-medium text-[#111] truncate">
                        <span className="font-mono text-slate-700 mr-1.5">{sec.path}</span>
                        {sec.name}
                      </span>
                      <span className="font-mono text-[#111] tabular-nums shrink-0">
                        {displayCompactRub(sec.fact)} / {displayCompactRub(sec.budget)} ({pct}%)
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          style={{ width: `${Math.max(planW > 0 ? 2 : 0, Math.min(100, planW))}%` }}
                          className="h-full bg-slate-300"
                        />
                      </div>
                      <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          style={{ width: `${Math.max(factW > 0 ? 2 : 0, Math.min(100, factW))}%` }}
                          className="h-full bg-blue-600"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Динамика просрочек по неделям */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Динамика просрочек по неделям (до {formatDateRu(REPORT_DATE)})
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Накопление просроченных работ · Клик открывает список просрочек
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks', { taskFilter: 'overdue' })}
                className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
              >
                Просрочено: {stats.overdue} →
              </button>
            </div>

            {(() => {
              const w = 520;
              const h = 175;
              const padL = 34;
              const padR = 14;
              const padT = 16;
              const padB = 26;
              const plotW = w - padL - padR;
              const plotH = h - padT - padB;
              const maxCnt = Math.max(1, ...weeklyOverdueSeries.map((p) => p.count));
              const colW = plotW / Math.max(1, weeklyOverdueSeries.length);

              return (
                <div>
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    className="w-full h-auto select-none"
                    role="img"
                    aria-label="Динамика просрочек по неделям"
                  >
                    {[0, 0.5, 1].map((t) => {
                      const y = padT + plotH * (1 - t);
                      return (
                        <g key={t}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={w - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth="1"
                          />
                          <text
                            x={padL - 5}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-700 text-[9px] font-mono"
                          >
                            {Math.round(maxCnt * t)}
                          </text>
                        </g>
                      );
                    })}

                    {weeklyOverdueSeries.map((pt, idx) => {
                      const barH = (pt.count / maxCnt) * plotH;
                      const x = padL + idx * colW + colW * 0.18;
                      const bw = colW * 0.64;
                      const y = padT + plotH - barH;
                      const isHover = hoveredOverdueIdx === idx;
                      return (
                        <g key={pt.dateIso}>
                          <rect
                            x={x}
                            y={y}
                            width={bw}
                            height={Math.max(2, barH)}
                            rx="2"
                            fill={isHover ? '#b91c1c' : '#dc2626'}
                            fillOpacity={idx === weeklyOverdueSeries.length - 1 ? 1 : 0.78}
                            className="cursor-pointer transition-colors"
                            onMouseEnter={() => setHoveredOverdueIdx(idx)}
                            onMouseLeave={() => setHoveredOverdueIdx(null)}
                            onClick={() => onNavigate('tasks', { taskFilter: 'overdue' })}
                          />
                          <text
                            x={x + bw / 2}
                            y={y - 4}
                            textAnchor="middle"
                            className="fill-[#111] text-[9px] font-mono font-semibold"
                          >
                            {pt.count}
                          </text>
                          <text
                            x={x + bw / 2}
                            y={h - 8}
                            textAnchor="middle"
                            className="fill-slate-700 text-[9px] font-mono"
                          >
                            {pt.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="mt-1 h-7 flex items-center justify-between px-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-[#111]">
                    {hoveredOverdueIdx !== null && weeklyOverdueSeries[hoveredOverdueIdx] ? (
                      <>
                        <span>
                          На дату {formatDateRu(weeklyOverdueSeries[hoveredOverdueIdx].dateIso)}
                        </span>
                        <span className="font-mono font-semibold text-red-700 tabular-nums">
                          {weeklyOverdueSeries[hoveredOverdueIdx].count} просроченных работ
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-slate-700">
                          Наведите на столбец для точной даты
                        </span>
                        <span className="font-mono font-semibold text-[#111] tabular-nums">
                          Текущий итог: {stats.overdue} просрочено
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Charts Row 3: Team Load 90% Threshold (4 cols) + Critical Path (4 cols) + 5x5 Risk Matrix (4 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* 5. Загрузка команды с порогом 90% */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Загрузка команды (порог 90%)
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Клик открывает карточку специалиста
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Команда →
              </button>
            </div>

            <div className="relative space-y-2 pt-3">
              {/* Vertical 90% threshold line */}
              <div
                style={{ left: '90%' }}
                className="absolute top-0 bottom-0 border-l border-dashed border-red-500 pointer-events-none z-10"
              >
                <span className="absolute -top-0.5 -translate-x-1/2 text-[10px] font-mono font-semibold text-red-700 bg-white px-1">
                  90%
                </span>
              </div>

              {sortedTeamLoad.map((m) => {
                const barWidth = Math.min(100, m.loadPercent);
                const isHover = hoveredTeamId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onMouseEnter={() => setHoveredTeamId(m.id)}
                    onMouseLeave={() => setHoveredTeamId(null)}
                    onClick={() => onInspectPerson(m.id)}
                    className={`w-full text-left rounded p-1 transition-colors cursor-pointer ${
                      isHover ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-0.5">
                      <span className="font-medium text-[#111] truncate pr-2">
                        {m.name.split(' ').slice(0, 2).join(' ')}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          m.loadPercent >= 90
                            ? 'text-red-700'
                            : m.loadPercent >= 80
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {m.loadPercent}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-xs overflow-hidden relative">
                      <div
                        style={{ width: `${barWidth}%` }}
                        className={`h-full ${
                          m.loadPercent >= 90
                            ? 'bg-red-600'
                            : m.loadPercent >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {hoveredTeamId && (() => {
              const member = team.find((x) => x.id === hoveredTeamId);
              if (!member) return null;
              return (
                <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-[#111] flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    {member.name} · {member.role}
                  </span>
                  <span className="font-mono font-semibold shrink-0 tabular-nums">
                    {member.loadPercent}%
                  </span>
                </div>
              );
            })()}
          </div>

          {/* 6. Критический путь */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111] flex items-center gap-1.5">
                  <GitBranch className="w-4 h-4 text-red-600" />
                  <span>Критический путь</span>
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Нулевой резерв (0 дн.) · Что горит сейчас
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenCriticalInGantt
                    ? onOpenCriticalInGantt(criticalSummary.firstUid)
                    : onLocateTask(criticalSummary.firstUid ?? 1)
                }
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                В Гант (КП) →
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <div className="text-[11px] text-slate-700">Длина цепи</div>
                <div className="text-sm font-bold font-mono text-[#111] tabular-nums">
                  {formatNumberRu(criticalSummary.chainDays)} дн.
                </div>
              </div>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <div className="text-[11px] text-slate-700">Задач КП</div>
                <div className="text-sm font-bold font-mono text-[#111] tabular-nums">
                  {criticalSummary.count}
                </div>
              </div>
              <div className="p-2 bg-red-50/70 border border-red-200 rounded">
                <div className="text-[11px] text-red-800">Горит КП</div>
                <div className="text-sm font-bold font-mono text-red-700 tabular-nums">
                  {criticalSummary.overdueCount}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-[#111] font-medium">Выполнение критической цепи</span>
                <span className="font-mono font-semibold text-[#111] tabular-nums">
                  {criticalSummary.weightedPct}%
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, criticalSummary.weightedPct)}%` }}
                  className="h-full bg-red-600"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded">
              {criticalSummary.burning.length === 0 ? (
                <div className="p-3 text-xs text-slate-700">
                  Все критические работы выполнены на 100%.
                </div>
              ) : (
                criticalSummary.burning.map((t) => {
                  const isLate = t.finish < REPORT_DATE && t.progress < 100;
                  return (
                    <button
                      key={t.uid}
                      type="button"
                      onClick={() =>
                        onOpenCriticalInGantt
                          ? onOpenCriticalInGantt(t.uid)
                          : onLocateTask(t.uid)
                      }
                      className="w-full px-2.5 py-1.5 text-left hover:bg-red-50/50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate text-[#111]">
                        <span className="font-mono text-slate-700 mr-1">{t.path}</span>
                        {t.name}
                      </span>
                      <span
                        className={`font-mono font-semibold shrink-0 tabular-nums ${
                          isLate ? 'text-red-700' : 'text-[#111]'
                        }`}
                      >
                        {t.progress}% · {formatDateRu(t.finish)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* 7. Мини-матрица рисков 5x5 */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Мини-матрица рисков 5×5
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Клик по ячейке фильтрует реестр рисков
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('risks')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Матрица →
              </button>
            </div>

            <div className="space-y-1">
              {[5, 4, 3, 2, 1].map((p) => (
                <div key={p} className="grid grid-cols-6 gap-1 items-center">
                  <div className="text-[11px] font-mono font-semibold text-slate-700 text-right pr-1.5">
                    P={p}
                  </div>
                  {[1, 2, 3, 4, 5].map((i) => {
                    const cellRisks = riskGrid.get(`${p}-${i}`) ?? [];
                    const score = p * i;
                    const isSelected =
                      hoveredRiskCell?.p === p && hoveredRiskCell?.i === i;
                    const zoneBg =
                      score >= 15
                        ? 'bg-red-100 hover:bg-red-200 border-red-300 text-red-900'
                        : score >= 9
                          ? 'bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900'
                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900';

                    return (
                      <button
                        key={i}
                        type="button"
                        onMouseEnter={() => setHoveredRiskCell({ p, i })}
                        onMouseLeave={() => setHoveredRiskCell(null)}
                        onClick={() =>
                          onSelectRiskCell
                            ? onSelectRiskCell(p, i)
                            : onNavigate('risks')
                        }
                        className={`h-8 rounded border text-xs font-mono font-bold flex items-center justify-center cursor-pointer transition-colors ${zoneBg} ${
                          isSelected ? 'ring-2 ring-blue-600' : ''
                        }`}
                        title={`P=${p} × I=${i} (${score}): ${cellRisks.length} рисков`}
                      >
                        {cellRisks.length > 0 ? cellRisks.length : '·'}
                      </button>
                    );
                  })}
                </div>
              ))}
              <div className="grid grid-cols-6 gap-1 pt-0.5">
                <div />
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="text-[11px] font-mono font-semibold text-slate-700 text-center"
                  >
                    I={i}
                  </div>
                ))}
              </div>
            </div>

            <div className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded flex items-center justify-between text-xs text-[#111]">
              {hoveredRiskCell ? (() => {
                const cell = riskGrid.get(`${hoveredRiskCell.p}-${hoveredRiskCell.i}`) ?? [];
                return (
                  <>
                    <span className="truncate font-medium">
                      P={hoveredRiskCell.p}×I={hoveredRiskCell.i} ({hoveredRiskCell.p * hoveredRiskCell.i}):{' '}
                      {cell[0]?.title || 'Рисков нет'}
                    </span>
                    <span className="font-mono font-semibold shrink-0 ml-2">
                      {cell.length} шт.
                    </span>
                  </>
                );
              })() : (
                <>
                  <span className="text-slate-700">Наведите или нажмите ячейку</span>
                  <span className="font-mono font-semibold">{risks.length} рисков</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Charts Row 4: Stage Gates G1-G6 Progress & Checklist */}
        {gates.length > 0 && activeGate && (
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111] flex items-center gap-2">
                  <Flag className="w-4 h-4 text-blue-600" />
                  <span>Гейты G1–G6 и чек-лист текущего этапа</span>
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Нажмите на любой гейт для просмотра контрольных критериев готовности
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('passport')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Паспорт и гейты →
              </button>
            </div>

            {/* Horizontal Gate Track */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {gates.map((g) => {
                const isSelected = g.code === activeGate.code;
                const statusBadge =
                  g.status === 'Прошел'
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    : g.status === 'В процессе'
                      ? 'text-blue-700 bg-blue-50 border-blue-300'
                      : 'text-slate-700 bg-slate-50 border-slate-200';
                return (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => setSelectedGateCode(g.code)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-mono font-bold text-[#111]">{g.code}</span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${statusBadge}`}>
                        {g.status}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#111] line-clamp-1">
                      {g.name}
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-700 tabular-nums">
                      {g.factDate ? `Факт: ${formatDateRu(g.factDate)}` : `План: ${formatDateRu(g.planDate)}`}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Gate Criteria Checklist */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#111]">
                  {activeGate.code}: {activeGate.name} ({activeGate.status})
                </div>
                <div className="text-xs font-mono text-slate-700 tabular-nums">
                  Выполнено критериев:{' '}
                  {gateChecklistItems.filter((c) => c.checked).length} из {gateChecklistItems.length} ·
                  План: {formatDateRu(activeGate.planDate)}
                </div>
              </div>

              <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      gateChecklistItems.length > 0
                        ? Math.round(
                            (gateChecklistItems.filter((c) => c.checked).length /
                              gateChecklistItems.length) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                  className="h-full bg-blue-600 transition-all"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {gateChecklistItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setCheckedCriteriaKeys((prev) => ({
                        ...prev,
                        [item.key]: !item.checked,
                      }))
                    }
                    className={`px-2.5 py-1.5 rounded border text-left text-xs flex items-start gap-2 cursor-pointer transition-colors ${
                      item.checked
                        ? 'bg-emerald-50/70 border-emerald-200 text-[#111]'
                        : 'bg-white border-slate-200 text-[#111] hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        item.checked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {item.checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="leading-snug">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LOWER SECTION: Exact Lists and Operational Detail (Preserved) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Требует внимания — Auto-detected anomalies */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span>Требует внимания (автопоиск проблем)</span>
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                Автоматически найденные просрочки, сбои связей, перегруз команды и перерасход бюджета
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { key: 'all', label: `Все (${countsByCategory.all})` },
                { key: 'overdue', label: `Просрочки (${countsByCategory.overdue})` },
                { key: 'conflict', label: `Связи (${countsByCategory.conflict})` },
                { key: 'overload', label: `Люди (${countsByCategory.overload})` },
                { key: 'overbudget', label: `Бюджет (${countsByCategory.overbudget})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setAttentionTab(t.key as typeof attentionTab)}
                  className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                    attentionTab === t.key
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-[#111] border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
            {filteredAttention.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-700">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2" />
                Отклонений в выбранной категории не обнаружено
              </div>
            ) : (
              filteredAttention.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    if (item.taskUid !== undefined) onLocateTask(item.taskUid);
                    else if (item.personId) onInspectPerson(item.personId);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (item.taskUid !== undefined) onLocateTask(item.taskUid);
                      else if (item.personId) onInspectPerson(item.personId);
                    }
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111] truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-700 truncate mt-0.5">
                      {hidePrices && item.category === 'overbudget'
                        ? 'Детали затрат скрыты'
                        : item.subtitle}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.taskUid !== undefined &&
                      (item.category === 'overdue' || item.category === 'conflict') && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenRecommendations(item.taskUid!);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer whitespace-nowrap"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Что делать</span>
                        </button>
                      )}
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        item.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {hidePrices && item.category === 'overbudget' ? '•••' : item.metric}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Task Statuses + WBS Budget Breakdown */}
        <div className="xl:col-span-5 flex flex-col gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111]">
                Статусы листовых задач ({formatNumberRu(stats.totalLeaves)})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Открыть задачник →
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: 'Завершены', val: stats.completed, color: 'text-emerald-700', filter: 'completed' },
                { label: 'В работе', val: stats.inProgress, color: 'text-blue-700', filter: 'in_progress' },
                { label: 'Просрочены', val: stats.overdue, color: 'text-red-700', filter: 'overdue' },
                { label: 'По плану', val: stats.planned, color: 'text-[#111]', filter: 'planned' },
              ].map((s) => (
                <button
                  key={s.filter}
                  type="button"
                  onClick={() => onNavigate('tasks', { taskFilter: s.filter })}
                  className="p-2.5 bg-slate-50 hover:bg-blue-50/60 border border-slate-200 rounded text-left cursor-pointer transition-colors"
                >
                  <div className="text-[11px] text-slate-700">{s.label}</div>
                  <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${s.color}`}>
                    {formatNumberRu(s.val)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 flex-1">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111]">
                Освоение по основным разделам
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('finances')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Финансы →
              </button>
            </div>
            <div className="space-y-3">
              {topWbsSections.map((sec) => {
                const pct = sec.budget > 0 ? Math.min(100, (sec.fact / sec.budget) * 100) : 0;
                return (
                  <button
                    key={sec.uid}
                    type="button"
                    onClick={() => onLocateTask(sec.uid)}
                    className="w-full text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#111] group-hover:text-blue-600 truncate pr-2">
                        {sec.path} {sec.name}
                      </span>
                      <span className="font-mono text-[#111] shrink-0 tabular-nums">
                        {displayCompactRub(sec.fact)} / {displayCompactRub(sec.budget)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }}
                        className="h-full bg-blue-600"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Team Workload + Top-5 Risks */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#111] flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Загрузка ключевых специалистов ({team.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Вся команда →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
            {team.slice(0, 8).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onInspectPerson(m.id)}
                className="text-left group cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111] group-hover:text-blue-600 truncate pr-2">
                    {m.name.split(' ').slice(0, 2).join(' ')}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      m.loadPercent >= 90
                        ? 'text-red-700'
                        : m.loadPercent >= 80
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {m.loadPercent}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, m.loadPercent)}%` }}
                    className={`h-full ${
                      m.loadPercent >= 90
                        ? 'bg-red-500'
                        : m.loadPercent >= 80
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#111] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>Топ-5 рисков проекта</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('risks')}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Матрица 5×5 →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {top5Risks.map((r) => {
              const score = r.probability * r.impact;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRisk(r.id)}
                  className="w-full py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#111] truncate">
                      <span className="font-mono text-slate-700 mr-1.5">{r.id}</span>
                      {r.title}
                    </div>
                    <div className="text-[11px] text-slate-700 truncate">
                      {r.area} · {r.status}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold shrink-0 tabular-nums ${
                      score >= 15 ? 'text-red-700' : score >= 9 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {r.probability}×{r.impact}={score}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
