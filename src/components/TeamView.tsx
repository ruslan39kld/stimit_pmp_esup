import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Link2, Plus, Search, UserCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { Task, TeamMember } from '../types/project';
import {
  formatDateRu,
  formatNumberRu,
  getTaskStatus,
  getTaskStatusLabel,
} from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

interface TeamViewProps {
  team: TeamMember[];
  tasks: Task[];
  taskMap: Map<number, Task>;
  initialPersonId?: string | null;
  onSelectTask: (uid: number) => void;
  onLocateOnGantt: (uid: number) => void;
  onAddTeamMember: (member: Omit<TeamMember, 'id'>) => string;
  onUpdateTaskFields: (uid: number, patch: Partial<Task>) => void;
}

export function TeamView({
  team,
  tasks,
  taskMap,
  initialPersonId,
  onSelectTask,
  onLocateOnGantt,
  onAddTeamMember,
  onUpdateTaskFields,
}: TeamViewProps) {
  const { permissions } = useAuth();
  const { displayCompactRub, displayRateRub } = useDisplayPreferences();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialPersonId || team[0]?.id || 'pm');

  useEffect(() => {
    if (initialPersonId) {
      setSelectedId(initialPersonId);
      const found = team.find((m) => m.id === initialPersonId);
      if (found) setSearch(found.name.split(' ')[0] || '');
    }
  }, [initialPersonId, team]);

  // Add Member modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Прораб / Инженер ПТО');
  const [newRate, setNewRate] = useState('2500');
  const [newBaseLoad, setNewBaseLoad] = useState('40');

  // Assign task search
  const [assignQuery, setAssignQuery] = useState('');
  const [showAssignDropdown, setShowAssignDropdown] = useState(false);

  const teamStats = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        overdue: number;
        inProgress: number;
        completed: number;
        budget: number;
        sections: Set<string>;
      }
    >();
    for (const m of team) {
      map.set(m.id, {
        total: 0,
        overdue: 0,
        inProgress: 0,
        completed: 0,
        budget: 0,
        sections: new Set(),
      });
    }
    for (const t of tasks) {
      if (t.summary) continue;
      const st = map.get(t.responsibleId);
      if (!st) continue;
      st.total++;
      st.budget += t.budget;
      const status = getTaskStatus(t);
      if (status === 'overdue') st.overdue++;
      else if (status === 'in_progress') st.inProgress++;
      else if (status === 'completed') st.completed++;

      if (t.pid !== null) {
        const parent = taskMap.get(t.pid);
        if (parent) st.sections.add(parent.name);
      }
    }
    return map;
  }, [team, tasks, taskMap]);

  const filteredTeam = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return team;
    return team.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [team, search]);

  const selectedPerson =
    team.find((m) => m.id === selectedId) || filteredTeam[0] || team[0];

  const personTasks = useMemo(() => {
    if (!selectedPerson) return [];
    return tasks.filter((t) => !t.summary && t.responsibleId === selectedPerson.id);
  }, [tasks, selectedPerson]);

  const assignCandidates = useMemo(() => {
    const q = assignQuery.trim().toLowerCase();
    if (!selectedPerson) return [];
    const res: Task[] = [];
    for (const t of tasks) {
      if (t.summary || t.responsibleId === selectedPerson.id) continue;
      if (!q || t.name.toLowerCase().includes(q) || t.path.toLowerCase().includes(q)) {
        res.push(t);
        if (res.length >= 25) break;
      }
    }
    return res;
  }, [tasks, assignQuery, selectedPerson]);

  const selectedStats = selectedPerson ? teamStats.get(selectedPerson.id) : undefined;

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="team" />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Команда проекта ({team.length})
              </h2>
              <button
                type="button"
                disabled={!permissions.canManageDirectories}
                title={!permissions.canManageDirectories ? 'недоступно для вашей роли' : undefined}
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить сотрудника</span>
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск сотрудника или роли..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Сбросить фильтр"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {filteredTeam.map((m) => {
              const st = teamStats.get(m.id);
              const isSel = selectedPerson?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                    isSel ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111] truncate">
                        {m.name}
                      </div>
                      <div className="text-xs text-slate-700 truncate mt-0.5">
                        {m.role} · {displayRateRub(m.hourlyRate)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-mono font-bold tabular-nums ${
                          m.loadPercent >= 90
                            ? 'text-red-600'
                            : m.loadPercent >= 80
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {m.loadPercent}%
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {formatNumberRu(st?.total ?? 0)} работ
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, m.loadPercent)}%` }}
                      className={`h-full ${
                        m.loadPercent >= 90
                          ? 'bg-red-500'
                          : m.loadPercent >= 80
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          {selectedPerson && (
            <>
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-blue-600" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        {selectedPerson.name}
                      </h3>
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      {selectedPerson.role} · Ставка {displayRateRub(selectedPerson.hourlyRate)} · Загрузка{' '}
                      <span className="font-mono font-semibold text-[#111]">
                        {selectedPerson.loadPercent}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-500">Назначено задач</div>
                    <div className="font-mono font-bold text-slate-900 text-base tabular-nums mt-0.5">
                      {formatNumberRu(selectedStats?.total ?? 0)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-500">Просрочено</div>
                    <div className="font-mono font-bold text-red-600 text-base tabular-nums mt-0.5">
                      {formatNumberRu(selectedStats?.overdue ?? 0)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-500">Завершено</div>
                    <div className="font-mono font-bold text-emerald-600 text-base tabular-nums mt-0.5">
                      {formatNumberRu(selectedStats?.completed ?? 0)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-700">Бюджет работ</div>
                    <div className="font-mono font-bold text-[#111] text-base tabular-nums mt-0.5">
                      {displayCompactRub(selectedStats?.budget ?? 0)}
                    </div>
                  </div>
                </div>

                {/* Search & Assign New Task directly */}
                <div className="relative pt-1">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        disabled={!permissions.canEditTeamAssignments}
                        title={
                          !permissions.canEditTeamAssignments
                            ? 'недоступно для вашей роли'
                            : undefined
                        }
                        value={assignQuery}
                        onFocus={() => {
                          if (permissions.canEditTeamAssignments) setShowAssignDropdown(true);
                        }}
                        onChange={(e) => {
                          setAssignQuery(e.target.value);
                          setShowAssignDropdown(true);
                        }}
                        placeholder="Привязать задачу к сотруднику (поиск по названию или WBS)..."
                        className="w-full pl-8 pr-7 py-1.5 text-xs bg-white disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed border border-slate-300 rounded focus:border-blue-500 outline-none"
                      />
                      {assignQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setAssignQuery('');
                            setShowAssignDropdown(false);
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {showAssignDropdown && (
                    <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-300 rounded-md shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Нажмите на работу, чтобы закрепить за «{selectedPerson.name.split(' ').slice(0, 2).join(' ')}»</span>
                        <button
                          type="button"
                          onClick={() => setShowAssignDropdown(false)}
                          className="text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Закрыть
                        </button>
                      </div>
                      {assignCandidates.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-slate-400">Подходящих задач не найдено</div>
                      ) : (
                        assignCandidates.map((cand) => (
                          <button
                            key={cand.uid}
                            type="button"
                            onClick={() => {
                              onUpdateTaskFields(cand.uid, { responsibleId: selectedPerson.id });
                              setAssignQuery('');
                              setShowAssignDropdown(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-blue-700 mr-1.5">{cand.path}</span>
                              <span className="text-slate-800">{cand.name}</span>
                            </div>
                            <span className="font-mono text-xs text-slate-700 shrink-0">
                              {displayCompactRub(cand.budget)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {selectedStats && selectedStats.sections.size > 0 && (
                  <div className="text-xs text-slate-600">
                    <span className="text-slate-500">Участки: </span>
                    {[...selectedStats.sections].slice(0, 6).join(' · ')}
                    {selectedStats.sections.size > 6
                      ? ` и ещё ${selectedStats.sections.size - 6}`
                      : ''}
                  </div>
                )}
              </div>

              <div className="overflow-auto max-h-[460px]">
                {personTasks.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    За сотрудником пока не закреплены задачи. Используйте поле поиска выше для привязки.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2 px-3">WBS</th>
                        <th className="py-2 px-3">Работа</th>
                        <th className="py-2 px-2">Сроки</th>
                        <th className="py-2 px-2 text-right">%</th>
                        <th className="py-2 px-2">Статус</th>
                        <th className="py-2 px-2.5 text-right">Бюджет</th>
                        <th className="py-2 px-2 w-10 text-center">Отв.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {personTasks.slice(0, 150).map((t) => {
                        const st = getTaskStatus(t);
                        return (
                          <tr key={t.uid} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onLocateOnGantt(t.uid)}
                                className="hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>{t.path}</span>
                                <ExternalLink className="w-3 h-3 opacity-50" />
                              </button>
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectTask(t.uid)}
                                className="text-left text-slate-800 hover:text-blue-600 line-clamp-1 cursor-pointer"
                              >
                                {t.name}
                              </button>
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                              {formatDateRu(t.start)} — {formatDateRu(t.finish)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums">
                              {t.progress}%
                            </td>
                            <td
                              className={`py-2 px-2 whitespace-nowrap ${
                                st === 'overdue'
                                  ? 'text-red-600 font-semibold'
                                  : st === 'completed'
                                    ? 'text-emerald-600'
                                    : 'text-slate-600'
                              }`}
                            >
                              {getTaskStatusLabel(st)}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-[#111] whitespace-nowrap tabular-nums">
                              {displayCompactRub(t.budget)}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={!permissions.canEditTeamAssignments}
                                onClick={() => onUpdateTaskFields(t.uid, { responsibleId: '' })}
                                title={
                                  permissions.canEditTeamAssignments
                                    ? 'Отвязать задачу от сотрудника'
                                    : 'недоступно для вашей роли'
                                }
                                className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {personTasks.length > 150 && (
                  <div className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-t border-slate-200">
                    Показаны первые 150 работ из {formatNumberRu(personTasks.length)}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Team Member Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Новый сотрудник команды</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1 font-medium">ФИО сотрудника</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Например: Петров Андрей Викторович"
                  className="w-full px-3 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Роль / должность</label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Ставка (₽/ч)</label>
                  <input
                    type="number"
                    min={500}
                    step={100}
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Базовая загрузка (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={newBaseLoad}
                    onChange={(e) => setNewBaseLoad(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={!newName.trim() || !newRole.trim()}
                onClick={() => {
                  const createdId = onAddTeamMember({
                    name: newName.trim(),
                    role: newRole.trim(),
                    hourlyRate: Math.max(0, Number(newRate) || 2000),
                    loadPercent: Math.max(0, Math.min(100, Number(newBaseLoad) || 0)),
                    baseLoadPercent: Math.max(0, Math.min(100, Number(newBaseLoad) || 0)),
                  });
                  setSelectedId(createdId);
                  setNewName('');
                  setShowAddModal(false);
                }}
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer"
              >
                Добавить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
