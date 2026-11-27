import type {
  ConstructionSpecItem,
  DeliveryLogEntry,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  addDaysIso,
  diffDaysIso,
  formatDateRu,
} from './projectEngine';

export type RecommendationActionType =
  | 'assign_free_person'
  | 'transfer_from_noncritical'
  | 'transfer_material'
  | 'split_task'
  | 'shift_parallel_tasks';

export interface TaskRecommendation {
  id: string;
  type: RecommendationActionType;
  categoryLabel: string;
  title: string;
  rationale: string;
  expectedEffect: string;
  applyLabel: string;
  personId?: string;
  personName?: string;
  personPeriodLoad?: number;
  donorTaskUid?: number;
  donorSpecId?: string;
  targetSpecId?: string;
  transferQty?: number;
  transferUnit?: string;
  parallelTaskUids?: number[];
  shiftDays?: number;
}

export function computePersonWindowLoad(
  person: TeamMember,
  tasks: Task[],
  windowStart: string,
  windowEnd: string
): { overlappingCount: number; periodLoadPercent: number } {
  const s = windowStart || REPORT_DATE;
  const e = windowEnd && windowEnd >= s ? windowEnd : s;
  let overlappingCount = 0;

  for (const t of tasks) {
    if (t.summary || t.responsibleId !== person.id || t.progress >= 100) continue;
    if (t.start <= e && t.finish >= s) {
      overlappingCount++;
    }
  }

  // Deterministic period load in the task window:
  // 0 overlapping works -> 12..19% (<50% free); 1 work -> 26..33%; 2 works -> 40..47%; >=3 -> >=54%
  const periodLoadPercent = Math.min(
    100,
    Math.round(overlappingCount * 14 + person.loadPercent * 0.2)
  );
  return { overlappingCount, periodLoadPercent };
}

export function generateTaskRecommendations(args: {
  task: Task;
  allTasks: Task[];
  team: TeamMember[];
  criticalSet: Set<number>;
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  taskMap: Map<number, Task>;
}): TaskRecommendation[] {
  const { task, allTasks, team, criticalSet, specs, deliveries, taskMap } = args;
  const recs: TaskRecommendation[] = [];
  const lateDays = task.finish < REPORT_DATE ? diffDaysIso(task.finish, REPORT_DATE) : 0;

  const winStart = task.start || REPORT_DATE;
  const winEnd = task.finish < REPORT_DATE ? addDaysIso(REPORT_DATE, 14) : task.finish;

  // 1. «Увеличить численность» — люди с загрузкой < 50% в эти сроки
  const freeCandidates = team
    .filter((m) => m.id !== task.responsibleId)
    .map((m) => {
      const { overlappingCount, periodLoadPercent } = computePersonWindowLoad(
        m,
        allTasks,
        winStart,
        winEnd
      );
      return { member: m, overlappingCount, periodLoadPercent };
    })
    .filter((item) => item.periodLoadPercent < 50)
    .sort((a, b) => a.periodLoadPercent - b.periodLoadPercent);

  for (const cand of freeCandidates.slice(0, 3)) {
    recs.push({
      id: `rec-staff-${task.uid}-${cand.member.id}`,
      type: 'assign_free_person',
      categoryLabel: 'Увеличить численность',
      title: `Назначить: ${cand.member.name} (${cand.member.role})`,
      rationale: `Загрузка в период ${formatDateRu(winStart)} — ${formatDateRu(
        winEnd
      )} составляет ${cand.periodLoadPercent}% (< 50%), активных пересечений в эти даты: ${cand.overlappingCount}.`,
      expectedEffect:
        'Снижение перегруза текущего ответственного и ускорение закрытия просрочки без найма со стороны.',
      applyLabel: 'Назначить',
      personId: cand.member.id,
      personName: cand.member.name,
      personPeriodLoad: cand.periodLoadPercent,
    });
  }

  // 2. «Перекинуть ресурс с некритичной работы» — задачи с запасом времени
  const teamMap = new Map(team.map((m) => [m.id, m]));
  const donorTasks = allTasks
    .filter((t) => {
      if (t.summary || t.uid === task.uid || t.progress >= 100) return false;
      if (criticalSet.has(t.uid)) return false;
      if (!t.responsibleId || t.responsibleId === task.responsibleId) return false;
      // Must have schedule slack (finishes well after REPORT_DATE + 30d and not overdue)
      return t.finish > addDaysIso(REPORT_DATE, 30) && !t.milestone;
    })
    .sort((a, b) => b.finish.localeCompare(a.finish))
    .slice(0, 2);

  for (const donor of donorTasks) {
    const donorPerson = teamMap.get(donor.responsibleId);
    const spareDays = diffDaysIso(REPORT_DATE, donor.finish);
    recs.push({
      id: `rec-donor-${task.uid}-${donor.uid}`,
      type: 'transfer_from_noncritical',
      categoryLabel: 'Перекинуть ресурс с некритичной работы',
      title: `Снять ресурс с работы ${donor.path} «${donor.name}»`,
      rationale: `Некритичная работа имеет запас до ${formatDateRu(
        donor.finish
      )} (${spareDays} дн. впереди). Ответственный ${
        donorPerson ? donorPerson.name : donor.responsibleId
      } может быть временно переключён сдвигом некритичной работы на +14 дн.`,
      expectedEffect: `Переключение специалиста на просроченный участок и высвобождение окна без сдвига критического пути.`,
      applyLabel: 'Применить',
      donorTaskUid: donor.uid,
      personId: donor.responsibleId,
      personName: donorPerson?.name,
      shiftDays: 14,
    });
  }

  // 3. «Взять материал с другого блока» — проверка журнала поставок и спецификаций
  const targetSpec = specs.find((s) => s.linkedTaskUid === task.uid);
  const taskNameLower = task.name.toLowerCase();
  const surplusSpecs = specs.filter((sp) => {
    if (sp.linkedTaskUid === task.uid) return false;
    const deliveredFromLog = deliveries
      .filter((d) => d.specId === sp.id)
      .reduce((sum, d) => sum + d.quantity, 0);
    const hasExcessDelivered =
      sp.materials.some((m) => m.deliveredQty > sp.completedVolume) ||
      deliveredFromLog > sp.completedVolume ||
      (sp.completedVolume >= sp.plannedVolume * 0.8 && sp.completedVolume > 0);
    if (!hasExcessDelivered) return false;

    if (targetSpec) {
      return sp.unit === targetSpec.unit || sp.category === targetSpec.category;
    }
    return (
      taskNameLower.includes('бетон') ||
      taskNameLower.includes('монолит') ||
      taskNameLower.includes('армат') ||
      taskNameLower.includes('клад') ||
      taskNameLower.includes('стен') ||
      taskNameLower.includes('кров') ||
      taskNameLower.includes('фасад') ||
      taskNameLower.includes('отдел') ||
      taskNameLower.includes('сеть') ||
      sp.completedVolume > 0
    );
  });

  if (surplusSpecs.length > 0) {
    const donorSpec = surplusSpecs[0];
    const donorTask = taskMap.get(donorSpec.linkedTaskUid);
    const rawReserve = Math.max(
      10,
      Math.round((donorSpec.completedVolume || donorSpec.plannedVolume) * 0.08)
    );
    const transferQty = Math.min(rawReserve, Math.max(10, Math.round(donorSpec.plannedVolume * 0.15)));
    recs.push({
      id: `rec-mat-${task.uid}-${donorSpec.id}`,
      type: 'transfer_material',
      categoryLabel: 'Взять материал с другого блока',
      title: `Перенести ${transferQty} ${donorSpec.unit} «${donorSpec.materialName}»`,
      rationale: `По журналу поставок и спецификации блока «${
        donorTask ? `${donorTask.path} ${donorTask.name}` : donorSpec.workName
      }» зафиксирован доставленный объём (${donorSpec.completedVolume} ${
        donorSpec.unit
      }), из которого можно оперативно перебросить ${transferQty} ${donorSpec.unit}.`,
      expectedEffect:
        'Оперативное закрытие дефицита материала без ожидания новой поставки и рост готовности работы.',
      applyLabel: 'Применить',
      donorSpecId: donorSpec.id,
      targetSpecId: targetSpec?.id,
      transferQty,
      transferUnit: donorSpec.unit,
    });
  }

  // 4. «Сдвинуть параллельные работы»
  const parallelNonCritical = allTasks
    .filter(
      (t) =>
        !t.summary &&
        t.uid !== task.uid &&
        !criticalSet.has(t.uid) &&
        t.progress < 100 &&
        task.responsibleId !== '' &&
        t.responsibleId === task.responsibleId &&
        t.start <= winEnd &&
        t.finish >= winStart
    )
    .slice(0, 3);

  if (parallelNonCritical.length > 0) {
    const currentResp = teamMap.get(task.responsibleId);
    recs.push({
      id: `rec-shift-par-${task.uid}`,
      type: 'shift_parallel_tasks',
      categoryLabel: 'Сдвинуть параллельные работы',
      title: `Разгрузить ${currentResp?.name || 'исполнителя'} — сдвинуть ${
        parallelNonCritical.length
      } некритич. работ на +14 дн.`,
      rationale: `У текущего ответственного одновременно идут некритичные работы (${parallelNonCritical
        .map((p) => p.path)
        .join(', ')}), отвлекающие бригаду и ИТР от закрытия просрочки (${lateDays} дн.).`,
      expectedEffect: 'Фокусировка ресурсов на отстающей задаче и устранение параллельной перегрузки.',
      applyLabel: 'Применить',
      parallelTaskUids: parallelNonCritical.map((p) => p.uid),
      shiftDays: 14,
    });
  }

  // 5. «Разбить работу на части»
  if (!task.milestone && task.durationDays >= 2) {
    recs.push({
      id: `rec-split-${task.uid}`,
      type: 'split_task',
      categoryLabel: 'Разбить работу на части',
      title: 'Разделить работу на 2 захватки (критический минимум + доработка)',
      rationale:
        'Выделение первой захватки позволяет закрыть обязательный фронт для последующих работ, а оставшийся объём перенести во вторую часть.',
      expectedEffect:
        'Разблокировка связанных последователей (FS) на диаграмме Ганта и сокращение критического отставания.',
      applyLabel: 'Применить',
    });
  }

  return recs;
}
