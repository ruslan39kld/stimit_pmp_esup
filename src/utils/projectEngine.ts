import type {
  AttentionItem,
  HealthDimension,
  LinkType,
  MonthlyCashflowPoint,
  RiskItem,
  ScheduleConflict,
  Task,
  TaskMonthlyPoint,
  TaskStatus,
  TeamMember,
} from '../types/project';

export const REPORT_DATE = '2025-01-21';

const MS_PER_DAY = 86400000;

export function parseDateToDay(iso: string): number {
  if (!iso) return 0;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / MS_PER_DAY);
}

export function dayToIso(day: number): string {
  const dt = new Date(day * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, delta: number): string {
  return dayToIso(parseDateToDay(iso) + delta);
}

export function diffDaysIso(aIso: string, bIso: string): number {
  return parseDateToDay(bIso) - parseDateToDay(aIso);
}

export const REPORT_DAY = parseDateToDay(REPORT_DATE);

export function formatDateRu(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatMoneyRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCompactRub(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(2).replace('.', ',')} млрд ₽`;
  }
  if (abs >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace('.', ',')} млн ₽`;
  }
  if (abs >= 1_000) {
    return `${Math.round(amount / 1_000)} тыс. ₽`;
  }
  return `${Math.round(amount)} ₽`;
}

export function formatNumberRu(val: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(val));
}

export function getTaskFactStart(task: Task): string {
  if (task.factStart) return task.factStart;
  if (task.progress > 0) return task.start;
  return '';
}

export function getTaskFactFinish(task: Task): string {
  if (task.factFinish) return task.factFinish;
  if (task.progress >= 100) return task.finish;
  if (task.progress > 0) {
    const elapsed = Math.max(0, Math.round((task.durationDays * task.progress) / 100) - 1);
    return addDaysIso(task.start, elapsed);
  }
  // If not started yet, show forecast finish equal to plan finish or shifted to report date if overdue
  if (!task.summary && task.finish < REPORT_DATE) {
    return REPORT_DATE;
  }
  return task.finish;
}

export function getTaskStatus(task: Task): TaskStatus {
  if (task.progress >= 100) return 'completed';
  if (task.finish < REPORT_DATE) return 'overdue';
  if (task.progress > 0) return 'in_progress';
  return 'planned';
}

export function getTaskStatusLabel(status: TaskStatus): string {
  switch (status) {
    case 'completed':
      return 'Завершена';
    case 'overdue':
      return 'Просрочена';
    case 'in_progress':
      return 'В работе';
    case 'planned':
      return 'По плану';
  }
}

export function assignDefaultEstimateLine(task: Task): string {
  const p = task.path || '';
  const n = task.name.toLowerCase();
  if (p.startsWith('1.1.2')) return 'est-rd';
  if (p.startsWith('1.1.3')) return 'est-prep';
  if (n.includes('шпунт') || n.includes('землян') || n.includes('котлован')) return 'est-geo';
  if (n.includes('монолит') || n.includes('бетон') || n.includes('армир') || n.includes('вертикальные') || n.includes('горизонтальные') || n.includes('перекрыт')) return 'est-kzh';
  if (n.includes('кладк') || n.includes('стен') || n.includes('перегород')) return 'est-ar-walls';
  if (n.includes('кровл')) return 'est-roof';
  if (n.includes('фасад') || n.includes('окн') || n.includes('витраж') || n.includes('двер')) return 'est-facade';
  if (n.includes('отделк') || n.includes('пол') || n.includes('потол') || n.includes('чистов')) return 'est-finish';
  if (n.includes('лифт') || n.includes('вертикальн')) return 'est-lift';
  if (n.includes('оборуд') || n.includes('мед') || n.includes('технологич')) return 'est-med';
  if (n.includes('электр') || n.includes('дгу') || n.includes('освещ')) return 'est-eom';
  if (n.includes('вентил') || n.includes('отопл') || n.includes('холод') || n.includes('тепл')) return 'est-ov';
  if (n.includes('водосн') || n.includes('канал') || n.includes('насос')) return 'est-vk';
  if (n.includes('благоустр') || n.includes('озелен') || n.includes('дорог')) return 'est-blag';
  if (n.includes('пнр') || n.includes('пусконал')) return 'est-pnr';
  return 'est-smr-other';
}

export interface ProjectIndices {
  taskMap: Map<number, Task>;
  childrenMap: Map<number | null, number[]>;
  successorsMap: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>;
  cpmCriticalUids: Set<number>;
}

export function buildIndices(tasks: Task[]): ProjectIndices {
  const taskMap = new Map<number, Task>();
  const childrenMap = new Map<number | null, number[]>();
  const successorsMap = new Map<number, Array<{ uid: number; type: LinkType; lag: number }>>();

  for (const t of tasks) {
    taskMap.set(t.uid, t);
    const list = childrenMap.get(t.pid) ?? [];
    list.push(t.uid);
    childrenMap.set(t.pid, list);
  }

  for (const t of tasks) {
    if (t.preds) {
      for (const p of t.preds) {
        if (!taskMap.has(p.uid)) continue;
        const arr = successorsMap.get(p.uid) ?? [];
        arr.push({ uid: t.uid, type: p.type, lag: p.lag || 0 });
        successorsMap.set(p.uid, arr);
      }
    }
  }

  const cpmCriticalUids = computeCriticalSet(tasks, taskMap, childrenMap, successorsMap);
  return { taskMap, childrenMap, successorsMap, cpmCriticalUids };
}

export function recalculateSummaries(rawTasks: Task[]): Task[] {
  const tasks = rawTasks.map((t) => ({
    ...t,
    estimateLineId: t.estimateLineId || assignDefaultEstimateLine(t),
  }));

  const taskMap = new Map<number, Task>();
  const childrenMap = new Map<number | null, Task[]>();

  for (const t of tasks) {
    taskMap.set(t.uid, t);
    const list = childrenMap.get(t.pid) ?? [];
    list.push(t);
    childrenMap.set(t.pid, list);
  }

  // Bottom-up by descending level
  const byLevelDesc = [...tasks].sort((a, b) => b.level - a.level);

  for (const t of byLevelDesc) {
    const kids = childrenMap.get(t.uid);
    if (!kids || kids.length === 0) {
      if (!t.milestone) {
        t.durationDays = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
      }
      continue;
    }

    t.summary = true;

    let minStartDay = Infinity;
    let maxFinishDay = -Infinity;
    let minFactStartDay = Infinity;
    let maxFactFinishDay = -Infinity;
    let sumBudget = 0;
    let sumFact = 0;
    let weightedProgress = 0;
    let weightTotal = 0;

    for (const c of kids) {
      const sDay = parseDateToDay(c.start);
      const fDay = parseDateToDay(c.finish);
      if (sDay < minStartDay) minStartDay = sDay;
      if (fDay > maxFinishDay) maxFinishDay = fDay;

      const fs = getTaskFactStart(c);
      if (fs) {
        const fsDay = parseDateToDay(fs);
        if (fsDay < minFactStartDay) minFactStartDay = fsDay;
      }
      const ff = getTaskFactFinish(c);
      if (ff) {
        const ffDay = parseDateToDay(ff);
        if (ffDay > maxFactFinishDay) maxFactFinishDay = ffDay;
      }

      sumBudget += c.budget;
      sumFact += c.fact;
      const w = c.budget > 0 ? c.budget : Math.max(1, c.durationDays);
      weightedProgress += c.progress * w;
      weightTotal += w;
    }

    if (minStartDay !== Infinity) {
      t.start = dayToIso(minStartDay);
      t.finish = dayToIso(maxFinishDay);
      t.durationDays = Math.max(1, maxFinishDay - minStartDay + 1);
    }
    if (minFactStartDay !== Infinity) {
      t.factStart = dayToIso(minFactStartDay);
    }
    if (maxFactFinishDay !== -Infinity) {
      t.factFinish = dayToIso(maxFactFinishDay);
    }
    t.budget = sumBudget;
    t.fact = sumFact;
    t.progress = weightTotal > 0 ? Math.round(weightedProgress / weightTotal) : 0;
  }

  return tasks;
}

export function computeCriticalSet(
  tasks: Task[],
  taskMap: Map<number, Task>,
  _childrenMap: Map<number | null, number[]>,
  successorsMap: Map<number, Array<{ uid: number; type: LinkType; lag: number }>>
): Set<number> {
  const critical = new Set<number>();
  let projEnd = REPORT_DAY;
  for (const t of tasks) {
    if (t.critical) critical.add(t.uid);
    const f = parseDateToDay(t.finish);
    if (f > projEnd) projEnd = f;
  }

  const indeg = new Map<number, number>();
  for (const t of tasks) {
    const validPreds = (t.preds ?? []).filter((p) => taskMap.has(p.uid)).length;
    indeg.set(t.uid, validPreds);
  }
  const q: number[] = [];
  for (const [uid, d] of indeg.entries()) {
    if (d === 0) q.push(uid);
  }
  const topo: number[] = [];
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    topo.push(u);
    for (const edge of successorsMap.get(u) ?? []) {
      const nextDeg = (indeg.get(edge.uid) ?? 1) - 1;
      indeg.set(edge.uid, nextDeg);
      if (nextDeg === 0) q.push(edge.uid);
    }
  }

  const lf = new Map<number, number>();
  const ls = new Map<number, number>();

  for (let i = topo.length - 1; i >= 0; i--) {
    const u = topo[i];
    const t = taskMap.get(u);
    if (!t) continue;
    const sDay = parseDateToDay(t.start);
    const fDay = parseDateToDay(t.finish);
    const dur = Math.max(0, fDay - sDay);

    let minLF = projEnd;
    for (const edge of successorsMap.get(u) ?? []) {
      const sLS = ls.get(edge.uid);
      if (sLS === undefined) continue;
      if (edge.type === 'FS') {
        minLF = Math.min(minLF, sLS - edge.lag);
      } else {
        minLF = Math.min(minLF, sLS - edge.lag + dur);
      }
    }
    lf.set(u, minLF);
    ls.set(u, minLF - dur);

    const slack = minLF - fDay;
    if (slack <= 14) {
      critical.add(u);
    }
  }

  const initialCrit = [...critical];
  for (const uid of initialCrit) {
    let cur = taskMap.get(uid);
    while (cur && cur.pid !== null) {
      critical.add(cur.pid);
      cur = taskMap.get(cur.pid);
    }
  }

  return critical;
}

/**
 * In the exported .mpp file, technological floor-to-floor overlaps (<= 14 days) had lag=0 exported.
 * We store baseline overlap map from the initial JSON so that:
 * - Severe baseline violations (> 14 days overlap) are flagged automatically (~13 real anomalies, not 1341);
 * - Any user-modified task or user-created link is checked strictly against FS (start >= pred.finish) and SS (start >= pred.start).
 */
export function buildBaselineOverlapMap(rawTasks: Task[]): Map<string, number> {
  const byUid = new Map(rawTasks.map((t) => [t.uid, t]));
  const map = new Map<string, number>();
  for (const t of rawTasks) {
    if (!t.preds) continue;
    const tStart = parseDateToDay(t.start);
    for (const p of t.preds) {
      const pred = byUid.get(p.uid);
      if (!pred) continue;
      const refDay = p.type === 'FS' ? parseDateToDay(pred.finish) : parseDateToDay(pred.start);
      if (tStart < refDay) {
        map.set(`${p.uid}->${t.uid}:${p.type}`, refDay - tStart);
      }
    }
  }
  return map;
}

export function detectConflicts(
  tasks: Task[],
  taskMap: Map<number, Task>,
  userTriggeredTaskUids?: Set<number>,
  baselineOverlaps?: Map<string, number>
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];

  for (const t of tasks) {
    if (t.summary || !t.preds || t.preds.length === 0) continue;
    const tStart = parseDateToDay(t.start);

    for (const p of t.preds) {
      const pred = taskMap.get(p.uid);
      if (!pred || pred.summary) continue;

      const linkId = `${p.uid}->${t.uid}:${p.type}`;
      const isUserTouched =
        Boolean(userTriggeredTaskUids?.has(t.uid)) ||
        Boolean(userTriggeredTaskUids?.has(pred.uid));

      if (p.type === 'FS') {
        const predFinish = parseDateToDay(pred.finish) + (p.lag || 0);
        if (tStart < predFinish) {
          const violationDays = predFinish - tStart;
          const baseOverlap = baselineOverlaps?.get(linkId);
          // Flag if user touched either task, or new link, or severe overlap (>14 days), or overlap worsened
          if (
            isUserTouched ||
            baseOverlap === undefined ||
            violationDays > 14 ||
            violationDays > baseOverlap
          ) {
            conflicts.push({
              id: linkId,
              taskUid: t.uid,
              taskName: t.name,
              taskPath: t.path,
              predUid: pred.uid,
              predName: pred.name,
              predPath: pred.path,
              type: 'FS',
              violationDays,
              taskStart: t.start,
              predDate: pred.finish,
              userTriggered: isUserTouched,
            });
          }
        }
      } else if (p.type === 'SS') {
        const predStart = parseDateToDay(pred.start) + (p.lag || 0);
        if (tStart < predStart) {
          const violationDays = predStart - tStart;
          const baseOverlap = baselineOverlaps?.get(linkId);
          if (
            isUserTouched ||
            baseOverlap === undefined ||
            violationDays > 14 ||
            violationDays > baseOverlap
          ) {
            conflicts.push({
              id: linkId,
              taskUid: t.uid,
              taskName: t.name,
              taskPath: t.path,
              predUid: pred.uid,
              predName: pred.name,
              predPath: pred.path,
              type: 'SS',
              violationDays,
              taskStart: t.start,
              predDate: pred.start,
              userTriggered: isUserTouched,
            });
          }
        }
      }
    }
  }

  conflicts.sort((a, b) => {
    if (a.userTriggered && !b.userTriggered) return -1;
    if (!a.userTriggered && b.userTriggered) return 1;
    return b.violationDays - a.violationDays;
  });

  return conflicts;
}

export interface CascadeResult {
  tasks: Task[];
  shiftedUids: number[];
  newConflicts: ScheduleConflict[];
}

export function cascadeTaskEdit(
  rawTasks: Task[],
  targetUid: number,
  newStartIso: string,
  newFinishIso: string,
  cascadeSuccessors: boolean = true,
  baselineOverlaps?: Map<string, number>
): CascadeResult {
  const cloned = rawTasks.map((t) => ({ ...t }));
  const taskMap = new Map<number, Task>();
  const successorsMap = new Map<number, Array<{ uid: number; type: LinkType; lag: number }>>();

  for (const t of cloned) {
    taskMap.set(t.uid, t);
  }
  for (const t of cloned) {
    if (t.preds) {
      for (const p of t.preds) {
        if (!taskMap.has(p.uid)) continue;
        const arr = successorsMap.get(p.uid) ?? [];
        arr.push({ uid: t.uid, type: p.type, lag: p.lag || 0 });
        successorsMap.set(p.uid, arr);
      }
    }
  }

  const target = taskMap.get(targetUid);
  if (!target) {
    return { tasks: rawTasks, shiftedUids: [], newConflicts: [] };
  }

  target.start = newStartIso;
  target.finish = target.milestone ? newStartIso : newFinishIso;
  target.durationDays = target.milestone
    ? 0
    : Math.max(1, diffDaysIso(target.start, target.finish) + 1);

  const shiftedSet = new Set<number>([targetUid]);

  if (cascadeSuccessors) {
    const queue: number[] = [targetUid];
    const visitedCount = new Map<number, number>();

    while (queue.length > 0) {
      const predUid = queue.shift()!;
      const pred = taskMap.get(predUid);
      if (!pred) continue;

      const predStartDay = parseDateToDay(pred.start);
      const predFinishDay = parseDateToDay(pred.finish);

      for (const edge of successorsMap.get(predUid) ?? []) {
        const succ = taskMap.get(edge.uid);
        if (!succ || succ.summary) continue;

        // FS: start >= pred.finish ; SS: start >= pred.start
        const requiredStartDay =
          edge.type === 'FS'
            ? predFinishDay + edge.lag
            : predStartDay + edge.lag;
        const curStartDay = parseDateToDay(succ.start);

        if (curStartDay < requiredStartDay) {
          const spanDays = Math.max(0, parseDateToDay(succ.finish) - curStartDay);
          succ.start = dayToIso(requiredStartDay);
          succ.finish = succ.milestone ? succ.start : dayToIso(requiredStartDay + spanDays);
          succ.durationDays = succ.milestone ? 0 : spanDays + 1;
          shiftedSet.add(succ.uid);

          const visits = (visitedCount.get(succ.uid) ?? 0) + 1;
          visitedCount.set(succ.uid, visits);
          if (visits < 25) {
            queue.push(succ.uid);
          }
        }
      }
    }
  }

  const rolled = recalculateSummaries(cloned);
  const newMap = new Map(rolled.map((t) => [t.uid, t]));
  const conflicts = detectConflicts(rolled, newMap, shiftedSet, baselineOverlaps);

  return {
    tasks: rolled,
    shiftedUids: [...shiftedSet],
    newConflicts: conflicts.filter(
      (c) => shiftedSet.has(c.taskUid) || shiftedSet.has(c.predUid)
    ),
  };
}

export function wouldCreateCycle(
  tasks: Task[],
  fromPredUid: number,
  toSuccUid: number
): boolean {
  if (fromPredUid === toSuccUid) return true;
  const succs = new Map<number, number[]>();
  for (const t of tasks) {
    if (t.preds) {
      for (const p of t.preds) {
        const arr = succs.get(p.uid) ?? [];
        arr.push(t.uid);
        succs.set(p.uid, arr);
      }
    }
  }
  const visited = new Set<number>();
  const q = [toSuccUid];
  while (q.length > 0) {
    const cur = q.shift()!;
    if (cur === fromPredUid) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of succs.get(cur) ?? []) {
      q.push(next);
    }
  }
  return false;
}

/**
 * Compute dynamic team workload % from assigned leaf tasks.
 * Active tasks near REPORT_DATE + overdue tasks drive real load %.
 */
export function computeDynamicTeam(
  baseTeam: TeamMember[],
  tasks: Task[],
  initialTaskCountsByPerson?: Map<string, number>
): TeamMember[] {
  const leaves = tasks.filter((t) => !t.summary);
  const windowStart = addDaysIso(REPORT_DATE, -45);
  const windowEnd = addDaysIso(REPORT_DATE, 120);

  return baseTeam.map((m) => {
    const assigned = leaves.filter((t) => t.responsibleId === m.id);
    const activeWindowCount = assigned.filter(
      (t) => t.progress < 100 && t.start <= windowEnd && t.finish >= windowStart
    ).length;
    const overdueCount = assigned.filter(
      (t) => t.progress < 100 && t.finish < REPORT_DATE
    ).length;
    const totalAssigned = assigned.length;

    // If baseLoadPercent is present and assignment count matches initial baseline, reflect delta dynamically
    const baseCount = initialTaskCountsByPerson?.get(m.id);
    let loadPercent: number;
    if (m.baseLoadPercent !== undefined && baseCount !== undefined) {
      const deltaTasks = totalAssigned - baseCount;
      loadPercent = Math.max(
        0,
        Math.min(120, Math.round(m.baseLoadPercent + deltaTasks * 3))
      );
    } else {
      loadPercent =
        totalAssigned === 0
          ? 0
          : Math.min(120, Math.max(15, Math.round(20 + activeWindowCount * 4 + overdueCount * 6 + totalAssigned * 0.15)));
    }

    return {
      ...m,
      loadPercent,
    };
  });
}

export function generateNextTaskIdentifiers(
  tasks: Task[],
  parentUid: number | null
): { uid: number; level: number; path: string } {
  let maxUid = 10000;
  for (const t of tasks) {
    if (t.uid > maxUid) maxUid = t.uid;
  }
  const parent = parentUid !== null ? tasks.find((t) => t.uid === parentUid) : undefined;
  const siblings = tasks.filter((t) => t.pid === parentUid);

  let maxSeg = 0;
  for (const s of siblings) {
    const parts = s.path.split('.');
    const last = Number(parts[parts.length - 1]);
    if (!Number.isNaN(last) && last > maxSeg) maxSeg = last;
  }

  const level = parent ? parent.level + 1 : 1;
  const path = parent ? `${parent.path}.${maxSeg + 1}` : `${maxSeg + 1}`;
  return { uid: maxUid + 1, level, path };
}

export function getTaskHierarchyTrail(
  task: Task | undefined | null,
  taskMap: Map<number, Task>
): { pathLabel: string; ancestorNames: string[] } {
  if (!task) return { pathLabel: '', ancestorNames: [] };
  const names: string[] = [];
  let curPid = task.pid;
  let guard = 0;
  while (curPid !== null && guard < 20) {
    const parent = taskMap.get(curPid);
    if (!parent) break;
    if (parent.level > 0) {
      names.unshift(parent.name);
    }
    curPid = parent.pid;
    guard++;
  }
  return {
    ancestorNames: names,
    pathLabel: names.join(' → '),
  };
}

export function getPredecessorChain(
  targetUid: number,
  taskMap: Map<number, Task>
): { chainUids: Set<number>; edgeKeys: Set<string>; rootUids: number[] } {
  const chainUids = new Set<number>();
  const edgeKeys = new Set<string>();
  const rootUids: number[] = [];

  if (!taskMap.has(targetUid)) {
    return { chainUids, edgeKeys, rootUids };
  }

  const queue: number[] = [targetUid];
  chainUids.add(targetUid);

  while (queue.length > 0) {
    const curUid = queue.shift()!;
    const cur = taskMap.get(curUid);
    if (!cur) continue;
    const validPreds = (cur.preds ?? []).filter((p) => taskMap.has(p.uid));
    if (validPreds.length === 0) {
      if (curUid !== targetUid || (cur.preds ?? []).length === 0) {
        rootUids.push(curUid);
      }
      continue;
    }
    for (const p of validPreds) {
      edgeKeys.add(`${p.uid}->${curUid}:${p.type}`);
      if (!chainUids.has(p.uid)) {
        chainUids.add(p.uid);
        queue.push(p.uid);
      }
    }
  }

  return { chainUids, edgeKeys, rootUids };
}

const MONTH_SHORT_NAMES = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

function toMonthIndex(iso: string): number {
  const [y, m] = iso.split('-').map(Number);
  return (y || 2025) * 12 + ((m || 1) - 1);
}

function fromMonthIndex(idx: number): string {
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function formatMonthLabelRu(monthKey: string): string {
  const [yr, mo] = monthKey.split('-');
  const idx = Math.max(0, Math.min(11, Number(mo) - 1));
  return `${MONTH_SHORT_NAMES[idx]} ${yr}`;
}

export function distributeAmountByMonths(
  startIso: string,
  finishIso: string,
  amount: number
): Array<{ month: string; amount: number }> {
  if (amount <= 0 || !startIso) return [];
  const sDay = parseDateToDay(startIso);
  const fDay = Math.max(sDay, parseDateToDay(finishIso || startIso));
  const totalDays = Math.max(1, fDay - sDay + 1);

  const sIdx = toMonthIndex(startIso);
  const fIdx = Math.max(sIdx, toMonthIndex(finishIso || startIso));
  const out: Array<{ month: string; amount: number }> = [];

  for (let m = sIdx; m <= fIdx; m++) {
    const y = Math.floor(m / 12);
    const mo = (m % 12) + 1;
    const ny = mo === 12 ? y + 1 : y;
    const nm = mo === 12 ? 1 : mo + 1;
    const mStartDay = Math.floor(Date.UTC(y, mo - 1, 1) / MS_PER_DAY);
    const mEndDay = Math.floor(Date.UTC(ny, nm - 1, 1) / MS_PER_DAY) - 1;
    const overlapStart = Math.max(sDay, mStartDay);
    const overlapEnd = Math.min(fDay, mEndDay);
    if (overlapEnd >= overlapStart) {
      const overlapDays = overlapEnd - overlapStart + 1;
      out.push({
        month: fromMonthIndex(m),
        amount: amount * (overlapDays / totalDays),
      });
    }
  }
  return out;
}

export function getTaskFactDistributionWindow(
  task: Task,
  isSessionModified = false
): { startIso: string; endIso: string } {
  const rawStart = getTaskFactStart(task) || task.start;
  const rawEnd = getTaskFactFinish(task) || REPORT_DATE;
  if (isSessionModified) {
    const endIso = rawEnd < rawStart ? rawStart : rawEnd;
    return { startIso: rawStart, endIso };
  }
  const startIso = rawStart > REPORT_DATE ? REPORT_DATE : rawStart;
  const clampedEnd = rawEnd > REPORT_DATE ? REPORT_DATE : rawEnd;
  const endIso = clampedEnd < startIso ? startIso : clampedEnd;
  return { startIso, endIso };
}

export function computeMonthlyCashflow(
  tasks: Task[],
  userModifiedUids?: Set<number> | number[]
): MonthlyCashflowPoint[] {
  const modifiedSet = userModifiedUids
    ? userModifiedUids instanceof Set
      ? userModifiedUids
      : new Set(userModifiedUids)
    : undefined;
  const monthBuckets = new Map<string, { plan: number; fact: number }>();

  let minMonth = toMonthIndex('2023-12-01');
  let maxMonth = toMonthIndex('2027-12-01');

  for (const t of tasks) {
    if (t.summary) continue;
    const sIdx = toMonthIndex(t.start);
    const fIdx = Math.max(sIdx, toMonthIndex(t.finish));
    if (sIdx < minMonth) minMonth = sIdx;
    if (fIdx > maxMonth) maxMonth = fIdx;

    if (t.budget > 0) {
      for (const slice of distributeAmountByMonths(t.start, t.finish, t.budget)) {
        const cur = monthBuckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.plan += slice.amount;
        monthBuckets.set(slice.month, cur);
      }
    }

    if (t.fact > 0) {
      const win = getTaskFactDistributionWindow(t, modifiedSet?.has(t.uid) ?? false);
      for (const slice of distributeAmountByMonths(win.startIso, win.endIso, t.fact)) {
        const cur = monthBuckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.fact += slice.amount;
        monthBuckets.set(slice.month, cur);
      }
    }
  }

  const points: MonthlyCashflowPoint[] = [];
  let cumPlan = 0;
  let cumFact = 0;

  for (let m = minMonth; m <= maxMonth; m++) {
    const key = fromMonthIndex(m);
    const b = monthBuckets.get(key) ?? { plan: 0, fact: 0 };
    cumPlan += b.plan;
    cumFact += b.fact;
    const [yr, mo] = key.split('-');
    points.push({
      month: key,
      label: `${MONTH_SHORT_NAMES[Number(mo) - 1]} ${yr.slice(2)}`,
      planMonthly: Math.round(b.plan),
      factMonthly: Math.round(b.fact),
      planCumulative: Math.round(cumPlan),
      factCumulative: Math.round(cumFact),
    });
  }

  return points;
}

export function computeTaskMonthlyBreakdown(
  task: Task,
  allTasks: Task[],
  userModifiedUids?: Set<number> | number[]
): TaskMonthlyPoint[] {
  const modifiedSet = userModifiedUids
    ? userModifiedUids instanceof Set
      ? userModifiedUids
      : new Set(userModifiedUids)
    : undefined;
  const leafList = task.summary
    ? allTasks.filter(
        (t) =>
          !t.summary &&
          (t.path === task.path || t.path.startsWith(`${task.path}.`))
      )
    : [task];

  const buckets = new Map<string, { plan: number; fact: number }>();

  for (const t of leafList) {
    if (t.budget > 0) {
      for (const slice of distributeAmountByMonths(t.start, t.finish, t.budget)) {
        const cur = buckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.plan += slice.amount;
        buckets.set(slice.month, cur);
      }
    }
    if (t.fact > 0) {
      const win = getTaskFactDistributionWindow(t, modifiedSet?.has(t.uid) ?? false);
      for (const slice of distributeAmountByMonths(win.startIso, win.endIso, t.fact)) {
        const cur = buckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.fact += slice.amount;
        buckets.set(slice.month, cur);
      }
    }
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      label: formatMonthLabelRu(month),
      planMonthly: Math.round(v.plan),
      factMonthly: Math.round(v.fact),
    }));
}

export interface MonthTaskContribution {
  task: Task;
  planInMonth: number;
  factInMonth: number;
}

export function getMonthContributingTasks(
  tasks: Task[],
  monthKey: string,
  userModifiedUids?: Set<number> | number[]
): MonthTaskContribution[] {
  const modifiedSet = userModifiedUids
    ? userModifiedUids instanceof Set
      ? userModifiedUids
      : new Set(userModifiedUids)
    : undefined;
  const result: MonthTaskContribution[] = [];
  for (const t of tasks) {
    if (t.summary) continue;
    let planInMonth = 0;
    let factInMonth = 0;
    if (t.budget > 0) {
      for (const slice of distributeAmountByMonths(t.start, t.finish, t.budget)) {
        if (slice.month === monthKey) planInMonth += slice.amount;
      }
    }
    if (t.fact > 0) {
      const win = getTaskFactDistributionWindow(t, modifiedSet?.has(t.uid) ?? false);
      for (const slice of distributeAmountByMonths(win.startIso, win.endIso, t.fact)) {
        if (slice.month === monthKey) factInMonth += slice.amount;
      }
    }
    if (planInMonth > 0 || factInMonth > 0) {
      result.push({
        task: t,
        planInMonth: Math.round(planInMonth),
        factInMonth: Math.round(factInMonth),
      });
    }
  }
  result.sort(
    (a, b) =>
      b.planInMonth + b.factInMonth - (a.planInMonth + a.factInMonth)
  );
  return result;
}

export function computeScheduleForecast(tasks: Task[]): {
  planFinishIso: string;
  forecastFinishIso: string;
  delayDays: number;
  spi: number;
  cpi: number;
  bac: number;
  eac: number;
  costOverrun: number;
} {
  const leaves = tasks.filter((t) => !t.summary);
  let minStart = REPORT_DATE;
  let maxFinish = REPORT_DATE;
  let bac = 0;
  let ac = 0;
  let ev = 0;
  let pv = 0;

  for (const t of leaves) {
    if (t.start && t.start < minStart) minStart = t.start;
    if (t.finish && t.finish > maxFinish) maxFinish = t.finish;
    bac += t.budget;
    ac += t.fact;
    ev += t.budget * (t.progress / 100);
    if (t.finish <= REPORT_DATE) {
      pv += t.budget;
    } else if (t.start <= REPORT_DATE) {
      const span = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
      const elapsed = Math.max(0, diffDaysIso(t.start, REPORT_DATE) + 1);
      pv += t.budget * Math.min(1, elapsed / span);
    }
  }

  const spi = pv > 0 ? ev / pv : 1;
  const cpi = ac > 0 ? ev / ac : 1;
  const eac = cpi > 0 ? bac / cpi : bac;
  const remainingPlanDays = Math.max(0, diffDaysIso(REPORT_DATE, maxFinish));
  const safeSpi = Math.max(0.25, Math.min(2.0, spi));
  const projectedRemainingDays = Math.round(remainingPlanDays / safeSpi);
  const forecastFinishIso = addDaysIso(REPORT_DATE, projectedRemainingDays);
  const delayDays = diffDaysIso(maxFinish, forecastFinishIso);

  return {
    planFinishIso: maxFinish,
    forecastFinishIso,
    delayDays,
    spi,
    cpi,
    bac,
    eac,
    costOverrun: eac - bac,
  };
}

export function computeAttentionItems(
  tasks: Task[],
  team: TeamMember[],
  conflicts: ScheduleConflict[]
): AttentionItem[] {
  const items: AttentionItem[] = [];

  const overdue = tasks
    .filter((t) => !t.summary && t.finish < REPORT_DATE && t.progress < 100)
    .sort((a, b) => b.budget - a.budget);

  for (const t of overdue.slice(0, 12)) {
    const lateDays = diffDaysIso(t.finish, REPORT_DATE);
    items.push({
      id: `overdue-${t.uid}`,
      category: 'overdue',
      severity: lateDays > 30 ? 'critical' : 'warning',
      title: `${t.path} ${t.name}`,
      subtitle: `План ок. ${formatDateRu(t.finish)} · просрочка ${lateDays} дн. · прогресс ${t.progress}%`,
      metric: `-${lateDays} дн.`,
      taskUid: t.uid,
    });
  }

  for (const c of conflicts.slice(0, 12)) {
    items.push({
      id: `conflict-${c.id}`,
      category: 'conflict',
      severity: c.userTriggered || c.violationDays > 14 ? 'critical' : 'warning',
      title: `Конфликт ${c.type}: ${c.taskPath} ${c.taskName}`,
      subtitle: `Начало ${formatDateRu(c.taskStart)} раньше ${c.type === 'FS' ? 'окончания' : 'начала'} ${c.predPath} (${formatDateRu(c.predDate)})`,
      metric: `${c.violationDays} дн.`,
      taskUid: c.taskUid,
    });
  }

  const overloaded = team
    .filter((m) => m.loadPercent >= 85)
    .sort((a, b) => b.loadPercent - a.loadPercent);

  for (const m of overloaded) {
    const activeCount = tasks.filter(
      (t) => !t.summary && t.responsibleId === m.id && t.progress < 100
    ).length;
    items.push({
      id: `overload-${m.id}`,
      category: 'overload',
      severity: m.loadPercent >= 90 ? 'critical' : 'warning',
      title: `${m.name} (${m.role})`,
      subtitle: `Загрузка ${m.loadPercent}% · активных задач: ${activeCount}`,
      metric: `${m.loadPercent}%`,
      personId: m.id,
    });
  }

  const overBudget = tasks
    .filter((t) => !t.summary && t.fact > t.budget && t.budget > 0)
    .sort((a, b) => b.fact - b.budget - (a.fact - a.budget));

  for (const t of overBudget.slice(0, 10)) {
    const delta = t.fact - t.budget;
    items.push({
      id: `overbudget-${t.uid}`,
      category: 'overbudget',
      severity: delta > t.budget * 0.15 ? 'critical' : 'warning',
      title: `${t.path} ${t.name}`,
      subtitle: `План ${formatCompactRub(t.budget)} · Факт ${formatCompactRub(t.fact)}`,
      metric: `+${formatCompactRub(delta)}`,
      taskUid: t.uid,
    });
  }

  return items;
}

export function computeProjectHealth(
  tasks: Task[],
  team: TeamMember[],
  risks: RiskItem[],
  conflicts: ScheduleConflict[]
): HealthDimension[] {
  const leaves = tasks.filter((t) => !t.summary);
  const totalLeaves = Math.max(1, leaves.length);

  const overdueLeaves = leaves.filter((t) => t.finish < REPORT_DATE && t.progress < 100);
  const overdueCount = overdueLeaves.length;
  const overdueSharePct = (overdueCount / totalLeaves) * 100;

  const overBudgetLeaves = leaves.filter((t) => t.budget > 0 && t.fact > t.budget);
  const overBudgetCount = overBudgetLeaves.length;
  const overBudgetSharePct = (overBudgetCount / totalLeaves) * 100;

  const totalBudget = leaves.reduce((s, t) => s + t.budget, 0);
  const totalFact = leaves.reduce((s, t) => s + t.fact, 0);
  const absorptionPct = totalBudget > 0 ? (totalFact / totalBudget) * 100 : 0;

  // Planned value by REPORT_DATE
  let plannedToDate = 0;
  let earnedValue = 0;
  for (const t of leaves) {
    earnedValue += t.budget * (t.progress / 100);
    if (t.finish <= REPORT_DATE) plannedToDate += t.budget;
    else if (t.start <= REPORT_DATE) {
      const span = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
      const elapsed = Math.max(0, diffDaysIso(t.start, REPORT_DATE) + 1);
      plannedToDate += t.budget * Math.min(1, elapsed / span);
    }
  }
  const spi = plannedToDate > 0 ? earnedValue / plannedToDate : 1;

  const avgLoad =
    team.reduce((s, m) => s + m.loadPercent, 0) / Math.max(1, team.length);
  const overloadedCount = team.filter((m) => m.loadPercent >= 90).length;

  const activeRedRisks = risks.filter(
    (r) => r.probability * r.impact >= 15 && r.status !== 'Минимизирован'
  ).length;
  const activeYellowRisks = risks.filter(
    (r) =>
      r.probability * r.impact >= 8 &&
      r.probability * r.impact < 15 &&
      r.status !== 'Минимизирован'
  ).length;

  const rdLeaves = leaves.filter((t) => t.path.startsWith('1.1.2'));
  const rdTotal = Math.max(1, rdLeaves.length);
  const rdOverdue = rdLeaves.filter(
    (t) => t.finish < REPORT_DATE && t.progress < 100
  ).length;
  const rdProgress =
    rdLeaves.reduce((s, t) => s + t.progress, 0) / rdTotal;

  // Real deterministic formulas
  const schedulePenaltyOverdue = overdueSharePct * 8; // e.g. 0.84% -> 6.7 pts
  const schedulePenaltyConflicts = Math.min(35, conflicts.length * 1.2);
  const scheduleScore = Math.max(
    10,
    Math.min(100, Math.round(100 - schedulePenaltyOverdue - schedulePenaltyConflicts))
  );

  const budgetPenaltyOver = overBudgetSharePct * 6;
  const budgetSpiAdjustment = spi < 0.9 ? (0.9 - spi) * 30 : 0;
  const budgetScore = Math.max(
    10,
    Math.min(100, Math.round(100 - budgetPenaltyOver - budgetSpiAdjustment))
  );

  const risksScore = Math.max(
    10,
    Math.min(100, Math.round(100 - activeRedRisks * 8 - activeYellowRisks * 2))
  );

  const teamPenaltyAvg = Math.max(0, avgLoad - 75) * 1.1;
  const teamPenaltyOverloaded = overloadedCount * 6;
  const teamScore = Math.max(
    10,
    Math.min(100, Math.round(100 - teamPenaltyAvg - teamPenaltyOverloaded))
  );

  const rdOverduePct = (rdOverdue / rdTotal) * 100;
  const docsScore = Math.max(
    10,
    Math.min(100, Math.round(60 + rdProgress * 0.4 - rdOverduePct * 1.5))
  );

  const toStatus = (score: number): HealthDimension['status'] =>
    score >= 75 ? 'Норма' : score >= 55 ? 'Внимание' : 'Критично';

  return [
    {
      key: 'schedule',
      label: 'Сроки и соблюдение связей',
      score: scheduleScore,
      status: toStatus(scheduleScore),
      summary: `${overdueCount} просроченных работ (${overdueSharePct.toFixed(2).replace('.', '%')}%) и ${conflicts.length} нарушений связей на 21.01.2025.`,
      formulaText: '100 − (Доля просроченных % × 8) − мин(35; Конфликты связей × 1,2)',
      formulaValues: [
        { label: 'Всего листовых работ', value: formatNumberRu(totalLeaves) },
        { label: 'Просрочено на 21.01.2025', value: `${overdueCount} (${overdueSharePct.toFixed(2).replace('.', ',')}%)` },
        { label: 'Нарушений связей (FS/SS)', value: String(conflicts.length) },
        { label: 'Вычет за просрочки', value: `−${schedulePenaltyOverdue.toFixed(1)}` },
        { label: 'Вычет за конфликты связей', value: `−${schedulePenaltyConflicts.toFixed(1)}` },
      ],
      recommendations: [
        'Проверить просроченные работы в блоке «Требует внимания» и перенести нереалистичные даты с каскадным пересчётом.',
        'Устранить нарушения связей на диаграмме Ганта кнопкой «Автовыровнять конфликты связей».',
        'Усилить контроль критических работ по монолиту главного корпуса и поставке оборудования.',
      ],
      targetModule: 'gantt',
    },
    {
      key: 'budget',
      label: 'Бюджет и освоение средств',
      score: budgetScore,
      status: toStatus(budgetScore),
      summary: `Освоено ${absorptionPct.toFixed(2).replace('.', ',')}% (${formatCompactRub(totalFact)} из ${formatCompactRub(totalBudget)}). Перерасход по ${overBudgetCount} работам.`,
      formulaText: '100 − (Доля работ с перерасходом % × 6) − Штраф за отставание темпа освоения',
      formulaValues: [
        { label: 'Плановый бюджет', value: formatCompactRub(totalBudget) },
        { label: 'Фактическое освоение', value: `${formatCompactRub(totalFact)} (${absorptionPct.toFixed(2).replace('.', ',')}%)` },
        { label: 'Работ с фактом > плана', value: `${overBudgetCount} (${overBudgetSharePct.toFixed(2).replace('.', ',')}%)` },
        { label: 'Индекс выполнения сроков освоения', value: spi.toFixed(2) },
        { label: 'Штраф за перерасход и отставание', value: `−${(budgetPenaltyOver + budgetSpiAdjustment).toFixed(1)}` },
      ],
      recommendations: [
        'Проверить работы с перерасходом бюджета и зафиксировать причины удорожания.',
        'Ускорить подписание актов выполненных работ (КС-2/КС-3) по закрытым конструктивам.',
        'Контролировать закупки медицинского оборудования (крупнейшая доля сметы).',
      ],
      targetModule: 'finances',
    },
    {
      key: 'risks',
      label: 'Управление рисками',
      score: risksScore,
      status: toStatus(risksScore),
      summary: `В красной зоне матрицы находится ${activeRedRisks} открытых рисков, в жёлтой — ${activeYellowRisks} из ${risks.length}.`,
      formulaText: '100 − (Красные риски × 8) − (Жёлтые риски × 2)',
      formulaValues: [
        { label: 'Всего рисков в реестре', value: String(risks.length) },
        { label: 'Активные красные (P×I ≥ 15)', value: String(activeRedRisks) },
        { label: 'Активные жёлтые (8 ≤ P×I < 15)', value: String(activeYellowRisks) },
        { label: 'Снижение балла за риски', value: `−${activeRedRisks * 8 + activeYellowRisks * 2}` },
      ],
      recommendations: [
        'Раз в неделю проверять признаки срабатывания по рискам красной зоны.',
        'Сформировать резервные каналы поставки лифтов и медицинского оборудования.',
        'Перевести проработанные риски после выполнения мер в статус «Минимизирован».',
      ],
      targetModule: 'risks',
    },
    {
      key: 'team',
      label: 'Загрузка и ресурсы команды',
      score: teamScore,
      status: toStatus(teamScore),
      summary: `Средняя загрузка ${Math.round(avgLoad)}%; перегружены (≥90%) ${overloadedCount} чел. из ${team.length}.`,
      formulaText: '100 − макс(0; Средняя загрузка − 75) × 1,1 − (Перегруженные ≥90% × 6)',
      formulaValues: [
        { label: 'Численность команды', value: String(team.length) },
        { label: 'Средняя загрузка по команде', value: `${avgLoad.toFixed(1).replace('.', ',')}%` },
        { label: 'Специалистов с загрузкой ≥ 90%', value: String(overloadedCount) },
        { label: 'Снижение за перегрузку', value: `−${(teamPenaltyAvg + teamPenaltyOverloaded).toFixed(1)}` },
      ],
      recommendations: [
        'Перераспределить часть задач с перегруженных начальников участков (≥90%) на других специалистов или новых сотрудников.',
        'Использовать кнопку отвязки/переназначения задач в модуле «Команда».',
      ],
      targetModule: 'team',
    },
    {
      key: 'docs',
      label: 'Рабочая документация (РД)',
      score: docsScore,
      status: toStatus(docsScore),
      summary: `Раздел 1.1.2 (РД): ${rdTotal} комплектов, средний прогресс ${rdProgress.toFixed(1).replace('.', ',')}%, просрочено ${rdOverdue}.`,
      formulaText: '60 + (Средний прогресс РД % × 0,4) − (Доля просроченных РД % × 1,5)',
      formulaValues: [
        { label: 'Комплектов РД в разделе 1.1.2', value: String(rdTotal) },
        { label: 'Средний % выдачи РД', value: `${rdProgress.toFixed(1).replace('.', ',')}%` },
        { label: 'Просроченных комплектов РД', value: `${rdOverdue} (${rdOverduePct.toFixed(1).replace('.', ',')}%)` },
      ],
      recommendations: [
        'Ускорить выдачу просроченных комплектов РД «в производство работ» до старта соответствующих СМР.',
        'Проверять разделы конструктива и инженерии на пересечения до выхода бригад на этаж.',
      ],
      targetModule: 'tasks',
    },
  ];
}

export function sanitizeResidentialText(input: string): string {
  if (!input) return input;
  let out = input;

  // Ordered from most specific phrases to broader terms
  const replacements: Array<[RegExp, string]> = [
    [/Многопрофильный медцентр\s*«?Медград-Север»?/gi, 'Жилой комплекс «Северный квартал»'],
    [/Медцентр\s*«?Медград-Север»?/gi, 'ЖК «Северный квартал»'],
    [/Медград-Север/gi, 'Северный квартал'],
    [/Медград/gi, 'Северный квартал'],
    [/Главный корпус с подземным паркингом/gi, 'Жилые корпуса №1–2 с подземным паркингом'],
    [/Главный корпус/gi, 'Жилые корпуса №1–2'],
    [/Патологоанатомическ(?:ий|ой)\s+корпус\s*\(ПАК\)/gi, 'Корпус №3 и встроенный ДОУ'],
    [/Патологоанатомическ(?:ий|ой)\s+корпус/gi, 'Корпус №3 и встроенный ДОУ'],
    [/корпуса\s+ПАК/gi, 'корпуса №3'],
    [/корпус\s+ПАК/gi, 'корпус №3'],
    [/\bПАК\b/g, 'Корпус №3'],
    [/Наземный паркинг/gi, 'Гостевой наземный паркинг'],
    [/Контрольно-пропускные пункты\s*№\s*[12]-5/gi, 'Встроенный ДОУ и проходная КПП'],
    [/КПП\s*2-5/gi, 'Встроенный ДОУ и КПП'],
    [/система палатной си[нп]нализации/gi, 'система домофонии и диспетчеризации'],
    [/палатной сигнализации/gi, 'домофонии и диспетчеризации'],
    [/Медицинские газы/gi, 'Внутридомовое тепловодоснабжение'],
    [/систем(?:а|ы)\s+медицинского\s+газоснабжения[^,)]*/gi, 'системы внутридомового тепловодоснабжения'],
    [/медгазов/gi, 'инженерных сетей (ОВиК/ВК)'],
    [/крупногабаритного\s+медоборудования/gi, 'лифтового и инженерного оборудования'],
    [/тяж[её]лого\s+медоборудования/gi, 'лифтового и инженерного оборудования'],
    [/медоборудован(?:ие|ия|ию|ием)/gi, 'лифтового и инженерного оборудования'],
    [/медико-технологического\s+задания/gi, 'архитектурно-планировочного задания'],
    [/медико-техническое\s+задание\s*\(МТЗ\)/gi, 'архитектурно-планировочное задание (АПЗ)'],
    [/больничной\s+логистики/gi, 'внутридомовой диспетчеризации'],
    [/больничных,\s*грузовых\s*и\s*пассажирских\s*лифтов/gi, 'скоростных пассажирских и грузовых лифтов'],
    [/больничн(?:ый|ых|ые|ая|ой|ого)/gi, 'жилых'],
    [/чистые\s+помещения,\s*монтаж\s+лифтового\s+и\s+инженерного\s+оборудования/gi, 'отделка МОП, монтаж лифтов и ИТП'],
    [/чистые\s+помещения/gi, 'места общего пользования (МОП)'],
    [/Центральные\s+медицинские\s+приточные\s+установки/gi, 'Приточно-вытяжные вентустановки для МОП и паркинга'],
    [/Радиаторы\s+медицинские\s+гигиенические/gi, 'Стальные панельные радиаторы для квартир и МОП'],
    [/медицинск(?:ий|ие|их|ая|ой|ого|ое|ую|им|ими)/gi, 'жилой'],
    [/палатн(?:ый|ые|ых|ая|ой|ого|ое|ую)/gi, 'квартирных'],
    [/палат\b/gi, 'квартир и МОП'],
    [/больниц(?:а|ы|у|е|ей)/gi, 'жилого комплекса'],
    [/клиник(?:а|и|у|е|ой)/gi, 'жилых секций'],
    [/поликлиник(?:а|и|у|е|ой)/gi, 'встроенного ДОУ'],
    [/операционн(?:ый|ые|ых|ая|ой)/gi, 'общедомовых'],
    [/реанимац(?:ия|ии|ионных)/gi, 'технических помещений'],
    [/рентген[^\s,)]*/gi, 'диспетчерских'],
    [/пищеблок[^\s,)]*/gi, 'коммерческих помещений 1 этажа'],
  ];

  for (const [re, rep] of replacements) {
    out = out.replace(re, rep);
  }
  return out;
}

export function applyTemplateTransforms(
  rawTasks: Task[],
  options: {
    projectName?: string;
    budgetScale?: number;
    dateShiftDays?: number;
    variant?: 'hospital' | 'residential';
  }
): Task[] {
  const scale = options.budgetScale !== undefined && options.budgetScale > 0 ? options.budgetScale : 1;
  const shift = options.dateShiftDays || 0;
  const isResidential = options.variant === 'residential';

  return rawTasks.map((t) => {
    const nextStart = shift !== 0 && t.start ? addDaysIso(t.start, shift) : t.start;
    const nextFinish = shift !== 0 && t.finish ? addDaysIso(t.finish, shift) : t.finish;
    const nextFactStart =
      shift !== 0 && t.factStart ? addDaysIso(t.factStart, shift) : t.factStart;
    const nextFactFinish =
      shift !== 0 && t.factFinish ? addDaysIso(t.factFinish, shift) : t.factFinish;
    const nextBudget = scale !== 1 && !t.summary ? Math.round(t.budget * scale) : t.budget;
    const nextFact =
      scale !== 1 && !t.summary
        ? Math.round((nextBudget * t.progress) / 100)
        : t.fact;
    let nextName =
      t.level === 0 && options.projectName ? options.projectName : t.name;
    if (isResidential) {
      if (t.level === 0) {
        nextName = options.projectName || 'ЖК «Северный квартал» (демо)';
      } else if (t.level === 1) {
        nextName = 'Жилой комплекс «Северный квартал» (Корпуса 1–3)';
      } else {
        nextName = sanitizeResidentialText(nextName);
      }
    }

    return {
      ...t,
      name: nextName,
      start: nextStart,
      finish: nextFinish,
      factStart: nextFactStart,
      factFinish: nextFactFinish,
      budget: nextBudget,
      fact: nextFact,
    };
  });
}

export function verifyAndRepairScheduleIntegrity(
  tasks: Task[],
  templateTasks: Task[],
  dateShiftDays = 0
): { tasks: Task[]; repaired: boolean; reason?: string } {
  if (tasks.length <= 50 || templateTasks.length <= 50) {
    return { tasks, repaired: false };
  }

  const uniqueStarts = new Set<string>();
  let totalLinks = 0;
  for (const t of tasks) {
    if (!t.summary && t.start) uniqueStarts.add(t.start);
    if (t.preds && t.preds.length > 0) totalLinks += t.preds.length;
  }

  const datesBroken = uniqueStarts.size <= 5;
  const linksBroken = totalLinks === 0;
  if (!datesBroken && !linksBroken) {
    return { tasks, repaired: false };
  }

  const tmplMap = new Map<number, Task>(templateTasks.map((t) => [t.uid, t]));
  const shiftDate = (iso?: string) =>
    iso && dateShiftDays !== 0 ? addDaysIso(iso, dateShiftDays) : iso;

  const repairedTasks = tasks.map((t) => {
    const src = tmplMap.get(t.uid);
    if (!src) return t;
    return {
      ...t,
      start: datesBroken ? shiftDate(src.start) || t.start : t.start,
      finish: datesBroken ? shiftDate(src.finish) || t.finish : t.finish,
      factStart: datesBroken ? shiftDate(src.factStart) : t.factStart,
      factFinish: datesBroken ? shiftDate(src.factFinish) : t.factFinish,
      durationDays: datesBroken ? src.durationDays : t.durationDays,
      preds: linksBroken
        ? (src.preds ? src.preds.map((p) => ({ ...p })) : [])
        : t.preds,
    };
  });

  const reasonParts: string[] = [];
  if (datesBroken) reasonParts.push('восстановлены исходные сроки работ');
  if (linksBroken) reasonParts.push('восстановлены связи предшественников и последователей');

  return {
    tasks: recalculateSummaries(repairedTasks),
    repaired: true,
    reason: reasonParts.join(' и '),
  };
}

export function createEmptyProjectRawData(opts: {
  projectName: string;
  periodStart: string;
  periodFinish: string;
  budget: number;
}): {
  meta: {
    projectName: string;
    source: string;
    periodStart: string;
    periodFinish: string;
    totalTasks: number;
    budgetTotal: number;
    factTotal: number;
    disclaimer: string;
    generated: string;
    budgetNote: string;
  };
  team: TeamMember[];
  contractors: Array<{ id: string; name: string; role: string }>;
  tasks: Task[];
} {
  const startIso = opts.periodStart || REPORT_DATE;
  const finishIso =
    opts.periodFinish && opts.periodFinish >= startIso
      ? opts.periodFinish
      : addDaysIso(startIso, 180);
  const midIso = addDaysIso(
    startIso,
    Math.max(1, Math.round(diffDaysIso(startIso, finishIso) * 0.25))
  );
  const totalSpan = Math.max(1, diffDaysIso(startIso, finishIso) + 1);

  const tasks: Task[] = [
    {
      uid: 1,
      pid: null,
      level: 0,
      path: '1',
      name: opts.projectName,
      start: startIso,
      finish: finishIso,
      durationDays: totalSpan,
      progress: 0,
      summary: true,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: opts.budget,
      fact: 0,
      preds: [],
    },
    {
      uid: 2,
      pid: 1,
      level: 1,
      path: '1.1',
      name: 'Этап 1. Подготовка и развёртывание площадки',
      start: startIso,
      finish: finishIso,
      durationDays: totalSpan,
      progress: 0,
      summary: true,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: opts.budget,
      fact: 0,
      preds: [],
    },
    {
      uid: 3,
      pid: 2,
      level: 2,
      path: '1.1.1',
      name: 'Старт реализации проекта',
      start: startIso,
      finish: startIso,
      durationDays: 0,
      progress: 0,
      summary: false,
      milestone: true,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: 0,
      fact: 0,
      preds: [],
    },
    {
      uid: 4,
      pid: 2,
      level: 2,
      path: '1.1.2',
      name: 'ИРД, проектирование и мобилизация',
      start: startIso,
      finish: midIso,
      durationDays: Math.max(1, diffDaysIso(startIso, midIso) + 1),
      progress: 0,
      summary: false,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: Math.round(opts.budget * 0.25),
      fact: 0,
      preds: [{ uid: 3, type: 'FS', lag: 0 }],
    },
    {
      uid: 5,
      pid: 2,
      level: 2,
      path: '1.1.3',
      name: 'Основные строительно-монтажные работы',
      start: midIso,
      finish: finishIso,
      durationDays: Math.max(1, diffDaysIso(midIso, finishIso) + 1),
      progress: 0,
      summary: false,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: Math.max(0, opts.budget - Math.round(opts.budget * 0.25)),
      fact: 0,
      preds: [{ uid: 4, type: 'FS', lag: 0 }],
    },
  ];

  return {
    meta: {
      projectName: opts.projectName,
      source: 'Создан в PMP ЕСУП',
      periodStart: startIso,
      periodFinish: finishIso,
      totalTasks: tasks.length,
      budgetTotal: opts.budget,
      factTotal: 0,
      disclaimer: 'Пользовательский проект',
      generated: REPORT_DATE,
      budgetNote: `Утверждённый лимит финансирования: ${formatCompactRub(opts.budget)}`,
    },
    team: [
      {
        id: 'pm',
        name: 'Руководитель проекта',
        role: 'Руководитель проекта (PMP)',
        hourlyRate: 3500,
        loadPercent: 55,
        baseLoadPercent: 55,
      },
      {
        id: 'pto',
        name: 'Инженер ПТО',
        role: 'Начальник ПТО',
        hourlyRate: 2600,
        loadPercent: 45,
        baseLoadPercent: 45,
      },
    ],
    contractors: [
      {
        id: 'gen',
        name: 'Генподрядная организация',
        role: 'Генеральный подрядчик',
      },
    ],
    tasks,
  };
}

