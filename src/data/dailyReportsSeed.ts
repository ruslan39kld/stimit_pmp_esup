import type {
  ConstructionSpecItem,
  Contractor,
  DailyReportDraft,
  DailyReportWorkRow,
  DailySiteReport,
  Task,
} from '../types/project';
import { REPORT_DATE } from '../utils/projectEngine';

export const DEFAULT_FOREMAN_SITES: string[] = [
  'Главный корпус — участок СМР №1',
  'Нулевой цикл и котлован',
  'ПАК и подземный паркинг',
  'Наружные сети и благоустройство',
];

function getBlockLabelFromTask(task: Task, taskMap: Map<number, Task>): string {
  const names: string[] = [];
  let curPid = task.pid;
  let guard = 0;
  while (curPid !== null && guard < 12) {
    const p = taskMap.get(curPid);
    if (!p) break;
    if (p.level >= 2) names.unshift(p.name);
    curPid = p.pid;
    guard++;
  }
  return names.slice(0, 2).join(' · ') || 'Главный корпус';
}

export function buildWorkRowFromTask(
  task: Task,
  taskMap: Map<number, Task>,
  specs: ConstructionSpecItem[]
): DailyReportWorkRow {
  const matchedSpec = specs.find((sp) => sp.linkedTaskUid === task.uid);
  const totalVolume = matchedSpec ? matchedSpec.plannedVolume : 100;
  const completedBefore = matchedSpec
    ? matchedSpec.completedVolume
    : Math.round((totalVolume * Math.max(0, Math.min(100, task.progress))) / 100);
  const unit = matchedSpec ? matchedSpec.unit : '%';

  return {
    id: `row-${task.uid}`,
    taskUid: task.uid,
    specId: matchedSpec?.id,
    blockName: getBlockLabelFromTask(task, taskMap),
    workName: `${task.path} ${task.name}`,
    unit,
    totalVolume,
    completedBefore,
    dailyVolume: 0,
  };
}

export function buildDefaultDailyDraft(
  tasks: Task[],
  specs: ConstructionSpecItem[],
  contractors: Contractor[]
): DailyReportDraft {
  const taskMap = new Map(tasks.map((t) => [t.uid, t]));
  const preferredUids = [777, 778, 688, 703, 837];
  const works: DailyReportWorkRow[] = [];

  for (const uid of preferredUids) {
    const t = taskMap.get(uid);
    if (t && !t.summary) {
      works.push(buildWorkRowFromTask(t, taskMap, specs));
    }
  }

  if (works.length === 0) {
    const fallbackLeaves = tasks.filter((t) => !t.summary && !t.milestone).slice(0, 5);
    for (const t of fallbackLeaves) {
      works.push(buildWorkRowFromTask(t, taskMap, specs));
    }
  }

  const defaultSubs = contractors
    .filter((c) => ['mon', 'geo', 'klad'].includes(c.id))
    .map((c) => c.name);
  if (defaultSubs.length === 0 && contractors.length > 0) {
    defaultSubs.push(contractors[0].name);
  }

  return {
    date: REPORT_DATE,
    siteName: DEFAULT_FOREMAN_SITES[0],
    weather: {
      tempDay: -3,
      tempNight: -8,
      precipitation: 'Небольшой снег',
    },
    headcount: {
      itr: 4,
      workers: 38,
      drivers: 7,
      shifts: 2,
    },
    equipment: [
      { id: 'eq-1', name: 'Башенный кран КБ-408 (уч. 1)', count: 2 },
      { id: 'eq-2', name: 'Автобетононасос АБН-37', count: 1 },
      { id: 'eq-3', name: 'Экскаватор гусеничный ЕК-18', count: 2 },
    ],
    subcontractors: defaultSubs,
    works,
    comment: '',
  };
}

export const DEFAULT_RESIDENTIAL_SITES: string[] = [
  'Корпус №1–2 — участок СМР №1',
  'Нулевой цикл и котлован',
  'Корпус №3 и подземный паркинг',
  'Наружные сети и благоустройство',
];

export function buildInitialDailyReports(
  tasks: Task[],
  specs: ConstructionSpecItem[],
  dateShiftDays = 0,
  isResidential = false
): DailySiteReport[] {
  if (tasks.length < 20) return [];
  const taskMap = new Map(tasks.map((t) => [t.uid, t]));
  const sites = isResidential ? DEFAULT_RESIDENTIAL_SITES : DEFAULT_FOREMAN_SITES;

  const rowFor = (
    uid: number,
    fallbackName: string,
    unit: string,
    totalVolume: number,
    completedBefore: number,
    dailyVolume: number,
    specId?: string
  ): DailyReportWorkRow => {
    const t = taskMap.get(uid);
    const sp = specs.find((s) => s.id === specId || s.linkedTaskUid === uid);
    return {
      id: `seed-row-${uid}-${dailyVolume}`,
      taskUid: uid,
      specId: sp?.id ?? specId,
      blockName: t ? getBlockLabelFromTask(t, taskMap) : sites[0],
      workName: t ? `${t.path} ${t.name}` : fallbackName,
      unit: sp?.unit ?? unit,
      totalVolume: sp?.plannedVolume ?? totalVolume,
      completedBefore,
      dailyVolume,
    };
  };

  // Keep seed daily reports strictly <= REPORT_DATE (2025-01-21);
  // secondary projects get slightly older dates so realistic silent intervals (> 3 days) appear.
  const d1 = dateShiftDays === 0 ? '2025-01-17' : '2025-01-14';
  const d2 = dateShiftDays === 0 ? '2025-01-19' : '2025-01-16';
  const d3 = dateShiftDays === 0 ? '2025-01-20' : '2025-01-18';

  return [
    {
      id: `rep-seed-${isResidential ? 'res-' : ''}03`,
      date: d3,
      siteName: sites[0],
      foremanId: isResidential ? 'f3' : 'u-foreman',
      foremanName: isResidential ? 'Соловьёв Дмитрий Олегович' : 'Комаров Илья Фёдорович',
      weather: {
        tempDay: -4,
        tempNight: -9,
        precipitation: 'Без осадков',
      },
      headcount: { itr: 4, workers: 42, drivers: 6, shifts: 2 },
      equipment: [
        { id: 'eq-s3-1', name: 'Башенный кран КБ-408', count: 2 },
        { id: 'eq-s3-2', name: 'Погрузчик телескопический', count: 1 },
      ],
      subcontractors: ['ООО «БетонФорм-Плюс» (демо)', 'ООО «СтенаБлок-Демо»'],
      works: [
        rowFor(
          777,
          '1.1.4.2.5.8.3.1.1 Вертикальные конструкции',
          'м³',
          5400,
          2980,
          260,
          'spec-4'
        ),
        rowFor(
          837,
          '1.1.4.2.6.1 Наружная кладка',
          'м³',
          9800,
          0,
          0,
          'spec-6'
        ),
      ],
      comment:
        'Забетонированы колонны осей В–Г (260 м³), принят газобетон D500 для подготовки фронта кладки 1-го этажа.',
      submittedAt: `${d3}T${isResidential ? '18:40:00' : '19:15:00'}`,
    },
    {
      id: `rep-seed-${isResidential ? 'res-' : ''}02`,
      date: d2,
      siteName: sites[0],
      foremanId: isResidential ? 'f3' : 'u-foreman',
      foremanName: isResidential ? 'Соловьёв Дмитрий Олегович' : 'Комаров Илья Фёдорович',
      weather: {
        tempDay: -5,
        tempNight: -10,
        precipitation: 'Небольшой снег',
      },
      headcount: { itr: 4, workers: 36, drivers: 8, shifts: 2 },
      equipment: [
        { id: 'eq-s2-1', name: 'Башенный кран КБ-408', count: 2 },
        { id: 'eq-s2-2', name: 'Автобетононасос АБН-37', count: 1 },
      ],
      subcontractors: ['ООО «БетонФорм-Плюс» (демо)'],
      works: [
        rowFor(
          777,
          '1.1.4.2.5.8.3.1.1 Вертикальные конструкции',
          'м³',
          5400,
          2690,
          290,
          'spec-4'
        ),
        rowFor(
          778,
          '1.1.4.2.5.8.3.1.2 Горизонтальные конструкции',
          'м³',
          6800,
          440,
          240,
          'spec-5'
        ),
      ],
      comment:
        'Ведётся прогрев бетона В30/В25, контроль температуры в теле конструкции без отклонений.',
      submittedAt: `${d2}T18:50:00`,
    },
    {
      id: `rep-seed-${isResidential ? 'res-' : ''}01`,
      date: d1,
      siteName: sites[1],
      foremanId: 'f2',
      foremanName: 'Зайцев Андрей Матвеевич',
      weather: {
        tempDay: -7,
        tempNight: -12,
        precipitation: 'Без осадков',
      },
      headcount: { itr: 3, workers: 24, drivers: 11, shifts: 2 },
      equipment: [
        { id: 'eq-s1-1', name: 'Экскаватор гусеничный ЕК-18', count: 2 },
        { id: 'eq-s1-2', name: 'Самосвал 20 т', count: 6 },
      ],
      subcontractors: ['ООО «ГеоКонтур-Демо»'],
      works: [
        rowFor(
          688,
          '1.1.4.2.3.1 Разработка и вывоз загрязненного грунта',
          '%',
          100,
          86,
          6
        ),
        rowFor(
          703,
          '1.1.4.2.5.7 Обратная засыпка котлована',
          '%',
          100,
          44,
          9
        ),
      ],
      comment:
        'Вывоз грунта по талонам на полигон выполнен по плану; послойное уплотнение пазух котлована виброкатком.',
      submittedAt: `${d1}T19:05:00`,
    },
  ];
}
