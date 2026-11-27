import { useEffect, useMemo, useState } from 'react';
import { Building2, ExternalLink, Link2, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { Contractor, Task } from '../types/project';
import {
  formatDateRu,
  formatNumberRu,
  getTaskStatus,
  getTaskStatusLabel,
} from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

interface ContractorsViewProps {
  contractors: Contractor[];
  tasks: Task[];
  taskMap: Map<number, Task>;
  initialContractorId?: string | null;
  onSelectTask: (uid: number) => void;
  onLocateOnGantt: (uid: number) => void;
  onAddContractor: (contractor: Omit<Contractor, 'id'>) => string;
  onUpdateTaskFields: (uid: number, patch: Partial<Task>) => void;
}

export function ContractorsView({
  contractors,
  tasks,
  taskMap,
  initialContractorId,
  onSelectTask,
  onLocateOnGantt,
  onAddContractor,
  onUpdateTaskFields,
}: ContractorsViewProps) {
  const { permissions } = useAuth();
  const { displayCompactRub } = useDisplayPreferences();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(
    initialContractorId || contractors[0]?.id || 'gen'
  );

  useEffect(() => {
    if (initialContractorId) {
      setSelectedId(initialContractorId);
      setSearch('');
    }
  }, [initialContractorId]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Специализированный субподрядчик');

  const [assignQuery, setAssignQuery] = useState('');
  const [showAssignDropdown, setShowAssignDropdown] = useState(false);

  const contractorStats = useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        overdue: number;
        completed: number;
        contractVolume: number;
        factAbsorbed: number;
        sections: Set<string>;
      }
    >();
    for (const c of contractors) {
      map.set(c.id, {
        count: 0,
        overdue: 0,
        completed: 0,
        contractVolume: 0,
        factAbsorbed: 0,
        sections: new Set(),
      });
    }
    for (const t of tasks) {
      if (t.summary) continue;
      const st = map.get(t.contractorId);
      if (!st) continue;
      st.count++;
      st.contractVolume += t.budget;
      st.factAbsorbed += t.fact;
      const status = getTaskStatus(t);
      if (status === 'overdue') st.overdue++;
      else if (status === 'completed') st.completed++;

      if (t.pid !== null) {
        const p = taskMap.get(t.pid);
        if (p) st.sections.add(p.name);
      }
    }
    return map;
  }, [contractors, tasks, taskMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contractors;
    return contractors.filter(
      (c) => c.name.toLowerCase().includes(q) || c.role.toLowerCase().includes(q)
    );
  }, [contractors, search]);

  const selected =
    contractors.find((c) => c.id === selectedId) || filtered[0] || contractors[0];
  const selectedStats = selected ? contractorStats.get(selected.id) : undefined;

  const contractorTasks = useMemo(() => {
    if (!selected) return [];
    return tasks.filter((t) => !t.summary && t.contractorId === selected.id);
  }, [tasks, selected]);

  const assignCandidates = useMemo(() => {
    const q = assignQuery.trim().toLowerCase();
    if (!selected) return [];
    const res: Task[] = [];
    for (const t of tasks) {
      if (t.summary || t.contractorId === selected.id) continue;
      if (!q || t.name.toLowerCase().includes(q) || t.path.toLowerCase().includes(q)) {
        res.push(t);
        if (res.length >= 25) break;
      }
    }
    return res;
  }, [tasks, assignQuery, selected]);

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="contractors" />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Подрядчики ({contractors.length})
              </h2>
              <button
                type="button"
                disabled={!permissions.canManageDirectories}
                title={!permissions.canManageDirectories ? 'недоступно для вашей роли' : undefined}
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить подрядчика</span>
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск компании или профиля работ..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Сбросить поиск"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {filtered.map((c) => {
              const st = contractorStats.get(c.id);
              const pct =
                st && st.contractVolume > 0
                  ? (st.factAbsorbed / st.contractVolume) * 100
                  : 0;
              const isSel = selected?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                    isSel ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111] truncate">
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-700 truncate mt-0.5">
                        {c.role}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-[#111] tabular-nums">
                        {displayCompactRub(st?.contractVolume ?? 0)}
                      </div>
                      <div className="text-xs font-mono text-slate-700 tabular-nums">
                        освоено {pct.toFixed(1).replace('.', ',')}% · {formatNumberRu(st?.count ?? 0)} работ
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, pct)}%` }}
                      className="h-full bg-blue-600"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          {selected && selectedStats && (
            <>
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        {selected.name}
                      </h3>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">{selected.role}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-700">Объём контракта</div>
                    <div className="font-mono font-bold text-[#111] text-base tabular-nums mt-0.5">
                      {displayCompactRub(selectedStats.contractVolume)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-700">Факт освоения</div>
                    <div className="font-mono font-bold text-blue-700 text-base tabular-nums mt-0.5">
                      {displayCompactRub(selectedStats.factAbsorbed)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-500">Всего работ</div>
                    <div className="font-mono font-bold text-slate-900 text-base tabular-nums mt-0.5">
                      {formatNumberRu(selectedStats.count)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5">
                    <div className="text-slate-500">Просрочено</div>
                    <div className="font-mono font-bold text-red-600 text-base tabular-nums mt-0.5">
                      {formatNumberRu(selectedStats.overdue)}
                    </div>
                  </div>
                </div>

                {/* Search & Assign Task */}
                <div className="relative pt-1">
                  <div className="relative">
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
                      placeholder="Привязать задачу к подрядчику (поиск по названию или WBS)..."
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

                  {showAssignDropdown && (
                    <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-300 rounded-md shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Нажмите на работу, чтобы передать подрядчику «{selected.name}»</span>
                        <button
                          type="button"
                          onClick={() => setShowAssignDropdown(false)}
                          className="text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Закрыть
                        </button>
                      </div>
                      {assignCandidates.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-slate-400">Задач не найдено</div>
                      ) : (
                        assignCandidates.map((cand) => (
                          <button
                            key={cand.uid}
                            type="button"
                            onClick={() => {
                              onUpdateTaskFields(cand.uid, { contractorId: selected.id });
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

                {selectedStats.sections.size > 0 && (
                  <div className="text-xs text-slate-600">
                    <span className="text-slate-500">Участки работ: </span>
                    {[...selectedStats.sections].slice(0, 6).join(' · ')}
                    {selectedStats.sections.size > 6
                      ? ` и ещё ${selectedStats.sections.size - 6}`
                      : ''}
                  </div>
                )}
              </div>

              <div className="overflow-auto max-h-[460px]">
                {contractorTasks.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    За подрядчиком пока не закреплены работы. Привяжите задачи через поиск выше.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2 px-3">WBS</th>
                        <th className="py-2 px-3">Наименование работы</th>
                        <th className="py-2 px-2">Сроки</th>
                        <th className="py-2 px-2 text-right">%</th>
                        <th className="py-2 px-2">Статус</th>
                        <th className="py-2 px-2.5 text-right">План / Факт</th>
                        <th className="py-2 px-2 w-10 text-center">Отв.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {contractorTasks.slice(0, 150).map((t) => {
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
                            <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap tabular-nums">
                              <span className="text-[#111]">{displayCompactRub(t.budget)}</span>
                              <span className="text-slate-500"> / </span>
                              <span className="text-blue-700">{displayCompactRub(t.fact)}</span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={!permissions.canEditTeamAssignments}
                                onClick={() => onUpdateTaskFields(t.uid, { contractorId: '' })}
                                title={
                                  permissions.canEditTeamAssignments
                                    ? 'Отвязать задачу от подрядчика'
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
                {contractorTasks.length > 150 && (
                  <div className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-t border-slate-200">
                    Показаны первые 150 работ из {formatNumberRu(contractorTasks.length)}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Contractor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Новая подрядная организация</h3>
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
                <label className="block text-slate-600 mb-1 font-medium">Название компании</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Например: ООО «МедСистем-Демо»"
                  className="w-full px-3 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Профиль / специализация</label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded"
                />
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
                  const createdId = onAddContractor({
                    name: newName.trim(),
                    role: newRole.trim(),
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
