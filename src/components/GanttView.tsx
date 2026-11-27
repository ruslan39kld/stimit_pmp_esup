import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns3,
  Crosshair,
  Diamond,
  GitBranch,
  GripVertical,
  HelpCircle,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  Contractor,
  LinkType,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  dayToIso,
  formatDateRu,
  getPredecessorChain,
  getTaskFactFinish,
  getTaskFactStart,
  getTaskHierarchyTrail,
  parseDateToDay,
} from '../utils/projectEngine';
import {
  type CalendarAnchorRect,
  CalendarGridPopover,
  DatePickerButton,
} from './DatePickerPopover';
import { MethodologyPanel } from './MethodologyPanel';
import { ProgressControlPopover } from './ProgressControlPopover';
import { TaskLinksPopover } from './TaskLinksPopover';

export type GanttZoom = 'day' | 'week' | 'month' | 'quarter' | 'year';

const ZOOM_PX_PER_DAY: Record<GanttZoom, number> = {
  day: 24,
  week: 7.5,
  month: 2.6,
  quarter: 1.4,
  year: 0.72,
};

const ZOOM_LABELS: Record<GanttZoom, string> = {
  day: 'Дни',
  week: 'Недели',
  month: 'Месяцы',
  quarter: 'Кварталы',
  year: 'Годы',
};

const TIMELINE_START_ISO = '2023-11-15';
const TIMELINE_END_ISO = '2028-01-31';
const TIMELINE_START_DAY = parseDateToDay(TIMELINE_START_ISO);
const TIMELINE_END_DAY = parseDateToDay(TIMELINE_END_ISO);
const TOTAL_TIMELINE_DAYS = TIMELINE_END_DAY - TIMELINE_START_DAY;

const DEFAULT_LEFT_PANE_WIDTH = 860;
const ROW_ACTION_GUTTER_WIDTH = 50;

export type GanttColumnKey =
  | 'wbs'
  | 'name'
  | 'progress'
  | 'start'
  | 'finish'
  | 'factStart'
  | 'factFinish'
  | 'preds'
  | 'succs'
  | 'price'
  | 'block'
  | 'budget'
  | 'fact'
  | 'responsible'
  | 'contractor';

interface GanttColumnMeta {
  key: GanttColumnKey;
  label: string;
  width: number;
  align?: 'left' | 'right';
}

const ALL_COLUMNS: GanttColumnMeta[] = [
  { key: 'wbs', label: 'WBS', width: 74, align: 'left' },
  { key: 'name', label: 'Работа', width: 235, align: 'left' },
  { key: 'progress', label: '%', width: 52, align: 'right' },
  { key: 'start', label: 'План нач.', width: 84, align: 'right' },
  { key: 'finish', label: 'План ок.', width: 84, align: 'right' },
  { key: 'preds', label: 'Предшественники', width: 175, align: 'left' },
  { key: 'succs', label: 'Последователи', width: 175, align: 'left' },
  { key: 'factStart', label: 'Факт нач.', width: 84, align: 'right' },
  { key: 'factFinish', label: 'Факт ок.', width: 84, align: 'right' },
  { key: 'price', label: 'Цена', width: 98, align: 'right' },
  { key: 'block', label: 'Блок', width: 210, align: 'left' },
  { key: 'budget', label: 'Бюджет план', width: 108, align: 'right' },
  { key: 'fact', label: 'Факт ₽', width: 108, align: 'right' },
  { key: 'responsible', label: 'Ответственный', width: 155, align: 'left' },
  { key: 'contractor', label: 'Подрядчик', width: 155, align: 'left' },
];

const COLUMN_META_MAP = new Map<GanttColumnKey, GanttColumnMeta>(
  ALL_COLUMNS.map((c) => [c.key, c])
);

const PRICE_COLUMNS = new Set<GanttColumnKey>(['price', 'budget', 'fact']);

function findRowIndexAtY(tops: number[], y: number): number {
  const count = tops.length - 1;
  if (count <= 0) return 0;
  if (y <= 0) return 0;
  if (y >= tops[count]) return count - 1;
  let lo = 0;
  let hi = count - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (y < tops[mid]) hi = mid - 1;
    else if (y >= tops[mid + 1]) lo = mid + 1;
    else return mid;
  }
  return Math.max(0, Math.min(count - 1, lo));
}

interface SavedColumnState {
  order: GanttColumnKey[];
  visible: GanttColumnKey[];
}

const DEFAULT_COLUMN_STATE: SavedColumnState = {
  order: ALL_COLUMNS.map((c) => c.key),
  visible: [
    'wbs',
    'name',
    'progress',
    'start',
    'finish',
    'preds',
    'succs',
    'factStart',
    'factFinish',
    'price',
  ],
};

let sessionColState: SavedColumnState = DEFAULT_COLUMN_STATE;
let sessionLeftPaneWidth: number = DEFAULT_LEFT_PANE_WIDTH;
let sessionHintCollapsed: boolean = false;

function loadSavedColumns(): SavedColumnState {
  return sessionColState;
}

function loadSavedSplitWidth(): number {
  if (typeof window !== 'undefined' && sessionLeftPaneWidth === DEFAULT_LEFT_PANE_WIDTH) {
    return Math.min(860, Math.max(540, window.innerWidth - 520));
  }
  return sessionLeftPaneWidth;
}

function loadSavedHintCollapsed(): boolean {
  return sessionHintCollapsed;
}

interface GanttViewProps {
  tasks: Task[];
  taskMap: Map<number, Task>;
  childrenMap: Map<number | null, number[]>;
  successorsMap: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>;
  criticalSet: Set<number>;
  conflicts: ScheduleConflict[];
  team: TeamMember[];
  contractors: Contractor[];
  focusRequest: { uid?: number; nonce: number; onlyCritical?: boolean } | null;
  canUndo: boolean;
  lastActionNotice: string | null;
  onUndo: () => void;
  onSelectTaskForDrawer: (uid: number) => void;
  onTaskDateChange: (uid: number, newStart: string, newFinish: string) => void;
  onUpdateTaskFields: (uid: number, patch: Partial<Task>) => void;
  onCreateLink: (predUid: number, succUid: number, type: LinkType) => void;
  onDeleteLink: (predUid: number, succUid: number) => void;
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
  }) => number;
  onDeleteTask: (uid: number) => void;
  onAutoAlignConflicts: () => void;
  onInspectPerson: (personId: string) => void;
  onInspectContractor: (contractorId: string) => void;
}

interface DragState {
  mode: 'move' | 'resize' | 'link';
  uid: number;
  startX: number;
  startY: number;
  origStartDay: number;
  origFinishDay: number;
  deltaDays: number;
  movedPx: number;
  linkFromEdge?: 'start' | 'finish';
  currentX: number;
  currentY: number;
  hoverTargetUid: number | null;
}

interface PendingLinkModal {
  predUid: number;
  succUid: number;
  suggestedType: LinkType;
}

interface SelectedArrowPopover {
  predUid: number;
  succUid: number;
  type: LinkType;
  x: number;
  y: number;
}

type InlineEditField = 'start' | 'finish' | 'factStart' | 'factFinish' | 'progress';

export function GanttView({
  tasks,
  taskMap,
  childrenMap,
  successorsMap,
  criticalSet,
  conflicts,
  team,
  contractors,
  focusRequest,
  canUndo,
  lastActionNotice,
  onUndo,
  onSelectTaskForDrawer,
  onTaskDateChange,
  onUpdateTaskFields,
  onCreateLink,
  onDeleteLink,
  onAddTask,
  onDeleteTask,
  onAutoAlignConflicts,
  onInspectPerson,
  onInspectContractor,
}: GanttViewProps) {
  const { currentUser, permissions } = useAuth();
  const { fontScale, hidePrices, displayCompactRub } = useDisplayPreferences();
  const isForeman = currentUser?.role === 'foreman';
  const canEditSchedule = permissions.canEditSchedule;
  const canEditTasks = permissions.canEditTasks;
  const canEditLinks = permissions.canEditLinks;
  const rowHeight = fontScale === 'sm' ? 36 : fontScale === 'lg' ? 48 : 42;
  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;

  const [expandedUids, setExpandedUids] = useState<Set<number>>(() => {
    const s = new Set<number>();
    const hasHospitalBranches = tasks.some((t) => t.path.startsWith('1.1.3'));
    for (const t of tasks) {
      if (!t.summary) continue;
      if (hasHospitalBranches) {
        if (t.level <= 1 || (!t.path.startsWith('1.1.2') && t.level <= 4)) {
          s.add(t.uid);
        }
      } else if (t.level <= 2) {
        s.add(t.uid);
      }
    }
    return s;
  });

  const [zoom, setZoom] = useState<GanttZoom>('month');
  const [showCritical, setShowCritical] = useState(true);
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [showLinks, setShowLinks] = useState(true);
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [traceChainActive, setTraceChainActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);

  // Collapsible UX Hint bar (kept in session memory only)
  const [hintCollapsed, setHintCollapsed] = useState<boolean>(loadSavedHintCollapsed);
  useEffect(() => {
    sessionHintCollapsed = hintCollapsed;
  }, [hintCollapsed]);

  // Resizable table|chart splitter width (kept in session memory only)
  const [leftPaneWidth, setLeftPaneWidth] = useState<number>(loadSavedSplitWidth);
  useEffect(() => {
    sessionLeftPaneWidth = leftPaneWidth;
  }, [leftPaneWidth]);

  // Column order & visibility state (kept in session memory only)
  const [colState, setColState] = useState<SavedColumnState>(loadSavedColumns);
  const [showColumnsPopover, setShowColumnsPopover] = useState(false);
  const [dragColKey, setDragColKey] = useState<GanttColumnKey | null>(null);
  const [dropTargetColKey, setDropTargetColKey] = useState<GanttColumnKey | null>(null);

  useEffect(() => {
    sessionColState = colState;
  }, [colState]);

  const activeColumns = useMemo(() => {
    const visSet = new Set(colState.visible);
    return colState.order
      .filter((k) => visSet.has(k) && (!isForeman || !PRICE_COLUMNS.has(k)))
      .map((k) => COLUMN_META_MAP.get(k)!)
      .filter(Boolean);
  }, [colState, isForeman]);

  const stickyColumnOffsets = useMemo(() => {
    const map = new Map<GanttColumnKey, { left: number; isLastSticky: boolean }>();
    let offset = ROW_ACTION_GUTTER_WIDTH;
    let lastStickyKey: GanttColumnKey | null = null;
    for (const col of activeColumns) {
      if (col.key === 'wbs' || col.key === 'name') {
        map.set(col.key, { left: offset, isLastSticky: false });
        offset += col.width;
        lastStickyKey = col.key;
      } else {
        break;
      }
    }
    if (lastStickyKey) {
      const entry = map.get(lastStickyKey);
      if (entry) entry.isLastSticky = true;
    }
    return map;
  }, [activeColumns]);

  const tableContentWidth = useMemo(
    () =>
      Math.max(
        380,
        ROW_ACTION_GUTTER_WIDTH + activeColumns.reduce((sum, c) => sum + c.width, 0) + 12
      ),
    [activeColumns]
  );

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);

  const dragRef = useRef<DragState | null>(null);
  const dragSourceRef = useRef<'pointer' | 'mouse' | null>(null);
  const dragWindowCleanupRef = useRef<(() => void) | null>(null);
  const [dragPreview, setDragPreview] = useState<DragState | null>(null);

  const splitCleanupRef = useRef<(() => void) | null>(null);
  const splitSourceRef = useRef<'pointer' | 'mouse' | null>(null);

  // Summary drag/edit warning & 1s green flash feedback
  const [summaryNotice, setSummaryNotice] = useState<string | null>(null);
  const summaryNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showSummaryNotice = useCallback((msg = 'Раздел считается автоматически по вложенным работам') => {
    setSummaryNotice(msg);
    if (summaryNoticeTimerRef.current) clearTimeout(summaryNoticeTimerRef.current);
    summaryNoticeTimerRef.current = setTimeout(() => {
      setSummaryNotice(null);
    }, 3000);
  }, []);

  const [flashedUids, setFlashedUids] = useState<Set<number>>(new Set());
  const prevTaskSigRef = useRef<Map<number, string> | null>(null);
  const flashTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const triggerRowFlash = useCallback((uids: number[]) => {
    if (uids.length === 0) return;
    setFlashedUids((prev) => {
      const next = new Set(prev);
      for (const id of uids) next.add(id);
      return next;
    });
    for (const id of uids) {
      const existing = flashTimersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        setFlashedUids((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        flashTimersRef.current.delete(id);
      }, 1000);
      flashTimersRef.current.set(id, timer);
    }
  }, []);

  useEffect(() => {
    const nextSig = new Map<number, string>();
    const changed: number[] = [];
    for (const t of tasks) {
      const sig = `${t.start}|${t.finish}|${t.factStart || ''}|${t.factFinish || ''}|${t.progress}|${t.fact}|${t.budget}|${t.name}|${t.responsibleId}|${t.contractorId}|${t.preds?.length || 0}`;
      nextSig.set(t.uid, sig);
      if (prevTaskSigRef.current) {
        const old = prevTaskSigRef.current.get(t.uid);
        if (old !== sig) {
          changed.push(t.uid);
        }
      }
    }
    if (prevTaskSigRef.current && changed.length > 0) {
      triggerRowFlash(changed);
    }
    prevTaskSigRef.current = nextSig;
  }, [tasks, triggerRowFlash]);

  useEffect(() => {
    return () => {
      dragWindowCleanupRef.current?.();
      splitCleanupRef.current?.();
      if (summaryNoticeTimerRef.current) clearTimeout(summaryNoticeTimerRef.current);
      for (const timer of flashTimersRef.current.values()) clearTimeout(timer);
    };
  }, []);

  const [pendingLink, setPendingLink] = useState<PendingLinkModal | null>(null);
  const [arrowPopover, setArrowPopover] = useState<SelectedArrowPopover | null>(null);
  const [activeCellPopover, setActiveCellPopover] = useState<{
    uid: number;
    field: InlineEditField;
    rect: CalendarAnchorRect;
  } | null>(null);
  const [activeLinkPopover, setActiveLinkPopover] = useState<{
    uid: number;
    mode: 'preds' | 'succs';
    rect: CalendarAnchorRect;
  } | null>(null);

  // Quick Add, Rename, Delete & Right-click Context Menu
  const [addModalParentUid, setAddModalParentUid] = useState<number | null>(null);
  const [addModalAfterUid, setAddModalAfterUid] = useState<number | undefined>(undefined);
  const [addName, setAddName] = useState('');
  const [addStart, setAddStart] = useState(REPORT_DATE);
  const [addDuration, setAddDuration] = useState(5);
  const [addResponsibleId, setAddResponsibleId] = useState('');
  const [addContractorId, setAddContractorId] = useState('');
  const [deleteModalTask, setDeleteModalTask] = useState<Task | null>(null);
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

  const workspaceRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const leftHeaderRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const headerScrollRef = useRef<HTMLDivElement>(null);
  const syncLockRef = useRef(false);
  const handledFocusNonceRef = useRef<number>(0);

  const pxPerDay = ZOOM_PX_PER_DAY[zoom];
  const pxPerDayRef = useRef(pxPerDay);
  pxPerDayRef.current = pxPerDay;

  const timelineWidth = Math.max(1200, Math.round(TOTAL_TIMELINE_DAYS * pxPerDay));

  const teamMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);
  const contractorMap = useMemo(() => new Map(contractors.map((c) => [c.id, c])), [contractors]);

  const conflictTaskUids = useMemo(() => {
    const set = new Set<number>();
    for (const c of conflicts) set.add(c.taskUid);
    return set;
  }, [conflicts]);

  const relatedHighlights = useMemo(() => {
    const preds = new Set<number>();
    const succs = new Set<number>();
    if (selectedUid !== null) {
      const sel = taskMap.get(selectedUid);
      if (sel?.preds) {
        for (const p of sel.preds) preds.add(p.uid);
      }
      for (const s of successorsMap.get(selectedUid) ?? []) {
        succs.add(s.uid);
      }
    }
    return { preds, succs };
  }, [selectedUid, taskMap, successorsMap]);

  const activeChain = useMemo(() => {
    if (!traceChainActive || selectedUid === null) {
      return { chainUids: new Set<number>(), edgeKeys: new Set<string>(), rootUids: [] as number[] };
    }
    return getPredecessorChain(selectedUid, taskMap);
  }, [traceChainActive, selectedUid, taskMap]);

  useEffect(() => {
    if (selectedUid === null) {
      setTraceChainActive(false);
    }
  }, [selectedUid]);

  // Expand all ancestor branches for chain tasks when Цепочка от начала is active
  useEffect(() => {
    if (!traceChainActive || activeChain.chainUids.size === 0) return;
    setExpandedUids((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const uid of activeChain.chainUids) {
        let cur = taskMap.get(uid);
        while (cur && cur.pid !== null) {
          if (!next.has(cur.pid)) {
            next.add(cur.pid);
            changed = true;
          }
          cur = taskMap.get(cur.pid);
        }
      }
      return changed ? next : prev;
    });
  }, [traceChainActive, activeChain, taskMap]);

  const criticalAncestorUids = useMemo(() => {
    const keep = new Set<number>();
    if (!onlyCritical) return keep;
    for (const uid of criticalSet) {
      let cur = taskMap.get(uid);
      while (cur) {
        keep.add(cur.uid);
        cur = cur.pid !== null ? taskMap.get(cur.pid) : undefined;
      }
    }
    return keep;
  }, [onlyCritical, criticalSet, taskMap]);

  const visibleRows = useMemo(() => {
    const rows: Task[] = [];
    const roots = childrenMap.get(null) ?? [];
    const stack: number[] = [];
    for (let i = roots.length - 1; i >= 0; i--) stack.push(roots[i]);

    while (stack.length > 0) {
      const uid = stack.pop()!;
      const task = taskMap.get(uid);
      if (!task) continue;
      if (onlyCritical && !criticalAncestorUids.has(uid)) continue;
      rows.push(task);
      if (task.summary && (onlyCritical || expandedUids.has(uid))) {
        const kids = childrenMap.get(uid) ?? [];
        for (let i = kids.length - 1; i >= 0; i--) {
          stack.push(kids[i]);
        }
      }
    }
    return rows;
  }, [childrenMap, expandedUids, taskMap, onlyCritical, criticalAncestorUids]);

  const visibleRowsRef = useRef(visibleRows);
  visibleRowsRef.current = visibleRows;

  const rowIndexMap = useMemo(() => {
    const map = new Map<number, number>();
    visibleRows.forEach((r, idx) => map.set(r.uid, idx));
    return map;
  }, [visibleRows]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const res: Task[] = [];
    for (const t of tasks) {
      if (t.name.toLowerCase().includes(q) || t.path.toLowerCase().includes(q)) {
        res.push(t);
        if (res.length >= 100) break;
      }
    }
    return res;
  }, [tasks, searchQuery]);

  const expandAncestorsAndScrollTo = useCallback(
    (uid: number) => {
      const target = taskMap.get(uid);
      if (!target) return;

      setExpandedUids((prev) => {
        const next = new Set(prev);
        let cur: Task | undefined = target;
        while (cur && cur.pid !== null) {
          next.add(cur.pid);
          cur = taskMap.get(cur.pid);
        }
        if (target.preds) {
          for (const p of target.preds) {
            let pc = taskMap.get(p.uid);
            while (pc && pc.pid !== null) {
              next.add(pc.pid);
              pc = taskMap.get(pc.pid);
            }
          }
        }
        return next;
      });
      setSelectedUid(uid);

      // Wait one frame after expansion state settles so scroll heights match visibleRows
      requestAnimationFrame(() => {
        setTimeout(() => {
          setExpandedUids((latest) => {
            const rows: number[] = [];
            const roots = childrenMap.get(null) ?? [];
            const st: number[] = [];
            for (let i = roots.length - 1; i >= 0; i--) st.push(roots[i]);
            while (st.length > 0) {
              const id = st.pop()!;
              rows.push(id);
              const node = taskMap.get(id);
              if (node?.summary && latest.has(id)) {
                const kids = childrenMap.get(id) ?? [];
                for (let i = kids.length - 1; i >= 0; i--) st.push(kids[i]);
              }
            }
            const idx = rows.indexOf(uid);
            if (idx >= 0) {
              const tops = rowTopsRef.current;
              const curRowH = rowHeightRef.current;
              const rowTopVal = idx < tops.length ? tops[idx] : idx * curRowH;
              const curHeight = rightScrollRef.current?.clientHeight || viewportHeight || 560;
              const targetTop = Math.max(0, rowTopVal - curHeight / 2 + curRowH / 2);
              if (rightScrollRef.current) rightScrollRef.current.scrollTop = targetTop;
              if (leftScrollRef.current) leftScrollRef.current.scrollTop = targetTop;
              setScrollTop(targetTop);
            }
            const clientW = rightScrollRef.current?.clientWidth || 600;
            const startX = Math.max(
              0,
              (parseDateToDay(target.start) - TIMELINE_START_DAY) * pxPerDay - clientW / 3
            );
            if (rightScrollRef.current) rightScrollRef.current.scrollLeft = startX;
            if (headerScrollRef.current) headerScrollRef.current.scrollLeft = startX;
            return latest;
          });
        }, 40);
      });
    },
    [taskMap, childrenMap, viewportHeight, pxPerDay]
  );

  const pendingCreatedUidRef = useRef<number | null>(null);
  useEffect(() => {
    const uid = pendingCreatedUidRef.current;
    if (uid !== null && taskMap.has(uid)) {
      pendingCreatedUidRef.current = null;
      expandAncestorsAndScrollTo(uid);
    }
  }, [tasks, taskMap, expandAncestorsAndScrollTo]);

  // Trigger focus ONLY when focusRequest.nonce increments — never re-jump on task edits!
  useEffect(() => {
    if (focusRequest && focusRequest.nonce !== handledFocusNonceRef.current) {
      handledFocusNonceRef.current = focusRequest.nonce;
      if (focusRequest.onlyCritical) {
        setShowCritical(true);
        setOnlyCritical(true);
      } else if (focusRequest.onlyCritical === false) {
        setOnlyCritical(false);
      }
      if (focusRequest.uid !== undefined) {
        expandAncestorsAndScrollTo(focusRequest.uid);
      }
    }
  }, [focusRequest, expandAncestorsAndScrollTo]);

  const centerOnToday = useCallback(() => {
    const todayX = (parseDateToDay(REPORT_DATE) - TIMELINE_START_DAY) * pxPerDay;
    if (rightScrollRef.current) {
      const targetLeft = Math.max(0, todayX - rightScrollRef.current.clientWidth / 2);
      rightScrollRef.current.scrollLeft = targetLeft;
      if (headerScrollRef.current) headerScrollRef.current.scrollLeft = targetLeft;
    }
  }, [pxPerDay]);

  const lastCenteredZoomRef = useRef<GanttZoom | null>(null);
  useEffect(() => {
    if (lastCenteredZoomRef.current === zoom) return;
    const isInitial = lastCenteredZoomRef.current === null;
    lastCenteredZoomRef.current = zoom;
    if (isInitial && focusRequest && focusRequest.nonce !== handledFocusNonceRef.current) {
      return; // Let focusRequest scroll to the requested task instead of Today
    }
    centerOnToday();
  }, [zoom, centerOnToday, focusRequest]);

  useEffect(() => {
    const el = rightScrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setViewportHeight(el.clientHeight || 560);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleRightScroll = () => {
    if (!rightScrollRef.current) return;
    const { scrollTop: st, scrollLeft: sl } = rightScrollRef.current;
    if (headerScrollRef.current) {
      headerScrollRef.current.scrollLeft = sl;
    }
    if (!syncLockRef.current) {
      syncLockRef.current = true;
      if (leftScrollRef.current) leftScrollRef.current.scrollTop = st;
      setScrollTop(st);
      requestAnimationFrame(() => {
        syncLockRef.current = false;
      });
    }
  };

  const handleLeftScroll = () => {
    if (!leftScrollRef.current) return;
    if (leftHeaderRef.current) {
      leftHeaderRef.current.scrollLeft = leftScrollRef.current.scrollLeft;
    }
    if (syncLockRef.current) return;
    const st = leftScrollRef.current.scrollTop;
    syncLockRef.current = true;
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = st;
    setScrollTop(st);
    requestAnimationFrame(() => {
      syncLockRef.current = false;
    });
  };

  const toggleExpand = (uid: number) => {
    setExpandedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const expandToLevel = (maxLevel: number) => {
    const next = new Set<number>();
    for (const t of tasks) {
      if (t.summary && t.level < maxLevel) next.add(t.uid);
    }
    setExpandedUids(next);
  };

  const [measuredRowHeights, setMeasuredRowHeights] = useState<Map<number, number>>(
    () => new Map()
  );
  const pendingHeightUpdatesRef = useRef<Map<number, number>>(new Map());
  const heightFlushRafRef = useRef<number | null>(null);
  const rowObserverRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    setMeasuredRowHeights(new Map());
  }, [fontScale, activeColumns]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      let dirty = false;
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const uidStr = el.dataset.ganttRowUid;
        if (!uidStr) continue;
        const uid = Number(uidStr);
        const h = Math.max(rowHeightRef.current, Math.ceil(entry.contentRect.height + 1));
        pendingHeightUpdatesRef.current.set(uid, h);
        dirty = true;
      }
      if (dirty && heightFlushRafRef.current === null) {
        heightFlushRafRef.current = requestAnimationFrame(() => {
          heightFlushRafRef.current = null;
          const updates = pendingHeightUpdatesRef.current;
          if (updates.size === 0) return;
          const copy = new Map(updates);
          updates.clear();
          setMeasuredRowHeights((prev) => {
            let changed = false;
            const next = new Map(prev);
            for (const [uid, h] of copy.entries()) {
              if (next.get(uid) !== h) {
                next.set(uid, h);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        });
      }
    });
    rowObserverRef.current = ro;
    return () => {
      ro.disconnect();
      if (heightFlushRafRef.current !== null) {
        cancelAnimationFrame(heightFlushRafRef.current);
      }
    };
  }, []);

  const attachRowObserver = useCallback((el: HTMLDivElement | null) => {
    if (el && rowObserverRef.current) {
      rowObserverRef.current.observe(el);
    }
  }, []);

  const estimateRowHeight = useCallback(
    (task: Task): number => {
      const colWidths = new Map(activeColumns.map((c) => [c.key, c.width]));
      const lineH = fontScale === 'sm' ? 16 : fontScale === 'lg' ? 20 : 18;
      let maxLines = 1;

      const nameW = colWidths.get('name');
      if (nameW) {
        const indent = Math.min(task.level, 7) * 9 + 26;
        const charsPerLine = Math.max(10, Math.floor((nameW - indent) / 7.2));
        maxLines = Math.max(maxLines, Math.ceil(task.name.length / charsPerLine));
      }

      const predsW = colWidths.get('preds');
      const preds = task.preds ?? [];
      if (predsW && preds.length > 0) {
        const shown = preds.slice(0, 2);
        const charsPerLine = Math.max(10, Math.floor((predsW - 18) / 6.5));
        let lines = 0;
        for (const p of shown) {
          const pt = taskMap.get(p.uid);
          const txt = pt ? `${pt.path} ${pt.name}` : String(p.uid);
          lines += Math.max(1, Math.ceil(txt.length / charsPerLine));
        }
        if (preds.length > 2) lines += 1;
        maxLines = Math.max(maxLines, lines);
      }

      const succsW = colWidths.get('succs');
      const succs = successorsMap.get(task.uid) ?? [];
      if (succsW && succs.length > 0) {
        const shown = succs.slice(0, 2);
        const charsPerLine = Math.max(10, Math.floor((succsW - 18) / 6.5));
        let lines = 0;
        for (const s of shown) {
          const st = taskMap.get(s.uid);
          const txt = st ? `${st.path} ${st.name}` : String(s.uid);
          lines += Math.max(1, Math.ceil(txt.length / charsPerLine));
        }
        if (succs.length > 2) lines += 1;
        maxLines = Math.max(maxLines, lines);
      }

      return Math.max(rowHeight, maxLines * lineH + 12);
    },
    [activeColumns, fontScale, rowHeight, taskMap, successorsMap]
  );

  const rowLayout = useMemo(() => {
    const heights = new Array<number>(visibleRows.length);
    const tops = new Array<number>(visibleRows.length + 1);
    tops[0] = 0;
    for (let i = 0; i < visibleRows.length; i++) {
      const t = visibleRows[i];
      const h = Math.max(
        rowHeight,
        measuredRowHeights.get(t.uid) ?? estimateRowHeight(t)
      );
      heights[i] = h;
      tops[i + 1] = tops[i] + h;
    }
    return {
      heights,
      tops,
      totalHeight: tops[visibleRows.length] || 0,
    };
  }, [visibleRows, measuredRowHeights, rowHeight, estimateRowHeight]);

  const rowTopsRef = useRef<number[]>(rowLayout.tops);
  rowTopsRef.current = rowLayout.tops;
  const rowHeightsRef = useRef<number[]>(rowLayout.heights);
  rowHeightsRef.current = rowLayout.heights;

  const totalHeight = rowLayout.totalHeight;
  const overscan = 10;
  const startIdx = Math.max(
    0,
    findRowIndexAtY(rowLayout.tops, scrollTop) - overscan
  );
  const endIdx = Math.min(
    visibleRows.length - 1,
    findRowIndexAtY(rowLayout.tops, scrollTop + viewportHeight) + overscan
  );
  const sliceRows = visibleRows.slice(startIdx, endIdx + 1);

  const timelineTicks = useMemo(() => {
    const ticks: Array<{ x: number; width: number; label: string; sub?: string }> = [];
    const monthNames = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

    if (zoom === 'year' || zoom === 'quarter') {
      for (let y = 2023; y <= 2028; y++) {
        if (zoom === 'year') {
          const s = Math.max(TIMELINE_START_DAY, parseDateToDay(`${y}-01-01`));
          const e = Math.min(TIMELINE_END_DAY, parseDateToDay(`${y + 1}-01-01`));
          if (e > s) {
            ticks.push({
              x: (s - TIMELINE_START_DAY) * pxPerDay,
              width: (e - s) * pxPerDay,
              label: `${y} год`,
            });
          }
        } else {
          for (let q = 0; q < 4; q++) {
            const mStart = q * 3 + 1;
            const sIso = `${y}-${String(mStart).padStart(2, '0')}-01`;
            const nextY = q === 3 ? y + 1 : y;
            const nextM = q === 3 ? 1 : mStart + 3;
            const eIso = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
            const s = Math.max(TIMELINE_START_DAY, parseDateToDay(sIso));
            const e = Math.min(TIMELINE_END_DAY, parseDateToDay(eIso));
            if (e > s) {
              ticks.push({
                x: (s - TIMELINE_START_DAY) * pxPerDay,
                width: (e - s) * pxPerDay,
                label: `Q${q + 1} ${y}`,
              });
            }
          }
        }
      }
    } else if (zoom === 'month') {
      for (let y = 2023; y <= 2028; y++) {
        for (let m = 1; m <= 12; m++) {
          const sIso = `${y}-${String(m).padStart(2, '0')}-01`;
          const ny = m === 12 ? y + 1 : y;
          const nm = m === 12 ? 1 : m + 1;
          const eIso = `${ny}-${String(nm).padStart(2, '0')}-01`;
          const s = Math.max(TIMELINE_START_DAY, parseDateToDay(sIso));
          const e = Math.min(TIMELINE_END_DAY, parseDateToDay(eIso));
          if (e > s) {
            ticks.push({
              x: (s - TIMELINE_START_DAY) * pxPerDay,
              width: (e - s) * pxPerDay,
              label: `${monthNames[m - 1]} ${String(y).slice(2)}`,
            });
          }
        }
      }
    } else if (zoom === 'week') {
      for (let d = TIMELINE_START_DAY; d < TIMELINE_END_DAY; d += 7) {
        const iso = dayToIso(d);
        ticks.push({
          x: (d - TIMELINE_START_DAY) * pxPerDay,
          width: 7 * pxPerDay,
          label: `${iso.slice(8, 10)}.${iso.slice(5, 7)}`,
        });
      }
    } else {
      for (let d = TIMELINE_START_DAY; d < TIMELINE_END_DAY; d += 1) {
        const iso = dayToIso(d);
        ticks.push({
          x: (d - TIMELINE_START_DAY) * pxPerDay,
          width: pxPerDay,
          label: iso.slice(8, 10),
          sub: iso.slice(8, 10) === '01' ? `${monthNames[Number(iso.slice(5, 7)) - 1]}` : undefined,
        });
      }
    }
    return ticks;
  }, [zoom, pxPerDay]);

  const todayX = (parseDateToDay(REPORT_DATE) - TIMELINE_START_DAY) * pxPerDay;

  const getBarRect = useCallback(
    (task: Task) => {
      let sDay = parseDateToDay(task.start);
      let fDay = parseDateToDay(task.finish);
      if (dragPreview && dragPreview.uid === task.uid) {
        if (dragPreview.mode === 'move') {
          sDay += dragPreview.deltaDays;
          fDay += dragPreview.deltaDays;
        } else if (dragPreview.mode === 'resize') {
          fDay = Math.max(sDay, fDay + dragPreview.deltaDays);
        }
      }
      const left = (sDay - TIMELINE_START_DAY) * pxPerDay;
      const rawWidth = Math.max(1, fDay - sDay + 1) * pxPerDay;
      const width = task.milestone ? 16 : Math.max(20, rawWidth);
      return { left, width, sDay, fDay };
    },
    [dragPreview, pxPerDay]
  );

  // Dual Pointer + Mouse Drag Engine (works reliably in iframes, legacy browsers, and touch)
  const startDragSession = useCallback(
    (
      source: 'pointer' | 'mouse',
      initial: DragState,
      targetEl?: HTMLElement | null,
      pointerId?: number
    ) => {
      if (
        (initial.mode === 'move' || initial.mode === 'resize') &&
        !canEditSchedule
      ) {
        showSummaryNotice('недоступно для вашей роли');
        return;
      }
      if (initial.mode === 'link' && !canEditLinks) {
        showSummaryNotice('недоступно для вашей роли');
        return;
      }
      if (dragRef.current) return; // Already initiated by primary event (e.g. pointerdown before mousedown)
      dragWindowCleanupRef.current?.();
      dragSourceRef.current = source;
      dragRef.current = initial;
      setDragPreview(initial);
      setSelectedUid(initial.uid);

      if (source === 'pointer' && targetEl && pointerId !== undefined) {
        try {
          targetEl.setPointerCapture(pointerId);
        } catch {
          // ignore if capture is unsupported in iframe
        }
      }

      const handleMove = (clientX: number, clientY: number) => {
        const cur = dragRef.current;
        if (!cur) return;
        const dx = clientX - cur.startX;
        const dy = clientY - cur.startY;
        const movedPx = Math.max(cur.movedPx, Math.hypot(dx, dy));

        if (cur.mode === 'move' || cur.mode === 'resize') {
          const deltaDays = Math.round(dx / pxPerDayRef.current);
          if (deltaDays !== cur.deltaDays || movedPx !== cur.movedPx) {
            const updated: DragState = { ...cur, deltaDays, movedPx };
            dragRef.current = updated;
            setDragPreview(updated);
          }
        } else if (cur.mode === 'link' && rightScrollRef.current) {
          const rect = rightScrollRef.current.getBoundingClientRect();
          const relX = clientX - rect.left + rightScrollRef.current.scrollLeft;
          const relY = clientY - rect.top + rightScrollRef.current.scrollTop;
          const hoverRowIdx = findRowIndexAtY(rowTopsRef.current, relY);
          const rows = visibleRowsRef.current;
          const hoverTask =
            hoverRowIdx >= 0 && hoverRowIdx < rows.length ? rows[hoverRowIdx] : null;
          const updated: DragState = {
            ...cur,
            movedPx,
            currentX: relX,
            currentY: relY,
            hoverTargetUid:
              hoverTask && hoverTask.uid !== cur.uid ? hoverTask.uid : null,
          };
          dragRef.current = updated;
          setDragPreview(updated);
        }
      };

      const finishSession = (commit: boolean) => {
        dragWindowCleanupRef.current?.();
        dragWindowCleanupRef.current = null;
        const cur = dragRef.current;
        dragRef.current = null;
        dragSourceRef.current = null;
        setDragPreview(null);

        if (source === 'pointer' && targetEl && pointerId !== undefined) {
          try {
            if (targetEl.hasPointerCapture?.(pointerId)) {
              targetEl.releasePointerCapture(pointerId);
            }
          } catch {
            // ignore
          }
        }

        if (!commit || !cur) return;

        if (cur.mode === 'move' && cur.deltaDays !== 0) {
          const newStart = dayToIso(cur.origStartDay + cur.deltaDays);
          const newFinish = dayToIso(cur.origFinishDay + cur.deltaDays);
          onTaskDateChange(cur.uid, newStart, newFinish);
        } else if (cur.mode === 'resize' && cur.deltaDays !== 0) {
          const newStart = dayToIso(cur.origStartDay);
          const newFinish = dayToIso(
            Math.max(cur.origStartDay, cur.origFinishDay + cur.deltaDays)
          );
          onTaskDateChange(cur.uid, newStart, newFinish);
        } else if (cur.mode === 'link' && cur.hoverTargetUid !== null) {
          setPendingLink({
            predUid: cur.uid,
            succUid: cur.hoverTargetUid,
            suggestedType: cur.linkFromEdge === 'start' ? 'SS' : 'FS',
          });
        }
      };

      if (source === 'pointer') {
        const onWinPointerMove = (ev: PointerEvent) => handleMove(ev.clientX, ev.clientY);
        const onWinPointerUp = () => finishSession(true);
        const onWinPointerCancel = () => finishSession(false);
        window.addEventListener('pointermove', onWinPointerMove);
        window.addEventListener('pointerup', onWinPointerUp);
        window.addEventListener('pointercancel', onWinPointerCancel);
        dragWindowCleanupRef.current = () => {
          window.removeEventListener('pointermove', onWinPointerMove);
          window.removeEventListener('pointerup', onWinPointerUp);
          window.removeEventListener('pointercancel', onWinPointerCancel);
        };
      } else {
        const onWinMouseMove = (ev: MouseEvent) => handleMove(ev.clientX, ev.clientY);
        const onWinMouseUp = () => finishSession(true);
        window.addEventListener('mousemove', onWinMouseMove);
        window.addEventListener('mouseup', onWinMouseUp);
        dragWindowCleanupRef.current = () => {
          window.removeEventListener('mousemove', onWinMouseMove);
          window.removeEventListener('mouseup', onWinMouseUp);
        };
      }
    },
    [onTaskDateChange, canEditSchedule, canEditLinks, showSummaryNotice]
  );

  // Summary bar drag attempt feedback
  const summaryAttemptRef = useRef<{ source: 'pointer' | 'mouse'; startX: number; startY: number } | null>(null);
  const startSummaryDragGuard = useCallback(
    (source: 'pointer' | 'mouse', clientX: number, clientY: number, uid: number) => {
      if (summaryAttemptRef.current) return;
      summaryAttemptRef.current = { source, startX: clientX, startY: clientY };
      setSelectedUid(uid);

      const onMove = (x: number, y: number) => {
        const attempt = summaryAttemptRef.current;
        if (!attempt) return;
        if (Math.hypot(x - attempt.startX, y - attempt.startY) >= 4) {
          showSummaryNotice('Раздел считается автоматически по вложенным работам');
          cleanup();
        }
      };

      const cleanup = () => {
        summaryAttemptRef.current = null;
        window.removeEventListener('pointermove', onPtrMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', cleanup);
      };
      const onPtrMove = (ev: PointerEvent) => onMove(ev.clientX, ev.clientY);
      const onMouseMove = (ev: MouseEvent) => onMove(ev.clientX, ev.clientY);

      if (source === 'pointer') {
        window.addEventListener('pointermove', onPtrMove);
        window.addEventListener('pointerup', cleanup);
      } else {
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', cleanup);
      }
    },
    [showSummaryNotice]
  );

  // Splitter drag engine (Table | Chart divider)
  const startSplitterDrag = useCallback(
    (source: 'pointer' | 'mouse', startX: number) => {
      if (splitSourceRef.current) return;
      splitCleanupRef.current?.();
      splitSourceRef.current = source;
      const startWidth = leftPaneWidth;

      const onMove = (clientX: number) => {
        const containerW = workspaceRef.current?.clientWidth || 1200;
        const maxW = Math.max(320, containerW - 260);
        const nextW = Math.max(260, Math.min(maxW, startWidth + (clientX - startX)));
        setLeftPaneWidth(Math.round(nextW));
      };

      const cleanup = () => {
        splitSourceRef.current = null;
        splitCleanupRef.current = null;
        window.removeEventListener('pointermove', onPtrMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', cleanup);
      };
      const onPtrMove = (ev: PointerEvent) => onMove(ev.clientX);
      const onMouseMove = (ev: MouseEvent) => onMove(ev.clientX);

      if (source === 'pointer') {
        window.addEventListener('pointermove', onPtrMove);
        window.addEventListener('pointerup', cleanup);
      } else {
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', cleanup);
      }
      splitCleanupRef.current = cleanup;
    },
    [leftPaneWidth]
  );

  const openCellPopover = (
    e: React.MouseEvent<HTMLElement>,
    uid: number,
    field: InlineEditField
  ) => {
    e.stopPropagation();
    setSelectedUid(uid);
    if (!canEditSchedule) {
      showSummaryNotice('недоступно для вашей роли');
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setActiveCellPopover({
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

  const openQuickAdd = (opts: {
    parentUid: number;
    afterUid?: number;
    templateTask?: Task | null;
  }) => {
    setAddModalParentUid(opts.parentUid);
    setAddModalAfterUid(opts.afterUid);
    setAddName('');
    setAddStart(opts.templateTask?.start || REPORT_DATE);
    setAddDuration(5);
    setAddResponsibleId(opts.templateTask?.responsibleId || '');
    setAddContractorId(opts.templateTask?.contractorId || '');
  };

  const openQuickAddForRow = (task: Task) => {
    const parentUid = task.summary ? task.uid : (task.pid ?? task.uid);
    openQuickAdd({ parentUid, templateTask: task });
  };

  const openRowContextMenu = (e: React.MouseEvent, task: Task) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedUid(task.uid);
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 240),
      y: Math.min(e.clientY, window.innerHeight - 200),
      task,
    });
  };

  const countDescendants = useCallback(
    (rootUid: number): number => {
      let count = 0;
      const stack = [...(childrenMap.get(rootUid) ?? [])];
      while (stack.length > 0) {
        const id = stack.pop()!;
        count++;
        for (const ch of childrenMap.get(id) ?? []) stack.push(ch);
      }
      return count;
    },
    [childrenMap]
  );

  // Visible dependency arrows — always render selected task's arrows and active root chain arrows!
  const visibleArrows = useMemo(() => {
    if (!showLinks && !traceChainActive) return [];
    const minY = scrollTop - 300;
    const maxY = scrollTop + viewportHeight + 300;
    const arrows: Array<{
      id: string;
      predUid: number;
      succUid: number;
      type: LinkType;
      pathD: string;
      isCritical: boolean;
      isSelected: boolean;
      isConflict: boolean;
      isChain: boolean;
    }> = [];

    const conflictIds = new Set(conflicts.map((c) => `${c.predUid}->${c.taskUid}:${c.type}`));

    for (let i = 0; i < visibleRows.length; i++) {
      const succ = visibleRows[i];
      if (!succ.preds || succ.preds.length === 0) continue;
      const succCenterOffset = Math.max(10, Math.round(rowLayout.heights[i] / 2) - 4);
      const succY = rowLayout.tops[i] + succCenterOffset;

      for (const p of succ.preds) {
        const predIdx = rowIndexMap.get(p.uid);
        if (predIdx === undefined) continue;
        const predCenterOffset = Math.max(10, Math.round(rowLayout.heights[predIdx] / 2) - 4);
        const predY = rowLayout.tops[predIdx] + predCenterOffset;
        const pred = visibleRows[predIdx];

        const edgeKey = `${pred.uid}->${succ.uid}:${p.type}`;
        const isChain = traceChainActive && activeChain.edgeKeys.has(edgeKey);
        if (!showLinks && !isChain) continue;

        const isSel = selectedUid === pred.uid || selectedUid === succ.uid;
        const topY = Math.min(predY, succY);
        const botY = Math.max(predY, succY);
        if (!isSel && !isChain && (botY < minY || topY > maxY)) continue;

        if (!isSel && !isChain && arrows.length >= 280) continue;

        const predRect = getBarRect(pred);
        const succRect = getBarRect(succ);

        const startX = p.type === 'FS' ? predRect.left + predRect.width : predRect.left;
        const endX = succRect.left;

        let pathD = '';
        if (endX >= startX + 8) {
          const mid = startX + 6;
          pathD = `M ${startX} ${predY} L ${mid} ${predY} L ${mid} ${succY} L ${endX} ${succY}`;
        } else {
          const turnY = succY > predY ? predY + 14 : predY - 14;
          pathD = `M ${startX} ${predY} L ${startX + 8} ${predY} L ${startX + 8} ${turnY} L ${endX - 10} ${turnY} L ${endX - 10} ${succY} L ${endX} ${succY}`;
        }

        const isCrit =
          showCritical && criticalSet.has(pred.uid) && criticalSet.has(succ.uid);
        const isConf = conflictIds.has(edgeKey);

        arrows.push({
          id: edgeKey,
          predUid: pred.uid,
          succUid: succ.uid,
          type: p.type,
          pathD,
          isCritical: isCrit,
          isSelected: isSel,
          isConflict: isConf,
          isChain,
        });
      }
    }

    return arrows;
  }, [
    showLinks,
    traceChainActive,
    activeChain,
    visibleRows,
    rowIndexMap,
    scrollTop,
    viewportHeight,
    getBarRect,
    showCritical,
    criticalSet,
    selectedUid,
    conflicts,
    rowLayout,
  ]);

  // Column drag-and-drop reordering & visibility handlers
  const reorderColumn = (fromKey: GanttColumnKey, toKey: GanttColumnKey) => {
    if (fromKey === toKey) return;
    setColState((prev) => {
      const nextOrder = [...prev.order];
      const fromIdx = nextOrder.indexOf(fromKey);
      const toIdx = nextOrder.indexOf(toKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, fromKey);
      return { ...prev, order: nextOrder };
    });
  };

  const moveColumnStep = (key: GanttColumnKey, dir: -1 | 1) => {
    setColState((prev) => {
      const nextOrder = [...prev.order];
      const idx = nextOrder.indexOf(key);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= nextOrder.length) return prev;
      const [item] = nextOrder.splice(idx, 1);
      nextOrder.splice(target, 0, item);
      return { ...prev, order: nextOrder };
    });
  };

  const toggleColumnVisibility = (key: GanttColumnKey) => {
    setColState((prev) => {
      const has = prev.visible.includes(key);
      if (has && prev.visible.length <= 1) return prev; // Keep at least 1 column visible
      return {
        ...prev,
        visible: has ? prev.visible.filter((k) => k !== key) : [...prev.visible, key],
      };
    });
  };

  const selectedTask = selectedUid !== null ? taskMap.get(selectedUid) ?? null : null;

  return (
    <div className="flex flex-col gap-3 h-[calc(100vh-88px)] min-h-[420px]">
      <MethodologyPanel moduleId="gantt" />

      {/* Gantt Control Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchMatches.length > 0) {
                  const next =
                    (searchIdx + (e.shiftKey ? -1 : 1) + searchMatches.length) %
                    searchMatches.length;
                  setSearchIdx(next);
                  expandAncestorsAndScrollTo(searchMatches[next].uid);
                }
              }}
              placeholder="Поиск работы или WBS (1.1.4.2)..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchMatches.length > 0 && (
            <div className="flex items-center gap-1 text-xs bg-blue-50 border border-blue-200 rounded px-2 py-1">
              <span className="font-mono text-blue-700 tabular-nums">
                {searchIdx + 1}/{searchMatches.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  const m = searchMatches[searchIdx];
                  if (m) expandAncestorsAndScrollTo(m.uid);
                }}
                className="text-blue-700 hover:underline font-medium px-1 cursor-pointer whitespace-nowrap"
              >
                Перейти
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = (searchIdx + 1) % searchMatches.length;
                  setSearchIdx(next);
                  expandAncestorsAndScrollTo(searchMatches[next].uid);
                }}
                className="text-blue-600 hover:text-blue-800 px-1 cursor-pointer"
                title="Следующее совпадение"
              >
                →
              </button>
            </div>
          )}

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <div className="flex items-center gap-1 text-xs">
            <Layers className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
            {[2, 3, 4, 6, 10].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => expandToLevel(lvl)}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 rounded cursor-pointer whitespace-nowrap"
              >
                {lvl === 10 ? 'Все' : `Ур.${lvl}`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 relative">
          <div className="flex items-center border border-slate-200 rounded overflow-hidden">
            {(Object.keys(ZOOM_LABELS) as GanttZoom[]).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  zoom === z
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {ZOOM_LABELS[z]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCritical((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium border rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showCritical
                ? 'bg-red-50 text-red-700 border-red-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Крит. путь
          </button>

          <button
            type="button"
            onClick={() => {
              setOnlyCritical((v) => {
                const next = !v;
                if (next) setShowCritical(true);
                return next;
              });
            }}
            title="Показать в таблице и на графике только задачи критического пути"
            className={`px-2.5 py-1 text-xs font-medium border rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              onlyCritical
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-white text-[#111] border-slate-300 hover:bg-slate-50'
            }`}
          >
            Только крит. ({criticalSet.size})
          </button>

          <button
            type="button"
            onClick={() => setShowLinks((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showLinks
                ? 'bg-blue-50 text-blue-700 border-blue-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Связи</span>
          </button>

          {/* Column Settings Button & Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnsPopover((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showColumnsPopover
                  ? 'bg-blue-50 text-blue-700 border-blue-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="Настройка порядка и видимости столбцов"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Колонки ({activeColumns.length})</span>
            </button>

            {showColumnsPopover && (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-72 bg-white border border-slate-300 rounded-lg shadow-xl p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-semibold text-slate-900">Столбцы таблицы Ганта</span>
                  <button
                    type="button"
                    onClick={() => setShowColumnsPopover(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Перетаскивайте заголовки прямо в таблице или настройте порядок и видимость здесь:
                </p>
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {colState.order.map((key, i) => {
                    if (isForeman && PRICE_COLUMNS.has(key)) return null;
                    const meta = COLUMN_META_MAP.get(key);
                    if (!meta) return null;
                    const checked = colState.visible.includes(key);
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-slate-50"
                      >
                        <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleColumnVisibility(key)}
                            className="accent-blue-600"
                          />
                          <span className="truncate text-slate-800">{meta.label}</span>
                        </label>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={i === 0}
                            onClick={() => moveColumnStep(key, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="Сдвинуть левее"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={i === colState.order.length - 1}
                            onClick={() => moveColumnStep(key, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="Сдвинуть правее"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => setColState(DEFAULT_COLUMN_STATE)}
                    className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                  >
                    Сбросить столбцы
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowColumnsPopover(false)}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded cursor-pointer"
                  >
                    Готово
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canEditTasks}
            onClick={() => {
              if (!canEditTasks) return;
              const anchor = selectedTask || tasks[0];
              if (anchor) openQuickAddForRow(anchor);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded whitespace-nowrap shrink-0 cursor-pointer"
            title={
              !canEditTasks
                ? 'недоступно для вашей роли'
                : 'Добавить задачу в выбранный раздел или корень графика'
            }
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Задача</span>
          </button>

          <button
            type="button"
            onClick={centerOnToday}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Сегодня · 21.01.25</span>
          </button>

          {canUndo && canEditSchedule && (
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#111] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Отменить</span>
            </button>
          )}
        </div>
      </div>

      {/* Conflict / Action Strip */}
      {(lastActionNotice || conflicts.length > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">
              {lastActionNotice ||
                `Обнаружено конфликтов связей (FS/SS): ${conflicts.length}.`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {conflicts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => expandAncestorsAndScrollTo(conflicts[0].taskUid)}
                  className="px-2 py-1 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-medium rounded cursor-pointer whitespace-nowrap"
                >
                  К первому конфликту ({conflicts.length})
                </button>
                <button
                  type="button"
                  disabled={!canEditSchedule}
                  title={!canEditSchedule ? 'недоступно для вашей роли' : undefined}
                  onClick={() => {
                    if (!canEditSchedule) return;
                    onAutoAlignConflicts();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed text-amber-900 font-medium rounded cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Автовыровнять связи</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Selected Task Quick Inspector Strip with Full Hierarchy Path & Trace Chain */}
      {selectedTask && (() => {
        const selTrail = getTaskHierarchyTrail(selectedTask, taskMap);
        return (
          <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-col gap-1 min-w-0 flex-1">
              {selTrail.pathLabel && (
                <div className="text-[11px] text-slate-500 truncate">
                  <span className="text-slate-400">Путь: </span>
                  <span className="font-medium text-slate-700">{selTrail.pathLabel}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                <span className="font-mono font-semibold text-blue-700">WBS {selectedTask.path}</span>
                <span className="font-semibold text-slate-900 truncate max-w-md">
                  {selectedTask.name}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-slate-600 tabular-nums">
                  {formatDateRu(selectedTask.start)} — {formatDateRu(selectedTask.finish)} ({selectedTask.progress}%)
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  Отв.:{' '}
                  {selectedTask.responsibleId && teamMap.has(selectedTask.responsibleId) ? (
                    <button
                      type="button"
                      onClick={() => onInspectPerson(selectedTask.responsibleId)}
                      className="font-medium text-blue-700 hover:underline cursor-pointer"
                      title="Перейти на страницу Команды с фильтром по сотруднику"
                    >
                      {teamMap.get(selectedTask.responsibleId)!.name}
                    </button>
                  ) : (
                    <strong className="font-medium text-slate-500">Не назначен</strong>
                  )}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  Подрядчик:{' '}
                  {selectedTask.contractorId && contractorMap.has(selectedTask.contractorId) ? (
                    <button
                      type="button"
                      onClick={() => onInspectContractor(selectedTask.contractorId)}
                      className="font-medium text-blue-700 hover:underline cursor-pointer"
                      title="Перейти на страницу Подрядчика"
                    >
                      {contractorMap.get(selectedTask.contractorId)!.name}
                    </button>
                  ) : (
                    <strong className="font-medium text-slate-500">Не назначен</strong>
                  )}
                </span>
              </div>
              {traceChainActive && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-indigo-800">
                  <span className="font-semibold">
                    Подсвечена цепочка от начала проекта: {activeChain.chainUids.size} работ
                  </span>
                  {activeChain.rootUids.length > 0 && (
                    <span className="text-slate-500">· Истоки:</span>
                  )}
                  {activeChain.rootUids.slice(0, 3).map((rUid) => {
                    const rt = taskMap.get(rUid);
                    if (!rt) return null;
                    return (
                      <button
                        key={rUid}
                        type="button"
                        onClick={() => expandAncestorsAndScrollTo(rUid)}
                        className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 font-mono cursor-pointer"
                        title={`Перейти к истоку цепочки: ${rt.path} ${rt.name}`}
                      >
                        {rt.path} {rt.name.slice(0, 28)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTraceChainActive((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 border font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                  traceChainActive
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                }`}
                title="Подсветить всю цепочку предшественников до старта проекта"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Цепочка от начала</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTaskForDrawer(selectedTask.uid)}
                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded whitespace-nowrap cursor-pointer"
              >
                Карточка и правка
              </button>
            </div>
          </div>
        );
      })()}

      {/* Summary edit protection toast */}
      {summaryNotice && (
        <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2 flex items-center justify-between gap-2 text-xs shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{summaryNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSummaryNotice(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Hint Panel above Gantt Table (state kept in session memory) */}
      {!hintCollapsed ? (
        <div className="bg-blue-50/80 border border-blue-200 rounded-lg px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs text-blue-900">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate sm:whitespace-normal">
              {canEditSchedule
                ? 'Тяните полоску — сдвиг; край — длительность; клик по дате — календарь; клик по % — ползунок; клик по Предшественникам/Последователям — добавить или удалить связь'
                : isForeman
                  ? 'Режим просмотра для Прораба: сроки, связи и расположение работ в проекте (изменение факта — через «Ежедневный отчёт»)'
                  : 'Режим просмотра: редактирование графика недоступно для вашей роли (двойной клик по строке открывает карточку)'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setHintCollapsed(true)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 shrink-0 cursor-pointer"
          >
            <span>Свернуть</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setHintCollapsed(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
          >
            <HelpCircle className="w-3 h-3" />
            <span>Подсказка по редактированию</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Split Virtualized Gantt Workspace */}
      <div
        ref={workspaceRef}
        className="flex-1 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-0 relative"
      >
        {/* Dual Header with Resizable Splitter */}
        <div className="flex border-b border-slate-300 bg-slate-100/90 shrink-0 min-h-[48px]">
          <div
            ref={leftHeaderRef}
            style={{ width: leftPaneWidth }}
            className="shrink-0 overflow-hidden"
          >
            <div
              style={{ width: tableContentWidth }}
              className="h-full flex items-stretch text-[11px] font-bold uppercase tracking-wide text-[#111]"
            >
              <div
                style={{ width: ROW_ACTION_GUTTER_WIDTH }}
                className="sticky left-0 z-20 bg-slate-100 shrink-0 flex items-center justify-center text-xs text-slate-700 border-r border-slate-300 py-1.5"
                title="Быстрые действия (+ добавить, удалить)"
              >
                + / ✕
              </div>
              {activeColumns.map((col) => {
                const stickyInfo = stickyColumnOffsets.get(col.key);
                return (
                  <div
                    key={col.key}
                    draggable
                    onDragStart={(e) => {
                      setDragColKey(col.key);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', col.key);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragColKey && dragColKey !== col.key) {
                        setDropTargetColKey(col.key);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropTargetColKey === col.key) setDropTargetColKey(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragColKey) reorderColumn(dragColKey, col.key);
                      setDragColKey(null);
                      setDropTargetColKey(null);
                    }}
                    onDragEnd={() => {
                      setDragColKey(null);
                      setDropTargetColKey(null);
                    }}
                    style={{
                      width: col.width,
                      ...(stickyInfo
                        ? { position: 'sticky', left: stickyInfo.left, zIndex: 20 }
                        : {}),
                    }}
                    title="Перетащите заголовок для изменения порядка столбцов"
                    className={`shrink-0 flex items-center gap-1 px-1.5 py-1.5 cursor-grab active:cursor-grabbing select-none hover:bg-slate-200/60 transition-colors border-r ${
                      stickyInfo
                        ? `bg-slate-100 ${
                            stickyInfo.isLastSticky
                              ? 'border-r-slate-400 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]'
                              : 'border-r-slate-300'
                          }`
                        : 'border-r-slate-300'
                    } ${
                      col.align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
                    } ${
                      dropTargetColKey === col.key ? 'border-l-2 border-l-blue-600 bg-blue-50' : ''
                    }`}
                  >
                    <GripVertical className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="whitespace-normal break-words leading-tight min-w-0">
                      {col.key === 'name'
                        ? `${col.label} (${visibleRows.length}/${tasks.length})`
                        : col.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Header Splitter Divider */}
          <div
            data-gantt-splitter="header"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              startSplitterDrag('pointer', e.clientX);
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              startSplitterDrag('mouse', e.clientX);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setLeftPaneWidth(DEFAULT_LEFT_PANE_WIDTH);
            }}
            title="Потяните границу для изменения ширины таблицы · Двойной клик — сбросить"
            className="w-1.5 shrink-0 bg-slate-200 hover:bg-blue-500 active:bg-blue-600 cursor-col-resize transition-colors flex items-center justify-center select-none z-20"
          >
            <div className="w-px h-5 bg-slate-400/70 pointer-events-none" />
          </div>

          <div ref={headerScrollRef} className="flex-1 overflow-hidden relative select-none">
            <div className="relative h-full" style={{ width: timelineWidth }}>
              {timelineTicks.map((tk, i) => (
                <div
                  key={i}
                  style={{ left: tk.x, width: tk.width }}
                  className="absolute top-0 bottom-0 border-r border-slate-200 px-1.5 flex flex-col justify-center text-xs font-mono text-slate-700 truncate"
                >
                  {tk.sub && <span className="text-[11px] text-blue-600 leading-none">{tk.sub}</span>}
                  <span className="truncate">{tk.label}</span>
                </div>
              ))}
              <div
                style={{ left: todayX }}
                className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center justify-end pointer-events-none"
              >
                <span className="px-1.5 py-0.5 bg-red-600 text-white text-[11px] font-mono font-semibold rounded-t whitespace-nowrap">
                  21.01.25
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Synchronized Virtualized Bodies */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Table with Dynamic Reorderable Columns + Double-Click Inline Editing */}
          <div
            ref={leftScrollRef}
            onScroll={handleLeftScroll}
            style={{ width: leftPaneWidth }}
            className="shrink-0 overflow-y-scroll overflow-x-scroll always-scrollbar"
          >
            <div style={{ height: totalHeight, width: tableContentWidth, position: 'relative' }}>
              {sliceRows.map((task, idx) => {
                const absIdx = startIdx + idx;
                const rowTop = rowLayout.tops[absIdx] ?? absIdx * rowHeight;
                const curRowH = rowLayout.heights[absIdx] ?? rowHeight;
                const isExpanded = expandedUids.has(task.uid);
                const isSelected = selectedUid === task.uid;
                const isPred = relatedHighlights.preds.has(task.uid);
                const isSucc = relatedHighlights.succs.has(task.uid);
                const isChainNode = traceChainActive && activeChain.chainUids.has(task.uid);
                const isCrit = showCritical && criticalSet.has(task.uid);
                const hasConflict = conflictTaskUids.has(task.uid);
                const isFlashed = flashedUids.has(task.uid);

                const fStart = getTaskFactStart(task);
                const fFinish = getTaskFactFinish(task);
                const trail = getTaskHierarchyTrail(task, taskMap);
                const preds = task.preds ?? [];
                const succs = successorsMap.get(task.uid) ?? [];

                const renderDateCell = (
                  colWidth: number,
                  field: 'start' | 'finish' | 'factStart' | 'factFinish',
                  isoVal: string
                ) => {
                  const locked = task.summary || (field === 'finish' && task.milestone);
                  return (
                    <div
                      style={{ width: colWidth }}
                      onClick={(e) => {
                        if (task.summary) {
                          e.stopPropagation();
                          showSummaryNotice('Раздел считается автоматически по вложенным работам');
                          return;
                        }
                        if (locked) return;
                        openCellPopover(e, task.uid, field);
                      }}
                      onDoubleClick={(e) => {
                        if (task.summary) {
                          e.stopPropagation();
                          showSummaryNotice('Раздел считается автоматически по вложенным работам');
                          return;
                        }
                        if (locked) return;
                        openCellPopover(e, task.uid, field);
                      }}
                      title={
                        !canEditSchedule
                          ? 'недоступно для вашей роли'
                          : task.summary
                            ? 'Раздел считается автоматически по вложенным работам'
                            : 'Нажмите, чтобы выбрать дату из календаря'
                      }
                      className={`flex items-center justify-end shrink-0 font-mono text-xs px-1.5 py-1.5 tabular-nums select-none border-r border-slate-200 ${
                        locked || !canEditSchedule
                          ? 'text-slate-600'
                          : 'text-[#111] hover:text-blue-700 hover:bg-blue-50/70 cursor-pointer'
                      }`}
                    >
                      {isoVal ? `${isoVal.slice(8, 10)}.${isoVal.slice(5, 7)}.${isoVal.slice(2, 4)}` : '—'}
                    </div>
                  );
                };

                const stickyCellBg = isFlashed
                  ? 'bg-emerald-100'
                  : isSelected
                    ? 'bg-blue-100'
                    : isChainNode
                      ? 'bg-indigo-100'
                      : isPred
                        ? 'bg-amber-50'
                        : isSucc
                          ? 'bg-indigo-50'
                          : task.summary
                            ? 'bg-slate-50'
                            : 'bg-white';

                const stickyCellStyle = (colKey: GanttColumnKey) => {
                  const info = stickyColumnOffsets.get(colKey);
                  if (!info) return { extraStyle: undefined, extraCls: '' };
                  return {
                    extraStyle: { position: 'sticky' as const, left: info.left, zIndex: 20 },
                    extraCls: `${stickyCellBg} ${
                      info.isLastSticky
                        ? 'border-r border-slate-300 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]'
                        : ''
                    }`,
                  };
                };

                const openLinkEditorForCell = (
                  e: React.MouseEvent<HTMLElement>,
                  mode: 'preds' | 'succs'
                ) => {
                  if (!canEditLinks) return;
                  e.stopPropagation();
                  setSelectedUid(task.uid);
                  const r = e.currentTarget.getBoundingClientRect();
                  setActiveLinkPopover({
                    uid: task.uid,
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

                const renderCell = (col: GanttColumnMeta) => {
                  switch (col.key) {
                    case 'wbs': {
                      const st = stickyCellStyle('wbs');
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width, ...(st.extraStyle || {}) }}
                          className={`flex items-center shrink-0 font-mono text-xs text-[#111] px-1.5 py-1.5 tabular-nums select-none border-r border-slate-200 break-all ${st.extraCls}`}
                          title={task.path}
                        >
                          {task.path}
                        </div>
                      );
                    }
                    case 'name': {
                      const st = stickyCellStyle('name');
                      return (
                        <div
                          key={col.key}
                          style={{
                            width: col.width,
                            paddingLeft: `${Math.min(task.level, 7) * 9 + 4}px`,
                            ...(st.extraStyle || {}),
                          }}
                          className={`shrink-0 flex items-start gap-1.5 pr-2 py-1.5 min-w-0 select-none text-sm border-r border-slate-200 ${st.extraCls}`}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSelectTaskForDrawer(task.uid);
                          }}
                        >
                          {task.summary ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(task.uid);
                              }}
                              className="p-0.5 text-slate-700 hover:text-[#111] rounded shrink-0 cursor-pointer mt-0.5"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="w-4 shrink-0 inline-flex justify-center mt-1">
                              {task.milestone ? (
                                <Diamond className="w-2.5 h-2.5 text-amber-600 fill-amber-500" />
                              ) : null}
                            </span>
                          )}
                          <span
                            className={`whitespace-normal break-words leading-snug min-w-0 flex-1 ${
                              task.summary
                                ? 'font-bold text-[#111]'
                                : isCrit
                                  ? 'font-semibold text-red-700'
                                  : 'text-[#111]'
                            }`}
                            title={task.name}
                          >
                            {task.name}
                          </span>
                          {hasConflict && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5"
                              aria-label="Конфликт связи"
                            />
                          )}
                        </div>
                      );
                    }
                    case 'block':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex items-center shrink-0 text-xs text-slate-700 px-1.5 py-1.5 select-none border-r border-slate-200 whitespace-normal break-words leading-snug"
                          title={trail.pathLabel || 'Корень проекта'}
                        >
                          <span>{trail.pathLabel || 'Корень проекта'}</span>
                        </div>
                      );
                    case 'preds':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          onClick={(e) => {
                            if (canEditLinks) openLinkEditorForCell(e, 'preds');
                          }}
                          title={
                            canEditLinks
                              ? 'Клик — добавить или удалить предшественников (FS/SS)'
                              : undefined
                          }
                          className={`flex flex-col justify-center gap-0.5 shrink-0 text-xs px-1.5 py-1 select-none border-r border-slate-200 min-w-0 ${
                            canEditLinks ? 'hover:bg-blue-50/50 cursor-pointer' : ''
                          }`}
                        >
                          {preds.length === 0 ? (
                            <span className={canEditLinks ? 'text-slate-500 hover:text-blue-700' : 'text-slate-400'}>
                              {canEditLinks ? '+ Связь' : '—'}
                            </span>
                          ) : (
                            <>
                              {preds.slice(0, 2).map((p) => {
                                const pt = taskMap.get(p.uid);
                                if (!pt) return null;
                                return (
                                  <div
                                    key={`${p.uid}-${p.type}`}
                                    className="flex items-start justify-between gap-1 min-w-0"
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        expandAncestorsAndScrollTo(pt.uid);
                                      }}
                                      title={`Перейти к предшественнику: ${pt.path} ${pt.name} (${p.type})`}
                                      className="text-left text-blue-700 hover:text-blue-900 hover:underline cursor-pointer whitespace-normal break-words leading-tight min-w-0 flex-1"
                                    >
                                      <span className="font-mono font-semibold">{pt.path}</span>{' '}
                                      <span>{pt.name}</span>
                                    </button>
                                    {canEditLinks && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onDeleteLink(p.uid, task.uid);
                                        }}
                                        title={`Удалить связь ${pt.path} → ${task.path}`}
                                        aria-label={`Удалить предшественника ${pt.path}`}
                                        className="p-0.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                              <div className="flex items-center justify-between gap-1">
                                {preds.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (canEditLinks) {
                                        openLinkEditorForCell(e, 'preds');
                                      } else {
                                        onSelectTaskForDrawer(task.uid);
                                      }
                                    }}
                                    className="text-[11px] font-mono text-slate-700 hover:text-blue-700 cursor-pointer"
                                  >
                                    +{preds.length - 2} ещё
                                  </button>
                                )}
                                {canEditLinks && (
                                  <button
                                    type="button"
                                    onClick={(e) => openLinkEditorForCell(e, 'preds')}
                                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                                  >
                                    + ред.
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    case 'succs':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          onClick={(e) => {
                            if (canEditLinks) openLinkEditorForCell(e, 'succs');
                          }}
                          title={
                            canEditLinks
                              ? 'Клик — добавить или удалить последователей (FS/SS)'
                              : undefined
                          }
                          className={`flex flex-col justify-center gap-0.5 shrink-0 text-xs px-1.5 py-1 select-none border-r border-slate-200 min-w-0 ${
                            canEditLinks ? 'hover:bg-indigo-50/50 cursor-pointer' : ''
                          }`}
                        >
                          {succs.length === 0 ? (
                            <span className={canEditLinks ? 'text-slate-500 hover:text-indigo-700' : 'text-slate-400'}>
                              {canEditLinks ? '+ Связь' : '—'}
                            </span>
                          ) : (
                            <>
                              {succs.slice(0, 2).map((s) => {
                                const st = taskMap.get(s.uid);
                                if (!st) return null;
                                return (
                                  <div
                                    key={`${s.uid}-${s.type}`}
                                    className="flex items-start justify-between gap-1 min-w-0"
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        expandAncestorsAndScrollTo(st.uid);
                                      }}
                                      title={`Перейти к последователю: ${st.path} ${st.name} (${s.type})`}
                                      className="text-left text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer whitespace-normal break-words leading-tight min-w-0 flex-1"
                                    >
                                      <span className="font-mono font-semibold">{st.path}</span>{' '}
                                      <span>{st.name}</span>
                                    </button>
                                    {canEditLinks && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onDeleteLink(task.uid, s.uid);
                                        }}
                                        title={`Удалить связь ${task.path} → ${st.path}`}
                                        aria-label={`Удалить последователя ${st.path}`}
                                        className="p-0.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                              <div className="flex items-center justify-between gap-1">
                                {succs.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (canEditLinks) {
                                        openLinkEditorForCell(e, 'succs');
                                      } else {
                                        onSelectTaskForDrawer(task.uid);
                                      }
                                    }}
                                    className="text-[11px] font-mono text-slate-700 hover:text-indigo-700 cursor-pointer"
                                  >
                                    +{succs.length - 2} ещё
                                  </button>
                                )}
                                {canEditLinks && (
                                  <button
                                    type="button"
                                    onClick={(e) => openLinkEditorForCell(e, 'succs')}
                                    className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                                  >
                                    + ред.
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    case 'price':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex flex-col justify-center items-end shrink-0 font-mono px-1.5 py-1 tabular-nums select-none leading-tight border-r border-slate-200"
                        >
                          <span className="text-xs font-semibold text-[#111]">
                            {displayCompactRub(task.budget)}
                          </span>
                          <span
                            className={`text-[11px] ${
                              hidePrices
                                ? 'text-slate-600'
                                : task.fact > task.budget && task.budget > 0
                                  ? 'text-red-700 font-semibold'
                                  : 'text-blue-700'
                            }`}
                          >
                            {displayCompactRub(task.fact)}
                          </span>
                        </div>
                      );
                    case 'start':
                      return <React.Fragment key={col.key}>{renderDateCell(col.width, 'start', task.start)}</React.Fragment>;
                    case 'finish':
                      return <React.Fragment key={col.key}>{renderDateCell(col.width, 'finish', task.finish)}</React.Fragment>;
                    case 'factStart':
                      return <React.Fragment key={col.key}>{renderDateCell(col.width, 'factStart', fStart)}</React.Fragment>;
                    case 'factFinish':
                      return <React.Fragment key={col.key}>{renderDateCell(col.width, 'factFinish', fFinish)}</React.Fragment>;
                    case 'progress':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          onClick={(e) => {
                            if (task.summary) {
                              e.stopPropagation();
                              showSummaryNotice('Раздел считается автоматически по вложенным работам');
                              return;
                            }
                            openCellPopover(e, task.uid, 'progress');
                          }}
                          onDoubleClick={(e) => {
                            if (task.summary) {
                              e.stopPropagation();
                              showSummaryNotice('Раздел считается автоматически по вложенным работам');
                              return;
                            }
                            openCellPopover(e, task.uid, 'progress');
                          }}
                          title={
                            !canEditSchedule
                              ? 'недоступно для вашей роли'
                              : task.summary
                                ? 'Раздел считается автоматически по вложенным работам'
                                : 'Нажмите для выбора % (ползунок и кнопки 0/25/50/75/100)'
                          }
                          className={`flex items-center justify-end shrink-0 font-mono text-sm font-bold px-1.5 py-1.5 tabular-nums select-none border-r border-slate-200 ${
                            task.summary || !canEditSchedule
                              ? 'text-slate-700'
                              : 'text-[#111] hover:text-blue-700 hover:bg-blue-50/70 cursor-pointer'
                          }`}
                        >
                          <span>{task.progress}%</span>
                        </div>
                      );
                    case 'budget':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex items-center justify-end shrink-0 font-mono text-sm text-[#111] px-1.5 py-1.5 tabular-nums select-none border-r border-slate-200"
                        >
                          {displayCompactRub(task.budget)}
                        </div>
                      );
                    case 'fact':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex items-center justify-end shrink-0 font-mono text-sm text-blue-700 px-1.5 py-1.5 tabular-nums select-none border-r border-slate-200"
                        >
                          {displayCompactRub(task.fact)}
                        </div>
                      );
                    case 'responsible':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex items-center shrink-0 text-xs text-[#111] px-1.5 py-1.5 select-none border-r border-slate-200 whitespace-normal break-words leading-snug"
                        >
                          {teamMap.get(task.responsibleId)?.name.split(' ').slice(0, 2).join(' ') || '—'}
                        </div>
                      );
                    case 'contractor':
                      return (
                        <div
                          key={col.key}
                          style={{ width: col.width }}
                          className="flex items-center shrink-0 text-xs text-[#111] px-1.5 py-1.5 select-none border-r border-slate-200 whitespace-normal break-words leading-snug"
                        >
                          {contractorMap.get(task.contractorId)?.name || '—'}
                        </div>
                      );
                  }
                };

                return (
                  <div
                    key={task.uid}
                    ref={attachRowObserver}
                    data-gantt-row-uid={task.uid}
                    style={{
                      position: 'absolute',
                      top: rowTop,
                      left: 0,
                      right: 0,
                      minHeight: curRowH,
                    }}
                    onClick={() => setSelectedUid(task.uid)}
                    onContextMenu={(e) => openRowContextMenu(e, task)}
                    className={`group/row flex items-stretch border-b border-slate-200 text-sm cursor-pointer transition-colors duration-300 ${
                      isFlashed
                        ? 'bg-emerald-100/90 ring-1 ring-inset ring-emerald-500'
                        : isSelected
                          ? 'bg-blue-100/80 ring-1 ring-inset ring-blue-300'
                          : isChainNode
                            ? 'bg-indigo-100/70 ring-1 ring-inset ring-indigo-300'
                            : isPred
                              ? 'bg-amber-50/70'
                              : isSucc
                                ? 'bg-indigo-50/70'
                                : task.summary
                                  ? 'bg-slate-50/70 hover:bg-slate-100/80'
                                  : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    {/* Always-visible Left Actions: + Add & Trash */}
                    <div
                      style={{ width: ROW_ACTION_GUTTER_WIDTH }}
                      className={`sticky left-0 z-20 ${stickyCellBg} shrink-0 flex items-center justify-center gap-1 opacity-100 border-r border-slate-200 py-1`}
                    >
                      <button
                        type="button"
                        disabled={!canEditTasks}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!canEditTasks) return;
                          openQuickAddForRow(task);
                        }}
                        title={
                          !canEditTasks
                            ? 'недоступно для вашей роли'
                            : task.summary
                              ? 'Добавить подзадачу в этот раздел'
                              : 'Добавить работу в этот раздел'
                        }
                        aria-label="Добавить работу"
                        className="w-5 h-5 inline-flex items-center justify-center rounded bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      {task.level > 0 && (
                        <button
                          type="button"
                          disabled={!canEditTasks}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!canEditTasks) return;
                            setDeleteModalTask(task);
                          }}
                          title={
                            !canEditTasks
                              ? 'недоступно для вашей роли'
                              : task.summary
                                ? 'Удалить раздел со вложенными работами'
                                : 'Удалить работу'
                          }
                          aria-label="Удалить работу"
                          className="w-5 h-5 inline-flex items-center justify-center rounded bg-red-50 hover:bg-red-600 text-red-600 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {activeColumns.map(renderCell)}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Body Splitter Divider */}
          <div
            data-gantt-splitter="body"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              startSplitterDrag('pointer', e.clientX);
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              startSplitterDrag('mouse', e.clientX);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setLeftPaneWidth(DEFAULT_LEFT_PANE_WIDTH);
            }}
            title="Потяните границу для изменения ширины таблицы · Двойной клик — сбросить"
            className="w-1.5 shrink-0 bg-slate-200 hover:bg-blue-500 active:bg-blue-600 cursor-col-resize transition-colors flex items-center justify-center select-none z-20"
          >
            <div className="w-px h-10 bg-slate-400/70 pointer-events-none" />
          </div>

          {/* Right Timeline Canvas */}
          <div
            ref={rightScrollRef}
            onScroll={handleRightScroll}
            onClick={() => setArrowPopover(null)}
            className="flex-1 overflow-x-scroll overflow-y-scroll always-scrollbar relative select-none bg-white"
          >
            <div style={{ width: timelineWidth, height: totalHeight, position: 'relative' }}>
              {timelineTicks.map((tk, i) => (
                <div
                  key={i}
                  style={{ left: tk.x, width: tk.width }}
                  className="absolute top-0 bottom-0 border-r border-slate-200/80 pointer-events-none"
                />
              ))}

              {/* Today Reference Vertical Line (21.01.2025) */}
              <div
                style={{ left: todayX }}
                className="absolute top-0 bottom-0 w-px bg-red-500/80 z-30 pointer-events-none"
              />

              {/* SVG Dependency Arrows Layer (rendered BELOW task bars z-10 vs z-20 so arrows never block bar drags!) */}
              {(showLinks || traceChainActive) && (
                <svg
                  width={timelineWidth}
                  height={totalHeight}
                  className="absolute inset-0 pointer-events-none z-10"
                >
                  <defs>
                    <marker id="arrow-default" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#94a3b8" />
                    </marker>
                    <marker id="arrow-critical" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#dc2626" />
                    </marker>
                    <marker id="arrow-selected" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#2563eb" />
                    </marker>
                    <marker id="arrow-chain" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#4f46e5" />
                    </marker>
                  </defs>

                  {visibleArrows.map((a) => {
                    const stroke = a.isChain
                      ? '#4f46e5'
                      : a.isConflict || a.isCritical
                        ? '#dc2626'
                        : a.isSelected
                          ? '#2563eb'
                          : '#94a3b8';
                    const marker = a.isChain
                      ? 'url(#arrow-chain)'
                      : a.isConflict || a.isCritical
                        ? 'url(#arrow-critical)'
                        : a.isSelected
                          ? 'url(#arrow-selected)'
                          : 'url(#arrow-default)';

                    return (
                      <g key={a.id} className="pointer-events-auto cursor-pointer">
                        <path
                          d={a.pathD}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={10}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!rightScrollRef.current) return;
                            const rect = rightScrollRef.current.getBoundingClientRect();
                            setArrowPopover({
                              predUid: a.predUid,
                              succUid: a.succUid,
                              type: a.type,
                              x: e.clientX - rect.left + rightScrollRef.current.scrollLeft,
                              y: e.clientY - rect.top + rightScrollRef.current.scrollTop,
                            });
                          }}
                        />
                        <path
                          d={a.pathD}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={a.isChain ? 2.4 : a.isSelected || a.isCritical || a.isConflict ? 1.8 : 1.1}
                          strokeDasharray={a.type === 'SS' ? '4 2' : undefined}
                          markerEnd={marker}
                        />
                      </g>
                    );
                  })}

                  {dragPreview?.mode === 'link' && (() => {
                    const srcRow = rowIndexMap.get(dragPreview.uid);
                    const srcTask = taskMap.get(dragPreview.uid);
                    if (srcRow === undefined || !srcTask) return null;
                    const rect = getBarRect(srcTask);
                    const sx = dragPreview.linkFromEdge === 'start' ? rect.left : rect.left + rect.width;
                    const srcRowH = rowLayout.heights[srcRow] ?? rowHeight;
                    const sy = (rowLayout.tops[srcRow] ?? srcRow * rowHeight) + Math.max(10, Math.round(srcRowH / 2) - 4);
                    return (
                      <line
                        x1={sx}
                        y1={sy}
                        x2={dragPreview.currentX}
                        y2={dragPreview.currentY}
                        stroke="#2563eb"
                        strokeWidth={2}
                        strokeDasharray="5 3"
                      />
                    );
                  })()}
                </svg>
              )}

              {/* Virtualized Task Bars (Pointer + Mouse Dual Drag Engine, z-20 above arrows) */}
              {sliceRows.map((task, idx) => {
                const absIdx = startIdx + idx;
                const rowTop = rowLayout.tops[absIdx] ?? absIdx * rowHeight;
                const curRowH = rowLayout.heights[absIdx] ?? rowHeight;
                const { left, width, sDay, fDay } = getBarRect(task);
                const isSelected = selectedUid === task.uid;
                const isPred = relatedHighlights.preds.has(task.uid);
                const isSucc = relatedHighlights.succs.has(task.uid);
                const isChainNode = traceChainActive && activeChain.chainUids.has(task.uid);
                const isCrit = showCritical && criticalSet.has(task.uid);
                const hasConflict = conflictTaskUids.has(task.uid);
                const isHoverLinkTarget = dragPreview?.hoverTargetUid === task.uid;
                const isDraggingThis = dragPreview?.uid === task.uid;
                const isFlashed = flashedUids.has(task.uid);

                const factWidth = task.milestone
                  ? 0
                  : Math.round((width * Math.min(100, Math.max(0, task.progress))) / 100);

                const isOverdue = !task.summary && task.finish < REPORT_DATE && task.progress < 100;

                const planBarColor = task.summary
                  ? isCrit
                    ? 'bg-red-800'
                    : 'bg-slate-700'
                  : isChainNode
                    ? 'bg-indigo-600'
                    : isCrit
                      ? 'bg-red-600'
                      : isPred
                        ? 'bg-amber-500'
                        : isSucc
                          ? 'bg-indigo-600'
                          : 'bg-blue-600';

                const makeInitialMoveDrag = (clientX: number, clientY: number): DragState => ({
                  mode: 'move',
                  uid: task.uid,
                  startX: clientX,
                  startY: clientY,
                  origStartDay: sDay,
                  origFinishDay: fDay,
                  deltaDays: 0,
                  movedPx: 0,
                  currentX: 0,
                  currentY: 0,
                  hoverTargetUid: null,
                });

                const makeInitialResizeDrag = (clientX: number, clientY: number): DragState => ({
                  mode: 'resize',
                  uid: task.uid,
                  startX: clientX,
                  startY: clientY,
                  origStartDay: sDay,
                  origFinishDay: fDay,
                  deltaDays: 0,
                  movedPx: 0,
                  currentX: 0,
                  currentY: 0,
                  hoverTargetUid: null,
                });

                const makeInitialLinkDrag = (
                  clientX: number,
                  clientY: number,
                  edge: 'start' | 'finish'
                ): DragState => {
                  const rect = rightScrollRef.current?.getBoundingClientRect();
                  const scrollL = rightScrollRef.current?.scrollLeft || 0;
                  const scrollT = rightScrollRef.current?.scrollTop || 0;
                  return {
                    mode: 'link',
                    uid: task.uid,
                    startX: clientX,
                    startY: clientY,
                    origStartDay: sDay,
                    origFinishDay: fDay,
                    deltaDays: 0,
                    movedPx: 0,
                    linkFromEdge: edge,
                    currentX: rect ? clientX - rect.left + scrollL : 0,
                    currentY: rect ? clientY - rect.top + scrollT : 0,
                    hoverTargetUid: null,
                  };
                };

                return (
                  <div
                    key={task.uid}
                    style={{
                      position: 'absolute',
                      top: rowTop,
                      left: 0,
                      width: timelineWidth,
                      height: curRowH,
                    }}
                    onContextMenu={(e) => openRowContextMenu(e, task)}
                    className={`border-b border-slate-200 transition-colors duration-300 ${
                      isFlashed
                        ? 'bg-emerald-100/70'
                        : isHoverLinkTarget
                          ? 'bg-blue-100/60'
                          : isSelected
                            ? 'bg-blue-50/70'
                            : isPred
                              ? 'bg-amber-50/40'
                              : isSucc
                                ? 'bg-indigo-50/40'
                                : ''
                    }`}
                  >
                    {task.milestone ? (
                      <div
                        data-gantt-bar={task.uid}
                        style={{ left: left - 10, top: 8, width: 20, height: 20, touchAction: 'none' }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          e.preventDefault();
                          startDragSession('pointer', makeInitialMoveDrag(e.clientX, e.clientY), e.currentTarget, e.pointerId);
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          e.preventDefault();
                          startDragSession('mouse', makeInitialMoveDrag(e.clientX, e.clientY), e.currentTarget);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTaskForDrawer(task.uid);
                        }}
                        title={`${task.name} (${formatDateRu(task.start)})`}
                        className="absolute flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                      >
                        <div
                          className={`w-3.5 h-3.5 rotate-45 border ${
                            isCrit
                              ? 'bg-red-600 border-red-800'
                              : 'bg-amber-500 border-amber-700'
                          } ${isSelected ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
                        />
                        {isDraggingThis && dragPreview?.mode === 'move' && (
                          <div
                            className={`absolute ${
                              absIdx === 0 ? 'top-6' : '-top-8'
                            } left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-mono px-2 py-0.5 rounded whitespace-nowrap shadow-lg z-40 pointer-events-none`}
                          >
                            Веха: {formatDateRu(dayToIso(sDay))}
                            {dragPreview.deltaDays !== 0
                              ? ` (${dragPreview.deltaDays > 0 ? '+' : ''}${dragPreview.deltaDays} дн.)`
                              : ''}
                          </div>
                        )}
                      </div>
                    ) : task.summary ? (
                      <div
                        data-gantt-summary={task.uid}
                        style={{ left, width, touchAction: 'none' }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          startSummaryDragGuard('pointer', e.clientX, e.clientY, task.uid);
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          startSummaryDragGuard('mouse', e.clientX, e.clientY, task.uid);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedUid(task.uid);
                        }}
                        title="Раздел считается автоматически по вложенным работам"
                        className={`absolute top-1.5 bottom-1.5 cursor-not-allowed z-20 ${
                          isSelected ? 'ring-2 ring-blue-500 ring-offset-1 rounded-sm' : ''
                        }`}
                      >
                        <div className={`h-3 rounded-sm ${planBarColor} opacity-90 relative`}>
                          <div
                            style={{ width: `${task.progress}%` }}
                            className="h-full bg-emerald-400/80 rounded-sm"
                          />
                        </div>
                        <div className="mt-1 h-1.5 bg-slate-200 rounded-sm overflow-hidden">
                          <div
                            style={{ width: `${task.progress}%` }}
                            className="h-full bg-emerald-500"
                          />
                        </div>
                      </div>
                    ) : (
                      /* Leaf task: >=14px plan bar + 28px hit zone + 12px col-resize right handle + pointer/mouse dual support */
                      <div
                        data-gantt-bar={task.uid}
                        style={{ left, width, minHeight: 28, touchAction: 'none' }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          e.preventDefault();
                          startDragSession('pointer', makeInitialMoveDrag(e.clientX, e.clientY), e.currentTarget, e.pointerId);
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          e.preventDefault();
                          startDragSession('mouse', makeInitialMoveDrag(e.clientX, e.clientY), e.currentTarget);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTaskForDrawer(task.uid);
                        }}
                        className={`group absolute top-0.5 bottom-0.5 z-20 flex flex-col justify-center ${
                          canEditSchedule ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                        } ${
                          isSelected ? 'ring-2 ring-blue-500 ring-offset-1 rounded-sm' : ''
                        } ${isDraggingThis ? 'z-40 opacity-95' : ''}`}
                        title={
                          canEditSchedule
                            ? `План: ${formatDateRu(task.start)} — ${formatDateRu(task.finish)} (${task.durationDays} дн.) | Факт: ${task.progress}%`
                            : `Просмотр (редактирование недоступно для вашей роли): ${formatDateRu(task.start)} — ${formatDateRu(task.finish)}`
                        }
                      >
                        {/* Plan Bar (>=14px high) */}
                        <div
                          className={`h-3.5 rounded-sm ${planBarColor} ${
                            hasConflict ? 'ring-2 ring-red-500' : ''
                          } relative`}
                        />

                        {/* Fact Bar */}
                        <div className="mt-1 h-1.5 bg-slate-200/80 rounded-sm overflow-hidden">
                          {factWidth > 0 && (
                            <div
                              style={{ width: factWidth }}
                              className={`h-full rounded-sm ${
                                isOverdue ? 'bg-red-500' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </div>

                        {/* Right Edge Resize Handle (12px wide, cursor-col-resize) */}
                        <div
                          data-gantt-resize={task.uid}
                          style={{ touchAction: 'none' }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('pointer', makeInitialResizeDrag(e.clientX, e.clientY), e.currentTarget, e.pointerId);
                          }}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('mouse', makeInitialResizeDrag(e.clientX, e.clientY), e.currentTarget);
                          }}
                          className={`absolute top-0 bottom-0 w-3 cursor-col-resize hover:bg-blue-400/70 rounded-r z-30 flex items-center justify-center ${
                            width >= 30 ? 'right-0' : '-right-2'
                          }`}
                          title="Потянуть правый край для изменения длительности"
                        >
                          <div className="w-0.5 h-3.5 bg-white/70 rounded opacity-0 group-hover:opacity-100 pointer-events-none" />
                        </div>

                        {/* Left SS Link Port */}
                        <button
                          type="button"
                          style={{ touchAction: 'none' }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('pointer', makeInitialLinkDrag(e.clientX, e.clientY, 'start'), e.currentTarget, e.pointerId);
                          }}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('mouse', makeInitialLinkDrag(e.clientX, e.clientY, 'start'), e.currentTarget);
                          }}
                          title="Протянуть связь от начала (SS)"
                          className="opacity-0 group-hover:opacity-100 absolute -left-4 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-indigo-600 cursor-crosshair transition-opacity z-30"
                        />

                        {/* Right FS Link Port */}
                        <button
                          type="button"
                          style={{ touchAction: 'none' }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('pointer', makeInitialLinkDrag(e.clientX, e.clientY, 'finish'), e.currentTarget, e.pointerId);
                          }}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            e.preventDefault();
                            startDragSession('mouse', makeInitialLinkDrag(e.clientX, e.clientY, 'finish'), e.currentTarget);
                          }}
                          title="Протянуть связь от окончания (FS)"
                          className="opacity-0 group-hover:opacity-100 absolute -right-5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-blue-600 cursor-crosshair transition-opacity z-30"
                        />

                        {/* Live Drag Tooltip with New Dates */}
                        {isDraggingThis &&
                          (dragPreview.mode === 'move' || dragPreview.mode === 'resize') && (
                            <div
                              className={`absolute ${
                                absIdx === 0 ? 'top-8' : '-top-7'
                              } left-0 bg-slate-900 text-white text-[10px] font-mono px-2 py-0.5 rounded whitespace-nowrap shadow-lg z-40 pointer-events-none`}
                            >
                              {formatDateRu(dayToIso(sDay))} — {formatDateRu(dayToIso(fDay))} (
                              {fDay - sDay + 1} дн.
                              {dragPreview.deltaDays !== 0
                                ? `, ${dragPreview.deltaDays > 0 ? '+' : ''}${dragPreview.deltaDays} дн.`
                                : ''}
                              )
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                );
              })}

              {arrowPopover && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{ left: Math.max(8, arrowPopover.x - 110), top: Math.max(8, arrowPopover.y + 8) }}
                  className="absolute z-40 w-64 bg-white border border-slate-300 rounded-md shadow-xl p-3 text-xs space-y-2"
                >
                  <div className="font-semibold text-slate-900 flex items-center justify-between">
                    <span>Связь {arrowPopover.type}</span>
                    <button
                      type="button"
                      onClick={() => setArrowPopover(null)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-slate-600 space-y-1">
                    <div className="truncate">
                      От: {taskMap.get(arrowPopover.predUid)?.path}{' '}
                      {taskMap.get(arrowPopover.predUid)?.name}
                    </div>
                    <div className="truncate flex items-center gap-1">
                      <ArrowRight className="w-3 h-3 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {taskMap.get(arrowPopover.succUid)?.path}{' '}
                        {taskMap.get(arrowPopover.succUid)?.name}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canEditLinks}
                    title={!canEditLinks ? 'недоступно для вашей роли' : undefined}
                    onClick={() => {
                      if (!canEditLinks) return;
                      onDeleteLink(arrowPopover.predUid, arrowPopover.succUid);
                      setArrowPopover(null);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Удалить связь</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="px-3.5 py-1.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 shrink-0">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-2 bg-blue-600 rounded-xs inline-block" /> План
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1.5 bg-emerald-500 rounded-xs inline-block" /> Факт
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-2 bg-red-600 rounded-xs inline-block" /> Критический путь / конфликт
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Diamond className="w-3 h-3 text-amber-600 fill-amber-500" /> Веха
            </span>
          </div>
          <div className="text-slate-500 hidden md:block">
            Тяните середину полоски для сдвига, правый край для длительности · Клик по дате — календарь, по % — ползунок и кнопки · Заголовки столбцов можно перетаскивать
          </div>
        </div>
      </div>

      {/* Floating Calendar / Progress Popover for Gantt Cells */}
      {activeCellPopover && (() => {
        const target = taskMap.get(activeCellPopover.uid);
        if (!target || target.summary) return null;

        if (activeCellPopover.field === 'progress') {
          return (
            <ProgressControlPopover
              value={target.progress}
              anchorRect={activeCellPopover.rect}
              title={target.path}
              onChange={(pct) => {
                onUpdateTaskFields(target.uid, { progress: pct });
                triggerRowFlash([target.uid]);
              }}
              onClose={() => setActiveCellPopover(null)}
            />
          );
        }

        const fieldVal =
          activeCellPopover.field === 'start'
            ? target.start
            : activeCellPopover.field === 'finish'
              ? target.finish
              : activeCellPopover.field === 'factStart'
                ? getTaskFactStart(target)
                : getTaskFactFinish(target);

        return (
          <CalendarGridPopover
            value={fieldVal || target.start}
            anchorRect={activeCellPopover.rect}
            min={activeCellPopover.field === 'finish' ? target.start : undefined}
            allowClear={
              activeCellPopover.field === 'factStart' || activeCellPopover.field === 'factFinish'
            }
            onSelect={(iso) => {
              if (activeCellPopover.field === 'start' && iso) {
                const nf = iso > target.finish ? iso : target.finish;
                onTaskDateChange(target.uid, iso, nf);
              } else if (activeCellPopover.field === 'finish' && iso) {
                const nf = iso < target.start ? target.start : iso;
                onTaskDateChange(target.uid, target.start, nf);
              } else if (activeCellPopover.field === 'factStart') {
                onUpdateTaskFields(target.uid, { factStart: iso || undefined });
              } else if (activeCellPopover.field === 'factFinish') {
                onUpdateTaskFields(target.uid, { factFinish: iso || undefined });
              }
            }}
            onClose={() => setActiveCellPopover(null)}
          />
        );
      })()}

      {/* Inline Predecessors / Successors Link Editor Popover */}
      {activeLinkPopover && canEditLinks && (() => {
        const target = taskMap.get(activeLinkPopover.uid);
        if (!target) return null;
        return (
          <TaskLinksPopover
            mode={activeLinkPopover.mode}
            task={target}
            allTasks={tasks}
            taskMap={taskMap}
            successorsMap={successorsMap}
            anchorRect={activeLinkPopover.rect}
            onJumpToTask={(uid) => expandAncestorsAndScrollTo(uid)}
            onCreateLink={onCreateLink}
            onDeleteLink={onDeleteLink}
            onClose={() => setActiveLinkPopover(null)}
          />
        );
      })()}

      {/* Modal to choose FS / SS when dropping a new dependency link */}
      {pendingLink && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Создать логическую связь</h3>
            <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 rounded p-3">
              <div>
                <span className="text-slate-400">Предшественник:</span>{' '}
                <strong className="text-slate-800">
                  {taskMap.get(pendingLink.predUid)?.path} {taskMap.get(pendingLink.predUid)?.name}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Последователь:</span>{' '}
                <strong className="text-slate-800">
                  {taskMap.get(pendingLink.succUid)?.path} {taskMap.get(pendingLink.succUid)?.name}
                </strong>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onCreateLink(pendingLink.predUid, pendingLink.succUid, 'FS');
                  setPendingLink(null);
                }}
                className="p-3 text-left border border-blue-200 bg-blue-50/70 hover:bg-blue-100 rounded-md cursor-pointer"
              >
                <div className="text-xs font-semibold text-blue-800">FS — Окончание → Начало</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Последователь стартует не раньше окончания предшественника
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCreateLink(pendingLink.predUid, pendingLink.succUid, 'SS');
                  setPendingLink(null);
                }}
                className="p-3 text-left border border-slate-200 bg-white hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-800">SS — Начало → Начало</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Последователь стартует не раньше начала предшественника
                </div>
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPendingLink(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Task Modal (from row + hover button) */}
      {addModalParentUid !== null && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const startIso = addStart || REPORT_DATE;
              const dur = Math.max(1, addDuration || 5);
              const finishIso = dayToIso(parseDateToDay(startIso) + dur - 1);
              const createdUid = onAddTask({
                parentUid: addModalParentUid,
                afterUid: addModalAfterUid,
                name: addName.trim() || 'Новая работа',
                start: startIso,
                finish: finishIso,
                responsibleId: addResponsibleId,
                contractorId: addContractorId,
                budget: 0,
                milestone: false,
              });
              setExpandedUids((prev) => {
                const next = new Set(prev);
                next.add(addModalParentUid);
                return next;
              });
              setAddModalParentUid(null);
              setAddModalAfterUid(undefined);
              pendingCreatedUidRef.current = createdUid;
              setSelectedUid(createdUid);
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">Добавить работу в график</h3>
              <button
                type="button"
                onClick={() => setAddModalParentUid(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-2 text-slate-600">
              Раздел:{' '}
              <strong className="text-slate-900">
                {taskMap.get(addModalParentUid)?.path} {taskMap.get(addModalParentUid)?.name}
              </strong>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Код WBS присвоится автоматически · по умолчанию 5 дней от даты отчёта
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Название работы</label>
              <input
                type="text"
                autoFocus
                required
                placeholder="Например: Монтаж узла учёта..."
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:border-blue-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Дата начала</label>
                <DatePickerButton
                  value={addStart}
                  ariaLabel="Дата начала новой работы"
                  onChange={(iso) => setAddStart(iso || REPORT_DATE)}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Длительность (дн.)</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={addDuration}
                  onChange={(e) => setAddDuration(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-500">
              План окончания:{' '}
              {formatDateRu(
                dayToIso(parseDateToDay(addStart || REPORT_DATE) + Math.max(1, addDuration || 5) - 1)
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAddModalParentUid(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
              >
                Добавить работу
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal (explicit nested-work prompt for summary sections) */}
      {deleteModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  {deleteModalTask.summary ? 'Удалить сводный раздел?' : 'Удалить работу?'}
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  {deleteModalTask.summary
                    ? `Удалить раздел «${deleteModalTask.path} ${deleteModalTask.name}» со всеми вложенными работами (${countDescendants(deleteModalTask.uid)} шт.)?`
                    : `Удалить работу «${deleteModalTask.path} ${deleteModalTask.name}» из графика?`}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteModalTask(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
              >
                Отмена
              </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTask(deleteModalTask.uid);
                    setDeleteModalTask(null);
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                >
                  Удалить
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Right-click Context Menu on Gantt Row */}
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
              openQuickAdd({ parentUid: t.uid, templateTask: t });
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
                openQuickAdd({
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
                setDeleteModalTask(t);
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
