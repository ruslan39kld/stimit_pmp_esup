import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { RiskArea, RiskItem, RiskStatus, Task, TeamMember } from '../types/project';
import { MethodologyPanel } from './MethodologyPanel';
import { SearchableSelect } from './SearchableSelect';

interface RisksViewProps {
  risks: RiskItem[];
  team: TeamMember[];
  tasks: Task[];
  taskMap: Map<number, Task>;
  initialRiskId?: string | null;
  initialRiskCell?: { p: number; i: number } | null;
  onUpdateRisk: (updated: RiskItem) => void;
  onAddRisk: (created: RiskItem) => void;
  onDeleteRisk: (riskId: string) => void;
  onLocateTask: (uid: number) => void;
}

const AREAS: RiskArea[] = [
  'Сроки и график',
  'Геотехника и конструктив',
  'Инженерные системы',
  'Оборудование и поставки',
  'Бюджет и смета',
  'Документация и ГГЭ',
  'Подрядчики и ресурсы',
  'Безопасность и регуляторика',
];

const STATUSES: RiskStatus[] = ['Открыт', 'В работе', 'Мониторинг', 'Минимизирован'];

export function RisksView({
  risks,
  team,
  tasks,
  taskMap,
  initialRiskId,
  initialRiskCell,
  onUpdateRisk,
  onAddRisk,
  onDeleteRisk,
  onLocateTask,
}: RisksViewProps) {
  const { permissions } = useAuth();
  const canEdit = permissions.canEditRisks;
  const [search, setSearch] = useState('');
  const [selectedCell, setSelectedCell] = useState<{ p: number; i: number } | null>(
    initialRiskCell || null
  );
  const [editingRisk, setEditingRisk] = useState<RiskItem | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);

  const teamMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);
  const taskSelectOptions = useMemo(
    () => [
      { value: '', label: 'Без привязки к задаче', sublabel: '' },
      ...tasks.slice(0, 600).map((t) => ({
        value: String(t.uid),
        label: `${t.path} ${t.name}`,
        sublabel: t.summary ? 'Раздел' : 'Работа',
      })),
    ],
    [tasks]
  );

  useEffect(() => {
    if (initialRiskId) {
      const found = risks.find((r) => r.id === initialRiskId);
      if (found) {
        setCreatingNew(false);
        setEditingRisk({ ...found });
      }
    }
  }, [initialRiskId, risks]);

  useEffect(() => {
    if (initialRiskCell !== undefined) {
      setSelectedCell(initialRiskCell);
    }
  }, [initialRiskCell]);

  const filteredRisks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks
      .filter((r) => {
        if (selectedCell && (r.probability !== selectedCell.p || r.impact !== selectedCell.i)) {
          return false;
        }
        if (
          q &&
          !r.title.toLowerCase().includes(q) &&
          !r.id.toLowerCase().includes(q) &&
          !r.area.toLowerCase().includes(q) &&
          !r.description.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.probability * b.impact - a.probability * a.impact);
  }, [risks, search, selectedCell]);

  const getCellColor = (p: number, i: number) => {
    const score = p * i;
    if (score >= 15) return 'bg-red-50 border-red-200 hover:bg-red-100';
    if (score >= 8) return 'bg-amber-50 border-amber-200 hover:bg-amber-100';
    return 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100';
  };

  const getSeverityLabel = (score: number) => {
    if (score >= 15) return { text: 'Высокий (Красная)', cls: 'text-red-600 font-semibold' };
    if (score >= 8) return { text: 'Средний (Жёлтая)', cls: 'text-amber-600 font-semibold' };
    return { text: 'Низкий (Зелёная)', cls: 'text-emerald-600 font-medium' };
  };

  const openNewRiskModal = () => {
    let maxNum = risks.length;
    for (const r of risks) {
      const n = Number(r.id.replace('R-', ''));
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
    setCreatingNew(true);
    setEditingRisk({
      id: `R-${String(maxNum + 1).padStart(2, '0')}`,
      title: '',
      description: '',
      area: 'Сроки и график',
      status: 'Открыт',
      probability: 3,
      impact: 3,
      responsePlan: '',
      triggers: '',
      ownerId: team[0]?.id || 'pm',
    });
  };

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="risks" />

      {/* Top Row: 5x5 Matrix + Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Матрица рисков 5×5 (Вероятность × Влияние)
              </h2>
              <p className="text-xs text-slate-500">
                Положение точки риска меняется при обновлении вероятности и влияния; клик по ячейке фильтрует реестр
              </p>
            </div>
            {selectedCell && (
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
              >
                Сбросить ({selectedCell.p}×{selectedCell.i})
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[440px]">
              <div className="flex items-stretch">
                <div className="w-7 flex items-center justify-center text-[11px] font-semibold text-slate-500 -rotate-90 shrink-0">
                  Вероятность
                </div>
                <div className="flex-1 space-y-1">
                  {[5, 4, 3, 2, 1].map((p) => (
                    <div key={p} className="grid grid-cols-6 gap-1 items-stretch">
                      <div className="flex items-center justify-center text-xs font-mono font-semibold text-slate-500">
                        {p}
                      </div>
                      {[1, 2, 3, 4, 5].map((i) => {
                        const cellRisks = risks.filter(
                          (r) => r.probability === p && r.impact === i
                        );
                        const isSel = selectedCell?.p === p && selectedCell?.i === i;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setSelectedCell(isSel ? null : { p, i })}
                            className={`min-h-[44px] p-1 border rounded text-left transition-all cursor-pointer flex flex-col justify-between ${getCellColor(
                              p,
                              i
                            )} ${isSel ? 'ring-2 ring-blue-600' : ''}`}
                          >
                            <span className="text-[10px] font-mono text-slate-400 leading-none">
                              {p * i}
                            </span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {cellRisks.map((cr) => (
                                <span
                                  key={cr.id}
                                  className="text-[10px] font-mono font-bold text-slate-800 bg-white/90 px-1 rounded"
                                >
                                  {cr.id}
                                </span>
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <div className="grid grid-cols-6 gap-1 pt-1">
                    <div />
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="text-center text-xs font-mono font-semibold text-slate-500">
                        {i}
                      </div>
                    ))}
                  </div>
                  <div className="text-center text-[11px] font-semibold text-slate-500 pl-10">
                    Влияние на сроки / бюджет / качество
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Профиль рисков проекта ({risks.length})
              </h3>
              <button
                type="button"
                disabled={!canEdit}
                title={!canEdit ? 'недоступно для вашей роли' : undefined}
                onClick={openNewRiskModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить риск</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-red-50 border border-red-200 rounded">
                <div className="text-xs text-red-700">Красная зона (≥15)</div>
                <div className="text-2xl font-bold font-mono text-red-700 mt-1 tabular-nums">
                  {risks.filter((r) => r.probability * r.impact >= 15).length}
                </div>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded">
                <div className="text-xs text-amber-700">Жёлтая зона (8–14)</div>
                <div className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                  {
                    risks.filter(
                      (r) => r.probability * r.impact >= 8 && r.probability * r.impact < 15
                    ).length
                  }
                </div>
              </div>
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
                <div className="text-xs text-emerald-700">Зелёная зона (&lt;8)</div>
                <div className="text-2xl font-bold font-mono text-emerald-700 mt-1 tabular-nums">
                  {risks.filter((r) => r.probability * r.impact < 8).length}
                </div>
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по ID, названию, области или описанию риска..."
              className="w-full pl-8 pr-7 py-2 text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Очистить поиск"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Risk Register Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3 w-16">ID</th>
                <th className="py-2.5 px-3 w-24">Статус</th>
                <th className="py-2.5 px-3 w-20 text-center">P × I</th>
                <th className="py-2.5 px-3 w-36">Уровень</th>
                <th className="py-2.5 px-3 min-w-[240px]">Риск и область</th>
                <th className="py-2.5 px-3 min-w-[230px]">План реагирования</th>
                <th className="py-2.5 px-3 min-w-[200px]">Триггеры</th>
                <th className="py-2.5 px-3 w-40">Владелец</th>
                <th className="py-2.5 px-2 w-10 text-center">Уд.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRisks.map((r) => {
                const score = r.probability * r.impact;
                const sev = getSeverityLabel(score);
                const owner = teamMap.get(r.ownerId);
                return (
                  <tr
                    key={r.id}
                    onClick={() => {
                      setCreatingNew(false);
                      setEditingRisk({ ...r });
                    }}
                    className="hover:bg-slate-50 cursor-pointer align-top"
                  >
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">{r.id}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">{r.status}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900 tabular-nums">
                      {r.probability}×{r.impact}={score}
                    </td>
                    <td className={`py-2.5 px-3 whitespace-nowrap ${sev.cls}`}>{sev.text}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{r.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {r.area} · {r.description}
                      </div>
                      {r.linkedTaskUid !== undefined && taskMap.has(r.linkedTaskUid) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLocateTask(r.linkedTaskUid!);
                          }}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                        >
                          <span>
                            Задача: {taskMap.get(r.linkedTaskUid)!.path}{' '}
                            {taskMap.get(r.linkedTaskUid)!.name} (на Гант)
                          </span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 leading-relaxed">{r.responsePlan}</td>
                    <td className="py-2.5 px-3 text-slate-600 leading-relaxed">{r.triggers}</td>
                    <td className="py-2.5 px-3 text-slate-800">
                      <div className="font-medium">
                        {owner ? owner.name.split(' ').slice(0, 2).join(' ') : '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">{owner?.role}</div>
                    </td>
                    <td className="py-2.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onDeleteRisk(r.id)}
                        title={canEdit ? 'Удалить риск' : 'недоступно для вашей роли'}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit / Create Risk Modal */}
      {editingRisk && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {creatingNew ? `Новый риск (${editingRisk.id})` : `Карточка риска ${editingRisk.id}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRisk(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Название риска</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingRisk.title}
                  onChange={(e) => setEditingRisk({ ...editingRisk, title: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Вероятность (1–5)</label>
                  <select
                    disabled={!canEdit}
                    value={editingRisk.probability}
                    onChange={(e) =>
                      setEditingRisk({
                        ...editingRisk,
                        probability: Number(e.target.value) as RiskItem['probability'],
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-100"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Влияние (1–5)</label>
                  <select
                    disabled={!canEdit}
                    value={editingRisk.impact}
                    onChange={(e) =>
                      setEditingRisk({
                        ...editingRisk,
                        impact: Number(e.target.value) as RiskItem['impact'],
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-100"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Статус</label>
                  <select
                    disabled={!canEdit}
                    value={editingRisk.status}
                    onChange={(e) =>
                      setEditingRisk({
                        ...editingRisk,
                        status: e.target.value as RiskStatus,
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Владелец</label>
                  <select
                    disabled={!canEdit}
                    value={editingRisk.ownerId}
                    onChange={(e) => setEditingRisk({ ...editingRisk, ownerId: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                  >
                    {team.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name.split(' ').slice(0, 2).join(' ')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-medium">Область</label>
                <select
                  disabled={!canEdit}
                  value={editingRisk.area}
                  onChange={(e) =>
                    setEditingRisk({ ...editingRisk, area: e.target.value as RiskArea })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                >
                  {AREAS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-medium">Описание риска</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={editingRisk.description}
                  onChange={(e) => setEditingRisk({ ...editingRisk, description: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-medium">План реагирования</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={editingRisk.responsePlan}
                  onChange={(e) => setEditingRisk({ ...editingRisk, responsePlan: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-medium">Триггеры</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingRisk.triggers}
                  onChange={(e) => setEditingRisk({ ...editingRisk, triggers: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded disabled:bg-slate-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-600 font-medium">Связанная работа в графике</label>
                  {editingRisk.linkedTaskUid !== undefined && taskMap.has(editingRisk.linkedTaskUid) && (
                    <button
                      type="button"
                      onClick={() => {
                        const uid = editingRisk.linkedTaskUid!;
                        setEditingRisk(null);
                        onLocateTask(uid);
                      }}
                      className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Показать на Ганте</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <SearchableSelect
                  disabled={!canEdit}
                  disabledTitle="недоступно для вашей роли"
                  value={editingRisk.linkedTaskUid !== undefined ? String(editingRisk.linkedTaskUid) : ''}
                  options={taskSelectOptions}
                  onChange={(val) =>
                    setEditingRisk({
                      ...editingRisk,
                      linkedTaskUid: val ? Number(val) : undefined,
                    })
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {!creatingNew ? (
                <button
                  type="button"
                  disabled={!canEdit}
                  title={!canEdit ? 'недоступно для вашей роли' : undefined}
                  onClick={() => {
                    onDeleteRisk(editingRisk.id);
                    setEditingRisk(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed border border-red-200 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Удалить риск</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                {!canEdit && (
                  <span className="text-[11px] text-amber-700 font-medium">
                    Только просмотр — недоступно для вашей роли
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setEditingRisk(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {canEdit ? 'Отмена' : 'Закрыть'}
                </button>
                <button
                  type="button"
                  disabled={!canEdit || !editingRisk.title.trim()}
                  title={!canEdit ? 'недоступно для вашей роли' : undefined}
                  onClick={() => {
                    if (creatingNew) onAddRisk(editingRisk);
                    else onUpdateRisk(editingRisk);
                    setEditingRisk(null);
                  }}
                  className="px-4 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
