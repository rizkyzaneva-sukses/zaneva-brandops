import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { ensureOmzetLainnyaFixOnce } from '@/lib/kpiEngine';
import { isYearArchived } from '@/lib/yearArchive';
import {
  aggregateKpi,
  DEFAULT_MONTHLY_WEIGHTS,
  distributeAnnualToMonthly,
  evaluateMetricScore,
  getBusinessNow,
  getMonthlyAggMode,
  getPeriodsForMonth,
  hasNumericValue,
  parseAutoSumConfig,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  rollupMonthlyValues,
  selectAutoSumSources,
  toDateOnly,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

type KpiGroup = 'Sales' | 'Ads' | 'Medsos' | 'Creative Output' | 'Lainnya';
type QuarterFilter = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'ALL';

const VALID_QUARTERS = new Set<string>(['Q1', 'Q2', 'Q3', 'Q4', 'ALL']);

function getKpiGroup(kpiName: string, metricCategory: MetricCategoryType): KpiGroup {
  if (/gmv|om[sz]et|revenue|order/i.test(kpiName) && !/order\s*(selesai|cancel)/i.test(kpiName)) {
    return 'Sales';
  }
  if (/roas|acos|iklan|ads|biaya\s*marketing/i.test(kpiName)) {
    return 'Ads';
  }
  if (metricCategory === 'KPI_UTAMA' && /instagram|tiktok|reels|follower|jangkauan|viewer/i.test(kpiName)) {
    return 'Medsos';
  }
  if (/konten\s*publish/i.test(kpiName)) {
    return 'Creative Output';
  }
  return 'Lainnya';
}

function getDefaultQuarter(monthIdx: number): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  if (monthIdx <= 2) return 'Q1';
  if (monthIdx <= 5) return 'Q2';
  if (monthIdx <= 8) return 'Q3';
  return 'Q4';
}

interface WeeklyKpiSnapshot {
  kpi_item_id?: string;
  kpi_name?: string;
  actual?: unknown;
}

interface MonthlyScorecardSnapshot {
  kpi_item_id?: string;
  kpi_name?: string;
  actual_monthly?: unknown;
}

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  let brand_id = searchParams.get('brand_id') || '';
  if (session.user.role === 'brand_manager') {
    brand_id = session.user.brand_id || '';
  }

  if (!brand_id) {
    return NextResponse.json({ error: 'brand_id wajib diisi' }, { status: 400 });
  }

  const now = getBusinessNow();
  const defaultMonthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month_year = (searchParams.get('month_year') || defaultMonthYear).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month_year)) {
    return NextResponse.json({ error: 'Format month_year harus YYYY-MM' }, { status: 400 });
  }

  const [yearStr, monthStr] = month_year.split('-');
  const year = parseInt(yearStr, 10);
  const mIdx = parseInt(monthStr, 10) - 1;
  const activeQuarter = getDefaultQuarter(mIdx);

  const quarterParam = searchParams.get('quarter')?.trim().toUpperCase();
  if (quarterParam && !VALID_QUARTERS.has(quarterParam)) {
    return NextResponse.json({ error: 'Parameter quarter harus Q1, Q2, Q3, Q4, atau ALL' }, { status: 400 });
  }
  const quarter: QuarterFilter = (quarterParam as QuarterFilter | undefined) || activeQuarter;

  await ensureOmzetLainnyaFixOnce();

  const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
  if (!brand) {
    return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });
  }

  const monthPeriods = getPeriodsForMonth(month_year);
  const weekLabels = monthPeriods.map((p) => p.week_label);
  const monthStartStr = monthPeriods[0].week_start;
  const monthEndStr = monthPeriods[monthPeriods.length - 1].week_end;
  const monthStart = new Date(`${monthStartStr}T00:00:00.000Z`);
  const monthEnd = new Date(`${monthEndStr}T23:59:59.999Z`);
  const monthLabel = format(new Date(year, mIdx, 1), 'MMMM yyyy', { locale: idLocale });

  const [
    kpiConfigs,
    annualTargets,
    weeklyTargets,
    monthlyReport,
    weeklyReports,
    standups,
    okrEntries,
    projectEntries,
    archivedFlag,
  ] = await Promise.all([
    prisma.kpiBrandConfig.findMany({
      where: { brand_id, is_enabled: true, kpi_item: { is_active: true } },
      include: { kpi_item: true },
    }),
    prisma.kpiAnnualTarget.findMany({
      where: { brand_id, year },
    }),
    prisma.kpiWeeklyTarget.findMany({
      where: { brand_id, week_label: { in: weekLabels } },
    }),
    prisma.monthlyReport.findFirst({
      where: { brand_id, month_year, status: { in: ['submitted', 'reviewed'] } },
    }),
    prisma.weeklyReport.findMany({
      where: { brand_id, week_label: { in: weekLabels }, status: { in: ['submitted', 'reviewed'] } },
    }),
    prisma.standup.findMany({
      where: {
        brand_id,
        standup_date: { gte: monthStart, lte: monthEnd },
        session: 'sore',
        status: 'submitted',
      },
    }),
    prisma.okrEntry.findMany({
      where: {
        brand_id,
        year,
        ...(quarter !== 'ALL' ? { quarter } : {}),
      },
      include: { kpi_item: { select: { id: true, name: true, unit: true, unitType: true } } },
      orderBy: [{ quarter: 'asc' }, { created_at: 'asc' }],
    }),
    prisma.projectEntry.findMany({
      where: { brand_id, year },
      include: { kpi_item: { select: { id: true, name: true, unit: true, unitType: true } } },
      orderBy: [{ created_at: 'desc' }],
    }),
    isYearArchived(year),
  ]);

  kpiConfigs.sort((a, b) => a.kpi_item.order_num - b.kpi_item.order_num);

  const standupRows = standups.map((s) => ({
    ...s,
    standup_date: toDateOnly(s.standup_date),
    daily_log: (s.daily_log && typeof s.daily_log === 'object' ? s.daily_log : {}) as Record<string, unknown>,
  }));

  const standupDaysTotal = new Set(standupRows.map((s) => s.standup_date)).size;

  const wrByWeekLabel = new Map<string, (typeof weeklyReports)[number]>();
  for (const wr of weeklyReports) {
    wrByWeekLabel.set(wr.week_label, wr);
  }

  const annualByKpiId = new Map(annualTargets.map((a) => [a.kpi_item_id, a]));
  const weeklyTargetsByKpiId = new Map<string, number[]>();
  for (const wt of weeklyTargets) {
    const arr = weeklyTargetsByKpiId.get(wt.kpi_item_id) || [];
    arr.push(wt.target_value);
    weeklyTargetsByKpiId.set(wt.kpi_item_id, arr);
  }

  const scorecardEntries = Array.isArray(monthlyReport?.scorecard)
    ? (monthlyReport.scorecard as MonthlyScorecardSnapshot[])
    : [];

  // Precompute live monthly & P1..P4 standup aggregates + days_logged + WR entries per enabled KPI
  type PrecomputedKpi = {
    config: (typeof kpiConfigs)[number];
    kpi: (typeof kpiConfigs)[number]['kpi_item'];
    metricCategory: MetricCategoryType;
    scoringDirection: ScoringDirectionType;
    unitType: UnitTypeValue;
    higher_is_better: boolean;
    agg_mode: 'sum' | 'avg';
    standupMonthly: number | null;
    standupPeriods: [number | null, number | null, number | null, number | null];
    loggedDates: Set<string>;
    days_logged: number;
    wrPeriods: [number | null, number | null, number | null, number | null];
    wrVals: number[];
    mrActual: number | null;
  };

  const precomputedList: PrecomputedKpi[] = kpiConfigs.map((config) => {
    const kpi = config.kpi_item;
    const metricCategory = resolveMetricCategory(kpi.metricCategory, kpi.name);
    const higherIsBetter = kpi.higher_is_better !== false && kpi.scoringDirection !== 'LOWER_IS_BETTER';
    const scoringDirection = resolveScoringDirection(kpi.scoringDirection, higherIsBetter, metricCategory);
    const unitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.name);
    const agg_mode = getMonthlyAggMode(kpi.unit, kpi.name, kpi.auto_aggregation, unitType);

    const canAggregateStandup =
      kpi.category === 'auto_daily_log' || (kpi.category === 'manual' && Boolean(kpi.auto_source));

    const standupMonthly = canAggregateStandup
      ? aggregateKpi(standupRows, kpi, monthStartStr, monthEndStr)
      : null;

    const standupPeriods: [number | null, number | null, number | null, number | null] = [
      canAggregateStandup ? aggregateKpi(standupRows, kpi, monthPeriods[0].week_start, monthPeriods[0].week_end) : null,
      canAggregateStandup ? aggregateKpi(standupRows, kpi, monthPeriods[1].week_start, monthPeriods[1].week_end) : null,
      canAggregateStandup ? aggregateKpi(standupRows, kpi, monthPeriods[2].week_start, monthPeriods[2].week_end) : null,
      canAggregateStandup ? aggregateKpi(standupRows, kpi, monthPeriods[3].week_start, monthPeriods[3].week_end) : null,
    ];

    const loggedDates = new Set<string>();
    if (kpi.auto_source) {
      for (const s of standupRows) {
        const raw = s.daily_log[kpi.auto_source];
        if (hasNumericValue(raw)) {
          loggedDates.add(s.standup_date);
        }
      }
    }

    const wrPeriods: [number | null, number | null, number | null, number | null] = [null, null, null, null];
    const wrVals: number[] = [];
    monthPeriods.forEach((pd, idx) => {
      const wr = wrByWeekLabel.get(pd.week_label);
      if (!wr || !Array.isArray(wr.kpis)) return;
      const entry = (wr.kpis as WeeklyKpiSnapshot[]).find(
        (k) => k.kpi_item_id === kpi.id || (k.kpi_name && k.kpi_name.toLowerCase() === kpi.name.toLowerCase())
      );
      if (entry && hasNumericValue(entry.actual)) {
        const val = parseNum(entry.actual);
        wrPeriods[idx] = val;
        wrVals.push(val);
      }
    });

    let mrActual: number | null = null;
    if (monthlyReport && scorecardEntries.length > 0) {
      const scEntry = scorecardEntries.find(
        (e) =>
          (e.kpi_item_id && e.kpi_item_id === kpi.id) ||
          (e.kpi_name && e.kpi_name.toLowerCase() === kpi.name.toLowerCase())
      );
      if (scEntry && hasNumericValue(scEntry.actual_monthly)) {
        mrActual = parseNum(scEntry.actual_monthly);
      }
    }

    return {
      config,
      kpi,
      metricCategory,
      scoringDirection,
      unitType,
      higher_is_better: higherIsBetter,
      agg_mode,
      standupMonthly,
      standupPeriods,
      loggedDates,
      days_logged: loggedDates.size,
      wrPeriods,
      wrVals,
      mrActual,
    };
  });

  const preById = new Map(precomputedList.map((p) => [p.kpi.id, p]));
  const autoSumSourcePool = precomputedList.map((p) => ({
    kpi_item_id: p.kpi.id,
    kpi_name: p.kpi.name,
    unit: p.kpi.unit,
    category: p.kpi.category,
    auto_source_role: p.kpi.auto_source_role,
    aggregateTargetCode: p.kpi.aggregateTargetCode,
  }));

  function getTargetForKpi(p: PrecomputedKpi): { target: number; target_source: 'annual_target' | 'weekly_targets' | 'none' } {
    const savedAnnual = annualByKpiId.get(p.kpi.id);
    if (savedAnnual) {
      if (Array.isArray(savedAnnual.monthly_targets) && savedAnnual.monthly_targets.length > mIdx) {
        const mVal = Number(savedAnnual.monthly_targets[mIdx]);
        if (Number.isFinite(mVal) && mVal > 0) {
          return { target: mVal, target_source: 'annual_target' };
        }
      } else if (savedAnnual.annual_target > 0) {
        const weights =
          Array.isArray(savedAnnual.monthly_weights) && savedAnnual.monthly_weights.length === 12
            ? savedAnnual.monthly_weights.map((w) => Number(w) || 0)
            : DEFAULT_MONTHLY_WEIGHTS;
        const distributed = distributeAnnualToMonthly(savedAnnual.annual_target, weights, p.agg_mode);
        if (distributed[mIdx] > 0) {
          return { target: distributed[mIdx], target_source: 'annual_target' };
        }
      }
    }

    const wtVals = (weeklyTargetsByKpiId.get(p.kpi.id) || []).filter((v) => Number.isFinite(v) && v > 0);
    if (wtVals.length > 0) {
      return { target: rollupMonthlyValues(wtVals, p.agg_mode), target_source: 'weekly_targets' };
    }

    if (savedAnnual && Array.isArray(savedAnnual.monthly_targets) && savedAnnual.monthly_targets.length > mIdx) {
      const mVal = Number(savedAnnual.monthly_targets[mIdx]);
      if (Number.isFinite(mVal)) {
        return { target: mVal, target_source: 'annual_target' };
      }
    }

    return { target: 0, target_source: 'none' };
  }

  function getSourceActualForBreakdown(p: PrecomputedKpi): number | null {
    if (p.metricCategory === 'DAILY_ACTIVITY') {
      if (p.standupMonthly !== null) return p.standupMonthly;
      if (p.wrVals.length > 0) return rollupMonthlyValues(p.wrVals, p.agg_mode);
      return null;
    }
    if (p.mrActual !== null) return p.mrActual;
    if (p.wrVals.length > 0) return rollupMonthlyValues(p.wrVals, p.agg_mode);
    if (p.standupMonthly !== null) return p.standupMonthly;
    return null;
  }

  function resolveMonthlyActual(p: PrecomputedKpi): {
    actual: number | null;
    source_note: 'monthly_report' | 'weekly_reports' | 'auto_aggregate' | 'live_standup' | 'none';
    breakdown?: { kpi_name: string; actual: number }[];
    days_logged: number;
    periods: [number | null, number | null, number | null, number | null];
  } {
    let breakdown: { kpi_name: string; actual: number }[] | undefined;
    let breakdownHasData = false;
    let breakdownSum = 0;
    let sourceConfigs: PrecomputedKpi[] = [];

    if (p.kpi.category === 'auto_sum') {
      const sumConfig = parseAutoSumConfig(p.kpi.platform, p.kpi.auto_source_role);
      const selected = selectAutoSumSources(autoSumSourcePool, sumConfig);
      sourceConfigs = selected.map((s) => preById.get(s.kpi_item_id)!).filter(Boolean);

      if (sumConfig.formula === 'aggregate_target' || Boolean(sumConfig.target_code)) {
        breakdown = sourceConfigs.map((sc) => {
          const val = getSourceActualForBreakdown(sc);
          if (val !== null) breakdownHasData = true;
          return { kpi_name: sc.kpi.name, actual: val ?? 0 };
        });
        breakdownSum = breakdown.reduce((sum, item) => sum + item.actual, 0);
      }
    }

    // Period values P1..P4
    const periods: [number | null, number | null, number | null, number | null] = [0, 1, 2, 3].map((idx) => {
      if (p.kpi.category === 'auto_sum') {
        if (p.wrPeriods[idx] !== null) return p.wrPeriods[idx];
        let sum = 0;
        let hasAny = false;
        for (const sc of sourceConfigs) {
          const v = sc.standupPeriods[idx] ?? sc.wrPeriods[idx];
          if (v !== null) {
            sum += v;
            hasAny = true;
          }
        }
        return hasAny ? sum : null;
      }
      return p.wrPeriods[idx] ?? p.standupPeriods[idx];
    }) as [number | null, number | null, number | null, number | null];

    let daysLogged = p.days_logged;
    if (p.kpi.category === 'auto_sum' && !p.kpi.auto_source) {
      const unionDates = new Set<string>();
      for (const sc of sourceConfigs) {
        for (const d of sc.loggedDates) unionDates.add(d);
      }
      daysLogged = unionDates.size;
    }

    // 1. MonthlyReport scorecard
    if (p.mrActual !== null) {
      if (breakdown && p.mrActual === 0 && breakdownSum > 0) {
        return { actual: breakdownSum, source_note: 'auto_aggregate', breakdown, days_logged: daysLogged, periods };
      }
      return {
        actual: p.mrActual,
        source_note: 'monthly_report',
        ...(breakdown ? { breakdown } : {}),
        days_logged: daysLogged,
        periods,
      };
    }

    // 2. WeeklyReports for the 4 periods
    if (p.wrVals.length > 0) {
      const wrRollup = rollupMonthlyValues(p.wrVals, p.agg_mode);
      if (breakdown && wrRollup === 0 && breakdownSum > 0) {
        return { actual: breakdownSum, source_note: 'auto_aggregate', breakdown, days_logged: daysLogged, periods };
      }
      return {
        actual: wrRollup,
        source_note: 'weekly_reports',
        ...(breakdown ? { breakdown } : {}),
        days_logged: daysLogged,
        periods,
      };
    }

    // 3. auto_sum
    if (p.kpi.category === 'auto_sum') {
      if (breakdown) {
        return {
          actual: breakdownHasData || breakdownSum > 0 ? breakdownSum : null,
          source_note: breakdownHasData || breakdownSum > 0 ? 'auto_aggregate' : 'none',
          breakdown,
          days_logged: daysLogged,
          periods,
        };
      }
      let sum = 0;
      let hasAny = false;
      for (const sc of sourceConfigs) {
        const val = getSourceActualForBreakdown(sc);
        if (val !== null) {
          sum += val;
          hasAny = true;
        }
      }
      return {
        actual: hasAny ? sum : null,
        source_note: hasAny ? 'auto_aggregate' : 'none',
        days_logged: daysLogged,
        periods,
      };
    }

    // 4. auto_daily_log (or manual with auto_source logged in standups)
    if (p.kpi.category === 'auto_daily_log' || p.standupMonthly !== null) {
      return {
        actual: p.standupMonthly,
        source_note: p.standupMonthly !== null ? 'live_standup' : 'none',
        days_logged: daysLogged,
        periods,
      };
    }

    return { actual: null, source_note: 'none', days_logged: daysLogged, periods };
  }

  const resolvedActualByKpiId = new Map<string, ReturnType<typeof resolveMonthlyActual>>();
  for (const p of precomputedList) {
    resolvedActualByKpiId.set(p.kpi.id, resolveMonthlyActual(p));
  }

  // Layer 1 + Info Only: kpi_bulanan
  const kpi_bulanan = precomputedList
    .filter((p) => p.metricCategory === 'KPI_UTAMA' || p.metricCategory === 'INFO_ONLY')
    .map((p) => {
      const { target, target_source } = getTargetForKpi(p);
      const res = resolvedActualByKpiId.get(p.kpi.id)!;
      const evalRes = evaluateMetricScore({
        actual: res.actual,
        target,
        metricCategory: p.metricCategory,
        scoringDirection: p.scoringDirection,
      });

      return {
        kpi_item_id: p.kpi.id,
        kpi_name: p.kpi.name,
        group: getKpiGroup(p.kpi.name, p.metricCategory),
        category: p.kpi.category,
        unit: p.kpi.unit,
        unitType: p.unitType,
        metricCategory: p.metricCategory,
        scoringDirection: p.scoringDirection,
        higher_is_better: p.higher_is_better,
        agg_mode: p.agg_mode,
        target,
        target_source,
        actual: res.actual,
        source_note: res.source_note,
        pct: evalRes.pct,
        score: evalRes.score,
        score_kind: evalRes.kind,
        status: evalRes.status,
        status_label: evalRes.label,
        days_logged: res.days_logged,
        p1: res.periods[0],
        p2: res.periods[1],
        p3: res.periods[2],
        p4: res.periods[3],
        ...(res.breakdown ? { breakdown: res.breakdown } : {}),
        aggregateTargetCode: p.kpi.aggregateTargetCode || null,
        auto_source: p.kpi.auto_source || null,
        auto_source_role: p.kpi.auto_source_role || null,
      };
    });

  // Summary across kpi_bulanan
  const scoredRows = kpi_bulanan.filter((r) => r.score_kind === 'scored' && r.score !== null);
  const overall_score =
    scoredRows.length > 0
      ? Math.round(scoredRows.reduce((a, b) => a + (b.score || 0), 0) / scoredRows.length)
      : null;

  const summary = {
    overall_score,
    scored_count: scoredRows.length,
    total_kpi_bulanan: kpi_bulanan.length,
    achieved: scoredRows.filter((r) => r.status === 'achieved').length,
    on_track: scoredRows.filter((r) => r.status === 'on_track').length,
    at_risk: scoredRows.filter((r) => r.status === 'at_risk').length,
    behind: scoredRows.filter((r) => r.status === 'behind').length,
    no_target: kpi_bulanan.filter((r) => r.score_kind === 'no_target').length,
    no_data: kpi_bulanan.filter((r) => r.score_kind === 'no_data').length,
    info_only: kpi_bulanan.filter((r) => r.score_kind === 'info_only').length,
  };

  // Layer 2: daily_activity (no target, no pct, no score)
  const daily_activity = precomputedList
    .filter((p) => p.metricCategory === 'DAILY_ACTIVITY')
    .map((p) => {
      const hasStandupData = p.standupMonthly !== null || p.standupPeriods.some((v) => v !== null);
      const useWrFallback = !hasStandupData && p.wrVals.length > 0;
      const p1 = hasStandupData ? (p.standupPeriods[0] ?? 0) : (p.wrPeriods[0] ?? 0);
      const p2 = hasStandupData ? (p.standupPeriods[1] ?? 0) : (p.wrPeriods[1] ?? 0);
      const p3 = hasStandupData ? (p.standupPeriods[2] ?? 0) : (p.wrPeriods[2] ?? 0);
      const p4 = hasStandupData ? (p.standupPeriods[3] ?? 0) : (p.wrPeriods[3] ?? 0);
      const total_monthly = hasStandupData
        ? (p.standupMonthly ?? 0)
        : useWrFallback
          ? rollupMonthlyValues(p.wrVals, p.agg_mode)
          : 0;

      return {
        kpi_item_id: p.kpi.id,
        kpi_name: p.kpi.name,
        unit: p.kpi.unit,
        unitType: p.unitType,
        agg_mode: p.agg_mode,
        p1,
        p2,
        p3,
        p4,
        total_monthly,
        days_logged: p.days_logged,
        auto_source: p.kpi.auto_source || null,
        auto_source_role: p.kpi.auto_source_role || null,
        aggregateTargetCode: p.kpi.aggregateTargetCode || null,
        source_note: hasStandupData ? ('live_standup' as const) : useWrFallback ? ('weekly_reports' as const) : ('none' as const),
      };
    });

  // Layer 3 & 4: okr_project
  const kpiLookupMap = new Map(precomputedList.map((p) => [p.kpi.id, p.kpi]));

  const okrs = okrEntries.map((okr) => {
    const linkedActual = okr.kpi_item_id ? (resolvedActualByKpiId.get(okr.kpi_item_id)?.actual ?? null) : null;
    const effective_actual = linkedActual !== null ? linkedActual : okr.actual;
    const kpiName =
      okr.kpi_item?.name || (okr.kpi_item_id ? kpiLookupMap.get(okr.kpi_item_id)?.name : null) || null;
    const progress_pct = okr.target > 0 ? Math.round((effective_actual / okr.target) * 100) : 0;
    return {
      ...okr,
      kpi_name: kpiName,
      linked_kpi_actual: linkedActual,
      effective_actual,
      progress_pct,
    };
  });

  const projects = projectEntries.map((proj) => ({
    ...proj,
    kpi_name: proj.kpi_item?.name || (proj.kpi_item_id ? kpiLookupMap.get(proj.kpi_item_id)?.name : null) || null,
  }));

  const metric_okrs = precomputedList
    .filter((p) => p.metricCategory === 'OKR')
    .map((p) => {
      const res = resolvedActualByKpiId.get(p.kpi.id)!;
      const { target, target_source } = getTargetForKpi(p);
      return {
        kpi_item_id: p.kpi.id,
        kpi_name: p.kpi.name,
        unit: p.kpi.unit,
        unitType: p.unitType,
        agg_mode: p.agg_mode,
        target,
        target_source,
        actual: res.actual,
        source_note: res.source_note,
        days_logged: res.days_logged,
        auto_source_role: p.kpi.auto_source_role || null,
      };
    });

  const metric_projects = precomputedList
    .filter((p) => p.metricCategory === 'PROJECT')
    .map((p) => {
      const res = resolvedActualByKpiId.get(p.kpi.id)!;
      return {
        kpi_item_id: p.kpi.id,
        kpi_name: p.kpi.name,
        unit: p.kpi.unit,
        unitType: p.unitType,
        agg_mode: p.agg_mode,
        actual: res.actual,
        source_note: res.source_note,
        days_logged: res.days_logged,
        auto_source_role: p.kpi.auto_source_role || null,
      };
    });

  const kpi_options = precomputedList.map((p) => ({
    id: p.kpi.id,
    name: p.kpi.name,
    unit: p.kpi.unit,
    unitType: p.unitType,
    metricCategory: p.metricCategory,
  }));

  return NextResponse.json({
    meta: {
      brand_id: brand.id,
      brand_name: brand.name,
      month_year,
      month_label: monthLabel,
      year,
      month_index: mIdx,
      quarter,
      active_quarter: activeQuarter,
      is_archived: archivedFlag,
      has_monthly_report: Boolean(monthlyReport),
      monthly_report_status: monthlyReport?.status || null,
      weekly_reports_count: weeklyReports.length,
      standups_count: standups.length,
      standup_days: standupDaysTotal,
      periods: monthPeriods.map((pd, i) => ({
        period: i + 1,
        week_label: pd.week_label,
        week_start: pd.week_start,
        week_end: pd.week_end,
        has_weekly_report: wrByWeekLabel.has(pd.week_label),
      })),
    },
    summary,
    kpi_bulanan,
    daily_activity,
    okr_project: {
      okrs,
      projects,
      metric_okrs,
      metric_projects,
      kpi_options,
    },
  });
}
