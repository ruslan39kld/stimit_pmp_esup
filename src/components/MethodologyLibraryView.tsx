import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { METHODOLOGY_ARTICLES } from '../data/staticData';
import type { ModuleId } from '../types/project';
import {
  runPortfolioAudit,
  type DirectorProjectSource,
} from '../utils/directorAnalytics';
import { formatNumberRu } from '../utils/projectEngine';

interface MethodologyLibraryViewProps {
  initialArticleId?: string | null;
  allowedModules: Set<ModuleId>;
  projects?: DirectorProjectSource[];
  onNavigateModule: (module: ModuleId) => void;
}

export function MethodologyLibraryView({
  initialArticleId,
  allowedModules,
  projects,
  onNavigateModule,
}: MethodologyLibraryViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    initialArticleId || METHODOLOGY_ARTICLES[0].id
  );

  useEffect(() => {
    if (initialArticleId && METHODOLOGY_ARTICLES.some((a) => a.id === initialArticleId)) {
      setSelectedId(initialArticleId);
    }
  }, [initialArticleId]);

  const activeArticle =
    METHODOLOGY_ARTICLES.find((a) => a.id === selectedId) || METHODOLOGY_ARTICLES[0];
  const canOpenTarget = allowedModules.has(activeArticle.targetModule);

  const liveAudit = useMemo(() => {
    if (activeArticle.id !== 'art-how-numbers-calculated') return null;
    if (!projects || projects.length === 0) return null;
    return runPortfolioAudit(projects);
  }, [activeArticle.id, projects]);

  const formatAuditRub = (val: number) => `${formatNumberRu(Math.round(val))} ₽`;

  return (
    <div className="space-y-4 text-[#111]">
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#111]">
              Методология управления строительными проектами
            </h1>
            <p className="text-xs text-slate-700 mt-0.5">
              Библиотека практических стандартов: Гант/CPM, EVM и смета CBS, риски 5×5, гейты G1–G6 и ресурсы
            </p>
          </div>
        </div>
        <span className="text-xs font-mono text-slate-700">
          {METHODOLOGY_ARTICLES.length} практических статей
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Navigation List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
          {METHODOLOGY_ARTICLES.map((art, idx) => {
            const active = art.id === activeArticle.id;
            return (
              <button
                key={art.id}
                type="button"
                onClick={() => setSelectedId(art.id)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  active ? 'bg-blue-50/80' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                  <span className="font-semibold text-blue-700">
                    0{idx + 1}. {art.category}
                  </span>
                  <span className="font-mono">{art.readMinutes} мин</span>
                </div>
                <div className="text-sm font-bold text-[#111] mt-1 leading-snug">
                  {art.title}
                </div>
                <div className="text-xs text-slate-700 mt-1 line-clamp-2">
                  {art.summary}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Full Article Reader */}
        <article className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <span className="font-semibold text-blue-700">{activeArticle.category}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <Clock className="w-3.5 h-3.5" />
                  {activeArticle.readMinutes} мин чтения
                </span>
              </div>
              <h2 className="text-xl font-bold text-[#111] leading-snug">
                {activeArticle.title}
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {activeArticle.summary}
              </p>
            </div>

            <button
              type="button"
              disabled={!canOpenTarget}
              title={
                canOpenTarget
                  ? `Перейти в модуль «${activeArticle.targetModuleLabel}»`
                  : 'недоступно для вашей роли'
              }
              onClick={() => onNavigateModule(activeArticle.targetModule)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white rounded cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>Перейти в «{activeArticle.targetModuleLabel}»</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-5">
            {activeArticle.sections.map((sec) => (
              <section key={sec.heading} className="space-y-2">
                <h3 className="text-base font-bold text-[#111]">{sec.heading}</h3>
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx} className="text-sm text-[#111] leading-relaxed">
                    {p}
                  </p>
                ))}
              </section>
            ))}

            {activeArticle.formulas && activeArticle.formulas.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="text-base font-bold text-[#111]">
                  Основные формулы расчёта
                </h3>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold uppercase tracking-wider text-slate-700">
                        <th className="py-2.5 px-3 border-r border-slate-200">Показатель</th>
                        <th className="py-2.5 px-3 border-r border-slate-200">Формула расчёта</th>
                        <th className="py-2.5 px-3">Что означает</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeArticle.formulas.map((f) => (
                        <tr key={f.metric} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-[#111] border-r border-slate-200 whitespace-nowrap align-top">
                            {f.metric}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-blue-800 border-r border-slate-200 align-top">
                            {f.formula}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 leading-relaxed align-top">
                            {f.meaning}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Live Audit Checksums Block (only on "Как считаются цифры") */}
            {liveAudit && (
              <section className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className={`w-5 h-5 shrink-0 ${
                        liveAudit.ok ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    />
                    <h3 className="text-base font-bold text-[#111]">
                      Контрольные суммы — обновляются автоматически
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      liveAudit.ok ? 'text-emerald-800' : 'text-red-700'
                    }`}
                  >
                    {liveAudit.ok
                      ? `✓ ${liveAudit.checks.length} проверок и ${liveAudit.crossChecks.length} перекрёстных сверок · расхождение 0 ₽`
                      : `Обнаружены расхождения: ${liveAudit.discrepancies.length}`}
                  </span>
                </div>

                {!liveAudit.ok && (
                  <div
                    role="alert"
                    className="bg-red-50 border border-red-300 rounded-lg px-4 py-3 flex items-start gap-3 text-red-900"
                  >
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs">
                      <div className="font-bold text-sm text-red-900">
                        Ошибка целостности данных
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {liveAudit.discrepancies.map((d, i) => (
                          <li key={i} className="font-mono">
                            {d}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* 8 Core Engine Checks */}
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold uppercase tracking-wider text-slate-700">
                        <th className="py-2.5 px-3 border-r border-slate-200 w-9">№</th>
                        <th className="py-2.5 px-3 border-r border-slate-200">Контрольная проверка</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right">
                          Сравниваемая сумма 1
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right">
                          Сравниваемая сумма 2
                        </th>
                        <th className="py-2.5 px-3 text-right">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {liveAudit.checks.map((chk, idx) => {
                        const violationDelta =
                          chk.kind === 'lte'
                            ? Math.max(0, chk.actual - chk.expected)
                            : Math.abs(chk.actual - chk.expected);
                        return (
                          <tr key={chk.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono text-slate-600 border-r border-slate-200 tabular-nums align-top">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 align-top">
                              <div className="font-semibold text-[#111]">{chk.label}</div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {chk.detail}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-right align-top">
                              <div className="font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                                {formatAuditRub(chk.expected)}
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {chk.leftLabel}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-right align-top">
                              <div className="font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                                {formatAuditRub(chk.actual)}
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {chk.rightLabel}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                              {chk.passed ? (
                                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                                  ✓ расхождение 0 ₽
                                </span>
                              ) : (
                                <span className="font-mono font-semibold text-red-700 tabular-nums">
                                  ✕ расхождение {formatAuditRub(violationDelta)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Per-Project UU vs BU Control Strip */}
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-[#111]">
                    Сверка контуров УУ и БУ по проектам и портфелю (БУ ≤ УУ)
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 font-semibold uppercase tracking-wider text-slate-700">
                        <th className="py-2 px-3 border-r border-slate-200">Объект</th>
                        <th className="py-2 px-3 border-r border-slate-200 text-right">
                          УУ (оперативный факт + авансы)
                        </th>
                        <th className="py-2 px-3 border-r border-slate-200 text-right">
                          БУ (закрытые акты КС-2/КС-3)
                        </th>
                        <th className="py-2 px-3 border-r border-slate-200 text-right">
                          Доля БУ от УУ
                        </th>
                        <th className="py-2 px-3 text-right">Контроль БУ ≤ УУ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {liveAudit.projectUuBuRows.map((row) => (
                        <tr key={row.projectId} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-semibold text-[#111] border-r border-slate-200">
                            {row.projectName}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                            {formatAuditRub(row.uu)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                            {formatAuditRub(row.bu)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap border-r border-slate-200">
                            {row.buPctOfUu.toFixed(1).replace('.', ',')}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {row.passed ? (
                              <span className="text-emerald-700">✓ БУ ≤ УУ</span>
                            ) : (
                              <span className="text-red-700">✕ БУ &gt; УУ</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold border-t border-slate-300">
                        <td className="py-2 px-3 text-[#111] border-r border-slate-200">
                          Итого по портфелю
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                          {formatAuditRub(liveAudit.totalUu)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                          {formatAuditRub(liveAudit.totalBu)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                          {liveAudit.totalUu > 0
                            ? ((liveAudit.totalBu / liveAudit.totalUu) * 100)
                                .toFixed(1)
                                .replace('.', ',')
                            : '0,0'}
                          %
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {liveAudit.totalBu <= liveAudit.totalUu + 1 ? (
                            <span className="text-emerald-700">✓ расхождение 0 ₽</span>
                          ) : (
                            <span className="text-red-700">✕ БУ &gt; УУ</span>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Cross-check: KPI Card === Matrix Row Sum across all sections */}
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-[#111]">
                    Перекрёстная проверка разделов: KPI-карточка = сумме строк матрицы (двойной пересчёт)
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 font-semibold uppercase tracking-wider text-slate-700">
                        <th className="py-2 px-3 border-r border-slate-200">Раздел</th>
                        <th className="py-2 px-3 border-r border-slate-200">Показатель</th>
                        <th className="py-2 px-3 border-r border-slate-200 text-right">
                          KPI-карточка
                        </th>
                        <th className="py-2 px-3 border-r border-slate-200 text-right">
                          Сумма матрицы
                        </th>
                        <th className="py-2 px-3 text-right">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {liveAudit.crossChecks.map((cc) => {
                        const fmtVal = (v: number) =>
                          cc.unit === 'count' ? formatNumberRu(v) : formatAuditRub(v);
                        return (
                          <tr key={cc.id} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-semibold text-[#111] border-r border-slate-200">
                              {cc.sectionLabel}
                            </td>
                            <td className="py-2 px-3 text-slate-700 border-r border-slate-200">
                              {cc.metricLabel}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                              {fmtVal(cc.kpiValue)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap border-r border-slate-200">
                              {fmtVal(cc.matrixValue)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                              {cc.passed ? (
                                <span className="text-emerald-700">✓ расхождение 0 ₽</span>
                              ) : (
                                <span className="text-red-700">
                                  ✕ Δ {fmtVal(cc.diff)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>

          {/* How It Works in PMP ЕСУП */}
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#111]">
                Как это работает в PMP ЕСУП
              </h3>
              <button
                type="button"
                disabled={!canOpenTarget}
                onClick={() => onNavigateModule(activeArticle.targetModule)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
              >
                <span>Открыть модуль на практике</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <ul className="space-y-2 text-sm text-[#111]">
              {activeArticle.inSystem.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </div>
    </div>
  );
}
