import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  Contractor,
  EstimateLine,
  LinkType,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  formatDateRu,
  formatNumberRu,
  getTaskFactFinish,
  getTaskFactStart,
  getTaskHierarchyTrail,
  getTaskStatus,
  getTaskStatusLabel,
} from '../utils/projectEngine';
import {
  type CalendarAnchorRect,
  CalendarGridPopover,
  DatePickerButton,
} from './DatePickerPopover';
import { MethodologyPanel } from './MethodologyPanel';
import { ProgressControlPopover } from './ProgressControlPopover';
import { SearchableSelect } from './SearchableSelect';
import { TaskLinksPopover } from './TaskLinksPopover';

interface TasksViewProps {
  tasks: Task[];
  team: TeamMember[];
  contractors: Contractor[];
  estimateLines: EstimateLine[];
  conflicts: ScheduleConflict[];
  criticalSet: Set<number>;
  successorsMap?: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>;
  initialFilter?: string;
  initialSectionFilter?: string | null;
  onClearSectionFilter?: () => void;
  onSelectTaskForDrawer: (uid: number) => void;
  onLocateOnGantt: (uid: number) => void;
  onUpdateTaskFields: (uid: number, patch: Partial<Task>) => void;
  onUpdateTaskDates: (uid: number, start: string, finish: string) => void;
  onCreateLink?: (predUid: number, succUid: number, type: LinkType) => void;
  onDeleteLink?: (predUid: number, succUid: number) => void;
  onAddTask: (newTask: {
    parentUid: number;
    afterUid?: number;
    name: string;
    start: string;
    finish: string;
    responsibleId: string;
    contractorId: string;
    budget: number;
    milestone: boolean;
  }) => void;
  onDeleteTask: (uid: number) => void;
}

type FilterKey =
  | 'all'
  | 'overdue'
  | 'in_progress'
  | 'completed'
  | 'planned'
  | 'critical'
  | 'conflicts';

type InlineField = 'start' | 'finish' | 'factStart' | 'factFinish' | 'progress';

const PAGE_SIZE = 60;

export function TasksView({
  tasks,
  team,
  contractors,
  estimateLines,
  conflicts,
  criticalSet,
  successorsMap,
  initialFilter,
  initialSectionFilter,
  onClearSectionFilter,
  onSelectTaskForDrawer,
  onLocateOnGantt,
  onUpdateTaskFields,
  onUpdateTaskDates,
  onCreateLink,
  onDeleteLink,
  onAddTask,
  onDeleteTask,
}: TasksViewProps) {
  const { currentUser, permissions } = useAuth();
  const { hidePrices, displayCompactRub } = useDisplayPreferences();
  const isForeman = currentUser?.role === 'foreman';
  const canEditSchedule = permissions.canEditSchedule;
  const canEditTasks = permissions.canEditTasks;
  const canEditTeamAssignments = permissions.canEditTeamAssignments;
  const canEditEstimate = permissions.canEditEstimate;
  const canEditLinks = Boolean(
    permissions.canEditLinks && successorsMap && onCreateLink && onDeleteLink
  );
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterKey>(
    (initialFilter as FilterKey) || 'all'
  );
  const [sectionFilter, setSectionFilter] = useState<string | null>(
    initialSectionFilter || null
  );
  const [onlyLeaves, setOnlyLeaves] = useState(false);
  const [page, setPage] = useState(1);

  const [activePopover, setActivePopover] = useState<{
    uid: number;
    field: InlineField;
    rect: CalendarAnchorRect;
  } | null>(null);
  const [linksPopover, setLinksPopover] = useState<{
    uid: number;
    mode: 'preds' | 'succs';
    rect: CalendarAnchorRect;
  } | null>(null);
  const [flashedUid, setFlashedUid] = useState<number | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const stickyHScrollRef = useRef<HTMLDivElement>(null);
  const syncHScrollLockRef = useRef(false);
  const [tableScrollWidth, setTableScrollWidth] = useState(1840);

  const [confirmDeleteUid, setConfirmDeleteUid] = useState<number | null>(null);
  const [renameModalTask, setRenameModalTask] = useState<Task | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    task: Task;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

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
  }, [tasks.length, statusFilter, sectionFilter, onlyLeaves, query, page]);

  // New Task Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newAfterUid, setNewAfterUid] = useState<number | undefined>(undefined);
  const summarySections = useMemo(
    () => tasks.filter((t) => t.summary && t.level <= 4),
    [tasks]
  );

  const [newParentUid, setNewParentUid] = useState<string>('958');
  const sectionOptions = useMemo(() => {
    const base = summarySections.map((s) => ({
      value: String(s.uid),
      label: `${s.path} ${s.name}`,
      sublabel: `Уровень ${s.level}`,
    }));
    const selectedNum = Number(newParentUid);
    if (
      selectedNum &&
      !summarySections.some((s) => s.uid === selectedNum)
    ) {
      const customParent = tasks.find((t) => t.uid === selectedNum);
      if (customParent) {
        base.unshift({
          value: String(customParent.uid),
          label: `${customParent.path} ${customParent.name}`,
          sublabel: `Подзадача в ${customParent.path}`,
        });
      }
    }
    return base;
  }, [summarySections, newParentUid, tasks]);
  const [newName, setNewName] = useState('');
  const [newStart, setNewStart] = useState(REPORT_DATE);
  const [newFinish, setNewFinish] = useState('2025-02-20');
  const [newResp, setNewResp] = useState(team[0]?.id || 'pm');
  const [newContractor, setNewContractor] = useState(contractors[0]?.id || 'gen');
  const [newBudget, setNewBudget] = useState('1500000');
  const [newMilestone, setNewMilestone] = useState(false);

  useEffect(() => {
    if (initialFilter) {
      setStatusFilter(initialFilter as FilterKey);
      setPage(1);
    }
  }, [initialFilter]);

  useEffect(() => {
    if (initialSectionFilter !== undefined) {
      setSectionFilter(initialSectionFilter);
      setPage(1);
    }
  }, [initialSectionFilter]);

  const conflictUids = useMemo(() => {
    const s = new Set<number>();
    for (const c of conflicts) s.add(c.taskUid);
    return s;
  }, [conflicts]);

  const teamOptions = useMemo(
    () => [
      { value: '', label: 'Не назначен', sublabel: 'Без ответственного' },
      ...team.map((m) => ({ value: m.id, label: m.name, sublabel: m.role })),
    ],
    [team]
  );

  const contractorOptions = useMemo(
    () => [
      { value: '', label: 'Не назначен', sublabel: 'Без подрядчика' },
      ...contractors.map((c) => ({ value: c.id, label: c.name, sublabel: c.role })),
    ],
    [contractors]
  );

  const estimateOptions = useMemo(
    () =>
      estimateLines.map((e) => ({
        value: e.id,
        label: `${e.code} · ${e.name}`,
        sublabel: e.chapter,
      })),
    [estimateLines]
  );

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (sectionFilter && t.path !== sectionFilter && !t.path.startsWith(`${sectionFilter}.`)) {
        return false;
      }
      if (onlyLeaves && t.summary) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.path.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter === 'critical') return criticalSet.has(t.uid);
      if (statusFilter === 'conflicts') return conflictUids.has(t.uid);
      if (statusFilter !== 'all') {
        return getTaskStatus(t) === statusFilter;
      }
      return true;
    });
  }, [tasks, query, statusFilter, sectionFilter, onlyLeaves, criticalSet, conflictUids]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredTasks, safePage]
  );

  const taskByUid = useMemo(() => new Map(tasks.map((t) => [t.uid, t])), [tasks]);

  const triggerFlash = (uid: number) => {
    setFlashedUid(uid);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashedUid(null), 1000);
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const jumpToTaskRow = (targetUid: number) => {
    let idx = filteredTasks.findIndex((t) => t.uid === targetUid);
    if (idx === -1) {
      // Clear restrictive filters so predecessor is guaranteed visible
      setQuery('');
      setStatusFilter('all');
      setSectionFilter(null);
      setOnlyLeaves(false);
      idx = tasks.findIndex((t) => t.uid === targetUid);
    }
    if (idx >= 0) {
      const targetPage = Math.floor(idx / PAGE_SIZE) + 1;
      setPage(targetPage);
      triggerFlash(targetUid);
      window.setTimeout(() => {
        const el = document.querySelector(`[data-tasks-row="${targetUid}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    }
  };

  const openAddModalWith = (opts?: {
    parentUid?: number;
    afterUid?: number;
    templateTask?: Task;
  }) => {
    const fallbackParent =
      summarySections.some((s) => String(s.uid) === newParentUid)
        ? Number(newParentUid)
        : summarySections[0]?.uid ?? tasks[0]?.uid ?? 1;
    setNewParentUid(String(opts?.parentUid ?? fallbackParent));
    setNewAfterUid(opts?.afterUid);
    if (opts?.templateTask) {
      setNewStart(opts.templateTask.start || REPORT_DATE);
      setNewFinish(opts.templateTask.finish || '2025-02-20');
      if (opts.templateTask.responsibleId) setNewResp(opts.templateTask.responsibleId);
      if (opts.templateTask.contractorId) setNewContractor(opts.templateTask.contractorId);
    }
    setShowAddModal(true);
  };

  const openPopoverForCell = (
    e: React.MouseEvent<HTMLElement>,
    uid: number,
    field: InlineField
  ) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    setActivePopover({
      uid,
      field,
      rect: {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      },
    });
  };

  const filterButtons: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: 'Все' },
    { key: 'overdue', label: 'Просрочены' },
    { key: 'in_progress', label: 'В работе' },
    { key: 'completed', label: 'Завершены' },
    { key: 'planned', label: 'По плану' },
    { key: 'critical', label: 'Критические' },
    { key: 'conflicts', label: `Конфликты (${conflictUids.size})` },
  ];

  return (
    <div className="space-y-3">
      <MethodologyPanel moduleId="tasks" />

      {/* Search, Filters & Add Task */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative w-64 max-w-full">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Поиск по названию или WBS (1.1.4.2)..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {filterButtons.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => {
                  setStatusFilter(f.key);
                  setPage(1);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer whitespace-nowrap ${
                  statusFilter === f.key
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
            {sectionFilter && (
              <button
                type="button"
                onClick={() => {
                  setSectionFilter(null);
                  onClearSectionFilter?.();
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 rounded cursor-pointer whitespace-nowrap"
                title="Сбросить фильтр по разделу"
              >
                <span>Раздел: {sectionFilter}</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyLeaves}
              onChange={(e) => {
                setOnlyLeaves(e.target.checked);
                setPage(1);
              }}
              className="accent-blue-600 rounded"
            />
            <span>Только листовые</span>
          </label>
          <span className="font-mono text-slate-500 tabular-nums">
            Найдено: {formatNumberRu(filteredTasks.length)}
          </span>
          <button
            type="button"
            disabled={!canEditTasks}
            title={!canEditTasks ? 'недоступно для вашей роли' : undefined}
            onClick={() => {
              if (!canEditTasks) return;
              openAddModalWith();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Задача</span>
          </button>
        </div>
      </div>

      {/* High-density Enterprise Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden text-[#111]">
        <div
          ref={tableScrollRef}
          onScroll={() => {
            if (syncHScrollLockRef.current) return;
            const tEl = tableScrollRef.current;
            const hEl = stickyHScrollRef.current;
            if (!tEl || !hEl) return;
            syncHScrollLockRef.current = true;
            hEl.scrollLeft = tEl.scrollLeft;
            requestAnimationFrame(() => {
              syncHScrollLockRef.current = false;
            });
          }}
          className="overflow-x-auto overflow-y-scroll max-h-[62vh] min-h-[380px] always-scrollbar"
        >
          <table className="w-full text-left border-collapse min-w-[2020px]">
            <thead className="sticky top-0 z-30 bg-slate-100 shadow-[0_1px_0_0_#cbd5e1]">
              <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-[#111] leading-tight">
                <th className="sticky left-0 z-40 bg-slate-100 py-2.5 px-3 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-300 whitespace-normal">
                  WBS
                </th>
                <th className="sticky left-[96px] z-40 bg-slate-100 py-2.5 px-3 w-[290px] min-w-[290px] max-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] whitespace-normal">
                  Наименование работы
                </th>
                <th className="py-2.5 px-2.5 min-w-[220px] border-r border-slate-300 whitespace-normal">
                  Блок
                </th>
                <th className="py-2.5 px-2.5 min-w-[220px] border-r border-slate-300 whitespace-normal">
                  Предшественники
                </th>
                <th className="py-2.5 px-2.5 min-w-[220px] border-r border-slate-300 whitespace-normal">
                  Последователи
                </th>
                <th className="py-2.5 px-2 w-[96px] min-w-[96px] border-r border-slate-300 whitespace-normal">
                  План нач.
                </th>
                <th className="py-2.5 px-2 w-[96px] min-w-[96px] border-r border-slate-300 whitespace-normal">
                  План ок.
                </th>
                <th className="py-2.5 px-2 w-[96px] min-w-[96px] border-r border-slate-300 whitespace-normal">
                  Факт нач.
                </th>
                <th className="py-2.5 px-2 w-[96px] min-w-[96px] border-r border-slate-300 whitespace-normal">
                  Факт ок.
                </th>
                <th className="py-2.5 px-2 w-16 text-right border-r border-slate-300 whitespace-normal">
                  %
                </th>
                <th className="py-2.5 px-2 w-24 border-r border-slate-300 whitespace-normal">
                  Статус
                </th>
                <th className="py-2.5 px-2 w-40 border-r border-slate-300 whitespace-normal">
                  Ответственный
                </th>
                <th className="py-2.5 px-2 w-40 border-r border-slate-300 whitespace-normal">
                  Подрядчик
                </th>
                {!isForeman && (
                  <th className="py-2.5 px-2 w-44 border-r border-slate-300 whitespace-normal">
                    Сметная строка
                  </th>
                )}
                {!isForeman && (
                  <th className="py-2.5 px-2.5 w-32 text-right border-r border-slate-300 whitespace-normal">
                    План / Факт
                  </th>
                )}
                <th className="py-2.5 px-2 w-20 text-center whitespace-normal">+ / ✕</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm text-[#111]">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={isForeman ? 14 : 16} className="py-12 text-center text-slate-700">
                    Задачи по заданным критериям не найдены
                  </td>
                </tr>
              ) : (
                pageRows.map((t) => {
                  const status = getTaskStatus(t);
                  const statusLabel = getTaskStatusLabel(status);
                  const hasConflict = conflictUids.has(t.uid);
                  const fStart = getTaskFactStart(t);
                  const fFinish = getTaskFactFinish(t);
                  const trail = getTaskHierarchyTrail(t, taskByUid);
                  const preds = t.preds ?? [];
                  const succs = successorsMap?.get(t.uid) ?? [];
                  const isFlashed = flashedUid === t.uid;

                  const statusCls =
                    status === 'completed'
                      ? 'text-emerald-700 font-semibold'
                      : status === 'overdue'
                        ? 'text-red-700 font-semibold'
                        : status === 'in_progress'
                          ? 'text-blue-700 font-semibold'
                          : 'text-slate-700';

                  const renderDateTd = (
                    field: 'start' | 'finish' | 'factStart' | 'factFinish',
                    val: string
                  ) => {
                    const locked =
                      t.summary || !canEditSchedule || (field === 'finish' && t.milestone);
                    return (
                      <td
                        onClick={(e) => {
                          if (locked) return;
                          openPopoverForCell(e, t.uid, field);
                        }}
                        title={
                          !canEditSchedule
                            ? 'недоступно для вашей роли'
                            : t.summary
                              ? 'Сводная дата считается автоматически'
                              : 'Нажмите, чтобы выбрать дату из календаря'
                        }
                        className="py-2 px-2 border-r border-slate-200 font-mono text-xs text-[#111] tabular-nums whitespace-nowrap align-top"
                      >
                        <span
                          className={
                            locked
                              ? 'text-slate-600'
                              : 'inline-block px-1.5 py-0.5 rounded hover:bg-blue-50 hover:text-blue-700 cursor-pointer'
                          }
                        >
                          {val ? formatDateRu(val) : '—'}
                        </span>
                      </td>
                    );
                  };

                  const stickyTdBg = isFlashed
                    ? 'bg-emerald-100'
                    : t.summary
                      ? 'bg-slate-50'
                      : 'bg-white';

                  const canEditRowLinks = canEditLinks && !t.summary;

                  const openLinksPopoverForCell = (
                    e: React.MouseEvent<HTMLElement>,
                    mode: 'preds' | 'succs'
                  ) => {
                    if (!canEditRowLinks) return;
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    setActivePopover(null);
                    setLinksPopover({
                      uid: t.uid,
                      mode,
                      rect: {
                        left: r.left,
                        top: r.top,
                        right: r.right,
                        bottom: r.bottom,
                        width: r.width,
                        height: r.height,
                      },
                    });
                  };

                  return (
                    <tr
                      key={t.uid}
                      data-tasks-row={t.uid}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          x: Math.min(e.clientX, window.innerWidth - 240),
                          y: Math.min(e.clientY, window.innerHeight - 200),
                          task: t,
                        });
                      }}
                      className={`align-top transition-colors duration-300 ${
                        isFlashed
                          ? 'bg-emerald-100/90'
                          : t.summary
                            ? 'bg-slate-50/70 hover:bg-slate-100/80'
                            : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-20 ${stickyTdBg} py-2 px-3 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-200 font-mono text-xs text-[#111] tabular-nums whitespace-nowrap align-top`}
                      >
                        <button
                          type="button"
                          onClick={() => onLocateOnGantt(t.uid)}
                          className="hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                          title="Показать на диаграмме Ганта"
                        >
                          <span>{t.path}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </button>
                      </td>
                      <td
                        className={`sticky left-[96px] z-20 ${stickyTdBg} py-2 px-3 w-[290px] min-w-[290px] max-w-[290px] border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] align-top`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTaskForDrawer(t.uid)}
                          className={`text-left hover:text-blue-700 flex items-start gap-1.5 cursor-pointer w-full min-w-0 leading-snug ${
                            t.summary ? 'font-bold text-[#111]' : 'text-[#111]'
                          }`}
                          style={{ paddingLeft: `${Math.min(t.level, 6) * 8}px` }}
                        >
                          <span className="whitespace-normal break-words">{t.name}</span>
                          {hasConflict && (
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                          )}
                        </button>
                      </td>

                      {/* Блок (Hierarchy trail) */}
                      <td
                        className="py-2 px-2.5 border-r border-slate-200 text-xs text-slate-600 min-w-[220px] max-w-[280px] align-top"
                        title={trail.pathLabel}
                      >
                        <span className="whitespace-normal break-words leading-snug block">
                          {trail.pathLabel || 'Корень проекта'}
                        </span>
                      </td>

                      {/* Предшественники */}
                      <td
                        onClick={(e) => openLinksPopoverForCell(e, 'preds')}
                        title={
                          canEditRowLinks
                            ? 'Нажмите, чтобы добавить или изменить предшественников'
                            : undefined
                        }
                        className={`py-1.5 px-2.5 border-r border-slate-200 min-w-[220px] max-w-[280px] align-top ${
                          canEditRowLinks ? 'hover:bg-blue-50/40 cursor-pointer' : ''
                        }`}
                      >
                        {preds.length === 0 ? (
                          <div className="flex items-center justify-between gap-1 text-xs">
                            <span className="text-slate-400">—</span>
                            {canEditRowLinks && (
                              <span className="text-[11px] font-semibold text-blue-700 hover:underline">
                                + Связь
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1">
                            {preds.map((p) => {
                              const pt = taskByUid.get(p.uid);
                              if (!pt) return null;
                              return (
                                <div
                                  key={`${p.uid}-${p.type}`}
                                  className="flex items-start justify-between gap-1 text-xs leading-snug"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      jumpToTaskRow(pt.uid);
                                    }}
                                    title={`Перейти к предшественнику: ${pt.path} ${pt.name} (${p.type})`}
                                    className="text-left text-blue-700 hover:text-blue-900 hover:underline whitespace-normal break-words cursor-pointer flex-1 min-w-0"
                                  >
                                    <span className="font-mono font-semibold">{pt.path}</span>{' '}
                                    <span className="font-mono text-[10px] text-slate-600">
                                      ({p.type})
                                    </span>{' '}
                                    <span>{pt.name}</span>
                                  </button>
                                  {canEditRowLinks && onDeleteLink && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onDeleteLink(p.uid, t.uid);
                                      }}
                                      title="Удалить связь"
                                      aria-label={`Удалить предшественника ${pt.path}`}
                                      className="p-0.5 text-slate-400 hover:text-red-600 rounded cursor-pointer shrink-0"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            {canEditRowLinks && (
                              <span className="text-[11px] font-semibold text-blue-700 hover:underline w-fit">
                                + Изменить
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Последователи */}
                      <td
                        onClick={(e) => openLinksPopoverForCell(e, 'succs')}
                        title={
                          canEditRowLinks
                            ? 'Нажмите, чтобы добавить или изменить последователей'
                            : undefined
                        }
                        className={`py-1.5 px-2.5 border-r border-slate-200 min-w-[220px] max-w-[280px] align-top ${
                          canEditRowLinks ? 'hover:bg-blue-50/40 cursor-pointer' : ''
                        }`}
                      >
                        {succs.length === 0 ? (
                          <div className="flex items-center justify-between gap-1 text-xs">
                            <span className="text-slate-400">—</span>
                            {canEditRowLinks && (
                              <span className="text-[11px] font-semibold text-blue-700 hover:underline">
                                + Связь
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1">
                            {succs.map((s) => {
                              const st = taskByUid.get(s.uid);
                              if (!st) return null;
                              return (
                                <div
                                  key={`${s.uid}-${s.type}`}
                                  className="flex items-start justify-between gap-1 text-xs leading-snug"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      jumpToTaskRow(st.uid);
                                    }}
                                    title={`Перейти к последователю: ${st.path} ${st.name} (${s.type})`}
                                    className="text-left text-blue-700 hover:text-blue-900 hover:underline whitespace-normal break-words cursor-pointer flex-1 min-w-0"
                                  >
                                    <span className="font-mono font-semibold">{st.path}</span>{' '}
                                    <span className="font-mono text-[10px] text-slate-600">
                                      ({s.type})
                                    </span>{' '}
                                    <span>{st.name}</span>
                                  </button>
                                  {canEditRowLinks && onDeleteLink && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onDeleteLink(t.uid, s.uid);
                                      }}
                                      title="Удалить связь"
                                      aria-label={`Удалить последователя ${st.path}`}
                                      className="p-0.5 text-slate-400 hover:text-red-600 rounded cursor-pointer shrink-0"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            {canEditRowLinks && (
                              <span className="text-[11px] font-semibold text-blue-700 hover:underline w-fit">
                                + Изменить
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {renderDateTd('start', t.start)}
                      {renderDateTd('finish', t.finish)}
                      {renderDateTd('factStart', fStart)}
                      {renderDateTd('factFinish', fFinish)}

                      <td
                        onClick={(e) => {
                          if (t.summary || !canEditSchedule) return;
                          openPopoverForCell(e, t.uid, 'progress');
                        }}
                        title={
                          !canEditSchedule
                            ? 'недоступно для вашей роли'
                            : t.summary
                              ? 'Рассчитывается из подзадач'
                              : 'Нажмите для выбора % (ползунок и кнопки)'
                        }
                        className="py-2 px-2 border-r border-slate-200 text-right font-mono tabular-nums align-top"
                      >
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded font-semibold ${
                            t.summary || !canEditSchedule
                              ? 'text-slate-500'
                              : 'text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer'
                          }`}
                        >
                          {t.progress}%
                        </span>
                      </td>

                      <td
                        className={`py-2 px-2 border-r border-slate-200 whitespace-nowrap text-xs align-top ${statusCls}`}
                      >
                        {statusLabel}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 align-top">
                        <SearchableSelect
                          compact
                          disabled={!canEditTeamAssignments}
                          disabledTitle="недоступно для вашей роли"
                          value={t.responsibleId}
                          options={teamOptions}
                          onChange={(val) => onUpdateTaskFields(t.uid, { responsibleId: val })}
                        />
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 align-top">
                        <SearchableSelect
                          compact
                          disabled={!canEditTeamAssignments}
                          disabledTitle="недоступно для вашей роли"
                          value={t.contractorId}
                          options={contractorOptions}
                          onChange={(val) => onUpdateTaskFields(t.uid, { contractorId: val })}
                        />
                      </td>
                      {!isForeman && (
                        <td className="py-1.5 px-2 border-r border-slate-200 align-top">
                          <SearchableSelect
                            compact
                            disabled={!canEditEstimate}
                            disabledTitle="недоступно для вашей роли"
                            value={t.estimateLineId || 'est-smr-other'}
                            options={estimateOptions}
                            onChange={(val) =>
                              onUpdateTaskFields(t.uid, { estimateLineId: val })
                            }
                          />
                        </td>
                      )}
                      {!isForeman && (
                        <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono tabular-nums whitespace-nowrap text-xs align-top">
                          <div className="text-[#111] font-semibold">
                            {displayCompactRub(t.budget)}
                          </div>
                          <div
                            className={`text-[11px] ${
                              hidePrices
                                ? 'text-slate-600'
                                : t.fact > t.budget && t.budget > 0
                                  ? 'text-red-700 font-semibold'
                                  : 'text-blue-700'
                            }`}
                          >
                            {displayCompactRub(t.fact)}
                          </div>
                        </td>
                      )}
                      <td className="py-2 px-2 text-center whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={!canEditTasks}
                            onClick={() => {
                              if (!canEditTasks) return;
                              openAddModalWith({
                                parentUid: t.summary ? t.uid : (t.pid ?? t.uid),
                                templateTask: t,
                              });
                            }}
                            title={
                              !canEditTasks
                                ? 'недоступно для вашей роли'
                                : t.summary
                                  ? 'Добавить подзадачу в этот раздел'
                                  : 'Добавить работу в этот раздел'
                            }
                            aria-label="Добавить задачу"
                            className="p-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          {t.level > 0 && (
                            confirmDeleteUid === t.uid && canEditTasks ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteTask(t.uid);
                                  setConfirmDeleteUid(null);
                                }}
                                onMouseLeave={() => setConfirmDeleteUid(null)}
                                className="px-1.5 py-0.5 text-[10px] font-semibold bg-red-600 text-white rounded cursor-pointer"
                              >
                                Да
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditTasks}
                                onClick={() => {
                                  if (!canEditTasks) return;
                                  setConfirmDeleteUid(t.uid);
                                }}
                                title={!canEditTasks ? 'недоступно для вашей роли' : 'Удалить задачу'}
                                aria-label="Удалить задачу"
                                className="p-1 rounded bg-red-50 text-red-600 hover:bg-red-600 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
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

        {/* Viewport-Pinned Bottom Horizontal Scrollbar */}
        <div
          ref={stickyHScrollRef}
          onScroll={() => {
            if (syncHScrollLockRef.current) return;
            const tEl = tableScrollRef.current;
            const hEl = stickyHScrollRef.current;
            if (!tEl || !hEl) return;
            syncHScrollLockRef.current = true;
            tEl.scrollLeft = hEl.scrollLeft;
            requestAnimationFrame(() => {
              syncHScrollLockRef.current = false;
            });
          }}
          aria-label="Горизонтальная прокрутка списка задач"
          className="sticky bottom-0 z-30 bg-slate-100 border-t border-slate-300 overflow-x-scroll overflow-y-hidden always-scrollbar"
        >
          <div style={{ width: tableScrollWidth, height: 1 }} />
        </div>

        {/* Pagination */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-600 font-mono tabular-nums">
            Показаны {(safePage - 1) * PAGE_SIZE + (pageRows.length > 0 ? 1 : 0)}–
            {(safePage - 1) * PAGE_SIZE + pageRows.length} из {formatNumberRu(filteredTasks.length)} · Клик по дате открывает календарь, по % — ползунок
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
            >
              Назад
            </button>
            <span className="px-2 font-mono text-slate-700 tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
            >
              Вперёд
            </button>
          </div>
        </div>
      </div>

      {/* Floating Calendar / Progress Popover */}
      {activePopover && (() => {
        const target = taskByUid.get(activePopover.uid);
        if (!target || target.summary) return null;

        if (activePopover.field === 'progress') {
          return (
            <ProgressControlPopover
              value={target.progress}
              anchorRect={activePopover.rect}
              title={target.path}
              onChange={(pct) => {
                onUpdateTaskFields(target.uid, { progress: pct });
                triggerFlash(target.uid);
              }}
              onClose={() => setActivePopover(null)}
            />
          );
        }

        const fieldVal =
          activePopover.field === 'start'
            ? target.start
            : activePopover.field === 'finish'
              ? target.finish
              : activePopover.field === 'factStart'
                ? getTaskFactStart(target)
                : getTaskFactFinish(target);

        return (
          <CalendarGridPopover
            value={fieldVal || target.start}
            anchorRect={activePopover.rect}
            min={activePopover.field === 'finish' ? target.start : undefined}
            allowClear={activePopover.field === 'factStart' || activePopover.field === 'factFinish'}
            onSelect={(iso) => {
              if (activePopover.field === 'start' && iso) {
                const nf = iso > target.finish ? iso : target.finish;
                onUpdateTaskDates(target.uid, iso, nf);
              } else if (activePopover.field === 'finish' && iso) {
                const nf = iso < target.start ? target.start : iso;
                onUpdateTaskDates(target.uid, target.start, nf);
              } else if (activePopover.field === 'factStart') {
                onUpdateTaskFields(target.uid, { factStart: iso || undefined });
              } else if (activePopover.field === 'factFinish') {
                onUpdateTaskFields(target.uid, { factFinish: iso || undefined });
              }
              triggerFlash(target.uid);
            }}
            onClose={() => setActivePopover(null)}
          />
        );
      })()}

      {/* Floating Predecessor / Successor Link Editor Popover */}
      {linksPopover &&
        canEditLinks &&
        successorsMap &&
        onCreateLink &&
        onDeleteLink && (() => {
          const target = taskByUid.get(linksPopover.uid);
          if (!target || target.summary) return null;
          return (
            <TaskLinksPopover
              mode={linksPopover.mode}
              task={target}
              allTasks={tasks}
              taskMap={taskByUid}
              successorsMap={successorsMap}
              anchorRect={linksPopover.rect}
              onJumpToTask={(jumpUid) => jumpToTaskRow(jumpUid)}
              onCreateLink={onCreateLink}
              onDeleteLink={onDeleteLink}
              onClose={() => setLinksPopover(null)}
            />
          );
        })()}

      {/* Add Task Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Новая задача в графике (WBS присвоится автоматически)
              </h3>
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
                <label className="block text-slate-600 mb-1 font-medium">
                  Родительский раздел WBS
                </label>
                <SearchableSelect
                  value={newParentUid}
                  options={sectionOptions}
                  onChange={setNewParentUid}
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-medium">
                  Наименование работы
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Например: Монтаж резервного дизель-генератора"
                  className="w-full px-3 py-1.5 border border-slate-200 rounded"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">План начало</label>
                  <DatePickerButton
                    value={newStart}
                    ariaLabel="План начало новой задачи"
                    onChange={(iso) => {
                      if (!iso) return;
                      setNewStart(iso);
                      if (iso > newFinish) setNewFinish(iso);
                    }}
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">План окончание</label>
                  <DatePickerButton
                    disabled={newMilestone}
                    min={newStart}
                    value={newMilestone ? newStart : newFinish}
                    ariaLabel="План окончание новой задачи"
                    onChange={(iso) => {
                      if (iso) setNewFinish(iso);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Ответственный</label>
                  <SearchableSelect
                    value={newResp}
                    options={teamOptions}
                    onChange={setNewResp}
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Подрядчик</label>
                  <SearchableSelect
                    value={newContractor}
                    options={contractorOptions}
                    onChange={setNewContractor}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-slate-600 mb-1 font-medium">Бюджет план (₽)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={newBudget}
                    onChange={(e) => setNewBudget(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
                <label className="inline-flex items-center gap-2 pb-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newMilestone}
                    onChange={(e) => setNewMilestone(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Контрольная веха (0 дн.)</span>
                </label>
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
                disabled={!newName.trim() || !newParentUid}
                onClick={() => {
                  onAddTask({
                    parentUid: Number(newParentUid),
                    afterUid: newAfterUid,
                    name: newName.trim(),
                    start: newStart,
                    finish: newMilestone ? newStart : newFinish,
                    responsibleId: newResp,
                    contractorId: newContractor,
                    budget: Math.max(0, Number(newBudget) || 0),
                    milestone: newMilestone,
                  });
                  setNewName('');
                  setNewAfterUid(undefined);
                  setShowAddModal(false);
                }}
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer"
              >
                Создать задачу
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-56 bg-white border border-slate-300 rounded-md shadow-xl py-1 text-xs text-[#111]"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-mono text-slate-600 truncate">
            {contextMenu.task.path} · {contextMenu.task.name}
          </div>
          <button
            type="button"
            disabled={!canEditTasks}
            title={!canEditTasks ? 'недоступно для вашей роли' : undefined}
            onClick={() => {
              if (!canEditTasks) return;
              const t = contextMenu.task;
              setContextMenu(null);
              openAddModalWith({ parentUid: t.uid, templateTask: t });
            }}
            className="w-full text-left px-3 py-2 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer font-medium"
          >
            <Plus className="w-3.5 h-3.5 text-blue-600" />
            <span>Добавить подзадачу</span>
          </button>
          {contextMenu.task.level > 0 && (
            <button
              type="button"
              disabled={!canEditTasks}
              title={!canEditTasks ? 'недоступно для вашей роли' : undefined}
              onClick={() => {
                if (!canEditTasks) return;
                const t = contextMenu.task;
                setContextMenu(null);
                openAddModalWith({
                  parentUid: t.pid ?? tasks[0]?.uid ?? t.uid,
                  afterUid: t.uid,
                  templateTask: t,
                });
              }}
              className="w-full text-left px-3 py-2 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer font-medium"
            >
              <Plus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Добавить работу ниже</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canEditTasks}
            title={!canEditTasks ? 'недоступно для вашей роли' : undefined}
            onClick={() => {
              if (!canEditTasks) return;
              const t = contextMenu.task;
              setContextMenu(null);
              setRenameModalTask(t);
              setRenameValue(t.name);
            }}
            className="w-full text-left px-3 py-2 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer font-medium"
          >
            <span>Переименовать</span>
          </button>
          {contextMenu.task.level > 0 && (
            <button
              type="button"
              disabled={!canEditTasks}
              title={!canEditTasks ? 'недоступно для вашей роли' : undefined}
              onClick={() => {
                if (!canEditTasks) return;
                const t = contextMenu.task;
                setContextMenu(null);
                onDeleteTask(t.uid);
              }}
              className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer font-medium border-t border-slate-100 mt-0.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Удалить</span>
            </button>
          )}
        </div>
      )}

      {/* Rename Task Modal */}
      {renameModalTask && (
        <div
          onClick={() => setRenameModalTask(null)}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (renameValue.trim()) {
                onUpdateTaskFields(renameModalTask.uid, { name: renameValue.trim() });
                triggerFlash(renameModalTask.uid);
              }
              setRenameModalTask(null);
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4 text-xs text-[#111]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-semibold text-[#111]">
                Переименовать {renameModalTask.path}
              </h3>
              <button
                type="button"
                onClick={() => setRenameModalTask(null)}
                className="text-slate-500 hover:text-[#111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              required
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3 py-2 text-sm text-[#111] border border-slate-300 rounded focus:border-blue-500 outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModalTask(null)}
                className="px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={!renameValue.trim()}
                className="px-4 py-1.5 font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer"
              >
                Сохранить
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
