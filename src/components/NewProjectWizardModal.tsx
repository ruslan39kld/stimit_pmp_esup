import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  FileSpreadsheet,
  FolderPlus,
  GitBranch,
  HelpCircle,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import { ESTIMATE_LINES } from '../data/staticData';
import type {
  ConstructionSpecItem,
  CumulativeEstimateItem,
  EstimateLine,
  LinkType,
  ProjectSourceType,
  RawProjectData,
  Task,
} from '../types/project';
import {
  type BoqColumnMapping,
  type ParsedTabularDocument,
  type ScheduleColumnMapping,
  autoDetectBoqMapping,
  autoDetectScheduleMapping,
  buildSampleCsvDownload,
  convertRowsToTasks,
  parseExcelOrCsvFile,
} from '../utils/documentImport';
import {
  REPORT_DATE,
  addDaysIso,
  applyTemplateTransforms,
  createEmptyProjectRawData,
  diffDaysIso,
  formatDateRu,
  formatNumberRu,
  recalculateSummaries,
} from '../utils/projectEngine';
import {
  OBJECT_TYPE_OPTIONS,
  analyzeDraftSchedule,
  autoAssignDraftLinks,
  buildDraftFromBoqDocument,
  generateAiScheduleFromObjectParams,
} from '../utils/projectGenerator';
import { DatePickerButton } from './DatePickerPopover';

export type WizardDataOption =
  | 'schedule_file'
  | 'boq_ai'
  | 'ai_generated'
  | 'template_hospital'
  | 'empty';

export interface NewProjectWizardPayload {
  name: string;
  customer: string;
  objectType: string;
  floors: number;
  areaSqm: number;
  description: string;
  periodStart: string;
  periodFinish: string;
  budget: number;
  sourceType: ProjectSourceType;
  estimateLines: EstimateLine[];
  generatedTasks?: Task[];
  generatedCumulativeItems?: CumulativeEstimateItem[];
  generatedSpecs?: ConstructionSpecItem[];
}

interface NewProjectWizardModalProps {
  open: boolean;
  templateData: RawProjectData | null;
  onClose: () => void;
  onCreate: (payload: NewProjectWizardPayload) => void;
}

const STEP_META: Array<{
  num: 1 | 2 | 3 | 4;
  shortTitle: string;
  ownerRole: string;
  subtitle: string;
}> = [
  {
    num: 1,
    shortTitle: '1. Параметры объекта',
    ownerRole: 'Руководитель проекта',
    subtitle: 'Руководитель проекта задаёт характеристики объекта, сроки и бюджетный лимит',
  },
  {
    num: 2,
    shortTitle: '2. Источник данных',
    ownerRole: 'Проектное бюро',
    subtitle: 'Проектное бюро выбирает один из 5 способов наполнения структуры работ',
  },
  {
    num: 3,
    shortTitle: '3. Проверка черновика',
    ownerRole: 'Проектное бюро',
    subtitle: 'Проектное бюро проверяет дерево WBS, предложенные связи FS/SS и предупреждения',
  },
  {
    num: 4,
    shortTitle: '4. Доработка и утверждение',
    ownerRole: 'Менеджер и руководитель проекта',
    subtitle: 'Менеджер и РП корректируют сроки, связи, назначения и утверждают проект в портфель',
  },
];

export function NewProjectWizardModal({
  open,
  templateData,
  onClose,
  onCreate,
}: NewProjectWizardModalProps) {
  const { displayCompactRub } = useDisplayPreferences();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [showProcessGuide, setShowProcessGuide] = useState(false);

  // Шаг 1: Руководитель проекта — параметры объекта
  const [name, setName] = useState('');
  const [customer, setCustomer] = useState('');
  const [objectType, setObjectType] = useState<string>(OBJECT_TYPE_OPTIONS[0]);
  const [floorsStr, setFloorsStr] = useState('6');
  const [areaSqmStr, setAreaSqmStr] = useState('18500');
  const [periodStart, setPeriodStart] = useState(REPORT_DATE);
  const [periodFinish, setPeriodFinish] = useState(addDaysIso(REPORT_DATE, 540));
  const [budgetStr, setBudgetStr] = useState('2400000000');
  const [description, setDescription] = useState(
    'Монолитный железобетонный каркас, подземный уровень, вентилируемый фасад, полный комплекс инженерных сетей и благоустройство.'
  );

  // Шаг 2: Проектное бюро — 5 вариантов источника данных
  const [dataOption, setDataOption] = useState<WizardDataOption>('ai_generated');

  // Вариант а) Готовый график (Excel/CSV)
  const [schedDoc, setSchedDoc] = useState<ParsedTabularDocument | null>(null);
  const [schedMapping, setSchedMapping] = useState<ScheduleColumnMapping>({
    wbsIdx: -1,
    nameIdx: 0,
    startIdx: 1,
    finishIdx: 2,
    budgetIdx: -1,
  });
  const [schedError, setSchedError] = useState<string | null>(null);

  // Вариант б) Ведомость объёмов / смета (Excel/CSV) + ИИ
  const [boqDoc, setBoqDoc] = useState<ParsedTabularDocument | null>(null);
  const [boqMapping, setBoqMapping] = useState<BoqColumnMapping>({
    codeIdx: -1,
    sectionIdx: -1,
    nameIdx: 0,
    unitIdx: -1,
    qtyIdx: -1,
    unitPriceIdx: -1,
    totalIdx: -1,
  });
  const [boqError, setBoqError] = useState<string | null>(null);

  // Вариант в) ИИ-генерация: nonce для ручного пересчёта при клике
  const [aiRefreshTick, setAiRefreshTick] = useState(0);

  // Шаг 3 и 4: Материализованный ЧЕРНОВИК
  const [draftSignature, setDraftSignature] = useState<string>('');
  const [draftTasks, setDraftTasks] = useState<Task[]>([]);
  const [draftEstimateLines, setDraftEstimateLines] = useState<EstimateLine[]>([]);
  const [draftCumulativeItems, setDraftCumulativeItems] = useState<CumulativeEstimateItem[]>([]);
  const [draftSpecs, setDraftSpecs] = useState<ConstructionSpecItem[]>([]);
  const [collapsedDraftBlocks, setCollapsedDraftBlocks] = useState<Set<number>>(new Set());

  // Шаг 4: Массовые назначения и фильтр по блоку
  const [step4BlockFilter, setStep4BlockFilter] = useState<number | 'all'>('all');
  const [bulkResponsibleId, setBulkResponsibleId] = useState<string>('pm');
  const [bulkContractorId, setBulkContractorId] = useState<string>('gen');
  const [addingLinkForUid, setAddingLinkForUid] = useState<number | null>(null);
  const [newPredUid, setNewPredUid] = useState<number>(0);
  const [newPredType, setNewPredType] = useState<LinkType>('FS');

  const parsedBudget = Math.max(1_000_000, Number(budgetStr) || 0);
  const parsedFloors = Math.max(1, Math.round(Number(floorsStr) || 4));
  const parsedAreaSqm = Math.max(100, Math.round(Number(areaSqmStr) || 10000));
  const safeFinish = periodFinish >= periodStart ? periodFinish : periodStart;

  const teamOptions = useMemo(() => templateData?.team || [], [templateData]);
  const contractorOptions = useMemo(() => templateData?.contractors || [], [templateData]);

  const templateStats = useMemo(() => {
    if (!templateData) return { tasksCount: 5161, baseBudget: 30200000000 };
    const leafSum = templateData.tasks
      .filter((t) => !t.summary)
      .reduce((s, t) => s + t.budget, 0);
    return {
      tasksCount: templateData.tasks.length,
      baseBudget: leafSum || templateData.meta.budgetTotal,
    };
  }, [templateData]);

  // Предпросмотр варианта (а) График Excel/CSV
  const importedScheduleTasks = useMemo(() => {
    if (!schedDoc) return null;
    return convertRowsToTasks({
      projectName: name.trim() || 'Новый проект',
      rows: schedDoc.rows,
      mapping: schedMapping,
      defaultStart: periodStart,
      defaultFinish: safeFinish,
      estimateLines: ESTIMATE_LINES,
    });
  }, [schedDoc, schedMapping, name, periodStart, safeFinish]);

  // Предпросмотр варианта (б) Ведомость объёмов + ИИ
  const boqAiDraft = useMemo(() => {
    if (!boqDoc) return null;
    return buildDraftFromBoqDocument({
      projectName: name.trim() || 'Новый проект по ведомости',
      rows: boqDoc.rows,
      mapping: boqMapping,
      periodStart,
      periodFinish: safeFinish,
      fallbackBudget: parsedBudget,
    });
  }, [boqDoc, boqMapping, name, periodStart, safeFinish, parsedBudget]);

  // Предпросмотр варианта (в) ИИ-генерация по параметрам объекта из Шага 1
  const aiGeneratedDraft = useMemo(() => {
    void aiRefreshTick;
    return generateAiScheduleFromObjectParams({
      projectName: name.trim() || 'Новый строительный объект',
      objectType,
      floors: parsedFloors,
      areaSqm: parsedAreaSqm,
      periodStart,
      periodFinish: safeFinish,
      budget: parsedBudget,
      description,
    });
  }, [
    name,
    objectType,
    parsedFloors,
    parsedAreaSqm,
    periodStart,
    safeFinish,
    parsedBudget,
    description,
    aiRefreshTick,
  ]);

  const currentInputSignature = useMemo(
    () =>
      JSON.stringify({
        dataOption,
        name: name.trim(),
        objectType,
        parsedFloors,
        parsedAreaSqm,
        periodStart,
        safeFinish,
        parsedBudget,
        description,
        schedFile: schedDoc?.fileName,
        schedMapping,
        boqFile: boqDoc?.fileName,
        boqMapping,
        aiRefreshTick,
      }),
    [
      dataOption,
      name,
      objectType,
      parsedFloors,
      parsedAreaSqm,
      periodStart,
      safeFinish,
      parsedBudget,
      description,
      schedDoc?.fileName,
      schedMapping,
      boqDoc?.fileName,
      boqMapping,
      aiRefreshTick,
    ]
  );

  // Анализ черновика (Шаг 3 и 4)
  const draftAnalysis = useMemo(() => analyzeDraftSchedule(draftTasks), [draftTasks]);

  const draftBlocks = useMemo(
    () => draftTasks.filter((t) => t.summary && t.level === 1),
    [draftTasks]
  );

  const draftTaskMap = useMemo(
    () => new Map(draftTasks.map((t) => [t.uid, t])),
    [draftTasks]
  );

  const draftLeafTasks = useMemo(
    () => draftTasks.filter((t) => !t.summary),
    [draftTasks]
  );

  const visibleDraftRowsStep3 = useMemo(() => {
    const out: Task[] = [];
    for (const t of draftTasks) {
      if (t.level === 0) continue;
      if (t.level === 1) {
        out.push(t);
        continue;
      }
      if (t.pid && collapsedDraftBlocks.has(t.pid)) continue;
      // Check ancestor level 1
      let parent = t.pid ? draftTaskMap.get(t.pid) : undefined;
      let hidden = false;
      while (parent) {
        if (collapsedDraftBlocks.has(parent.uid)) {
          hidden = true;
          break;
        }
        parent = parent.pid ? draftTaskMap.get(parent.pid) : undefined;
      }
      if (!hidden) out.push(t);
    }
    return out;
  }, [draftTasks, collapsedDraftBlocks, draftTaskMap]);

  const step4EditableLeaves = useMemo(() => {
    let list = draftLeafTasks;
    if (step4BlockFilter !== 'all') {
      list = list.filter((t) => {
        if (t.pid === step4BlockFilter) return true;
        let cur = t.pid ? draftTaskMap.get(t.pid) : undefined;
        while (cur) {
          if (cur.uid === step4BlockFilter) return true;
          cur = cur.pid ? draftTaskMap.get(cur.pid) : undefined;
        }
        return false;
      });
    }
    return list;
  }, [draftLeafTasks, step4BlockFilter, draftTaskMap]);

  if (!open) return null;

  const buildMaterializedDraft = () => {
    const cleanName = name.trim() || 'Новый проект';
    if (dataOption === 'ai_generated') {
      setDraftTasks(aiGeneratedDraft.tasks);
      setDraftEstimateLines(aiGeneratedDraft.estimateLines);
      setDraftCumulativeItems(aiGeneratedDraft.cumulativeItems);
      setDraftSpecs(aiGeneratedDraft.specs);
    } else if (dataOption === 'boq_ai' && boqAiDraft) {
      setDraftTasks(boqAiDraft.tasks);
      setDraftEstimateLines(boqAiDraft.estimateLines);
      setDraftCumulativeItems(boqAiDraft.cumulativeItems);
      setDraftSpecs(boqAiDraft.specs);
    } else if (dataOption === 'schedule_file' && importedScheduleTasks) {
      // Derive CBS lines from top blocks or tasks
      const blocks = importedScheduleTasks.filter((t) => t.level === 1);
      const derivedEst: EstimateLine[] =
        blocks.length > 0
          ? blocks.map((b, idx) => ({
              id: `est-sch-${idx + 1}`,
              code: `Гл.${idx + 1}`,
              chapter: `Раздел ${b.path}`,
              name: b.name,
              plannedBudget: b.budget,
            }))
          : ESTIMATE_LINES.map((e) => ({ ...e }));
      setDraftTasks(importedScheduleTasks);
      setDraftEstimateLines(derivedEst);
      setDraftCumulativeItems([]);
      setDraftSpecs([]);
    } else if (dataOption === 'template_hospital' && templateData) {
      const templateLeafBudget = templateData.tasks
        .filter((t) => !t.summary)
        .reduce((s, t) => s + t.budget, 0);
      const scale =
        templateLeafBudget > 0 && parsedBudget > 0 ? parsedBudget / templateLeafBudget : 1;
      const shift = diffDaysIso(templateData.meta.periodStart, periodStart);
      const transformed = recalculateSummaries(
        applyTemplateTransforms(templateData.tasks, {
          projectName: cleanName,
          budgetScale: scale,
          dateShiftDays: shift,
        })
      );
      setDraftTasks(transformed);
      setDraftEstimateLines(ESTIMATE_LINES.map((e) => ({ ...e })));
      setDraftCumulativeItems([]);
      setDraftSpecs([]);
    } else {
      const emptyRaw = createEmptyProjectRawData({
        projectName: cleanName,
        periodStart,
        periodFinish: safeFinish,
        budget: parsedBudget,
      });
      setDraftTasks(recalculateSummaries(emptyRaw.tasks));
      setDraftEstimateLines([
        {
          id: 'est-empty-1',
          code: 'Гл.1-ПОД',
          chapter: 'Глава 1. Подготовка',
          name: 'Подготовительные работы и ИРД',
          plannedBudget: Math.round(parsedBudget * 0.15),
        },
        {
          id: 'est-empty-2',
          code: 'Гл.2-СМР',
          chapter: 'Глава 2. Основные СМР',
          name: 'Общестроительные и монтажные работы',
          plannedBudget: Math.round(parsedBudget * 0.85),
        },
      ]);
      setDraftCumulativeItems([]);
      setDraftSpecs([]);
    }
    setCollapsedDraftBlocks(new Set());
    setStep4BlockFilter('all');
    setDraftSignature(currentInputSignature);
  };

  const goToStep = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep >= 3 && draftSignature !== currentInputSignature) {
      buildMaterializedDraft();
    }
    setStep(targetStep);
  };

  const handleScheduleDocUpload = async (file: File | null) => {
    if (!file) return;
    setSchedError(null);
    try {
      const doc = await parseExcelOrCsvFile(file);
      setSchedDoc(doc);
      setSchedMapping(autoDetectScheduleMapping(doc.headers));
    } catch (err: unknown) {
      setSchedDoc(null);
      setSchedError(err instanceof Error ? err.message : 'Ошибка чтения файла графика');
    }
  };

  const handleBoqDocUpload = async (file: File | null) => {
    if (!file) return;
    setBoqError(null);
    try {
      const doc = await parseExcelOrCsvFile(file);
      setBoqDoc(doc);
      setBoqMapping(autoDetectBoqMapping(doc.headers));
    } catch (err: unknown) {
      setBoqDoc(null);
      setBoqError(err instanceof Error ? err.message : 'Ошибка чтения ведомости объёмов');
    }
  };

  const triggerDownloadSample = (kind: 'schedule' | 'boq') => {
    const sample = buildSampleCsvDownload(kind);
    const blob = new Blob(['\uFEFF' + sample.content], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sample.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDraftTaskDateEdit = (uid: number, field: 'start' | 'finish', newIso: string) => {
    if (!newIso) return;
    setDraftTasks((prev) =>
      recalculateSummaries(
        prev.map((t) => {
          if (t.uid !== uid) return t;
          const nextStart = field === 'start' ? newIso : t.start;
          const rawFinish = field === 'finish' ? newIso : t.finish;
          const nextFinish = rawFinish >= nextStart ? rawFinish : nextStart;
          return {
            ...t,
            start: nextStart,
            finish: nextFinish,
            durationDays: Math.max(1, diffDaysIso(nextStart, nextFinish) + 1),
          };
        })
      )
    );
  };

  const handleDraftTaskAssign = (
    uid: number,
    patch: Partial<Pick<Task, 'responsibleId' | 'contractorId'>>
  ) => {
    setDraftTasks((prev) =>
      prev.map((t) => (t.uid === uid ? { ...t, ...patch } : t))
    );
  };

  const handleBulkAssign = () => {
    const visibleUids = new Set(step4EditableLeaves.map((t) => t.uid));
    setDraftTasks((prev) =>
      prev.map((t) =>
        visibleUids.has(t.uid)
          ? {
              ...t,
              responsibleId: bulkResponsibleId,
              contractorId: bulkContractorId,
            }
          : t
      )
    );
  };

  const handleAddDraftPred = (taskUid: number) => {
    if (!newPredUid || newPredUid === taskUid) return;
    setDraftTasks((prev) =>
      prev.map((t) => {
        if (t.uid !== taskUid) return t;
        const existing = t.preds || [];
        if (existing.some((p) => p.uid === newPredUid)) return t;
        return {
          ...t,
          preds: [...existing, { uid: newPredUid, type: newPredType, lag: 0 }],
        };
      })
    );
    setAddingLinkForUid(null);
    setNewPredUid(0);
  };

  const handleRemoveDraftPred = (taskUid: number, predUid: number) => {
    setDraftTasks((prev) =>
      prev.map((t) => {
        if (t.uid !== taskUid) return t;
        return {
          ...t,
          preds: (t.preds || []).filter((p) => p.uid !== predUid),
        };
      })
    );
  };

  const canGoStep2 = name.trim().length >= 2;
  const canGoStep3 =
    dataOption === 'ai_generated' ||
    dataOption === 'template_hospital' ||
    dataOption === 'empty' ||
    (dataOption === 'schedule_file' && importedScheduleTasks !== null && importedScheduleTasks.length > 1) ||
    (dataOption === 'boq_ai' && boqAiDraft !== null && boqAiDraft.tasks.length > 1);

  const resetAndClose = () => {
    setStep(1);
    setName('');
    setCustomer('');
    setSchedDoc(null);
    setSchedError(null);
    setBoqDoc(null);
    setBoqError(null);
    setDraftSignature('');
    setDraftTasks([]);
    onClose();
  };

  const resolvedSourceType: ProjectSourceType =
    dataOption === 'ai_generated'
      ? 'ai_generated'
      : dataOption === 'boq_ai'
        ? 'boq_ai'
        : dataOption === 'schedule_file'
          ? 'documents'
          : dataOption === 'template_hospital'
            ? 'template_hospital'
            : 'empty';

  const draftTotalBudget =
    draftTasks[0]?.budget ||
    (dataOption === 'boq_ai' && boqAiDraft
      ? boqAiDraft.previewSummary.totalBudget
      : parsedBudget);

  const handleApproveSubmit = () => {
    const finalTasks =
      draftTasks.length > 0 ? recalculateSummaries(draftTasks) : aiGeneratedDraft.tasks;
    const finalRoot = finalTasks.find((t) => t.level === 0);
    onCreate({
      name: name.trim(),
      customer: customer.trim() || 'Заказчик проекта',
      objectType,
      floors: parsedFloors,
      areaSqm: parsedAreaSqm,
      description: description.trim(),
      periodStart: finalRoot?.start || periodStart,
      periodFinish: finalRoot?.finish || safeFinish,
      budget: finalRoot?.budget || parsedBudget,
      sourceType: resolvedSourceType,
      estimateLines: draftEstimateLines.length > 0 ? draftEstimateLines : ESTIMATE_LINES,
      generatedTasks: finalTasks,
      generatedCumulativeItems:
        draftCumulativeItems.length > 0 ? draftCumulativeItems : undefined,
      generatedSpecs: draftSpecs.length > 0 ? draftSpecs : undefined,
    });
    resetAndClose();
  };

  const activeStepMeta = STEP_META[step - 1];

  return (
    <div
      onClick={resetAndClose}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-lg shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden text-[#111]"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#111]">
                Мастер «Новый проект»
              </h2>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                Шаг {step} из 4 · {activeStepMeta.ownerRole}
              </span>
            </div>
            <div className="text-xs text-slate-700 mt-0.5">
              {activeStepMeta.subtitle}
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-1.5 text-slate-600 hover:text-[#111] rounded cursor-pointer"
            aria-label="Закрыть мастер"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Collapsible «Как устроен процесс» Guide */}
        <div className="px-5 py-2 border-b border-slate-200 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setShowProcessGuide((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-xs font-semibold text-[#111] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-blue-800">
              <HelpCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Как устроен процесс подготовки и утверждения нового проекта</span>
            </span>
            <span className="inline-flex items-center gap-1 text-slate-700">
              <span>{showProcessGuide ? 'Свернуть' : 'Развернуть схему'}</span>
              {showProcessGuide ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {showProcessGuide && (
            <div className="mt-2.5 pb-1 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 bg-white border border-slate-200 rounded">
                <div className="font-bold text-blue-800">1. Руководитель проекта</div>
                <div className="text-slate-700 mt-0.5">
                  Вводит название, заказчика, тип здания, этажность, площадь м², сроки, бюджет и описание объекта.
                </div>
              </div>
              <div className="p-2.5 bg-white border border-slate-200 rounded">
                <div className="font-bold text-blue-800">2. Проектное бюро</div>
                <div className="text-slate-700 mt-0.5">
                  Выбирает источник данных: готовый график Excel/CSV, ведомость объёмов (ИИ-разбор), ИИ-генерацию по описанию, шаблон или пустой проект.
                </div>
              </div>
              <div className="p-2.5 bg-white border border-slate-200 rounded">
                <div className="font-bold text-blue-800">3. Проектное бюро</div>
                <div className="text-slate-700 mt-0.5">
                  Проверяет сформированный черновик: дерево блоков, связи FS/SS и предупреждения (работы без дат и без связей).
                </div>
              </div>
              <div className="p-2.5 bg-white border border-slate-200 rounded">
                <div className="font-bold text-emerald-800">4. Менеджер и РП</div>
                <div className="text-slate-700 mt-0.5">
                  Дорабатывают сроки, связи, назначают ответственных и подрядчиков, затем нажимают «Утвердить проект».
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Stepper Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-white grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          {STEP_META.map((s) => (
            <button
              key={s.num}
              type="button"
              disabled={
                (s.num === 2 && !canGoStep2) ||
                (s.num >= 3 && (!canGoStep2 || !canGoStep3))
              }
              onClick={() => goToStep(s.num)}
              className={`py-1.5 px-2.5 rounded border text-left cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                step === s.num
                  ? 'bg-blue-600 text-white border-blue-600'
                  : s.num < step
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-slate-50 text-[#111] border-slate-200'
              }`}
            >
              <div className="font-bold leading-tight">{s.shortTitle}</div>
              <div
                className={`text-[11px] truncate ${
                  step === s.num ? 'text-blue-100' : 'text-slate-600'
                }`}
              >
                {s.ownerRole}
              </div>
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          {/* ===================== ШАГ 1: РУКОВОДИТЕЛЬ ПРОЕКТА ===================== */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg flex items-center gap-2.5 text-xs text-[#111]">
                <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                <div>
                  <strong>Ответственный за Шаг 1 — Руководитель проекта:</strong> опишите параметры будущего объекта, чтобы проектному бюро и системе генерации хватило исходных данных.
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Название проекта / объекта *
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Например: Многопрофильный медцентр «Западный»"
                    className="w-full px-3 py-2 text-sm text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Заказчик / Застройщик
                  </label>
                  <input
                    type="text"
                    value={customer}
                    onChange={(e) => setCustomer(e.target.value)}
                    placeholder="Например: Дирекция капитального строительства"
                    className="w-full px-3 py-2 text-sm text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Тип объекта
                  </label>
                  <select
                    value={objectType}
                    onChange={(e) => setObjectType(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-[#111] bg-white border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  >
                    {OBJECT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Этажность (этажей)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    value={floorsStr}
                    onChange={(e) => setFloorsStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Общая площадь, м²
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={areaSqmStr}
                    onChange={(e) => setAreaSqmStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Плановая дата начала
                  </label>
                  <DatePickerButton
                    value={periodStart}
                    ariaLabel="Плановая дата начала проекта"
                    onChange={(iso) => {
                      if (!iso) return;
                      setPeriodStart(iso);
                      if (iso > periodFinish) setPeriodFinish(iso);
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Плановая дата окончания
                  </label>
                  <DatePickerButton
                    value={safeFinish}
                    min={periodStart}
                    ariaLabel="Плановая дата окончания проекта"
                    onChange={(iso) => {
                      if (!iso) return;
                      setPeriodFinish(iso);
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Плановый бюджет без НДС (₽)
                  </label>
                  <input
                    type="number"
                    min={1000000}
                    step={50000000}
                    value={budgetStr}
                    onChange={(e) => setBudgetStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                  />
                  <div className="text-[11px] font-mono text-slate-600 mt-1">
                    Итого: {displayCompactRub(parsedBudget)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111] mb-1">
                  Описание объекта и конструктивные особенности (для проектного бюро и ИИ)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Опишите конструктив, наличие подземного паркинга, фасады, специализированную инженерию..."
                  className="w-full px-3 py-2 text-xs text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                />
              </div>
            </div>
          )}

          {/* ===================== ШАГ 2: ПРОЕКТНОЕ БЮРО (5 ВАРИАНТОВ) ===================== */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg flex items-center gap-2.5 text-xs text-[#111]">
                <Compass className="w-4 h-4 text-blue-700 shrink-0" />
                <div>
                  <strong>Ответственный за Шаг 2 — Проектное бюро:</strong> выберите источник данных для формирования черновика графика, сметы и ведомости объёмов.
                </div>
              </div>

              {/* 5 Data Source Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDataOption('schedule_file')}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    dataOption === 'schedule_file'
                      ? 'bg-blue-50/80 border-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[#111]">
                    <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>а) Готовый график (Excel / CSV)</span>
                  </div>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Загрузка WBS, названий и дат начала/окончания из таблицы — система строит иерархию работ.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataOption('boq_ai')}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    dataOption === 'boq_ai'
                      ? 'bg-blue-50/80 border-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[#111]">
                    <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>б) Ведомость объёмов / смета + ИИ</span>
                  </div>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Загрузка Excel/CSV: ИИ распознаёт позиции, распределяет по блокам с объёмами и строит предпросмотр.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataOption('ai_generated')}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    dataOption === 'ai_generated'
                      ? 'bg-blue-50/80 border-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[#111]">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>в) ИИ-генерация по описанию</span>
                  </div>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Типовой каркас (подготовка → котлован → монолит → кладка → кровля → инженерия → отделка → благоустройство).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataOption('template_hospital')}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    dataOption === 'template_hospital'
                      ? 'bg-blue-50/80 border-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[#111]">
                    <Layers className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>г) Копия шаблона (Больница)</span>
                  </div>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Эталонный график ({formatNumberRu(templateStats.tasksCount)} работ), масштабированный под ваш бюджет и даты.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDataOption('empty')}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    dataOption === 'empty'
                      ? 'bg-blue-50/80 border-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[#111]">
                    <FolderPlus className="w-4 h-4 text-slate-700 shrink-0" />
                    <span>д) Пустой проект</span>
                  </div>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Минимальный скелет из 5 базовых этапов для ручного наполнения на стройке.
                  </p>
                </button>
              </div>

              {/* Вариант а) Загрузка готового графика */}
              {dataOption === 'schedule_file' && (
                <div className="p-4 border border-slate-200 rounded-lg space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#111]">
                        Импорт готового графика (Excel .xlsx / .xls / .csv)
                      </div>
                      <div className="text-xs text-slate-700">
                        Обязательные поля: WBS, Название работы, Дата начала, Дата окончания.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownloadSample('schedule')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Скачать пример графика CSV</span>
                    </button>
                  </div>

                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    aria-label="Загрузить готовый график Excel или CSV"
                    onChange={(e) => handleScheduleDocUpload(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#111] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
                  />

                  {schedError && (
                    <div className="text-xs font-semibold text-red-700">{schedError}</div>
                  )}

                  {schedDoc && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs bg-slate-50 p-3 rounded border border-slate-200">
                        {[
                          { label: 'WBS / Код', key: 'wbsIdx' as const, allowAuto: true },
                          { label: 'Название *', key: 'nameIdx' as const, allowAuto: false },
                          { label: 'Начало *', key: 'startIdx' as const, allowAuto: true },
                          { label: 'Окончание *', key: 'finishIdx' as const, allowAuto: true },
                          { label: 'Бюджет ₽', key: 'budgetIdx' as const, allowAuto: true },
                        ].map((col) => (
                          <div key={col.key}>
                            <label className="block text-[11px] font-semibold text-[#111] mb-1">
                              {col.label}
                            </label>
                            <select
                              value={schedMapping[col.key]}
                              onChange={(e) =>
                                setSchedMapping((m) => ({
                                  ...m,
                                  [col.key]: Number(e.target.value),
                                }))
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[#111]"
                            >
                              {col.allowAuto && <option value={-1}>— авто —</option>}
                              {schedDoc.headers.map((h, i) => (
                                <option key={i} value={i}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>

                      {importedScheduleTasks && (
                        <div className="border border-slate-200 rounded overflow-hidden text-xs">
                          <div className="px-3 py-1.5 bg-blue-50 border-b border-slate-200 flex justify-between font-semibold text-[#111]">
                            <span>
                              Предпросмотр: распознано {importedScheduleTasks.length} строк из «{schedDoc.fileName}»
                            </span>
                            <span className="font-mono tabular-nums">
                              Бюджет: {displayCompactRub(importedScheduleTasks[0]?.budget || 0)}
                            </span>
                          </div>
                          <div className="max-h-36 overflow-y-auto">
                            <table className="w-full text-left border-collapse">
                              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700">
                                <tr>
                                  <th className="py-1 px-2.5">WBS</th>
                                  <th className="py-1 px-2.5">Работа</th>
                                  <th className="py-1 px-2.5">Начало</th>
                                  <th className="py-1 px-2.5">Окончание</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {importedScheduleTasks.slice(0, 8).map((t) => (
                                  <tr key={t.uid}>
                                    <td className="py-1 px-2.5 font-mono text-blue-700">{t.path}</td>
                                    <td className="py-1 px-2.5 text-[#111]">{t.name}</td>
                                    <td className="py-1 px-2.5 font-mono">{formatDateRu(t.start)}</td>
                                    <td className="py-1 px-2.5 font-mono">{formatDateRu(t.finish)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Вариант б) Загрузка ведомости объёмов / сметы + ИИ */}
              {dataOption === 'boq_ai' && (
                <div className="p-4 border border-slate-200 rounded-lg space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#111]">
                        Импорт ведомости объёмов / сметы (Excel / CSV) — ИИ-структурирование
                      </div>
                      <div className="text-xs text-slate-700">
                        ИИ читает строки таблицы, определяет строительные этапы, формирует блоки, работы с объёмами, статьи CBS и накопительную ведомость.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownloadSample('boq')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Пример ведомости объёмов CSV</span>
                    </button>
                  </div>

                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    aria-label="Загрузить ведомость объёмов Excel или CSV"
                    onChange={(e) => handleBoqDocUpload(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#111] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
                  />

                  {boqError && (
                    <div className="text-xs font-semibold text-red-700">{boqError}</div>
                  )}

                  {boqDoc && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs bg-slate-50 p-3 rounded border border-slate-200">
                        {[
                          { label: 'Код', key: 'codeIdx' as const, allowNone: true },
                          { label: 'Раздел', key: 'sectionIdx' as const, allowNone: true },
                          { label: 'Наименование *', key: 'nameIdx' as const, allowNone: false },
                          { label: 'Ед.изм.', key: 'unitIdx' as const, allowNone: true },
                          { label: 'Объём', key: 'qtyIdx' as const, allowNone: true },
                          { label: 'Цена/ед.', key: 'unitPriceIdx' as const, allowNone: true },
                          { label: 'Стоимость ₽', key: 'totalIdx' as const, allowNone: true },
                        ].map((col) => (
                          <div key={col.key}>
                            <label className="block text-[11px] font-semibold text-[#111] mb-1">
                              {col.label}
                            </label>
                            <select
                              value={boqMapping[col.key]}
                              onChange={(e) =>
                                setBoqMapping((m) => ({
                                  ...m,
                                  [col.key]: Number(e.target.value),
                                }))
                              }
                              className="w-full px-1.5 py-1 bg-white border border-slate-300 rounded text-[#111]"
                            >
                              {col.allowNone && <option value={-1}>— авто —</option>}
                              {boqDoc.headers.map((h, i) => (
                                <option key={i} value={i}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>

                      {boqAiDraft && (
                        <div className="border border-emerald-200 rounded overflow-hidden text-xs">
                          <div className="px-3 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap justify-between gap-2 font-semibold text-[#111]">
                            <span>
                              ИИ распознал {boqAiDraft.previewSummary.recognizedRows} позиций → {boqAiDraft.previewSummary.blocksCount} блоков, {boqAiDraft.previewSummary.linksCount} связей FS/SS
                            </span>
                            <span className="font-mono tabular-nums">
                              Сумма: {displayCompactRub(boqAiDraft.previewSummary.totalBudget)}
                            </span>
                          </div>
                          <div className="max-h-44 overflow-y-auto">
                            <table className="w-full text-left border-collapse">
                              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700">
                                <tr>
                                  <th className="py-1.5 px-2.5">Код</th>
                                  <th className="py-1.5 px-2.5">Блок (ИИ)</th>
                                  <th className="py-1.5 px-2.5">Позиция / Работа</th>
                                  <th className="py-1.5 px-2.5">Ед.</th>
                                  <th className="py-1.5 px-2.5 text-right">Объём</th>
                                  <th className="py-1.5 px-2.5 text-right">Стоимость ₽</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {boqAiDraft.cumulativeItems.slice(0, 12).map((c) => (
                                  <tr key={c.id}>
                                    <td className="py-1.5 px-2.5 font-mono text-blue-700">{c.cbsCode}</td>
                                    <td className="py-1.5 px-2.5 text-slate-700">{c.sectionTitle}</td>
                                    <td className="py-1.5 px-2.5 text-[#111] font-medium">{c.name}</td>
                                    <td className="py-1.5 px-2.5 text-slate-700">{c.unit}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                      {formatNumberRu(c.quantity)}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                      {displayCompactRub(c.costNoVat)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Вариант в) ИИ-генерация по описанию объекта */}
              {dataOption === 'ai_generated' && (
                <div className="p-4 border border-emerald-200 rounded-lg space-y-3 bg-emerald-50/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#111] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-emerald-700" />
                        <span>ИИ-каркас по методологии для «{name.trim() || 'Новый объект'}»</span>
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        Учтено: {objectType} · {parsedFloors} эт. · {formatNumberRu(parsedAreaSqm)} м² · {displayCompactRub(parsedBudget)} · {formatDateRu(periodStart)} — {formatDateRu(safeFinish)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiRefreshTick((n) => n + 1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Пересчитать структуру</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 bg-white border border-slate-200 rounded">
                      <div className="text-slate-600">Этапов-блоков</div>
                      <div className="font-bold font-mono text-base text-[#111]">
                        {aiGeneratedDraft.previewSummary.blocksCount}
                      </div>
                    </div>
                    <div className="p-2.5 bg-white border border-slate-200 rounded">
                      <div className="text-slate-600">Работ в графике</div>
                      <div className="font-bold font-mono text-base text-[#111]">
                        {aiGeneratedDraft.previewSummary.leafTasksCount}
                      </div>
                    </div>
                    <div className="p-2.5 bg-white border border-slate-200 rounded">
                      <div className="text-slate-600">Связей FS / SS</div>
                      <div className="font-bold font-mono text-base text-blue-700">
                        {aiGeneratedDraft.previewSummary.linksCount}
                      </div>
                    </div>
                    <div className="p-2.5 bg-white border border-slate-200 rounded">
                      <div className="text-slate-600">Позиций ведомости</div>
                      <div className="font-bold font-mono text-base text-[#111]">
                        {aiGeneratedDraft.cumulativeItems.length}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded max-h-44 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700">
                        <tr>
                          <th className="py-1.5 px-2.5">WBS</th>
                          <th className="py-1.5 px-2.5">Блок / Работа по методологии</th>
                          <th className="py-1.5 px-2.5">Сроки</th>
                          <th className="py-1.5 px-2.5 text-right">Бюджет ₽</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {aiGeneratedDraft.tasks
                          .filter((t) => t.level === 1)
                          .map((b) => (
                            <tr key={b.uid} className="font-medium">
                              <td className="py-1.5 px-2.5 font-mono text-blue-700">{b.path}</td>
                              <td className="py-1.5 px-2.5 text-[#111]">{b.name}</td>
                              <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-700">
                                {formatDateRu(b.start)} — {formatDateRu(b.finish)}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                {displayCompactRub(b.budget)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Вариант г) Копия шаблона */}
              {dataOption === 'template_hospital' && (
                <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 text-xs text-[#111] space-y-1.5">
                  <div className="font-bold">
                    Эталонный график многопрофильного центра ({formatNumberRu(templateStats.tasksCount)} работ)
                  </div>
                  <div className="text-slate-700">
                    Все задачи, связи FS/SS, смета CBS и накопительная ведомость масштабируются под бюджет{' '}
                    <strong className="font-mono">{displayCompactRub(parsedBudget)}</strong> и старт{' '}
                    <strong className="font-mono">{formatDateRu(periodStart)}</strong>.
                  </div>
                </div>
              )}

              {/* Вариант д) Пустой проект */}
              {dataOption === 'empty' && (
                <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 text-xs text-[#111] space-y-1.5">
                  <div className="font-bold">Пустой стартовый проект</div>
                  <div className="text-slate-700">
                    Будут созданы корневой раздел и 5 базовых этапов на период{' '}
                    <strong className="font-mono">
                      {formatDateRu(periodStart)} — {formatDateRu(safeFinish)}
                    </strong>
                    , чтобы донастроить график вручную на шаге 4 или уже в таблице Ганта.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===================== ШАГ 3: ПРОЕКТНОЕ БЮРО — ПРОВЕРКА ЧЕРНОВИКА ===================== */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-[#111]">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-blue-700 shrink-0" />
                  <div>
                    <strong>Ответственный за Шаг 3 — Проектное бюро:</strong> проверьте сформированный <strong>ЧЕРНОВИК</strong> (блоки, работы, предложенные связи FS/SS и предупреждения) перед передачей на утверждение.
                  </div>
                </div>
                {draftAnalysis.noLinksUids.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftTasks((prev) => autoAssignDraftLinks(prev))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer whitespace-nowrap"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>Авто-расставить связи FS/SS</span>
                  </button>
                )}
              </div>

              {/* Warnings / Diagnostics */}
              <div
                className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                  draftAnalysis.warnings.length > 0
                    ? 'bg-amber-50/70 border-amber-300 text-amber-950'
                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    {draftAnalysis.warnings.length > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    )}
                    <span>
                      {draftAnalysis.warnings.length > 0
                        ? `Предупреждения черновика: ${draftAnalysis.warnings.length} (без дат: ${draftAnalysis.noDatesUids.size}, без связей: ${draftAnalysis.noLinksUids.size})`
                        : 'Проверка черновика пройдена: все работы имеют даты и технологические связи FS/SS'}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[#111]">
                    Блоков: {draftBlocks.length} · Работ: {draftLeafTasks.length} · Бюджет:{' '}
                    {displayCompactRub(draftTotalBudget)}
                  </span>
                </div>

                {draftAnalysis.warnings.length > 0 && (
                  <div className="max-h-24 overflow-y-auto space-y-1 pt-1">
                    {draftAnalysis.warnings.slice(0, 8).map((w) => (
                      <div key={w.id} className="flex items-center gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-blue-800">{w.path}</span>
                        <span className="font-semibold text-[#111] truncate max-w-[260px]">
                          {w.taskName}
                        </span>
                        <span className="text-amber-900">— {w.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Draft Tree of Blocks, Tasks & Proposed FS/SS Links */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-[#111]">
                  <span>ЧЕРНОВИК структуры работ (дерево WBS и предложенные связи FS/SS)</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCollapsedDraftBlocks(new Set())}
                      className="text-blue-700 hover:underline cursor-pointer"
                    >
                      Развернуть все
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedDraftBlocks(new Set(draftBlocks.map((b) => b.uid)))
                      }
                      className="text-blue-700 hover:underline cursor-pointer"
                    >
                      Свернуть блоки
                    </button>
                  </div>
                </div>
                <div className="max-h-[340px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                      <tr>
                        <th className="py-2 px-2.5 w-20">WBS</th>
                        <th className="py-2 px-2.5">Блок / Работа</th>
                        <th className="py-2 px-2.5 whitespace-nowrap">План сроки</th>
                        <th className="py-2 px-2.5">Предложенные связи</th>
                        <th className="py-2 px-2.5 text-right">Бюджет ₽</th>
                        <th className="py-2 px-2.5">Проверка</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleDraftRowsStep3.slice(0, 200).map((t) => {
                        const isBlock = t.summary;
                        const isCollapsed = collapsedDraftBlocks.has(t.uid);
                        const hasDateWarn = draftAnalysis.noDatesUids.has(t.uid);
                        const hasLinkWarn = draftAnalysis.noLinksUids.has(t.uid);
                        return (
                          <tr
                            key={t.uid}
                            className={isBlock ? 'bg-slate-50/90 font-bold' : 'hover:bg-slate-50'}
                          >
                            <td className="py-1.5 px-2.5 font-mono text-blue-700 whitespace-nowrap">
                              {t.path}
                            </td>
                            <td className="py-1.5 px-2.5 text-[#111]">
                              <div
                                className="flex items-center gap-1.5"
                                style={{ paddingLeft: `${Math.max(0, t.level - 1) * 14}px` }}
                              >
                                {isBlock && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCollapsedDraftBlocks((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(t.uid)) next.delete(t.uid);
                                        else next.add(t.uid);
                                        return next;
                                      })
                                    }
                                    className="p-0.5 text-slate-600 hover:text-[#111] cursor-pointer"
                                  >
                                    {isCollapsed ? (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <span>{t.name}</span>
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap text-[#111]">
                              {formatDateRu(t.start)} — {formatDateRu(t.finish)}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono text-[11px] text-slate-700">
                              {isBlock ? (
                                '—'
                              ) : t.preds && t.preds.length > 0 ? (
                                t.preds
                                  .map((p) => {
                                    const predTask = draftTaskMap.get(p.uid);
                                    return `${predTask?.path || p.uid} (${p.type})`;
                                  })
                                  .join(', ')
                              ) : (
                                <span className="text-slate-400">нет</span>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {displayCompactRub(t.budget)}
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              {isBlock ? (
                                <span className="text-[11px] text-slate-600">Раздел</span>
                              ) : hasDateWarn ? (
                                <span className="text-[11px] font-semibold text-red-700">
                                  Без дат
                                </span>
                              ) : hasLinkWarn ? (
                                <span className="text-[11px] font-semibold text-amber-800">
                                  Нет связи
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-emerald-700">
                                  Готово
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ===================== ШАГ 4: МЕНЕДЖЕР И РП — ДОРАБОТКА И УТВЕРЖДЕНИЕ ===================== */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <strong>Ответственные за Шаг 4 — Менеджер и руководитель проекта:</strong> уточните сроки работ, связи FS/SS, назначьте ответственных и подрядчиков, после чего утвердите проект.
                  </div>
                </div>
                <span className="font-mono font-bold tabular-nums text-[#111]">
                  {formatNumberRu(draftLeafTasks.length)} работ · {displayCompactRub(draftTotalBudget)}
                </span>
              </div>

              {/* Project Passport Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-600">Объект и тип</div>
                  <div className="font-bold text-[#111] truncate">{name.trim()}</div>
                  <div className="text-[11px] text-slate-700 truncate">{objectType}</div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-600">Габариты</div>
                  <div className="font-bold font-mono text-[#111] tabular-nums">
                    {parsedFloors} эт. · {formatNumberRu(parsedAreaSqm)} м²
                  </div>
                  <div className="text-[11px] text-slate-700 truncate">
                    {customer.trim() || 'Заказчик проекта'}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-600">Период графика</div>
                  <div className="font-bold font-mono text-[#111] tabular-nums">
                    {formatDateRu(draftTasks[0]?.start || periodStart)} —{' '}
                    {formatDateRu(draftTasks[0]?.finish || safeFinish)}
                  </div>
                  <div className="text-[11px] text-slate-700">
                    Статей сметы CBS: {draftEstimateLines.length}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-600">Накопительная ведомость</div>
                  <div className="font-bold font-mono text-[#111] tabular-nums">
                    {draftCumulativeItems.length > 0
                      ? `${draftCumulativeItems.length} позиций`
                      : 'Авто при копировании'}
                  </div>
                  <div className="text-[11px] text-slate-700">
                    Предупреждений: {draftAnalysis.warnings.length}
                  </div>
                </div>
              </div>

              {/* Filter + Bulk Assignment Bar */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#111]">Блок:</span>
                  <select
                    value={step4BlockFilter === 'all' ? 'all' : String(step4BlockFilter)}
                    onChange={(e) =>
                      setStep4BlockFilter(
                        e.target.value === 'all' ? 'all' : Number(e.target.value)
                      )
                    }
                    className="px-2 py-1 bg-white border border-slate-300 rounded text-[#111] font-medium"
                  >
                    <option value="all">Все блоки ({draftLeafTasks.length} работ)</option>
                    {draftBlocks.map((b) => (
                      <option key={b.uid} value={b.uid}>
                        {b.path} {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-700 font-semibold">Массово:</span>
                  <select
                    aria-label="Ответственный для массового назначения"
                    value={bulkResponsibleId}
                    onChange={(e) => setBulkResponsibleId(e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-300 rounded text-[#111]"
                  >
                    {teamOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Подрядчик для массового назначения"
                    value={bulkContractorId}
                    onChange={(e) => setBulkContractorId(e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-300 rounded text-[#111]"
                  >
                    {contractorOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleBulkAssign}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-blue-600 text-white font-semibold rounded cursor-pointer whitespace-nowrap"
                  >
                    Назначить на блок
                  </button>
                </div>
              </div>

              {/* Editable Finalization Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="max-h-[300px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                      <tr>
                        <th className="py-2 px-2">WBS</th>
                        <th className="py-2 px-2 min-w-[200px]">Работа</th>
                        <th className="py-2 px-2">Начало</th>
                        <th className="py-2 px-2">Окончание</th>
                        <th className="py-2 px-2 min-w-[160px]">Связи (FS/SS)</th>
                        <th className="py-2 px-2">Ответственный</th>
                        <th className="py-2 px-2">Подрядчик</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {step4EditableLeaves.slice(0, 60).map((t) => (
                        <tr key={t.uid} className="hover:bg-slate-50/80">
                          <td className="py-1.5 px-2 font-mono text-blue-700 whitespace-nowrap">
                            {t.path}
                          </td>
                          <td className="py-1.5 px-2 font-medium text-[#111]">
                            {t.name}
                          </td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <DatePickerButton
                              value={t.start}
                              ariaLabel={`Начало ${t.name}`}
                              onChange={(iso) => handleDraftTaskDateEdit(t.uid, 'start', iso)}
                            />
                          </td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <DatePickerButton
                              value={t.finish}
                              min={t.start}
                              ariaLabel={`Окончание ${t.name}`}
                              onChange={(iso) => handleDraftTaskDateEdit(t.uid, 'finish', iso)}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {(t.preds || []).map((p) => {
                                const pred = draftTaskMap.get(p.uid);
                                return (
                                  <span
                                    key={`${p.uid}-${p.type}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[11px]"
                                  >
                                    <span>
                                      {pred?.path || p.uid} {p.type}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveDraftPred(t.uid, p.uid)}
                                      className="text-slate-500 hover:text-red-700 cursor-pointer"
                                      title="Удалить связь"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </span>
                                );
                              })}
                              {addingLinkForUid === t.uid ? (
                                <div className="flex items-center gap-1 mt-1">
                                  <select
                                    value={newPredUid}
                                    onChange={(e) => setNewPredUid(Number(e.target.value))}
                                    className="px-1 py-0.5 border border-slate-300 rounded text-[11px] max-w-[110px]"
                                  >
                                    <option value={0}>Предшеств...</option>
                                    {draftLeafTasks
                                      .filter((c) => c.uid !== t.uid)
                                      .slice(0, 40)
                                      .map((c) => (
                                        <option key={c.uid} value={c.uid}>
                                          {c.path} {c.name.slice(0, 22)}
                                        </option>
                                      ))}
                                  </select>
                                  <select
                                    value={newPredType}
                                    onChange={(e) => setNewPredType(e.target.value as LinkType)}
                                    className="px-1 py-0.5 border border-slate-300 rounded text-[11px]"
                                  >
                                    <option value="FS">FS</option>
                                    <option value="SS">SS</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleAddDraftPred(t.uid)}
                                    className="px-1.5 py-0.5 bg-blue-600 text-white rounded text-[11px] cursor-pointer"
                                  >
                                    ОК
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingLinkForUid(t.uid);
                                    setNewPredUid(0);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 border border-blue-200 rounded cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Связь</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              aria-label={`Ответственный ${t.name}`}
                              value={t.responsibleId}
                              onChange={(e) =>
                                handleDraftTaskAssign(t.uid, { responsibleId: e.target.value })
                              }
                              className="px-1.5 py-1 bg-white border border-slate-300 rounded text-[11px] max-w-[135px]"
                            >
                              {teamOptions.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              aria-label={`Подрядчик ${t.name}`}
                              value={t.contractorId}
                              onChange={(e) =>
                                handleDraftTaskAssign(t.uid, { contractorId: e.target.value })
                              }
                              className="px-1.5 py-1 bg-white border border-slate-300 rounded text-[11px] max-w-[135px]"
                            >
                              {contractorOptions.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {step4EditableLeaves.length > 60 && (
                  <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-700">
                    Показаны первые 60 работ выбранного блока из {step4EditableLeaves.length}. Используйте фильтр по блокам выше или редактируйте полный график после утверждения.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (step > 1 ? goToStep((step - 1) as 1 | 2 | 3 | 4) : resetAndClose())}
            className="px-3.5 py-2 text-xs font-semibold text-[#111] bg-white border border-slate-300 hover:bg-slate-100 rounded cursor-pointer"
          >
            {step > 1 ? '← Назад' : 'Отмена'}
          </button>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <button
                type="button"
                disabled={!canGoStep2}
                onClick={() => goToStep(2)}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer"
              >
                Передать проектному бюро →
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                disabled={!canGoStep3}
                onClick={() => goToStep(3)}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer"
              >
                Сформировать черновик →
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                onClick={() => goToStep(4)}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
              >
                Подтвердить черновик →
              </button>
            )}
            {step === 4 && (
              <button
                type="button"
                onClick={handleApproveSubmit}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Утвердить проект</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
