import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Info,
  Layers,
  Plus,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { EstimateLine, Task } from '../types/project';
import {
  REPORT_DATE,
  computeMonthlyCashflow,
  computeScheduleForecast,
  diffDaysIso,
  formatDateRu,
  formatMonthLabelRu,
  formatNumberRu,
  getMonthContributingTasks,
  getTaskHierarchyTrail,
} from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

interface FinancesViewProps {
  tasks: Task[];
  estimateLines: EstimateLine[];
  forecastCoefficient?: number;
  onUpdateForecastCoefficient?: (val: number) => void;
  onUpdateEstimateLines: (lines: EstimateLine[]) => void;
  onSelectTaskForDrawer: (uid: number) => void;
  onLocateTask: (uid: number) => void;
  onOpenSectionInTasks: (sectionPath: string) => void;
}

type DrilldownKind =
  | { type: 'kpi'; key: 'bac' | 'ac' | 'ev' | 'pv' | 'remaining' | 'eac' | 'forecast' }
  | { type: 'month'; monthKey: string; label: string; planMonthly: number; factMonthly: number };

export function FinancesView({
  tasks,
  estimateLines,
  forecastCoefficient = 0.92,
  onUpdateForecastCoefficient,
  onUpdateEstimateLines,
  onSelectTaskForDrawer,
  onLocateTask,
  onOpenSectionInTasks,
}: FinancesViewProps) {
  const { permissions } = useAuth();
  const { hidePrices, displayCompactRub, displayMoneyRub } = useDisplayPreferences();
  const [chartMode, setChartMode] = useState<'monthly' | 'cumulative'>('monthly');
  const [expandedSectionPath, setExpandedSectionPath] = useState<string | null>(null);
  const [expandedCbsId, setExpandedCbsId] = useState<string | null>(null);
  const [newCbsCode, setNewCbsCode] = useState('');
  const [newCbsChapter, setNewCbsChapter] = useState('Глава 2. СМР');
  const [newCbsName, setNewCbsName] = useState('');
  const [drilldown, setDrilldown] = useState<DrilldownKind | null>(null);

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.uid, t])), [tasks]);
  const cashflow = useMemo(() => computeMonthlyCashflow(tasks), [tasks]);
  const forecast = useMemo(() => computeScheduleForecast(tasks), [tasks]);

  const metrics = useMemo(() => {
    const leaves = tasks.filter((t) => !t.summary);
    let planTotal = 0;
    let factTotal = 0;
    let earnedValue = 0;
    let plannedValueToDate = 0;

    for (const t of leaves) {
      planTotal += t.budget;
      factTotal += t.fact;
      earnedValue += t.budget * (t.progress / 100);
      if (t.finish <= REPORT_DATE) {
        plannedValueToDate += t.budget;
      } else if (t.start <= REPORT_DATE) {
        const span = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
        const elapsed = Math.max(0, diffDaysIso(t.start, REPORT_DATE) + 1);
        plannedValueToDate += t.budget * Math.min(1, elapsed / span);
      }
    }

    const spi = plannedValueToDate > 0 ? earnedValue / plannedValueToDate : 1;
    const cpi = factTotal > 0 ? earnedValue / factTotal : 1;
    const eac = cpi > 0 ? planTotal / cpi : planTotal;
    const varianceAtCompletion = planTotal - eac;

    return {
      planTotal,
      factTotal,
      earnedValue,
      plannedValueToDate,
      spi,
      cpi,
      eac,
      varianceAtCompletion,
      remaining: Math.max(0, planTotal - factTotal),
    };
  }, [tasks]);

  const sectionBreakdown = useMemo(() => {
    return tasks
      .filter((t) => (t.level === 2 || t.level === 3) && t.budget > 0)
      .slice(0, 28);
  }, [tasks]);

  const sectionDetailTasks = useMemo(() => {
    if (!expandedSectionPath) return [];
    return tasks
      .filter(
        (t) =>
          !t.summary &&
          (t.path === expandedSectionPath || t.path.startsWith(`${expandedSectionPath}.`))
      )
      .sort((a, b) => b.budget - a.budget);
  }, [tasks, expandedSectionPath]);

  const cbsAggregation = useMemo(() => {
    const lineIdSet = new Set(estimateLines.map((l) => l.id));
    const buckets = new Map<
      string,
      { count: number; plan: number; fact: number; tasks: Task[] }
    >();
    for (const l of estimateLines) {
      buckets.set(l.id, { count: 0, plan: 0, fact: 0, tasks: [] });
    }
    const unassigned = { count: 0, plan: 0, fact: 0, tasks: [] as Task[] };

    for (const t of tasks) {
      if (t.summary) continue;
      const key = t.estimateLineId && lineIdSet.has(t.estimateLineId) ? t.estimateLineId : null;
      const target = key ? buckets.get(key)! : unassigned;
      target.count++;
      target.plan += t.budget;
      target.fact += t.fact;
      target.tasks.push(t);
    }

    const rows = estimateLines.map((line) => {
      const b = buckets.get(line.id) ?? { count: 0, plan: 0, fact: 0, tasks: [] };
      return {
        line,
        isUnassigned: false,
        count: b.count,
        plan: b.plan,
        fact: b.fact,
        tasks: b.tasks.sort((a, b2) => b2.budget - a.budget),
      };
    });

    if (unassigned.count > 0) {
      rows.push({
        line: {
          id: '__unassigned',
          code: 'Б/С',
          chapter: 'Не распределено',
          name: 'Работы без назначенной статьи сметы CBS',
        },
        isUnassigned: true,
        count: unassigned.count,
        plan: unassigned.plan,
        fact: unassigned.fact,
        tasks: unassigned.tasks.sort((a, b2) => b2.budget - a.budget),
      });
    }
    return rows;
  }, [tasks, estimateLines]);

  const drilldownContent = useMemo(() => {
    if (!drilldown) return null;
    const leaves = tasks.filter((t) => !t.summary);

    if (drilldown.type === 'month') {
      const contribs = getMonthContributingTasks(tasks, drilldown.monthKey);
      return {
        title: `Расшифровка за ${formatMonthLabelRu(drilldown.monthKey)}`,
        subtitle: `Плановое и фактическое освоение распределено пропорционально календарным дням работ в этом месяце`,
        formula:
          'Вклад работы в месяц = Бюджет (или Факт) работы × (Дней работы в этом месяце / Всего дней работы)',
        summaryStats: [
          { label: 'План за месяц', value: displayMoneyRub(drilldown.planMonthly) },
          { label: 'Факт за месяц', value: displayMoneyRub(drilldown.factMonthly) },
          { label: 'Работ в этом месяце', value: formatNumberRu(contribs.length) },
        ],
        rows: contribs.slice(0, 150).map((c) => ({
          task: c.task,
          colA: displayCompactRub(c.planInMonth),
          colB: c.factInMonth > 0 ? displayCompactRub(c.factInMonth) : '—',
        })),
        colALabel: 'План в мес.',
        colBLabel: 'Факт в мес.',
        totalRows: contribs.length,
      };
    }

    switch (drilldown.key) {
      case 'bac': {
        const rows = [...leaves]
          .filter((t) => t.budget > 0)
          .sort((a, b) => b.budget - a.budget);
        return {
          title: 'Расшифровка: Плановый бюджет (BAC)',
          subtitle: 'Сумма плановых бюджетов всех листовых работ проекта без двойного счёта сводных разделов',
          formula: `BAC = Σ Бюджет(листовая работа) = ${displayMoneyRub(metrics.planTotal)}`,
          summaryStats: [
            { label: 'Листовых работ с бюджетом', value: formatNumberRu(rows.length) },
            { label: 'Итого план (BAC)', value: displayMoneyRub(metrics.planTotal) },
          ],
          rows: rows.slice(0, 150).map((t) => ({
            task: t,
            colA: displayCompactRub(t.budget),
            colB: `${t.progress}%`,
          })),
          colALabel: 'Бюджет план',
          colBLabel: '% гот.',
          totalRows: rows.length,
        };
      }
      case 'ac': {
        const rows = [...leaves]
          .filter((t) => t.fact > 0)
          .sort((a, b) => b.fact - a.fact);
        return {
          title: 'Расшифровка: Фактическое освоение (AC)',
          subtitle: 'Факт по каждой работе рассчитывается автоматически от выполненного объёма и % готовности: Бюджет × (% / 100)',
          formula: `AC = Σ Факт(работа) = ${displayMoneyRub(metrics.factTotal)}`,
          summaryStats: [
            { label: 'Работ с фактическим освоением', value: formatNumberRu(rows.length) },
            { label: 'Итого факт (AC)', value: displayMoneyRub(metrics.factTotal) },
            {
              label: 'Доля от бюджета',
              value: `${((metrics.factTotal / Math.max(1, metrics.planTotal)) * 100).toFixed(2).replace('.', ',')}%`,
            },
          ],
          rows: rows.slice(0, 150).map((t) => ({
            task: t,
            colA: displayCompactRub(t.budget),
            colB: displayCompactRub(t.fact),
          })),
          colALabel: 'План ₽',
          colBLabel: 'Факт ₽',
          totalRows: rows.length,
        };
      }
      case 'ev':
      case 'pv': {
        const isEv = drilldown.key === 'ev';
        const rows = leaves
          .map((t) => {
            const evPart = t.budget * (t.progress / 100);
            let pvPart = 0;
            if (t.finish <= REPORT_DATE) pvPart = t.budget;
            else if (t.start <= REPORT_DATE) {
              const span = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
              const elapsed = Math.max(0, diffDaysIso(t.start, REPORT_DATE) + 1);
              pvPart = t.budget * Math.min(1, elapsed / span);
            }
            return { task: t, evPart, pvPart };
          })
          .filter((x) => (isEv ? x.evPart > 0 : x.pvPart > 0))
          .sort((a, b) => (isEv ? b.evPart - a.evPart : b.pvPart - a.pvPart));
        return {
          title: isEv
            ? 'Расшифровка: Освоенный объём (EV)'
            : `Расшифровка: Плановый объём к дате ${formatDateRu(REPORT_DATE)} (PV)`,
          subtitle: isEv
            ? 'Стоимость фактически выполненных на текущий момент работ по графику'
            : 'Стоимость работ, которые должны были быть выполнены по плану к дате отчёта 21.01.2025',
          formula: isEv
            ? `EV = Σ (Бюджет работы × % выполнения) = ${displayMoneyRub(metrics.earnedValue)}`
            : `PV = Σ (Бюджет × Доля срока до 21.01.2025) = ${displayMoneyRub(metrics.plannedValueToDate)}`,
          summaryStats: [
            { label: 'Освоенный объём (EV)', value: displayMoneyRub(metrics.earnedValue) },
            { label: 'План к дате (PV)', value: displayMoneyRub(metrics.plannedValueToDate) },
            { label: 'Индекс скорости (SPI = EV/PV)', value: metrics.spi.toFixed(2) },
          ],
          rows: rows.slice(0, 150).map((x) => ({
            task: x.task,
            colA: displayCompactRub(x.pvPart),
            colB: displayCompactRub(x.evPart),
          })),
          colALabel: 'План к дате (PV)',
          colBLabel: 'Освоено (EV)',
          totalRows: rows.length,
        };
      }
      case 'remaining': {
        const rows = [...leaves]
          .filter((t) => t.budget - t.fact > 0)
          .sort((a, b) => b.budget - b.fact - (a.budget - a.fact));
        return {
          title: 'Расшифровка: Остаток финансирования и работ',
          subtitle: 'Разница между плановым бюджетом и фактически закрытым объёмом по незавершённым работам',
          formula: `Остаток = BAC − AC = ${displayMoneyRub(metrics.planTotal)} − ${displayMoneyRub(metrics.factTotal)} = ${displayMoneyRub(metrics.remaining)}`,
          summaryStats: [
            { label: 'Незакрытых работ с бюджетом', value: formatNumberRu(rows.length) },
            { label: 'Остаток к освоению', value: displayMoneyRub(metrics.remaining) },
          ],
          rows: rows.slice(0, 150).map((t) => ({
            task: t,
            colA: displayCompactRub(t.budget),
            colB: displayCompactRub(Math.max(0, t.budget - t.fact)),
          })),
          colALabel: 'План ₽',
          colBLabel: 'Остаток ₽',
          totalRows: rows.length,
        };
      }
      case 'eac':
      case 'forecast': {
        const rows = [...leaves]
          .filter((t) => t.fact > 0 || t.finish < REPORT_DATE)
          .sort((a, b) => b.budget - a.budget);
        return {
          title: 'Расшифровка прогноза сроков и стоимости (EVM)',
          subtitle: 'Расчёт по текущему темпу освоения и фактической стоимости выполненных работ',
          formula: `Прогноз стоимости EAC = BAC / CPI (${metrics.cpi.toFixed(2)}) = ${displayMoneyRub(metrics.eac)} · Прогноз срока = 21.01.2025 + (Остаток дней / SPI ${metrics.spi.toFixed(2)}) = ${formatDateRu(forecast.forecastFinishIso)}`,
          summaryStats: [
            { label: 'Индекс сроков (SPI)', value: metrics.spi.toFixed(2) },
            { label: 'Индекс стоимости (CPI)', value: metrics.cpi.toFixed(2) },
            { label: 'Прогноз окончания', value: formatDateRu(forecast.forecastFinishIso) },
            { label: 'Прогноз стоимости', value: displayCompactRub(metrics.eac) },
          ],
          rows: rows.slice(0, 150).map((t) => ({
            task: t,
            colA: displayCompactRub(t.budget),
            colB: displayCompactRub(t.fact),
          })),
          colALabel: 'План ₽',
          colBLabel: 'Факт ₽',
          totalRows: rows.length,
        };
      }
    }
  }, [drilldown, tasks, metrics, forecast, displayCompactRub, displayMoneyRub]);

  const maxMonthlyVal = useMemo(() => {
    let m = 1;
    for (const p of cashflow) {
      if (p.planMonthly > m) m = p.planMonthly;
      if (p.factMonthly > m) m = p.factMonthly;
    }
    return m;
  }, [cashflow]);

  const maxCumVal = useMemo(() => {
    const last = cashflow[cashflow.length - 1];
    return Math.max(1, last?.planCumulative ?? 1, last?.factCumulative ?? 1);
  }, [cashflow]);

  const svgW = 920;
  const svgH = 240;
  const padL = 58;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const sCurvePaths = useMemo(() => {
    if (cashflow.length === 0) return { planPath: '', factPath: '' };
    const xStep = plotW / Math.max(1, cashflow.length - 1);
    const planPts = cashflow.map((p, idx) => {
      const x = padL + idx * xStep;
      const y = padT + plotH - (p.planCumulative / maxCumVal) * plotH;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    });

    const factPoints = cashflow.filter((p) => p.month <= REPORT_DATE.slice(0, 7));
    const factPts = factPoints.map((p, idx) => {
      const x = padL + idx * xStep;
      const y = padT + plotH - (p.factCumulative / maxCumVal) * plotH;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return { planPath: planPts.join(' '), factPath: factPts.join(' ') };
  }, [cashflow, maxCumVal, plotW, plotH]);

  const delayMonthsApprox = Math.round(Math.abs(forecast.delayDays) / 30);

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="finances" />

      {/* 100% Data-driven Clickable KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 text-[#111]">
        <button
          type="button"
          onClick={() => setDrilldown({ type: 'kpi', key: 'bac' })}
          className="text-left bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 rounded-lg p-4 transition-colors cursor-pointer group"
          title="Нажмите для расшифровки планового бюджета"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Плановый бюджет (BAC)</span>
            <Info className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono text-[#111] mt-1 tabular-nums">
            {displayCompactRub(metrics.planTotal)}
          </div>
          <div className="text-xs font-mono text-slate-700 mt-1 tabular-nums">
            {displayMoneyRub(metrics.planTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDrilldown({ type: 'kpi', key: 'ac' })}
          className="text-left bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 rounded-lg p-4 transition-colors cursor-pointer group"
          title="Нажмите для расшифровки фактического освоения"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Фактическое освоение (AC)</span>
            <Info className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono text-blue-700 mt-1 tabular-nums">
            {displayCompactRub(metrics.factTotal)}
          </div>
          <div className="text-xs font-mono text-slate-700 mt-1 tabular-nums">
            {((metrics.factTotal / Math.max(1, metrics.planTotal)) * 100).toFixed(2).replace('.', ',')}% от бюджета
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <button
            type="button"
            onClick={() => setDrilldown({ type: 'kpi', key: 'ev' })}
            className="text-left hover:text-blue-700 cursor-pointer group"
            title="Нажмите для расшифровки освоенного объёма (EV)"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Освоенный объём (EV)</span>
              <Info className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
            </div>
            <div className="text-xl font-bold font-mono text-[#111] group-hover:text-blue-700 mt-1 tabular-nums">
              {displayCompactRub(metrics.earnedValue)}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setDrilldown({ type: 'kpi', key: 'pv' })}
            className="text-left text-xs text-slate-700 hover:text-blue-700 hover:underline mt-1 font-mono tabular-nums cursor-pointer"
            title="Нажмите для расшифровки планового объёма к дате (PV)"
          >
            План к дате (PV): {displayCompactRub(metrics.plannedValueToDate)}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <button
            type="button"
            onClick={() => setDrilldown({ type: 'kpi', key: 'forecast' })}
            className="text-left cursor-pointer group"
            title="Нажмите для расшифровки индексов SPI и CPI"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Индексы (SPI / CPI)</span>
              <Info className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  metrics.spi >= 0.95 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                SPI {metrics.spi.toFixed(2)}
              </span>
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  metrics.cpi >= 0.98 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                CPI {metrics.cpi.toFixed(2)}
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setDrilldown({ type: 'kpi', key: 'remaining' })}
            className="text-left text-xs text-slate-700 hover:text-blue-700 hover:underline mt-1 font-mono tabular-nums cursor-pointer"
            title="Нажмите для расшифровки остатка бюджета"
          >
            Остаток: {displayCompactRub(metrics.remaining)}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setDrilldown({ type: 'kpi', key: 'eac' })}
          className="text-left bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 rounded-lg p-4 transition-colors cursor-pointer group"
          title="Нажмите для расшифровки прогноза итоговой стоимости (EAC)"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Прогноз итога (EAC)</span>
            <Info className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono text-[#111] mt-1 tabular-nums">
            {displayCompactRub(metrics.eac)}
          </div>
          <div
            className={`text-xs font-mono mt-1 tabular-nums ${
              metrics.varianceAtCompletion >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            Отклонение: {hidePrices ? '' : metrics.varianceAtCompletion >= 0 ? '+' : ''}
            {displayCompactRub(metrics.varianceAtCompletion)}
          </div>
        </button>
      </div>

      {/* Plain-Russian EVM Forecast Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setDrilldown({ type: 'kpi', key: 'forecast' })}
          className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-lg p-4 space-y-1.5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Прогноз даты окончания (простыми словами)</span>
            </div>
            <span className="font-mono text-xs font-semibold text-amber-700">
              {formatDateRu(forecast.forecastFinishIso)}
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Сейчас стройка идёт со скоростью{' '}
            <strong className="font-mono text-slate-900">
              {Math.round(forecast.spi * 100)}%
            </strong>{' '}
            от планового темпа (SPI = {forecast.spi.toFixed(2)}). Если темп не ускорить, объект завершится около{' '}
            <strong className="text-slate-900">{formatDateRu(forecast.forecastFinishIso)}</strong>{' '}
            вместо планового{' '}
            <strong className="text-slate-900">{formatDateRu(forecast.planFinishIso)}</strong>{' '}
            ({forecast.delayDays > 0
              ? `отставание +${forecast.delayDays} дн., примерно ${delayMonthsApprox} мес.`
              : forecast.delayDays < 0
                ? `опережение ${forecast.delayDays} дн.`
                : 'точно в срок'}).
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrilldown({ type: 'kpi', key: 'eac' })}
          className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-lg p-4 space-y-1.5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111]">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <span>Прогноз итоговой стоимости (простыми словами)</span>
            </div>
            <span className="font-mono text-xs font-semibold text-[#111]">
              {displayCompactRub(forecast.eac)}
            </span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            На каждый вложенный рубль сейчас приходится{' '}
            <strong className="font-mono text-[#111]">
              {hidePrices ? '•••' : `${forecast.cpi.toFixed(2)} ₽`}
            </strong>{' '}
            выполненных работ. При сохранении текущей эффективности итоговые затраты составят{' '}
            <strong className="text-[#111]">{displayCompactRub(forecast.eac)}</strong> при плановом бюджете{' '}
            <strong className="text-[#111]">{displayCompactRub(forecast.bac)}</strong>{' '}
            ({forecast.costOverrun > 1_000_000
              ? `прогнозный перерасход ${displayCompactRub(forecast.costOverrun)}`
              : 'в пределах утверждённого бюджета'}).
          </p>
        </button>
      </div>

      {/* Forecast Coefficient Adjustment (PM & Manager editable; others read-only) */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#111]">
        <div>
          <div className="font-bold text-[#111]">
            Коэффициент корректировки прогноза выручки (0,50–1,00)
          </div>
          <div className="text-slate-600 mt-0.5">
            План ({displayCompactRub(metrics.planTotal)}) × Коэффициент = Прогноз после корректировки:{' '}
            <span className="font-mono font-bold text-[#111]">
              {displayCompactRub(Math.round(metrics.planTotal * forecastCoefficient))}
            </span>
          </div>
        </div>
        {permissions.canEditForecast && onUpdateForecastCoefficient ? (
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
        ) : (
          <div className="font-mono font-bold text-slate-700">
            Коэффициент: {forecastCoefficient.toFixed(2).replace('.', ',')} (редактируют РП и Менеджер)
          </div>
        )}
      </div>

      {/* Dynamic Cashflow Chart (Every month is clickable for breakdown) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-[#111]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111]">
              Динамика освоения бюджета по графику
            </h2>
            <p className="text-xs text-slate-700">
              Рассчитывается по календарным дням работ — сдвиг в Ганте переносит деньги на новые месяцы · Нажмите на любой столбец для расшифровки
            </p>
          </div>
          <div className="flex items-center border border-slate-200 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setChartMode('monthly')}
              className={`px-3 py-1 text-xs font-medium cursor-pointer ${
                chartMode === 'monthly'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-[#111] hover:bg-slate-50'
              }`}
            >
              Помесячно (План / Факт)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('cumulative')}
              className={`px-3 py-1 text-xs font-medium cursor-pointer ${
                chartMode === 'cumulative'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-[#111] hover:bg-slate-50'
              }`}
            >
              Накопительная S-кривая
            </button>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[680px] h-64 select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              const val = (chartMode === 'monthly' ? maxMonthlyVal : maxCumVal) * r;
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
                    {hidePrices
                      ? '•••'
                      : val >= 1e9
                        ? `${(val / 1e9).toFixed(1)}B`
                        : `${Math.round(val / 1e6)}M`}
                  </text>
                </g>
              );
            })}

            {chartMode === 'monthly' ? (
              cashflow.map((p, idx) => {
                const slotW = plotW / Math.max(1, cashflow.length);
                const barW = Math.max(4, slotW * 0.7);
                const slotX = padL + idx * slotW;
                const x = slotX + (slotW - barW) / 2;
                const hPlan = (p.planMonthly / maxMonthlyVal) * plotH;
                const hFact = (p.factMonthly / maxMonthlyVal) * plotH;
                const isJan25 = p.month === '2025-01';
                const isActive =
                  drilldown?.type === 'month' && drilldown.monthKey === p.month;
                return (
                  <g
                    key={p.month}
                    onClick={() =>
                      setDrilldown({
                        type: 'month',
                        monthKey: p.month,
                        label: p.label,
                        planMonthly: p.planMonthly,
                        factMonthly: p.factMonthly,
                      })
                    }
                    className="cursor-pointer group"
                  >
                    {/* Wide invisible hit target so clicking any month column is effortless */}
                    <rect
                      x={slotX}
                      y={padT}
                      width={slotW}
                      height={plotH}
                      fill={isActive ? 'rgba(37,99,235,0.09)' : 'transparent'}
                    >
                      <title>{`${p.label} — План: ${displayCompactRub(p.planMonthly)} | Факт: ${displayCompactRub(p.factMonthly)} (нажмите для расшифровки)`}</title>
                    </rect>
                    <rect
                      x={x}
                      y={padT + plotH - hPlan}
                      width={barW}
                      height={hPlan}
                      fill={isActive ? '#60a5fa' : '#93c5fd'}
                      rx={1}
                    />
                    {hFact > 0 && (
                      <rect
                        x={x}
                        y={padT + plotH - hFact}
                        width={barW}
                        height={hFact}
                        fill="#2563eb"
                        rx={1}
                      />
                    )}
                    {isJan25 && (
                      <line
                        x1={x + barW / 2}
                        y1={padT}
                        x2={x + barW / 2}
                        y2={padT + plotH}
                        stroke="#dc2626"
                        strokeWidth={1.5}
                      />
                    )}
                    {idx % 4 === 0 && (
                      <text
                        x={x + barW / 2}
                        y={svgH - 10}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {p.label}
                      </text>
                    )}
                  </g>
                );
              })
            ) : (
              <>
                <path d={sCurvePaths.planPath} fill="none" stroke="#94a3b8" strokeWidth={2.2} />
                <path d={sCurvePaths.factPath} fill="none" stroke="#2563eb" strokeWidth={2.8} />
                {cashflow.map((p, idx) => {
                  const x = padL + idx * (plotW / Math.max(1, cashflow.length - 1));
                  const yPlan = padT + plotH - (p.planCumulative / maxCumVal) * plotH;
                  return (
                    <g
                      key={p.month}
                      onClick={() =>
                        setDrilldown({
                          type: 'month',
                          monthKey: p.month,
                          label: p.label,
                          planMonthly: p.planMonthly,
                          factMonthly: p.factMonthly,
                        })
                      }
                      className="cursor-pointer"
                    >
                      <circle cx={x} cy={yPlan} r={5} fill="transparent">
                        <title>{`${p.label} — Накоп. план: ${displayCompactRub(p.planCumulative)} (нажмите для расшифровки)`}</title>
                      </circle>
                      {idx % 4 === 0 && (
                        <text
                          x={x}
                          y={svgH - 10}
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {p.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 bg-blue-300 inline-block rounded-xs" /> Плановое финансирование
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 bg-blue-600 inline-block rounded-xs" /> Фактическое освоение (по 21.01.2025)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-red-600 inline-block" /> Срез отчёта (Янв 25)
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Клик по любому столбцу графика открывает список работ этого месяца
          </span>
        </div>
      </div>

      {/* WBS Chapters Table with Click-to-Expand Section Tasks */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              План / Факт по разделам и объектам (уровни 2–3)
            </h3>
            <p className="text-xs text-slate-500">
              Нажмите на любой раздел, чтобы открыть детализацию по задачам внутри него
            </p>
          </div>
          {expandedSectionPath && (
            <button
              type="button"
              onClick={() => setExpandedSectionPath(null)}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Свернуть детализацию
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">WBS</th>
                <th className="py-2.5 px-3">Раздел / Объект</th>
                <th className="py-2.5 px-3 text-right">План (₽)</th>
                <th className="py-2.5 px-3 text-right">Факт (₽)</th>
                <th className="py-2.5 px-3 text-right">Освоение</th>
                <th className="py-2.5 px-3 text-right">Прогресс графика</th>
                <th className="py-2.5 px-3 text-right">Задачник</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {sectionBreakdown.map((sec) => {
                const absPct = sec.budget > 0 ? (sec.fact / sec.budget) * 100 : 0;
                const isOpen = expandedSectionPath === sec.path;
                return (
                  <tr
                    key={sec.uid}
                    onClick={() =>
                      setExpandedSectionPath(isOpen ? null : sec.path)
                    }
                    className={`hover:bg-blue-50/50 cursor-pointer ${
                      isOpen
                        ? 'bg-blue-50'
                        : sec.level === 2
                          ? 'bg-slate-50/70 font-semibold'
                          : ''
                    }`}
                  >
                    <td className="py-2 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-blue-600" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span>{sec.path}</span>
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[#111] font-medium">{sec.name}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#111]">
                      {displayCompactRub(sec.budget)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-700 font-semibold">
                      {displayCompactRub(sec.fact)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#111]">
                      {absPct.toFixed(1).replace('.', ',')}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#111]">
                      {sec.progress}%
                    </td>
                    <td
                      className="py-2 px-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenSectionInTasks(sec.path)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                      >
                        <span>Открыть задачи</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Section Drilldown Task List */}
        {expandedSectionPath && (
          <div className="border-t-2 border-blue-200 bg-slate-50/60 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#111]">
                Детализация задач раздела {expandedSectionPath} ({formatNumberRu(sectionDetailTasks.length)} работ)
              </span>
              <div className="flex items-center gap-3">
                <span className="text-slate-700 hidden sm:inline">Отсортировано по убыванию планового бюджета</span>
                <button
                  type="button"
                  onClick={() => onOpenSectionInTasks(expandedSectionPath)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded cursor-pointer"
                >
                  <span>В задачник с фильтром</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <tr>
                    <th className="py-2 px-3">WBS</th>
                    <th className="py-2 px-3">Работа</th>
                    <th className="py-2 px-2">Сроки план</th>
                    <th className="py-2 px-2 text-right">%</th>
                    <th className="py-2 px-3 text-right">План</th>
                    <th className="py-2 px-3 text-right">Факт</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sectionDetailTasks.slice(0, 120).map((t) => (
                    <tr key={t.uid} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onLocateTask(t.uid)}
                          className="hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{t.path}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </button>
                      </td>
                      <td className="py-1.5 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectTaskForDrawer(t.uid)}
                          className="text-left text-[#111] hover:text-blue-600 cursor-pointer"
                        >
                          {t.name}
                        </button>
                      </td>
                      <td className="py-1.5 px-2 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatDateRu(t.start)} — {formatDateRu(t.finish)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-[#111] tabular-nums">
                        {t.progress}%
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-[#111] whitespace-nowrap tabular-nums">
                        {displayCompactRub(t.budget)}
                      </td>
                      <td
                        className={`py-1.5 px-3 text-right font-mono whitespace-nowrap tabular-nums ${
                          t.fact > t.budget && t.budget > 0 ? 'text-red-700 font-semibold' : 'text-blue-700'
                        }`}
                      >
                        {displayCompactRub(t.fact)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sectionDetailTasks.length > 120 && (
                <div className="px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border-t border-slate-200">
                  Показаны первые 120 наиболее крупных работ из {formatNumberRu(sectionDetailTasks.length)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Project Estimate (CBS) Section */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden text-[#111]">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#111]">
                Смета проекта (CBS) — статьи затрат ({estimateLines.length})
              </h3>
              <p className="text-xs text-slate-700">
                Суммы по статьям сметы считаются автоматически из привязанных работ графика (нажмите строку для списка работ)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {!permissions.canEditEstimate && (
              <span
                className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded"
                title="недоступно для вашей роли"
              >
                Редактирование сметы недоступно для вашей роли
              </span>
            )}
            <div className="text-xs font-mono font-bold text-[#111] tabular-nums">
              Итого смета: {displayCompactRub(metrics.planTotal)}
            </div>
          </div>
        </div>

        {/* Add CBS line form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!permissions.canEditEstimate || !newCbsName.trim()) return;
            const created: EstimateLine = {
              id: `est-${Date.now().toString(36)}`,
              code: newCbsCode.trim() || `Гл.2-${estimateLines.length + 1}`,
              chapter: newCbsChapter.trim() || 'Глава 2. СМР',
              name: newCbsName.trim(),
            };
            onUpdateEstimateLines([...estimateLines, created]);
            setNewCbsCode('');
            setNewCbsName('');
          }}
          className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
        >
          <input
            type="text"
            disabled={!permissions.canEditEstimate}
            title={!permissions.canEditEstimate ? 'недоступно для вашей роли' : undefined}
            value={newCbsCode}
            onChange={(e) => setNewCbsCode(e.target.value)}
            placeholder="Код (Гл.2-КЖ)"
            className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
          />
          <input
            type="text"
            disabled={!permissions.canEditEstimate}
            title={!permissions.canEditEstimate ? 'недоступно для вашей роли' : undefined}
            value={newCbsChapter}
            onChange={(e) => setNewCbsChapter(e.target.value)}
            placeholder="Глава сметы"
            className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
          />
          <input
            type="text"
            disabled={!permissions.canEditEstimate}
            title={!permissions.canEditEstimate ? 'недоступно для вашей роли' : undefined}
            value={newCbsName}
            onChange={(e) => setNewCbsName(e.target.value)}
            placeholder="Название новой сметной статьи CBS..."
            className="sm:col-span-5 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={!permissions.canEditEstimate || !newCbsName.trim()}
            title={!permissions.canEditEstimate ? 'недоступно для вашей роли' : undefined}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить статью</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <th className="py-2 px-3 w-28">Код CBS</th>
                <th className="py-2 px-3 w-44">Глава</th>
                <th className="py-2 px-3">Наименование статьи сметы</th>
                <th className="py-2 px-3 text-right w-20">Работ</th>
                <th className="py-2 px-3 text-right w-32">План (₽)</th>
                <th className="py-2 px-3 text-right w-32">Факт (₽)</th>
                <th className="py-2 px-3 text-right w-24">Осв. %</th>
                <th className="py-2 px-2 w-10 text-center">Уд.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {cbsAggregation.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-xs text-slate-700">
                    Смета пока пуста — добавьте статьи затрат через форму выше
                  </td>
                </tr>
              ) : (
                cbsAggregation.map((row) => {
                  const pct = row.plan > 0 ? (row.fact / row.plan) * 100 : 0;
                  const isExpanded = expandedCbsId === row.line.id;
                  return (
                    <tr
                      key={row.line.id}
                      onClick={() => setExpandedCbsId(isExpanded ? null : row.line.id)}
                      className={`cursor-pointer ${
                        isExpanded ? 'bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>{row.line.code}</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-700">{row.line.chapter}</td>
                      <td className="py-2 px-3 font-medium text-[#111]">{row.line.name}</td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-[#111] tabular-nums">
                        {formatNumberRu(row.count)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.plan)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.fact)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-[#111] tabular-nums">
                        {pct.toFixed(1).replace('.', ',')}%
                      </td>
                      <td
                        className="py-2 px-2 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!row.isUnassigned && (
                          <button
                            type="button"
                            disabled={!permissions.canEditEstimate}
                            onClick={() => {
                              if (!permissions.canEditEstimate) return;
                              onUpdateEstimateLines(
                                estimateLines.filter((l) => l.id !== row.line.id)
                              );
                              if (expandedCbsId === row.line.id) setExpandedCbsId(null);
                            }}
                            title={!permissions.canEditEstimate ? 'недоступно для вашей роли' : 'Удалить сметную статью'}
                            aria-label="Удалить сметную статью"
                            className="p-1 text-slate-500 hover:text-red-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {expandedCbsId && (() => {
          const activeRow = cbsAggregation.find((r) => r.line.id === expandedCbsId);
          if (!activeRow) return null;
          return (
            <div className="border-t-2 border-blue-200 bg-slate-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#111]">
                  Работы по статье {activeRow.line.code} «{activeRow.line.name}» ({formatNumberRu(activeRow.tasks.length)})
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedCbsId(null)}
                  className="text-blue-700 font-semibold hover:underline cursor-pointer"
                >
                  Скрыть
                </button>
              </div>
              {activeRow.tasks.length === 0 ? (
                <div className="text-xs text-slate-700 py-2">
                  К этой статье пока не привязана ни одна работа. Назначьте статью в Задачнике (WBS) или карточке задачи.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <tr>
                        <th className="py-1.5 px-3">WBS</th>
                        <th className="py-1.5 px-3">Работа</th>
                        <th className="py-1.5 px-2 text-right">%</th>
                        <th className="py-1.5 px-3 text-right">План</th>
                        <th className="py-1.5 px-3 text-right">Факт</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {activeRow.tasks.slice(0, 80).map((t) => (
                        <tr key={t.uid} className="hover:bg-slate-50">
                          <td className="py-1.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onLocateTask(t.uid)}
                              className="hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{t.path}</span>
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </button>
                          </td>
                          <td className="py-1.5 px-3">
                            <button
                              type="button"
                              onClick={() => onSelectTaskForDrawer(t.uid)}
                              className="text-left text-[#111] hover:text-blue-700 cursor-pointer"
                            >
                              {t.name}
                            </button>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-[#111]">
                            {t.progress}%
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono text-[#111] whitespace-nowrap">
                            {displayCompactRub(t.budget)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono text-blue-700 whitespace-nowrap">
                            {displayCompactRub(t.fact)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Formula & Contributing Tasks Breakdown Modal (Расшифровка расчёта) */}
      {drilldownContent && (
        <div
          onClick={() => setDrilldown(null)}
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-lg shadow-2xl max-w-4xl w-full max-h-[86vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {drilldownContent.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {drilldownContent.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Закрыть расшифровку"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 border-b border-slate-200 bg-white">
              <div className="bg-blue-50/70 border border-blue-200 rounded-md px-3 py-2 text-xs text-blue-950 font-mono">
                {drilldownContent.formula}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                {drilldownContent.summaryStats.map((st) => (
                  <div
                    key={st.label}
                    className="bg-slate-50 border border-slate-200 rounded p-2.5 text-xs"
                  >
                    <div className="text-slate-500 text-[11px]">{st.label}</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {st.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2 px-3">WBS</th>
                    <th className="py-2 px-3">Работа и блок</th>
                    <th className="py-2 px-2">Сроки</th>
                    <th className="py-2 px-3 text-right">{drilldownContent.colALabel}</th>
                    <th className="py-2 px-3 text-right">{drilldownContent.colBLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {drilldownContent.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                        В этом периоде / категории нет входящих работ
                      </td>
                    </tr>
                  ) : (
                    drilldownContent.rows.map(({ task: t, colA, colB }) => {
                      const trail = getTaskHierarchyTrail(t, taskMap);
                      return (
                        <tr key={t.uid} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setDrilldown(null);
                                onLocateTask(t.uid);
                              }}
                              className="hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
                              title="Показать на диаграмме Ганта"
                            >
                              <span>{t.path}</span>
                              <ExternalLink className="w-3 h-3 opacity-50" />
                            </button>
                          </td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => {
                                setDrilldown(null);
                                onSelectTaskForDrawer(t.uid);
                              }}
                              className="text-left font-medium text-slate-900 hover:text-blue-600 cursor-pointer"
                            >
                              {t.name}
                            </button>
                            {trail.pathLabel && (
                              <div className="text-[11px] text-slate-500">
                                {trail.pathLabel}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateRu(t.start)} — {formatDateRu(t.finish)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-800 whitespace-nowrap tabular-nums">
                            {colA}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                            {colB}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              {drilldownContent.totalRows > 150 && (
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
                  Показаны первые 150 наиболее значимых работ из {formatNumberRu(drilldownContent.totalRows)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
