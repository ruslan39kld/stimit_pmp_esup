import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  ModuleId,
  RiskItem,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import { computeProjectHealth } from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

interface AssessmentViewProps {
  tasks: Task[];
  team: TeamMember[];
  risks: RiskItem[];
  conflicts: ScheduleConflict[];
  onNavigate: (module: ModuleId) => void;
}

export function AssessmentView({
  tasks,
  team,
  risks,
  conflicts,
  onNavigate,
}: AssessmentViewProps) {
  const { hidePrices } = useDisplayPreferences();
  const [expandedCalc, setExpandedCalc] = useState<Record<string, boolean>>({});
  const maskMoneyText = (txt: string) =>
    hidePrices ? txt.replace(/[\d\s,.]+(?:млрд|млн|тыс\.?)?\s*₽/g, '•••') : txt;

  const dimensions = useMemo(
    () => computeProjectHealth(tasks, team, risks, conflicts),
    [tasks, team, risks, conflicts]
  );

  const overallScore = useMemo(() => {
    const sum = dimensions.reduce((s, d) => s + d.score, 0);
    return Math.round(sum / Math.max(1, dimensions.length));
  }, [dimensions]);

  const toggleCalc = (key: string) => {
    setExpandedCalc((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="assessment" />

      {/* Overall Score Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Интегральный индекс состояния проекта (из текущих данных графика)
          </div>
          <h2 className="text-lg font-bold text-[#111] mt-1">
            Оценка управляемости проекта
          </h2>
          <p className="text-xs text-slate-700 mt-0.5">
            Динамический расчёт по 5 направлениям — пересчитывается сразу после любых правок графика, команды или рисков
          </p>
        </div>
        <div className="flex items-baseline gap-2">
          <span
            className={`text-4xl font-bold font-mono tabular-nums ${
              overallScore >= 75
                ? 'text-emerald-600'
                : overallScore >= 55
                  ? 'text-amber-600'
                  : 'text-red-600'
            }`}
          >
            {overallScore}
          </span>
          <span className="text-sm font-mono text-slate-400">/ 100</span>
        </div>
      </div>

      {/* 5 Breakdown Dimensions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {dimensions.map((d) => {
          const isCalcOpen = Boolean(expandedCalc[d.key]);
          const scoreCls =
            d.status === 'Норма'
              ? 'text-emerald-600'
              : d.status === 'Внимание'
                ? 'text-amber-600'
                : 'text-red-600';
          const barCls =
            d.status === 'Норма'
              ? 'bg-emerald-500'
              : d.status === 'Внимание'
                ? 'bg-amber-500'
                : 'bg-red-500';

          return (
            <div
              key={d.key}
              className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#111]">{d.label}</h3>
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <span className={`text-xs font-semibold ${scoreCls}`}>{d.status}</span>
                    <span className={`text-lg font-bold ${scoreCls}`}>{d.score}/100</span>
                  </div>
                </div>

                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${d.score}%` }} className={`h-full ${barCls}`} />
                </div>

                <p className="text-xs text-slate-700">{maskMoneyText(d.summary)}</p>

                {/* Formula toggle */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleCalc(d.key)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded px-2.5 py-1 cursor-pointer transition-colors"
                  >
                    <Calculator className="w-3.5 h-3.5 text-blue-600" />
                    <span>{isCalcOpen ? 'Скрыть расчёт' : 'Показать расчёт'}</span>
                    {isCalcOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {isCalcOpen && (
                    <div className="mt-2 bg-slate-50 border border-slate-200 rounded p-3 space-y-2 text-xs">
                      <div className="text-[11px] font-mono text-slate-700 bg-white border border-slate-200 rounded px-2 py-1">
                        Формула: {d.formulaText}
                      </div>
                      <div className="divide-y divide-slate-200/70">
                        {d.formulaValues.map((fv) => (
                          <div
                            key={fv.label}
                            className="py-1 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-700">{fv.label}</span>
                            <span className="font-mono font-semibold text-[#111] tabular-nums">
                              {maskMoneyText(fv.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Что улучшить руководителю проекта
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {d.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(d.targetModule)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    <span>Перейти к устранению</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
