import {
  CUMULATIVE_SECTIONS,
  computeCumulativeRowMetrics,
} from '../data/cumulativeEstimateData';
import type {
  ConstructionSpecItem,
  Contractor,
  CumulativeEstimateItem,
  CumulativeSectionId,
  DeliveryLogEntry,
  EstimateLine,
  ModuleId,
  ProjectMeta,
  RiskItem,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import {
  REPORT_DATE,
  buildIndices,
  diffDaysIso,
  formatCompactRub,
  formatDateRu,
  formatNumberRu,
  getTaskHierarchyTrail,
} from './projectEngine';

export interface AiActionLink {
  label: string;
  module: ModuleId;
  taskUid?: number;
  taskFilter?: string;
  onlyCritical?: boolean;
  personId?: string;
  riskId?: string;
}

export interface LocalAiContext {
  meta: ProjectMeta;
  tasks: Task[];
  team: TeamMember[];
  contractors: Contractor[];
  cumulativeItems: CumulativeEstimateItem[];
  estimateLines: EstimateLine[];
  risks: RiskItem[];
  conflicts: ScheduleConflict[];
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  selectedMonth: string;
  hidePrices?: boolean;
  allowedModules?: Set<ModuleId>;
}

export interface LocalAiResponse {
  answer: string;
  actions: AiActionLink[];
  suggestedChips?: string[];
}

const SECTION_KEYWORDS: Array<{
  id: CumulativeSectionId;
  title: string;
  patterns: RegExp[];
}> = [
  {
    id: 'pir',
    title: 'ПИР',
    patterns: [
      /(^|[^а-яёa-z0-9])пир($|[^а-яёa-z0-9])/i,
      /проект(н|иров)/i,
      /изыскан/i,
      /(^|[^а-яёa-z0-9])рд($|[^а-яёa-z0-9])/i,
    ],
  },
  {
    id: 'prep',
    title: 'Подготовительные',
    patterns: [/подготов/i, /стройгород/i, /огражден/i],
  },
  {
    id: 'main',
    title: 'Главный корпус',
    patterns: [/главн\w*\s+корпус/i, /лечебн\w*\s+корпус/i, /(^|[^а-яёa-z0-9])гк($|[^а-яёa-z0-9])/i],
  },
  {
    id: 'pak',
    title: 'ПАК',
    patterns: [/(^|[^а-яёa-z0-9])пак($|[^а-яёa-z0-9])/i, /патологоанат/i, /паркинг/i],
  },
  {
    id: 'networks',
    title: 'Наружные сети',
    patterns: [/наружн\w*\s+сет/i, /теплосет/i, /водопровод/i, /канализац/i],
  },
  {
    id: 'blag',
    title: 'Благоустройство',
    patterns: [/благоустрой/i, /озеленен/i, /(^|[^а-яёa-z0-9])кпп($|[^а-яёa-z0-9])/i],
  },
];

function moneyText(amount: number, hidePrices?: boolean): string {
  if (hidePrices) return 'скрыто (режим презентации)';
  return formatCompactRub(amount);
}

function filterAllowedActions(
  actions: AiActionLink[],
  allowedModules?: Set<ModuleId>
): AiActionLink[] {
  const seen = new Set<string>();
  return actions.filter((a) => {
    if (allowedModules && !allowedModules.has(a.module)) return false;
    const key = `${a.module}:${a.taskUid ?? ''}:${a.taskFilter ?? ''}:${a.onlyCritical ? 1 : 0}:${a.personId ?? ''}:${a.riskId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findMatchingTasks(question: string, tasks: Task[]): Task[] {
  const stopWords = new Set([
    'где',
    'какая',
    'какой',
    'какие',
    'работа',
    'работы',
    'сейчас',
    'находится',
    'найти',
    'покажи',
    'показать',
    'когда',
    'кто',
    'что',
    'как',
    'про',
    'по',
    'на',
    'в',
    'из',
    'и',
    'от',
    'до',
    'за',
    'ли',
    'этап',
    'блок',
    'сколько',
    'стоит',
    'срок',
    'сроки',
    'ответственный',
  ]);

  const cleaned = question
    .toLowerCase()
    .replace(/[«»"'.,?!:;()]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  if (cleaned.length === 0) return [];

  const scored: Array<{ task: Task; score: number }> = [];
  for (const t of tasks) {
    if (t.level === 0) continue;
    const hay = `${t.path} ${t.name}`.toLowerCase();
    let score = 0;
    for (const token of cleaned) {
      if (t.path.toLowerCase() === token) score += 14;
      else if (t.name.toLowerCase().includes(token)) score += t.summary ? 3 : 6;
      else if (hay.includes(token)) score += 2;
      else if (token.length >= 5 && hay.includes(token.slice(0, token.length - 1))) {
        score += 3;
      }
    }
    if (score > 0) {
      scored.push({ task: t, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.task.summary !== b.task.summary) return a.task.summary ? 1 : -1;
    return b.task.budget - a.task.budget;
  });

  return scored.slice(0, 3).map((s) => s.task);
}

function findMatchingContractor(question: string, contractors: Contractor[]): Contractor | null {
  const q = question.toLowerCase();
  for (const c of contractors) {
    const cleanName = c.name
      .toLowerCase()
      .replace(/ооо|ао|пао|\(демо\)|[«»"']/g, ' ')
      .trim();
    const tokens = cleanName.split(/[\s-]+/).filter((t) => t.length >= 4);
    if (tokens.some((tok) => q.includes(tok) || q.includes(tok.slice(0, tok.length - 1)))) {
      return c;
    }
  }
  return null;
}

function findMatchingTeamMember(question: string, team: TeamMember[]): TeamMember | null {
  const q = question.toLowerCase();
  for (const m of team) {
    const parts = m.name.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
    if (parts.some((p) => q.includes(p) || (p.length >= 5 && q.includes(p.slice(0, p.length - 1))))) {
      return m;
    }
  }
  return null;
}

export function buildProjectContextSummaryForApi(ctx: LocalAiContext): Record<string, unknown> {
  const leaves = ctx.tasks.filter((t) => !t.summary);
  const root = ctx.tasks.find((t) => t.level === 0);
  const overdue = leaves.filter((t) => t.finish < REPORT_DATE && t.progress < 100);
  const totalBudget = leaves.reduce((s, t) => s + t.budget, 0);
  const totalFact = leaves.reduce((s, t) => s + t.fact, 0);

  const indices = buildIndices(ctx.tasks);
  const sectionTotals = CUMULATIVE_SECTIONS.map((sec) => {
    const items = ctx.cumulativeItems.filter((it) => it.sectionId === sec.id);
    let plan = 0;
    let factCum = 0;
    let factMonth = 0;
    for (const it of items) {
      const m = computeCumulativeRowMetrics(it, indices.taskMap, indices.childrenMap);
      plan += it.costNoVat;
      factCum += m.effectiveCumulativeFact;
      factMonth += Number(it.monthlyFacts?.[ctx.selectedMonth]) || 0;
    }
    return {
      section: sec.title,
      positions: items.length,
      planRubNoVat: plan,
      factCumulativeRub: factCum,
      factMonthRub: factMonth,
      pct: plan > 0 ? Math.round((factCum / plan) * 1000) / 10 : 0,
    };
  }).filter((s) => s.positions > 0);

  return {
    projectName: ctx.meta.projectName,
    reportDate: REPORT_DATE,
    selectedMonth: ctx.selectedMonth,
    periodStart: ctx.meta.periodStart,
    periodFinish: ctx.meta.periodFinish,
    overallProgressPct: root?.progress ?? 0,
    totalTasks: ctx.tasks.length,
    leafTasks: leaves.length,
    budgetPlanRub: ctx.hidePrices ? 'hidden' : totalBudget,
    budgetFactRub: ctx.hidePrices ? 'hidden' : totalFact,
    cumulativeSections: ctx.hidePrices ? [] : sectionTotals,
    overdueCount: overdue.length,
    criticalCount: indices.cpmCriticalUids.size,
    topOverdueSamples: overdue.slice(0, 6).map((t) => ({
      wbs: t.path,
      name: t.name,
      finish: t.finish,
      lateDays: Math.max(1, diffDaysIso(t.finish, REPORT_DATE)),
      progress: t.progress,
    })),
    scheduleConflictsCount: ctx.conflicts.length,
    overloadedTeam: ctx.team
      .filter((m) => m.loadPercent >= 85)
      .map((m) => ({ name: m.name, role: m.role, loadPercent: m.loadPercent })),
    freeTeam: ctx.team
      .filter((m) => m.loadPercent < 50)
      .map((m) => ({ name: m.name, role: m.role, loadPercent: m.loadPercent })),
    topRisks: [...ctx.risks]
      .sort((a, b) => b.probability * b.impact - a.probability * a.impact)
      .slice(0, 5)
      .map((r) => ({
        id: r.id,
        title: r.title,
        score: r.probability * r.impact,
        status: r.status,
      })),
  };
}

export function extractActionsForReply(
  question: string,
  replyText: string,
  ctx: LocalAiContext
): AiActionLink[] {
  const q = `${question} ${replyText}`.toLowerCase();
  const actions: AiActionLink[] = [];

  if (/критическ|крит\.\s*пут/.test(q)) {
    actions.push({ label: 'Крит. путь в Ганте', module: 'gantt', onlyCritical: true });
  }
  if (/накопительн|пир|потрач|освоен|бюджет|смет|рубл|кс-2|кс-3|cbs/.test(q)) {
    actions.push({ label: 'Накопительная ведомость', module: 'cumulative' });
    actions.push({ label: 'Финансы', module: 'finances' });
  }
  if (/просроч|отставан/.test(q)) {
    actions.push({ label: 'Просрочки в Задачнике', module: 'tasks', taskFilter: 'overdue' });
  }
  if (/поставк|материал|стройспецифик|объ[её]м/.test(q)) {
    actions.push({ label: 'Стройспецифика и поставки', module: 'specs' });
  }
  if (/перегруз|прораб|команд|загруз|сотрудник/.test(q)) {
    actions.push({ label: 'Команда и загрузка', module: 'team' });
  }
  if (/риск|матриц/.test(q)) {
    actions.push({ label: 'Риски (5×5)', module: 'risks' });
  }
  if (/новый проект|добавить проект|создать проект|загруз|черновик/.test(q)) {
    actions.push({ label: 'Загрузка данных', module: 'intake' });
    actions.push({ label: 'Все проекты', module: 'portfolio' });
  }

  const matched = findMatchingTasks(question, ctx.tasks);
  if (matched.length > 0) {
    actions.unshift({
      label: `Открыть в Ганте: ${matched[0].path}`,
      module: 'gantt',
      taskUid: matched[0].uid,
    });
  }

  return filterAllowedActions(actions, ctx.allowedModules).slice(0, 3);
}

export function answerWithLocalProjectData(
  question: string,
  ctx: LocalAiContext
): LocalAiResponse {
  const q = question.trim().toLowerCase();
  const indices = buildIndices(ctx.tasks);
  const leaves = ctx.tasks.filter((t) => !t.summary);
  const teamMap = new Map(ctx.team.map((m) => [m.id, m]));
  const contractorMap = new Map(ctx.contractors.map((c) => [c.id, c]));

  // 1. Ситуационные сценарии ("срыв поставки", "перегруз прораба", "сдвиг критической работы")
  if (/срыв\s+поставк|задержк\w*\s+поставк|нет\s+материал/.test(q)) {
    const lagging = [...ctx.specs]
      .filter((sp) => sp.plannedVolume > 0 && sp.completedVolume < sp.plannedVolume)
      .sort(
        (a, b) =>
          a.completedVolume / Math.max(1, a.plannedVolume) -
          b.completedVolume / Math.max(1, b.plannedVolume)
      );
    const surplus = ctx.specs.find((sp) => sp.completedVolume > 0);
    const supplyRisk = ctx.risks.find((r) => /постав|оборудован|шпунт|мрт/i.test(r.title));
    const topLag = lagging[0];

    const answer = [
      `План при срыве поставки (${ctx.specs.length} поз. спецификации, ${ctx.deliveries.length} записей в журнале):`,
      topLag
        ? `• Узкое место: «${topLag.materialName}» (${topLag.completedVolume}/${topLag.plannedVolume} ${topLag.unit}) для работы «${topLag.workName}».`
        : '• Проверьте остатки на площадке и график завоза по критичным работам.',
      surplus
        ? `• Действие 1: перебросить резерв из блока «${surplus.materialName}» (${surplus.completedVolume} ${surplus.unit}); Действие 2: сдвинуть некритичный монтаж и зафиксировать слот.`
        : '• Действие 1: перенести старт некритичных захваток (Fast Tracking); Действие 2: открыть замену поставщика.',
      supplyRisk
        ? `• Профильный риск ${supplyRisk.id}: ${supplyRisk.title} (${supplyRisk.probability}×${supplyRisk.impact}=${supplyRisk.probability * supplyRisk.impact}).`
        : '• Внесите факт поступления через Стройспецифику — % готовности работы обновится автоматически.',
    ].join('\n');

    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Стройспецифика и поставки', module: 'specs' },
          { label: 'Риски (5×5)', module: 'risks', riskId: supplyRisk?.id },
        ],
        ctx.allowedModules
      ),
    };
  }

  if (/сдвиг\s+критическ|сдвинулась\s+критическ|что\s+если\s+сдвин/.test(q)) {
    const critTasks = leaves.filter((t) => indices.cpmCriticalUids.has(t.uid) || t.critical);
    const burning = critTasks
      .filter((t) => t.finish < REPORT_DATE && t.progress < 100)
      .sort((a, b) => b.budget - a.budget);
    const sample = burning[0] || critTasks[0];

    const answer = [
      `План при сдвиге критической работы (${critTasks.length} работ на критической цепи до ${formatDateRu(ctx.meta.periodFinish)}):`,
      sample
        ? `• Проблемная точка: ${sample.path} «${sample.name}» (план ок. ${formatDateRu(sample.finish)}, готовность ${sample.progress}%).`
        : '• Задержка критической работы на 1 день переносит ввод всего объекта на 1 день.',
      '• 1) Crashing: усилить звено специалистами с загрузкой <50%; 2) Fast Tracking: перевести связь FS в SS с лагом; 3) Дробление на 2 захватки в кнопке «Что делать».',
      `• Конфликтов связей в графике: ${ctx.conflicts.length} — проверьте автовыравнивание на Ганте.`,
    ].join('\n');

    return {
      answer,
      actions: filterAllowedActions(
        [
          {
            label: 'Крит. путь в Ганте',
            module: 'gantt',
            onlyCritical: true,
            taskUid: sample?.uid,
          },
          { label: 'Просроченные в Задачнике', module: 'tasks', taskFilter: 'overdue' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 2. Критический путь ("что на критическом пути", "длина цепочки", "запас", "что горит")
  if (/критическ|крит\.\s*пут|резерв\s+времени|запас\s+времени/.test(q)) {
    const critLeaves = leaves.filter((t) => indices.cpmCriticalUids.has(t.uid) || t.critical);
    const critSumBudget = critLeaves.reduce((s, t) => s + t.budget, 0);
    const critWeightedDone = critLeaves.reduce(
      (s, t) => s + (t.budget > 0 ? t.budget * (t.progress / 100) : t.progress),
      0
    );
    const critWeightedDenom = critLeaves.reduce((s, t) => s + (t.budget > 0 ? t.budget : 100), 0);
    const critPct =
      critWeightedDenom > 0
        ? ((critWeightedDone / critWeightedDenom) * 100).toFixed(1).replace('.', ',')
        : '0,0';

    let minStart = ctx.meta.periodStart;
    let maxFinish = ctx.meta.periodFinish;
    if (critLeaves.length > 0) {
      minStart = critLeaves.reduce((m, t) => (t.start < m ? t.start : m), critLeaves[0].start);
      maxFinish = critLeaves.reduce((m, t) => (t.finish > m ? t.finish : m), critLeaves[0].finish);
    }
    const chainDays = Math.max(1, diffDaysIso(minStart, maxFinish) + 1);
    const burning = critLeaves
      .filter((t) => t.finish < REPORT_DATE && t.progress < 100)
      .sort((a, b) => diffDaysIso(a.finish, REPORT_DATE) - diffDaysIso(b.finish, REPORT_DATE))
      .reverse();

    const hotLine =
      burning.length > 0
        ? `• Что горит (${burning.length} просроч.): ${burning
            .slice(0, 2)
            .map((t) => `${t.path} «${t.name}» (+${diffDaysIso(t.finish, REPORT_DATE)} дн.)`)
            .join('; ')}.`
        : '• На критическом пути просроченных задач на срез нет.';

    const answer = [
      `Критический путь: ${formatNumberRu(critLeaves.length)} работ, длина цепи ${formatNumberRu(chainDays)} дн. (${formatDateRu(minStart)} — ${formatDateRu(maxFinish)}).`,
      `• Резерв времени на цепи: 0 дн. · Прогресс критического пути: ${critPct}% (объём ${moneyText(critSumBudget, ctx.hidePrices)}).`,
      hotLine,
      'Откройте Гант с фильтром «Только крит.», чтобы видеть всю красную цепочку.',
    ].join('\n');

    return {
      answer,
      actions: filterAllowedActions(
        [
          {
            label: 'Открыть крит. путь в Ганте',
            module: 'gantt',
            onlyCritical: true,
            taskUid: burning[0]?.uid ?? critLeaves[0]?.uid,
          },
          { label: 'Просроченные в Задачнике', module: 'tasks', taskFilter: 'overdue' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 3. Инструкции "как пользоваться" (создать проект, внести объём, добавить связь, ввести выполнение)
  if (
    /как\s+(добавить|создать|завести)\s+нов\w*\s+проект|новый\s+проект|мастер\s+создан/.test(q)
  ) {
    const answer = [
      'Создание нового проекта (4 шага по ролям):',
      '1. РП или Администратор нажимает «Новый проект» и задаёт параметры объекта, сроки и бюджет.',
      '2. Проектное бюро в разделе «Загрузка данных» загружает Excel-график, ВОР или ИИ-каркас и проверяет связи.',
      '3. Менеджер и РП корректируют сроки и утверждают проект в портфель.',
    ].join('\n');
    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Загрузка данных', module: 'intake' },
          { label: 'Все проекты', module: 'portfolio' },
        ],
        ctx.allowedModules
      ),
    };
  }

  if (/как\s+(внести|добавить|учесть)\s+(объ[её]м|поставк|материал)|как\s+работать\s+со\s+стройспец/.test(q)) {
    const answer = [
      'Как внести физический объём или поставку материалов:',
      '1. Откройте раздел «Стройспецифика» и выберите позицию материала или нажмите «+ Добавить поставку».',
      '2. Укажите дату из календаря, количество (м³, т, м²) и привязанную работу графика.',
      '3. Процент готовности задачи, сумма факта ₽ в Финансах и Накопительной пересчитаются автоматически.',
    ].join('\n');
    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Открыть Стройспецифику', module: 'specs' },
          { label: 'Диаграмма Ганта', module: 'gantt' },
        ],
        ctx.allowedModules
      ),
    };
  }

  if (/как\s+(добавить|создать|поставить|настроить)\s+связ|связ\w*\s+fs|связ\w*\s+ss/.test(q)) {
    const answer = [
      'Как добавить технологическую связь (FS / SS) между работами:',
      '1. В «Диаграмме Ганта» наведите на правый или левый край полоски работы-предшественника.',
      '2. Протяните линию к полоске следующей работы: от конца — связь Окончание→Начало (FS), от старта — Начало→Начало (SS).',
      '3. Также связи можно добавлять и удалять в карточке задачи (клик по названию работы) или в столбце «Предшественники».',
    ].join('\n');
    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Открыть Диаграмму Ганта', module: 'gantt' },
          { label: 'Задачник (WBS)', module: 'tasks' },
        ],
        ctx.allowedModules
      ),
    };
  }

  if (/как\s+(ввести|отметить|закрыть)\s+(выполнени|факт|прогресс|процент)/.test(q)) {
    const answer = [
      'Как ввести выполнение за месяц или прогресс работ:',
      '• Для Сметчика: в «Накопительной ведомости» выберите месяц и введите сумму ₽ или объём в ячейку месяца.',
      '• Для Менеджера/РП: в «Ганте» или «Задачнике» кликните на % готовности (ползунок 0–100% или кнопки 25/50/75/100%).',
      'Изменение % в графике само пересчитает прирост в привязанных строках накопительной ведомости.',
    ].join('\n');
    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Накопительная ведомость', module: 'cumulative' },
          { label: 'Задачник (WBS)', module: 'tasks' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 4. Роли ("кто вводит факт", "что делает сметчик", "кто что делает")
  if (
    /кто\s+вводит|что\s+делает\s+(сметчик|директор|менеджер|рп|руководител|бюро|админ)|кто\s+что\s+дела|кто\s+утвержда|кто\s+редактир|роли|права\s+рол/.test(
      q
    )
  ) {
    if (/кто\s+вводит\s+факт/.test(q)) {
      return {
        answer: [
          'Кто вводит фактические данные в PMP ЕСУП:',
          '• Сметчик (и РП) — вводит денежный факт и КС-2/КС-3 за месяц в «Накопительной ведомости».',
          '• Менеджер (и РП) — вводит % выполнения работ в «Ганте»/«Задачнике» и факт поставок в «Стройспецифике».',
          '• Директор, Проектное бюро и Администратор факт исполнения не редактируют.',
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Накопительная ведомость', module: 'cumulative' },
            { label: 'Стройспецифика', module: 'specs' },
          ],
          ctx.allowedModules
        ),
      };
    }

    if (/сметчик/.test(q)) {
      return {
        answer: [
          'Роль «Сметчик» — главный рабочий стол «Накопительная ведомость»:',
          '• Видит: Накопительную ведомость, Финансы (CBS/EVM), Задачник и Гант (в режиме чтения).',
          '• Редактирует: вводит месячное выполнение в ₽ или физ. объёмах, привязывает позиции к работам WBS и ведёт статьи CBS.',
          '• График сроков и команда для сметчика заблокированы от случайного сдвига.',
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Накопительная ведомость', module: 'cumulative' },
            { label: 'Финансы', module: 'finances' },
          ],
          ctx.allowedModules
        ),
      };
    }

    if (/директор/.test(q)) {
      return {
        answer: [
          'Роль «Директор» — верхнеуровневый контроль портфеля без права правки:',
          '• Видит только «Дашборд директора», «Все проекты» и «Методологию».',
          '• Контролирует общую стоимость портфеля, факт освоения, остаток и проблемные работы по объектам.',
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Дашборд директора', module: 'director' },
            { label: 'Все проекты', module: 'portfolio' },
          ],
          ctx.allowedModules
        ),
      };
    }

    if (/бюро/.test(q)) {
      return {
        answer: [
          'Роль «Проектное бюро» — подготовка исходных данных новых объектов:',
          '• Главный экран «Загрузка данных»: импорт графиков/смет Excel, ИИ-каркас, проверка предупреждений и черновики.',
          '• После передачи черновика в портфель график, финансы, риски и команда скрыты.',
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Загрузка данных', module: 'intake' },
            { label: 'Все проекты', module: 'portfolio' },
          ],
          ctx.allowedModules
        ),
      };
    }

    if (/менеджер/.test(q)) {
      return {
        answer: [
          'Роль «Менеджер проекта» — оперативное управление стройкой:',
          '• Редактирует: Дашборд, Гант, Задачник, Команду, Подрядчиков, Стройспецифику и Риски.',
          '• Накопительную ведомость и Финансы просматривает без права менять денежные суммы.',
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Диаграмма Ганта', module: 'gantt' },
            { label: 'Задачник (WBS)', module: 'tasks' },
          ],
          ctx.allowedModules
        ),
      };
    }

    return {
      answer: [
        'Распределение ролей в PMP ЕСУП:',
        '• Директор — портфель и укрупнённые цифры без правок; РП — полный доступ и утверждение.',
        '• Менеджер — Гант, Задачник, команда, объёмы и риски; Сметчик — Накопительная и Финансы.',
        '• Проектное бюро — «Загрузка данных» и черновики; Администратор — пользователи и справочники.',
      ].join('\n'),
      actions: filterAllowedActions(
        [
          { label: 'Команда проекта', module: 'team' },
          { label: 'Методология', module: 'methodology' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 5. Команда ("кто перегружен", "перегруз прораба", "кто свободен", конкретный человек)
  const matchedMember = findMatchingTeamMember(question, ctx.team);
  if (
    /перегруж|перегруз|кто\s+свобод|свободн\w*\s+(ир|спец|прораб|сотруд)|загрузк|команд|кто\s+может\s+взять/.test(
      q
    ) ||
    (matchedMember && !/риск/.test(q))
  ) {
    if (matchedMember && !/перегруж|свобод/.test(q)) {
      const mTasks = leaves.filter((t) => t.responsibleId === matchedMember.id);
      const mOverdue = mTasks.filter((t) => t.finish < REPORT_DATE && t.progress < 100);
      return {
        answer: [
          `Специалист ${matchedMember.name} (${matchedMember.role}):`,
          `• Текущая загрузка: ${matchedMember.loadPercent}% ${matchedMember.loadPercent >= 90 ? '(критический перегруз ≥90%)' : matchedMember.loadPercent < 50 ? '(есть свободный резерв)' : '(в норме)'}.`,
          `• Закреплено работ: ${mTasks.length} · Просроченных: ${mOverdue.length}.`,
          'Нажмите кнопку ниже, чтобы перераспределить задачи в карточке сотрудника.',
        ].join('\n'),
        actions: filterAllowedActions(
          [{ label: `Открыть карточку: ${matchedMember.name.split(' ')[0]}`, module: 'team', personId: matchedMember.id }],
          ctx.allowedModules
        ),
      };
    }

    const overloaded = [...ctx.team]
      .filter((m) => m.loadPercent >= 85)
      .sort((a, b) => b.loadPercent - a.loadPercent);
    const free = [...ctx.team]
      .filter((m) => m.loadPercent < 50)
      .sort((a, b) => a.loadPercent - b.loadPercent);

    const overList = overloaded
      .slice(0, 3)
      .map((m) => {
        const ov = leaves.filter(
          (t) => t.responsibleId === m.id && t.finish < REPORT_DATE && t.progress < 100
        ).length;
        return `${m.name} (${m.loadPercent}%, просроч. ${ov})`;
      })
      .join('; ');
    const freeList = free
      .slice(0, 3)
      .map((m) => `${m.name} (${m.loadPercent}%)`)
      .join('; ');

    const answer = [
      `Загрузка команды (${overloaded.length} с перегрузом ≥85%, ${free.length} свободных <50%):`,
      overloaded.length > 0
        ? `• Перегружены: ${overList}.`
        : '• Специалистов с перегрузом ≥85% на срез нет.',
      free.length > 0
        ? `• Свободный резерв (<50%): ${freeList}.`
        : '• Свободных <50% сейчас нет — сдвиньте некритичные параллельные задачи на +14 дн.',
      'Откройте карточку сотрудника в Команде или нажмите «Что делать» у просроченной работы.',
    ].join('\n');

    const firstTarget = /свобод/.test(q) ? free[0] || overloaded[0] : overloaded[0] || free[0];
    return {
      answer,
      actions: filterAllowedActions(
        [
          firstTarget
            ? {
                label: `Карточка: ${firstTarget.name.split(' ').slice(0, 2).join(' ')}`,
                module: 'team',
                personId: firstTarget.id,
              }
            : { label: 'Открыть Команду', module: 'team' },
          { label: 'Вся команда', module: 'team' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 6. Риски (топ, красные, по владельцу)
  if (/риск|матриц|красн\w*\s+зон/.test(q)) {
    const ownerMatch = findMatchingTeamMember(question, ctx.team);
    const sorted = [...ctx.risks].sort(
      (a, b) => b.probability * b.impact - a.probability * a.impact
    );
    const targetList = ownerMatch
      ? sorted.filter((r) => r.ownerId === ownerMatch.id)
      : sorted.filter((r) => r.probability * r.impact >= 15);
    const display = (targetList.length > 0 ? targetList : sorted).slice(0, 3);
    const redCount = sorted.filter(
      (r) => r.probability * r.impact >= 15 && r.status !== 'Минимизирован'
    ).length;

    const lines = display.map((r) => {
      const owner = teamMap.get(r.ownerId)?.name || 'РП';
      return `• ${r.id} (${r.probability}×${r.impact}=${r.probability * r.impact}, ${owner}): ${r.title}`;
    });

    const answer = [
      ownerMatch
        ? `Риски владельца ${ownerMatch.name} (найдено ${targetList.length} из ${ctx.risks.length}):`
        : `Реестр рисков: ${redCount} активных красных (≥15 баллов) из ${ctx.risks.length}:`,
      ...(lines.length > 0 ? lines : ['• По выбранному фильтру рисков не найдено.']),
    ].join('\n');

    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Открыть матрицу рисков 5×5', module: 'risks', riskId: display[0]?.id },
          { label: 'Оценка проекта', module: 'assessment' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 7. Просрочки ("что просрочено", "виновники", "дни отставания")
  if (/просроч|отставан|виновник|опаздыва/.test(q)) {
    const overdue = leaves
      .filter((t) => t.finish < REPORT_DATE && t.progress < 100)
      .sort((a, b) => {
        const aDays = diffDaysIso(a.finish, REPORT_DATE);
        const bDays = diffDaysIso(b.finish, REPORT_DATE);
        return bDays - aDays || b.budget - a.budget;
      });
    const top = overdue.slice(0, 3);
    const sumRisk = overdue.reduce((s, t) => s + t.budget, 0);

    if (overdue.length === 0) {
      return {
        answer: `На срез ${formatDateRu(REPORT_DATE)} просроченных работ по объекту «${ctx.meta.projectName}» нет.`,
        actions: filterAllowedActions(
          [{ label: 'Диаграмма Ганта', module: 'gantt' }],
          ctx.allowedModules
        ),
      };
    }

    const lines = top.map((t) => {
      const late = Math.max(1, diffDaysIso(t.finish, REPORT_DATE));
      const resp = teamMap.get(t.responsibleId)?.name || 'не назначен';
      const contr = contractorMap.get(t.contractorId)?.name || 'Генподрядчик';
      return `• ${t.path} «${t.name}» (+${late} дн., ${t.progress}%) — отв. ${resp} / ${contr}`;
    });

    const answer = [
      `Просрочено на ${formatDateRu(REPORT_DATE)}: ${formatNumberRu(overdue.length)} работ на сумму ${moneyText(sumRisk, ctx.hidePrices)}:`,
      ...lines,
    ].join('\n');

    return {
      answer,
      actions: filterAllowedActions(
        [
          { label: 'Открыть просроченные в Задачнике', module: 'tasks', taskFilter: 'overdue' },
          { label: `В Ганте: ${top[0].path}`, module: 'gantt', taskUid: top[0].uid },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 8. Деньги: по разделу накопительной, по подрядчику, по позиции CBS или по проекту
  const matchedSection = SECTION_KEYWORDS.find((s) => s.patterns.some((re) => re.test(q)));
  const matchedContractor = findMatchingContractor(question, ctx.contractors);
  const cbsCodeMatch = question.match(/(CBS-\d+(?:\.\d+)?|Гл\.\d+-[А-ЯA-Z0-9]+)/i);
  const isMoneyIntent =
    Boolean(matchedSection) ||
    Boolean(cbsCodeMatch) ||
    (Boolean(matchedContractor) && /потрач|денег|бюджет|сумм|факт|освоен|сколько|подряд/i.test(q)) ||
    /сколько\s+(денег\s+)?потрач|остал\w*\s+денег|освоен|финанс|бюджет|стоимост|накопительн|подрядчик|cbs|evm|spi|cpi/.test(
      q
    );

  if (isMoneyIntent) {
    // 8a. По позиции CBS
    if (cbsCodeMatch) {
      const codeUpper = cbsCodeMatch[1].toUpperCase();
      const cumItem = ctx.cumulativeItems.find((it) => it.cbsCode.toUpperCase() === codeUpper);
      if (cumItem) {
        const m = computeCumulativeRowMetrics(cumItem, indices.taskMap, indices.childrenMap);
        const pct =
          cumItem.costNoVat > 0
            ? ((m.effectiveCumulativeFact / cumItem.costNoVat) * 100).toFixed(1).replace('.', ',')
            : '0,0';
        return {
          answer: [
            `Позиция ${cumItem.cbsCode} «${cumItem.name}» (раздел ${cumItem.sectionTitle}):`,
            `• План без НДС: ${moneyText(cumItem.costNoVat, ctx.hidePrices)} · Освоено: ${moneyText(m.effectiveCumulativeFact, ctx.hidePrices)} (${pct}%).`,
            `• Остаток: ${moneyText(m.remainingRub, ctx.hidePrices)} · Привязано работ WBS: ${cumItem.linkedTaskUids.length}.`,
          ].join('\n'),
          actions: filterAllowedActions(
            [
              { label: 'Открыть в Накопительной', module: 'cumulative' },
              cumItem.linkedTaskUids[0]
                ? {
                    label: 'Связанная работа в Ганте',
                    module: 'gantt',
                    taskUid: cumItem.linkedTaskUids[0],
                  }
                : { label: 'Финансы (CBS)', module: 'finances' },
            ],
            ctx.allowedModules
          ),
        };
      }

      const estLine = ctx.estimateLines.find((l) => l.code.toUpperCase().includes(codeUpper));
      if (estLine) {
        const lineTasks = leaves.filter((t) => t.estimateLineId === estLine.id);
        const plan = lineTasks.reduce((s, t) => s + t.budget, 0);
        const fact = lineTasks.reduce((s, t) => s + t.fact, 0);
        const pct = plan > 0 ? ((fact / plan) * 100).toFixed(1).replace('.', ',') : '0,0';
        return {
          answer: [
            `Статья CBS ${estLine.code} «${estLine.name}» (${lineTasks.length} работ):`,
            `• План: ${moneyText(plan, ctx.hidePrices)} · Факт: ${moneyText(fact, ctx.hidePrices)} (${pct}%).`,
            `• Остаток: ${moneyText(Math.max(0, plan - fact), ctx.hidePrices)}.`,
          ].join('\n'),
          actions: filterAllowedActions(
            [
              { label: 'Открыть Финансы (CBS)', module: 'finances' },
              { label: 'Накопительная ведомость', module: 'cumulative' },
            ],
            ctx.allowedModules
          ),
        };
      }
    }

    // 8b. По подрядчику
    if (matchedContractor) {
      const cTasks = leaves.filter((t) => t.contractorId === matchedContractor.id);
      const plan = cTasks.reduce((s, t) => s + t.budget, 0);
      const fact = cTasks.reduce((s, t) => s + t.fact, 0);
      const ov = cTasks.filter((t) => t.finish < REPORT_DATE && t.progress < 100).length;
      const pct = plan > 0 ? ((fact / plan) * 100).toFixed(1).replace('.', ',') : '0,0';
      return {
        answer: [
          `Подрядчик ${matchedContractor.name} (${matchedContractor.role}):`,
          `• Объём договора по графику: ${moneyText(plan, ctx.hidePrices)} (${cTasks.length} работ).`,
          `• Освоено (факт): ${moneyText(fact, ctx.hidePrices)} (${pct}%) · Остаток: ${moneyText(Math.max(0, plan - fact), ctx.hidePrices)} · Просрочено: ${ov}.`,
        ].join('\n'),
        actions: filterAllowedActions(
          [
            { label: 'Открыть Подрядчиков', module: 'contractors' },
            { label: 'Накопительная ведомость', module: 'cumulative' },
          ],
          ctx.allowedModules
        ),
      };
    }

    // 8c. По разделу накопительной (ПИР, Подготовительные, Главный корпус, ПАК, Наружные сети, Благоустройство)
    if (matchedSection && ctx.cumulativeItems.length > 0) {
      const secItems = ctx.cumulativeItems.filter((it) => it.sectionId === matchedSection.id);
      let planNoVat = 0;
      let cumFact = 0;
      let monthFact = 0;
      for (const it of secItems) {
        const m = computeCumulativeRowMetrics(it, indices.taskMap, indices.childrenMap);
        planNoVat += it.costNoVat;
        cumFact += m.effectiveCumulativeFact;
        monthFact += Number(it.monthlyFacts?.[ctx.selectedMonth]) || 0;
      }
      const rem = Math.max(0, planNoVat - cumFact);
      const pct =
        planNoVat > 0 ? ((cumFact / planNoVat) * 100).toFixed(1).replace('.', ',') : '0,0';

      if (secItems.length > 0) {
        return {
          answer: [
            `Раздел «${matchedSection.title}» (${secItems.length} поз. накопительной ведомости):`,
            `• План без НДС: ${moneyText(planNoVat, ctx.hidePrices)} · Освоено накопительно: ${moneyText(cumFact, ctx.hidePrices)} (${pct}%).`,
            `• За месяц (${ctx.selectedMonth}): ${moneyText(monthFact, ctx.hidePrices)} · Остаток: ${moneyText(rem, ctx.hidePrices)}.`,
            'Данные напрямую увязаны с работами графика (WBS) и разделом Финансы.',
          ].join('\n'),
          actions: filterAllowedActions(
            [
              { label: 'Открыть Накопительную', module: 'cumulative' },
              { label: 'Открыть Финансы', module: 'finances' },
            ],
            ctx.allowedModules
          ),
        };
      }
    }

    // 8d. Общая сводка по деньгам проекта
    let cumPlan = 0;
    let cumFact = 0;
    let cumMonth = 0;
    for (const it of ctx.cumulativeItems) {
      const m = computeCumulativeRowMetrics(it, indices.taskMap, indices.childrenMap);
      cumPlan += it.costNoVat;
      cumFact += m.effectiveCumulativeFact;
      cumMonth += Number(it.monthlyFacts?.[ctx.selectedMonth]) || 0;
    }
    const schedPlan = leaves.reduce((s, t) => s + t.budget, 0);
    const schedFact = leaves.reduce((s, t) => s + t.fact, 0);
    const basePlan = cumPlan > 0 ? cumPlan : schedPlan;
    const baseFact = cumPlan > 0 ? cumFact : schedFact;
    const pct = basePlan > 0 ? ((baseFact / basePlan) * 100).toFixed(1).replace('.', ',') : '0,0';

    return {
      answer: [
        `Финансы объекта «${ctx.meta.projectName}» на срез ${formatDateRu(REPORT_DATE)}:`,
        `• План: ${moneyText(basePlan, ctx.hidePrices)} · Потрачено (факт): ${moneyText(baseFact, ctx.hidePrices)} (${pct}%).`,
        `• Остаток: ${moneyText(Math.max(0, basePlan - baseFact), ctx.hidePrices)} · За месяц (${ctx.selectedMonth}): ${moneyText(cumMonth, ctx.hidePrices)}.`,
        'Можно уточнить по разделу («на ПИР», «на ПАК»), подрядчику или коду CBS.',
      ].join('\n'),
      actions: filterAllowedActions(
        [
          { label: 'Накопительная ведомость', module: 'cumulative' },
          { label: 'Финансы (CBS/EVM)', module: 'finances' },
        ],
        ctx.allowedModules
      ),
    };
  }

  // 9. Поиск конкретной работы по названию / WBS ("где какая работа", сроки, %, ответственный)
  const matchedTasks = findMatchingTasks(question, ctx.tasks);
  if (matchedTasks.length > 0) {
    const primary = matchedTasks[0];
    const trail = getTaskHierarchyTrail(primary, indices.taskMap).pathLabel || 'Корневой раздел';
    const resp = teamMap.get(primary.responsibleId)?.name || 'не назначен';
    const contr = contractorMap.get(primary.contractorId)?.name || 'Генподрядчик';

    const lines = [
      `Работа ${primary.path} «${primary.name}» (совпадений: ${matchedTasks.length}):`,
      `• Блок: ${trail}`,
      `• Сроки: ${formatDateRu(primary.start)} — ${formatDateRu(primary.finish)} · Выполнено: ${primary.progress}% · Цена: ${moneyText(primary.budget, ctx.hidePrices)}`,
      `• Ответственный: ${resp} · Подрядчик: ${contr}`,
    ];
    if (matchedTasks.length > 1) {
      lines.push(
        `• Похожие: ${matchedTasks
          .slice(1)
          .map((t) => `${t.path} «${t.name}» (${t.progress}%)`)
          .join('; ')}`
      );
    }

    return {
      answer: lines.join('\n'),
      actions: filterAllowedActions(
        [
          { label: `Открыть в Ганте: ${primary.path}`, module: 'gantt', taskUid: primary.uid },
          { label: 'Задачник (WBS)', module: 'tasks' },
        ],
        ctx.allowedModules
      ),
    };
  }

  if (/^(где|найти|покажи)\b/i.test(q) || /где\s+работ|какая\s+работ/.test(q)) {
    return {
      answer: [
        'Уточните название работы или код WBS — например: «где монолит», «где котлован», «где кровля» или «1.1.4.2».',
        'Я сразу покажу родительский блок, сроки, процент готовности и ответственного со ссылкой в Гант.',
      ].join('\n'),
      actions: filterAllowedActions(
        [
          { label: 'Открыть Задачник (WBS)', module: 'tasks' },
          { label: 'Диаграмма Ганта', module: 'gantt' },
        ],
        ctx.allowedModules
      ),
      suggestedChips: [
        'Где сейчас работы по монолиту?',
        'Что просрочено?',
        'Что на критическом пути?',
      ],
    };
  }

  // 10. Вопрос НЕ распознан ("абракадабра" и т.п.) -> честно сообщаем + 3 ближайших чипа
  return {
    answer: [
      'Точного сценария по этому вопросу нет — я отвечаю по живым данным графика, накопительной, команды и рисков.',
      'Спросите про деньги («сколько потрачено на ПИР»), работы («где монолит»), критический путь, просрочки, роли или выберите один из сценариев ниже.',
    ].join('\n'),
    actions: filterAllowedActions(
      [
        { label: 'Дашборд', module: 'dashboard' },
        { label: 'Диаграмма Ганта', module: 'gantt' },
      ],
      ctx.allowedModules
    ),
    suggestedChips: [
      'Сколько денег потрачено на ПИР?',
      'Что на критическом пути?',
      'Кто перегружен?',
    ],
  };
}
