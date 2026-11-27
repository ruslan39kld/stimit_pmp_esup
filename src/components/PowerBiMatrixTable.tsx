import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GanttChartSquare,
  X,
} from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { Task } from '../types/project';
import {
  type DirectorProjectSource,
  type MatrixHierarchyNode,
  type MatrixMode,
  type MatrixPeriodCell,
  type TimeframeGranularity,
  buildHierarchyMatrix,
} from '../utils/directorAnalytics';
import { formatDateRu, formatNumberRu } from '../utils/projectEngine';

interface PowerBiMatrixTableProps {
  projects: DirectorProjectSource[];
  selectedProjectId: string | 'all';
  monthFrom: string;
  monthTo: string;
  timeframe: TimeframeGranularity;
  onTimeframeChange: (tf: TimeframeGranularity) => void;
  yearFilter?: string;
  mode?: MatrixMode;
  title: string;
  subtitle?: string;
  onOpenGantt: (projectId: string, options?: { locateTaskUid?: number }) => void;
}

const TIMEFRAME_LABELS: Record<TimeframeGranularity, string> = {
  month: 'Месяц',
  quarter: 'Квартал',
  year: 'Год',
};

function fmtPct(v: number): string {
  return `${v.toFixed(1).replace('.', ',')}%`;
}

function getPeriodColSpan(mode: MatrixMode): number {
  switch (mode) {
    case 'plan_fact':
      return 2;
    case 'forecast_adj':
    case 'cashflow_timeline':
    case 'overdue':
      return 3;
    case 'uu_bu':
    case 'annual_plan':
    case 'gross_margin':
    case 'contractors':
      return 4;
  }
}

function getTotalHeaders(mode: MatrixMode, yearFilter?: string): [string, string, string, string] {
  switch (mode) {
    case 'uu_bu':
      return ['УУ всего', 'БУ всего', 'Разница УУ−БУ ₽', 'Расхожд. %'];
    case 'forecast_adj':
      return ['План всего', 'После корр. всего', 'Срезано ₽', 'Коэф.'];
    case 'annual_plan':
      return [
        yearFilter ? `План ${yearFilter}` : 'План периода',
        'Факт',
        'Прогноз до конца',
        'Вып. %',
      ];
    case 'cashflow_timeline':
      return ['План всего', 'Факт на сегодня', 'Касс. разрыв (сег.)', 'Вып. %'];
    case 'gross_margin':
      return ['Выручка всего', 'Прямые расходы', 'Маржа ₽', 'Маржа %'];
    case 'overdue':
      return ['Сумма просроч. ₽', 'Работ просроч.', 'Макс. дней отст.', 'Сумм. дней'];
    case 'contractors':
      return ['Договор всего', 'Освоено всего', 'Остаток ₽', 'Вып. %'];
    case 'plan_fact':
    default:
      return ['План всего', 'Факт всего', 'Отклонение ₽', 'Вып. %'];
  }
}

export function PowerBiMatrixTable({
  projects,
  selectedProjectId,
  monthFrom,
  monthTo,
  timeframe,
  onTimeframeChange,
  yearFilter,
  mode = 'plan_fact',
  title,
  subtitle,
  onOpenGantt,
}: PowerBiMatrixTableProps) {
  const { displayCompactRub, displayMoneyRub, hidePrices } = useDisplayPreferences();

  const matrix = useMemo(
    () =>
      buildHierarchyMatrix({
        projects,
        selectedProjectId,
        monthFrom,
        monthTo,
        timeframe,
        yearFilter,
        mode,
      }),
    [projects, selectedProjectId, monthFrom, monthTo, timeframe, yearFilter, mode]
  );

  const periodColSpan = getPeriodColSpan(mode);
  const totalHeaders = getTotalHeaders(mode, yearFilter);

  // Default expanded: Portfolio root only (shows Portfolio + Projects collapsed)
  const defaultExpanded = useMemo(() => {
    return new Set<string>([matrix.rootId]);
  }, [matrix]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(defaultExpanded));
  const [selectedWorkNode, setSelectedWorkNode] = useState<MatrixHierarchyNode | null>(null);

  useEffect(() => {
    setExpandedIds(new Set(defaultExpanded));
  }, [defaultExpanded]);

  useEffect(() => {
    if (!selectedWorkNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedWorkNode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedWorkNode]);

  const visibleRows = useMemo(() => {
    const out: MatrixHierarchyNode[] = [];
    const visit = (id: string) => {
      const node = matrix.nodeMap.get(id);
      if (!node) return;
      out.push(node);
      if (node.hasChildren && expandedIds.has(node.id)) {
        for (const cid of node.childrenIds) {
          visit(cid);
        }
      }
    };
    visit(matrix.rootId);
    return out;
  }, [matrix, expandedIds]);

  const toggleNode = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandOneMoreLevel = () => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      for (const node of visibleRows) {
        if (node.hasChildren) next.add(node.id);
      }
      return next;
    });
  };

  const collapseToProjects = () => {
    setExpandedIds(new Set([matrix.rootId]));
  };

  const selectedWorkPreds = useMemo(() => {
    if (!selectedWorkNode?.task || !selectedWorkNode.projectId) return [];
    const proj = projects.find((p) => p.id === selectedWorkNode.projectId);
    if (!proj) return [];
    const tMap = new Map<number, Task>(proj.tasks.map((t) => [t.uid, t]));
    return (selectedWorkNode.task.preds ?? []).map((pr) => {
      const predTask = tMap.get(pr.uid);
      return {
        uid: pr.uid,
        type: pr.type,
        lag: pr.lag,
        path: predTask?.path ?? String(pr.uid),
        name: predTask?.name ?? `Работа #${pr.uid}`,
      };
    });
  }, [selectedWorkNode, projects]);

  const renderNodeTotals = (node: MatrixHierarchyNode) => {
    const cellCls =
      'py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap border-r border-slate-200 bg-slate-50/40';
    const lastCls =
      'py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap bg-slate-50/40';

    if (mode === 'uu_bu') {
      const diff = node.totalUu - node.totalBu;
      const diffPct = node.totalUu > 0 ? (diff / node.totalUu) * 100 : 0;
      const isHigh = Math.abs(diffPct) > 5;
      return (
        <>
          <td className={`${cellCls} font-semibold text-blue-700`}>
            {displayCompactRub(node.totalUu)}
          </td>
          <td className={`${cellCls} font-semibold text-emerald-700`}>
            {displayCompactRub(node.totalBu)}
          </td>
          <td className={`${cellCls} font-semibold ${isHigh ? 'text-red-700' : 'text-[#111]'}`}>
            {diff > 0 && !hidePrices ? '+' : ''}
            {displayCompactRub(diff)}
          </td>
          <td className={`${lastCls} font-bold ${isHigh ? 'text-red-700' : 'text-slate-700'}`}>
            {node.totalUu > 0 || node.totalBu > 0 ? fmtPct(diffPct) : '—'}
          </td>
        </>
      );
    }

    if (mode === 'forecast_adj') {
      const cut = node.totalPlan - node.totalAdjusted;
      const coeff =
        node.totalPlan > 0 ? node.totalAdjusted / node.totalPlan : node.forecastCoefficient ?? 1;
      return (
        <>
          <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
          <td className={`${cellCls} font-semibold`}>{displayCompactRub(node.totalAdjusted)}</td>
          <td className={`${cellCls} font-semibold ${cut > 0 ? 'text-red-700' : 'text-slate-600'}`}>
            {cut > 0 && !hidePrices ? '−' : ''}
            {displayCompactRub(Math.abs(cut))}
          </td>
          <td className={lastCls}>
            {node.totalPlan > 0 ? coeff.toFixed(2).replace('.', ',') : '—'}
          </td>
        </>
      );
    }

    if (mode === 'annual_plan') {
      const pct = node.totalPlan > 0 ? (node.totalFact / node.totalPlan) * 100 : 0;
      return (
        <>
          <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
          <td className={`${cellCls} font-semibold text-blue-700`}>
            {displayCompactRub(node.totalFact)}
          </td>
          <td className={cellCls}>{displayCompactRub(node.totalForecastRem)}</td>
          <td className={lastCls}>{node.totalPlan > 0 ? fmtPct(pct) : '—'}</td>
        </>
      );
    }

    if (mode === 'cashflow_timeline') {
      const gap = node.cashGapAtCutoff;
      return (
        <>
          <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
          <td className={`${cellCls} font-semibold text-blue-700`}>
            {displayCompactRub(node.totalFact)}
          </td>
          <td
            className={`${cellCls} font-semibold ${
              gap < 0 ? 'text-red-700' : gap > 0 ? 'text-emerald-700' : 'text-slate-600'
            }`}
          >
            {gap > 0 && !hidePrices ? '+' : ''}
            {displayCompactRub(gap)}
          </td>
          <td className={lastCls}>
            {node.totalPlan > 0 ? fmtPct(node.completionPct) : '—'}
          </td>
        </>
      );
    }

    if (mode === 'gross_margin') {
      const marginRub = node.totalPlan - node.totalDirectCost;
      const marginPct = node.totalPlan > 0 ? (marginRub / node.totalPlan) * 100 : 0;
      return (
        <>
          <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
          <td className={cellCls}>{displayCompactRub(node.totalDirectCost)}</td>
          <td
            className={`${cellCls} font-semibold ${
              marginRub < 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {displayCompactRub(marginRub)}
          </td>
          <td
            className={`${lastCls} font-bold ${
              marginPct < 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {node.totalPlan > 0 ? fmtPct(marginPct) : '—'}
          </td>
        </>
      );
    }

    if (mode === 'overdue') {
      return (
        <>
          <td className={`${cellCls} font-semibold`}>
            {displayCompactRub(node.totalOverdueBudget)}
          </td>
          <td
            className={`${cellCls} font-bold ${
              node.totalOverdueCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {formatNumberRu(node.totalOverdueCount)}
          </td>
          <td className={`${cellCls} font-bold ${node.maxLateDays > 0 ? 'text-red-700' : 'text-slate-600'}`}>
            {node.maxLateDays > 0 ? `${formatNumberRu(node.maxLateDays)} дн.` : '—'}
          </td>
          <td className={`${lastCls} font-semibold text-red-700`}>
            {node.sumLateDays > 0 ? `${formatNumberRu(node.sumLateDays)} дн.` : '—'}
          </td>
        </>
      );
    }

    if (mode === 'contractors') {
      const rem = Math.max(0, node.totalPlan - node.totalFact);
      return (
        <>
          <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
          <td className={`${cellCls} font-semibold text-blue-700`}>
            {displayCompactRub(node.totalFact)}
          </td>
          <td className={cellCls}>{displayCompactRub(rem)}</td>
          <td className={lastCls}>
            {node.totalPlan > 0 ? fmtPct(node.completionPct) : '—'}
          </td>
        </>
      );
    }

    // plan_fact default
    return (
      <>
        <td className={cellCls}>{displayCompactRub(node.totalPlan)}</td>
        <td className={cellCls}>{displayCompactRub(node.totalFact)}</td>
        <td
          className={`${cellCls} font-semibold ${
            node.deviationRub < 0
              ? 'text-red-700'
              : node.deviationRub > 0
                ? 'text-emerald-700'
                : 'text-slate-600'
          }`}
        >
          {node.deviationRub > 0 && !hidePrices ? '+' : ''}
          {displayCompactRub(node.deviationRub)}
        </td>
        <td className={lastCls}>
          {node.totalPlan > 0 ? fmtPct(node.completionPct) : '—'}
        </td>
      </>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden text-[#111]">
      {/* Header Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#111]">{title}</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {subtitle ||
              'Клик по строке Портфеля, Проекта или Раздела WBS раскрывает иерархию; клик по работе открывает карточку'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={expandOneMoreLevel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#111] bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
            title="Раскрыть следующий уровень вложенности WBS"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
            <span>Раскрыть уровень</span>
          </button>

          <button
            type="button"
            onClick={collapseToProjects}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#111] bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
            title="Свернуть до уровня проектов"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
            <span>Свернуть</span>
          </button>

          <div
            role="group"
            aria-label="Детализация периодов матрицы"
            className="inline-flex rounded-md border border-slate-300 bg-white p-0.5"
          >
            {(['month', 'quarter', 'year'] as TimeframeGranularity[]).map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onTimeframeChange(tf)}
                  className={`px-3 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    active ? 'bg-blue-600 text-white' : 'text-[#111] hover:bg-slate-100'
                  }`}
                >
                  {TIMEFRAME_LABELS[tf]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
        <table className="w-full border-collapse text-xs text-left">
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold uppercase tracking-wider text-slate-800">
              <th
                rowSpan={2}
                className="sticky left-0 z-30 bg-slate-100 py-2 px-3 min-w-[320px] max-w-[420px] border-r border-slate-300 align-middle"
              >
                Иерархия (Портфель → Проект → Раздел → Работа)
              </th>
              {matrix.periods.map((p) => (
                <th
                  key={p.key}
                  colSpan={periodColSpan}
                  className="py-1.5 px-2 text-center border-r border-slate-300 whitespace-nowrap"
                >
                  {p.label}
                </th>
              ))}
              <th
                colSpan={4}
                className="py-1.5 px-2 text-center bg-slate-200/80 whitespace-nowrap"
              >
                {mode === 'annual_plan' && yearFilter ? `Итого ${yearFilter}` : 'Итого за период'}
              </th>
            </tr>
            <tr className="bg-slate-50 border-b border-slate-300 text-[10px] font-semibold uppercase tracking-wider text-slate-700">
              {matrix.periods.map((p) => (
                <PeriodSubHeaders key={p.key} mode={mode} />
              ))}
              {totalHeaders.map((hdr, idx) => (
                <th
                  key={hdr}
                  className={`py-1.5 px-2.5 text-right bg-slate-100/80 whitespace-nowrap ${
                    idx < 3 ? 'border-r border-slate-200' : ''
                  }`}
                >
                  {hdr}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visibleRows.length === 0 || matrix.periods.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(5, 5 + matrix.periods.length * periodColSpan)}
                  className="py-8 px-4 text-center text-xs text-slate-600"
                >
                  За выбранный период нет данных для отображения матрицы.
                </td>
              </tr>
            ) : (
              visibleRows.map((node) => {
                const isExpanded = expandedIds.has(node.id);
                const isPortfolio = node.levelType === 'portfolio';
                const isProject = node.levelType === 'project';
                const isSection = node.levelType === 'section';
                const isWork = node.levelType === 'work';

                const rowBg = isPortfolio
                  ? 'bg-slate-100 font-bold text-[#111]'
                  : isProject
                    ? 'bg-blue-50/70 font-bold text-[#111]'
                    : isSection
                      ? 'bg-slate-50/80 font-semibold text-[#111]'
                      : 'bg-white hover:bg-blue-50/40 text-[#111]';

                const stickyCellBg = isPortfolio
                  ? 'bg-slate-100'
                  : isProject
                    ? 'bg-blue-50'
                    : isSection
                      ? 'bg-slate-50'
                      : 'bg-white group-hover:bg-blue-50';

                const indentPx = Math.min(node.depth * 18, 96);

                return (
                  <tr
                    key={node.id}
                    onClick={() => {
                      if (node.hasChildren) toggleNode(node.id);
                      else if (isWork) setSelectedWorkNode(node);
                    }}
                    className={`group border-b border-slate-200 cursor-pointer ${rowBg}`}
                  >
                    <td
                      className={`sticky left-0 z-10 py-2 px-3 min-w-[320px] max-w-[420px] border-r border-slate-300 align-top ${stickyCellBg}`}
                    >
                      <div
                        className="flex items-start gap-1.5"
                        style={{ paddingLeft: `${indentPx}px` }}
                      >
                        {node.hasChildren ? (
                          <span
                            aria-label={isExpanded ? 'Свернуть' : 'Развернуть'}
                            className="mt-0.5 w-4 h-4 rounded border border-slate-300 bg-white text-slate-700 inline-flex items-center justify-center shrink-0"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </span>
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}

                        <div className="min-w-0">
                          <div className="leading-snug break-words">
                            {(isSection || isWork) && (
                              <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                                {node.wbsPath}
                              </span>
                            )}
                            <span className={isWork ? 'text-blue-800 hover:underline font-medium' : ''}>
                              {node.title}
                            </span>
                          </div>
                          {isWork && node.task && (
                            <div className="mt-0.5 text-[11px] text-slate-600 font-normal leading-tight">
                              {node.contractorName} · {formatDateRu(node.task.start)} —{' '}
                              {formatDateRu(node.task.finish)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {matrix.periods.map((p) => (
                      <PeriodModeCells
                        key={p.key}
                        mode={mode}
                        cell={node.valuesByPeriod[p.key]}
                        hidePrices={hidePrices}
                        displayCompactRub={displayCompactRub}
                      />
                    ))}

                    {renderNodeTotals(node)}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Work Card Modal on Leaf Task Click */}
      {selectedWorkNode && selectedWorkNode.task && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedWorkNode(null)}
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto text-[#111]"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-mono text-slate-600">
                  {selectedWorkNode.projectName} · WBS {selectedWorkNode.wbsPath}
                </div>
                <h3 className="text-base font-bold text-[#111] leading-snug">
                  {selectedWorkNode.title}
                </h3>
                {selectedWorkNode.sectionBreadcrumbs &&
                  selectedWorkNode.sectionBreadcrumbs.length > 0 && (
                    <div className="text-xs text-slate-600 leading-snug">
                      {selectedWorkNode.sectionBreadcrumbs.join(' → ')}
                    </div>
                  )}
              </div>
              <button
                type="button"
                aria-label="Закрыть карточку работы"
                onClick={() => setSelectedWorkNode(null)}
                className="p-1.5 rounded hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    План ₽
                  </div>
                  <div className="mt-1 font-mono font-bold text-[#111] tabular-nums">
                    {displayCompactRub(selectedWorkNode.task.budget)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {hidePrices ? 'Скрыто' : displayMoneyRub(selectedWorkNode.task.budget)}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Факт ₽
                  </div>
                  <div className="mt-1 font-mono font-bold text-blue-700 tabular-nums">
                    {displayCompactRub(selectedWorkNode.task.fact)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {hidePrices ? 'Скрыто' : displayMoneyRub(selectedWorkNode.task.fact)}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Остаток ₽
                  </div>
                  <div className="mt-1 font-mono font-bold text-[#111] tabular-nums">
                    {displayCompactRub(
                      Math.max(0, selectedWorkNode.task.budget - selectedWorkNode.task.fact)
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Готовность
                  </div>
                  <div className="mt-1 font-mono font-bold text-[#111] tabular-nums">
                    {selectedWorkNode.task.progress}%
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Длит.: {selectedWorkNode.task.durationDays} дн.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border border-slate-200 rounded-lg p-3.5">
                <div>
                  <span className="text-slate-600">Подрядчик:</span>{' '}
                  <span className="font-semibold text-[#111]">
                    {selectedWorkNode.contractorName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600">Плановые сроки:</span>{' '}
                  <span className="font-mono font-semibold text-[#111] tabular-nums">
                    {formatDateRu(selectedWorkNode.task.start)} —{' '}
                    {formatDateRu(selectedWorkNode.task.finish)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600">Фактические даты:</span>{' '}
                  <span className="font-mono font-semibold text-[#111] tabular-nums">
                    {selectedWorkNode.task.factStart
                      ? formatDateRu(selectedWorkNode.task.factStart)
                      : '—'}{' '}
                    —{' '}
                    {selectedWorkNode.task.factFinish
                      ? formatDateRu(selectedWorkNode.task.factFinish)
                      : 'в работе'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600">Критический путь:</span>{' '}
                  <span className="font-semibold text-[#111]">
                    {selectedWorkNode.task.critical ? 'Да (критическая работа)' : 'Нет'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#111]">
                  Предшественники ({selectedWorkPreds.length})
                </div>
                {selectedWorkPreds.length === 0 ? (
                  <div className="text-xs text-slate-600">
                    Предшествующих связей нет
                  </div>
                ) : (
                  <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                    {selectedWorkPreds.map((pr) => (
                      <div key={`${pr.uid}-${pr.type}`} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[#111]">
                          <span className="font-mono text-slate-500 mr-1.5">{pr.path}</span>
                          {pr.name}
                        </span>
                        <span className="font-mono text-slate-700 shrink-0">
                          {pr.type}
                          {pr.lag ? (pr.lag > 0 ? `+${pr.lag}д` : `${pr.lag}д`) : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedWorkNode(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-[#111] bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
              >
                Закрыть
              </button>
              {selectedWorkNode.projectId && (
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedWorkNode.projectId!;
                    const uid = selectedWorkNode.task!.uid;
                    setSelectedWorkNode(null);
                    onOpenGantt(pid, { locateTaskUid: uid });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                >
                  <GanttChartSquare className="w-3.5 h-3.5" />
                  <span>Открыть в Ганте</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PeriodSubHeaders({ mode }: { mode: MatrixMode }) {
  const cols: string[] = (() => {
    switch (mode) {
      case 'uu_bu':
        return ['УУ ₽', 'БУ ₽', 'Разн. ₽', 'Расх. %'];
      case 'forecast_adj':
        return ['План ₽', 'Корр. ₽', 'Срез. ₽'];
      case 'annual_plan':
        return ['План', 'Факт', 'Прогн.', '%'];
      case 'cashflow_timeline':
        return ['План нак.', 'Факт нак.', 'Разрыв'];
      case 'gross_margin':
        return ['Выручка', 'Расходы', 'Маржа ₽', 'Маржа %'];
      case 'overdue':
        return ['Сумма ₽', 'Работ', 'Отст. дн.'];
      case 'contractors':
        return ['Договор', 'Освоено', 'Остаток', '%'];
      case 'plan_fact':
      default:
        return ['План ₽', 'Факт ₽'];
    }
  })();

  return (
    <>
      {cols.map((c, idx) => (
        <th
          key={c}
          className={`py-1.5 px-2 text-right whitespace-nowrap ${
            idx === cols.length - 1 ? 'border-r border-slate-300' : 'border-r border-slate-200'
          }`}
        >
          {c}
        </th>
      ))}
    </>
  );
}

function PeriodModeCells({
  mode,
  cell,
  hidePrices,
  displayCompactRub,
}: {
  mode: MatrixMode;
  cell?: MatrixPeriodCell;
  hidePrices: boolean;
  displayCompactRub: (v: number) => string;
}) {
  const c: MatrixPeriodCell = cell ?? {
    plan: 0,
    fact: 0,
    uu: 0,
    bu: 0,
    adjusted: 0,
    directCost: 0,
    forecastRem: 0,
    overdueBudget: 0,
    overdueCount: 0,
    maxLateDays: 0,
    sumLateDays: 0,
  };

  const tdMid =
    'py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap border-r border-slate-200';
  const tdEnd =
    'py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap border-r border-slate-300';

  if (mode === 'uu_bu') {
    const diff = c.uu - c.bu;
    const diffPct = c.uu > 0 ? (diff / c.uu) * 100 : 0;
    const isHigh = Math.abs(diffPct) > 5;
    const hasData = c.uu !== 0 || c.bu !== 0;
    return (
      <>
        <td className={`${tdMid} ${c.uu > 0 ? 'text-blue-700 font-semibold' : 'text-slate-300'}`}>
          {c.uu !== 0 ? displayCompactRub(c.uu) : '—'}
        </td>
        <td className={`${tdMid} ${c.bu > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-300'}`}>
          {c.bu !== 0 ? displayCompactRub(c.bu) : '—'}
        </td>
        <td
          className={`${tdMid} ${
            !hasData
              ? 'text-slate-300'
              : isHigh
                ? 'text-red-700 font-semibold'
                : 'text-[#111]'
          }`}
        >
          {hasData ? `${diff > 0 && !hidePrices ? '+' : ''}${displayCompactRub(diff)}` : '—'}
        </td>
        <td
          className={`${tdEnd} ${
            !hasData
              ? 'text-slate-300'
              : isHigh
                ? 'text-red-700 font-bold'
                : 'text-slate-600'
          }`}
        >
          {hasData ? fmtPct(diffPct) : '—'}
        </td>
      </>
    );
  }

  if (mode === 'forecast_adj') {
    const cut = c.plan - c.adjusted;
    return (
      <>
        <td className={tdMid}>
          {c.plan !== 0 ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
        </td>
        <td className={`${tdMid} ${c.adjusted > 0 ? 'text-[#111] font-semibold' : 'text-slate-300'}`}>
          {c.adjusted !== 0 ? displayCompactRub(c.adjusted) : '—'}
        </td>
        <td className={`${tdEnd} ${cut > 0 ? 'text-red-700' : 'text-slate-300'}`}>
          {cut !== 0 ? `${cut > 0 && !hidePrices ? '−' : ''}${displayCompactRub(Math.abs(cut))}` : '—'}
        </td>
      </>
    );
  }

  if (mode === 'annual_plan') {
    const pct = c.plan > 0 ? (c.fact / c.plan) * 100 : 0;
    return (
      <>
        <td className={tdMid}>
          {c.plan !== 0 ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
        </td>
        <td className={`${tdMid} ${c.fact > 0 ? 'text-blue-700 font-semibold' : 'text-slate-300'}`}>
          {c.fact !== 0 ? displayCompactRub(c.fact) : '—'}
        </td>
        <td className={`${tdMid} ${c.forecastRem > 0 ? 'text-slate-700' : 'text-slate-300'}`}>
          {c.forecastRem !== 0 ? displayCompactRub(c.forecastRem) : '—'}
        </td>
        <td className={`${tdEnd} ${c.plan > 0 ? 'text-[#111]' : 'text-slate-300'}`}>
          {c.plan > 0 ? fmtPct(pct) : '—'}
        </td>
      </>
    );
  }

  if (mode === 'cashflow_timeline') {
    const gap = c.fact - c.plan;
    const hasData = c.plan !== 0 || c.fact !== 0;
    return (
      <>
        <td className={tdMid}>
          {hasData ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
        </td>
        <td className={`${tdMid} ${c.fact > 0 ? 'text-blue-700 font-semibold' : 'text-slate-300'}`}>
          {hasData ? displayCompactRub(c.fact) : '—'}
        </td>
        <td
          className={`${tdEnd} ${
            !hasData
              ? 'text-slate-300'
              : gap < 0
                ? 'text-red-700 font-semibold'
                : gap > 0
                  ? 'text-emerald-700 font-semibold'
                  : 'text-slate-600'
          }`}
        >
          {hasData ? `${gap > 0 && !hidePrices ? '+' : ''}${displayCompactRub(gap)}` : '—'}
        </td>
      </>
    );
  }

  if (mode === 'gross_margin') {
    const marginRub = c.plan - c.directCost;
    const marginPct = c.plan > 0 ? (marginRub / c.plan) * 100 : 0;
    return (
      <>
        <td className={tdMid}>
          {c.plan !== 0 ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
        </td>
        <td className={`${tdMid} ${c.directCost !== 0 ? 'text-slate-700' : 'text-slate-300'}`}>
          {c.directCost !== 0 ? displayCompactRub(c.directCost) : '—'}
        </td>
        <td
          className={`${tdMid} ${
            c.plan === 0
              ? 'text-slate-300'
              : marginRub < 0
                ? 'text-red-700 font-semibold'
                : 'text-emerald-700 font-semibold'
          }`}
        >
          {c.plan !== 0 ? displayCompactRub(marginRub) : '—'}
        </td>
        <td
          className={`${tdEnd} ${
            c.plan === 0 ? 'text-slate-300' : marginPct < 0 ? 'text-red-700 font-bold' : 'text-emerald-700'
          }`}
        >
          {c.plan > 0 ? fmtPct(marginPct) : '—'}
        </td>
      </>
    );
  }

  if (mode === 'overdue') {
    return (
      <>
        <td className={`${tdMid} ${c.overdueBudget > 0 ? 'text-[#111] font-semibold' : 'text-slate-300'}`}>
          {c.overdueBudget > 0 ? displayCompactRub(c.overdueBudget) : '—'}
        </td>
        <td className={`${tdMid} ${c.overdueCount > 0 ? 'text-red-700 font-bold' : 'text-slate-300'}`}>
          {c.overdueCount > 0 ? formatNumberRu(c.overdueCount) : '—'}
        </td>
        <td className={`${tdEnd} ${c.maxLateDays > 0 ? 'text-red-700 font-semibold' : 'text-slate-300'}`}>
          {c.maxLateDays > 0 ? `${formatNumberRu(c.maxLateDays)} д.` : '—'}
        </td>
      </>
    );
  }

  if (mode === 'contractors') {
    const rem = Math.max(0, c.plan - c.fact);
    const pct = c.plan > 0 ? (c.fact / c.plan) * 100 : 0;
    return (
      <>
        <td className={tdMid}>
          {c.plan !== 0 ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
        </td>
        <td className={`${tdMid} ${c.fact > 0 ? 'text-blue-700 font-semibold' : 'text-slate-300'}`}>
          {c.fact !== 0 ? displayCompactRub(c.fact) : '—'}
        </td>
        <td className={`${tdMid} ${rem > 0 ? 'text-slate-700' : 'text-slate-300'}`}>
          {c.plan !== 0 ? displayCompactRub(rem) : '—'}
        </td>
        <td className={`${tdEnd} ${c.plan > 0 ? 'text-[#111]' : 'text-slate-300'}`}>
          {c.plan > 0 ? fmtPct(pct) : '—'}
        </td>
      </>
    );
  }

  return (
    <>
      <td className={tdMid}>
        {c.plan !== 0 ? displayCompactRub(c.plan) : <span className="text-slate-300">—</span>}
      </td>
      <td
        className={`${tdEnd} ${
          c.fact > 0 ? 'text-blue-700 font-semibold' : 'text-slate-300'
        }`}
      >
        {c.fact !== 0 ? displayCompactRub(c.fact) : '—'}
      </td>
    </>
  );
}
