import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Diamond,
  ExternalLink,
  GitBranch,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import { computeCumulativeRowMetrics } from '../data/cumulativeEstimateData';
import type {
  Contractor,
  CumulativeEstimateItem,
  EstimateLine,
  LinkType,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  computeTaskMonthlyBreakdown,
  dayToIso,
  formatDateRu,
  getTaskFactFinish,
  getTaskFactStart,
  getTaskHierarchyTrail,
  getTaskStatus,
  getTaskStatusLabel,
  parseDateToDay,
} from '../utils/projectEngine';
import { DatePickerButton } from './DatePickerPopover';
import { SearchableSelect } from './SearchableSelect';

interface TaskDetailDrawerProps {
  task: Task | null;
  allTasks: Task[];
  taskMap: Map<number, Task>;
  childrenMap: Map<number | null, number[]>;
  successorsMap: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>;
  team: TeamMember[];
  contractors: Contractor[];
  estimateLines: EstimateLine[];
  cumulativeItems?: CumulativeEstimateItem[];
  conflicts: ScheduleConflict[];
  criticalSet: Set<number>;
  onClose: () => void;
  onSelectTask: (uid: number) => void;
  onLocateOnGantt: (uid: number) => void;
  onUpdateTaskFields: (uid: number, patch: Partial<Task>) => void;
  onUpdateTaskDates: (uid: number, start: string, finish: string) => void;
  onRemoveLink: (predUid: number, succUid: number) => void;
  onAddTask: (newTask: {
    parentUid: number;
    afterUid?: number;
    name: string;
    start: string;
    finish: string;
    responsibleId: string;
    contractorId: string;
    budget: number;
    milestone: boolean;
  }) => number;
  onDeleteTask: (uid: number) => void;
  onInspectPerson: (personId: string) => void;
  onInspectContractor: (contractorId: string) => void;
  onOpenRecommendations?: (uid: number) => void;
  onOpenCumulative?: () => void;
}

const DEFAULT_ADD_START = REPORT_DATE;

export function TaskDetailDrawer({
  task,
  allTasks,
  taskMap,
  childrenMap,
  successorsMap,
  team,
  contractors,
  estimateLines,
  cumulativeItems,
  conflicts,
  criticalSet,
  onClose,
  onSelectTask,
  onLocateOnGantt,
  onUpdateTaskFields,
  onUpdateTaskDates,
  onRemoveLink,
  onAddTask,
  onDeleteTask,
  onInspectPerson,
  onInspectContractor,
  onOpenRecommendations,
  onOpenCumulative,
}: TaskDetailDrawerProps) {
  const { currentUser, permissions } = useAuth();
  const isForeman = currentUser?.role === 'foreman';
  const { hidePrices, displayCompactRub, displayMoneyRub } = useDisplayPreferences();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddSubtask, setShowAddSubtask] = useState(false);
  const [subName, setSubName] = useState('');
  const [subStart, setSubStart] = useState(DEFAULT_ADD_START);
  const [subDuration, setSubDuration] = useState(5);

  useEffect(() => {
    setConfirmDelete(false);
    setShowAddSubtask(false);
    setSubName('');
    setSubStart(DEFAULT_ADD_START);
    setSubDuration(5);
  }, [task?.uid]);

  const teamOptions = useMemo(
    () => [
      { value: '', label: 'Не назначен', sublabel: 'Без ответственного' },
      ...team.map((m) => ({ value: m.id, label: m.name, sublabel: m.role })),
    ],
    [team]
  );

  const contractorOptions = useMemo(
    () => [
      { value: '', label: 'Не назначен', sublabel: 'Без подрядчика' },
      ...contractors.map((c) => ({ value: c.id, label: c.name, sublabel: c.role })),
    ],
    [contractors]
  );

  const estimateOptions = useMemo(
    () =>
      estimateLines.map((e) => ({
        value: e.id,
        label: `${e.code} · ${e.name}`,
        sublabel: e.chapter,
      })),
    [estimateLines]
  );

  const monthlyEconomy = useMemo(() => {
    if (!task) return [];
    return computeTaskMonthlyBreakdown(task, allTasks);
  }, [task, allTasks]);

  if (!task) return null;

  const targetSectionUid = task.summary ? task.uid : (task.pid ?? task.uid);
  const targetSectionTask = taskMap.get(targetSectionUid) ?? task;
  const hierarchyTrail = getTaskHierarchyTrail(task, taskMap);
  const countDescendants = (rootUid: number): number => {
    let count = 0;
    const stack = [...(childrenMap.get(rootUid) ?? [])];
    while (stack.length > 0) {
      const id = stack.pop()!;
      count++;
      for (const ch of childrenMap.get(id) ?? []) stack.push(ch);
    }
    return count;
  };
  const descendantCount = task.summary ? countDescendants(task.uid) : 0;

  const status = getTaskStatus(task);
  const statusLabel = getTaskStatusLabel(status);
  const isCritical = criticalSet.has(task.uid);
  const preds = task.preds ?? [];
  const succs = successorsMap.get(task.uid) ?? [];
  const taskConflicts = conflicts.filter(
    (c) => c.taskUid === task.uid || c.predUid === task.uid
  );

  const factStartVal = getTaskFactStart(task);
  const factFinishVal = getTaskFactFinish(task);

  const statusColor =
    status === 'completed'
      ? 'text-emerald-700'
      : status === 'overdue'
        ? 'text-red-600'
        : status === 'in_progress'
          ? 'text-blue-600'
          : 'text-slate-600';

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
            <span>WBS {task.path}</span>
            <span>·</span>
            <span>UID {task.uid}</span>
            {task.milestone && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-amber-700 font-sans font-medium">
                  <Diamond className="w-3 h-3" /> Веха
                </span>
              </>
            )}
            {isCritical && (
              <>
                <span>·</span>
                <span className="text-red-600 font-sans font-semibold">Критический путь</span>
              </>
            )}
          </div>
          {hierarchyTrail.pathLabel && (
            <div className="text-[11px] text-slate-500 mt-1 leading-snug">
              <span className="text-slate-400">Блок: </span>
              <span>{hierarchyTrail.pathLabel}</span>
            </div>
          )}
          <h3 className="text-sm font-semibold text-[#111] mt-1 leading-snug">
            {task.name}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmDelete(false);
            onClose();
          }}
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded cursor-pointer shrink-0"
          aria-label="Закрыть карточку задачи"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Top quick action */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="text-xs">
            <span className="text-slate-500">Статус: </span>
            <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
            <span className="text-slate-400 mx-1.5">·</span>
            <span className="text-slate-500">Ур. </span>
            <span className="font-mono font-medium text-slate-800">{task.level}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {!task.summary &&
              !isForeman &&
              (status === 'overdue' || taskConflicts.length > 0) &&
              onOpenRecommendations && (
                <button
                  type="button"
                  onClick={() => onOpenRecommendations(task.uid)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Что делать</span>
                </button>
              )}
            <button
              type="button"
              onClick={() => onLocateOnGantt(task.uid)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>На диаграмму Ганта</span>
            </button>
          </div>
        </div>

        {/* Conflict warnings */}
        {taskConflicts.length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-md p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Нарушения логических связей ({taskConflicts.length})</span>
              </div>
              {!task.summary && !isForeman && onOpenRecommendations && (
                <button
                  type="button"
                  onClick={() => onOpenRecommendations(task.uid)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-white text-red-700 border border-red-300 hover:bg-red-100 rounded cursor-pointer whitespace-nowrap"
                >
                  <Wrench className="w-3 h-3" />
                  <span>Что делать</span>
                </button>
              )}
            </div>
            {taskConflicts.slice(0, 4).map((c) => (
              <div key={c.id} className="text-xs text-red-700 leading-snug">
                {c.type}: {c.predPath} ({formatDateRu(c.predDate)}) → {c.taskPath} (
                {formatDateRu(c.taskStart)}) · сдвиг {c.violationDays} дн.
              </div>
            ))}
          </div>
        )}

        {/* 4 Dates & Progress */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Calendar className="w-3.5 h-3.5" />
            <span>4 даты (План / Факт) и прогресс</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">План начало</label>
              <DatePickerButton
                disabled={task.summary || !permissions.canEditSchedule}
                title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                value={task.start}
                ariaLabel="План начало"
                onChange={(newStart) => {
                  if (!newStart || !permissions.canEditSchedule) return;
                  const newFinish = newStart > task.finish ? newStart : task.finish;
                  onUpdateTaskDates(task.uid, newStart, newFinish);
                }}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">План окончание</label>
              <DatePickerButton
                disabled={task.summary || task.milestone || !permissions.canEditSchedule}
                title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                value={task.finish}
                min={task.start}
                ariaLabel="План окончание"
                onChange={(newFinish) => {
                  if (!newFinish || !permissions.canEditSchedule) return;
                  onUpdateTaskDates(task.uid, task.start, newFinish);
                }}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Факт начало</label>
              <DatePickerButton
                disabled={task.summary || !permissions.canEditSchedule}
                title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                value={factStartVal}
                allowClear
                placeholder="Не задано"
                ariaLabel="Факт начало"
                onChange={(val) => {
                  if (!permissions.canEditSchedule) return;
                  onUpdateTaskFields(task.uid, { factStart: val || undefined });
                }}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Факт / прогноз ок.</label>
              <DatePickerButton
                disabled={task.summary || !permissions.canEditSchedule}
                title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                value={factFinishVal}
                allowClear
                placeholder="Не задано"
                ariaLabel="Факт окончание"
                onChange={(val) => {
                  if (!permissions.canEditSchedule) return;
                  onUpdateTaskFields(task.uid, { factFinish: val || undefined });
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
            <div>
              <div className="text-slate-500">Длительность</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {task.durationDays} дн.
              </div>
            </div>
            <div>
              <div className="text-slate-500">Выполнение</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {task.progress}%
              </div>
            </div>
          </div>

          {!task.summary && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">Готовность работы (%)</span>
                <span className="font-mono font-bold text-blue-700 tabular-nums">
                  {task.progress}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                disabled={!permissions.canEditSchedule}
                title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                value={task.progress}
                onChange={(e) => {
                  if (!permissions.canEditSchedule) return;
                  onUpdateTaskFields(task.uid, { progress: Number(e.target.value) });
                }}
                className="w-full accent-blue-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <div className="grid grid-cols-5 gap-1.5">
                {[0, 25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={!permissions.canEditSchedule}
                    title={!permissions.canEditSchedule ? 'недоступно для вашей роли' : undefined}
                    onClick={() => {
                      if (!permissions.canEditSchedule) return;
                      onUpdateTaskFields(task.uid, { progress: pct });
                    }}
                    className={`py-1 rounded text-xs font-mono font-semibold border transition-colors ${
                      !permissions.canEditSchedule
                        ? 'opacity-50 cursor-not-allowed bg-slate-100 text-slate-500 border-slate-200'
                        : task.progress === pct
                          ? 'bg-blue-600 text-white border-blue-600 cursor-pointer'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300 cursor-pointer'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Economy (Budget + Monthly Breakdown) */}
        {!isForeman && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100 text-[#111]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Экономика
            </span>
            <span className="text-[11px] text-slate-600">
              {hidePrices ? 'Денежные показатели скрыты' : 'Факт ₽ считается от объёма и %'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
            <div>
              <div className="text-slate-700">План</div>
              <div
                className="font-mono font-bold text-[#111] mt-0.5 tabular-nums"
                title={hidePrices ? undefined : displayMoneyRub(task.budget)}
              >
                {displayCompactRub(task.budget)}
              </div>
            </div>
            <div>
              <div className="text-slate-700">Факт</div>
              <div
                className={`font-mono font-bold mt-0.5 tabular-nums ${
                  hidePrices
                    ? 'text-[#111]'
                    : task.fact > task.budget && task.budget > 0
                      ? 'text-red-700'
                      : 'text-blue-700'
                }`}
                title={hidePrices ? undefined : displayMoneyRub(task.fact)}
              >
                {displayCompactRub(task.fact)}
              </div>
            </div>
            <div>
              <div className="text-slate-700">Освоение</div>
              <div className="font-mono font-bold text-[#111] mt-0.5 tabular-nums">
                {task.budget > 0 ? Math.round((task.fact / task.budget) * 100) : 0}%
              </div>
            </div>
          </div>

          {monthlyEconomy.length > 0 && (
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-[#111] flex items-center justify-between">
                <span>Разбивка по месяцам (по датам работы)</span>
                <span className="font-mono text-slate-700">{monthlyEconomy.length} мес.</span>
              </div>
              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-white border-b border-slate-100 text-[10px] uppercase text-slate-600">
                    <tr>
                      <th className="py-1 px-3">Месяц</th>
                      <th className="py-1 px-2 text-right">План ₽</th>
                      <th className="py-1 px-3 text-right">Факт ₽</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                    {monthlyEconomy.map((m) => (
                      <tr key={m.month} className="hover:bg-slate-50">
                        <td className="py-1 px-3 font-sans text-[#111]">{m.label}</td>
                        <td className="py-1 px-2 text-right text-[#111]">
                          {displayCompactRub(m.planMonthly)}
                        </td>
                        <td className="py-1 px-3 text-right text-blue-700">
                          {hidePrices
                            ? displayCompactRub(m.factMonthly)
                            : m.factMonthly > 0
                              ? displayCompactRub(m.factMonthly)
                              : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Interactive Bindings */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Закрепления и привязки
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-500">Ответственный (ИТР)</label>
              {task.responsibleId && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInspectPerson(task.responsibleId);
                  }}
                  className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>В команду к сотруднику</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
            <SearchableSelect
              disabled={!permissions.canEditTeamAssignments}
              disabledTitle="недоступно для вашей роли"
              value={task.responsibleId}
              options={teamOptions}
              onChange={(val) => onUpdateTaskFields(task.uid, { responsibleId: val })}
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-500">Подрядная организация</label>
              {task.contractorId && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInspectContractor(task.contractorId);
                  }}
                  className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Открыть подрядчика</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
            <SearchableSelect
              disabled={!permissions.canEditTeamAssignments}
              disabledTitle="недоступно для вашей роли"
              value={task.contractorId}
              options={contractorOptions}
              onChange={(val) => onUpdateTaskFields(task.uid, { contractorId: val })}
            />
          </div>
          {!isForeman && (
            <>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Сметная строка</label>
                <SearchableSelect
                  disabled={!permissions.canEditEstimate}
                  disabledTitle="недоступно для вашей роли"
                  value={task.estimateLineId || 'est-smr-other'}
                  options={estimateOptions}
                  onChange={(val) => onUpdateTaskFields(task.uid, { estimateLineId: val })}
                />
              </div>

              {/* Linked Cumulative Estimate Positions */}
              {(() => {
                const linkedCum = (cumulativeItems || []).filter((item) =>
                  item.linkedTaskUids.includes(task.uid)
                );
                return (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#111]">
                        Позиция в накопительной ведомости ({linkedCum.length})
                      </span>
                      {onOpenCumulative && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenCumulative();
                          }}
                          className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>В накопительную</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {linkedCum.length === 0 ? (
                      <div className="text-[11px] text-slate-600">
                        Работа пока не привязана к строкам накопительной ведомости.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {linkedCum.map((ci) => {
                          const m = computeCumulativeRowMetrics(ci, taskMap, childrenMap);
                          return (
                            <div
                              key={ci.id}
                              className={`p-2 border rounded text-xs space-y-1 ${
                                m.isCompleted
                                  ? 'bg-emerald-50/70 border-emerald-200'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-blue-700">
                                  {ci.cbsCode} · {ci.sectionTitle}
                                </span>
                                <span
                                  className={`font-mono tabular-nums font-semibold ${
                                    m.isCompleted ? 'text-emerald-700' : 'text-blue-700'
                                  }`}
                                >
                                  {m.status} ({m.percent.toFixed(1).replace('.', ',')}%)
                                </span>
                              </div>
                              <div className="text-[#111] font-medium leading-snug">
                                {ci.name}
                              </div>
                              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-700 pt-0.5">
                                <span>Смета: {displayCompactRub(ci.costNoVat)}</span>
                                <span>Накопит.: {displayCompactRub(m.effectiveCumulativeFact)}</span>
                                <span>График: {displayCompactRub(m.scheduleFactRub)}</span>
                                <span>Остаток: {displayCompactRub(m.remainingRub)}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </div>

        {/* Links */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <GitBranch className="w-3.5 h-3.5" />
            <span>Сетевые связи ({preds.length + succs.length})</span>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500 mb-1.5">
              Предшественники ({preds.length})
            </div>
            {preds.length === 0 ? (
              <div className="text-xs text-slate-400">Нет предшественников</div>
            ) : (
              <div className="space-y-1.5">
                {preds.map((p) => {
                  const pt = taskMap.get(p.uid);
                  if (!pt) return null;
                  return (
                    <div
                      key={`${p.uid}-${p.type}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTask(pt.uid)}
                        className="text-left min-w-0 flex-1 hover:text-blue-600 cursor-pointer"
                      >
                        <div className="truncate font-medium text-slate-800">
                          <span className="font-mono text-blue-600 mr-1.5">{p.type}</span>
                          {pt.path} {pt.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {formatDateRu(pt.start)} — {formatDateRu(pt.finish)}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!permissions.canEditLinks}
                        onClick={() => {
                          if (!permissions.canEditLinks) return;
                          onRemoveLink(p.uid, task.uid);
                        }}
                        title={!permissions.canEditLinks ? 'недоступно для вашей роли' : 'Удалить связь'}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500 mb-1.5">
              Последователи ({succs.length})
            </div>
            {succs.length === 0 ? (
              <div className="text-xs text-slate-400">Нет последователей</div>
            ) : (
              <div className="space-y-1.5">
                {succs.map((s) => {
                  const st = taskMap.get(s.uid);
                  if (!st) return null;
                  return (
                    <div
                      key={`${s.uid}-${s.type}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTask(st.uid)}
                        className="text-left min-w-0 flex-1 hover:text-blue-600 cursor-pointer"
                      >
                        <div className="truncate font-medium text-slate-800 flex items-center gap-1">
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="font-mono text-blue-600">{s.type}</span>
                          <span className="truncate">
                            {st.path} {st.name}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {formatDateRu(st.start)} — {formatDateRu(st.finish)}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!permissions.canEditLinks}
                        onClick={() => {
                          if (!permissions.canEditLinks) return;
                          onRemoveLink(task.uid, s.uid);
                        }}
                        title={!permissions.canEditLinks ? 'недоступно для вашей роли' : 'Удалить связь'}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Add Subtask & Delete Task */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          {!showAddSubtask ? (
            <button
              type="button"
              disabled={!permissions.canEditTasks}
              title={!permissions.canEditTasks ? 'недоступно для вашей роли' : undefined}
              onClick={() => {
                if (!permissions.canEditTasks) return;
                setSubName('');
                setSubStart(DEFAULT_ADD_START);
                setSubDuration(5);
                setShowAddSubtask(true);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить подзадачу</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const startIso = subStart || DEFAULT_ADD_START;
                const dur = Math.max(1, subDuration || 5);
                const finishIso = dayToIso(parseDateToDay(startIso) + dur - 1);
                const createdUid = onAddTask({
                  parentUid: targetSectionUid,
                  name: subName.trim() || 'Новая работа',
                  start: startIso,
                  finish: finishIso,
                  responsibleId: task.responsibleId || '',
                  contractorId: task.contractorId || '',
                  budget: 0,
                  milestone: false,
                });
                setShowAddSubtask(false);
                setSubName('');
                onSelectTask(createdUid);
              }}
              className="p-3 bg-blue-50/70 border border-blue-200 rounded-md space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-blue-900">Новая работа в раздел</span>
                <button
                  type="button"
                  onClick={() => setShowAddSubtask(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                Раздел: <strong className="text-slate-800">{targetSectionTask.path} {targetSectionTask.name}</strong> (WBS присвоится автоматически)
              </div>
              <input
                type="text"
                autoFocus
                required
                placeholder="Название работы..."
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:border-blue-500 outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Начало</label>
                  <DatePickerButton
                    value={subStart}
                    ariaLabel="Дата начала новой подзадачи"
                    onChange={(iso) => setSubStart(iso || DEFAULT_ADD_START)}
                    className="py-1"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Длительность (дн.)</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={subDuration}
                    onChange={(e) => setSubDuration(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                Окончание:{' '}
                {formatDateRu(
                  dayToIso(parseDateToDay(subStart || DEFAULT_ADD_START) + Math.max(1, subDuration || 5) - 1)
                )}{' '}
                ({Math.max(1, subDuration || 5)} дн.)
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddSubtask(false)}
                  className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200/70 rounded cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-3 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                >
                  Создать работу
                </button>
              </div>
            </form>
          )}

          {task.level > 0 && (
            !confirmDelete ? (
              <button
                type="button"
                disabled={!permissions.canEditTasks}
                title={!permissions.canEditTasks ? 'недоступно для вашей роли' : undefined}
                onClick={() => {
                  if (!permissions.canEditTasks) return;
                  setConfirmDelete(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Удалить</span>
              </button>
            ) : (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded space-y-2">
                <div className="text-xs font-medium text-red-900">
                  {task.summary
                    ? `Удалить сводный раздел «${task.path} ${task.name}» со всеми вложенными работами (${descendantCount} шт.)?`
                    : `Удалить работу «${task.path} ${task.name}» из графика?`}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTask(task.uid);
                      setConfirmDelete(false);
                      onClose();
                    }}
                    className="flex-1 px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                  >
                    Удалить
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
