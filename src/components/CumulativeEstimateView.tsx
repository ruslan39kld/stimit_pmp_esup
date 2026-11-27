import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import {
  CUMULATIVE_MONTH_OPTIONS,
  CUMULATIVE_SECTIONS,
  computeCumulativeRowMetrics,
  type CumulativeRowMetrics,
  type CumulativeRowStatus,
} from '../data/cumulativeEstimateData';
import type {
  Contractor,
  CumulativeEstimateItem,
  CumulativeSectionId,
  Task,
} from '../types/project';
import { formatNumberRu } from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

export interface CumulativeItemDraft {
  sectionId: CumulativeSectionId;
  cbsCode: string;
  name: string;
  unit: string;
  quantity: number;
  unitPriceNoVat: number;
  contractorId: string;
}

interface CumulativeEstimateViewProps {
  items: CumulativeEstimateItem[];
  tasks: Task[];
  taskMap: Map<number, Task>;
  childrenMap: Map<number | null, number[]>;
  contractors: Contractor[];
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  lastActionNotice?: string | null;
  onUpdateMonthlyFact: (itemId: string, monthKey: string, monthlyRub: number) => void;
  onResetMonthlyAuto: (itemId: string, monthKey: string) => void;
  onAddItem: (payload: CumulativeItemDraft) => void;
  onUpdateItem: (itemId: string, patch: Partial<CumulativeItemDraft>) => void;
  onDeleteItem: (itemId: string) => void;
  onToggleTaskLink: (itemId: string, taskUid: number) => void;
  onLocateTask: (uid: number) => void;
  onSelectTaskForDrawer: (uid: number) => void;
}

type InputMode = 'rub' | 'qty';
type StatusFilter = 'all' | CumulativeRowStatus | 'divergent';

function parseFlexibleNumber(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return 0;
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === '.') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

interface NumericDraftInputProps {
  value: number;
  disabled?: boolean;
  disabledTitle?: string;
  ariaLabel: string;
  isDecimal?: boolean;
  placeholder?: string;
  className?: string;
  onCommit: (val: number) => void;
}

function NumericDraftInput({
  value,
  disabled,
  disabledTitle,
  ariaLabel,
  isDecimal = false,
  placeholder = '0',
  className = '',
  onCommit,
}: NumericDraftInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!focused) {
      setDraft(
        value === 0
          ? ''
          : isDecimal
            ? String(value).replace('.', ',')
            : formatNumberRu(value)
      );
    }
  }, [value, focused, isDecimal]);

  return (
    <input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      title={disabled ? disabledTitle : undefined}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        setFocused(true);
        setDraft(value === 0 ? '' : String(value).replace('.', ','));
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFlexibleNumber(draft);
        if (parsed !== null) {
          onCommit(isDecimal ? Number(parsed.toFixed(2)) : Math.round(parsed));
        } else {
          setDraft(
            value === 0
              ? ''
              : isDecimal
                ? String(value).replace('.', ',')
                : formatNumberRu(value)
          );
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setFocused(false);
          setDraft(
            value === 0
              ? ''
              : isDecimal
                ? String(value).replace('.', ',')
                : formatNumberRu(value)
          );
          e.currentTarget.blur();
        }
      }}
      onChange={(e) => {
        if (disabled) return;
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parseFlexibleNumber(raw);
        if (parsed !== null) {
          onCommit(isDecimal ? Number(parsed.toFixed(2)) : Math.round(parsed));
        }
      }}
      className={className}
    />
  );
}

interface TextDraftInputProps {
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  onCommit: (val: string) => void;
}

function TextDraftInput({
  value,
  disabled,
  ariaLabel,
  placeholder,
  multiline = false,
  className = '',
  onCommit,
}: TextDraftInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(value);
    }
  }, [value, focused]);

  useEffect(() => {
    if (!multiline) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(26, el.scrollHeight)}px`;
  }, [draft, multiline]);

  if (multiline) {
    return (
      <textarea
        ref={textareaRef}
        rows={1}
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setFocused(false);
          const trimmed = draft.trim();
          if (trimmed && trimmed !== value) {
            onCommit(trimmed);
          } else {
            setDraft(value);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setFocused(false);
            setDraft(value);
            e.currentTarget.blur();
          }
        }}
        className={`resize-none overflow-hidden whitespace-normal break-words leading-snug ${className}`}
      />
    );
  }

  return (
    <input
      type="text"
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        const trimmed = draft.trim();
        if (trimmed && trimmed !== value) {
          onCommit(trimmed);
        } else {
          setDraft(value);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setFocused(false);
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

function suggestNextCbsCode(
  items: CumulativeEstimateItem[],
  sectionId: CumulativeSectionId
): string {
  const sec = CUMULATIVE_SECTIONS.find((s) => s.id === sectionId);
  const secCode = sec?.code ?? '01';
  let maxNum = 0;
  for (const it of items) {
    if (it.sectionId !== sectionId) continue;
    const match = it.cbsCode.match(/(\d+)\s*$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const nextStr = String(maxNum + 1).padStart(2, '0');
  return `CBS-${secCode}.${nextStr}`;
}

export function CumulativeEstimateView({
  items,
  tasks,
  taskMap,
  childrenMap,
  contractors,
  selectedMonth,
  onSelectMonth,
  lastActionNotice,
  onUpdateMonthlyFact,
  onResetMonthlyAuto,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onToggleTaskLink,
  onLocateTask,
  onSelectTaskForDrawer,
}: CumulativeEstimateViewProps) {
  const { permissions } = useAuth();
  const { hidePrices, displayCompactRub, displayMoneyRub } = useDisplayPreferences();
  const canEdit = permissions.canEditEstimate;

  const [inputMode, setInputMode] = useState<InputMode>('rub');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<CumulativeSectionId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [collapsedSections, setCollapsedSections] = useState<Set<CumulativeSectionId>>(
    () => new Set()
  );
  const [bindingPickerItemId, setBindingPickerItemId] = useState<string | null>(null);
  const [bindingSearch, setBindingSearch] = useState('');

  // Pinned viewport-bottom horizontal scrollbar sync
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const stickyHScrollRef = useRef<HTMLDivElement>(null);
  const syncHScrollLockRef = useRef(false);
  const [tableScrollWidth, setTableScrollWidth] = useState(2140);

  // Add Position inline form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState<{
    sectionId: CumulativeSectionId;
    cbsCode: string;
    name: string;
    unit: string;
    quantityStr: string;
    unitPriceStr: string;
    contractorId: string;
  }>(() => ({
    sectionId: 'main',
    cbsCode: suggestNextCbsCode(items, 'main'),
    name: '',
    unit: 'м²',
    quantityStr: '100',
    unitPriceStr: '25000',
    contractorId: contractors[0]?.id ?? 'gen',
  }));
  const [addError, setAddError] = useState<string | null>(null);

  // Edit / Delete row state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    sectionId: CumulativeSectionId;
    cbsCode: string;
    name: string;
    unit: string;
    quantityStr: string;
    unitPriceStr: string;
    contractorId: string;
  } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const contractorMap = useMemo(
    () => new Map(contractors.map((c) => [c.id, c])),
    [contractors]
  );

  const leafTasks = useMemo(() => tasks.filter((t) => !t.summary), [tasks]);

  // Compute schedule sync & deviation metrics for every cumulative item
  const metricsById = useMemo(() => {
    const map = new Map<string, CumulativeRowMetrics>();
    for (const item of items) {
      map.set(item.id, computeCumulativeRowMetrics(item, taskMap, childrenMap));
    }
    return map;
  }, [items, taskMap, childrenMap]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (sectionFilter !== 'all' && item.sectionId !== sectionFilter) return false;
      const m = metricsById.get(item.id);
      if (statusFilter === 'divergent') {
        if (!m || Math.abs(m.deviationRub) < 1000) return false;
      } else if (statusFilter !== 'all') {
        if (!m || m.status !== statusFilter) return false;
      }
      if (!q) return true;
      const contractorName = contractorMap.get(item.contractorId)?.name.toLowerCase() ?? '';
      const boundTasksText = item.linkedTaskUids
        .map((uid) => {
          const t = taskMap.get(uid);
          return t ? `${t.path} ${t.name}`.toLowerCase() : '';
        })
        .join(' ');
      return (
        item.name.toLowerCase().includes(q) ||
        item.cbsCode.toLowerCase().includes(q) ||
        item.sectionTitle.toLowerCase().includes(q) ||
        contractorName.includes(q) ||
        boundTasksText.includes(q)
      );
    });
  }, [items, sectionFilter, statusFilter, searchQuery, contractorMap, taskMap, metricsById]);

  const sectionsWithRows = useMemo(() => {
    return CUMULATIVE_SECTIONS.map((sec) => {
      const rows = filteredItems.filter((it) => it.sectionId === sec.id);
      let costNoVat = 0;
      let vatAmount = 0;
      let costWithVat = 0;
      let cumulativeFact = 0;
      let monthFact = 0;
      let scheduleFact = 0;
      let remaining = 0;
      let completedCount = 0;

      for (const r of rows) {
        const m = metricsById.get(r.id);
        costNoVat += r.costNoVat;
        vatAmount += r.vatAmount;
        costWithVat += r.costWithVat;
        cumulativeFact += m ? m.effectiveCumulativeFact : 0;
        monthFact += r.monthlyFacts?.[selectedMonth] ?? 0;
        scheduleFact += m ? m.scheduleFactRub : 0;
        remaining += m ? m.remainingRub : r.costNoVat;
        if (m?.isCompleted) completedCount++;
      }

      const deviation = cumulativeFact - scheduleFact;
      const percent = costNoVat > 0 ? Math.min(100, (cumulativeFact / costNoVat) * 100) : 0;

      return {
        ...sec,
        rows,
        costNoVat,
        vatAmount,
        costWithVat,
        cumulativeFact,
        monthFact,
        scheduleFact,
        deviation,
        percent,
        remaining,
        completedCount,
      };
    }).filter((s) => s.rows.length > 0);
  }, [filteredItems, selectedMonth, metricsById]);

  const computeAggregate = (source: CumulativeEstimateItem[]) => {
    let costNoVat = 0;
    let vatAmount = 0;
    let costWithVat = 0;
    let cumulativeFact = 0;
    let monthFact = 0;
    let scheduleFact = 0;
    let remaining = 0;
    let completedCount = 0;
    let divergentCount = 0;

    for (const r of source) {
      const m = metricsById.get(r.id);
      costNoVat += r.costNoVat;
      vatAmount += r.vatAmount;
      costWithVat += r.costWithVat;
      cumulativeFact += m ? m.effectiveCumulativeFact : 0;
      monthFact += r.monthlyFacts?.[selectedMonth] ?? 0;
      scheduleFact += m ? m.scheduleFactRub : 0;
      remaining += m ? m.remainingRub : r.costNoVat;
      if (m?.isCompleted) completedCount++;
      if (m && Math.abs(m.deviationRub) >= 1000) divergentCount++;
    }
    const deviation = cumulativeFact - scheduleFact;
    const percent = costNoVat > 0 ? Math.min(100, (cumulativeFact / costNoVat) * 100) : 0;
    return {
      costNoVat,
      vatAmount,
      costWithVat,
      cumulativeFact,
      monthFact,
      scheduleFact,
      deviation,
      percent,
      remaining,
      completedCount,
      divergentCount,
    };
  };

  const grandTotals = useMemo(
    () => computeAggregate(items),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, selectedMonth, metricsById]
  );

  const filteredTotals = useMemo(
    () => computeAggregate(filteredItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredItems, selectedMonth, metricsById]
  );

  const bindingPickerCandidates = useMemo(() => {
    if (!bindingPickerItemId) return [];
    const q = bindingSearch.trim().toLowerCase();
    const list = q
      ? leafTasks.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.path.toLowerCase().includes(q)
        )
      : leafTasks;
    return list.slice(0, 35);
  }, [bindingPickerItemId, bindingSearch, leafTasks]);

  const toggleSection = (secId: CumulativeSectionId) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(secId)) next.delete(secId);
      else next.add(secId);
      return next;
    });
  };

  const expandAll = () => setCollapsedSections(new Set());
  const collapseAll = () =>
    setCollapsedSections(new Set(CUMULATIVE_SECTIONS.map((s) => s.id)));

  const openAddForm = () => {
    const defaultSec: CumulativeSectionId =
      sectionFilter !== 'all' ? sectionFilter : 'main';
    setAddForm({
      sectionId: defaultSec,
      cbsCode: suggestNextCbsCode(items, defaultSec),
      name: '',
      unit: 'м²',
      quantityStr: '100',
      unitPriceStr: '25000',
      contractorId: contractors[0]?.id ?? 'gen',
    });
    setAddError(null);
    setShowAddForm(true);
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const qty = parseFlexibleNumber(addForm.quantityStr);
    const price = parseFlexibleNumber(addForm.unitPriceStr);
    if (!addForm.cbsCode.trim()) {
      setAddError('Укажите код позиции CBS.');
      return;
    }
    if (!addForm.name.trim()) {
      setAddError('Укажите наименование позиции.');
      return;
    }
    if (!addForm.unit.trim()) {
      setAddError('Укажите единицу измерения.');
      return;
    }
    if (qty === null || qty <= 0) {
      setAddError('Количество должно быть больше нуля.');
      return;
    }
    if (price === null || price < 0) {
      setAddError('Укажите корректную цену за единицу без НДС.');
      return;
    }

    onAddItem({
      sectionId: addForm.sectionId,
      cbsCode: addForm.cbsCode.trim(),
      name: addForm.name.trim(),
      unit: addForm.unit.trim(),
      quantity: Number(qty.toFixed(2)),
      unitPriceNoVat: Math.round(price),
      contractorId: addForm.contractorId,
    });
    setShowAddForm(false);
    setAddError(null);
  };

  const startEditRow = (item: CumulativeEstimateItem) => {
    if (!canEdit) return;
    setEditingItemId(item.id);
    setConfirmDeleteId(null);
    setEditError(null);
    setEditForm({
      sectionId: item.sectionId,
      cbsCode: item.cbsCode,
      name: item.name,
      unit: item.unit,
      quantityStr: String(item.quantity).replace('.', ','),
      unitPriceStr: String(item.unitPriceNoVat),
      contractorId: item.contractorId,
    });
  };

  const handleSaveEdit = () => {
    if (!canEdit || !editingItemId || !editForm) return;
    const qty = parseFlexibleNumber(editForm.quantityStr);
    const price = parseFlexibleNumber(editForm.unitPriceStr);
    if (!editForm.cbsCode.trim() || !editForm.name.trim() || !editForm.unit.trim()) {
      setEditError('Заполните код CBS, наименование и единицу измерения.');
      return;
    }
    if (qty === null || qty <= 0 || price === null || price < 0) {
      setEditError('Проверьте количество (> 0) и цену без НДС.');
      return;
    }
    onUpdateItem(editingItemId, {
      sectionId: editForm.sectionId,
      cbsCode: editForm.cbsCode.trim(),
      name: editForm.name.trim(),
      unit: editForm.unit.trim(),
      quantity: Number(qty.toFixed(2)),
      unitPriceNoVat: Math.round(price),
      contractorId: editForm.contractorId,
    });
    setEditingItemId(null);
    setEditForm(null);
    setEditError(null);
  };

  const currentMonthLabel =
    CUMULATIVE_MONTH_OPTIONS.find((m) => m.key === selectedMonth)?.label || selectedMonth;

  const isFiltered =
    searchQuery.trim().length > 0 || sectionFilter !== 'all' || statusFilter !== 'all';

  const addPreviewNoVat = useMemo(() => {
    const q = parseFlexibleNumber(addForm.quantityStr) ?? 0;
    const p = parseFlexibleNumber(addForm.unitPriceStr) ?? 0;
    return Math.round(q * p);
  }, [addForm.quantityStr, addForm.unitPriceStr]);

  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      setTableScrollWidth(Math.max(el.scrollWidth, el.clientWidth));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filteredItems.length, collapsedSections, editingItemId]);

  const handleTableScroll = useCallback(() => {
    if (syncHScrollLockRef.current) return;
    const tEl = tableScrollRef.current;
    const hEl = stickyHScrollRef.current;
    if (!tEl || !hEl) return;
    syncHScrollLockRef.current = true;
    hEl.scrollLeft = tEl.scrollLeft;
    requestAnimationFrame(() => {
      syncHScrollLockRef.current = false;
    });
  }, []);

  const handleStickyHScroll = useCallback(() => {
    if (syncHScrollLockRef.current) return;
    const tEl = tableScrollRef.current;
    const hEl = stickyHScrollRef.current;
    if (!tEl || !hEl) return;
    syncHScrollLockRef.current = true;
    tEl.scrollLeft = hEl.scrollLeft;
    requestAnimationFrame(() => {
      syncHScrollLockRef.current = false;
    });
  }, []);

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="cumulative" />

      {/* Top Controls & Reporting Month Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111]">
              Накопительная ведомость генподрядчика (КС-2 / КС-3)
            </h2>
            <p className="text-xs text-slate-700 mt-0.5">
              Накопительная = ПЛАН, График = ФАКТ: контроль отклонений, НДС 20%, автозакрытие при 100% выполнения в графике
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Add Position Button */}
            <button
              type="button"
              disabled={!canEdit}
              title={!canEdit ? 'только чтение — недоступно для вашей роли' : undefined}
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить позицию</span>
            </button>

            {/* Reporting Month Selector */}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-semibold text-[#111]">
              <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="whitespace-nowrap">Отчётный месяц:</span>
              <select
                aria-label="Отчётный месяц"
                value={selectedMonth}
                onChange={(e) => onSelectMonth(e.target.value)}
                className="bg-transparent font-bold text-blue-700 outline-none cursor-pointer"
              >
                {CUMULATIVE_MONTH_OPTIONS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Input Mode Switcher: RUB vs Physical Quantity */}
            <div
              className="inline-flex items-center border border-slate-300 rounded overflow-hidden bg-white"
              role="group"
              aria-label="Режим ввода выполнения"
            >
              <button
                type="button"
                onClick={() => setInputMode('rub')}
                className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  inputMode === 'rub'
                    ? 'bg-blue-600 text-white'
                    : 'text-[#111] hover:bg-slate-100'
                }`}
              >
                Ввод в ₽
              </button>
              <button
                type="button"
                onClick={() => setInputMode('qty')}
                className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  inputMode === 'qty'
                    ? 'bg-blue-600 text-white'
                    : 'text-[#111] hover:bg-slate-100'
                }`}
              >
                Ввод по объёму
              </button>
            </div>
          </div>
        </div>

        {/* Read-only notice for non-estimator / non-PM roles */}
        {!canEdit && (
          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <span>
              Только чтение: добавление/редактирование позиций, ввод выполнения за месяц и изменение привязок WBS доступны ролям{' '}
              <strong>Сметчик</strong> и <strong>Руководитель проекта</strong>.
            </span>
          </div>
        )}

        {lastActionNotice && (
          <div className="px-3 py-2 bg-blue-50/70 border border-blue-200 rounded text-xs font-medium text-[#111]">
            {lastActionNotice}
          </div>
        )}

        {/* Inline Create CBS Position Form */}
        {showAddForm && canEdit && (
          <form
            onSubmit={handleSubmitAdd}
            className="p-4 bg-slate-50 border border-blue-300 rounded-lg space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
                Новая позиция накопительной ведомости (CBS)
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-500 hover:text-[#111] cursor-pointer"
                aria-label="Закрыть форму добавления"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs">
              <label className="md:col-span-2 block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Раздел ведомости
                </span>
                <select
                  value={addForm.sectionId}
                  onChange={(e) => {
                    const secId = e.target.value as CumulativeSectionId;
                    setAddForm((prev) => ({
                      ...prev,
                      sectionId: secId,
                      cbsCode: suggestNextCbsCode(items, secId),
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] font-medium outline-none focus:border-blue-600"
                >
                  {CUMULATIVE_SECTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}. {s.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Код CBS
                </span>
                <input
                  type="text"
                  value={addForm.cbsCode}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, cbsCode: e.target.value }))
                  }
                  placeholder="CBS-03.15"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-[#111] outline-none focus:border-blue-600"
                />
              </label>

              <label className="md:col-span-3 block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Наименование позиции
                </span>
                <input
                  type="text"
                  value={addForm.name}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Например: Монтаж автоматики индивидуального теплового пункта"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ед. изм.
                </span>
                <input
                  type="text"
                  value={addForm.unit}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, unit: e.target.value }))
                  }
                  placeholder="м²"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Кол-во
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={addForm.quantityStr}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, quantityStr: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-right text-[#111] outline-none focus:border-blue-600"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Цена за ед. без НДС ₽
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={addForm.unitPriceStr}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, unitPriceStr: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-right text-[#111] outline-none focus:border-blue-600"
                />
              </label>

              <label className="md:col-span-2 block">
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Подрядчик
                </span>
                <select
                  value={addForm.contractorId}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, contractorId: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                >
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col justify-end">
                <div className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-[11px] font-mono tabular-nums text-[#111]">
                  Без НДС: <strong>{displayCompactRub(addPreviewNoVat)}</strong> · с НДС:{' '}
                  <strong>{displayCompactRub(Math.round(addPreviewNoVat * 1.2))}</strong>
                </div>
              </div>
            </div>

            {addError && (
              <div className="text-xs font-semibold text-red-700">{addError}</div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#111] bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
              >
                Сохранить позицию
              </button>
            </div>
          </form>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Смета без НДС
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-[#111] mt-1">
              {displayCompactRub(grandTotals.costNoVat)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-600">
              с НДС 20%: {displayCompactRub(grandTotals.costWithVat)}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Выполнено накопительно
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {displayCompactRub(grandTotals.cumulativeFact)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-600">
              {hidePrices ? '—' : displayMoneyRub(grandTotals.cumulativeFact)}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-blue-50/50">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
              За месяц ({selectedMonth})
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-blue-700 mt-1">
              {displayCompactRub(grandTotals.monthFact)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-700">
              {hidePrices ? '—' : displayMoneyRub(grandTotals.monthFact)}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Факт из графика
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-[#111] mt-1">
              {displayCompactRub(grandTotals.scheduleFact)}
            </div>
            <div className="text-[11px] text-slate-600">
              По % привязанных работ WBS
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Отклонение (Смет. − Граф.)
            </div>
            <div
              className={`text-base font-bold font-mono tabular-nums mt-1 ${
                Math.abs(grandTotals.deviation) < 1000
                  ? 'text-emerald-700'
                  : grandTotals.deviation > 0
                    ? 'text-amber-700'
                    : 'text-red-700'
              }`}
            >
              {grandTotals.deviation > 0 ? '+' : ''}
              {displayCompactRub(grandTotals.deviation)}
            </div>
            <div className="text-[11px] text-slate-600">
              Расхождений: {grandTotals.divergentCount} поз.
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              % освоения
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-[#111] mt-1">
              {grandTotals.percent.toFixed(2).replace('.', ',')}%
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1.5">
              <div
                className="h-full bg-emerald-600"
                style={{ width: `${Math.min(100, grandTotals.percent)}%` }}
              />
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Остаток / Закрыто
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-[#111] mt-1">
              {displayCompactRub(grandTotals.remaining)}
            </div>
            <div className="text-[11px] text-slate-600">
              Выполнено: {grandTotals.completedCount} из {items.length} поз.
            </div>
          </div>
        </div>

        {/* Search & Section / Status Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 max-w-md min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по наименованию, коду CBS, подрядчику или WBS..."
                className="w-full pl-8 pr-7 py-1.5 text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#111] cursor-pointer"
                  aria-label="Очистить поиск"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Фильтр по разделу"
              value={sectionFilter}
              onChange={(e) =>
                setSectionFilter(e.target.value as CumulativeSectionId | 'all')
              }
              className="px-2.5 py-1.5 text-xs font-semibold text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none cursor-pointer"
            >
              <option value="all">Все разделы ({items.length})</option>
              {CUMULATIVE_SECTIONS.map((sec) => {
                const count = items.filter((it) => it.sectionId === sec.id).length;
                return (
                  <option key={sec.id} value={sec.id}>
                    {sec.code}. {sec.title} ({count})
                  </option>
                );
              })}
            </select>

            <select
              aria-label="Фильтр по статусу"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none cursor-pointer"
            >
              <option value="all">Все статусы</option>
              <option value="Выполнено">Выполнено (100%)</option>
              <option value="В работе">В работе</option>
              <option value="Не начато">Не начато</option>
              <option value="divergent">Есть расхождение с графиком</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-700 font-mono tabular-nums">
              Показано строк: <strong>{filteredItems.length}</strong> из {items.length}
            </span>
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1 text-xs font-medium text-[#111] bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer whitespace-nowrap"
            >
              Развернуть все
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1 text-xs font-medium text-[#111] bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer whitespace-nowrap"
            >
              Свернуть все
            </button>
          </div>
        </div>
      </div>

      {/* 18-Column Cumulative Estimate Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-clip">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-700">
            Для этого проекта накопительная ведомость пока не заполнена.
          </div>
        ) : sectionsWithRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-700 space-y-2">
            <div>По текущим фильтрам позиции не найдены.</div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSectionFilter('all');
                setStatusFilter('all');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded cursor-pointer"
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <>
            <div
              ref={tableScrollRef}
              onScroll={handleTableScroll}
              onWheel={(e) => {
                const dx = e.deltaX !== 0 ? e.deltaX : e.shiftKey ? e.deltaY : 0;
                if (dx !== 0 && tableScrollRef.current && stickyHScrollRef.current) {
                  tableScrollRef.current.scrollLeft += dx;
                  stickyHScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
                }
              }}
              className="overflow-x-hidden overflow-y-scroll max-h-[62vh] min-h-[380px] always-scrollbar"
            >
              <table className="w-full min-w-[2140px] border-collapse text-xs text-[#111]">
                <thead className="sticky top-0 z-30 bg-slate-100 shadow-[0_1px_0_0_#cbd5e1]">
                  <tr className="bg-slate-100 border-b border-slate-300 text-left text-[11px] font-bold uppercase tracking-wider text-[#111] leading-tight">
                    <th className="sticky left-0 z-40 bg-slate-100 px-2.5 py-2.5 w-[124px] min-w-[124px] max-w-[124px] border-r border-slate-300 whitespace-normal">
                      Код CBS
                    </th>
                    <th className="sticky left-[124px] z-40 bg-slate-100 px-2.5 py-2.5 w-[290px] min-w-[290px] max-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] whitespace-normal">
                      Наименование
                    </th>
                    <th className="px-2 py-2.5 border-r border-slate-300 whitespace-normal min-w-[68px]">
                      Ед. изм.
                    </th>
                    <th className="px-2 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[84px]">
                      Кол-во
                    </th>
                    <th className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[112px]">
                      Цена без НДС
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[120px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Стоимость без НДС</span>
                      </span>
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[100px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>НДС 20%</span>
                      </span>
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[120px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Стоимость с НДС</span>
                      </span>
                    </th>
                    <th className="px-2.5 py-2.5 min-w-[185px] border-r border-slate-300 whitespace-normal">
                      Подрядчик
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[126px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Выполнено накопительно ₽</span>
                      </span>
                    </th>
                    <th className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[195px] bg-blue-50">
                      {inputMode === 'rub'
                        ? `Выполнено за месяц ₽ (${selectedMonth})`
                        : `Объём за месяц (${selectedMonth})`}
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[120px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Факт из графика ₽</span>
                      </span>
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[110px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Отклонение ₽</span>
                      </span>
                    </th>
                    <th
                      className="px-2 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[84px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>% освоения</span>
                      </span>
                    </th>
                    <th
                      className="px-2.5 py-2.5 text-right border-r border-slate-300 whitespace-normal min-w-[110px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Остаток ₽</span>
                      </span>
                    </th>
                    <th
                      className="px-2.5 py-2.5 border-r border-slate-300 whitespace-normal min-w-[100px]"
                      title="считается автоматически"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Статус</span>
                      </span>
                    </th>
                    <th className="px-2.5 py-2.5 min-w-[260px] border-r border-slate-300 whitespace-normal">
                      Привязка к работам (WBS)
                    </th>
                    <th className="px-2.5 py-2.5 text-right whitespace-normal min-w-[80px]">
                      Действия
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sectionsWithRows.map((section) => {
                    const isCollapsed = collapsedSections.has(section.id);
                    return (
                      <FragmentSection
                        key={section.id}
                        section={section}
                        isCollapsed={isCollapsed}
                        selectedMonth={selectedMonth}
                        inputMode={inputMode}
                        hidePrices={hidePrices}
                        canEdit={canEdit}
                        contractorMap={contractorMap}
                        contractors={contractors}
                        taskMap={taskMap}
                        metricsById={metricsById}
                        bindingPickerItemId={bindingPickerItemId}
                        bindingSearch={bindingSearch}
                        bindingPickerCandidates={bindingPickerCandidates}
                        editingItemId={editingItemId}
                        editForm={editForm}
                        editError={editError}
                        confirmDeleteId={confirmDeleteId}
                        onToggleSection={() => toggleSection(section.id)}
                        onUpdateMonthlyFact={onUpdateMonthlyFact}
                        onResetMonthlyAuto={onResetMonthlyAuto}
                        onUpdateItem={onUpdateItem}
                        onOpenBindingPicker={(itemId) => {
                          setBindingPickerItemId((prev) => (prev === itemId ? null : itemId));
                          setBindingSearch('');
                        }}
                        onChangeBindingSearch={setBindingSearch}
                        onToggleTaskLink={onToggleTaskLink}
                        onLocateTask={onLocateTask}
                        onSelectTaskForDrawer={onSelectTaskForDrawer}
                        onStartEdit={startEditRow}
                        onChangeEditForm={(patch) =>
                          setEditForm((prev) => (prev ? { ...prev, ...patch } : prev))
                        }
                        onSaveEdit={handleSaveEdit}
                        onCancelEdit={() => {
                          setEditingItemId(null);
                          setEditForm(null);
                          setEditError(null);
                        }}
                        onRequestDelete={(id) => {
                          setConfirmDeleteId(id);
                          setEditingItemId(null);
                        }}
                        onConfirmDelete={(id) => {
                          onDeleteItem(id);
                          setConfirmDeleteId(null);
                        }}
                        onCancelDelete={() => setConfirmDeleteId(null)}
                        displayMoneyRub={displayMoneyRub}
                      />
                    );
                  })}
                </tbody>
                <tfoot>
                  {isFiltered && (
                    <tr className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-[#111]">
                      <td className="sticky left-0 z-20 bg-slate-50 px-2.5 py-2.5 w-[124px] min-w-[124px] border-r border-slate-300 font-mono text-xs">
                        Фильтр
                      </td>
                      <td className="sticky left-[124px] z-20 bg-slate-50 px-2.5 py-2.5 w-[290px] min-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                        Итого по отфильтрованным ({filteredItems.length} шт.)
                      </td>
                      <td colSpan={3} className="px-2.5 py-2.5 border-r border-slate-300" />
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.costNoVat)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.vatAmount)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.costWithVat)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-slate-600">—</td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.cumulativeFact)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums text-blue-800 bg-blue-50/50 whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.monthFact)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.scheduleFact)}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap ${
                          Math.abs(filteredTotals.deviation) < 1000
                            ? 'text-emerald-700'
                            : filteredTotals.deviation > 0
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {filteredTotals.deviation > 0 ? '+' : ''}
                        {displayMoneyRub(filteredTotals.deviation)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {filteredTotals.percent.toFixed(1).replace('.', ',')}%
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayMoneyRub(filteredTotals.remaining)}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-300 whitespace-nowrap text-slate-600">
                        Закр.: {filteredTotals.completedCount}
                      </td>
                      <td colSpan={2} className="px-2.5 py-2.5" />
                    </tr>
                  )}
                  <tr className="bg-slate-900 text-white font-bold">
                    <td className="sticky left-0 z-20 bg-slate-900 px-2.5 py-3 w-[124px] min-w-[124px] border-r border-slate-700 font-mono">
                      ИТОГО
                    </td>
                    <td className="sticky left-[124px] z-20 bg-slate-900 px-2.5 py-3 w-[290px] min-w-[290px] border-r border-slate-700 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]">
                      ПО ВЕДОМОСТИ ({currentMonthLabel})
                    </td>
                    <td colSpan={3} className="px-2.5 py-3 border-r border-slate-700 text-slate-300 font-normal">
                      {items.length} поз.
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayMoneyRub(grandTotals.costNoVat)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayMoneyRub(grandTotals.vatAmount)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayMoneyRub(grandTotals.costWithVat)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-slate-300 font-normal">
                      {items.length} поз.
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                      {displayMoneyRub(grandTotals.cumulativeFact)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums text-blue-300 whitespace-nowrap">
                      {displayMoneyRub(grandTotals.monthFact)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {displayMoneyRub(grandTotals.scheduleFact)}
                    </td>
                    <td
                      className={`px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap ${
                        Math.abs(grandTotals.deviation) < 1000
                          ? 'text-emerald-300'
                          : grandTotals.deviation > 0
                            ? 'text-amber-300'
                            : 'text-red-300'
                      }`}
                    >
                      {grandTotals.deviation > 0 ? '+' : ''}
                      {displayMoneyRub(grandTotals.deviation)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap">
                      {grandTotals.percent.toFixed(2).replace('.', ',')}%
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 text-right font-mono tabular-nums whitespace-nowrap">
                      {displayMoneyRub(grandTotals.remaining)}
                    </td>
                    <td className="px-2.5 py-3 border-r border-slate-700 whitespace-nowrap text-emerald-300 font-normal">
                      Закр.: {grandTotals.completedCount}/{items.length}
                    </td>
                    <td colSpan={2} className="px-2.5 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Viewport-Pinned Bottom Horizontal Scrollbar */}
            <div
              ref={stickyHScrollRef}
              onScroll={handleStickyHScroll}
              aria-label="Горизонтальная прокрутка накопительной ведомости"
              className="sticky bottom-0 z-30 bg-slate-100 border-t border-slate-300 overflow-x-scroll overflow-y-hidden always-scrollbar"
            >
              <div style={{ width: tableScrollWidth, height: 1 }} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface EditFormState {
  sectionId: CumulativeSectionId;
  cbsCode: string;
  name: string;
  unit: string;
  quantityStr: string;
  unitPriceStr: string;
  contractorId: string;
}

interface SectionBundleProps {
  section: {
    id: CumulativeSectionId;
    code: string;
    title: string;
    rows: CumulativeEstimateItem[];
    costNoVat: number;
    vatAmount: number;
    costWithVat: number;
    cumulativeFact: number;
    monthFact: number;
    scheduleFact: number;
    deviation: number;
    percent: number;
    remaining: number;
    completedCount: number;
  };
  isCollapsed: boolean;
  selectedMonth: string;
  inputMode: InputMode;
  hidePrices: boolean;
  canEdit: boolean;
  contractorMap: Map<string, Contractor>;
  contractors: Contractor[];
  taskMap: Map<number, Task>;
  metricsById: Map<string, CumulativeRowMetrics>;
  bindingPickerItemId: string | null;
  bindingSearch: string;
  bindingPickerCandidates: Task[];
  editingItemId: string | null;
  editForm: EditFormState | null;
  editError: string | null;
  confirmDeleteId: string | null;
  onToggleSection: () => void;
  onUpdateMonthlyFact: (itemId: string, monthKey: string, monthlyRub: number) => void;
  onResetMonthlyAuto: (itemId: string, monthKey: string) => void;
  onUpdateItem: (itemId: string, patch: Partial<CumulativeItemDraft>) => void;
  onOpenBindingPicker: (itemId: string) => void;
  onChangeBindingSearch: (q: string) => void;
  onToggleTaskLink: (itemId: string, taskUid: number) => void;
  onLocateTask: (uid: number) => void;
  onSelectTaskForDrawer: (uid: number) => void;
  onStartEdit: (item: CumulativeEstimateItem) => void;
  onChangeEditForm: (patch: Partial<EditFormState>) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onRequestDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  displayMoneyRub: (amount: number) => string;
}

function FragmentSection({
  section,
  isCollapsed,
  selectedMonth,
  inputMode,
  hidePrices,
  canEdit,
  contractorMap,
  contractors,
  taskMap,
  metricsById,
  bindingPickerItemId,
  bindingSearch,
  bindingPickerCandidates,
  editingItemId,
  editForm,
  editError,
  confirmDeleteId,
  onToggleSection,
  onUpdateMonthlyFact,
  onResetMonthlyAuto,
  onUpdateItem,
  onOpenBindingPicker,
  onChangeBindingSearch,
  onToggleTaskLink,
  onLocateTask,
  onSelectTaskForDrawer,
  onStartEdit,
  onChangeEditForm,
  onSaveEdit,
  onCancelEdit,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  displayMoneyRub,
}: SectionBundleProps) {
  return (
    <>
      {/* Collapsible Section Header Row with Auto-Computed Subtotals */}
      <tr
        onClick={onToggleSection}
        className="bg-slate-50 hover:bg-slate-100/90 cursor-pointer font-bold text-[#111] border-t border-slate-300 align-top"
      >
        <td className="sticky left-0 z-20 bg-slate-50 px-2.5 py-2.5 w-[124px] min-w-[124px] max-w-[124px] border-r border-slate-200">
          <div className="flex items-center gap-1.5">
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4 text-slate-700 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-700 shrink-0" />
            )}
            <span className="font-mono text-blue-700">{section.code}</span>
          </div>
        </td>
        <td className="sticky left-[124px] z-20 bg-slate-50 px-2.5 py-2.5 w-[290px] min-w-[290px] max-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
          <span className="text-sm font-bold text-[#111] whitespace-normal break-words leading-snug block">
            {section.title}
          </span>
        </td>
        <td colSpan={3} className="px-2.5 py-2.5 border-r border-slate-200 text-xs font-normal text-slate-700 whitespace-normal">
          {section.rows.length} поз. · выполн.: {section.completedCount}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {displayMoneyRub(section.costNoVat)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {displayMoneyRub(section.vatAmount)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {displayMoneyRub(section.costWithVat)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-slate-600 font-normal">
          Итого раздел
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
          {displayMoneyRub(section.cumulativeFact)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums text-blue-800 bg-blue-50/40 whitespace-nowrap">
          {displayMoneyRub(section.monthFact)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {displayMoneyRub(section.scheduleFact)}
        </td>
        <td
          className={`px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap ${
            Math.abs(section.deviation) < 1000
              ? 'text-emerald-700'
              : section.deviation > 0
                ? 'text-amber-700'
                : 'text-red-700'
          }`}
        >
          {section.deviation > 0 ? '+' : ''}
          {displayMoneyRub(section.deviation)}
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {section.percent.toFixed(1).replace('.', ',')}%
        </td>
        <td className="px-2.5 py-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
          {displayMoneyRub(section.remaining)}
        </td>
        <td colSpan={3} className="px-2.5 py-2.5" />
      </tr>

      {/* Section Positions */}
      {!isCollapsed &&
        section.rows.map((item) => {
          const contractor = contractorMap.get(item.contractorId);
          const m = metricsById.get(item.id);
          const cumulativeFact = m ? m.effectiveCumulativeFact : 0;
          const scheduleFact = m ? m.scheduleFactRub : 0;
          const deviation = m ? m.deviationRub : 0;
          const pct = m ? m.percent : 0;
          const remaining = m ? m.remainingRub : item.costNoVat;
          const isCompleted = m?.isCompleted ?? false;
          const status: CumulativeRowStatus = m?.status ?? 'Не начато';

          const monthFactRub = item.monthlyFacts?.[selectedMonth] ?? 0;
          const autoFactRub = item.autoMonthlyFacts?.[selectedMonth] ?? 0;
          const isManualMonth = Boolean(item.manualMonthlyMonths?.[selectedMonth]);
          const monthQty =
            item.unitPriceNoVat > 0
              ? Number((monthFactRub / item.unitPriceNoVat).toFixed(2))
              : 0;
          const isPickerOpen = bindingPickerItemId === item.id;
          const isEditing = editingItemId === item.id && editForm !== null;
          const isConfirmDelete = confirmDeleteId === item.id;

          if (isEditing && editForm) {
            const editQty = parseFlexibleNumber(editForm.quantityStr) ?? 0;
            const editPrice = parseFlexibleNumber(editForm.unitPriceStr) ?? 0;
            const editNoVat = Math.round(editQty * editPrice);
            return (
              <tr key={item.id} className="bg-blue-50/70 border-y border-blue-300">
                <td colSpan={18} className="p-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-900">
                        Редактирование позиции {item.cbsCode}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onSaveEdit}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Сохранить</span>
                        </button>
                        <button
                          type="button"
                          onClick={onCancelEdit}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 text-[#111] rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Отмена</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-7 gap-2 text-xs">
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Раздел
                        </span>
                        <select
                          value={editForm.sectionId}
                          onChange={(e) =>
                            onChangeEditForm({
                              sectionId: e.target.value as CumulativeSectionId,
                            })
                          }
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                        >
                          {CUMULATIVE_SECTIONS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.code}. {s.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Код CBS
                        </span>
                        <input
                          type="text"
                          value={editForm.cbsCode}
                          onChange={(e) => onChangeEditForm({ cbsCode: e.target.value })}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono text-[#111] outline-none focus:border-blue-600"
                        />
                      </label>

                      <label className="md:col-span-2 block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Наименование
                        </span>
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) => onChangeEditForm({ name: e.target.value })}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                        />
                      </label>

                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Ед. изм. / Кол-во
                        </span>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={editForm.unit}
                            onChange={(e) => onChangeEditForm({ unit: e.target.value })}
                            className="w-16 px-2 py-1 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editForm.quantityStr}
                            onChange={(e) =>
                              onChangeEditForm({ quantityStr: e.target.value })
                            }
                            className="flex-1 min-w-0 px-2 py-1 bg-white border border-slate-300 rounded font-mono text-right text-[#111] outline-none focus:border-blue-600"
                          />
                        </div>
                      </label>

                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Цена без НДС ₽
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editForm.unitPriceStr}
                          onChange={(e) =>
                            onChangeEditForm({ unitPriceStr: e.target.value })
                          }
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono text-right text-[#111] outline-none focus:border-blue-600"
                        />
                      </label>

                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                          Подрядчик (Итого: {displayMoneyRub(editNoVat)})
                        </span>
                        <select
                          value={editForm.contractorId}
                          onChange={(e) =>
                            onChangeEditForm({ contractorId: e.target.value })
                          }
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                        >
                          {contractors.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {editError && (
                      <div className="text-xs font-semibold text-red-700">{editError}</div>
                    )}
                  </div>
                </td>
              </tr>
            );
          }

          const rowBgClass = isCompleted
            ? 'bg-emerald-50 hover:bg-emerald-100/70'
            : 'bg-white hover:bg-slate-50';
          const stickyCellBg = isCompleted ? 'bg-emerald-50' : 'bg-white';

          const deviationSignificant = Math.abs(deviation) >= 1000;

          return (
            <tr key={item.id} className={`${rowBgClass} align-top`}>
              <td
                className={`sticky left-0 z-20 ${stickyCellBg} px-2.5 py-2 w-[124px] min-w-[124px] max-w-[124px] border-r border-slate-200 font-mono font-semibold text-blue-700 whitespace-nowrap`}
              >
                <div className="inline-flex items-center gap-1">
                  {isCompleted && (
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      aria-label="Выполнено"
                    />
                  )}
                  <span>{item.cbsCode}</span>
                </div>
              </td>
              <td
                className={`sticky left-[124px] z-20 ${stickyCellBg} px-2 py-1.5 w-[290px] min-w-[290px] max-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] text-[#111] leading-snug whitespace-normal break-words`}
              >
                {canEdit ? (
                  <TextDraftInput
                    multiline
                    value={item.name}
                    ariaLabel={`Наименование ${item.cbsCode}`}
                    onCommit={(nextName) => onUpdateItem(item.id, { name: nextName })}
                    className="w-full px-1.5 py-1 text-xs text-[#111] bg-white/90 border border-slate-300 rounded focus:border-blue-600 outline-none"
                  />
                ) : (
                  <span className="whitespace-normal break-words block">{item.name}</span>
                )}
              </td>
              <td className="px-1.5 py-1.5 border-r border-slate-200 text-[#111] whitespace-nowrap">
                {canEdit ? (
                  <TextDraftInput
                    value={item.unit}
                    ariaLabel={`Единица измерения ${item.cbsCode}`}
                    onCommit={(nextUnit) => onUpdateItem(item.id, { unit: nextUnit })}
                    className="w-16 px-1.5 py-1 text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none"
                  />
                ) : (
                  item.unit
                )}
              </td>
              <td className="px-1.5 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
                {canEdit ? (
                  <NumericDraftInput
                    value={item.quantity}
                    ariaLabel={`Количество ${item.cbsCode}`}
                    isDecimal
                    onCommit={(nextQty) => {
                      if (nextQty > 0) onUpdateItem(item.id, { quantity: nextQty });
                    }}
                    className="w-24 px-1.5 py-1 text-right font-mono tabular-nums text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none"
                  />
                ) : (
                  formatNumberRu(item.quantity)
                )}
              </td>
              <td className="px-1.5 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap">
                {hidePrices ? (
                  <span className="font-mono text-slate-500">—</span>
                ) : canEdit ? (
                  <NumericDraftInput
                    value={item.unitPriceNoVat}
                    ariaLabel={`Цена без НДС ${item.cbsCode}`}
                    onCommit={(nextPrice) =>
                      onUpdateItem(item.id, { unitPriceNoVat: Math.max(0, nextPrice) })
                    }
                    className="w-28 px-1.5 py-1 text-right font-mono tabular-nums text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none"
                  />
                ) : (
                  displayMoneyRub(item.unitPriceNoVat)
                )}
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums font-semibold whitespace-nowrap bg-slate-50/50"
              >
                {displayMoneyRub(item.costNoVat)}
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap bg-slate-50/50"
              >
                {displayMoneyRub(item.vatAmount)}
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap bg-slate-50/50"
              >
                {displayMoneyRub(item.costWithVat)}
              </td>
              <td className="px-1.5 py-1.5 border-r border-slate-200 text-[#111] leading-snug whitespace-normal break-words">
                {canEdit ? (
                  <select
                    aria-label={`Подрядчик ${item.cbsCode}`}
                    value={item.contractorId}
                    onChange={(e) =>
                      onUpdateItem(item.id, { contractorId: e.target.value })
                    }
                    className="w-44 px-1.5 py-1 text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none cursor-pointer"
                  >
                    {contractors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : contractor ? (
                  <span className="whitespace-normal break-words block">{contractor.name}</span>
                ) : (
                  '—'
                )}
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums font-semibold text-emerald-800 whitespace-nowrap bg-slate-50/50"
              >
                {displayMoneyRub(cumulativeFact)}
              </td>
              <td className="px-2.5 py-1.5 border-r border-slate-200 text-right bg-blue-50/30">
                {hidePrices && inputMode === 'rub' ? (
                  <span className="font-mono text-slate-500">—</span>
                ) : (
                  <div className="flex flex-col items-end gap-0.5">
                    <NumericDraftInput
                      value={inputMode === 'rub' ? monthFactRub : monthQty}
                      disabled={!canEdit}
                      disabledTitle="только чтение — недоступно для вашей роли"
                      ariaLabel={
                        inputMode === 'rub'
                          ? `Выполнено за месяц в рублях: ${item.cbsCode}`
                          : `Объём за месяц: ${item.cbsCode}`
                      }
                      isDecimal={inputMode === 'qty'}
                      onCommit={(num) => {
                        if (!canEdit) return;
                        if (inputMode === 'rub') {
                          onUpdateMonthlyFact(item.id, selectedMonth, Math.round(num));
                        } else {
                          onUpdateMonthlyFact(
                            item.id,
                            selectedMonth,
                            Math.round(num * item.unitPriceNoVat)
                          );
                        }
                      }}
                      className="w-36 px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                    />
                    {inputMode === 'qty' && monthFactRub > 0 && (
                      <span className="text-[10px] font-mono tabular-nums text-slate-600">
                        = {displayMoneyRub(monthFactRub)}
                      </span>
                    )}
                    {inputMode === 'rub' && monthFactRub > 0 && item.unitPriceNoVat > 0 && (
                      <span className="text-[10px] font-mono tabular-nums text-slate-600">
                        ≈ {monthQty} {item.unit}
                      </span>
                    )}
                    {isManualMonth ? (
                      <div className="flex flex-wrap items-center justify-end gap-1 pt-0.5">
                        <span className="text-[10px] font-semibold text-amber-800">
                          ручной ввод
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onResetMonthlyAuto(item.id, selectedMonth)}
                            title={`Восстановить значение из графика (${displayMoneyRub(autoFactRub)})`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Вернуть авторасчёт</span>
                          </button>
                        )}
                      </div>
                    ) : autoFactRub > 0 ? (
                      <span className="text-[10px] font-medium text-blue-700">
                        авто из графика
                      </span>
                    ) : null}
                  </div>
                )}
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap bg-slate-50/50"
              >
                <div className="font-semibold text-[#111]">
                  {displayMoneyRub(scheduleFact)}
                </div>
                {m && m.linkedCount > 0 && (
                  <div className="text-[10px] text-slate-600">
                    график: {(m.scheduleProgressRatio * 100).toFixed(0)}%
                  </div>
                )}
              </td>
              <td
                title="считается автоматически: разница между накопительным фактом в смете и фактом из графика (Смета − График)"
                className={`px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap ${
                  !deviationSignificant
                    ? 'text-emerald-700 font-medium bg-slate-50/50'
                    : deviation > 0
                      ? 'text-amber-800 bg-amber-50/70 font-semibold'
                      : 'text-red-700 bg-red-50/70 font-semibold'
                }`}
              >
                {deviation > 0 ? '+' : ''}
                {displayMoneyRub(deviation)}
              </td>
              <td
                title="считается автоматически"
                className="px-2 py-2 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap bg-slate-50/50"
              >
                <div className="font-semibold">{pct.toFixed(1).replace('.', ',')}%</div>
                <div className="w-14 h-1 bg-slate-200 rounded-full overflow-hidden ml-auto mt-1">
                  <div
                    className={`h-full ${
                      isCompleted ? 'bg-emerald-600' : 'bg-blue-600'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap bg-slate-50/50"
              >
                <span className={isCompleted ? 'text-emerald-700 font-semibold' : ''}>
                  {displayMoneyRub(remaining)}
                </span>
              </td>
              <td
                title="считается автоматически"
                className="px-2.5 py-2 border-r border-slate-200 whitespace-nowrap bg-slate-50/50"
              >
                {status === 'Выполнено' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Выполнено</span>
                  </span>
                ) : status === 'В работе' ? (
                  <span className="font-semibold text-blue-700">В работе</span>
                ) : (
                  <span className="text-slate-600">Не начато</span>
                )}
              </td>
              <td className="px-2.5 py-2 border-r border-slate-200 relative min-w-[260px] max-w-[320px]">
                <div className="space-y-1">
                  {item.linkedTaskUids.length === 0 ? (
                    <span className="text-[11px] text-slate-500">Не привязано</span>
                  ) : (
                    item.linkedTaskUids.map((uid) => {
                      const t = taskMap.get(uid);
                      if (!t) return null;
                      return (
                        <div
                          key={uid}
                          className="flex items-start justify-between gap-1 text-[11px] leading-snug"
                        >
                          <button
                            type="button"
                            onClick={() => onLocateTask(uid)}
                            title={`Открыть работу ${t.path} ${t.name} на диаграмме Ганта`}
                            className="inline-flex items-start gap-1 text-left text-blue-700 hover:underline cursor-pointer min-w-0 flex-1"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="whitespace-normal break-words">
                              <span className="font-mono font-semibold mr-1">{t.path}</span>
                              <span>{t.name}</span>{' '}
                              <span
                                className={`font-mono text-[10px] ${
                                  t.progress >= 100
                                    ? 'text-emerald-700 font-bold'
                                    : 'text-slate-600'
                                }`}
                              >
                                ({t.progress}%)
                              </span>
                            </span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => onSelectTaskForDrawer(uid)}
                              className="text-[10px] text-slate-600 hover:text-[#111] cursor-pointer"
                              title="Карточка задачи"
                            >
                              инфо
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => onToggleTaskLink(item.id, uid)}
                                title="Отвязать работу"
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onOpenBindingPicker(item.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer pt-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isPickerOpen ? 'Закрыть выбор' : 'Привязать WBS'}</span>
                    </button>
                  )}
                </div>

                {/* Inline Task Picker Dropdown */}
                {isPickerOpen && canEdit && (
                  <div className="mt-1.5 p-2 bg-white border border-slate-300 rounded-md shadow-md w-80 space-y-1.5 z-20 relative">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-[#111] flex items-center gap-1">
                        <Link2 className="w-3 h-3 text-blue-600" />
                        Привязать работу графика
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenBindingPicker(item.id)}
                        className="text-slate-400 hover:text-[#111] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={bindingSearch}
                      onChange={(e) => onChangeBindingSearch(e.target.value)}
                      placeholder="Поиск по WBS или названию..."
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:border-blue-600 outline-none"
                      autoFocus
                    />
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                      {bindingPickerCandidates.map((cand) => {
                        const checked = item.linkedTaskUids.includes(cand.uid);
                        return (
                          <button
                            key={cand.uid}
                            type="button"
                            onClick={() => onToggleTaskLink(item.id, cand.uid)}
                            className={`w-full px-1.5 py-1 text-left text-[11px] flex items-start justify-between gap-2 hover:bg-blue-50 cursor-pointer ${
                              checked ? 'bg-blue-50/70 font-semibold text-blue-800' : 'text-[#111]'
                            }`}
                          >
                            <span className="whitespace-normal break-words leading-snug">
                              <span className="font-mono text-blue-700 mr-1">{cand.path}</span>
                              {cand.name}
                            </span>
                            <span className="shrink-0 font-mono text-[10px]">
                              {checked ? '✓' : '+'}
                            </span>
                          </button>
                        );
                      })}
                      {bindingPickerCandidates.length === 0 && (
                        <div className="py-2 text-center text-[11px] text-slate-500">
                          Работы не найдены
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </td>
              <td className="px-2.5 py-2 text-right whitespace-nowrap">
                {!canEdit ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400"
                    title="Только чтение — недоступно для вашей роли"
                  >
                    <Lock className="w-3 h-3" />
                  </span>
                ) : isConfirmDelete ? (
                  <div className="inline-flex items-center gap-1">
                    <span className="text-[11px] font-semibold text-red-700">Удалить?</span>
                    <button
                      type="button"
                      onClick={() => onConfirmDelete(item.id)}
                      className="px-1.5 py-0.5 text-[11px] font-semibold bg-red-600 text-white rounded hover:bg-red-700 cursor-pointer"
                    >
                      Да
                    </button>
                    <button
                      type="button"
                      onClick={onCancelDelete}
                      className="px-1.5 py-0.5 text-[11px] bg-white border border-slate-300 text-[#111] rounded hover:bg-slate-100 cursor-pointer"
                    >
                      Нет
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onStartEdit(item)}
                      title="Редактировать позицию"
                      aria-label={`Редактировать ${item.cbsCode}`}
                      className="p-1 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(item.id)}
                      title="Удалить позицию"
                      aria-label={`Удалить ${item.cbsCode}`}
                      className="p-1 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
    </>
  );
}
