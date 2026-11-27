import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  CloudSnow,
  HardHat,
  Minus,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_FOREMAN_SITES,
  buildWorkRowFromTask,
} from '../data/dailyReportsSeed';
import type {
  ConstructionSpecItem,
  Contractor,
  DailyReportDraft,
  DailyReportWorkRow,
  Task,
  WeatherPrecipitation,
} from '../types/project';
import { formatDateRu, formatNumberRu } from '../utils/projectEngine';

interface ForemanDailyReportViewProps {
  projectName: string;
  foremanName: string;
  tasks: Task[];
  taskMap: Map<number, Task>;
  specs: ConstructionSpecItem[];
  contractors: Contractor[];
  draft: DailyReportDraft;
  lastSubmittedNotice: string | null;
  onChangeDraft: (updater: (prev: DailyReportDraft) => DailyReportDraft) => void;
  onResetDraft: () => void;
  onSubmitReport: (resolvedDraft: DailyReportDraft) => void;
  onOpenJournal: () => void;
}

const PRECIPITATION_OPTIONS: WeatherPrecipitation[] = [
  'Без осадков',
  'Небольшой снег',
  'Снегопад',
  'Дождь',
  'Сильный ветер',
];

export function ForemanDailyReportView({
  projectName,
  foremanName,
  tasks,
  taskMap,
  specs,
  contractors,
  draft,
  lastSubmittedNotice,
  onChangeDraft,
  onResetDraft,
  onSubmitReport,
  onOpenJournal,
}: ForemanDailyReportViewProps) {
  const [newEquipName, setNewEquipName] = useState('');
  const [newEquipCount, setNewEquipCount] = useState(1);
  const [newSubName, setNewSubName] = useState('');
  const [showTaskPicker, setShowTaskPicker] = useState(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [customSiteMode, setCustomSiteMode] = useState(
    !DEFAULT_FOREMAN_SITES.includes(draft.siteName)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const specByTaskUid = useMemo(() => {
    const map = new Map<number, ConstructionSpecItem>();
    for (const sp of specs) map.set(sp.linkedTaskUid, sp);
    return map;
  }, [specs]);

  // Always derive live completedBefore from current specs/tasks so numbers never go stale
  const resolvedWorks: DailyReportWorkRow[] = useMemo(() => {
    return draft.works.map((row) => {
      const liveSpec =
        (row.specId ? specs.find((s) => s.id === row.specId) : undefined) ??
        specByTaskUid.get(row.taskUid);
      const liveTask = taskMap.get(row.taskUid);
      const totalVolume = liveSpec ? liveSpec.plannedVolume : row.totalVolume;
      const completedBefore = liveSpec
        ? liveSpec.completedVolume
        : liveTask
          ? Math.round((totalVolume * Math.max(0, Math.min(100, liveTask.progress))) / 100)
          : row.completedBefore;

      return {
        ...row,
        specId: liveSpec?.id ?? row.specId,
        unit: liveSpec?.unit ?? row.unit,
        totalVolume,
        completedBefore,
      };
    });
  }, [draft.works, specs, specByTaskUid, taskMap]);

  const totalPeople =
    draft.headcount.itr + draft.headcount.workers + draft.headcount.drivers;
  const totalEquipmentUnits = draft.equipment.reduce(
    (s, e) => s + Math.max(0, e.count),
    0
  );
  const filledWorkCount = resolvedWorks.filter((w) => w.dailyVolume > 0).length;

  const pickerCandidates = useMemo(() => {
    const existingUids = new Set(resolvedWorks.map((w) => w.taskUid));
    const q = taskSearch.trim().toLowerCase();
    const list = tasks.filter(
      (t) =>
        !t.summary &&
        !t.milestone &&
        !existingUids.has(t.uid) &&
        (q.length === 0 ||
          t.name.toLowerCase().includes(q) ||
          t.path.toLowerCase().includes(q))
    );
    return list.slice(0, 40);
  }, [tasks, resolvedWorks, taskSearch]);

  const updateHeadcount = (
    key: keyof DailyReportDraft['headcount'],
    nextVal: number
  ) => {
    const min = key === 'shifts' ? 1 : 0;
    const clamped = Math.max(min, Math.min(999, Math.round(nextVal)));
    onChangeDraft((prev) => ({
      ...prev,
      headcount: { ...prev.headcount, [key]: clamped },
    }));
  };

  const handleAddEquipment = () => {
    const trimmed = newEquipName.trim();
    if (!trimmed) return;
    onChangeDraft((prev) => ({
      ...prev,
      equipment: [
        ...prev.equipment,
        {
          id: `eq-${Date.now().toString(36)}`,
          name: trimmed,
          count: Math.max(1, newEquipCount),
        },
      ],
    }));
    setNewEquipName('');
    setNewEquipCount(1);
  };

  const handleToggleSubcontractor = (name: string) => {
    onChangeDraft((prev) => {
      const exists = prev.subcontractors.includes(name);
      return {
        ...prev,
        subcontractors: exists
          ? prev.subcontractors.filter((s) => s !== name)
          : [...prev.subcontractors, name],
      };
    });
  };

  const handleAddCustomSub = () => {
    const trimmed = newSubName.trim();
    if (!trimmed) return;
    onChangeDraft((prev) => ({
      ...prev,
      subcontractors: prev.subcontractors.includes(trimmed)
        ? prev.subcontractors
        : [...prev.subcontractors, trimmed],
    }));
    setNewSubName('');
  };

  const handleWorkDailyChange = (taskUid: number, rawValue: string) => {
    setValidationError(null);
    const parsed = rawValue === '' ? 0 : Number(rawValue.replace(',', '.'));
    const safeVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    onChangeDraft((prev) => ({
      ...prev,
      works: prev.works.map((w) =>
        w.taskUid === taskUid ? { ...w, dailyVolume: safeVal } : w
      ),
    }));
  };

  const handleAddWorkFromTask = (task: Task) => {
    const newRow = buildWorkRowFromTask(task, taskMap, specs);
    onChangeDraft((prev) => ({
      ...prev,
      works: [...prev.works, newRow],
    }));
    setShowTaskPicker(false);
    setTaskSearch('');
  };

  const handleRemoveWorkRow = (taskUid: number) => {
    onChangeDraft((prev) => ({
      ...prev,
      works: prev.works.filter((w) => w.taskUid !== taskUid),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.siteName.trim()) {
      setValidationError('Укажите участок строительства.');
      return;
    }
    if (resolvedWorks.length === 0) {
      setValidationError('Добавьте хотя бы одну работу в таблицу выполнения.');
      return;
    }
    setValidationError(null);
    onSubmitReport({
      ...draft,
      works: resolvedWorks,
    });
  };

  const availableContractors = useMemo(() => {
    const baseNames = contractors.map((c) => c.name);
    for (const s of draft.subcontractors) {
      if (!baseNames.includes(s)) baseNames.push(s);
    }
    return baseNames;
  }, [contractors, draft.subcontractors]);

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-[1440px] mx-auto pb-8">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
            <HardHat className="w-4 h-4" />
            <span>Полевой экран прораба · {projectName}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#111] tracking-tight">
            Ежедневный отчёт за {formatDateRu(draft.date)}
          </h1>
          <p className="text-sm text-slate-700">
            Ответственный: <strong className="text-[#111]">{foremanName}</strong> · данные сразу обновляют график, Стройспецифику и Накопительную ведомость
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenJournal}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#111] bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <ScrollText className="w-4 h-4 text-blue-600" />
            <span>Журнал отчётов</span>
          </button>
          <button
            type="button"
            onClick={onResetDraft}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#111] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-slate-600" />
            <span>Сбросить форму</span>
          </button>
        </div>
      </div>

      {/* Confirmation / Validation Notices */}
      {lastSubmittedNotice && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-950">
          <div className="flex items-center gap-2.5 font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>{lastSubmittedNotice}</span>
          </div>
          <button
            type="button"
            onClick={onOpenJournal}
            className="min-h-[40px] px-3.5 py-1.5 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md cursor-pointer"
          >
            Открыть журнал
          </button>
        </div>
      )}

      {validationError && (
        <div className="bg-red-50 border border-red-300 rounded-lg px-4 py-3 text-sm font-semibold text-red-800">
          {validationError}
        </div>
      )}

      {/* Date & Site Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-4 space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>Дата отчёта</span>
          </label>
          <input
            type="date"
            value={draft.date}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, date: e.target.value || prev.date }))
            }
            className="w-full min-h-[44px] px-3 text-base font-mono font-semibold text-[#111] bg-slate-50 border border-slate-300 rounded-lg focus:border-blue-600 focus:bg-white outline-none"
          />
        </div>

        <div className="md:col-span-8 space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              <span>Мои участки</span>
            </label>
            <button
              type="button"
              onClick={() => setCustomSiteMode((v) => !v)}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              {customSiteMode ? 'Выбрать из списка' : 'Ввести свой участок'}
            </button>
          </div>
          {customSiteMode ? (
            <input
              type="text"
              value={draft.siteName}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, siteName: e.target.value }))
              }
              placeholder="Название участка или корпуса..."
              className="w-full min-h-[44px] px-3 text-base font-semibold text-[#111] bg-white border border-slate-300 rounded-lg focus:border-blue-600 outline-none"
            />
          ) : (
            <select
              value={draft.siteName}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, siteName: e.target.value }))
              }
              className="w-full min-h-[44px] px-3 text-base font-semibold text-[#111] bg-slate-50 border border-slate-300 rounded-lg focus:border-blue-600 focus:bg-white outline-none cursor-pointer"
            >
              {DEFAULT_FOREMAN_SITES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* 4 Field Condition Blocks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Weather */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111] flex items-center gap-2">
              <CloudSnow className="w-4 h-4 text-blue-600" />
              <span>1. Погода на площадке</span>
            </h2>
            <span className="text-sm font-mono font-bold text-[#111] tabular-nums">
              {draft.weather.tempDay > 0 ? `+${draft.weather.tempDay}` : draft.weather.tempDay}° /{' '}
              {draft.weather.tempNight > 0 ? `+${draft.weather.tempNight}` : draft.weather.tempNight}°
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Температура днём (°C)</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: { ...prev.weather, tempDay: prev.weather.tempDay - 1 },
                    }))
                  }
                  className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  aria-label="Уменьшить температуру днём"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  value={draft.weather.tempDay}
                  onChange={(e) =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: {
                        ...prev.weather,
                        tempDay: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full min-h-[44px] text-center font-mono text-base font-bold text-[#111] bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: { ...prev.weather, tempDay: prev.weather.tempDay + 1 },
                    }))
                  }
                  className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  aria-label="Увеличить температуру днём"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Температура ночью (°C)</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: { ...prev.weather, tempNight: prev.weather.tempNight - 1 },
                    }))
                  }
                  className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  aria-label="Уменьшить температуру ночью"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  value={draft.weather.tempNight}
                  onChange={(e) =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: {
                        ...prev.weather,
                        tempNight: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full min-h-[44px] text-center font-mono text-base font-bold text-[#111] bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      weather: { ...prev.weather, tempNight: prev.weather.tempNight + 1 },
                    }))
                  }
                  className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  aria-label="Увеличить температуру ночью"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">Осадки и ветер</div>
            <div className="flex flex-wrap gap-2">
              {PRECIPITATION_OPTIONS.map((opt) => {
                const active = draft.weather.precipitation === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        weather: { ...prev.weather, precipitation: opt },
                      }))
                    }
                    className={`min-h-[44px] px-3 py-1.5 text-sm font-semibold rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 border-slate-300 text-[#111] hover:bg-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Headcount & Shifts */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111] flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>2. Люди и смены на площадке</span>
            </h2>
            <span className="text-sm font-mono font-bold text-blue-700 tabular-nums">
              Всего: {totalPeople} чел. · {draft.headcount.shifts} см.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { key: 'itr' as const, label: 'ИТР и мастера' },
                { key: 'workers' as const, label: 'Рабочие (бригады)' },
                { key: 'drivers' as const, label: 'Водители / крановщики' },
                { key: 'shifts' as const, label: 'Количество смен' },
              ] as const
            ).map((field) => (
              <div
                key={field.key}
                className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
              >
                <div className="text-xs font-semibold text-slate-700">{field.label}</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateHeadcount(field.key, draft.headcount[field.key] - 1)
                    }
                    className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={`Уменьшить ${field.label}`}
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={field.key === 'shifts' ? 1 : 0}
                    value={draft.headcount[field.key]}
                    onChange={(e) =>
                      updateHeadcount(field.key, Number(e.target.value) || 0)
                    }
                    className="w-full min-h-[44px] text-center font-mono text-base font-bold text-[#111] bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateHeadcount(field.key, draft.headcount[field.key] + 1)
                    }
                    className="min-w-[44px] min-h-[44px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={`Увеличить ${field.label}`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Equipment */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111] flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600" />
              <span>3. Техника на участке</span>
            </h2>
            <span className="text-sm font-mono font-bold text-[#111] tabular-nums">
              {totalEquipmentUnits} ед.
            </span>
          </div>

          <div className="space-y-2">
            {draft.equipment.map((eq) => (
              <div
                key={eq.id}
                className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
              >
                <span className="text-sm font-semibold text-[#111] truncate flex-1">
                  {eq.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        equipment: prev.equipment.map((x) =>
                          x.id === eq.id ? { ...x, count: Math.max(1, x.count - 1) } : x
                        ),
                      }))
                    }
                    className="min-w-[40px] min-h-[40px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center font-mono text-sm font-bold text-[#111]">
                    {eq.count} ед.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        equipment: prev.equipment.map((x) =>
                          x.id === eq.id ? { ...x, count: x.count + 1 } : x
                        ),
                      }))
                    }
                    className="min-w-[40px] min-h-[40px] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        equipment: prev.equipment.filter((x) => x.id !== eq.id),
                      }))
                    }
                    className="min-w-[40px] min-h-[40px] text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg flex items-center justify-center cursor-pointer"
                    title="Убрать технику"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
            <input
              type="text"
              value={newEquipName}
              onChange={(e) => setNewEquipName(e.target.value)}
              placeholder="Добавить технику (например, Манипулятор)..."
              className="flex-1 min-h-[44px] px-3 text-sm text-[#111] bg-white border border-slate-300 rounded-lg focus:border-blue-600 outline-none"
            />
            <input
              type="number"
              min={1}
              value={newEquipCount}
              onChange={(e) => setNewEquipCount(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 min-h-[44px] px-2 text-center font-mono text-sm font-bold text-[#111] bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={handleAddEquipment}
              className="min-h-[44px] px-4 text-sm font-semibold bg-slate-900 hover:bg-blue-600 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить</span>
            </button>
          </div>
        </section>

        {/* 4. Subcontractors */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>4. Субподрядчики на площадке</span>
            </h2>
            <span className="text-sm font-mono font-bold text-[#111] tabular-nums">
              Выбрано: {draft.subcontractors.length}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto pr-1">
            {availableContractors.map((name) => {
              const selected = draft.subcontractors.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => handleToggleSubcontractor(name)}
                  className={`min-h-[44px] px-3 py-1.5 text-sm font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-blue-50 border-blue-600 text-blue-900'
                      : 'bg-slate-50 border-slate-200 text-[#111] hover:bg-slate-100'
                  }`}
                >
                  {selected ? '✓ ' : ''}
                  {name}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              placeholder="Добавить подрядчика вручную..."
              className="flex-1 min-h-[44px] px-3 text-sm text-[#111] bg-white border border-slate-300 rounded-lg focus:border-blue-600 outline-none"
            />
            <button
              type="button"
              onClick={handleAddCustomSub}
              className="min-h-[44px] px-4 text-sm font-semibold bg-slate-900 hover:bg-blue-600 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить</span>
            </button>
          </div>
        </section>
      </div>

      {/* 5. Execution Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111]">
              5. Выполнение работ на участке ({resolvedWorks.length})
            </h2>
            <p className="text-xs text-slate-700 mt-0.5">
              Введите физический объём за день — накопительный итог, % готовности, график Ганта и смета пересчитаются автоматически
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold text-slate-700">
              Заполнено позиций: {filledWorkCount}
            </span>
            <button
              type="button"
              onClick={() => setShowTaskPicker((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить работу из графика</span>
            </button>
          </div>
        </div>

        {/* Optional Task Picker Drawer */}
        {showTaskPicker && (
          <div className="p-4 bg-blue-50/60 border-b border-blue-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1 max-w-lg">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="Поиск работы по названию или WBS (например: монолит, кладка, фасад)..."
                  className="w-full min-h-[44px] pl-9 pr-3 text-sm text-[#111] bg-white border border-slate-300 rounded-lg focus:border-blue-600 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowTaskPicker(false)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center bg-white border border-slate-300 rounded-lg text-slate-700 hover:text-[#111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
              {pickerCandidates.length === 0 ? (
                <div className="p-4 text-sm text-slate-600 text-center">
                  Подходящие работы не найдены.
                </div>
              ) : (
                pickerCandidates.map((t) => {
                  const sp = specByTaskUid.get(t.uid);
                  return (
                    <button
                      key={t.uid}
                      type="button"
                      onClick={() => handleAddWorkFromTask(t)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#111] truncate">
                          <span className="font-mono text-blue-700 mr-2">{t.path}</span>
                          {t.name}
                        </div>
                        <div className="text-xs text-slate-600">
                          {sp
                            ? `${sp.materialName} · ${formatNumberRu(sp.completedVolume)} / ${formatNumberRu(sp.plannedVolume)} ${sp.unit}`
                            : `Текущий прогресс: ${t.progress}%`}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold bg-blue-100 text-blue-800 rounded shrink-0">
                        + В отчёт
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-700">
                <th className="py-3 px-3 w-[190px]">Блок (участок)</th>
                <th className="py-3 px-3">Вид работы (WBS)</th>
                <th className="py-3 px-2.5 w-[72px] text-center">Ед. изм.</th>
                <th className="py-3 px-3 w-[125px] text-right">Всего по проекту</th>
                <th className="py-3 px-3 w-[140px] text-right">Выполнено на начало дня</th>
                <th className="py-3 px-3 w-[170px] text-right">Выполнено за день</th>
                <th className="py-3 px-3 w-[135px] text-right">Накопительно</th>
                <th className="py-3 px-3 w-[115px] text-right">%</th>
                <th className="py-3 px-2 w-[48px]" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {resolvedWorks.map((row) => {
                const cumVol = Number((row.completedBefore + row.dailyVolume).toFixed(2));
                const rawPct =
                  row.totalVolume > 0 ? (cumVol / row.totalVolume) * 100 : 0;
                const pct = Math.min(100, Math.max(0, Math.round(rawPct)));
                const remaining = Math.max(0, row.totalVolume - row.completedBefore);
                const isEdited = row.dailyVolume > 0;

                return (
                  <tr
                    key={row.taskUid}
                    className={isEdited ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'}
                  >
                    <td className="py-3 px-3 text-xs font-medium text-slate-700 align-middle">
                      {row.blockName}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#111] align-middle">
                      {row.workName}
                    </td>
                    <td className="py-3 px-2.5 text-center font-mono text-xs font-semibold text-slate-700 align-middle">
                      {row.unit}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm text-[#111] tabular-nums align-middle">
                      {formatNumberRu(row.totalVolume)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm text-slate-800 tabular-nums align-middle">
                      {formatNumberRu(row.completedBefore)}
                    </td>
                    <td className="py-2.5 px-3 align-middle">
                      <div className="flex flex-col items-end gap-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Выполнено за день — ${row.workName}`}
                          value={row.dailyVolume === 0 ? '' : row.dailyVolume}
                          placeholder="0"
                          onChange={(e) =>
                            handleWorkDailyChange(row.taskUid, e.target.value)
                          }
                          className="w-full min-h-[44px] px-3 text-right font-mono text-base font-bold text-[#111] bg-white border-2 border-blue-300 focus:border-blue-600 rounded-lg outline-none tabular-nums"
                        />
                        <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                          ост. {formatNumberRu(remaining)} {row.unit}
                        </span>
                      </div>
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono text-base font-bold tabular-nums align-middle ${
                        isEdited ? 'text-blue-700' : 'text-[#111]'
                      }`}
                    >
                      {formatNumberRu(cumVol)}
                    </td>
                    <td className="py-3 px-3 text-right align-middle">
                      <div className="space-y-1">
                        <span
                          className={`font-mono text-base font-bold tabular-nums ${
                            pct >= 100
                              ? 'text-emerald-700'
                              : isEdited
                                ? 'text-blue-700'
                                : 'text-[#111]'
                          }`}
                        >
                          {pct}%
                        </span>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className={`h-full transition-all ${
                              pct >= 100 ? 'bg-emerald-600' : 'bg-blue-600'
                            }`}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center align-middle">
                      <button
                        type="button"
                        onClick={() => handleRemoveWorkRow(row.taskUid)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-red-700 rounded cursor-pointer"
                        title="Убрать работу из сменного задания"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Comment & Submit Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row items-stretch md:items-end justify-between gap-4">
        <div className="flex-1 space-y-1.5">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
            Комментарий прораба по смене (необязательно)
          </label>
          <textarea
            rows={2}
            value={draft.comment}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, comment: e.target.value }))
            }
            placeholder="Например: бетонирование колонн осей А–В завершено, включён прогрев, замечаний по ТБ нет..."
            className="w-full px-3 py-2 text-sm text-[#111] bg-slate-50 border border-slate-300 rounded-lg focus:border-blue-600 focus:bg-white outline-none resize-none"
          />
        </div>

        <button
          type="submit"
          className="min-h-[52px] px-6 py-3 text-base font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center justify-center gap-2.5 cursor-pointer shrink-0 transition-colors"
        >
          <Send className="w-5 h-5" />
          <span>Отправить ежедневный отчёт</span>
        </button>
      </section>
    </form>
  );
}
