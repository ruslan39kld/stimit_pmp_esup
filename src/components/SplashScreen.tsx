import { ArrowRight } from 'lucide-react';
import { formatCompactRub, formatNumberRu } from '../utils/projectEngine';

interface SplashScreenProps {
  taskCount: number;
  linksCount: number;
  contractorsCount: number;
  totalBudget: number;
  isLoadingData: boolean;
  onEnterDemo: () => void;
}

const SYSTEM_STEPS = [
  {
    step: 'Шаг 01',
    title: 'Данные из MS Project, 1С, Power BI',
    description: 'Графики, сметы и управленческая отчётность из разных программ собираются в одну систему',
  },
  {
    step: 'Шаг 02',
    title: 'Роли и права',
    description: '7 ролей — от директора до прораба, каждый видит своё',
  },
  {
    step: 'Шаг 03',
    title: 'План-факт в реальном времени',
    description: 'прораб вносит факт с полей — пересчитываются сроки и деньги',
  },
  {
    step: 'Шаг 04',
    title: 'Контроль и решения',
    description: 'дашборды, критический путь, рекомендации «Что делать»',
  },
];

export function SplashScreen({
  taskCount,
  linksCount,
  contractorsCount,
  totalBudget,
  isLoadingData,
  onEnterDemo,
}: SplashScreenProps) {
  const effectiveTasks = taskCount > 0 ? taskCount : 5161;
  const effectiveLinks = linksCount > 0 ? linksCount : 4344;
  const effectiveContractors = contractorsCount > 0 ? contractorsCount : 13;
  const effectiveBudget = totalBudget > 0 ? totalBudget : 30_199_994_000;

  const metricCards = [
    {
      value: formatNumberRu(effectiveTasks),
      label: 'задач в графике',
    },
    {
      value: formatNumberRu(effectiveLinks),
      label: 'связи между работами',
    },
    {
      value: formatNumberRu(effectiveContractors),
      label: 'подрядчиков',
    },
    {
      value: formatCompactRub(effectiveBudget),
      label: 'бюджет строительства',
    },
  ];

  return (
    <div
      className="min-h-screen text-slate-100 flex flex-col justify-between relative overflow-x-hidden"
      style={{
        background:
          'radial-gradient(ellipse 80% 55% at 50% -10%, rgba(37, 99, 235, 0.28), transparent 70%), radial-gradient(ellipse 60% 45% at 85% 95%, rgba(14, 165, 233, 0.14), transparent 65%), linear-gradient(180deg, #061024 0%, #091834 52%, #050d1e 100%)',
      }}
    >
      {/* Top Brand Header */}
      <header className="w-full max-w-6xl mx-auto px-6 pt-6 pb-4 flex flex-wrap items-center justify-between gap-4 border-b border-white/10">
        <div className="flex items-center gap-3.5">
          <div className="px-3 py-2 rounded-lg bg-blue-600 text-white font-bold text-sm tracking-wide shrink-0 shadow-sm">
            PMP
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white leading-none">
              PMP ЕСУП
            </div>
            <div className="text-xs text-sky-200/90 mt-1">
              Единая система управления проектами · Project Management Professional (PMP)
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Система управления строительными проектами уровня PMP · демонстрационные данные
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onEnterDemo}
          className="px-4 py-2 text-xs font-semibold text-sky-100 bg-white/5 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          К выбору ролей
        </button>
      </header>

      {/* Main Centered Showcase */}
      <main className="w-full max-w-6xl mx-auto px-6 py-10 sm:py-14 flex-1 flex flex-col justify-center space-y-10">
        {/* Hero Headline & Subtitle */}
        <section className="text-center space-y-4 max-w-4xl mx-auto">
          <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-white leading-[1.16] text-balance">
            Управляйте стройкой как профессионал: {formatNumberRu(effectiveTasks)} задача под контролем
          </h1>
          <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl mx-auto">
            PMP ЕСУП связывает закрытые программы — MS Project, 1С и Power BI — в единую систему управления проектами. Один подход для строительства и производства
          </p>
        </section>

        {/* 4 Key Project Metrics Cards */}
        <section aria-label="Ключевые показатели проекта">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {metricCards.map((card) => (
              <div
                key={card.label}
                className="rounded-xl bg-[#0d1f3f]/90 border border-sky-400/20 px-5 py-5 flex flex-col justify-between gap-2"
              >
                <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white tracking-tight">
                  {isLoadingData && taskCount === 0 ? card.value : card.value}
                </div>
                <div className="text-sm font-medium text-sky-200/85">
                  {card.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4 Horizontal Steps: КАК РАБОТАЕТ СИСТЕМА */}
        <section className="space-y-4">
          <div className="text-center">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">
              КАК РАБОТАЕТ СИСТЕМА
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SYSTEM_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-xl bg-[#0a1933]/85 border border-white/10 p-5 flex flex-col gap-2"
              >
                <div className="font-mono text-xs font-bold text-sky-400 tracking-wide">
                  {item.step}
                </div>
                <h3 className="text-base font-bold text-white leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Primary CTA */}
        <section className="flex flex-col items-center justify-center pt-1">
          <button
            type="button"
            onClick={onEnterDemo}
            className="inline-flex items-center justify-center gap-2.5 px-8 py-4 text-base font-bold bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-xl shadow-lg shadow-blue-950/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Войти в демо</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </section>
      </main>

      {/* Bottom Legal / Demo Caption */}
      <footer className="w-full max-w-6xl mx-auto px-6 py-5 border-t border-white/10 text-center">
        <p className="text-xs text-slate-400">
          Демо-версия · все данные обезличены · изменения не сохраняются после обновления страницы
        </p>
      </footer>
    </div>
  );
}
