import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CloudSnow,
  ExternalLink,
  Filter,
  HardHat,
  Plus,
  ScrollText,
  Truck,
  Users,
} from 'lucide-react';
import type { RoleId } from '../types/auth';
import type { DailySiteReport, Task } from '../types/project';
import { formatDateRu, formatNumberRu } from '../utils/projectEngine';

interface DailyReportsJournalViewProps {
  projectName: string;
  reports: DailySiteReport[];
  taskMap: Map<number, Task>;
  userRole: RoleId;
  currentUserId: string;
  currentUserName: string;
  canInspectSchedule: boolean;
  onSelectTaskForDrawer: (uid: number) => void;
  onLocateOnGantt: (uid: number) => void;
  onOpenDailyReportForm?: () => void;
}

export function DailyReportsJournalView({
  projectName,
  reports,
  taskMap,
  userRole,
  currentUserId,
  currentUserName,
  canInspectSchedule,
  onSelectTaskForDrawer,
  onLocateOnGantt,
  onOpenDailyReportForm,
}: DailyReportsJournalViewProps) {
  const isForeman = userRole === 'foreman';

  const visibleBaseReports = useMemo(() => {
    const base = isForeman
      ? reports.filter(
          (r) =>
            r.foremanId === currentUserId ||
            r.foremanName.toLowerCase() === currentUserName.toLowerCase()
        )
      : reports;
    return [...base].sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.submittedAt.localeCompare(a.submittedAt);
    });
  }, [reports, isForeman, currentUserId, currentUserName]);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [siteFilter, setSiteFilter] = useState('ALL');
  const [foremanFilter, setForemanFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const siteOptions = useMemo(() => {
    return [...new Set(visibleBaseReports.map((r) => r.siteName))];
  }, [visibleBaseReports]);

  const foremanOptions = useMemo(() => {
    return [...new Set(visibleBaseReports.map((r) => r.foremanName))];
  }, [visibleBaseReports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleBaseReports.filter((r) => {
      if (dateFrom && r.date < dateFrom) return false;
      if (dateTo && r.date > dateTo) return false;
      if (siteFilter !== 'ALL' && r.siteName !== siteFilter) return false;
      if (!isForeman && foremanFilter !== 'ALL' && r.foremanName !== foremanFilter) {
        return false;
      }
      if (q) {
        const hitText =
          r.siteName.toLowerCase().includes(q) ||
          r.foremanName.toLowerCase().includes(q) ||
          (r.comment || '').toLowerCase().includes(q) ||
          r.works.some(
            (w) =>
              w.workName.toLowerCase().includes(q) ||
              w.blockName.toLowerCase().includes(q)
          );
        if (!hitText) return false;
      }
      return true;
    });
  }, [
    visibleBaseReports,
    dateFrom,
    dateTo,
    siteFilter,
    foremanFilter,
    isForeman,
    searchQuery,
  ]);

  // Group strictly: Дата → Список отчётов (Участок → Прораб → Работы)
  const groupedByDate = useMemo(() => {
    const groups = new Map<string, DailySiteReport[]>();
    for (const rep of filteredReports) {
      const list = groups.get(rep.date) ?? [];
      list.push(rep);
      groups.set(rep.date, list);
    }
    return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [filteredReports]);

  const stats = useMemo(() => {
    let workRowsCount = 0;
    let totalPeopleSum = 0;
    let totalEquipSum = 0;
    for (const r of filteredReports) {
      workRowsCount += r.works.filter((w) => w.dailyVolume > 0).length;
      totalPeopleSum +=
        r.headcount.itr + r.headcount.workers + r.headcount.drivers;
      totalEquipSum += r.equipment.reduce((s, e) => s + e.count, 0);
    }
    const avgPeople =
      filteredReports.length > 0
        ? Math.round(totalPeopleSum / filteredReports.length)
        : 0;
    return {
      reportsCount: filteredReports.length,
      workRowsCount,
      avgPeople,
      totalEquipSum,
    };
  }, [filteredReports]);

  const hasActiveFilter =
    dateFrom !== '' ||
    dateTo !== '' ||
    siteFilter !== 'ALL' ||
    foremanFilter !== 'ALL' ||
    searchQuery !== '';

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto pb-8">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
            <ScrollText className="w-4 h-4" />
            <span>{projectName}</span>
          </div>
          <h1 className="text-xl font-bold text-[#111] tracking-tight mt-0.5">
            Факт работ за период
          </h1>
          <p className="text-xs text-slate-700 mt-0.5">
            {isForeman
              ? 'Ваши отправленные ежедневные отчёты по участку (Дата → Участок → Работы и объёмы).'
              : 'Журнал ежедневных отчётов прорабов (Дата → Участок → Прораб → Работы и объёмы) с переходом к задачам графика.'}
          </p>
        </div>

        {isForeman && onOpenDailyReportForm && (
          <button
            type="button"
            onClick={onOpenDailyReportForm}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Новый отчёт за смену</span>
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-semibold text-slate-700">Отчётов за период</div>
          <div className="text-2xl font-mono font-bold text-[#111] mt-1 tabular-nums">
            {stats.reportsCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-semibold text-slate-700">Закрытий объёмов</div>
          <div className="text-2xl font-mono font-bold text-blue-700 mt-1 tabular-nums">
            {stats.workRowsCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-semibold text-slate-700">Средн. человек в смену</div>
          <div className="text-2xl font-mono font-bold text-[#111] mt-1 tabular-nums">
            {stats.avgPeople}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs font-semibold text-slate-700">Техники суммарно (ед.-смен)</div>
          <div className="text-2xl font-mono font-bold text-[#111] mt-1 tabular-nums">
            {stats.totalEquipSum}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-2 space-y-1">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>Период с</span>
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full min-h-[38px] px-2.5 text-xs font-mono text-[#111] bg-slate-50 border border-slate-300 rounded-md outline-none focus:border-blue-600"
          />
        </div>
        <div className="lg:col-span-2 space-y-1">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>по</span>
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full min-h-[38px] px-2.5 text-xs font-mono text-[#111] bg-slate-50 border border-slate-300 rounded-md outline-none focus:border-blue-600"
          />
        </div>
        <div className="lg:col-span-3 space-y-1">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Участок</span>
          </label>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="w-full min-h-[38px] px-2.5 text-xs font-semibold text-[#111] bg-slate-50 border border-slate-300 rounded-md outline-none focus:border-blue-600 cursor-pointer"
          >
            <option value="ALL">Все участки</option>
            {siteOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        {!isForeman && (
          <div className="lg:col-span-2 space-y-1">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <HardHat className="w-3.5 h-3.5 text-slate-500" />
              <span>Прораб</span>
            </label>
            <select
              value={foremanFilter}
              onChange={(e) => setForemanFilter(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-xs font-semibold text-[#111] bg-slate-50 border border-slate-300 rounded-md outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="ALL">Все прорабы</option>
              {foremanOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={`${isForeman ? 'lg:col-span-5' : 'lg:col-span-3'} flex items-end gap-2`}>
          <div className="flex-1 space-y-1">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>Поиск по работе / WBS</span>
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Монолит, котлован, 1.1.4..."
              className="w-full min-h-[38px] px-2.5 text-xs text-[#111] bg-slate-50 border border-slate-300 rounded-md outline-none focus:border-blue-600"
            />
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setSiteFilter('ALL');
                setForemanFilter('ALL');
                setSearchQuery('');
              }}
              className="min-h-[38px] px-3 text-xs font-semibold text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer shrink-0"
            >
              Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Grouped Reports List */}
      {groupedByDate.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-700">
          За выбранный период ежедневные отчёты не найдены.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateIso, dayReports]) => (
            <div key={dateIso} className="space-y-2.5">
              {/* Date Group Header */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 bg-slate-900 text-white font-mono text-xs font-bold rounded">
                    {formatDateRu(dateIso)}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    Отчётов за день: {dayReports.length}
                  </span>
                </div>
              </div>

              {dayReports.map((rep) => {
                const totalPeople =
                  rep.headcount.itr + rep.headcount.workers + rep.headcount.drivers;
                const totalEquip = rep.equipment.reduce((s, e) => s + e.count, 0);

                return (
                  <article
                    key={rep.id}
                    className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                  >
                    {/* Site → Foreman Header */}
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#111]">
                          <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                          <span>{rep.siteName}</span>
                          <span className="text-slate-400">→</span>
                          <span className="inline-flex items-center gap-1.5 text-blue-800">
                            <HardHat className="w-4 h-4" />
                            <span>{rep.foremanName}</span>
                          </span>
                        </div>
                        {rep.subcontractors.length > 0 && (
                          <div className="text-xs text-slate-700">
                            Подрядчики: {rep.subcontractors.join(', ')}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#111]">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded">
                          <CloudSnow className="w-3.5 h-3.5 text-blue-600" />
                          <span>
                            {rep.weather.tempDay > 0
                              ? `+${rep.weather.tempDay}`
                              : rep.weather.tempDay}
                            ° /{' '}
                            {rep.weather.tempNight > 0
                              ? `+${rep.weather.tempNight}`
                              : rep.weather.tempNight}
                            ° · {rep.weather.precipitation}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded">
                          <Users className="w-3.5 h-3.5 text-blue-600" />
                          <span>
                            {totalPeople} чел. ({rep.headcount.shifts} см.)
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded">
                          <Truck className="w-3.5 h-3.5 text-blue-600" />
                          <span>{totalEquip} ед. техн.</span>
                        </span>
                      </div>
                    </div>

                    {/* Works Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-white font-bold uppercase tracking-wider text-slate-600">
                            <th className="py-2 px-3 w-[180px]">Блок</th>
                            <th className="py-2 px-3">Работа (WBS)</th>
                            <th className="py-2 px-2.5 text-center w-[64px]">Ед.</th>
                            <th className="py-2 px-3 text-right w-[125px]">Выполнено за день</th>
                            <th className="py-2 px-3 text-right w-[135px]">Накопительно</th>
                            <th className="py-2 px-3 text-right w-[80px]">%</th>
                            {canInspectSchedule && (
                              <th className="py-2 px-3 text-right w-[170px]">Переход</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {rep.works.map((w) => {
                            const cum = Number(
                              (w.completedBefore + w.dailyVolume).toFixed(2)
                            );
                            const pct =
                              w.totalVolume > 0
                                ? Math.min(
                                    100,
                                    Math.max(0, Math.round((cum / w.totalVolume) * 100))
                                  )
                                : 0;
                            const existsInSchedule = taskMap.has(w.taskUid);

                            return (
                              <tr key={`${rep.id}-${w.taskUid}`} className="hover:bg-slate-50">
                                <td className="py-2.5 px-3 text-xs text-slate-700">
                                  {w.blockName}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-[#111]">
                                  {w.workName}
                                </td>
                                <td className="py-2.5 px-2.5 text-center font-mono text-xs text-slate-700">
                                  {w.unit}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                                  {w.dailyVolume > 0
                                    ? `+${formatNumberRu(w.dailyVolume)}`
                                    : '0'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#111] tabular-nums">
                                  {formatNumberRu(cum)} / {formatNumberRu(w.totalVolume)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-[#111] tabular-nums">
                                  {pct}%
                                </td>
                                {canInspectSchedule && (
                                  <td className="py-2.5 px-3 text-right">
                                    {existsInSchedule ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => onSelectTaskForDrawer(w.taskUid)}
                                          className="px-2.5 py-1 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded cursor-pointer"
                                        >
                                          К работе
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onLocateOnGantt(w.taskUid)}
                                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-slate-100 rounded cursor-pointer"
                                          title="Открыть на диаграмме Ганта"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400">—</span>
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Equipment + Comment Footer */}
                    {(rep.equipment.length > 0 || rep.comment) && (
                      <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                        <div>
                          <span className="font-semibold text-[#111]">Техника: </span>
                          {rep.equipment.map((e) => `${e.name} (${e.count} ед.)`).join(' · ')}
                        </div>
                        {rep.comment && (
                          <div className="text-[#111]">
                            <span className="font-semibold">Комментарий: </span>
                            {rep.comment}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
