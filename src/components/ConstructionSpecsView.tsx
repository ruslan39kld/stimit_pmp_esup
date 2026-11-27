import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  FileText,
  Package,
  Plus,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type { ConstructionSpecItem, DeliveryLogEntry, Task } from '../types/project';
import {
  REPORT_DATE,
  formatDateRu,
  formatNumberRu,
  getTaskHierarchyTrail,
} from '../utils/projectEngine';
import { DatePickerButton } from './DatePickerPopover';
import { MethodologyPanel } from './MethodologyPanel';

interface ConstructionSpecsViewProps {
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  taskMap: Map<number, Task>;
  onUpdateVolume: (
    specId: string,
    newCompletedVolume: number,
    newPlannedVolume?: number,
    deliveryDate?: string
  ) => void;
  onAddDelivery: (
    specId: string,
    date: string,
    quantity: number,
    note?: string
  ) => void;
  onDeleteDelivery: (deliveryId: string) => void;
  onLocateTaskOnGantt: (uid: number) => void;
  onSelectTaskForDrawer: (uid: number) => void;
}

const CATEGORIES: Array<'Все' | ConstructionSpecItem['category']> = [
  'Все',
  'Монолит',
  'Кладка',
  'Кровля',
  'Фасады и окна',
  'Отделка',
  'Инженерные сети',
];

function VolumeDraftInput({
  value,
  max,
  ariaLabel,
  onCommit,
  className,
  disabled,
  title,
}: {
  value: number;
  max?: number;
  ariaLabel: string;
  onCommit: (num: number) => void;
  className: string;
  disabled?: boolean;
  title?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const parseSafe = (raw: string) => {
    const cleaned = raw.replace(',', '.').trim();
    if (cleaned === '') return null;
    const parsed = Number(cleaned);
    if (Number.isNaN(parsed)) return null;
    const clamped = Math.max(
      0,
      max !== undefined ? Math.min(max, Math.round(parsed)) : Math.round(parsed)
    );
    return clamped;
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={() => {
        setFocused(false);
        if (draft.trim() === '') {
          setDraft('0');
          if (value !== 0) onCommit(0);
        } else {
          const clamped = parseSafe(draft);
          const nextVal = clamped !== null ? clamped : value;
          setDraft(String(nextVal));
          if (nextVal !== value) {
            onCommit(nextVal);
          }
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={`${className} disabled:opacity-60 disabled:bg-slate-100 disabled:cursor-not-allowed`}
    />
  );
}

export function ConstructionSpecsView({
  specs,
  deliveries,
  taskMap,
  onUpdateVolume,
  onAddDelivery,
  onDeleteDelivery,
  onLocateTaskOnGantt,
  onSelectTaskForDrawer,
}: ConstructionSpecsViewProps) {
  const { permissions } = useAuth();
  const { displayCompactRub } = useDisplayPreferences();
  const [category, setCategory] = useState<'Все' | ConstructionSpecItem['category']>('Все');
  const [rowDates, setRowDates] = useState<Record<string, string>>({});

  // Add Delivery Modal state
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [deliverySpecId, setDeliverySpecId] = useState<string>(specs[0]?.id || 'spec-3');
  const [deliveryDate, setDeliveryDate] = useState<string>(REPORT_DATE);
  const [deliveryQty, setDeliveryQty] = useState<string>('400');
  const [deliveryNote, setDeliveryNote] = useState<string>('');

  const filtered = useMemo(() => {
    if (category === 'Все') return specs;
    return specs.filter((s) => s.category === category);
  }, [specs, category]);

  const sortedDeliveries = useMemo(() => {
    return [...deliveries].sort((a, b) => b.date.localeCompare(a.date));
  }, [deliveries]);

  const selectedDeliverySpec = useMemo(
    () => specs.find((s) => s.id === deliverySpecId) ?? specs[0],
    [specs, deliverySpecId]
  );

  const openDeliveryModalFor = (specId?: string) => {
    const targetId = specId || specs.find((s) => s.materialName === 'Бетон В25')?.id || specs[0]?.id || '';
    setDeliverySpecId(targetId);
    setDeliveryDate(REPORT_DATE);
    setDeliveryQty('400');
    setDeliveryNote('');
    setShowDeliveryModal(true);
  };

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="specs" />

      {/* Top Bar: Categories + Add Delivery Button */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer whitespace-nowrap ${
                category === cat
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500 hidden md:inline">
            % готовности и факт ₽ считаются автоматически только от поставленного/выполненного объёма
          </span>
          <button
            type="button"
            disabled={!permissions.canEditSpecs}
            title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
            onClick={() => openDeliveryModalFor()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Добавить поставку</span>
          </button>
        </div>
      </div>

      {/* Materials & Volumes Registry (NO manual % input) */}
      <div className="grid grid-cols-1 gap-3">
        {filtered.map((spec) => {
          const linkedTask = taskMap.get(spec.linkedTaskUid);
          const trail = getTaskHierarchyTrail(linkedTask, taskMap);
          const pct = Math.min(
            100,
            Math.round((spec.completedVolume / Math.max(1, spec.plannedVolume)) * 100)
          );
          const rowDate = rowDates[spec.id] || REPORT_DATE;

          return (
            <div
              key={spec.id}
              data-spec-id={spec.id}
              className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 xl:grid-cols-12 gap-4 items-center"
            >
              {/* Left: Material Name, Linked Work & Hierarchy Block */}
              <div className="xl:col-span-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Package className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span className="font-medium text-slate-700">{spec.category}</span>
                  {linkedTask && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => onLocateTaskOnGantt(linkedTask.uid)}
                        className="text-blue-600 hover:underline inline-flex items-center gap-1 font-mono text-xs cursor-pointer"
                        title="Открыть связанную задачу на диаграмме Ганта"
                      >
                        <span>WBS {linkedTask.path} (на Гант)</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => onSelectTaskForDrawer(linkedTask.uid)}
                        className="text-slate-600 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
                        title="Открыть карточку задачи"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Карточка</span>
                      </button>
                    </>
                  )}
                </div>

                {/* Primary heading: Real Material Name */}
                <div className="text-[15px] font-semibold text-[#111]">
                  {spec.materialName}
                </div>

                {linkedTask ? (
                  <div className="text-xs text-slate-700 space-y-1">
                    <div>
                      <span className="text-slate-600">Работа: </span>
                      <span className="font-medium text-[#111]">{linkedTask.name}</span>
                    </div>
                    {trail.pathLabel && (
                      <div className="text-slate-700">
                        <span className="text-slate-600">Блок: </span>
                        <span>{trail.pathLabel}</span>
                      </div>
                    )}
                    <div className="font-mono text-xs text-[#111] tabular-nums pt-0.5">
                      Факт в Финансах: <strong className="text-blue-700">{displayCompactRub(linkedTask.fact)}</strong> из{' '}
                      {displayCompactRub(linkedTask.budget)}{' '}
                      <span className="text-slate-600">· расчётный %:</span>{' '}
                      <strong className="text-[#111]">{linkedTask.progress}%</strong>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">{spec.workName}</div>
                )}
              </div>

              {/* Center: Volume Input ONLY + Delivery Date Picker */}
              <div className="xl:col-span-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    Поставлено / выполнено:
                  </span>
                  <span
                    className="font-mono font-bold text-slate-900 tabular-nums"
                    title="Вычисляется автоматически из объёма (ручной ввод % отключён)"
                  >
                    {pct}% (авто)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <VolumeDraftInput
                    value={spec.completedVolume}
                    max={spec.plannedVolume}
                    ariaLabel={`Поставлено / выполнено (${spec.materialName})`}
                    disabled={!permissions.canEditSpecs}
                    title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
                    onCommit={(val) => onUpdateVolume(spec.id, val, undefined, rowDate)}
                    className="w-24 px-2.5 py-1.5 text-[13px] font-mono font-semibold border border-slate-300 rounded focus:border-blue-500 outline-none tabular-nums bg-white"
                  />
                  <span className="text-xs text-slate-500">из</span>
                  <VolumeDraftInput
                    value={spec.plannedVolume}
                    ariaLabel={`План объёма (${spec.materialName})`}
                    disabled={!permissions.canEditSpecs}
                    title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
                    onCommit={(newPlan) => {
                      const safePlan = Math.max(1, newPlan);
                      const clampedDone = Math.min(spec.completedVolume, safePlan);
                      onUpdateVolume(spec.id, clampedDone, safePlan, rowDate);
                    }}
                    className="w-24 px-2 py-1.5 text-[13px] font-mono text-slate-700 border border-slate-200 rounded focus:border-blue-500 outline-none tabular-nums bg-slate-50 focus:bg-white"
                  />
                  <span className="text-xs font-mono font-medium text-slate-600 whitespace-nowrap">
                    {spec.unit}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="w-36 shrink-0">
                    <DatePickerButton
                      value={rowDate}
                      disabled={!permissions.canEditSpecs}
                      title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
                      ariaLabel={`Дата поставки (${spec.materialName})`}
                      onChange={(iso) => {
                        if (iso) setRowDates((prev) => ({ ...prev, [spec.id]: iso }));
                      }}
                      className="py-1"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!permissions.canEditSpecs}
                    title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
                    onClick={() => openDeliveryModalFor(spec.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed border border-blue-200 rounded cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Поставка</span>
                  </button>
                </div>

                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full transition-all ${
                      pct === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                    }`}
                  />
                </div>
              </div>

              {/* Right: Companion Materials Breakdown */}
              <div className="xl:col-span-3 bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Позиции по материалу</span>
                </div>
                <div className="divide-y divide-slate-200/70">
                  {spec.materials.map((mat) => (
                    <div
                      key={mat.name}
                      className="py-1 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-700 truncate" title={mat.name}>
                        {mat.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 shrink-0 tabular-nums">
                        {formatNumberRu(mat.deliveredQty)} / {formatNumberRu(mat.plannedQty)}{' '}
                        {mat.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Delivery Log Table (Журнал поставок) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Журнал поставок материалов и фиксации объёмов ({sortedDeliveries.length})
              </h3>
              <p className="text-xs text-slate-500">
                Дата → Материал → Количество → Работа → Блок · Пересчитывает график и Финансы в текущей демо-сессии
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!permissions.canEditSpecs}
            title={!permissions.canEditSpecs ? 'недоступно для вашей роли' : undefined}
            onClick={() => openDeliveryModalFor()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Добавить поставку</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3 w-28">Дата</th>
                <th className="py-2.5 px-3">Материал</th>
                <th className="py-2.5 px-3 text-right w-36">Количество</th>
                <th className="py-2.5 px-3">Работа (название)</th>
                <th className="py-2.5 px-3">Блок</th>
                <th className="py-2.5 px-3 w-12 text-center">Уд.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {sortedDeliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                    Записей о поставках пока нет — нажмите «+ Добавить поставку»
                  </td>
                </tr>
              ) : (
                sortedDeliveries.map((entry) => {
                  const task = taskMap.get(entry.linkedTaskUid);
                  const trail = getTaskHierarchyTrail(task, taskMap);
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatDateRu(entry.date)}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{entry.materialName}</div>
                        {entry.note && (
                          <div className="text-[11px] text-slate-500">{entry.note}</div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                        +{formatNumberRu(entry.quantity)} {entry.unit}
                      </td>
                      <td className="py-2 px-3">
                        {task ? (
                          <button
                            type="button"
                            onClick={() => onSelectTaskForDrawer(task.uid)}
                            className="text-left text-slate-800 hover:text-blue-600 cursor-pointer"
                          >
                            <span className="font-mono text-xs text-slate-500 mr-1.5">
                              {task.path}
                            </span>
                            <span>{task.name}</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">UID {entry.linkedTaskUid}</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        {trail.pathLabel || '—'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          disabled={!permissions.canEditSpecs}
                          onClick={() => onDeleteDelivery(entry.id)}
                          title={
                            permissions.canEditSpecs
                              ? 'Удалить запись поставки и пересчитать объём'
                              : 'недоступно для вашей роли'
                          }
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Delivery Modal */}
      {showDeliveryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const qty = Math.max(0, Math.round(Number(deliveryQty.replace(',', '.')) || 0));
              if (!selectedDeliverySpec || qty <= 0) return;
              onAddDelivery(
                selectedDeliverySpec.id,
                deliveryDate || REPORT_DATE,
                qty,
                deliveryNote.trim() || undefined
              );
              setShowDeliveryModal(false);
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Добавить поставку материала / объём
              </h3>
              <button
                type="button"
                onClick={() => setShowDeliveryModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Материал
                </label>
                <select
                  value={deliverySpecId}
                  onChange={(e) => setDeliverySpecId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded focus:border-blue-500 outline-none"
                >
                  {specs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.materialName} ({s.completedVolume}/{s.plannedVolume} {s.unit})
                    </option>
                  ))}
                </select>
              </div>

              {selectedDeliverySpec && (() => {
                const lt = taskMap.get(selectedDeliverySpec.linkedTaskUid);
                const tr = getTaskHierarchyTrail(lt, taskMap);
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] text-slate-600 space-y-0.5">
                    <div>
                      <span className="text-slate-400">Работа: </span>
                      <strong className="text-slate-800">{lt?.name || selectedDeliverySpec.workName}</strong>
                    </div>
                    {tr.pathLabel && (
                      <div>
                        <span className="text-slate-400">Блок: </span>
                        <span>{tr.pathLabel}</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Дата поставки
                  </label>
                  <DatePickerButton
                    value={deliveryDate}
                    ariaLabel="Дата поставки материала"
                    onChange={(iso) => setDeliveryDate(iso || REPORT_DATE)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Количество ({selectedDeliverySpec?.unit || 'ед.'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={deliveryQty}
                    onChange={(e) => setDeliveryQty(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Примечание / накладная (необязательно)
                </label>
                <input
                  type="text"
                  placeholder="Например: ТТН №001-ДЕМО от РБУ..."
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDeliveryModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
              >
                Записать поставку
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
