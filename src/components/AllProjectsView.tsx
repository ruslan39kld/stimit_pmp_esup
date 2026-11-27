import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FolderOpen,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  ModuleId,
  ProjectObjectType,
  ProjectSummarySnapshot,
  StageGate,
} from '../types/project';
import type { DirectorProjectSource } from '../utils/directorAnalytics';
import { formatDateRu, formatNumberRu } from '../utils/projectEngine';
import {
  OBJECT_TYPE_OPTIONS,
  normalizeProjectObjectType,
} from '../utils/projectGenerator';
import { getAllowedModulesForRole } from '../utils/roleAccess';
import { MethodologyPanel } from './MethodologyPanel';
import { ProjectCardView } from './ProjectCardView';

interface AllProjectsViewProps {
  projects: DirectorProjectSource[];
  snapshots: ProjectSummarySnapshot[];
  activeProjectId: string;
  onOpenProject: (
    projectId: string,
    targetModule?: ModuleId,
    options?: { taskFilter?: string; locateTaskUid?: number }
  ) => void;
  onOpenNewProjectWizard: () => void;
  onDeleteProject: (projectId: string) => void;
}

const GATE_CODES: StageGate['code'][] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'];

const GATE_SHORT_LABELS: Record<StageGate['code'], string> = {
  G1: 'Инициация / ИРД',
  G2: 'Планирование',
  G3: 'Нулевой цикл / РД',
  G4: 'Активные СМР',
  G5: 'Инженерия / ПНР',
  G6: 'Ввод и закрытие',
};

type StatusFilter = 'ALL' | 'ON_TIME' | 'OVERDUE';

export function AllProjectsView({
  projects,
  snapshots,
  activeProjectId,
  onOpenProject,
  onOpenNewProjectWizard,
  onDeleteProject,
}: AllProjectsViewProps) {
  const { currentUser, permissions } = useAuth();
  const { hidePrices, displayCompactRub } = useDisplayPreferences();
  const canOpenRisks = currentUser
    ? getAllowedModulesForRole(currentUser.role).has('risks')
    : false;

  const [selectedCardProjectId, setSelectedCardProjectId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [objectTypeFilter, setObjectTypeFilter] = useState<'ALL' | ProjectObjectType>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [gateFilter, setGateFilter] = useState<'ALL' | StageGate['code']>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const snapshotMap = useMemo(
    () => new Map(snapshots.map((s) => [s.id, s])),
    [snapshots]
  );

  const selectedCardProject = useMemo(
    () => projects.find((p) => p.id === selectedCardProjectId) ?? null,
    [projects, selectedCardProjectId]
  );

  const portfolioStats = useMemo(() => {
    let totalPlan = 0;
    let totalFact = 0;
    let weightedProgress = 0;
    let totalTasks = 0;
    let totalOverdue = 0;
    let totalCriticalRisks = 0;

    const gateDistribution: Record<StageGate['code'], DirectorProjectSource[]> = {
      G1: [],
      G2: [],
      G3: [],
      G4: [],
      G5: [],
      G6: [],
    };

    const allTopRisks: ProjectSummarySnapshot['topRisks'] = [];

    for (const p of projects) {
      const snap = snapshotMap.get(p.id);
      totalPlan += p.planBudget;
      totalFact += p.factBudget;
      const weight = p.planBudget > 0 ? p.planBudget : Math.max(1, p.tasks.length);
      weightedProgress += p.progress * weight;
      totalTasks += p.tasks.length;
      totalOverdue += p.overdueCount;
      totalCriticalRisks += p.criticalRisksCount;
      const gateKey = (p.currentGateCode as StageGate['code']) || 'G1';
      if (gateDistribution[gateKey]) {
        gateDistribution[gateKey].push(p);
      }
      if (snap?.topRisks) {
        allTopRisks.push(...snap.topRisks);
      }
    }

    const totalWeight = projects.reduce(
      (s, p) => s + (p.planBudget > 0 ? p.planBudget : Math.max(1, p.tasks.length)),
      0
    );
    const avgProgress = totalWeight > 0 ? Math.round(weightedProgress / totalWeight) : 0;
    const factPct = totalPlan > 0 ? (totalFact / totalPlan) * 100 : 0;

    allTopRisks.sort((a, b) => b.score - a.score);

    return {
      totalPlan,
      totalFact,
      factPct,
      avgProgress,
      totalTasks,
      totalOverdue,
      totalCriticalRisks,
      gateDistribution,
      topPortfolioRisks: allTopRisks.slice(0, 7),
    };
  }, [projects, snapshotMap]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const objType = normalizeProjectObjectType(p.objectType, p.name);
      if (objectTypeFilter !== 'ALL' && objType !== objectTypeFilter) return false;
      if (statusFilter === 'ON_TIME' && p.overdueCount > 0) return false;
      if (statusFilter === 'OVERDUE' && p.overdueCount === 0) return false;
      if (gateFilter !== 'ALL' && p.currentGateCode !== gateFilter) return false;

      if (q) {
        const nameHit = p.name.toLowerCase().includes(q);
        const customerHit = p.customer.toLowerCase().includes(q);
        const contractorHit = p.contractors.some((c) =>
          c.name.toLowerCase().includes(q)
        );
        if (!nameHit && !customerHit && !contractorHit) return false;
      }
      return true;
    });
  }, [projects, search, objectTypeFilter, statusFilter, gateFilter]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    objectTypeFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    gateFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setObjectTypeFilter('ALL');
    setStatusFilter('ALL');
    setGateFilter('ALL');
  };

  // Unified Project Card View when user opens a project
  if (selectedCardProject) {
    return (
      <ProjectCardView
        project={selectedCardProject}
        onBack={() => setSelectedCardProjectId(null)}
        backLabel="К реестру проектов"
        onOpenGantt={(projId, opts) => onOpenProject(projId, 'gantt', opts)}
      />
    );
  }

  return (
    <div className="space-y-4 text-[#111]">
      <MethodologyPanel moduleId="portfolio" />

      {/* Top Portfolio Header Action Row */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#111]">
            Все проекты портфеля ({projects.length})
          </h1>
          <p className="text-xs text-slate-700 mt-0.5">
            Единый реестр строительных объектов: поиск по названию, заказчику и подрядчикам, фильтры и переход в карточку проекта
          </p>
        </div>
        <button
          type="button"
          disabled={!permissions.canCreateProjects}
          title={
            permissions.canCreateProjects
              ? 'Создать новый проект'
              : 'недоступно для вашей роли'
          }
          onClick={onOpenNewProjectWizard}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white rounded-md cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Новый проект</span>
        </button>
      </div>

      {/* Portfolio Dashboard KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">
            Суммарный бюджет портфеля (План)
          </div>
          <div className="text-2xl font-bold font-mono text-[#111] mt-1.5 tabular-nums">
            {displayCompactRub(portfolioStats.totalPlan)}
          </div>
          <div className="text-xs font-mono text-slate-700 mt-1 tabular-nums">
            {hidePrices
              ? 'Денежные показатели скрыты'
              : `Факт: ${displayCompactRub(portfolioStats.totalFact)}`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">
            Общее освоение и прогресс портфеля
          </div>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-bold font-mono text-blue-700 tabular-nums">
              {portfolioStats.avgProgress}%
            </span>
            <span className="text-xs font-mono text-slate-700 tabular-nums">
              {hidePrices
                ? `${formatNumberRu(portfolioStats.totalTasks)} работ`
                : `${portfolioStats.factPct.toFixed(2).replace('.', ',')}% от плана`}
            </span>
          </div>
          <div className="mt-2.5 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{
                width: `${Math.min(100, Math.max(portfolioStats.avgProgress > 0 ? 2 : 0, portfolioStats.avgProgress))}%`,
              }}
              className="h-full bg-blue-600"
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">
            Просроченные работы по портфелю
          </div>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-bold font-mono text-red-700 tabular-nums">
              {formatNumberRu(portfolioStats.totalOverdue)}
            </span>
            <span className="text-xs font-mono text-slate-700 tabular-nums">
              из {formatNumberRu(portfolioStats.totalTasks)} строк WBS
            </span>
          </div>
          <div className="text-xs text-slate-700 mt-1">
            Активных объектов в работе: {projects.length}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">
            Красные риски портфеля (P×I ≥ 15)
          </div>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-bold font-mono text-[#111] tabular-nums">
              {formatNumberRu(portfolioStats.totalCriticalRisks)}
            </span>
            <span className="text-xs font-semibold text-red-700">
              требуют контроля
            </span>
          </div>
          <div className="text-xs text-slate-700 mt-1">
            По всем проектам и подрядчикам
          </div>
        </div>
      </div>

      {/* All Projects Table with Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-[#111]">
                Реестр проектов ({filteredProjects.length} из {projects.length})
              </h2>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Сбросить фильтры
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {/* Live Search */}
            <div className="md:col-span-5 relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по названию, заказчику, подрядчику..."
                aria-label="Поиск по проектам"
                className="w-full pl-8 pr-3 py-1.5 text-xs text-[#111] bg-slate-50 border border-slate-300 rounded focus:bg-white focus:border-blue-500 outline-none"
              />
            </div>

            {/* Object Type Filter */}
            <div className="md:col-span-3">
              <select
                aria-label="Фильтр по типу объекта"
                value={objectTypeFilter}
                onChange={(e) =>
                  setObjectTypeFilter(e.target.value as 'ALL' | ProjectObjectType)
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium text-[#111] bg-white border border-slate-300 rounded outline-none focus:border-blue-500"
              >
                <option value="ALL">Тип объекта: Все</option>
                {OBJECT_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter */}
            <div className="md:col-span-2">
              <select
                aria-label="Фильтр по статусу"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="w-full px-2.5 py-1.5 text-xs font-medium text-[#111] bg-white border border-slate-300 rounded outline-none focus:border-blue-500"
              >
                <option value="ALL">Статус: Все</option>
                <option value="ON_TIME">В срок</option>
                <option value="OVERDUE">Есть просрочка</option>
              </select>
            </div>

            {/* Gate Filter */}
            <div className="md:col-span-2">
              <select
                aria-label="Фильтр по гейту"
                value={gateFilter}
                onChange={(e) =>
                  setGateFilter(e.target.value as 'ALL' | StageGate['code'])
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium text-[#111] bg-white border border-slate-300 rounded outline-none focus:border-blue-500"
              >
                <option value="ALL">Гейт: Все</option>
                {GATE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code} — {GATE_SHORT_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1060px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <th className="py-2.5 px-4">Название / Заказчик</th>
                <th className="py-2.5 px-3">Тип объекта</th>
                <th className="py-2.5 px-3 text-right">Бюджет (план)</th>
                <th className="py-2.5 px-3 text-right">Факт (освоено)</th>
                <th className="py-2.5 px-3 w-36">% готовности</th>
                <th className="py-2.5 px-3 text-right">Просрочка, дн.</th>
                <th className="py-2.5 px-3">Гейт G1–G6</th>
                <th className="py-2.5 px-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-700">
                    Проекты по выбранному фильтру не найдены
                  </td>
                </tr>
              ) : (
                filteredProjects.map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  const objType = normalizeProjectObjectType(proj.objectType, proj.name);
                  const genContractor =
                    proj.contractors.find((c) => /генподряд/i.test(c.role)) ||
                    proj.contractors[0];

                  return (
                    <tr
                      key={proj.id}
                      onClick={() => setSelectedCardProjectId(proj.id)}
                      className={`cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-blue-50/70 hover:bg-blue-100/60'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 max-w-[330px]">
                        <div className="font-bold text-[#111] leading-snug">
                          {proj.name}
                        </div>
                        <div className="text-xs text-slate-700 mt-0.5 truncate">
                          {proj.customer}
                          {genContractor ? ` · ${genContractor.name}` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          {formatDateRu(proj.periodStart)} — {formatDateRu(proj.periodFinish)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs font-medium text-[#111] whitespace-nowrap">
                        {objType}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#111] tabular-nums whitespace-nowrap">
                        {displayCompactRub(proj.planBudget)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                        {displayCompactRub(proj.factBudget)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-between text-xs font-mono font-bold text-[#111] tabular-nums">
                          <span>{proj.progress}%</span>
                          <span className="text-slate-600 font-normal">
                            {formatNumberRu(proj.tasks.length)} строк
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            style={{
                              width: `${Math.min(100, Math.max(proj.progress > 0 ? 3 : 0, proj.progress))}%`,
                            }}
                            className="h-full bg-blue-600"
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {proj.maxOverdueDays > 0 ? (
                          <div>
                            <span className="font-bold text-red-700">
                              {formatNumberRu(proj.maxOverdueDays)} дн.
                            </span>
                            <div className="text-[11px] text-slate-600">
                              {formatNumberRu(proj.overdueCount)} работ
                            </div>
                          </div>
                        ) : (
                          <span className="font-semibold text-emerald-700">В срок</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-xs font-bold text-blue-700">
                          {proj.currentGateCode}
                        </div>
                        <div className="text-xs text-slate-700 truncate max-w-[165px]">
                          {proj.currentGateName}
                        </div>
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCardProjectId(proj.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Карточка</span>
                          </button>

                          {projects.length > 1 && permissions.canDeleteProjects && (
                            confirmDeleteId === proj.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProject(proj.id);
                                  setConfirmDeleteId(null);
                                }}
                                onMouseLeave={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs font-semibold bg-red-600 text-white rounded cursor-pointer"
                              >
                                Удалить?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(proj.id)}
                                title="Удалить проект из портфеля"
                                aria-label="Удалить проект"
                                className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>
              Каждый проект изолирован в текущей демо-сессии (свои задачи, риски, гейты, смета CBS и журналы объёмов). После обновления страницы данные возвращаются к эталонным.
            </span>
          </div>
        </div>
      </div>

      {/* Gate Distribution + Portfolio Top Risks */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111]">
                Распределение проектов по гейтам G1–G6
              </h2>
              <p className="text-xs text-slate-700">
                Нажмите на стадию гейта, чтобы отфильтровать реестр выше
              </p>
            </div>
            {gateFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setGateFilter('ALL')}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Сбросить
              </button>
            )}
          </div>

          <div className="space-y-2">
            {GATE_CODES.map((code) => {
              const list = portfolioStats.gateDistribution[code];
              const pct =
                projects.length > 0 ? Math.round((list.length / projects.length) * 100) : 0;
              const isSelected = gateFilter === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setGateFilter(isSelected ? 'ALL' : code)}
                  className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 border-blue-400'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#111]">
                      <span className="font-mono text-blue-700 mr-1.5">{code}</span>
                      {GATE_SHORT_LABELS[code]}
                    </span>
                    <span className="font-mono font-bold text-[#111] tabular-nums">
                      {list.length} {list.length === 1 ? 'проект' : 'проекта'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full ${list.length > 0 ? 'bg-blue-600' : 'bg-transparent'}`}
                    />
                  </div>
                  {list.length > 0 && (
                    <div className="mt-1 text-xs text-slate-700 truncate">
                      {list.map((p) => p.name).join(' · ')}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-600" />
                <span>Топ-риски всех проектов портфеля</span>
              </h2>
              <p className="text-xs text-slate-700">
                {canOpenRisks
                  ? 'Нажмите на риск для перехода в матрицу 5×5 проекта'
                  : 'Нажмите на риск для просмотра карточки соответствующего проекта'}
              </p>
            </div>
          </div>

          {portfolioStats.topPortfolioRisks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-700">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              Активные риски в проектах портфеля не зафиксированы
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {portfolioStats.topPortfolioRisks.map((risk) => (
                <button
                  key={`${risk.projectId}-${risk.id}`}
                  type="button"
                  onClick={() => {
                    if (canOpenRisks) onOpenProject(risk.projectId, 'risks');
                    else setSelectedCardProjectId(risk.projectId);
                  }}
                  className="w-full py-2.5 px-2 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer rounded"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#111] truncate">
                      <span className="font-mono text-xs text-slate-700 mr-1.5">
                        {risk.id}
                      </span>
                      {risk.title}
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5 truncate">
                      <span className="font-semibold text-blue-700">{risk.projectName}</span>
                      {' · '}
                      <span>{risk.area}</span>
                      {' · '}
                      <span>{risk.status}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        risk.score >= 15
                          ? 'text-red-700'
                          : risk.score >= 8
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {risk.probability}×{risk.impact}={risk.score}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-500" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
