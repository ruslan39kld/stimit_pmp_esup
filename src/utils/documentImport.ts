import * as XLSX from 'xlsx';
import type { EstimateLine, Task } from '../types/project';
import {
  REPORT_DATE,
  addDaysIso,
  diffDaysIso,
  recalculateSummaries,
} from './projectEngine';

export interface ParsedTabularDocument {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface EstimateColumnMapping {
  nameIdx: number;
  priceIdx: number;
  chapterIdx: number;
  codeIdx: number;
}

export interface ScheduleColumnMapping {
  wbsIdx: number;
  nameIdx: number;
  startIdx: number;
  finishIdx: number;
  budgetIdx: number;
}

export interface BoqColumnMapping {
  codeIdx: number;
  sectionIdx: number;
  nameIdx: number;
  unitIdx: number;
  qtyIdx: number;
  unitPriceIdx: number;
  totalIdx: number;
}

function normalizeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).trim();
}

export async function parseExcelOrCsvFile(file: File): Promise<ParsedTabularDocument> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    const buf = await file.arrayBuffer();
    // Try UTF-8 first, fallback to windows-1251 if replacement char detected
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('\uFFFD')) {
      try {
        text = new TextDecoder('windows-1251').decode(buf);
      } catch {
        // keep utf-8
      }
    }
    workbook = XLSX.read(text, { type: 'string', cellDates: true });
  } else {
    const buf = await file.arrayBuffer();
    workbook = XLSX.read(buf, { type: 'array', cellDates: true });
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Файл не содержит листов данных.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  const nonEmptyRows = rawMatrix
    .map((row) => row.map(normalizeCell))
    .filter((row) => row.some((c) => c !== ''));

  if (nonEmptyRows.length < 2) {
    throw new Error('В таблице должно быть минимум 2 строки: заголовок и хотя бы 1 строка данных.');
  }

  const headerRow = nonEmptyRows[0];
  const colCount = Math.max(headerRow.length, ...nonEmptyRows.slice(1).map((r) => r.length));
  const headers = Array.from({ length: colCount }, (_, idx) => {
    const raw = headerRow[idx] || '';
    return raw || `Колонка ${idx + 1}`;
  });

  const rows = nonEmptyRows.slice(1).map((r) =>
    Array.from({ length: colCount }, (_, idx) => r[idx] || '')
  );

  return {
    fileName: file.name,
    sheetName,
    headers,
    rows,
  };
}

export function autoDetectEstimateMapping(headers: string[]): EstimateColumnMapping {
  const findIdx = (patterns: RegExp[], fallback: number): number => {
    const found = headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
    return found !== -1 ? found : fallback;
  };

  return {
    codeIdx: findIdx([/код|шифр|№|номер|code/], -1),
    chapterIdx: findIdx([/раздел|глава|категор|chapter|section/], -1),
    nameIdx: findIdx([/наимен|назван|позиц|работ|стать|name|title/], 0),
    priceIdx: findIdx([/цена|стоим|сумм|итого|бюджет|price|amount|cost/], headers.length > 1 ? 1 : -1),
  };
}

export function autoDetectScheduleMapping(headers: string[]): ScheduleColumnMapping {
  const findIdx = (patterns: RegExp[], fallback: number): number => {
    const found = headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
    return found !== -1 ? found : fallback;
  };

  return {
    wbsIdx: findIdx([/wbs|идр|код|иерарх|№|номер/], headers.length >= 4 ? 0 : -1),
    nameIdx: findIdx([/наимен|назван|работ|задач|name|task/], headers.length >= 4 ? 1 : 0),
    startIdx: findIdx([/начал|старт|start|begin/], Math.min(headers.length - 1, 2)),
    finishIdx: findIdx([/оконч|конец|финиш|finish|end/], Math.min(headers.length - 1, 3)),
    budgetIdx: findIdx([/цена|стоим|бюджет|сумм|budget|cost/], -1),
  };
}

export function autoDetectBoqMapping(headers: string[]): BoqColumnMapping {
  const findIdx = (patterns: RegExp[], fallback: number): number => {
    const found = headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
    return found !== -1 ? found : fallback;
  };

  return {
    codeIdx: findIdx([/код|шифр|cbs|wbs|№|номер|code/], -1),
    sectionIdx: findIdx([/раздел|блок|глава|этап|section|chapter/], -1),
    nameIdx: findIdx([/наимен|назван|позиц|работ|матер|name|title/], 0),
    unitIdx: findIdx([/ед\.?\s*изм|единиц|unit|изм/], -1),
    qtyIdx: findIdx([/кол-?во|колич|объ[её]м|qty|quantity|volume/], -1),
    unitPriceIdx: findIdx([/цена|расцен|за ед|unit\s*price|rate/], -1),
    totalIdx: findIdx([/стоим|сумм|итого|всего|бюджет|amount|total|cost/], headers.length > 1 ? headers.length - 1 : -1),
  };
}

export function parseNumberFromCell(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/\s+/g, '')
    .replace(/[₽руб\.]/gi, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

export function parseDateToIsoFlexible(raw: string, fallbackIso: string): string {
  const s = (raw || '').trim();
  if (!s) return fallbackIso;

  // ISO YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD.MM.YYYY or DD/MM/YYYY
  const ruMatch = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (ruMatch) {
    const yr = ruMatch[3].length === 2 ? `20${ruMatch[3]}` : ruMatch[3];
    return `${yr}-${ruMatch[2].padStart(2, '0')}-${ruMatch[1].padStart(2, '0')}`;
  }

  // Excel serial number (e.g. 45678)
  const num = Number(s);
  if (Number.isFinite(num) && num > 25000 && num < 80000) {
    const epoch = Date.UTC(1899, 11, 30);
    const d = new Date(epoch + Math.round(num) * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  return fallbackIso;
}

export function convertRowsToEstimateLines(
  rows: string[][],
  mapping: EstimateColumnMapping
): EstimateLine[] {
  if (mapping.nameIdx < 0) return [];
  const out: EstimateLine[] = [];

  rows.forEach((row, idx) => {
    const name = (row[mapping.nameIdx] || '').trim();
    if (!name) return;
    const chapter =
      mapping.chapterIdx >= 0 && row[mapping.chapterIdx]
        ? row[mapping.chapterIdx].trim()
        : 'Глава 2. СМР';
    const code =
      mapping.codeIdx >= 0 && row[mapping.codeIdx]
        ? row[mapping.codeIdx].trim()
        : `СМ-${idx + 1}`;
    const plannedBudget =
      mapping.priceIdx >= 0 ? parseNumberFromCell(row[mapping.priceIdx] || '') : 0;

    out.push({
      id: `est-imp-${idx + 1}-${Date.now().toString(36).slice(-3)}`,
      code,
      chapter,
      name,
      plannedBudget,
    });
  });

  return out;
}

export function convertRowsToTasks(args: {
  projectName: string;
  rows: string[][];
  mapping: ScheduleColumnMapping;
  defaultStart: string;
  defaultFinish: string;
  estimateLines: EstimateLine[];
}): Task[] {
  const { projectName, rows, mapping, defaultStart, defaultFinish, estimateLines } = args;
  if (mapping.nameIdx < 0) return [];

  const rootTask: Task = {
    uid: 1,
    pid: null,
    level: 0,
    path: '1',
    name: projectName,
    start: defaultStart || REPORT_DATE,
    finish: defaultFinish || addDaysIso(REPORT_DATE, 180),
    durationDays: 1,
    progress: 0,
    summary: true,
    milestone: false,
    critical: true,
    contractorId: 'gen',
    responsibleId: 'pm',
    budget: 0,
    fact: 0,
    preds: [],
  };

  const importedTasks: Task[] = [rootTask];
  const pathToUid = new Map<string, number>([['1', 1]]);

  rows.forEach((row, idx) => {
    const name = (row[mapping.nameIdx] || '').trim();
    if (!name) return;

    const rawWbs = mapping.wbsIdx >= 0 ? (row[mapping.wbsIdx] || '').trim() : '';
    const wbsPath = rawWbs ? rawWbs.replace(/\.+$/, '') : `1.${idx + 1}`;
    const segments = wbsPath.split('.').filter(Boolean);
    const level = Math.max(1, segments.length);

    let parentUid = 1;
    if (segments.length > 1) {
      const parentPath = segments.slice(0, -1).join('.');
      if (pathToUid.has(parentPath)) {
        parentUid = pathToUid.get(parentPath)!;
      }
    }

    const startIso =
      mapping.startIdx >= 0
        ? parseDateToIsoFlexible(row[mapping.startIdx] || '', defaultStart || REPORT_DATE)
        : defaultStart || REPORT_DATE;
    const rawFinish =
      mapping.finishIdx >= 0
        ? parseDateToIsoFlexible(row[mapping.finishIdx] || '', addDaysIso(startIso, 14))
        : addDaysIso(startIso, 14);
    const finishIso = rawFinish >= startIso ? rawFinish : startIso;
    const durationDays = Math.max(1, diffDaysIso(startIso, finishIso) + 1);
    const budget = mapping.budgetIdx >= 0 ? parseNumberFromCell(row[mapping.budgetIdx] || '') : 0;

    const uid = idx + 2;
    pathToUid.set(wbsPath, uid);

    const estLine = estimateLines[idx % Math.max(1, estimateLines.length)];

    importedTasks.push({
      uid,
      pid: parentUid,
      level,
      path: wbsPath,
      name,
      start: startIso,
      finish: finishIso,
      durationDays,
      progress: 0,
      summary: false,
      milestone: false,
      critical: false,
      contractorId: 'gen',
      responsibleId: 'pm',
      budget,
      fact: 0,
      preds: [],
      estimateLineId: estLine?.id,
    });
  });

  return recalculateSummaries(importedTasks);
}

export function buildSampleCsvDownload(kind: 'estimate' | 'schedule' | 'boq'): {
  filename: string;
  content: string;
} {
  if (kind === 'boq') {
    return {
      filename: 'primer_vedomost_obemov.csv',
      content: [
        'Код;Раздел;Наименование работ и объёмов;Ед.изм.;Объём;Цена за ед.;Стоимость',
        '1.1;Подготовка;Устройство стройгородка, ограждения и временных сетей;компл.;1;85000000;85000000',
        '1.2;Котлован;Разработка котлована с водопонижением и шпунтом;м³;28500;4200;119700000',
        '1.3;Фундамент;Устройство монолитной фундаментной плиты;м³;4200;29500;123900000',
        '1.4;Монолит;Монолитный железобетонный каркас типовых этажей;м³;14600;34500;503700000',
        '1.5;Кладка;Кладка наружных стен и внутренних перегородок;м²;18400;6800;125120000',
        '1.6;Кровля и фасад;Устройство кровли и монтаж навесного фасада;м²;12200;21500;262300000',
        '1.7;Инженерия;Монтаж систем ОВиК, ВК, ЭОМ и слаботочных сетей;компл.;1;420000000;420000000',
        '1.8;Отделка;Чистовая внутренняя отделка помещений;м²;16500;14200;234300000',
        '1.9;Благоустройство;Устройство проездов, тротуаров и озеленение территории;м²;7800;9500;74100000',
      ].join('\n'),
    };
  }
  if (kind === 'estimate') {
    return {
      filename: 'primer_smeta_cbs.csv',
      content: [
        'Код;Раздел;Наименование позиции;Цена',
        'Гл.1-ПОД;Глава 1. Подготовка;Подготовка площадки и временные сети;120000000',
        'Гл.2-КЖ0;Глава 2. Нулевой цикл;Разработка котлована и шпунт;340000000',
        'Гл.2-КЖ1;Глава 2. Конструктив;Монолитный железобетонный каркас;980000000',
        'Гл.2-ИНЖ;Глава 2. Инженерия;Отопление, вентиляция и электроснабжение;610000000',
        'Гл.9-ПНР;Глава 9. Ввод;Пусконаладочные работы и сдача;95000000',
      ].join('\n'),
    };
  }
  return {
    filename: 'primer_grafik_wbs.csv',
    content: [
      'WBS;Название работы;Дата начала;Дата окончания;Бюджет',
      '1.1;Подготовительный этап;2025-02-01;2025-04-30;120000000',
      '1.1.1;Ограждение площадки и бытовой городок;2025-02-01;2025-02-28;45000000',
      '1.1.2;Временное электроснабжение и водоснабжение;2025-03-01;2025-04-30;75000000',
      '1.2;Нулевой цикл и фундамент;2025-05-01;2025-08-31;340000000',
      '1.2.1;Шпунтовое ограждение и котлован;2025-05-01;2025-06-30;180000000',
      '1.2.2;Фундаментная плита;2025-07-01;2025-08-31;160000000',
    ].join('\n'),
  };
}
