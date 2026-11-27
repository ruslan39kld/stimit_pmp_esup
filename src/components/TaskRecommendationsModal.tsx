import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  Scissors,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  ConstructionSpecItem,
  DeliveryLogEntry,
  Task,
  TeamMember,
} from '../types/project';
import { REPORT_DATE, diffDaysIso, formatDateRu } from '../utils/projectEngine';
import {
  type TaskRecommendation,
  generateTaskRecommendations,
} from '../utils/recommendationsEngine';

interface TaskRecommendationsModalProps {
  task: Task | null;
  allTasks: Task[];
  team: TeamMember[];
  criticalSet: Set<number>;
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  taskMap: Map<number, Task>;
  onClose: () => void;
  onApplyRecommendation: (task: Task, rec: TaskRecommendation) => string | void;
}

const ICON_BY_TYPE: Record<TaskRecommendation['type'], typeof UserPlus> = {
  assign_free_person: UserPlus,
  transfer_from_noncritical: ArrowRightLeft,
  transfer_material: Package,
  split_task: Scissors,
  shift_parallel_tasks: Layers,
};

export function TaskRecommendationsModal({
  task,
  allTasks,
  team,
  criticalSet,
  specs,
  deliveries,
  taskMap,
  onClose,
  onApplyRecommendation,
}: TaskRecommendationsModalProps) {
  const { permissions } = useAuth();
  const [appliedMessages, setAppliedMessages] = useState<Record<string, string>>({});

  const recommendations = useMemo(() => {
    if (!task) return [];
    return generateTaskRecommendations({
      task,
      allTasks,
      team,
      criticalSet,
      specs,
      deliveries,
      taskMap,
    });
  }, [task, allTasks, team, criticalSet, specs, deliveries, taskMap]);

  if (!task) return null;

  const currentResponsible = team.find((m) => m.id === task.responsibleId);
  const lateDays = task.finish < REPORT_DATE ? diffDaysIso(task.finish, REPORT_DATE) : 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-lg shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden text-[#111]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Wrench className="w-4 h-4 shrink-0" />
              <span>Что делать — расчётные рекомендации по задаче</span>
            </div>
            <h3 className="text-sm font-bold text-[#111] mt-1 leading-snug">
              {task.path} {task.name}
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 mt-1 font-mono tabular-nums">
              <span>
                Сроки: {formatDateRu(task.start)} — {formatDateRu(task.finish)}
              </span>
              {lateDays > 0 && (
                <span className="text-red-700 font-semibold inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Просрочка {lateDays} дн.
                </span>
              )}
              <span>Прогресс: {task.progress}%</span>
              {currentResponsible && (
                <span className="font-sans">
                  Сейчас: <strong>{currentResponsible.name}</strong> ({currentResponsible.loadPercent}%)
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-[#111] rounded cursor-pointer shrink-0"
            aria-label="Закрыть рекомендации"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!permissions.canApplyRecommendations && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs font-medium text-amber-950">
              Режим просмотра: применение изменений в графике и ресурсах недоступно для вашей роли.
            </div>
          )}

          {recommendations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-700">
              Для этой работы автоматических вариантов оптимизации не найдено. Попробуйте сдвинуть сроки вручную на диаграмме Ганта.
            </div>
          ) : (
            recommendations.map((rec) => {
              const Icon = ICON_BY_TYPE[rec.type];
              const appliedMsg = appliedMessages[rec.id];
              return (
                <div
                  key={rec.id}
                  className="p-4 border border-slate-200 rounded-lg bg-white hover:border-blue-300 transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-md bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                          {rec.categoryLabel}
                        </div>
                        <div className="text-sm font-bold text-[#111] mt-0.5 leading-snug">
                          {rec.title}
                        </div>
                      </div>
                    </div>

                    {appliedMsg ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Выполнено</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!permissions.canApplyRecommendations}
                        title={
                          permissions.canApplyRecommendations
                            ? rec.applyLabel
                            : 'недоступно для вашей роли'
                        }
                        onClick={() => {
                          const msg = onApplyRecommendation(task, rec);
                          setAppliedMessages((prev) => ({
                            ...prev,
                            [rec.id]: msg || 'Действие применено',
                          }));
                        }}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white rounded shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        {rec.applyLabel}
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-[#111] leading-relaxed">{rec.rationale}</p>
                  <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                    <span className="font-semibold text-[#111]">Эффект: </span>
                    {rec.expectedEffect}
                  </div>
                  {appliedMsg && (
                    <div className="text-xs font-semibold text-emerald-700">
                      {appliedMsg}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-700">
            Любое применённое действие сохраняется и мгновенно пересчитывает загрузку и график
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 font-semibold bg-white border border-slate-300 hover:bg-slate-100 text-[#111] rounded cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
