import { AlertTriangle, CalendarCheck, CheckCircle2, ClipboardList, ExternalLink } from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { ModuleId } from '../types/project';
import type { TodayStatusMetrics } from '../utils/directorAnalytics';
import { diffDaysIso, formatDateRu, formatNumberRu } from '../utils/projectEngine';

interface TodayStatusPanelProps {
  metrics: TodayStatusMetrics;
  title?: string;
  mode?: 'executive' | 'operational';
  showProjectInRows?: boolean;
  onOpenJournal?: (projectId: string, targetModule?: ModuleId) => void;
}

function formatReportFreshness(cutoffDate: string, reportDate: string, timeStr: string): string {
  const diff = diffDaysIso(reportDate, cutoffDate);
  if (diff === 0) return `сегодня, ${timeStr}`;
  if (diff === 1) return `вчера, ${timeStr}`;
  return `${formatDateRu(reportDate)}, ${timeStr}`;
}

export function TodayStatusPanel({
  metrics,
  title = 'Статус на сегодня',
  mode = 'executive',
  showProjectInRows = true,
  onOpenJournal,
}: TodayStatusPanelProps) {
  const { displayCompactRub, displayMoneyRub, hidePrices } = useDisplayPreferences();

  const isLagging = metrics.varianceRub < 0;
  const isAhead = metrics.varianceRub > 0;
  const absDays = Math.abs(metrics.varianceDays);

  const freshnessStr = metrics.latestReport
    ? formatReportFreshness(
        metrics.cutoffDate,
        metrics.latestReport.date,
        metrics.latestReport.timeStr
      )
    : 'данных с объектов ещё нет';

  if (mode === 'executive') {
    return (
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden text-[#111]">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-sm font-bold text-[#111]">{title}</h2>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            На текущую дату · {formatDateRu(metrics.cutoffDate)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Освоено на сегодня
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-[#111] tabular-nums">
              {displayCompactRub(metrics.factToToday)}
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums truncate">
              {hidePrices ? 'Скрыто' : displayMoneyRub(metrics.factToToday)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              План на сегодня
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-[#111] tabular-nums">
              {displayCompactRub(metrics.planToToday)}
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums truncate">
              {hidePrices ? 'Скрыто' : displayMoneyRub(metrics.planToToday)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              {isLagging ? 'Отставание ₽ и дн.' : isAhead ? 'Опережение ₽ и дн.' : 'Отклонение ₽ и дн.'}
            </div>
            <div
              className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                isLagging ? 'text-red-700' : isAhead ? 'text-emerald-700' : 'text-[#111]'
              }`}
            >
              {metrics.varianceRub > 0 && !hidePrices ? '+' : ''}
              {displayCompactRub(metrics.varianceRub)}
            </div>
            <div
              className={`mt-0.5 text-xs font-mono font-semibold tabular-nums ${
                isLagging ? 'text-red-700' : isAhead ? 'text-emerald-700' : 'text-slate-600'
              }`}
            >
              {metrics.varianceDays > 0
                ? `+${absDays}`
                : metrics.varianceDays < 0
                  ? `−${absDays}`
                  : '0'}{' '}
              дн. · {metrics.variancePct > 0 ? '+' : ''}
              {metrics.variancePct.toFixed(1).replace('.', ',')}%
            </div>
          </div>
        </div>

        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600 font-mono tabular-nums">
          Данные на сегодня, {formatDateRu(metrics.cutoffDate)} · последнее поступление данных с объектов:{' '}
          <span className="font-semibold text-[#111]">{freshnessStr}</span>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden text-[#111]">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarCheck className="w-4 h-4 text-blue-600 shrink-0" />
          <div>
            <h2 className="text-sm font-bold text-[#111]">
              {title} ({formatDateRu(metrics.cutoffDate)})
            </h2>
            <p className="text-xs text-slate-600">
              Оперативное освоение на текущую дату, последний рапорт прораба и контроль тишины с площадки
            </p>
          </div>
        </div>
        <span className="text-xs font-mono text-slate-600 tabular-nums">
          План/факт с начала стройки по {formatDateRu(metrics.cutoffDate)}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Column 1: Earned vs Plan to Today */}
        <div className="p-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            Выполнение на текущую дату
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-slate-600">Освоено на сегодня</div>
              <div className="mt-0.5 text-lg font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(metrics.factToToday)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums truncate">
                {hidePrices ? 'Скрыто' : displayMoneyRub(metrics.factToToday)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-600">План на сегодня</div>
              <div className="mt-0.5 text-lg font-bold font-mono text-[#111] tabular-nums">
                {displayCompactRub(metrics.planToToday)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums truncate">
                {hidePrices ? 'Скрыто' : displayMoneyRub(metrics.planToToday)}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              {isLagging ? 'Отставание:' : isAhead ? 'Опережение:' : 'По плану:'}
            </span>
            <div className="text-right">
              <span
                className={`text-sm font-bold font-mono tabular-nums ${
                  isLagging ? 'text-red-700' : isAhead ? 'text-emerald-700' : 'text-[#111]'
                }`}
              >
                {metrics.varianceRub > 0 && !hidePrices ? '+' : ''}
                {displayCompactRub(metrics.varianceRub)}
              </span>
              <span
                className={`ml-2 text-xs font-mono font-semibold tabular-nums ${
                  isLagging ? 'text-red-700' : isAhead ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                ({metrics.varianceDays > 0 ? `+${absDays}` : metrics.varianceDays < 0 ? `−${absDays}` : '0'} дн.
                {' · '}
                {metrics.variancePct > 0 ? '+' : ''}
                {metrics.variancePct.toFixed(1).replace('.', ',')}%)
              </span>
            </div>
          </div>
        </div>

        {/* Column 2: Latest Site Report */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <ClipboardList className="w-3.5 h-3.5 text-blue-600" />
              <span>Последний отчёт с объекта</span>
            </div>
            {metrics.latestReport && onOpenJournal && (
              <button
                type="button"
                onClick={() => onOpenJournal(metrics.latestReport!.projectId, 'daily_journal')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                <span>Журнал</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>

          {metrics.latestReport ? (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono font-bold text-sm text-[#111] tabular-nums">
                  {formatDateRu(metrics.latestReport.date)} · {metrics.latestReport.timeStr}
                </span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  обновлено работ: {formatNumberRu(metrics.latestReport.worksUpdatedCount)}
                </span>
              </div>
              {showProjectInRows && (
                <div className="font-semibold text-[#111] truncate">
                  {metrics.latestReport.projectName}
                </div>
              )}
              <div className="text-slate-700">
                Участок: <span className="font-medium text-[#111]">{metrics.latestReport.siteName}</span>
              </div>
              <div className="text-slate-700">
                Прораб: <span className="font-semibold text-[#111]">{metrics.latestReport.foremanName}</span>
              </div>
            </div>
          ) : (
            <div className="py-4 text-xs text-slate-600">
              Отчёты с площадки ещё не поступали
            </div>
          )}
        </div>

        {/* Column 3: Silent Sites & Subcontractors (> 3 days) */}
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              {metrics.silentEntities.length > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>Не отчитались (&gt; 3 дн.)</span>
            </div>
            <span
              className={`text-xs font-mono font-bold tabular-nums ${
                metrics.silentEntities.length > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {metrics.silentEntities.length}
            </span>
          </div>

          {metrics.silentEntities.length === 0 ? (
            <div className="py-3 text-xs text-emerald-700 font-medium">
              Все активные участки и подрядчики отчитались в пределах 3 дней.
            </div>
          ) : (
            <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 border border-slate-200 rounded bg-slate-50/60">
              {metrics.silentEntities.map((item) => (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111] truncate">{item.name}</div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {item.kind === 'site' ? 'Участок' : 'Подрядчик'}
                      {showProjectInRows ? ` · ${item.projectName}` : ''}
                      {item.lastReportDate
                        ? ` · посл. ${formatDateRu(item.lastReportDate)}`
                        : ' · нет отчётов'}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-red-700 whitespace-nowrap tabular-nums shrink-0">
                    {item.daysSilent} дн.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
