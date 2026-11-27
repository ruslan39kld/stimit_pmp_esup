import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  FolderPlus,
  GitBranch,
  Layers,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import { ESTIMATE_LINES } from '../data/staticData';
import type {
  ConstructionSpecItem,
  CumulativeEstimateItem,
  EstimateLine,
  ProjectSourceType,
  Task,
} from '../types/project';
import {
  autoDetectBoqMapping,
  autoDetectScheduleMapping,
  buildSampleCsvDownload,
  convertRowsToTasks,
  parseExcelOrCsvFile,
} from '../utils/documentImport';
import {
  REPORT_DATE,
  formatDateRu,
  formatNumberRu,
} from '../utils/projectEngine';
import {
  OBJECT_TYPE_OPTIONS,
  analyzeDraftSchedule,
  autoAssignDraftLinks,
  buildDraftFromBoqDocument,
  generateAiScheduleFromObjectParams,
} from '../utils/projectGenerator';
import { DatePickerButton } from './DatePickerPopover';
import { MethodologyPanel } from './MethodologyPanel';
import type { NewProjectWizardPayload } from './NewProjectWizardModal';

export interface BureauProjectDraft {
  id: string;
  name: string;
  customer: string;
  objectType: string;
  floors: number;
  areaSqm: number;
  periodStart: string;
  periodFinish: string;
  budget: number;
  description: string;
  sourceLabel: string;
  sourceType: ProjectSourceType;
  fileName?: string;
  createdAt: string;
  tasks: Task[];
  estimateLines: EstimateLine[];
  cumulativeItems: CumulativeEstimateItem[];
  specs: ConstructionSpecItem[];
  linksAutoAssigned?: boolean;
  published?: boolean;
}

interface BureauIntakeViewProps {
  drafts: BureauProjectDraft[];
  onAddDraft: (draft: BureauProjectDraft) => void;
  onUpdateDraft: (draftId: string, updater: (d: BureauProjectDraft) => BureauProjectDraft) => void;
  onDeleteDraft: (draftId: string) => void;
  onPublishDraft: (payload: NewProjectWizardPayload, draftId: string) => void;
  onOpenWizard: () => void;
}

function triggerCsvDownload(filename: string, content: string) {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function createInitialBureauDraft(): BureauProjectDraft {
  const generated = generateAiScheduleFromObjectParams({
    projectName: 'Поликлиника №4, г. Заречный (черновик)',
    objectType: OBJECT_TYPE_OPTIONS[0],
    floors: 4,
    areaSqm: 8400,
    periodStart: '2025-03-01',
    periodFinish: '2026-09-30',
    budget: 1_850_000_000,
    description: 'Амбулаторно-поликлинический корпус на 450 посещений в смену (демо-черновик проектного бюро).',
  });

  return {
    id: 'draft-clinic-demo',
    name: 'Поликлиника №4, г. Заречный (черновик)',
    customer: 'ГКУ «Стройзаказчик-Демо»',
    objectType: OBJECT_TYPE_OPTIONS[0],
    floors: 4,
    areaSqm: 8400,
    periodStart: '2025-03-01',
    periodFinish: '2026-09-30',
    budget: generated.previewSummary.totalBudget,
    description: 'Амбулаторно-поликлинический корпус на 450 посещений в смену (демо-черновик проектного бюро).',
    sourceLabel: 'ИИ-каркас по параметрам',
    sourceType: 'ai_generated',
    createdAt: formatDateRu(REPORT_DATE),
    tasks: generated.tasks,
    estimateLines: generated.estimateLines,
    cumulativeItems: generated.cumulativeItems,
    specs: generated.specs,
  };
}

export function BureauIntakeView({
  drafts,
  onAddDraft,
  onUpdateDraft,
  onDeleteDraft,
  onPublishDraft,
  onOpenWizard,
}: BureauIntakeViewProps) {
  const { displayCompactRub } = useDisplayPreferences();

  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(
    drafts[0]?.id ?? null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Quick object intake form state
  const [objName, setObjName] = useState('Детский сад на 280 мест (демо)');
  const [objCustomer, setObjCustomer] = useState('УКС «Развитие-Демо»');
  const [objType, setObjType] = useState<string>(OBJECT_TYPE_OPTIONS[2]);
  const [objFloors, setObjFloors] = useState(3);
  const [objArea, setObjArea] = useState(5200);
  const [objBudgetMln, setObjBudgetMln] = useState(980);
  const [objStart, setObjStart] = useState('2025-04-01');
  const [objFinish, setObjFinish] = useState('2026-08-31');
  const [objDesc, setObjDesc] = useState(
    'Типовое здание с бассейном, пищеблоком, благоустройством и наружными сетями.'
  );

  const scheduleInputRef = useRef<HTMLInputElement | null>(null);
  const boqInputRef = useRef<HTMLInputElement | null>(null);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === selectedDraftId) ?? drafts[0] ?? null,
    [drafts, selectedDraftId]
  );

  const diagnostics = useMemo(() => {
    if (!activeDraft) return null;
    const analysis = analyzeDraftSchedule(activeDraft.tasks);
    const blocksCount = activeDraft.tasks.filter((t) => t.summary && t.level > 0).length;
    const leafTasks = activeDraft.tasks.filter((t) => !t.summary);
    const linksCount = leafTasks.reduce((s, t) => s + (t.preds?.length ?? 0), 0);
    const totalBudget = leafTasks.reduce((s, t) => s + t.budget, 0);
    return {
      ...analysis,
      blocksCount,
      leafCount: leafTasks.length,
      linksCount,
      totalBudget,
      previewRows: activeDraft.tasks.filter((t) => t.level > 0).slice(0, 14),
    };
  }, [activeDraft]);

  const handleScheduleUpload = async (file: File) => {
    setUploadError(null);
    setStatusMessage(null);
    try {
      const parsed = await parseExcelOrCsvFile(file);
      const mapping = autoDetectScheduleMapping(parsed.headers);
      const cleanTitle = file.name.replace(/\.(xlsx|xls|csv)$/i, '') || objName;
      const tasks = convertRowsToTasks({
        projectName: cleanTitle,
        rows: parsed.rows,
        mapping,
        defaultStart: objStart,
        defaultFinish: objFinish,
        estimateLines: ESTIMATE_LINES,
      });
      if (tasks.length <= 1) {
        throw new Error('Не удалось распознать строки работ в файле графика.');
      }
      const rootBudget = tasks[0]?.budget || objBudgetMln * 1_000_000;
      const id = `draft-sch-${Date.now().toString(36)}`;
      const draft: BureauProjectDraft = {
        id,
        name: cleanTitle,
        customer: objCustomer,
        objectType: objType,
        floors: objFloors,
        areaSqm: objArea,
        periodStart: tasks[0]?.start || objStart,
        periodFinish: tasks[0]?.finish || objFinish,
        budget: rootBudget,
        description: `Загружено из файла графика ${parsed.fileName} (лист «${parsed.sheetName}»).`,
        sourceLabel: 'Готовый график (Excel/CSV)',
        sourceType: 'documents',
        fileName: parsed.fileName,
        createdAt: formatDateRu(REPORT_DATE),
        tasks,
        estimateLines: ESTIMATE_LINES.map((l) => ({ ...l })),
        cumulativeItems: [],
        specs: [],
      };
      onAddDraft(draft);
      setSelectedDraftId(id);
      setStatusMessage(
        `Файл «${parsed.fileName}» обработан: распознано ${tasks.length - 1} работ.`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Ошибка чтения файла графика.'
      );
    }
  };

  const handleBoqUpload = async (file: File) => {
    setUploadError(null);
    setStatusMessage(null);
    try {
      const parsed = await parseExcelOrCsvFile(file);
      const mapping = autoDetectBoqMapping(parsed.headers);
      const cleanTitle = file.name.replace(/\.(xlsx|xls|csv)$/i, '') || objName;
      const generated = buildDraftFromBoqDocument({
        projectName: cleanTitle,
        rows: parsed.rows,
        mapping,
        periodStart: objStart,
        periodFinish: objFinish,
        fallbackBudget: objBudgetMln * 1_000_000,
      });
      if (generated.tasks.length <= 1) {
        throw new Error('Не удалось распознать позиции ведомости объёмов.');
      }
      const id = `draft-boq-${Date.now().toString(36)}`;
      const draft: BureauProjectDraft = {
        id,
        name: cleanTitle,
        customer: objCustomer,
        objectType: objType,
        floors: objFloors,
        areaSqm: objArea,
        periodStart: generated.tasks[0]?.start || objStart,
        periodFinish: generated.tasks[0]?.finish || objFinish,
        budget: generated.previewSummary.totalBudget,
        description: `Сформировано по ведомости объёмов ${parsed.fileName} (${generated.cumulativeItems.length} позиций).`,
        sourceLabel: 'Ведомость объёмов (Excel/CSV)',
        sourceType: 'boq_ai',
        fileName: parsed.fileName,
        createdAt: formatDateRu(REPORT_DATE),
        tasks: generated.tasks,
        estimateLines: generated.estimateLines,
        cumulativeItems: generated.cumulativeItems,
        specs: generated.specs,
      };
      onAddDraft(draft);
      setSelectedDraftId(id);
      setStatusMessage(
        `Ведомость «${parsed.fileName}» обработана: ${generated.previewSummary.blocksCount} блоков, ${generated.previewSummary.leafTasksCount} работ, ${generated.cumulativeItems.length} позиций сметы.`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Ошибка чтения ведомости объёмов.'
      );
    }
  };

  const handleGenerateFromParams = () => {
    setUploadError(null);
    setStatusMessage(null);
    const budgetRub = Math.max(10_000_000, Math.round(objBudgetMln * 1_000_000));
    const generated = generateAiScheduleFromObjectParams({
      projectName: objName.trim() || 'Новый объект (черновик)',
      objectType: objType,
      floors: objFloors,
      areaSqm: objArea,
      periodStart: objStart,
      periodFinish: objFinish >= objStart ? objFinish : objStart,
      budget: budgetRub,
      description: objDesc,
    });
    const id = `draft-ai-${Date.now().toString(36)}`;
    const draft: BureauProjectDraft = {
      id,
      name: objName.trim() || 'Новый объект (черновик)',
      customer: objCustomer.trim() || 'Заказчик (демо)',
      objectType: objType,
      floors: objFloors,
      areaSqm: objArea,
      periodStart: objStart,
      periodFinish: objFinish >= objStart ? objFinish : objStart,
      budget: generated.previewSummary.totalBudget,
      description: objDesc,
      sourceLabel: 'ИИ-каркас по параметрам',
      sourceType: 'ai_generated',
      createdAt: formatDateRu(REPORT_DATE),
      tasks: generated.tasks,
      estimateLines: generated.estimateLines,
      cumulativeItems: generated.cumulativeItems,
      specs: generated.specs,
    };
    onAddDraft(draft);
    setSelectedDraftId(id);
    setStatusMessage(
      `Сформирован черновик «${draft.name}»: ${generated.previewSummary.blocksCount} блоков, ${generated.previewSummary.leafTasksCount} работ, ${generated.previewSummary.linksCount} связей FS/SS.`
    );
  };

  const handleAutoLinkActiveDraft = () => {
    if (!activeDraft) return;
    const linked = autoAssignDraftLinks(activeDraft.tasks);
    onUpdateDraft(activeDraft.id, (d) => ({
      ...d,
      tasks: linked,
      linksAutoAssigned: true,
    }));
    setStatusMessage(
      `Для черновика «${activeDraft.name}» автоматически проставлены недостающие связи FS/SS.`
    );
  };

  const handlePublish = (draft: BureauProjectDraft) => {
    const payload: NewProjectWizardPayload = {
      name: draft.name.replace(/\s*\(черновик\)$/i, ''),
      customer: draft.customer,
      objectType: draft.objectType,
      floors: draft.floors,
      areaSqm: draft.areaSqm,
      description: draft.description,
      periodStart: draft.periodStart,
      periodFinish: draft.periodFinish,
      budget: draft.budget,
      sourceType: draft.sourceType,
      estimateLines: draft.estimateLines,
      generatedTasks: draft.tasks,
      generatedCumulativeItems: draft.cumulativeItems,
      generatedSpecs: draft.specs,
    };
    onPublishDraft(payload, draft.id);
    setStatusMessage(
      `Черновик «${draft.name}» передан в портфель для работы Руководителя проекта и Менеджера.`
    );
  };

  const taskParentMap = useMemo(() => {
    const map = new Map<number, string>();
    if (!activeDraft) return map;
    const byUid = new Map<number, Task>(activeDraft.tasks.map((t) => [t.uid, t]));
    for (const t of activeDraft.tasks) {
      if (t.pid !== null && t.pid !== 1) {
        map.set(t.uid, byUid.get(t.pid)?.name || '');
      }
    }
    return map;
  }, [activeDraft]);

  return (
    <div className="space-y-4 text-[#111]">
      <MethodologyPanel moduleId="intake" />

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-blue-600" />
            <h1 className="text-lg font-bold text-[#111]">
              Загрузка исходных данных и черновики проектов
            </h1>
          </div>
          <p className="text-xs text-slate-700 mt-0.5">
            Рабочее место проектного бюро: выберите источник данных, проверьте статус распознавания и передайте черновик на утверждение в портфель.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWizard}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-4 h-4" />
          <span>Открыть 4-шаговый мастер</span>
        </button>
      </div>

      {uploadError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{uploadError}</span>
        </div>
      )}

      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* 1. Что загрузить и куда */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#111]">
            1. Что загрузить и куда
          </h2>
          <span className="text-xs text-slate-700">
            Поддерживаются форматы .xlsx, .xls, .csv (UTF-8 / Windows-1251)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Schedule Upload */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111]">
                <FileUp className="w-4 h-4 text-blue-600" />
                <span>Готовый график работ</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Загрузите календарный график из Excel, MS Project (CSV) или 1С: колонки WBS, наименование, старт, финиш и стоимость.
              </p>
            </div>
            <div className="space-y-2">
              <input
                ref={scheduleInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleScheduleUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => scheduleInputRef.current?.click()}
                className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Загрузить график (Excel / CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = buildSampleCsvDownload('schedule');
                  triggerCsvDownload(s.filename, s.content);
                }}
                className="w-full py-1.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-[#111] text-xs font-medium rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать шаблон графика (.csv)</span>
              </button>
            </div>
          </div>

          {/* Card 2: BOQ / Estimate Upload */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111]">
                <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                <span>Ведомость объёмов / смета</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Загрузите спецификацию или смету (ВОР / КС): система сгруппирует строки по этапам, создаст работы, связи и накопительную ведомость.
              </p>
            </div>
            <div className="space-y-2">
              <input
                ref={boqInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBoqUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => boqInputRef.current?.click()}
                className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Загрузить смету / ВОР (Excel / CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = buildSampleCsvDownload('boq');
                  triggerCsvDownload(s.filename, s.content);
                }}
                className="w-full py-1.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-[#111] text-xs font-medium rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать шаблон ведомости (.csv)</span>
              </button>
            </div>
          </div>

          {/* Card 3: AI Parametric Intake */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111]">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Быстрый каркас по параметрам</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Название объекта
                  </label>
                  <input
                    type="text"
                    value={objName}
                    onChange={(e) => setObjName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Тип объекта
                  </label>
                  <select
                    value={objType}
                    onChange={(e) => setObjType(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded text-[#111] outline-none focus:border-blue-600"
                  >
                    {OBJECT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Этажность
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={objFloors}
                    onChange={(e) => setObjFloors(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded text-[#111]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Лимит, млн ₽
                  </label>
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={objBudgetMln}
                    onChange={(e) => setObjBudgetMln(Math.max(10, Number(e.target.value) || 100))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded text-[#111]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Старт
                  </label>
                  <DatePickerButton value={objStart} onChange={setObjStart} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Окончание
                  </label>
                  <DatePickerButton value={objFinish} onChange={setObjFinish} />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleGenerateFromParams}
              className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Сформировать черновик</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Статус обработки выбранного черновика */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111]">
              2. Статус обработки{activeDraft ? ` — «${activeDraft.name}»` : ''}
            </h2>
            {activeDraft && (
              <p className="text-xs text-slate-700 mt-0.5">
                Источник: {activeDraft.sourceLabel}
                {activeDraft.fileName ? ` · Файл: ${activeDraft.fileName}` : ''} · Подготовлен {activeDraft.createdAt}
              </p>
            )}
          </div>
          {activeDraft && diagnostics && diagnostics.noLinksUids.size > 0 && (
            <button
              type="button"
              onClick={handleAutoLinkActiveDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded cursor-pointer"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Авторасставить связи FS/SS ({diagnostics.noLinksUids.size})</span>
            </button>
          )}
        </div>

        {!activeDraft || !diagnostics ? (
          <div className="p-8 text-center text-xs text-slate-700">
            Загрузите файл или сформируйте черновик в блоке выше, чтобы проверить статус распознавания.
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-md p-3">
                <div className="text-xs text-slate-700">Блоки / Работы</div>
                <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
                  {diagnostics.blocksCount} / {formatNumberRu(diagnostics.leafCount)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-md p-3">
                <div className="text-xs text-slate-700">Связи FS / SS</div>
                <div className="mt-1 text-xl font-bold font-mono text-blue-700 tabular-nums">
                  {formatNumberRu(diagnostics.linksCount)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-md p-3">
                <div className="text-xs text-slate-700">Бюджет черновика</div>
                <div className="mt-1 text-xl font-bold font-mono text-[#111] tabular-nums">
                  {displayCompactRub(diagnostics.totalBudget)}
                </div>
              </div>
              <div
                className={`border rounded-md p-3 ${
                  diagnostics.warnings.length > 0
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-emerald-300 bg-emerald-50/70'
                }`}
              >
                <div className="text-xs text-slate-700">Предупреждения</div>
                <div
                  className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                    diagnostics.warnings.length > 0 ? 'text-amber-900' : 'text-emerald-800'
                  }`}
                >
                  {diagnostics.warnings.length === 0
                    ? '0 (Готов)'
                    : formatNumberRu(diagnostics.warnings.length)}
                </div>
              </div>
            </div>

            {diagnostics.warnings.length > 0 && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3 space-y-1.5">
                <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                  <span>Замечания к черновику ({diagnostics.warnings.length})</span>
                </div>
                <ul className="space-y-1 text-xs text-amber-950">
                  {diagnostics.warnings.slice(0, 5).map((w) => (
                    <li key={w.id} className="font-mono">
                      {w.path} · {w.taskName} — {w.message}
                    </li>
                  ))}
                  {diagnostics.warnings.length > 5 && (
                    <li className="text-slate-700">
                      и ещё {diagnostics.warnings.length - 5} замечаний...
                    </li>
                  )}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                    <th className="py-2 px-3">WBS</th>
                    <th className="py-2 px-3">Работа / Этап</th>
                    <th className="py-2 px-3">Блок</th>
                    <th className="py-2 px-3">План старт</th>
                    <th className="py-2 px-3">План ок.</th>
                    <th className="py-2 px-3 text-right">Связи</th>
                    <th className="py-2 px-3 text-right">Бюджет</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {diagnostics.previewRows.map((row) => (
                    <tr
                      key={row.uid}
                      className={row.summary ? 'bg-slate-50/70 font-semibold' : ''}
                    >
                      <td className="py-1.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {row.path}
                      </td>
                      <td className="py-1.5 px-3 text-[#111]">{row.name}</td>
                      <td className="py-1.5 px-3 text-slate-700">
                        {taskParentMap.get(row.uid) || '—'}
                      </td>
                      <td className="py-1.5 px-3 font-mono whitespace-nowrap tabular-nums">
                        {formatDateRu(row.start)}
                      </td>
                      <td className="py-1.5 px-3 font-mono whitespace-nowrap tabular-nums">
                        {formatDateRu(row.finish)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {row.preds?.length ?? 0}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {displayCompactRub(row.budget)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 3. Черновики проектов */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-[#111]">
              3. Черновики проектов в текущей сессии ({drafts.length})
            </h2>
          </div>
          <span className="text-xs text-slate-700">
            После передачи в портфель график, смету и риски ведут РП и Менеджер
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {drafts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-700">
              Черновиков пока нет — загрузите файл или сформируйте новый каркас выше.
            </div>
          ) : (
            drafts.map((draft) => {
              const leafCount = draft.tasks.filter((t) => !t.summary).length;
              const isSelected = activeDraft?.id === draft.id;
              const warnCount = analyzeDraftSchedule(draft.tasks).warnings.length;
              return (
                <div
                  key={draft.id}
                  className={`p-4 flex flex-wrap items-center justify-between gap-3 ${
                    isSelected ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="space-y-1 min-w-[260px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#111]">{draft.name}</span>
                      {draft.published ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 border border-emerald-300 text-emerald-800 rounded">
                          Передан в портфель
                        </span>
                      ) : warnCount > 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 border border-amber-300 text-amber-900 rounded">
                          Предупреждений: {warnCount}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 border border-blue-200 text-blue-800 rounded">
                          Готов к передаче
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-700 font-mono tabular-nums">
                      {draft.sourceLabel} · {formatNumberRu(leafCount)} работ ·{' '}
                      {formatDateRu(draft.periodStart)} — {formatDateRu(draft.periodFinish)} ·{' '}
                      {displayCompactRub(draft.budget)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDraftId(draft.id)}
                      className={`px-3 py-1.5 text-xs font-semibold border rounded cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50 border-blue-500 text-blue-800'
                          : 'bg-white border-slate-300 text-[#111] hover:bg-slate-50'
                      }`}
                    >
                      {isSelected ? 'Открыт в статусе' : 'Проверить статус'}
                    </button>

                    <button
                      type="button"
                      disabled={draft.published}
                      onClick={() => handlePublish(draft)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white rounded cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {draft.published ? 'В портфеле' : 'Передать в портфель'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteDraft(draft.id)}
                      title="Удалить черновик"
                      className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
