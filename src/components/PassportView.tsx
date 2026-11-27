import { useMemo } from 'react';
import { CheckCircle2, Circle, Clock, FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { PassportInfo, PffRow, StageGate, Task } from '../types/project';
import {
  REPORT_DATE,
  formatDateRu,
  formatNumberRu,
} from '../utils/projectEngine';
import { DatePickerButton } from './DatePickerPopover';
import { MethodologyPanel } from './MethodologyPanel';

interface PassportViewProps {
  passport: PassportInfo;
  pffRows: PffRow[];
  tasks: Task[];
  gates: StageGate[];
  onUpdatePassport: (patch: Partial<PassportInfo>) => void;
  onUpdatePffRow: (id: string, patch: Partial<PffRow>) => void;
  onToggleGateStatus: (code: StageGate['code']) => void;
}

const PRIORITIES: PffRow['priority'][] = ['Критический', 'Высокий', 'Средний', 'Низкий'];

export function PassportView({
  passport,
  pffRows,
  tasks,
  gates,
  onUpdatePassport,
  onUpdatePffRow,
  onToggleGateStatus,
}: PassportViewProps) {
  const { permissions } = useAuth();
  const canEdit = permissions.canEditPassport;
  const { hidePrices, displayCompactRub } = useDisplayPreferences();
  const rootTask = useMemo(() => tasks.find((t) => t.level === 0), [tasks]);
  const leaves = useMemo(() => tasks.filter((t) => !t.summary), [tasks]);

  const totals = useMemo(() => {
    const budget = leaves.reduce((s, t) => s + t.budget, 0);
    const fact = leaves.reduce((s, t) => s + t.fact, 0);
    const overdue = leaves.filter((t) => t.finish < REPORT_DATE && t.progress < 100).length;
    const completed = leaves.filter((t) => t.progress >= 100).length;
    return { budget, fact, overdue, completed };
  }, [leaves]);

  const getDynamicFactForRow = (rowId: string): string => {
    if (rowId === 'pff-time') {
      return `Готовность ${rootTask?.progress ?? 3}% на ${formatDateRu(REPORT_DATE)} · просрочено ${totals.overdue}`;
    }
    if (rowId === 'pff-budget') {
      if (hidePrices) return '•••';
      const pct = totals.budget > 0 ? (totals.fact / totals.budget) * 100 : 0;
      return `${displayCompactRub(totals.fact)} из ${displayCompactRub(totals.budget)} (${pct.toFixed(2).replace('.', ',')}%)`;
    }
    if (rowId === 'pff-scope') {
      return `Всего ${formatNumberRu(tasks.length)} работ · завершено ${formatNumberRu(totals.completed)}`;
    }
    return `Срез на ${formatDateRu(REPORT_DATE)} · в работе согласно графику`;
  };

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="passport" />

      {/* Editable Main Passport Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex-1 min-w-[280px] space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>ПАСПОРТ СТРОИТЕЛЬНОГО ПРОЕКТА (РЕДАКТИРУЕМЫЙ)</span>
              <span>·</span>
              <span>Срез {formatDateRu(REPORT_DATE)}</span>
            </div>
            <input
              type="text"
              disabled={!canEdit}
              title={!canEdit ? 'недоступно для вашей роли' : undefined}
              value={passport.projectName}
              onChange={(e) => onUpdatePassport({ projectName: e.target.value })}
              aria-label="Название проекта"
              className="w-full text-base font-bold text-slate-900 bg-slate-50 hover:bg-white focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2.5 py-1.5 outline-none"
            />
            <input
              type="text"
              disabled={!canEdit}
              title={!canEdit ? 'недоступно для вашей роли' : undefined}
              value={passport.source}
              onChange={(e) => onUpdatePassport({ source: e.target.value })}
              aria-label="Источник данных"
              className="w-full text-xs text-slate-600 bg-slate-50 hover:bg-white focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2.5 py-1 outline-none"
            />
          </div>

          <div className="w-full lg:w-80 space-y-1">
            <label className="block text-[11px] font-medium text-slate-500">
              Текущий этап строительства
            </label>
            <input
              type="text"
              disabled={!canEdit}
              title={!canEdit ? 'недоступно для вашей роли' : undefined}
              value={passport.currentStage}
              onChange={(e) => onUpdatePassport({ currentStage: e.target.value })}
              className="w-full text-xs font-semibold text-blue-700 bg-blue-50/40 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-blue-200 focus:border-blue-500 rounded px-2.5 py-1.5 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Заказчик проекта</label>
            <input
              type="text"
              disabled={!canEdit}
              title={!canEdit ? 'недоступно для вашей роли' : undefined}
              value={passport.customer}
              onChange={(e) => onUpdatePassport({ customer: e.target.value })}
              className="w-full font-semibold text-slate-900 bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2.5 py-1.5 outline-none"
            />
          </div>

          <div>
            <label className="block text-slate-500 mb-1">Плановые сроки реализации</label>
            <div className="grid grid-cols-2 gap-1.5">
              <DatePickerButton
                value={passport.periodStart}
                disabled={!canEdit}
                title={!canEdit ? 'недоступно для вашей роли' : undefined}
                onChange={(iso) => onUpdatePassport({ periodStart: iso })}
                ariaLabel="Дата начала реализации проекта"
                className="bg-slate-50"
              />
              <DatePickerButton
                value={passport.periodFinish}
                disabled={!canEdit}
                title={!canEdit ? 'недоступно для вашей роли' : undefined}
                onChange={(iso) => onUpdatePassport({ periodFinish: iso })}
                min={passport.periodStart}
                ariaLabel="Дата окончания реализации проекта"
                className="bg-slate-50"
              />
            </div>
          </div>

          <div>
            <div className="text-slate-700 mb-1">Утверждённый бюджет (из графика)</div>
            <div className="font-mono font-semibold text-[#111] bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 tabular-nums">
              {hidePrices ? '•••' : `${displayCompactRub(totals.budget)} без НДС`}
            </div>
          </div>

          <div>
            <label className="block text-slate-700 mb-1">Примечание по бюджету и данным</label>
            <textarea
              rows={2}
              disabled={!canEdit}
              title={!canEdit ? 'недоступно для вашей роли' : undefined}
              value={hidePrices ? 'Скрыто режимом «Скрыть цены»' : passport.budgetNote}
              readOnly={hidePrices}
              onChange={(e) => {
                if (!hidePrices) onUpdatePassport({ budgetNote: e.target.value });
              }}
              className="w-full text-xs text-[#111] bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2.5 py-1.5 outline-none resize-none"
            />
          </div>
        </div>
      </div>

      {/* Stage Gates G1–G6 */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Контрольные точки этапов строительства (G1–G6)
            </h3>
            <p className="text-xs text-slate-500">
              Нажмите на карточку этапа для переключения статуса прохождения (сохраняется автоматически)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          {gates.map((g) => {
            const Icon =
              g.status === 'Прошел'
                ? CheckCircle2
                : g.status === 'В процессе'
                  ? Clock
                  : Circle;
            const statusCls =
              g.status === 'Прошел'
                ? 'border-emerald-200 bg-emerald-50/50'
                : g.status === 'В процессе'
                  ? 'border-blue-300 bg-blue-50/50'
                  : 'border-slate-200 bg-slate-50/50';
            const iconCls =
              g.status === 'Прошел'
                ? 'text-emerald-600'
                : g.status === 'В процессе'
                  ? 'text-blue-600'
                  : 'text-slate-400';

            return (
              <button
                key={g.code}
                type="button"
                disabled={!canEdit}
                title={!canEdit ? 'недоступно для вашей роли' : undefined}
                onClick={() => onToggleGateStatus(g.code)}
                className={`p-3.5 border rounded-lg text-left transition-colors cursor-pointer hover:border-blue-400 disabled:opacity-80 disabled:cursor-not-allowed flex flex-col justify-between gap-2 ${statusCls}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-slate-900">{g.code}</span>
                  <Icon className={`w-4 h-4 ${iconCls}`} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900 leading-snug">
                    {g.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                    План: {formatDateRu(g.planDate)}
                    {g.factDate ? ` · Факт: ${formatDateRu(g.factDate)}` : ''}
                  </div>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug pt-2 border-t border-slate-200/70">
                  {g.criteria}
                </div>
                <div className={`text-[11px] font-semibold ${iconCls}`}>{g.status}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editable PFF Block (План / Факт / Прогноз / Приоритет) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Блок ПФФ (План / Факт / Прогноз / Приоритет)
            </h3>
            <p className="text-xs text-slate-500">
              Поля «План», «Прогноз» и «Приоритет» редактируются напрямую; колонка «Факт» считается из графика
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 w-64">Параметр контроля</th>
                <th className="py-2.5 px-4 w-56">План (Базовый)</th>
                <th className="py-2.5 px-4 w-64">Факт (из графика на {formatDateRu(REPORT_DATE)})</th>
                <th className="py-2.5 px-4">Прогноз (на завершение)</th>
                <th className="py-2.5 px-4 w-40">Приоритет</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {pffRows.map((row) => {
                const isMoneyRow = row.id === 'pff-budget' || row.id === 'pff-med';
                return (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-semibold text-[#111]">{row.param}</td>
                  <td className="py-2.5 px-4">
                    {hidePrices && isMoneyRow ? (
                      <div className="font-mono text-xs text-[#111] bg-slate-50 border border-slate-200 rounded px-2 py-1">
                        •••
                      </div>
                    ) : (
                      <input
                        type="text"
                        disabled={!canEdit}
                        title={!canEdit ? 'недоступно для вашей роли' : undefined}
                        value={row.plan}
                        onChange={(e) => onUpdatePffRow(row.id, { plan: e.target.value })}
                        className="w-full font-mono text-xs text-[#111] bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2 py-1 outline-none"
                      />
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-blue-700 tabular-nums">
                    {getDynamicFactForRow(row.id)}
                  </td>
                  <td className="py-2.5 px-4">
                    <input
                      type="text"
                      disabled={!canEdit}
                      title={!canEdit ? 'недоступно для вашей роли' : undefined}
                      value={row.forecast}
                      onChange={(e) => onUpdatePffRow(row.id, { forecast: e.target.value })}
                      className="w-full text-xs text-slate-700 bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2 py-1 outline-none"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <select
                      disabled={!canEdit}
                      title={!canEdit ? 'недоступно для вашей роли' : undefined}
                      value={row.priority}
                      onChange={(e) =>
                        onUpdatePffRow(row.id, {
                          priority: e.target.value as PffRow['priority'],
                        })
                      }
                      className="w-full text-xs font-semibold text-slate-800 bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed border border-slate-200 focus:border-blue-500 rounded px-2 py-1 outline-none cursor-pointer"
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
