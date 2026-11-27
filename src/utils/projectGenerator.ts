import type {
  ConstructionSpecItem,
  CumulativeEstimateItem,
  CumulativeSectionId,
  EstimateLine,
  LinkType,
  ProjectObjectType,
  Task,
} from '../types/project';
import type { BoqColumnMapping } from './documentImport';
import { parseNumberFromCell } from './documentImport';
import {
  REPORT_DATE,
  addDaysIso,
  diffDaysIso,
  recalculateSummaries,
} from './projectEngine';

export interface ObjectGenerationParams {
  projectName: string;
  objectType: string;
  floors: number;
  areaSqm: number;
  periodStart: string;
  periodFinish: string;
  budget: number;
  description: string;
}

export const OBJECT_TYPE_OPTIONS: readonly ProjectObjectType[] = [
  'Медицина',
  'Жилищное строительство',
  'Производство',
  'Инфраструктура',
] as const;

export function normalizeProjectObjectType(
  raw?: string,
  fallbackName?: string
): ProjectObjectType {
  const txt = `${raw || ''} ${fallbackName || ''}`.toLowerCase();
  if (/мед|больниц|клиник|поликлиник|госпит/.test(txt)) return 'Медицина';
  if (/жил|мкд|кварт|жк\s/.test(txt)) return 'Жилищное строительство';
  if (/производ|склад|цех|завод|ангар/.test(txt)) return 'Производство';
  if (/инфрастр|дорог|мост|школ|детск|делов|бизнес|социальн/.test(txt)) {
    return 'Инфраструктура';
  }
  return 'Инфраструктура';
}

export interface MethodologyStageBlueprint {
  key:
    | 'prep'
    | 'pit'
    | 'monolith'
    | 'masonry'
    | 'roof'
    | 'engineering'
    | 'finishing'
    | 'landscaping';
  blockTitle: string;
  cbsChapter: string;
  cumSectionId: CumulativeSectionId;
  cumSectionTitle: string;
  contractorId: string;
  responsibleId: string;
  startPct: number; // 0..1 along total project duration
  endPct: number; // 0..1
  budgetWeight: number;
}

export const METHODOLOGY_STAGES: MethodologyStageBlueprint[] = [
  {
    key: 'prep',
    blockTitle: 'Подготовка площадки и ИРД',
    cbsChapter: 'Глава 1. Подготовка территории',
    cumSectionId: 'prep',
    cumSectionTitle: 'Подготовительные',
    contractorId: 'gen',
    responsibleId: 'pm',
    startPct: 0,
    endPct: 0.12,
    budgetWeight: 0.06,
  },
  {
    key: 'pit',
    blockTitle: 'Котлован и фундаменты',
    cbsChapter: 'Глава 2. Нулевой цикл',
    cumSectionId: 'main',
    cumSectionTitle: 'Основной конструктив',
    contractorId: 'geo',
    responsibleId: 'prorab1',
    startPct: 0.1,
    endPct: 0.28,
    budgetWeight: 0.14,
  },
  {
    key: 'monolith',
    blockTitle: 'Монолитный каркас и конструкции',
    cbsChapter: 'Глава 2. Несущий каркас (КЖ/КМ)',
    cumSectionId: 'main',
    cumSectionTitle: 'Основной конструктив',
    contractorId: 'monolit',
    responsibleId: 'prorab1',
    startPct: 0.25,
    endPct: 0.56,
    budgetWeight: 0.26,
  },
  {
    key: 'masonry',
    blockTitle: 'Кладка стен и перегородок',
    cbsChapter: 'Глава 2. Ограждающие конструкции',
    cumSectionId: 'main',
    cumSectionTitle: 'Основной конструктив',
    contractorId: 'gen',
    responsibleId: 'prorab2',
    startPct: 0.44,
    endPct: 0.68,
    budgetWeight: 0.1,
  },
  {
    key: 'roof',
    blockTitle: 'Кровля, окна и фасады',
    cbsChapter: 'Глава 2. Кровля и фасадные системы',
    cumSectionId: 'main',
    cumSectionTitle: 'Основной конструктив',
    contractorId: 'fasad',
    responsibleId: 'prorab2',
    startPct: 0.55,
    endPct: 0.78,
    budgetWeight: 0.13,
  },
  {
    key: 'engineering',
    blockTitle: 'Инженерные сети (ОВиК, ВК, ЭОМ, СС)',
    cbsChapter: 'Глава 3. Внутренняя и наружная инженерия',
    cumSectionId: 'networks',
    cumSectionTitle: 'Инженерные сети',
    contractorId: 'ing',
    responsibleId: 'ing1',
    startPct: 0.6,
    endPct: 0.88,
    budgetWeight: 0.17,
  },
  {
    key: 'finishing',
    blockTitle: 'Отделочные работы и двери',
    cbsChapter: 'Глава 4. Чистовая отделка',
    cumSectionId: 'main',
    cumSectionTitle: 'Основной конструктив',
    contractorId: 'otdelka',
    responsibleId: 'prorab2',
    startPct: 0.74,
    endPct: 0.94,
    budgetWeight: 0.09,
  },
  {
    key: 'landscaping',
    blockTitle: 'Благоустройство и ввод в эксплуатацию',
    cbsChapter: 'Глава 5. Благоустройство и ПНР',
    cumSectionId: 'blag',
    cumSectionTitle: 'Благоустройство',
    contractorId: 'gen',
    responsibleId: 'pm',
    startPct: 0.84,
    endPct: 1,
    budgetWeight: 0.05,
  },
];

export interface GeneratedProjectDraft {
  tasks: Task[];
  estimateLines: EstimateLine[];
  cumulativeItems: CumulativeEstimateItem[];
  specs: ConstructionSpecItem[];
  previewSummary: {
    blocksCount: number;
    leafTasksCount: number;
    linksCount: number;
    totalBudget: number;
    recognizedRows?: number;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function makeCumulativeItem(args: {
  id: string;
  sectionId: CumulativeSectionId;
  sectionTitle: string;
  cbsCode: string;
  name: string;
  unit: string;
  quantity: number;
  costNoVat: number;
  contractorId: string;
  linkedTaskUids: number[];
}): CumulativeEstimateItem {
  const safeQty = Math.max(1, Number(args.quantity.toFixed(2)));
  const costNoVat = Math.max(0, Math.round(args.costNoVat));
  const unitPriceNoVat = Math.round(costNoVat / safeQty);
  const vatAmount = Math.round(costNoVat * 0.2);
  return {
    id: args.id,
    sectionId: args.sectionId,
    sectionTitle: args.sectionTitle,
    cbsCode: args.cbsCode,
    name: args.name,
    unit: args.unit,
    quantity: safeQty,
    unitPriceNoVat,
    costNoVat,
    vatAmount,
    costWithVat: costNoVat + vatAmount,
    contractorId: args.contractorId,
    baseCumulativeFact: 0,
    monthlyFacts: {},
    linkedTaskUids: args.linkedTaskUids,
  };
}

interface SubWorkTemplate {
  name: string;
  unit: string;
  qty: number;
  weight: number;
  linkFromPrev?: LinkType;
}

export function generateAiScheduleFromObjectParams(
  params: ObjectGenerationParams
): GeneratedProjectDraft {
  const safeName = params.projectName.trim() || 'Новый объект строительства';
  const startIso = params.periodStart || REPORT_DATE;
  const finishIso =
    params.periodFinish && params.periodFinish > startIso
      ? params.periodFinish
      : addDaysIso(startIso, 540);
  const totalDays = Math.max(60, diffDaysIso(startIso, finishIso) + 1);
  const totalBudget = Math.max(10_000_000, Math.round(params.budget || 1_000_000_000));
  const floors = clamp(Math.round(params.floors || 4), 1, 60);
  const area = clamp(Math.round(params.areaSqm || 12000), 300, 350000);
  const desc = (params.description || '').toLowerCase();
  const objType = params.objectType.toLowerCase();

  const isMedical = /мед|больниц|клиник|поликлиник/.test(objType + ' ' + desc);
  const isResidential = /жил|мкд|кварт/.test(objType + ' ' + desc);
  const isIndustrial = /производ|склад|цех|ангар/.test(objType + ' ' + desc);
  const isSchool = /школ|детск|образоват/.test(objType + ' ' + desc);
  const hasParking = /паркинг|подвал|подзем|стилобат/.test(desc);

  const stageSubWorks: Record<MethodologyStageBlueprint['key'], SubWorkTemplate[]> = {
    prep: [
      {
        name: 'Геодезическая разбивка, расчистка площадки и ограждение',
        unit: 'м²',
        qty: Math.round(area * 1.3),
        weight: 0.45,
      },
      {
        name: 'Устройство стройгородка, временных дорог и сетей',
        unit: 'компл.',
        qty: 1,
        weight: 0.55,
        linkFromPrev: 'SS',
      },
    ],
    pit: [
      {
        name: hasParking
          ? 'Шпунтовое ограждение, водопонижение и разработка глубокого котлована'
          : 'Разработка котлована и устройство песчано-щебёночного основания',
        unit: 'м³',
        qty: Math.round(area * (hasParking ? 2.8 : 1.4)),
        weight: 0.48,
        linkFromPrev: 'FS',
      },
      {
        name: 'Устройство фундаментной плиты и гидроизоляции подземной части',
        unit: 'м³',
        qty: Math.round((area / floors) * 0.85),
        weight: 0.52,
        linkFromPrev: 'FS',
      },
    ],
    monolith: [
      {
        name: isIndustrial
          ? `Монтаж металлокаркаса и подкрановых балок (${floors} ярус.)`
          : `Монолитные конструкции подземной части и 1–${Math.max(1, Math.ceil(floors / 2))} этажей`,
        unit: isIndustrial ? 'т' : 'м³',
        qty: isIndustrial ? Math.round(area * 0.085) : Math.round(area * 0.32),
        weight: 0.52,
        linkFromPrev: 'FS',
      },
      {
        name: isIndustrial
          ? 'Монтаж ферм покрытия и железобетонных перекрытий'
          : `Монолитные перекрытия и стены верхних этажей (до ${floors} эт.) и парапет`,
        unit: 'м³',
        qty: Math.round(area * 0.28),
        weight: 0.48,
        linkFromPrev: 'FS',
      },
    ],
    masonry: [
      {
        name: 'Кладка наружных ограждающих стен и вентканалов',
        unit: 'м²',
        qty: Math.round(area * 0.62),
        weight: 0.55,
        linkFromPrev: 'SS',
      },
      {
        name: isSchool
          ? 'Кладка перегородок учебных блоков, спортзала и санузлов'
          : 'Кладка внутренних межкомнатных и технических перегородок',
        unit: 'м²',
        qty: Math.round(area * 0.85),
        weight: 0.45,
        linkFromPrev: 'SS',
      },
    ],
    roof: [
      {
        name: 'Устройство пароизоляции, утепления и кровельного пирога',
        unit: 'м²',
        qty: Math.round((area / floors) * 1.05),
        weight: 0.38,
        linkFromPrev: 'FS',
      },
      {
        name: 'Монтаж светопрозрачных конструкций, витражей и оконных блоков',
        unit: 'м²',
        qty: Math.round(area * 0.24),
        weight: 0.3,
        linkFromPrev: 'SS',
      },
      {
        name: 'Устройство навесного вентилируемого фасада',
        unit: 'м²',
        qty: Math.round(area * 0.45),
        weight: 0.32,
        linkFromPrev: 'SS',
      },
    ],
    engineering: [
      {
        name: isMedical
          ? 'Монтаж систем ОВиК, холодоснабжения и вентиляции чистых помещений'
          : 'Монтаж систем отопления, вентиляции и кондиционирования (ОВиК)',
        unit: 'компл.',
        qty: 1,
        weight: 0.34,
        linkFromPrev: 'SS',
      },
      {
        name: 'Устройство систем водоснабжения, канализации и ИТП (ВК / ТС)',
        unit: 'компл.',
        qty: 1,
        weight: 0.26,
        linkFromPrev: 'SS',
      },
      {
        name: isMedical
          ? 'Электроснабжение, слаботочные сети (СС) и система медгазоснабжения'
          : isResidential
            ? 'Электроснабжение (ЭОМ), слаботочные сети и монтаж лифтового оборудования'
            : 'Силовое электроснабжение, освещение (ЭОМ) и слаботочные сети',
        unit: 'компл.',
        qty: 1,
        weight: 0.4,
        linkFromPrev: 'SS',
      },
    ],
    finishing: [
      {
        name: 'Черновая отделка: штукатурка стен и устройство цементных стяжек',
        unit: 'м²',
        qty: Math.round(area * 2.1),
        weight: 0.42,
        linkFromPrev: 'FS',
      },
      {
        name: isMedical
          ? 'Чистовая отделка медблоков, антистатические полы и герметичные двери'
          : isIndustrial
            ? 'Устройство упрочнённых промышленных полов и отделка АБК'
            : 'Чистовая отделка помещений, потолков, полов и установка дверей',
        unit: 'м²',
        qty: Math.round(area * 1.45),
        weight: 0.58,
        linkFromPrev: 'FS',
      },
    ],
    landscaping: [
      {
        name: 'Устройство проездов, парковок, тротуаров и озеленение территории',
        unit: 'м²',
        qty: Math.round(area * 0.55),
        weight: 0.65,
        linkFromPrev: 'SS',
      },
      {
        name: 'Комплексные пусконаладочные работы (ПНР) и итоговая сдача объекта',
        unit: 'компл.',
        qty: 1,
        weight: 0.35,
        linkFromPrev: 'FS',
      },
    ],
  };

  const tasks: Task[] = [
    {
      uid: 1,
      pid: null,
      level: 0,
      path: '1',
      name: safeName,
      start: startIso,
      finish: finishIso,
      durationDays: totalDays,
      progress: 0,
      summary: true,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: totalBudget,
      fact: 0,
      preds: [],
    },
  ];

  const estimateLines: EstimateLine[] = [];
  const cumulativeItems: CumulativeEstimateItem[] = [];
  const specs: ConstructionSpecItem[] = [];

  let nextUid = 2;
  let lastStageFirstTaskUid: number | null = null;
  let lastStageFinalTaskUid: number | null = null;
  let linksCount = 0;

  METHODOLOGY_STAGES.forEach((stage, stageIdx) => {
    const stageUid = nextUid++;
    const stagePath = `1.${stageIdx + 1}`;
    const stageStartOffset = Math.round(stage.startPct * (totalDays - 1));
    const stageEndOffset = Math.max(
      stageStartOffset + 14,
      Math.round(stage.endPct * (totalDays - 1))
    );
    const stageStart = addDaysIso(startIso, stageStartOffset);
    const stageFinish = addDaysIso(startIso, Math.min(totalDays - 1, stageEndOffset));
    const stageBudget = Math.round(totalBudget * stage.budgetWeight);

    const estLineId = `est-ai-${stageIdx + 1}`;
    estimateLines.push({
      id: estLineId,
      code: `Гл.${stageIdx + 1}-${stage.key.toUpperCase().slice(0, 3)}`,
      chapter: stage.cbsChapter,
      name: stage.blockTitle,
      plannedBudget: stageBudget,
    });

    tasks.push({
      uid: stageUid,
      pid: 1,
      level: 1,
      path: stagePath,
      name: stage.blockTitle,
      start: stageStart,
      finish: stageFinish,
      durationDays: Math.max(1, diffDaysIso(stageStart, stageFinish) + 1),
      progress: 0,
      summary: true,
      milestone: false,
      critical: stageIdx < 3 || stageIdx >= 6,
      contractorId: stage.contractorId,
      responsibleId: stage.responsibleId,
      budget: stageBudget,
      fact: 0,
      preds: [],
      estimateLineId: estLineId,
    });

    const subTemplates = stageSubWorks[stage.key];
    const stageSpan = Math.max(10, diffDaysIso(stageStart, stageFinish) + 1);
    let prevSubUid: number | null = null;
    let firstSubUidInStage: number | null = null;

    subTemplates.forEach((sub, subIdx) => {
      const subUid = nextUid++;
      if (firstSubUidInStage === null) firstSubUidInStage = subUid;

      const subStartRatio = subIdx / subTemplates.length;
      const subEndRatio = (subIdx + 1) / subTemplates.length;
      const subStart = addDaysIso(
        stageStart,
        Math.round(subStartRatio * (stageSpan - 7) * (sub.linkFromPrev === 'SS' ? 0.35 : 0.95))
      );
      const rawSubFinish = addDaysIso(
        stageStart,
        Math.max(Math.round(subStartRatio * stageSpan) + 7, Math.round(subEndRatio * stageSpan) - 1)
      );
      const subFinish = rawSubFinish >= subStart ? rawSubFinish : addDaysIso(subStart, 10);
      const subBudget = Math.round(stageBudget * sub.weight);

      const preds: Task['preds'] = [];
      if (subIdx === 0 && lastStageFinalTaskUid !== null) {
        // Connect first task of this stage to previous stage
        const linkType: LinkType =
          stage.key === 'masonry' || stage.key === 'engineering' || stage.key === 'landscaping'
            ? 'SS'
            : 'FS';
        const anchorUid =
          linkType === 'SS' && lastStageFirstTaskUid !== null
            ? lastStageFirstTaskUid
            : lastStageFinalTaskUid;
        preds.push({ uid: anchorUid, type: linkType, lag: 0 });
        linksCount++;
      } else if (subIdx > 0 && prevSubUid !== null) {
        preds.push({
          uid: prevSubUid,
          type: sub.linkFromPrev || 'FS',
          lag: 0,
        });
        linksCount++;
      }

      tasks.push({
        uid: subUid,
        pid: stageUid,
        level: 2,
        path: `${stagePath}.${subIdx + 1}`,
        name: sub.name,
        start: subStart,
        finish: subFinish,
        durationDays: Math.max(1, diffDaysIso(subStart, subFinish) + 1),
        progress: 0,
        summary: false,
        milestone: false,
        critical: stageIdx < 3 || stageIdx >= 6,
        contractorId: stage.contractorId,
        responsibleId: stage.responsibleId,
        budget: subBudget,
        fact: 0,
        preds,
        estimateLineId: estLineId,
      });

      cumulativeItems.push(
        makeCumulativeItem({
          id: `cum-ai-${stageIdx + 1}-${subIdx + 1}`,
          sectionId: stage.cumSectionId,
          sectionTitle: stage.cumSectionTitle,
          cbsCode: `CBS-0${stageIdx + 1}.0${subIdx + 1}`,
          name: sub.name,
          unit: sub.unit,
          quantity: sub.qty,
          costNoVat: subBudget,
          contractorId: stage.contractorId,
          linkedTaskUids: [subUid],
        })
      );

      if (
        (stage.key === 'monolith' ||
          stage.key === 'masonry' ||
          stage.key === 'roof' ||
          stage.key === 'finishing' ||
          stage.key === 'engineering') &&
        subIdx === 0
      ) {
        const specCat: ConstructionSpecItem['category'] =
          stage.key === 'monolith'
            ? 'Монолит'
            : stage.key === 'masonry'
              ? 'Кладка'
              : stage.key === 'roof'
                ? 'Кровля'
                : stage.key === 'engineering'
                  ? 'Инженерные сети'
                  : 'Отделка';
        const specUnit: ConstructionSpecItem['unit'] =
          sub.unit === 'м³' || sub.unit === 'м²' || sub.unit === 'т'
            ? sub.unit
            : 'компл.' === sub.unit
              ? 'шт.'
              : 'м²';
        specs.push({
          id: `spec-ai-${stageIdx + 1}`,
          category: specCat,
          materialName: `${stage.blockTitle} — основной материал`,
          workName: sub.name,
          unit: specUnit,
          plannedVolume: Math.max(1, sub.qty),
          completedVolume: 0,
          linkedTaskUid: subUid,
          linkedTaskKeyword: sub.name.slice(0, 18),
          materials: [
            {
              name: `${stage.blockTitle} (основной ресурс)`,
              unit: specUnit,
              plannedQty: Math.max(1, sub.qty),
              deliveredQty: 0,
            },
          ],
        });
      }

      prevSubUid = subUid;
    });

    lastStageFirstTaskUid = firstSubUidInStage;
    lastStageFinalTaskUid = prevSubUid;
  });

  const rolled = recalculateSummaries(tasks);
  return {
    tasks: rolled,
    estimateLines,
    cumulativeItems,
    specs,
    previewSummary: {
      blocksCount: METHODOLOGY_STAGES.length,
      leafTasksCount: rolled.filter((t) => !t.summary).length,
      linksCount,
      totalBudget: rolled[0]?.budget ?? totalBudget,
    },
  };
}

function classifyBoqRowToStage(
  sectionRaw: string,
  nameRaw: string
): MethodologyStageBlueprint {
  const hay = `${sectionRaw} ${nameRaw}`.toLowerCase();
  if (/подгот|ирд|геодез|снос|огражд|времен|городок|стройплощ/.test(hay)) {
    return METHODOLOGY_STAGES[0];
  }
  if (/котлован|шпунт|сва[ий]|грунт|земл|водопониж|фундамент|нулев|ростверк|гидроизол/.test(hay)) {
    return METHODOLOGY_STAGES[1];
  }
  if (/монолит|бетон|армат|каркас|перекрыт|колонн|кж|км|металлоконстр/.test(hay)) {
    return METHODOLOGY_STAGES[2];
  }
  if (/кладк|перегород|газобетон|кирпич|стены/.test(hay)) {
    return METHODOLOGY_STAGES[3];
  }
  if (/кровл|фасад|витраж|окн|утепл/.test(hay)) {
    return METHODOLOGY_STAGES[4];
  }
  if (/инженер|овик|вентил|отопл|водоснаб|канализ|эом|электр|слаботоч|итп|лифт|сети|тс/.test(hay)) {
    return METHODOLOGY_STAGES[5];
  }
  if (/отдел|штукатур|стяжк|плитк|покраск|потол|двер|пол/.test(hay)) {
    return METHODOLOGY_STAGES[6];
  }
  if (/благоустр|озелен|асфальт|проезд|тротуар|пнр|пусконалад|сдач/.test(hay)) {
    return METHODOLOGY_STAGES[7];
  }
  return METHODOLOGY_STAGES[2];
}

export function buildDraftFromBoqDocument(args: {
  projectName: string;
  rows: string[][];
  mapping: BoqColumnMapping;
  periodStart: string;
  periodFinish: string;
  fallbackBudget: number;
}): GeneratedProjectDraft {
  const safeName = args.projectName.trim() || 'Новый проект по ведомости';
  const startIso = args.periodStart || REPORT_DATE;
  const finishIso =
    args.periodFinish && args.periodFinish > startIso
      ? args.periodFinish
      : addDaysIso(startIso, 365);
  const totalDays = Math.max(45, diffDaysIso(startIso, finishIso) + 1);

  interface ParsedBoqRow {
    code: string;
    sectionRaw: string;
    name: string;
    unit: string;
    qty: number;
    unitPrice: number;
    cost: number;
    stage: MethodologyStageBlueprint;
  }

  const parsedRows: ParsedBoqRow[] = [];
  args.rows.forEach((row, idx) => {
    const name = args.mapping.nameIdx >= 0 ? (row[args.mapping.nameIdx] || '').trim() : '';
    if (!name) return;
    const sectionRaw =
      args.mapping.sectionIdx >= 0 ? (row[args.mapping.sectionIdx] || '').trim() : '';
    const code =
      args.mapping.codeIdx >= 0 && row[args.mapping.codeIdx]
        ? row[args.mapping.codeIdx].trim()
        : `CBS-${idx + 1}`;
    const unit =
      args.mapping.unitIdx >= 0 && row[args.mapping.unitIdx]
        ? row[args.mapping.unitIdx].trim()
        : 'компл.';
    const rawQty =
      args.mapping.qtyIdx >= 0 ? parseNumberFromCell(row[args.mapping.qtyIdx] || '') : 1;
    const qty = rawQty > 0 ? rawQty : 1;
    const unitPrice =
      args.mapping.unitPriceIdx >= 0
        ? parseNumberFromCell(row[args.mapping.unitPriceIdx] || '')
        : 0;
    let totalCost =
      args.mapping.totalIdx >= 0 ? parseNumberFromCell(row[args.mapping.totalIdx] || '') : 0;
    if (totalCost === 0 && unitPrice > 0) {
      totalCost = Math.round(qty * unitPrice);
    }
    const stage = classifyBoqRowToStage(sectionRaw, name);
    parsedRows.push({
      code,
      sectionRaw: sectionRaw || stage.blockTitle,
      name,
      unit,
      qty,
      unitPrice: unitPrice > 0 ? unitPrice : Math.round(totalCost / qty),
      cost: totalCost,
      stage,
    });
  });

  // If uploaded file had 0 budgets across all rows, distribute fallbackBudget
  const sumCost = parsedRows.reduce((s, r) => s + r.cost, 0);
  if (parsedRows.length > 0 && sumCost === 0 && args.fallbackBudget > 0) {
    const perRow = Math.round(args.fallbackBudget / parsedRows.length);
    parsedRows.forEach((r) => {
      r.cost = perRow;
      r.unitPrice = Math.round(perRow / Math.max(1, r.qty));
    });
  }

  const groupedByStage = new Map<MethodologyStageBlueprint['key'], ParsedBoqRow[]>();
  for (const r of parsedRows) {
    const arr = groupedByStage.get(r.stage.key) || [];
    arr.push(r);
    groupedByStage.set(r.stage.key, arr);
  }

  const activeStages = METHODOLOGY_STAGES.filter((st) => groupedByStage.has(st.key));
  const tasks: Task[] = [
    {
      uid: 1,
      pid: null,
      level: 0,
      path: '1',
      name: safeName,
      start: startIso,
      finish: finishIso,
      durationDays: totalDays,
      progress: 0,
      summary: true,
      milestone: false,
      critical: true,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget: 0,
      fact: 0,
      preds: [],
    },
  ];
  const estimateLines: EstimateLine[] = [];
  const cumulativeItems: CumulativeEstimateItem[] = [];

  let nextUid = 2;
  let prevStageLastUid: number | null = null;
  let linksCount = 0;

  activeStages.forEach((stage, sIdx) => {
    const items = groupedByStage.get(stage.key) || [];
    const stageUid = nextUid++;
    const stagePath = `1.${sIdx + 1}`;
    const stageStart = addDaysIso(startIso, Math.round(stage.startPct * (totalDays - 1)));
    const stageFinish = addDaysIso(
      startIso,
      Math.max(
        Math.round(stage.startPct * (totalDays - 1)) + 14,
        Math.round(stage.endPct * (totalDays - 1))
      )
    );
    const stageBudget = items.reduce((s, x) => s + x.cost, 0);
    const estLineId = `est-boq-${sIdx + 1}`;

    estimateLines.push({
      id: estLineId,
      code: `Гл.${sIdx + 1}-${stage.key.toUpperCase().slice(0, 3)}`,
      chapter: stage.cbsChapter,
      name: stage.blockTitle,
      plannedBudget: stageBudget,
    });

    tasks.push({
      uid: stageUid,
      pid: 1,
      level: 1,
      path: stagePath,
      name: stage.blockTitle,
      start: stageStart,
      finish: stageFinish,
      durationDays: Math.max(1, diffDaysIso(stageStart, stageFinish) + 1),
      progress: 0,
      summary: true,
      milestone: false,
      critical: sIdx < 3,
      contractorId: stage.contractorId,
      responsibleId: stage.responsibleId,
      budget: stageBudget,
      fact: 0,
      preds: [],
      estimateLineId: estLineId,
    });

    const stageSpan = Math.max(10, diffDaysIso(stageStart, stageFinish) + 1);
    let prevSubUid: number | null = null;

    items.forEach((row, rIdx) => {
      const subUid = nextUid++;
      const subStart = addDaysIso(
        stageStart,
        Math.round((rIdx / Math.max(1, items.length)) * Math.max(1, stageSpan - 7))
      );
      const subFinish = addDaysIso(
        subStart,
        Math.max(7, Math.round(stageSpan / Math.max(1, items.length)) - 1)
      );

      const preds: Task['preds'] = [];
      if (rIdx === 0 && prevStageLastUid !== null) {
        preds.push({ uid: prevStageLastUid, type: 'FS', lag: 0 });
        linksCount++;
      } else if (rIdx > 0 && prevSubUid !== null) {
        preds.push({ uid: prevSubUid, type: 'SS', lag: 0 });
        linksCount++;
      }

      tasks.push({
        uid: subUid,
        pid: stageUid,
        level: 2,
        path: `${stagePath}.${rIdx + 1}`,
        name: row.name,
        start: subStart,
        finish: subFinish,
        durationDays: Math.max(1, diffDaysIso(subStart, subFinish) + 1),
        progress: 0,
        summary: false,
        milestone: false,
        critical: sIdx < 3,
        contractorId: stage.contractorId,
        responsibleId: stage.responsibleId,
        budget: row.cost,
        fact: 0,
        preds,
        estimateLineId: estLineId,
      });

      cumulativeItems.push(
        makeCumulativeItem({
          id: `cum-boq-${sIdx + 1}-${rIdx + 1}`,
          sectionId: stage.cumSectionId,
          sectionTitle: stage.cumSectionTitle,
          cbsCode: row.code,
          name: row.name,
          unit: row.unit,
          quantity: row.qty,
          costNoVat: row.cost,
          contractorId: stage.contractorId,
          linkedTaskUids: [subUid],
        })
      );

      prevSubUid = subUid;
    });

    prevStageLastUid = prevSubUid;
  });

  const rolled = recalculateSummaries(tasks);
  return {
    tasks: rolled,
    estimateLines,
    cumulativeItems,
    specs: [],
    previewSummary: {
      blocksCount: activeStages.length,
      leafTasksCount: rolled.filter((t) => !t.summary).length,
      linksCount,
      totalBudget: rolled[0]?.budget ?? 0,
      recognizedRows: parsedRows.length,
    },
  };
}

export interface DraftWarningItem {
  id: string;
  uid: number;
  path: string;
  taskName: string;
  kind: 'no_dates' | 'no_links';
  message: string;
}

export function analyzeDraftSchedule(tasks: Task[]): {
  warnings: DraftWarningItem[];
  noDatesUids: Set<number>;
  noLinksUids: Set<number>;
} {
  const leaves = tasks.filter((t) => !t.summary);
  const successorCounts = new Map<number, number>();
  for (const t of leaves) {
    for (const p of t.preds || []) {
      successorCounts.set(p.uid, (successorCounts.get(p.uid) ?? 0) + 1);
    }
  }

  const warnings: DraftWarningItem[] = [];
  const noDatesUids = new Set<number>();
  const noLinksUids = new Set<number>();

  leaves.forEach((t, idx) => {
    if (!t.start || !t.finish || t.finish < t.start) {
      noDatesUids.add(t.uid);
      warnings.push({
        id: `warn-date-${t.uid}`,
        uid: t.uid,
        path: t.path,
        taskName: t.name,
        kind: 'no_dates',
        message: 'Некорректные или незаполненные даты начала/окончания',
      });
    }
    const hasPred = (t.preds?.length ?? 0) > 0;
    const hasSucc = (successorCounts.get(t.uid) ?? 0) > 0;
    // If more than 1 leaf exists and this leaf has neither pred nor succ (or any leaf after first lacks pred)
    if (leaves.length > 1 && ((!hasPred && !hasSucc) || (idx > 0 && !hasPred))) {
      noLinksUids.add(t.uid);
      warnings.push({
        id: `warn-link-${t.uid}`,
        uid: t.uid,
        path: t.path,
        taskName: t.name,
        kind: 'no_links',
        message: !hasPred && !hasSucc
          ? 'Работа не связана технологически (нет ни предшественников, ни последователей)'
          : 'Отсутствует предшественник (связь FS/SS)',
      });
    }
  });

  return { warnings, noDatesUids, noLinksUids };
}

export function autoAssignDraftLinks(tasks: Task[]): Task[] {
  const leaves = tasks.filter((t) => !t.summary);
  if (leaves.length < 2) return tasks;

  const prevByUid = new Map<number, Task>();
  for (let i = 1; i < leaves.length; i++) {
    prevByUid.set(leaves[i].uid, leaves[i - 1]);
  }

  const updated = tasks.map((t) => {
    if (t.summary) return t;
    const prev = prevByUid.get(t.uid);
    if (!prev || (t.preds && t.preds.length > 0)) return t;
    const linkType: LinkType = prev.start === t.start ? 'SS' : 'FS';
    return {
      ...t,
      preds: [{ uid: prev.uid, type: linkType, lag: 0 }],
    };
  });

  return recalculateSummaries(updated);
}
