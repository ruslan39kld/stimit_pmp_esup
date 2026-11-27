import type {
  Contractor,
  CumulativeEstimateItem,
  DailySiteReport,
  ProjectOverdueSample,
  RiskItem,
  StageGate,
  Task,
} from '../types/project';
import {
  computeCumulativeRowMetrics,
  getCumulativeItemTotalFact,
} from '../data/cumulativeEstimateData';
import {
  REPORT_DATE,
  diffDaysIso,
  distributeAmountByMonths,
  formatMonthLabelRu,
  getMonthContributingTasks,
  getTaskFactDistributionWindow,
} from './projectEngine';
import {
  DEFAULT_FOREMAN_SITES,
  DEFAULT_RESIDENTIAL_SITES,
} from '../data/dailyReportsSeed';

export interface DirectorProjectSource {
  id: string;
  name: string;
  customer: string;
  objectType?: string;
  periodStart: string;
  periodFinish: string;
  currentGateCode: string;
  currentGateName: string;
  progress: number;
  planBudget: number;
  factBudget: number;
  forecastCoefficient: number;
  overdueCount: number;
  overdueDaysTotal: number;
  maxOverdueDays: number;
  overdueTaskSamples: ProjectOverdueSample[];
  criticalRisksCount: number;
  tasks: Task[];
  contractors: Contractor[];
  risks?: RiskItem[];
  gates?: StageGate[];
  dailyReports?: DailySiteReport[];
  cumulativeItems?: CumulativeEstimateItem[];
  userModifiedUids?: number[];
}

export interface ProjectMonthlyRow {
  month: string;
  label: string;
  planMonthly: number;
  factMonthly: number;
  factPlusForecastMonthly: number;
  adjustedMonthly: number;
  uuMonthly: number;
  buMonthly: number;
}

export interface ContractorAnalyticsRow {
  contractorId: string;
  contractorName: string;
  contractorRole: string;
  projectIds: string[];
  contractPlan: number;
  earnedFact: number;
  remaining: number;
  completionPct: number;
  overdueCount: number;
  overdueDaysTotal: number;
  directCost: number;
  profit: number;
  marginPct: number;
  tasks: Array<{ projectId: string; projectName: string; task: Task }>;
}

export interface ProjectAnalyticsSummary {
  project: DirectorProjectSource;
  monthly: ProjectMonthlyRow[];
  periodPlan: number;
  periodFact: number;
  periodFactPlusForecast: number;
  periodAdjusted: number;
  deviationPct: number;
  directCost: number;
  grossMarginRub: number;
  grossMarginPct: number;
  factMarginRub: number;
  forecastRemainingMarginRub: number;
  adjustedMarginPct: number;
  contractorRows: ContractorAnalyticsRow[];
}

export interface PortfolioMonthlyRow {
  month: string;
  label: string;
  planMonthly: number;
  factMonthly: number;
  factPlusForecastMonthly: number;
  adjustedMonthly: number;
  deviationRub: number;
  deviationPct: number;
  planCumulative: number;
  factCumulative: number;
  cashGap: number;
  uuMonthly: number;
  buMonthly: number;
  diffUuBu: number;
  diffUuBuPct: number;
  isHighVarianceUuBu: boolean;
}

const REPORT_MONTH = REPORT_DATE.slice(0, 7);

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic direct-cost ratio for a contractor inside a project.
 * Most contractors earn 12%–22% gross margin; contractors with heavy overdue backlogs
 * or specific high-risk slots can dip into loss (< 0% margin) until delays are closed.
 */
function computeContractorCostRatio(
  contractorId: string,
  contractorName: string,
  overdueRatio: number,
  completionRatio: number
): number {
  const h = hashString(`${contractorId}:${contractorName}`);
  let baseRatio = 0.79 + (h % 9) * 0.014; // 0.79 .. 0.902
  if (contractorId === 'krov') baseRatio = 1.045;
  else if (contractorId === 'proekt') baseRatio = 1.028;
  else if (contractorId === 'mon') baseRatio = 0.965;

  // Schedule lag increases mobilization/overhead & rework costs; closing progress reduces it
  const delayPenalty = overdueRatio * 0.075;
  const efficiencyBonus = completionRatio * 0.015;
  return Math.max(0.72, Math.min(1.14, baseRatio + delayPenalty - efficiencyBonus));
}

export function buildProjectMonthlySeries(
  tasks: Task[],
  userModifiedUids?: Set<number> | number[]
): Map<string, { plan: number; fact: number }> {
  const modifiedSet = userModifiedUids
    ? userModifiedUids instanceof Set
      ? userModifiedUids
      : new Set(userModifiedUids)
    : undefined;
  const buckets = new Map<string, { plan: number; fact: number }>();

  for (const t of tasks) {
    if (t.summary) continue;
    if (t.budget > 0) {
      let sumP = 0;
      let lastPlanMonth: string | null = null;
      for (const slice of distributeAmountByMonths(t.start, t.finish, t.budget)) {
        const r = Math.round(slice.amount);
        const cur = buckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.plan += r;
        buckets.set(slice.month, cur);
        sumP += r;
        if (r > 0) lastPlanMonth = slice.month;
      }
      if (lastPlanMonth && sumP !== t.budget) {
        const cur = buckets.get(lastPlanMonth)!;
        cur.plan += t.budget - sumP;
      }
    }
    if (t.fact > 0) {
      const win = getTaskFactDistributionWindow(t, modifiedSet?.has(t.uid) ?? false);
      let sumF = 0;
      let lastFactMonth: string | null = null;
      for (const slice of distributeAmountByMonths(win.startIso, win.endIso, t.fact)) {
        const r = Math.round(slice.amount);
        const cur = buckets.get(slice.month) ?? { plan: 0, fact: 0 };
        cur.fact += r;
        buckets.set(slice.month, cur);
        sumF += r;
        if (r > 0) lastFactMonth = slice.month;
      }
      if (lastFactMonth && sumF !== t.fact) {
        const cur = buckets.get(lastFactMonth)!;
        cur.fact += t.fact - sumF;
      }
    }
  }

  return buckets;
}

export interface ProjectUuBuData {
  monthlyUu: Map<string, number>;
  monthlyBu: Map<string, number>;
  leafMonthUu: Map<number, Map<string, number>>;
  leafMonthBu: Map<number, Map<string, number>>;
  totalUu: number;
  totalBu: number;
  totalCumulativeActs: number;
  totalOperationalAdvances: number;
}

function distributeIntAcrossWeights(
  total: number,
  weights: number[]
): number[] {
  const n = weights.length;
  if (n === 0 || total === 0) return weights.map(() => 0);
  const sumW = weights.reduce((s, w) => s + w, 0);
  const out = new Array<number>(n).fill(0);
  if (sumW <= 0) {
    const base = Math.floor(total / n);
    let rem = total - base * n;
    for (let i = 0; i < n; i++) {
      out[i] = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    }
    return out;
  }
  let allocated = 0;
  let maxIdx = 0;
  for (let i = 0; i < n; i++) {
    if (weights[i] > weights[maxIdx]) maxIdx = i;
    const share = Math.round((total * weights[i]) / sumW);
    out[i] = share;
    allocated += share;
  }
  out[maxIdx] += total - allocated;
  return out;
}

/**
 * Computes Management Accounting (УУ = operational schedule fact + operational advances)
 * and Statutory Accounting (БУ = closed KS-2 / KS-3 acts from Cumulative Estimate)
 * at both leaf-task and monthly levels so Dashboard KPIs, charts, Matrix, and Audit
 * reconcile 1:1 with the Cumulative Estimate view down to 0 ₽.
 */
export function buildProjectUuBuData(proj: DirectorProjectSource): ProjectUuBuData {
  const modifiedSet = new Set(proj.userModifiedUids ?? []);
  const leaves = proj.tasks.filter((t) => !t.summary);
  const taskMap = new Map<number, Task>();
  const childrenMap = new Map<number | null, number[]>();
  for (const t of proj.tasks) {
    taskMap.set(t.uid, t);
    const arr = childrenMap.get(t.pid ?? null) ?? [];
    arr.push(t.uid);
    childrenMap.set(t.pid ?? null, arr);
  }

  const monthlyUu = new Map<string, number>();
  const monthlyBu = new Map<string, number>();
  const leafMonthUu = new Map<number, Map<string, number>>();
  const leafMonthBu = new Map<number, Map<string, number>>();

  let totalUu = 0;
  let totalBu = 0;
  let totalOperationalAdvances = 0;

  // 1. Operational УУ per leaf task (fact + operational advance on executed/active months ≤ REPORT_MONTH)
  for (const t of leaves) {
    const mPlan = new Map<string, number>();
    const mFact = new Map<string, number>();
    if (t.budget > 0) {
      let sumP = 0;
      let lastPM: string | null = null;
      for (const sl of distributeAmountByMonths(t.start, t.finish, t.budget)) {
        const r = Math.round(sl.amount);
        mPlan.set(sl.month, (mPlan.get(sl.month) ?? 0) + r);
        sumP += r;
        if (r > 0) lastPM = sl.month;
      }
      if (lastPM && sumP !== t.budget) {
        mPlan.set(lastPM, (mPlan.get(lastPM) ?? 0) + (t.budget - sumP));
      }
    }
    if (t.fact > 0) {
      let sumF = 0;
      let lastFM: string | null = null;
      const win = getTaskFactDistributionWindow(t, modifiedSet.has(t.uid));
      for (const sl of distributeAmountByMonths(win.startIso, win.endIso, t.fact)) {
        const r = Math.round(sl.amount);
        mFact.set(sl.month, (mFact.get(sl.month) ?? 0) + r);
        sumF += r;
        if (r > 0) lastFM = sl.month;
      }
      if (lastFM && sumF !== t.fact) {
        mFact.set(lastFM, (mFact.get(lastFM) ?? 0) + (t.fact - sumF));
      }
    }

    const activeMonths = new Set<string>([...mFact.keys()]);
    for (const [pm, pv] of mPlan.entries()) {
      if (pm <= REPORT_MONTH && pv > 0 && ((mFact.get(pm) ?? 0) > 0 || pm === REPORT_MONTH)) {
        activeMonths.add(pm);
      }
    }

    const uMap = new Map<string, number>();
    for (const mKey of activeMonths) {
      if (mKey > REPORT_MONTH && !modifiedSet.has(t.uid)) continue;
      const fAmt = mFact.get(mKey) ?? 0;
      const pAmt = mPlan.get(mKey) ?? 0;
      const adv = fAmt > 0 || mKey === REPORT_MONTH ? Math.round(pAmt * 0.045) : 0;
      const val = fAmt + adv;
      if (val !== 0) {
        uMap.set(mKey, val);
        monthlyUu.set(mKey, (monthlyUu.get(mKey) ?? 0) + val);
        totalUu += val;
        totalOperationalAdvances += adv;
      }
    }
    if (uMap.size > 0) leafMonthUu.set(t.uid, uMap);
  }

  // 2. Statutory БУ from Cumulative Estimate closed KS-2 / KS-3 acts (effectiveCumulativeFact)
  const items = proj.cumulativeItems ?? [];
  let totalCumulativeActs = 0;

  // Fallback leaf list if any cumulative item has no linked leaves
  const nonZeroLeaves = leaves.filter((l) => l.budget > 0 || l.fact > 0);
  const fallbackLeaves = nonZeroLeaves.length > 0 ? nonZeroLeaves : leaves;

  for (const ci of items) {
    const metrics = computeCumulativeRowMetrics(ci, taskMap, childrenMap);
    const effectiveTotal = metrics.effectiveCumulativeFact;
    totalCumulativeActs += effectiveTotal;
    if (effectiveTotal <= 0) continue;

    const targetLeaves =
      metrics.linkedLeaves.length > 0 ? metrics.linkedLeaves : fallbackLeaves;
    if (targetLeaves.length === 0) {
      // Edge case: project with no leaf tasks — record on monthlyBu under cutoff month
      monthlyBu.set(
        REPORT_MONTH,
        (monthlyBu.get(REPORT_MONTH) ?? 0) + effectiveTotal
      );
      totalBu += effectiveTotal;
      continue;
    }

    const leafWeights = targetLeaves.map((l) =>
      l.fact > 0 ? l.fact : l.budget > 0 ? l.budget : 1
    );

    // Month slices for this cumulative row
    const monthSlices: Array<{ month: string; amount: number }> = [];

    // 2a. Base cumulative fact (prior to 2025-01): distribute across linked leaves' pre-2025 execution months
    if (ci.baseCumulativeFact > 0) {
      const preWeights = new Map<string, number>();
      for (const l of targetLeaves) {
        const win = getTaskFactDistributionWindow(l, modifiedSet.has(l.uid));
        for (const sl of distributeAmountByMonths(
          win.startIso,
          win.endIso,
          l.fact > 0 ? l.fact : l.budget > 0 ? l.budget : 1
        )) {
          if (sl.month < '2025-01') {
            preWeights.set(sl.month, (preWeights.get(sl.month) ?? 0) + sl.amount);
          }
        }
      }
      if (preWeights.size === 0) {
        monthSlices.push({ month: '2024-12', amount: ci.baseCumulativeFact });
      } else {
        const sortedPre = [...preWeights.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const alloc = distributeIntAcrossWeights(
          ci.baseCumulativeFact,
          sortedPre.map(([, w]) => w)
        );
        sortedPre.forEach(([mKey], idx) => {
          if (alloc[idx] !== 0) monthSlices.push({ month: mKey, amount: alloc[idx] });
        });
      }
    }

    // 2b. Monthly facts (e.g. 2025-01 and any session entries)
    for (const [mKey, val] of Object.entries(ci.monthlyFacts || {})) {
      const amt = Math.round(Number(val) || 0);
      if (amt > 0) {
        monthSlices.push({ month: mKey, amount: amt });
      }
    }

    // 2c. Auto-close difference when all linked schedule tasks reached 100%
    const rawFact = getCumulativeItemTotalFact(ci);
    const autoCloseDelta = effectiveTotal - rawFact;
    if (autoCloseDelta > 0) {
      // Attribute auto-close to latest completed leaf month <= REPORT_MONTH, defaulting to REPORT_MONTH
      let closeMonth = REPORT_MONTH;
      let latestFinish = '';
      for (const l of targetLeaves) {
        const fm = (l.factFinish || l.finish || '').slice(0, 7);
        if (fm && fm <= REPORT_MONTH && fm > latestFinish) {
          latestFinish = fm;
        }
      }
      if (latestFinish && latestFinish <= REPORT_MONTH) {
        closeMonth = latestFinish;
      }
      monthSlices.push({ month: closeMonth, amount: autoCloseDelta });
    }

    // Distribute each month slice across targetLeaves so totals match to the exact ruble
    for (const sl of monthSlices) {
      const perLeaf = distributeIntAcrossWeights(sl.amount, leafWeights);
      for (let i = 0; i < targetLeaves.length; i++) {
        const amt = perLeaf[i];
        if (amt === 0) continue;
        const uid = targetLeaves[i].uid;
        let bMap = leafMonthBu.get(uid);
        if (!bMap) {
          bMap = new Map<string, number>();
          leafMonthBu.set(uid, bMap);
        }
        bMap.set(sl.month, (bMap.get(sl.month) ?? 0) + amt);
        monthlyBu.set(sl.month, (monthlyBu.get(sl.month) ?? 0) + amt);
        totalBu += amt;
      }
    }
  }

  return {
    monthlyUu,
    monthlyBu,
    leafMonthUu,
    leafMonthBu,
    totalUu,
    totalBu,
    totalCumulativeActs,
    totalOperationalAdvances,
  };
}

export function getPortfolioMonthBounds(projects: DirectorProjectSource[]): {
  minMonth: string;
  maxMonth: string;
  allMonths: string[];
} {
  let minM = '2024-01';
  let maxM = '2026-12';
  let initialized = false;

  for (const p of projects) {
    for (const t of p.tasks) {
      if (t.summary) continue;
      const sm = t.start.slice(0, 7);
      const fm = t.finish.slice(0, 7);
      if (!initialized) {
        minM = sm;
        maxM = fm;
        initialized = true;
      } else {
        if (sm < minM) minM = sm;
        if (fm > maxM) maxM = fm;
      }
    }
  }

  const allMonths: string[] = [];
  let [y, m] = minM.split('-').map(Number);
  const [ey, em] = maxM.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    allMonths.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  return { minMonth: minM, maxMonth: maxM, allMonths };
}

export function computeDirectorAnalytics(args: {
  projects: DirectorProjectSource[];
  selectedProjectId: string | 'all';
  monthFrom: string;
  monthTo: string;
}): {
  filteredMonths: string[];
  projectSummaries: ProjectAnalyticsSummary[];
  monthlyRows: PortfolioMonthlyRow[];
  contractors: ContractorAnalyticsRow[];
  totals: {
    planRevenue: number;
    factRevenue: number;
    factPlusForecastRevenue: number;
    adjustedRevenue: number;
    deviationPct: number;
    directCost: number;
    grossMarginRub: number;
    grossMarginPct: number;
    adjustedMarginPct: number;
    overdueWorks: number;
    overdueDaysTotal: number;
    criticalRisks: number;
  };
} {
  const { allMonths } = getPortfolioMonthBounds(args.projects);
  const activeMonths = allMonths.filter(
    (m) => (!args.monthFrom || m >= args.monthFrom) && (!args.monthTo || m <= args.monthTo)
  );
  const effectiveMonths = activeMonths.length > 0 ? activeMonths : allMonths;

  const activeProjects =
    args.selectedProjectId === 'all'
      ? args.projects
      : args.projects.filter((p) => p.id === args.selectedProjectId);

  const contractorGlobalMap = new Map<
    string,
    {
      contractorId: string;
      contractorName: string;
      contractorRole: string;
      projectIds: Set<string>;
      contractPlan: number;
      earnedFact: number;
      overdueCount: number;
      overdueDaysTotal: number;
      weightedCostSum: number;
      tasks: Array<{ projectId: string; projectName: string; task: Task }>;
    }
  >();

  const projectSummaries: ProjectAnalyticsSummary[] = [];

  // Aggregate monthly rows across selected projects
  const portfolioMonthMap = new Map<
    string,
    {
      plan: number;
      fact: number;
      factPlusForecast: number;
      adjusted: number;
      uu: number;
      bu: number;
    }
  >();

  for (const m of effectiveMonths) {
    portfolioMonthMap.set(m, {
      plan: 0,
      fact: 0,
      factPlusForecast: 0,
      adjusted: 0,
      uu: 0,
      bu: 0,
    });
  }

  for (const proj of activeProjects) {
    const buckets = buildProjectMonthlySeries(proj.tasks, proj.userModifiedUids);
    const leaves = proj.tasks.filter((t) => !t.summary);

    // Build contractor breakdown for this project
    const cMap = new Map(proj.contractors.map((c) => [c.id, c]));
    const projContractors = new Map<
      string,
      {
        contractorId: string;
        contractorName: string;
        contractorRole: string;
        contractPlan: number;
        earnedFact: number;
        overdueCount: number;
        overdueDaysTotal: number;
        overdueBudget: number;
        tasks: Array<{ projectId: string; projectName: string; task: Task }>;
      }
    >();

    for (const t of leaves) {
      const cid = t.contractorId || 'unassigned';
      if (cid === 'unassigned' && t.budget === 0 && t.fact === 0) continue;
      const cInfo = cMap.get(cid);
      const cur = projContractors.get(cid) ?? {
        contractorId: cid,
        contractorName: cInfo?.name || 'Прочие исполнители',
        contractorRole: cInfo?.role || 'Исполнитель работ',
        contractPlan: 0,
        earnedFact: 0,
        overdueCount: 0,
        overdueDaysTotal: 0,
        overdueBudget: 0,
        tasks: [],
      };
      cur.contractPlan += t.budget;
      cur.earnedFact += t.fact;
      if (t.finish < REPORT_DATE && t.progress < 100) {
        cur.overdueCount++;
        cur.overdueDaysTotal += Math.max(1, diffDaysIso(t.finish, REPORT_DATE));
        cur.overdueBudget += t.budget;
      }
      cur.tasks.push({ projectId: proj.id, projectName: proj.name, task: t });
      projContractors.set(cid, cur);
    }

    const contractorRows: ContractorAnalyticsRow[] = [];
    let projDirectCostFull = 0;

    for (const c of projContractors.values()) {
      if (c.contractPlan <= 0 && c.earnedFact <= 0) continue;
      const overdueRatio = c.contractPlan > 0 ? c.overdueBudget / c.contractPlan : 0;
      const completionRatio = c.contractPlan > 0 ? c.earnedFact / c.contractPlan : 0;
      const costRatio = computeContractorCostRatio(
        c.contractorId,
        c.contractorName,
        overdueRatio,
        completionRatio
      );
      const directCost = Math.round(c.contractPlan * costRatio);
      const profit = c.contractPlan - directCost;
      const marginPct = c.contractPlan > 0 ? (profit / c.contractPlan) * 100 : 0;
      projDirectCostFull += directCost;

      contractorRows.push({
        contractorId: c.contractorId,
        contractorName: c.contractorName,
        contractorRole: c.contractorRole,
        projectIds: [proj.id],
        contractPlan: c.contractPlan,
        earnedFact: c.earnedFact,
        remaining: Math.max(0, c.contractPlan - c.earnedFact),
        completionPct: c.contractPlan > 0 ? (c.earnedFact / c.contractPlan) * 100 : 0,
        overdueCount: c.overdueCount,
        overdueDaysTotal: c.overdueDaysTotal,
        directCost,
        profit,
        marginPct,
        tasks: c.tasks,
      });

      const g = contractorGlobalMap.get(c.contractorId) ?? {
        contractorId: c.contractorId,
        contractorName: c.contractorName,
        contractorRole: c.contractorRole,
        projectIds: new Set<string>(),
        contractPlan: 0,
        earnedFact: 0,
        overdueCount: 0,
        overdueDaysTotal: 0,
        weightedCostSum: 0,
        tasks: [],
      };
      g.projectIds.add(proj.id);
      g.contractPlan += c.contractPlan;
      g.earnedFact += c.earnedFact;
      g.overdueCount += c.overdueCount;
      g.overdueDaysTotal += c.overdueDaysTotal;
      g.weightedCostSum += directCost;
      g.tasks.push(...c.tasks);
      contractorGlobalMap.set(c.contractorId, g);
    }

    const projCostRatio =
      proj.planBudget > 0 ? projDirectCostFull / proj.planBudget : 0.84;

    const uuBuData = buildProjectUuBuData(proj);
    const monthly: ProjectMonthlyRow[] = [];
    let periodPlan = 0;
    let periodFact = 0;
    let periodFactPlusForecast = 0;
    let periodAdjusted = 0;

    for (let idx = 0; idx < effectiveMonths.length; idx++) {
      const m = effectiveMonths[idx];
      const b = buckets.get(m) ?? { plan: 0, fact: 0 };
      const planM = b.plan;
      const factM = b.fact;
      const isPastMonth = m < REPORT_MONTH;

      // Past months hold real closed fact; current & future months hold fact + scheduled remainder
      const factPlusForecastM = isPastMonth
        ? factM
        : Math.max(factM, planM);

      const adjustedM = Math.round(planM * proj.forecastCoefficient);

      // Management accounting (УУ) vs Statutory accounting (БУ from Cumulative Estimate closed KS-2/KS-3 acts)
      const uuM = uuBuData.monthlyUu.get(m) ?? 0;
      const buM = uuBuData.monthlyBu.get(m) ?? 0;

      periodPlan += planM;
      periodFact += factM;
      periodFactPlusForecast += factPlusForecastM;
      periodAdjusted += adjustedM;

      monthly.push({
        month: m,
        label: formatMonthLabelRu(m),
        planMonthly: planM,
        factMonthly: factM,
        factPlusForecastMonthly: factPlusForecastM,
        adjustedMonthly: adjustedM,
        uuMonthly: uuM,
        buMonthly: buM,
      });

      const pm = portfolioMonthMap.get(m)!;
      pm.plan += planM;
      pm.fact += factM;
      pm.factPlusForecast += factPlusForecastM;
      pm.adjusted += adjustedM;
      pm.uu += uuM;
      pm.bu += buM;
    }

    // Reconcile adjusted rounding delta on last active month if full period is shown
    const exactAdjustedTarget = Math.round(periodPlan * proj.forecastCoefficient);
    const adjDelta = exactAdjustedTarget - periodAdjusted;
    if (adjDelta !== 0) {
      const lastActive = [...monthly].reverse().find((r) => r.planMonthly > 0);
      if (lastActive) {
        lastActive.adjustedMonthly += adjDelta;
        periodAdjusted += adjDelta;
        const pm = portfolioMonthMap.get(lastActive.month)!;
        pm.adjusted += adjDelta;
      }
    }

    const periodDirectCost = Math.round(periodPlan * projCostRatio);
    const grossMarginRub = periodPlan - periodDirectCost;
    const grossMarginPct = periodPlan > 0 ? (grossMarginRub / periodPlan) * 100 : 0;
    const factMarginRub = Math.round(periodFact * (1 - projCostRatio));
    const forecastRemainingMarginRub = Math.max(0, grossMarginRub - factMarginRub);

    // Fixed overhead (~5.5% of baseline plan) compresses margin if revenue coefficient drops
    const fixedOverhead = Math.round(periodPlan * 0.055);
    const variableCostRatio = Math.max(0.55, projCostRatio - 0.055);
    const adjDirectCost =
      Math.round(periodAdjusted * variableCostRatio) + fixedOverhead;
    const adjMarginRub = periodAdjusted - adjDirectCost;
    const adjustedMarginPct =
      periodAdjusted > 0 ? (adjMarginRub / periodAdjusted) * 100 : 0;

    const deviationPct =
      periodPlan > 0
        ? ((periodFactPlusForecast - periodPlan) / periodPlan) * 100
        : 0;

    projectSummaries.push({
      project: proj,
      monthly,
      periodPlan,
      periodFact,
      periodFactPlusForecast,
      periodAdjusted,
      deviationPct,
      directCost: periodDirectCost,
      grossMarginRub,
      grossMarginPct,
      factMarginRub,
      forecastRemainingMarginRub,
      adjustedMarginPct,
      contractorRows,
    });
  }

  const monthlyRows: PortfolioMonthlyRow[] = [];
  let planCum = 0;
  let factCum = 0;

  for (const m of effectiveMonths) {
    const b = portfolioMonthMap.get(m)!;
    planCum += b.plan;
    factCum += b.fact;
    const deviationRub = b.fact - b.plan;
    const deviationPct = b.plan > 0 ? (deviationRub / b.plan) * 100 : 0;
    const diffUuBu = b.uu - b.bu;
    const diffUuBuPct = b.uu > 0 ? (diffUuBu / b.uu) * 100 : 0;

    monthlyRows.push({
      month: m,
      label: formatMonthLabelRu(m),
      planMonthly: b.plan,
      factMonthly: b.fact,
      factPlusForecastMonthly: b.factPlusForecast,
      adjustedMonthly: b.adjusted,
      deviationRub,
      deviationPct,
      planCumulative: planCum,
      factCumulative: factCum,
      cashGap: factCum - planCum,
      uuMonthly: b.uu,
      buMonthly: b.bu,
      diffUuBu,
      diffUuBuPct,
      isHighVarianceUuBu: Math.abs(diffUuBuPct) > 5,
    });
  }

  const contractors: ContractorAnalyticsRow[] = [...contractorGlobalMap.values()]
    .filter((g) => g.contractPlan > 0 || g.earnedFact > 0)
    .map((g) => {
      const profit = g.contractPlan - g.weightedCostSum;
      return {
        contractorId: g.contractorId,
        contractorName: g.contractorName,
        contractorRole: g.contractorRole,
        projectIds: [...g.projectIds],
        contractPlan: g.contractPlan,
        earnedFact: g.earnedFact,
        remaining: Math.max(0, g.contractPlan - g.earnedFact),
        completionPct: g.contractPlan > 0 ? (g.earnedFact / g.contractPlan) * 100 : 0,
        overdueCount: g.overdueCount,
        overdueDaysTotal: g.overdueDaysTotal,
        directCost: g.weightedCostSum,
        profit,
        marginPct: g.contractPlan > 0 ? (profit / g.contractPlan) * 100 : 0,
        tasks: g.tasks,
      };
    });

  let totalPlan = 0;
  let totalFact = 0;
  let totalFactPlusForecast = 0;
  let totalAdjusted = 0;
  let totalDirectCost = 0;
  let totalAdjMarginWeighted = 0;
  let totalOverdueWorks = 0;
  let totalOverdueDays = 0;
  let totalCriticalRisks = 0;

  for (const ps of projectSummaries) {
    totalPlan += ps.periodPlan;
    totalFact += ps.periodFact;
    totalFactPlusForecast += ps.periodFactPlusForecast;
    totalAdjusted += ps.periodAdjusted;
    totalDirectCost += ps.directCost;
    totalAdjMarginWeighted += ps.periodAdjusted * (ps.adjustedMarginPct / 100);
    totalOverdueWorks += ps.project.overdueCount;
    totalOverdueDays += ps.project.overdueDaysTotal;
    totalCriticalRisks += ps.project.criticalRisksCount;
  }

  const grossMarginRub = totalPlan - totalDirectCost;
  const grossMarginPct = totalPlan > 0 ? (grossMarginRub / totalPlan) * 100 : 0;
  const adjustedMarginPct =
    totalAdjusted > 0 ? (totalAdjMarginWeighted / totalAdjusted) * 100 : 0;
  const deviationPct =
    totalPlan > 0 ? ((totalFactPlusForecast - totalPlan) / totalPlan) * 100 : 0;

  return {
    filteredMonths: effectiveMonths,
    projectSummaries,
    monthlyRows,
    contractors,
    totals: {
      planRevenue: totalPlan,
      factRevenue: totalFact,
      factPlusForecastRevenue: totalFactPlusForecast,
      adjustedRevenue: totalAdjusted,
      deviationPct,
      directCost: totalDirectCost,
      grossMarginRub,
      grossMarginPct,
      adjustedMarginPct,
      overdueWorks: totalOverdueWorks,
      overdueDaysTotal: totalOverdueDays,
      criticalRisks: totalCriticalRisks,
    },
  };
}

export function getMonthTasksAcrossProjects(
  projects: DirectorProjectSource[],
  selectedProjectId: string | 'all',
  monthKey: string
): Array<{
  projectId: string;
  projectName: string;
  task: Task;
  planInMonth: number;
  factInMonth: number;
}> {
  const scope =
    selectedProjectId === 'all'
      ? projects
      : projects.filter((p) => p.id === selectedProjectId);

  const rows: Array<{
    projectId: string;
    projectName: string;
    task: Task;
    planInMonth: number;
    factInMonth: number;
  }> = [];

  for (const p of scope) {
    const contribs = getMonthContributingTasks(p.tasks, monthKey, p.userModifiedUids);
    for (const c of contribs) {
      rows.push({
        projectId: p.id,
        projectName: p.name,
        task: c.task,
        planInMonth: c.planInMonth,
        factInMonth: c.factInMonth,
      });
    }
  }

  return rows.sort(
    (a, b) => b.planInMonth + b.factInMonth - (a.planInMonth + a.factInMonth)
  );
}

export type TimeframeGranularity = 'month' | 'quarter' | 'year';

export interface TimeframeSeriesPoint {
  key: string;
  label: string;
  plan: number;
  fact: number;
  factPlusForecast: number;
  adjusted: number;
  cumPlan: number;
  cumFact: number;
  deviationPct: number;
}

export function aggregateProjectTimeframe(
  monthly: ProjectMonthlyRow[],
  timeframe: TimeframeGranularity
): TimeframeSeriesPoint[] {
  const buckets = new Map<
    string,
    {
      key: string;
      label: string;
      plan: number;
      fact: number;
      factPlusForecast: number;
      adjusted: number;
    }
  >();

  for (const row of monthly) {
    const year = row.month.slice(0, 4);
    const monthNum = Number(row.month.slice(5, 7)) || 1;
    let key = row.month;
    let label = row.label;

    if (timeframe === 'quarter') {
      const q = Math.ceil(monthNum / 3);
      key = `${year}-Q${q}`;
      label = `${q} кв. ${year}`;
    } else if (timeframe === 'year') {
      key = year;
      label = `${year} г.`;
    }

    const cur = buckets.get(key) ?? {
      key,
      label,
      plan: 0,
      fact: 0,
      factPlusForecast: 0,
      adjusted: 0,
    };
    cur.plan += row.planMonthly;
    cur.fact += row.factMonthly;
    cur.factPlusForecast += row.factPlusForecastMonthly;
    cur.adjusted += row.adjustedMonthly;
    buckets.set(key, cur);
  }

  let cumPlan = 0;
  let cumFact = 0;
  const out: TimeframeSeriesPoint[] = [];

  for (const b of [...buckets.values()].sort((a, c) => a.key.localeCompare(c.key))) {
    cumPlan += b.plan;
    cumFact += b.fact;
    const deviationPct = b.plan > 0 ? ((b.fact - b.plan) / b.plan) * 100 : 0;
    out.push({
      key: b.key,
      label: b.label,
      plan: b.plan,
      fact: b.fact,
      factPlusForecast: b.factPlusForecast,
      adjusted: b.adjusted,
      cumPlan,
      cumFact,
      deviationPct,
    });
  }

  return out;
}

export interface ProjectEarnedValueMetrics {
  pv: number;
  ev: number;
  ac: number;
  spi: number;
  cpi: number;
  leafCount: number;
}

export function computeProjectEarnedValueMetrics(
  project: DirectorProjectSource,
  contractorRows: ContractorAnalyticsRow[]
): ProjectEarnedValueMetrics {
  const leaves = project.tasks.filter((t) => !t.summary);
  let pv = 0;
  let ev = 0;

  for (const t of leaves) {
    ev += t.fact;
    if (t.budget <= 0) continue;
    if (t.finish <= REPORT_DATE) {
      pv += t.budget;
    } else if (t.start <= REPORT_DATE) {
      const totalDays = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
      const elapsedDays = Math.max(1, diffDaysIso(t.start, REPORT_DATE) + 1);
      const ratio = Math.min(1, elapsedDays / totalDays);
      pv += Math.round(t.budget * ratio);
    }
  }

  // Baseline planned direct-cost ratio (~0.85) vs each contractor's actual efficiency ratio
  const contractorCostRatioMap = new Map<string, number>();
  for (const c of contractorRows) {
    const cr = c.contractPlan > 0 ? c.directCost / c.contractPlan : 0.85;
    contractorCostRatioMap.set(c.contractorId, cr);
  }

  let ac = 0;
  for (const t of leaves) {
    if (t.fact <= 0) continue;
    const cr = contractorCostRatioMap.get(t.contractorId || 'unassigned') ?? 0.85;
    const latePenalty =
      t.finish < REPORT_DATE && t.progress < 100
        ? Math.min(0.14, (diffDaysIso(t.finish, REPORT_DATE) / 365) * 0.08)
        : 0;
    // Compare contractor cost ratio against standard baseline cost ratio (0.85)
    ac += t.fact * (cr / 0.85 + latePenalty);
  }

  const roundedPv = Math.round(pv);
  const roundedEv = Math.round(ev);
  const roundedAc = Math.round(ac);

  const spi = roundedPv > 0 ? roundedEv / roundedPv : 1;
  const cpi = roundedAc > 0 ? roundedEv / roundedAc : 1;

  return {
    pv: roundedPv,
    ev: roundedEv,
    ac: roundedAc,
    spi,
    cpi,
    leafCount: leaves.length,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. INTERNAL AUDIT ENGINE                                                   */
/* -------------------------------------------------------------------------- */

export interface PortfolioAuditCheck {
  id: string;
  label: string;
  leftLabel: string;
  rightLabel: string;
  expected: number;
  actual: number;
  passed: boolean;
  kind?: 'eq' | 'lte';
  detail: string;
}

export interface PortfolioCrossCheck {
  id: string;
  sectionLabel: string;
  metricLabel: string;
  kpiValue: number;
  matrixValue: number;
  diff: number;
  passed: boolean;
  unit?: 'rub' | 'count';
}

export interface ProjectUuBuAuditRow {
  projectId: string;
  projectName: string;
  uu: number;
  bu: number;
  buPctOfUu: number;
  passed: boolean;
}

export interface PortfolioAuditResult {
  ok: boolean;
  totalPortfolioBudget: number;
  totalEarnedFact: number;
  totalUu: number;
  totalBu: number;
  totalCumulativeActs: number;
  totalOperationalAdvances: number;
  lastMonthCumulativePlan: number;
  futureFactBaseline: number;
  checks: PortfolioAuditCheck[];
  crossChecks: PortfolioCrossCheck[];
  projectUuBuRows: ProjectUuBuAuditRow[];
  discrepancies: string[];
}

export function runPortfolioAudit(projects: DirectorProjectSource[]): PortfolioAuditResult {
  const bounds = getPortfolioMonthBounds(projects);
  const full = computeDirectorAnalytics({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
  });

  const checks: PortfolioAuditCheck[] = [];
  const discrepancies: string[] = [];

  let sumProjectRoots = 0;
  let sumLeafBudgets = 0;
  let sumLeafFacts = 0;
  let leafBudgetMismatchProjects = 0;
  let totalOperationalAdvances = 0;
  let expectedCumulativeActs = 0;
  const projectUuBuRows: ProjectUuBuAuditRow[] = [];
  let buExceedsUuProjects = 0;

  for (const p of projects) {
    const leaves = p.tasks.filter((t) => !t.summary);
    const leafB = leaves.reduce((s, t) => s + t.budget, 0);
    const leafF = leaves.reduce((s, t) => s + t.fact, 0);
    const root = p.tasks.find((t) => t.level === 0);
    const rootB = root ? root.budget : p.planBudget;
    sumProjectRoots += rootB;
    sumLeafBudgets += leafB;
    sumLeafFacts += leafF;
    if (p.tasks.length > 0 && Math.abs(leafB - rootB) > 1) {
      leafBudgetMismatchProjects++;
      discrepancies.push(
        `Проект «${p.name}»: сумма работ (${leafB}) ≠ бюджет корня WBS (${rootB})`
      );
    }

    const ubd = buildProjectUuBuData(p);
    totalOperationalAdvances += ubd.totalOperationalAdvances;
    expectedCumulativeActs += ubd.totalCumulativeActs;

    const projBuPassed = ubd.totalBu <= ubd.totalUu + 1;
    if (!projBuPassed) {
      buExceedsUuProjects++;
      discrepancies.push(
        `Проект «${p.name}»: БУ (${ubd.totalBu} ₽) > УУ (${ubd.totalUu} ₽)`
      );
    }
    projectUuBuRows.push({
      projectId: p.id,
      projectName: p.name,
      uu: ubd.totalUu,
      bu: ubd.totalBu,
      buPctOfUu: ubd.totalUu > 0 ? (ubd.totalBu / ubd.totalUu) * 100 : 0,
      passed: projBuPassed,
    });
  }

  // 1) Бюджет портфеля = сумме бюджетов проектов
  const portfolioBudgetDiff = Math.abs(sumProjectRoots - full.totals.planRevenue);
  if (portfolioBudgetDiff > 1) {
    discrepancies.push(
      `Бюджет портфеля (${full.totals.planRevenue}) ≠ сумме проектов (${sumProjectRoots})`
    );
  }
  checks.push({
    id: 'projects_vs_portfolio',
    label: 'Бюджет портфеля = сумме бюджетов проектов',
    leftLabel: 'Сумма бюджетов проектов',
    rightLabel: 'Бюджет портфеля',
    expected: sumProjectRoots,
    actual: full.totals.planRevenue,
    passed: portfolioBudgetDiff <= 1,
    kind: 'eq',
    detail: portfolioBudgetDiff === 0 ? 'Точное совпадение до рубля' : `Δ ${portfolioBudgetDiff} ₽`,
  });

  // 2) Бюджет проекта = сумме бюджетов работ
  checks.push({
    id: 'leaf_vs_project',
    label: 'Бюджет проекта = сумме бюджетов работ',
    leftLabel: 'Бюджеты проектов (WBS)',
    rightLabel: 'Сумма бюджетов работ',
    expected: sumProjectRoots,
    actual: sumLeafBudgets,
    passed: leafBudgetMismatchProjects === 0 && Math.abs(sumLeafBudgets - sumProjectRoots) <= 1,
    kind: 'eq',
    detail:
      leafBudgetMismatchProjects === 0
        ? 'Расхождений по WBS нет'
        : `Проектов с расхождением: ${leafBudgetMismatchProjects}`,
  });

  // 3) Факт отчётности = сумме факта по работам
  const factDiff = Math.abs(sumLeafFacts - full.totals.factRevenue);
  if (factDiff > 1) {
    discrepancies.push(
      `Освоено в отчётах (${full.totals.factRevenue}) ≠ сумме факта по работам (${sumLeafFacts})`
    );
  }
  checks.push({
    id: 'fact_reconciliation',
    label: 'Факт отчётности = сумме факта по работам',
    leftLabel: 'Сумма факта по работам',
    rightLabel: 'Факт в отчётности',
    expected: sumLeafFacts,
    actual: full.totals.factRevenue,
    passed: factDiff <= 1,
    kind: 'eq',
    detail: factDiff === 0 ? 'Точное совпадение до рубля' : `Δ ${factDiff} ₽`,
  });

  // 4) БУ = актам накопительной
  const totalUu = full.monthlyRows.reduce((s, r) => s + r.uuMonthly, 0);
  const totalBu = full.monthlyRows.reduce((s, r) => s + r.buMonthly, 0);
  const buDiff = Math.abs(expectedCumulativeActs - totalBu);
  if (buDiff > 1) {
    discrepancies.push(
      `БУ (Закрытые акты: ${totalBu}) ≠ итого «Накопительная ведомость» (${expectedCumulativeActs})`
    );
  }
  checks.push({
    id: 'bu_vs_cumulative_acts',
    label: 'БУ = актам накопительной ведомости',
    leftLabel: 'Акты накопительной ведомости',
    rightLabel: 'БУ в аналитике директора',
    expected: expectedCumulativeActs,
    actual: totalBu,
    passed: buDiff <= 1,
    kind: 'eq',
    detail: buDiff === 0 ? 'Точное совпадение до рубля' : `Δ ${buDiff} ₽`,
  });

  // 5) УУ = оперативному факту + авансам
  const expectedUuFromFactAndAdvances = sumLeafFacts + totalOperationalAdvances;
  const uuDiff = Math.abs(expectedUuFromFactAndAdvances - totalUu);
  if (uuDiff > 1) {
    discrepancies.push(
      `УУ (${totalUu}) ≠ оперативному факту + авансам (${expectedUuFromFactAndAdvances})`
    );
  }
  checks.push({
    id: 'uu_vs_fact_plus_advances',
    label: 'УУ = оперативному факту + авансам',
    leftLabel: 'Факт + оперативные авансы',
    rightLabel: 'УУ в аналитике директора',
    expected: expectedUuFromFactAndAdvances,
    actual: totalUu,
    passed: uuDiff <= 1,
    kind: 'eq',
    detail: uuDiff === 0 ? 'Точное совпадение до рубля' : `Δ ${uuDiff} ₽`,
  });

  // 6) Факт после 21.01.2025 = 0 (без ручного ввода)
  let futureFactBaseline = 0;
  for (const ps of full.projectSummaries) {
    const modSet = new Set(ps.project.userModifiedUids ?? []);
    if (modSet.size > 0) continue;
    for (const m of ps.monthly) {
      if (m.month > REPORT_MONTH) {
        futureFactBaseline += m.factMonthly;
      }
    }
  }
  if (futureFactBaseline > 0) {
    discrepancies.push(
      `Обнаружен факт после даты среза (${REPORT_DATE}) на сумму ${futureFactBaseline} ₽`
    );
  }
  checks.push({
    id: 'no_future_baseline_fact',
    label: 'Факт после 21.01.2025 = 0',
    leftLabel: 'Норма после даты среза',
    rightLabel: 'Факт после 21.01.2025',
    expected: 0,
    actual: futureFactBaseline,
    passed: futureFactBaseline === 0,
    kind: 'eq',
    detail:
      futureFactBaseline === 0
        ? 'Начисление после 21.01.2025 отсутствует'
        : `Утечка ${futureFactBaseline} ₽`,
  });

  // 7) Нарастающий план последнего месяца = бюджету портфеля
  const lastRow = full.monthlyRows[full.monthlyRows.length - 1];
  const lastCumPlan = lastRow?.planCumulative ?? 0;
  const cumPlanDiff = Math.abs(lastCumPlan - full.totals.planRevenue);
  if (cumPlanDiff > 1) {
    discrepancies.push(
      `Накопительный план последнего месяца (${lastCumPlan}) ≠ бюджету портфеля (${full.totals.planRevenue})`
    );
  }
  checks.push({
    id: 'cum_plan_vs_portfolio',
    label: 'Нарастающий план последнего месяца = бюджету портфеля',
    leftLabel: 'Бюджет портфеля',
    rightLabel: `Нараст. план (${lastRow ? lastRow.label : '—'})`,
    expected: full.totals.planRevenue,
    actual: lastCumPlan,
    passed: cumPlanDiff <= 1,
    kind: 'eq',
    detail: lastRow ? `Месяц ${lastRow.label}` : 'Нет данных',
  });

  // 8) БУ <= УУ по каждому проекту и портфелю
  const portfolioBuLteUu = totalBu <= totalUu + 1 && buExceedsUuProjects === 0;
  const portfolioBuRatioPct = totalUu > 0 ? (totalBu / totalUu) * 100 : 0;
  if (totalBu > totalUu + 1) {
    discrepancies.push(
      `Портфель: БУ (${totalBu} ₽) превышает УУ (${totalUu} ₽)`
    );
  }
  checks.push({
    id: 'bu_lte_uu',
    label: 'БУ ≤ УУ по каждому проекту и портфелю',
    leftLabel: 'Порог УУ (оперативный факт)',
    rightLabel: 'БУ (закрытые акты КС-2/КС-3)',
    expected: totalUu,
    actual: totalBu,
    passed: portfolioBuLteUu,
    kind: 'lte',
    detail: portfolioBuLteUu
      ? `БУ = ${portfolioBuRatioPct.toFixed(1).replace('.', ',')}% от УУ (по всем проектам БУ ≤ УУ)`
      : `Превышение БУ > УУ по проектам: ${buExceedsUuProjects}`,
  });

  // Cross-checks: KPI card of every section === sum of matrix rows in that section
  const crossChecks: PortfolioCrossCheck[] = [];
  const registerCrossCheck = (
    id: string,
    sectionLabel: string,
    metricLabel: string,
    kpiValue: number,
    matrixValue: number,
    unit: 'rub' | 'count' = 'rub'
  ) => {
    const diff = Math.abs(kpiValue - matrixValue);
    const tol = unit === 'count' ? 0 : 1;
    const passed = diff <= tol;
    if (!passed) {
      discrepancies.push(
        `Перекрёстная сверка «${sectionLabel}» (${metricLabel}): KPI (${kpiValue}) ≠ матрица (${matrixValue})`
      );
    }
    crossChecks.push({
      id,
      sectionLabel,
      metricLabel,
      kpiValue,
      matrixValue,
      diff,
      passed,
      unit,
    });
  };

  const matPlanFact = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'plan_fact',
  });
  const rootPlanFact = matPlanFact.nodeMap.get(matPlanFact.rootId);
  registerCrossCheck(
    'cc-summary-plan',
    'Сводная / Выручка план-факт',
    'План выручки',
    full.totals.planRevenue,
    rootPlanFact?.totalPlan ?? 0
  );
  registerCrossCheck(
    'cc-planfact-fact',
    'Выручка план-факт',
    'Факт периода',
    full.totals.factRevenue,
    rootPlanFact?.totalFact ?? 0
  );

  const matUuBu = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'uu_bu',
  });
  const rootUuBu = matUuBu.nodeMap.get(matUuBu.rootId);
  registerCrossCheck(
    'cc-uubu-uu',
    'УУ vs БУ',
    'Оперативный факт (УУ)',
    totalUu,
    rootUuBu?.totalUu ?? 0
  );
  registerCrossCheck(
    'cc-uubu-bu',
    'УУ vs БУ',
    'Закрытые акты (БУ)',
    totalBu,
    rootUuBu?.totalBu ?? 0
  );

  const matAdj = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'forecast_adj',
  });
  const rootAdj = matAdj.nodeMap.get(matAdj.rootId);
  registerCrossCheck(
    'cc-adj',
    'После корректировки',
    'Выручка после корректировки',
    full.totals.adjustedRevenue,
    rootAdj?.totalAdjusted ?? 0
  );

  const matAnnual = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'year',
    mode: 'annual_plan',
  });
  const rootAnnual = matAnnual.nodeMap.get(matAnnual.rootId);
  registerCrossCheck(
    'cc-annual-plan',
    'Выполнение годового плана',
    'План по годам',
    full.totals.planRevenue,
    rootAnnual?.totalPlan ?? 0
  );

  const matMargin = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'gross_margin',
  });
  const rootMargin = matMargin.nodeMap.get(matMargin.rootId);
  registerCrossCheck(
    'cc-margin-rub',
    'Валовая маржа',
    'Валовая маржа ₽',
    full.totals.grossMarginRub,
    (rootMargin?.totalPlan ?? 0) - (rootMargin?.totalDirectCost ?? 0)
  );

  const matCashflow = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'cashflow_timeline',
  });
  const rootCashflow = matCashflow.nodeMap.get(matCashflow.rootId);
  const cutoffCumRow =
    [...full.monthlyRows].reverse().find((r) => r.month <= REPORT_MONTH) ??
    full.monthlyRows[full.monthlyRows.length - 1];
  registerCrossCheck(
    'cc-cashflow-gap',
    'График финансирования',
    'Кассовый разрыв на срез',
    cutoffCumRow?.cashGap ?? 0,
    rootCashflow?.cashGapAtCutoff ?? 0
  );

  let kpiOverdueBudget = 0;
  for (const p of projects) {
    for (const t of p.tasks) {
      if (!t.summary && t.finish < REPORT_DATE && t.progress < 100) {
        kpiOverdueBudget += t.budget;
      }
    }
  }
  const matOverdue = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'overdue',
  });
  const rootOverdue = matOverdue.nodeMap.get(matOverdue.rootId);
  registerCrossCheck(
    'cc-overdue-count',
    'Просроченные задачи',
    'Просрочено работ',
    full.totals.overdueWorks,
    rootOverdue?.totalOverdueCount ?? 0,
    'count'
  );
  registerCrossCheck(
    'cc-overdue-budget',
    'Просроченные задачи',
    'Сумма просроченных работ',
    kpiOverdueBudget,
    rootOverdue?.totalOverdueBudget ?? 0
  );

  const matContractors = buildHierarchyMatrix({
    projects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
    timeframe: 'month',
    mode: 'contractors',
  });
  const rootContractors = matContractors.nodeMap.get(matContractors.rootId);
  registerCrossCheck(
    'cc-contractors',
    'Подрядчики',
    'Портфель договоров',
    full.totals.planRevenue,
    rootContractors?.totalPlan ?? 0
  );

  return {
    ok:
      discrepancies.length === 0 &&
      checks.every((c) => c.passed) &&
      crossChecks.every((cc) => cc.passed),
    totalPortfolioBudget: full.totals.planRevenue,
    totalEarnedFact: full.totals.factRevenue,
    totalUu,
    totalBu,
    totalCumulativeActs: expectedCumulativeActs,
    totalOperationalAdvances,
    lastMonthCumulativePlan: lastCumPlan,
    futureFactBaseline,
    checks,
    crossChecks,
    projectUuBuRows,
    discrepancies,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. TODAY STATUS ENGINE (21.01.2025 CUTOFF)                                 */
/* -------------------------------------------------------------------------- */

export interface TodaySilentEntity {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  kind: 'site' | 'contractor';
  daysSilent: number;
  lastReportDate: string | null;
}

export interface TodayStatusMetrics {
  cutoffDate: string;
  planToToday: number;
  factToToday: number;
  varianceRub: number;
  variancePct: number;
  varianceDays: number;
  latestReport: {
    projectId: string;
    projectName: string;
    date: string;
    timeStr: string;
    siteName: string;
    foremanName: string;
    worksUpdatedCount: number;
  } | null;
  silentEntities: TodaySilentEntity[];
}

export function computeTodayStatusMetrics(
  projects: DirectorProjectSource[],
  selectedProjectId: string | 'all'
): TodayStatusMetrics {
  const activeProjects =
    selectedProjectId === 'all'
      ? projects
      : projects.filter((p) => p.id === selectedProjectId);

  let planToToday = 0;
  let factToToday = 0;

  // Build daily plan cumulative curve around REPORT_DATE for accurate calendar lag/lead days
  const bounds = getPortfolioMonthBounds(activeProjects);
  const full = computeDirectorAnalytics({
    projects: activeProjects,
    selectedProjectId: 'all',
    monthFrom: bounds.minMonth,
    monthTo: bounds.maxMonth,
  });

  for (const p of activeProjects) {
    for (const t of p.tasks) {
      if (t.summary) continue;
      factToToday += t.fact;
      if (t.budget <= 0) continue;
      if (t.finish <= REPORT_DATE) {
        planToToday += t.budget;
      } else if (t.start <= REPORT_DATE) {
        const totalDays = Math.max(1, diffDaysIso(t.start, t.finish) + 1);
        const elapsedDays = Math.max(1, diffDaysIso(t.start, REPORT_DATE) + 1);
        planToToday += Math.round(t.budget * Math.min(1, elapsedDays / totalDays));
      }
    }
  }

  const varianceRub = factToToday - planToToday;
  const variancePct = planToToday > 0 ? (varianceRub / planToToday) * 100 : 0;

  // Estimate schedule variance in calendar days relative to REPORT_DATE:
  // find the month where planCumulative reaches factToToday vs REPORT_MONTH plan burn rate.
  let varianceDays = 0;
  if (planToToday > 0 && Math.abs(varianceRub) > 0) {
    const reportIdx = full.monthlyRows.findIndex((m) => m.month === REPORT_MONTH);
    const curMonthPlan = reportIdx >= 0 ? full.monthlyRows[reportIdx].planMonthly : 0;
    const prevMonthPlan = reportIdx > 0 ? full.monthlyRows[reportIdx - 1].planMonthly : 0;
    const activeDailyRate =
      Math.max(curMonthPlan, prevMonthPlan) > 0
        ? Math.max(curMonthPlan, prevMonthPlan) / 30
        : planToToday / 180;
    if (activeDailyRate > 0) {
      varianceDays = Math.round(varianceRub / activeDailyRate);
    }
  }

  // Latest daily report across active projects
  let latestReport: TodayStatusMetrics['latestReport'] = null;
  let bestSortKey = '';

  const silentEntities: TodaySilentEntity[] = [];

  for (const p of activeProjects) {
    const reports = p.dailyReports ?? [];
    for (const rep of reports) {
      const sortKey = `${rep.date}T${rep.submittedAt?.slice(11, 19) || '00:00:00'}`;
      if (sortKey > bestSortKey) {
        bestSortKey = sortKey;
        const timeMatch = rep.submittedAt?.match(/T(\d{2}:\d{2})/);
        latestReport = {
          projectId: p.id,
          projectName: p.name,
          date: rep.date,
          timeStr: timeMatch ? timeMatch[1] : '18:30',
          siteName: rep.siteName,
          foremanName: rep.foremanName,
          worksUpdatedCount: rep.works.filter((w) => w.dailyVolume > 0).length || rep.works.length,
        };
      }
    }

    // Track last report date per site
    const siteList =
      p.id.includes('zhk') || p.objectType === 'Жилой дом'
        ? DEFAULT_RESIDENTIAL_SITES
        : DEFAULT_FOREMAN_SITES;
    const lastBySite = new Map<string, string>();
    const lastByContractor = new Map<string, string>();

    for (const rep of reports) {
      const prevSiteDate = lastBySite.get(rep.siteName);
      if (!prevSiteDate || rep.date > prevSiteDate) {
        lastBySite.set(rep.siteName, rep.date);
      }
      for (const subName of rep.subcontractors) {
        const prevSub = lastByContractor.get(subName);
        if (!prevSub || rep.date > prevSub) {
          lastByContractor.set(subName, rep.date);
        }
      }
    }

    // Check sites: silent > 3 days (or never reported within last 10 days)
    for (const sName of siteList) {
      const lastD = lastBySite.get(sName) ?? null;
      const daysSilent = lastD ? Math.max(0, diffDaysIso(lastD, REPORT_DATE)) : 7;
      if (daysSilent > 3) {
        silentEntities.push({
          id: `${p.id}:site:${sName}`,
          projectId: p.id,
          projectName: p.name,
          name: sName,
          kind: 'site',
          daysSilent,
          lastReportDate: lastD,
        });
      }
    }

    // Check subcontractors with active tasks around Jan 2025 who didn't appear in reports > 3 days
    const activeContractorIds = new Set<string>();
    for (const t of p.tasks) {
      if (
        !t.summary &&
        t.contractorId &&
        t.budget > 0 &&
        t.progress < 100 &&
        t.start <= REPORT_DATE &&
        t.finish >= '2025-01-01'
      ) {
        activeContractorIds.add(t.contractorId);
      }
    }
    for (const cid of activeContractorIds) {
      const c = p.contractors.find((x) => x.id === cid);
      if (!c) continue;
      const lastD = lastByContractor.get(c.name) ?? null;
      const daysSilent = lastD ? Math.max(0, diffDaysIso(lastD, REPORT_DATE)) : 6;
      if (daysSilent > 3) {
        silentEntities.push({
          id: `${p.id}:contractor:${c.id}`,
          projectId: p.id,
          projectName: p.name,
          name: c.name,
          kind: 'contractor',
          daysSilent,
          lastReportDate: lastD,
        });
      }
    }
  }

  silentEntities.sort((a, b) => b.daysSilent - a.daysSilent || a.name.localeCompare(b.name));

  return {
    cutoffDate: REPORT_DATE,
    planToToday,
    factToToday,
    varianceRub,
    variancePct,
    varianceDays,
    latestReport,
    silentEntities,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. POWER BI HIERARCHY MATRIX ENGINE                                        */
/* -------------------------------------------------------------------------- */

export type MatrixMode =
  | 'plan_fact'
  | 'uu_bu'
  | 'forecast_adj'
  | 'annual_plan'
  | 'cashflow_timeline'
  | 'gross_margin'
  | 'overdue'
  | 'contractors';

export interface MatrixPeriodBucket {
  key: string;
  label: string;
}

export interface MatrixPeriodCell {
  plan: number;
  fact: number;
  uu: number;
  bu: number;
  adjusted: number;
  directCost: number;
  forecastRem: number;
  overdueBudget: number;
  overdueCount: number;
  maxLateDays: number;
  sumLateDays: number;
}

export type MatrixNodeLevel = 'portfolio' | 'project' | 'section' | 'work';

export interface MatrixHierarchyNode {
  id: string;
  parentId: string | null;
  levelType: MatrixNodeLevel;
  depth: number;
  projectId?: string;
  projectName?: string;
  wbsPath: string;
  title: string;
  contractorName?: string;
  forecastCoefficient?: number;
  task?: Task;
  sectionBreadcrumbs?: string[];
  valuesByPeriod: Record<string, MatrixPeriodCell>;
  totalPlan: number;
  totalFact: number;
  totalUu: number;
  totalBu: number;
  totalAdjusted: number;
  totalDirectCost: number;
  totalForecastRem: number;
  totalOverdueBudget: number;
  totalOverdueCount: number;
  maxLateDays: number;
  sumLateDays: number;
  cashGapAtCutoff: number;
  deviationRub: number;
  completionPct: number;
  hasChildren: boolean;
  childrenIds: string[];
}

export interface HierarchyMatrixResult {
  mode: MatrixMode;
  periods: MatrixPeriodBucket[];
  cutoffPeriodKey: string;
  rootId: string;
  nodeMap: Map<string, MatrixHierarchyNode>;
}

function monthToBucket(
  month: string,
  timeframe: TimeframeGranularity
): MatrixPeriodBucket {
  const year = month.slice(0, 4);
  const mo = Number(month.slice(5, 7)) || 1;
  if (timeframe === 'quarter') {
    const q = Math.ceil(mo / 3);
    return { key: `${year}-Q${q}`, label: `${q} кв. ${year}` };
  }
  if (timeframe === 'year') {
    return { key: year, label: `${year} г.` };
  }
  return { key: month, label: formatMonthLabelRu(month) };
}

function createEmptyCell(): MatrixPeriodCell {
  return {
    plan: 0,
    fact: 0,
    uu: 0,
    bu: 0,
    adjusted: 0,
    directCost: 0,
    forecastRem: 0,
    overdueBudget: 0,
    overdueCount: 0,
    maxLateDays: 0,
    sumLateDays: 0,
  };
}

export function buildHierarchyMatrix(args: {
  projects: DirectorProjectSource[];
  selectedProjectId: string | 'all';
  monthFrom: string;
  monthTo: string;
  timeframe: TimeframeGranularity;
  yearFilter?: string;
  mode?: MatrixMode;
}): HierarchyMatrixResult {
  const mode: MatrixMode = args.mode ?? 'plan_fact';
  const activeProjects =
    args.selectedProjectId === 'all'
      ? args.projects
      : args.projects.filter((p) => p.id === args.selectedProjectId);

  const projectUuBuMap = new Map<string, ProjectUuBuData>();
  let maxUuBuMonth = REPORT_MONTH;
  for (const proj of activeProjects) {
    const ubd = buildProjectUuBuData(proj);
    projectUuBuMap.set(proj.id, ubd);
    for (const mKey of ubd.monthlyUu.keys()) {
      if (mKey > maxUuBuMonth) maxUuBuMonth = mKey;
    }
    for (const mKey of ubd.monthlyBu.keys()) {
      if (mKey > maxUuBuMonth) maxUuBuMonth = mKey;
    }
  }

  const bounds = getPortfolioMonthBounds(activeProjects.length > 0 ? activeProjects : args.projects);
  const filteredMonths = bounds.allMonths.filter((m) => {
    if (args.yearFilter && !m.startsWith(`${args.yearFilter}-`)) return false;
    if (args.monthFrom && m < args.monthFrom) return false;
    if (args.monthTo && m > args.monthTo) return false;
    if (mode === 'uu_bu' && m > maxUuBuMonth) return false;
    if (mode === 'overdue' && m > REPORT_MONTH) return false;
    return true;
  });

  const effectiveMonths =
    filteredMonths.length > 0
      ? filteredMonths
      : args.yearFilter
        ? Array.from({ length: 12 }, (_, idx) => `${args.yearFilter}-${String(idx + 1).padStart(2, '0')}`)
        : mode === 'uu_bu'
          ? bounds.allMonths.filter((m) => m <= maxUuBuMonth)
          : mode === 'overdue'
            ? bounds.allMonths.filter((m) => m <= REPORT_MONTH)
            : bounds.allMonths;

  const activeMonthSet = new Set(effectiveMonths);
  const periodMap = new Map<string, MatrixPeriodBucket>();
  for (const m of effectiveMonths) {
    const b = monthToBucket(m, args.timeframe);
    if (!periodMap.has(b.key)) periodMap.set(b.key, b);
  }
  const periods = [...periodMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  const cutoffPeriodKey = monthToBucket(REPORT_MONTH, args.timeframe).key;

  const nodeMap = new Map<string, MatrixHierarchyNode>();
  const rootId = 'portfolio-root';

  const makeEmptyValues = (): Record<string, MatrixPeriodCell> => {
    const rec: Record<string, MatrixPeriodCell> = {};
    for (const p of periods) {
      rec[p.key] = createEmptyCell();
    }
    return rec;
  };

  const addValues = (
    target: Record<string, MatrixPeriodCell>,
    src: Record<string, MatrixPeriodCell>
  ) => {
    for (const p of periods) {
      const s = src[p.key];
      const t = target[p.key];
      if (!s || !t) continue;
      t.plan += s.plan;
      t.fact += s.fact;
      t.uu += s.uu;
      t.bu += s.bu;
      t.adjusted += s.adjusted;
      t.directCost += s.directCost;
      t.forecastRem += s.forecastRem;
      t.overdueBudget += s.overdueBudget;
      t.overdueCount += s.overdueCount;
      t.maxLateDays = Math.max(t.maxLateDays, s.maxLateDays);
      t.sumLateDays += s.sumLateDays;
    }
  };

  const finalizeTotals = (node: MatrixHierarchyNode) => {
    let tp = 0;
    let tf = 0;
    let tu = 0;
    let tb = 0;
    let ta = 0;
    let td = 0;
    let tr = 0;
    let tovB = 0;
    let tovC = 0;
    let maxL = 0;
    let sumL = 0;

    for (const p of periods) {
      const cell = node.valuesByPeriod[p.key];
      if (!cell) continue;
      tp += cell.plan;
      tf += cell.fact;
      tu += cell.uu;
      tb += cell.bu;
      ta += cell.adjusted;
      td += cell.directCost;
      tr += cell.forecastRem;
      tovB += cell.overdueBudget;
      tovC += cell.overdueCount;
      maxL = Math.max(maxL, cell.maxLateDays);
      sumL += cell.sumLateDays;
    }

    node.totalPlan = tp;
    node.totalFact = tf;
    node.totalUu = tu;
    node.totalBu = tb;
    node.totalAdjusted = ta;
    node.totalDirectCost = td;
    node.totalForecastRem = tr;
    node.totalOverdueBudget = tovB;
    node.totalOverdueCount = tovC;
    node.maxLateDays = maxL;
    node.sumLateDays = sumL;
    node.deviationRub = tf - tp;
    node.completionPct = tp > 0 ? (tf / tp) * 100 : tf > 0 ? 100 : 0;
  };

  const portfolioNode: MatrixHierarchyNode = {
    id: rootId,
    parentId: null,
    levelType: 'portfolio',
    depth: 0,
    wbsPath: 'ПОРТФЕЛЬ',
    title:
      activeProjects.length === 1
        ? `Портфель (${activeProjects[0].name})`
        : `Весь портфель (${activeProjects.length} проекта)`,
    valuesByPeriod: makeEmptyValues(),
    totalPlan: 0,
    totalFact: 0,
    totalUu: 0,
    totalBu: 0,
    totalAdjusted: 0,
    totalDirectCost: 0,
    totalForecastRem: 0,
    totalOverdueBudget: 0,
    totalOverdueCount: 0,
    maxLateDays: 0,
    sumLateDays: 0,
    cashGapAtCutoff: 0,
    deviationRub: 0,
    completionPct: 0,
    hasChildren: false,
    childrenIds: [],
  };
  nodeMap.set(rootId, portfolioNode);

  for (const proj of activeProjects) {
    const projectNodeId = `proj-${proj.id}`;
    const contractorMap = new Map(proj.contractors.map((c) => [c.id, c.name]));
    const modifiedSet = new Set(proj.userModifiedUids ?? []);
    const uuBuData = projectUuBuMap.get(proj.id) ?? buildProjectUuBuData(proj);

    // Compute exact per-contractor direct cost ratio matching computeDirectorAnalytics
    const cStats = new Map<
      string,
      { name: string; plan: number; fact: number; overdueBudget: number }
    >();
    for (const t of proj.tasks) {
      if (t.summary) continue;
      const cid = t.contractorId || 'unassigned';
      const cur = cStats.get(cid) ?? {
        name: contractorMap.get(cid) || 'Прочие исполнители',
        plan: 0,
        fact: 0,
        overdueBudget: 0,
      };
      cur.plan += t.budget;
      cur.fact += t.fact;
      if (t.finish < REPORT_DATE && t.progress < 100) cur.overdueBudget += t.budget;
      cStats.set(cid, cur);
    }
    const contractorCostRatio = new Map<string, number>();
    let projDirectCostFull = 0;
    let projPlanFull = 0;
    for (const [cid, st] of cStats.entries()) {
      if (cid === 'unassigned' && st.plan === 0 && st.fact === 0) continue;
      if (st.plan <= 0 && st.fact <= 0) continue;
      const ovR = st.plan > 0 ? st.overdueBudget / st.plan : 0;
      const compR = st.plan > 0 ? st.fact / st.plan : 0;
      const cr = computeContractorCostRatio(cid, st.name, ovR, compR);
      contractorCostRatio.set(cid, cr);
      projDirectCostFull += Math.round(st.plan * cr);
      projPlanFull += st.plan;
    }
    const projCostRatio = projPlanFull > 0 ? projDirectCostFull / projPlanFull : 0.84;

    const taskByUid = new Map<number, Task>();
    const childrenByPid = new Map<number | null, Task[]>();

    for (const t of proj.tasks) {
      taskByUid.set(t.uid, t);
      const pidKey = t.pid ?? null;
      const arr = childrenByPid.get(pidKey) ?? [];
      arr.push(t);
      childrenByPid.set(pidKey, arr);
    }

    // Skip single-child wrapper levels (0 / 1) that merely duplicate the project title
    let topTasks = childrenByPid.get(null) ?? [];
    while (
      topTasks.length === 1 &&
      topTasks[0].summary &&
      (childrenByPid.get(topTasks[0].uid)?.length ?? 0) > 0 &&
      topTasks[0].level <= 1
    ) {
      topTasks = childrenByPid.get(topTasks[0].uid) ?? [];
    }

    const projectNode: MatrixHierarchyNode = {
      id: projectNodeId,
      parentId: rootId,
      levelType: 'project',
      depth: 1,
      projectId: proj.id,
      projectName: proj.name,
      wbsPath: 'ПРОЕКТ',
      title: proj.name,
      forecastCoefficient: proj.forecastCoefficient,
      valuesByPeriod: makeEmptyValues(),
      totalPlan: 0,
      totalFact: 0,
      totalUu: 0,
      totalBu: 0,
      totalAdjusted: 0,
      totalDirectCost: 0,
      totalForecastRem: 0,
      totalOverdueBudget: 0,
      totalOverdueCount: 0,
      maxLateDays: 0,
      sumLateDays: 0,
      cashGapAtCutoff: 0,
      deviationRub: 0,
      completionPct: 0,
      hasChildren: false,
      childrenIds: [],
    };

    const visitTask = (
      task: Task,
      parentNodeId: string,
      depth: number,
      breadcrumbs: string[]
    ): MatrixHierarchyNode | null => {
      const nodeId = `${proj.id}-task-${task.uid}`;

      if (!task.summary) {
        const uMap = uuBuData.leafMonthUu.get(task.uid);
        const bMap = uuBuData.leafMonthBu.get(task.uid);
        const isOverdue = task.finish < REPORT_DATE && task.progress < 100;
        const lateDays = isOverdue ? Math.max(1, diffDaysIso(task.finish, REPORT_DATE)) : 0;

        if (mode === 'overdue' && !isOverdue) return null;
        if (mode !== 'overdue' && task.budget <= 0 && task.fact <= 0 && !uMap?.size && !bMap?.size) return null;

        const leafMonthPlan = new Map<string, number>();
        const leafMonthFact = new Map<string, number>();
        let lastPlanMonth: string | null = null;
        let lastFactMonth: string | null = null;
        let roundedPlanSum = 0;
        let roundedFactSum = 0;

        if (task.budget > 0) {
          const slices = distributeAmountByMonths(task.start, task.finish, task.budget);
          for (const sl of slices) {
            const rounded = Math.round(sl.amount);
            leafMonthPlan.set(sl.month, (leafMonthPlan.get(sl.month) ?? 0) + rounded);
            roundedPlanSum += rounded;
            if (rounded > 0) lastPlanMonth = sl.month;
          }
          if (lastPlanMonth && roundedPlanSum !== task.budget) {
            leafMonthPlan.set(
              lastPlanMonth,
              (leafMonthPlan.get(lastPlanMonth) ?? 0) + (task.budget - roundedPlanSum)
            );
          }
        }

        if (task.fact > 0) {
          const win = getTaskFactDistributionWindow(task, modifiedSet.has(task.uid));
          const slices = distributeAmountByMonths(win.startIso, win.endIso, task.fact);
          for (const sl of slices) {
            const rounded = Math.round(sl.amount);
            leafMonthFact.set(sl.month, (leafMonthFact.get(sl.month) ?? 0) + rounded);
            roundedFactSum += rounded;
            if (rounded > 0) lastFactMonth = sl.month;
          }
          if (lastFactMonth && roundedFactSum !== task.fact) {
            leafMonthFact.set(
              lastFactMonth,
              (leafMonthFact.get(lastFactMonth) ?? 0) + (task.fact - roundedFactSum)
            );
          }
        }

        const costRatio = contractorCostRatio.get(task.contractorId || 'unassigned') ?? 0.85;
        const values = makeEmptyValues();
        let hasActiveValue = false;

        if (mode === 'overdue') {
          const finishMonth = task.finish.slice(0, 7);
          const targetMonth = activeMonthSet.has(finishMonth)
            ? finishMonth
            : effectiveMonths[effectiveMonths.length - 1];
          if (targetMonth) {
            const bKey = monthToBucket(targetMonth, args.timeframe).key;
            if (values[bKey]) {
              values[bKey].overdueBudget += task.budget;
              values[bKey].overdueCount += 1;
              values[bKey].maxLateDays = Math.max(values[bKey].maxLateDays, lateDays);
              values[bKey].sumLateDays += lateDays;
              values[bKey].plan += task.budget;
              values[bKey].fact += task.fact;
              hasActiveValue = true;
            }
          }
        } else {
          for (const [mKey, amt] of leafMonthPlan.entries()) {
            if (!activeMonthSet.has(mKey) || amt === 0) continue;
            const bKey = monthToBucket(mKey, args.timeframe).key;
            const cell = values[bKey];
            if (cell) {
              cell.plan += amt;
              cell.adjusted += Math.round(amt * proj.forecastCoefficient);
              cell.directCost += Math.round(amt * costRatio);
              if (mKey >= REPORT_MONTH) {
                const fInM = leafMonthFact.get(mKey) ?? 0;
                cell.forecastRem += Math.max(0, amt - fInM);
              }
              hasActiveValue = true;
            }
          }
          for (const [mKey, amt] of leafMonthFact.entries()) {
            if (!activeMonthSet.has(mKey) || amt === 0) continue;
            const bKey = monthToBucket(mKey, args.timeframe).key;
            const cell = values[bKey];
            if (cell) {
              cell.fact += amt;
              hasActiveValue = true;
            }
          }
          if (uMap) {
            for (const [mKey, amt] of uMap.entries()) {
              if (!activeMonthSet.has(mKey) || amt === 0) continue;
              const bKey = monthToBucket(mKey, args.timeframe).key;
              if (values[bKey]) {
                values[bKey].uu += amt;
                hasActiveValue = true;
              }
            }
          }
          if (bMap) {
            for (const [mKey, amt] of bMap.entries()) {
              if (!activeMonthSet.has(mKey) || amt === 0) continue;
              const bKey = monthToBucket(mKey, args.timeframe).key;
              if (values[bKey]) {
                values[bKey].bu += amt;
                hasActiveValue = true;
              }
            }
          }
        }

        if (!hasActiveValue) return null;

        const leafNode: MatrixHierarchyNode = {
          id: nodeId,
          parentId: parentNodeId,
          levelType: 'work',
          depth,
          projectId: proj.id,
          projectName: proj.name,
          wbsPath: task.path,
          title: task.name,
          contractorName: task.contractorId
            ? contractorMap.get(task.contractorId) || 'Исполнитель'
            : 'Не назначен',
          forecastCoefficient: proj.forecastCoefficient,
          task,
          sectionBreadcrumbs: breadcrumbs,
          valuesByPeriod: values,
          totalPlan: 0,
          totalFact: 0,
          totalUu: 0,
          totalBu: 0,
          totalAdjusted: 0,
          totalDirectCost: 0,
          totalForecastRem: 0,
          totalOverdueBudget: 0,
          totalOverdueCount: 0,
          maxLateDays: 0,
          sumLateDays: 0,
          cashGapAtCutoff: 0,
          deviationRub: 0,
          completionPct: 0,
          hasChildren: false,
          childrenIds: [],
        };
        finalizeTotals(leafNode);
        nodeMap.set(nodeId, leafNode);
        return leafNode;
      }

      const rawChildren = childrenByPid.get(task.uid) ?? [];
      const values = makeEmptyValues();
      const childIds: string[] = [];
      const nextCrumbs = [...breadcrumbs, `${task.path} ${task.name}`];

      for (const ch of rawChildren) {
        const chNode = visitTask(ch, nodeId, depth + 1, nextCrumbs);
        if (chNode) {
          childIds.push(chNode.id);
          addValues(values, chNode.valuesByPeriod);
        }
      }

      if (childIds.length === 0) return null;

      const secNode: MatrixHierarchyNode = {
        id: nodeId,
        parentId: parentNodeId,
        levelType: 'section',
        depth,
        projectId: proj.id,
        projectName: proj.name,
        wbsPath: task.path,
        title: task.name,
        forecastCoefficient: proj.forecastCoefficient,
        valuesByPeriod: values,
        totalPlan: 0,
        totalFact: 0,
        totalUu: 0,
        totalBu: 0,
        totalAdjusted: 0,
        totalDirectCost: 0,
        totalForecastRem: 0,
        totalOverdueBudget: 0,
        totalOverdueCount: 0,
        maxLateDays: 0,
        sumLateDays: 0,
        cashGapAtCutoff: 0,
        deviationRub: 0,
        completionPct: 0,
        hasChildren: true,
        childrenIds: childIds,
      };
      finalizeTotals(secNode);
      nodeMap.set(nodeId, secNode);
      return secNode;
    };

    for (const top of topTasks) {
      const childNode = visitTask(top, projectNodeId, 2, []);
      if (childNode) {
        projectNode.childrenIds.push(childNode.id);
        addValues(projectNode.valuesByPeriod, childNode.valuesByPeriod);
      }
    }

    if (projectNode.childrenIds.length > 0) {
      projectNode.hasChildren = true;
      finalizeTotals(projectNode);
      nodeMap.set(projectNodeId, projectNode);

      // Reconcile per-leaf rounding residual for adjusted & directCost so matrix equals KPIs down to 0 ₽
      if (mode !== 'overdue') {
        const targetProjAdjusted = Math.round(projectNode.totalPlan * proj.forecastCoefficient);
        const adjResidual = targetProjAdjusted - projectNode.totalAdjusted;
        const targetProjDirectCost = Math.round(projectNode.totalPlan * projCostRatio);
        const dcResidual = targetProjDirectCost - projectNode.totalDirectCost;

        if (adjResidual !== 0 || dcResidual !== 0) {
          let bestLeaf: MatrixHierarchyNode | null = null;
          let bestPeriodKey: string | null = null;
          let bestPlanVal = -1;

          const findBestLeaf = (n: MatrixHierarchyNode) => {
            if (!n.hasChildren) {
              for (const p of periods) {
                const c = n.valuesByPeriod[p.key];
                if (c && c.plan > bestPlanVal) {
                  bestPlanVal = c.plan;
                  bestLeaf = n;
                  bestPeriodKey = p.key;
                }
              }
              return;
            }
            for (const cid of n.childrenIds) {
              const ch = nodeMap.get(cid);
              if (ch) findBestLeaf(ch);
            }
          };
          findBestLeaf(projectNode);

          if (bestLeaf && bestPeriodKey) {
            const targetCell = (bestLeaf as MatrixHierarchyNode).valuesByPeriod[bestPeriodKey];
            if (targetCell) {
              targetCell.adjusted += adjResidual;
              targetCell.directCost += dcResidual;
              let cur: MatrixHierarchyNode | undefined = bestLeaf;
              while (cur && cur.id !== rootId) {
                if (cur.id !== (bestLeaf as MatrixHierarchyNode).id) {
                  const ancCell = cur.valuesByPeriod[bestPeriodKey];
                  if (ancCell) {
                    ancCell.adjusted += adjResidual;
                    ancCell.directCost += dcResidual;
                  }
                }
                finalizeTotals(cur);
                cur = cur.parentId ? nodeMap.get(cur.parentId) : undefined;
              }
            }
          }
        }
      }

      portfolioNode.childrenIds.push(projectNodeId);
      addValues(portfolioNode.valuesByPeriod, projectNode.valuesByPeriod);
    }
  }

  portfolioNode.hasChildren = portfolioNode.childrenIds.length > 0;
  finalizeTotals(portfolioNode);

  // If mode === 'cashflow_timeline', convert period cells into cumulative running values
  // and compute cashGapAtCutoff (at or before REPORT_MONTH period).
  if (mode === 'cashflow_timeline') {
    for (const node of nodeMap.values()) {
      let runPlan = 0;
      let runFact = 0;
      let gapAtCutoff = 0;
      let sawCutoff = false;
      for (const p of periods) {
        const cell = node.valuesByPeriod[p.key];
        if (!cell) continue;
        runPlan += cell.plan;
        runFact += cell.fact;
        cell.plan = runPlan;
        cell.fact = runFact;
        if (p.key <= cutoffPeriodKey) {
          gapAtCutoff = runFact - runPlan;
          sawCutoff = true;
        }
      }
      if (!sawCutoff && periods.length > 0) {
        gapAtCutoff = node.totalFact - node.totalPlan;
      }
      node.cashGapAtCutoff = gapAtCutoff;
    }
  }

  return {
    mode,
    periods,
    cutoffPeriodKey,
    rootId,
    nodeMap,
  };
}

