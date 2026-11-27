import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, GitBranch, Plus, Search, X } from 'lucide-react';
import type { LinkType, Task } from '../types/project';
import { formatDateRu, wouldCreateCycle } from '../utils/projectEngine';
import type { CalendarAnchorRect } from './DatePickerPopover';

interface TaskLinksPopoverProps {
  mode: 'preds' | 'succs';
  task: Task;
  allTasks: Task[];
  taskMap: Map<number, Task>;
  successorsMap: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>;
  anchorRect: CalendarAnchorRect;
  onJumpToTask: (uid: number) => void;
  onCreateLink: (predUid: number, succUid: number, type: LinkType) => void;
  onDeleteLink: (predUid: number, succUid: number) => void;
  onClose: () => void;
}

export function TaskLinksPopover({
  mode,
  task,
  allTasks,
  taskMap,
  successorsMap,
  anchorRect,
  onJumpToTask,
  onCreateLink,
  onDeleteLink,
  onClose,
}: TaskLinksPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [linkType, setLinkType] = useState<LinkType>('FS');

  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const currentLinks = useMemo(() => {
    if (mode === 'preds') {
      return (task.preds ?? []).map((p) => ({
        uid: p.uid,
        type: p.type,
        predUid: p.uid,
        succUid: task.uid,
        linkedTask: taskMap.get(p.uid),
      }));
    }
    return (successorsMap.get(task.uid) ?? []).map((s) => ({
      uid: s.uid,
      type: s.type,
      predUid: task.uid,
      succUid: s.uid,
      linkedTask: taskMap.get(s.uid),
    }));
  }, [mode, task, taskMap, successorsMap]);

  const alreadyLinkedSet = useMemo(() => {
    const set = new Set<number>([task.uid]);
    for (const l of currentLinks) set.add(l.uid);
    return set;
  }, [task.uid, currentLinks]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const res: Array<{ task: Task; hasCycle: boolean }> = [];
    for (const cand of allTasks) {
      if (cand.summary || cand.level === 0) continue;
      if (alreadyLinkedSet.has(cand.uid)) continue;
      if (
        q &&
        !cand.name.toLowerCase().includes(q) &&
        !cand.path.toLowerCase().includes(q)
      ) {
        continue;
      }
      const hasCycle =
        mode === 'preds'
          ? wouldCreateCycle(allTasks, cand.uid, task.uid)
          : wouldCreateCycle(allTasks, task.uid, cand.uid);
      res.push({ task: cand, hasCycle });
      if (res.length >= 30) break;
    }
    return res;
  }, [allTasks, alreadyLinkedSet, query, mode, task.uid]);

  const popWidth = 370;
  const popHeight = 420;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const left = Math.max(8, Math.min(anchorRect.left, vw - popWidth - 12));
  const openAbove = anchorRect.bottom + popHeight > vh - 12 && anchorRect.top > popHeight / 2;
  const top = openAbove
    ? Math.max(8, anchorRect.top - popHeight - 4)
    : Math.min(anchorRect.bottom + 4, vh - popHeight - 12);

  return (
    <div
      ref={rootRef}
      onClick={(e) => e.stopPropagation()}
      style={{ left, top, width: popWidth }}
      className="fixed z-50 bg-white border border-slate-300 rounded-lg shadow-2xl p-3 text-xs text-[#111] space-y-2.5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-bold text-[#111]">
            <GitBranch className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              {mode === 'preds' ? 'Предшественники' : 'Последователи'} ·{' '}
              <span className="font-mono text-blue-700">{task.path}</span>
            </span>
          </div>
          <div className="text-[11px] text-slate-600 truncate mt-0.5" title={task.name}>
            {task.name}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-[#111] rounded cursor-pointer shrink-0"
          aria-label="Закрыть редактор связей"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Existing links */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold text-slate-600">
          Текущие связи ({currentLinks.length})
        </div>
        {currentLinks.length === 0 ? (
          <div className="text-[11px] text-slate-500 py-1">Связей пока нет</div>
        ) : (
          <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
            {currentLinks.map((l) => {
              if (!l.linkedTask) return null;
              return (
                <div
                  key={`${l.predUid}-${l.succUid}-${l.type}`}
                  className="flex items-center justify-between gap-1.5 px-2 py-1 bg-slate-50 border border-slate-200 rounded"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToTask(l.uid);
                      onClose();
                    }}
                    className="text-left min-w-0 flex-1 hover:text-blue-700 cursor-pointer"
                    title={`Перейти к работе: ${l.linkedTask.path} ${l.linkedTask.name}`}
                  >
                    <div className="flex items-center gap-1 leading-snug">
                      <span className="px-1 py-0.5 bg-blue-100 text-blue-800 font-mono font-bold text-[10px] rounded shrink-0">
                        {l.type}
                      </span>
                      <span className="font-mono font-semibold text-blue-700 shrink-0">
                        {l.linkedTask.path}
                      </span>
                      <span className="break-words whitespace-normal text-[#111]">
                        {l.linkedTask.name}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLink(l.predUid, l.succUid)}
                    title="Удалить связь"
                    aria-label={`Удалить связь ${l.linkedTask.path}`}
                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add new link */}
      <div className="pt-2 border-t border-slate-200 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-700">
            {mode === 'preds' ? 'Добавить предшественника' : 'Добавить последователя'}
          </span>
          <div
            className="inline-flex items-center border border-slate-300 rounded overflow-hidden bg-white"
            role="group"
            aria-label="Тип логической связи"
          >
            {(['FS', 'SS'] as LinkType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setLinkType(t)}
                title={
                  t === 'FS'
                    ? 'FS: Окончание → Начало'
                    : 'SS: Начало → Начало'
                }
                className={`px-2 py-0.5 text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                  linkType === t
                    ? 'bg-blue-600 text-white'
                    : 'text-[#111] hover:bg-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по WBS (1.1.4) или названию..."
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded focus:bg-white focus:border-blue-600 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="max-h-40 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100">
          {candidates.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-slate-500">
              Подходящие работы не найдены
            </div>
          ) : (
            candidates.map(({ task: cand, hasCycle }) => (
              <button
                key={cand.uid}
                type="button"
                disabled={hasCycle}
                title={
                  hasCycle
                    ? 'Нельзя добавить: создаст циклическую зависимость'
                    : `Добавить связь ${linkType}: ${
                        mode === 'preds'
                          ? `${cand.path} → ${task.path}`
                          : `${task.path} → ${cand.path}`
                      }`
                }
                onClick={() => {
                  if (hasCycle) return;
                  if (mode === 'preds') {
                    onCreateLink(cand.uid, task.uid, linkType);
                  } else {
                    onCreateLink(task.uid, cand.uid, linkType);
                  }
                }}
                className={`w-full px-2 py-1.5 text-left flex items-start justify-between gap-2 transition-colors ${
                  hasCycle
                    ? 'opacity-45 cursor-not-allowed bg-slate-50'
                    : 'hover:bg-blue-50 cursor-pointer'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="leading-snug text-[#111]">
                    <span className="font-mono font-semibold text-blue-700 mr-1.5">
                      {cand.path}
                    </span>
                    <span className="break-words whitespace-normal">{cand.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5 flex items-center gap-1">
                    <span>
                      {formatDateRu(cand.start)} — {formatDateRu(cand.finish)}
                    </span>
                    {hasCycle && (
                      <span className="text-red-600 font-sans font-semibold">
                        · цикл
                      </span>
                    )}
                  </div>
                </div>
                {!hasCycle && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded shrink-0 mt-0.5">
                    <Plus className="w-2.5 h-2.5" />
                    <ArrowRight className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
