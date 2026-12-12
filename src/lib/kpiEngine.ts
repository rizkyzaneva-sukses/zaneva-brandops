import { prisma } from '@/lib/prisma';
import {
  aggregateKpi,
  calcPct,
  evaluateMetricScore,
  getBusinessDateISO,
  getCurrentWeek,
  getPaceStatus,
  parseAutoSumConfig,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  selectAutoSumSources,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';
import { ensureOmzetLainnyaFix } from '@/lib/omzetLainnyaFix';

let omzetFixPromise: Promise<unknown> | null = null;

/** Ensure Omzet Lainnya canonicalization runs at most once per server process. */
export async function ensureOmzetLainnyaFixOnce() {
  if (!omzetFixPromise) {
    omzetFixPromise = ensureOmzetLainnyaFix().catch((err) => {
      omzetFixPromise = null;
      console.error('[kpiEngine] ensureOmzetLainnyaFix failed:', err);
    });
  }
  await omzetFixPromise;
}

export interface ComputedKpiRow {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  category: string;
  auto_aggregation: string;
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  unitType: UnitTypeValue;
  aggregateTargetCode: string | null;
  target_value: number;
  actual_value: number | null;
  pct: number;
  effective_pct: number;
  score_kind: 'info_only' | 'no_target' | 'no_data' | 'scored';
  score_label: string;
  higher_is_better: boolean;
  status: string;
  status_label: string;
  is_from_weekly_report: boolean;
  pace_status: 'ahead' | 'on_pace' | 'behind_pace' | 'done' | 'n_a';
  pace_label: string;
  expected_pct: number;
  required_daily: number;
  days_elapsed: number;
  total_days: number;
}

export interface BrandPeriodKpiResult {
  kpis: ComputedKpiRow[];
  has_weekly_report: boolean;
  weekly_status: string | null;
  data_source: 'frozen_weekly' | 'live_standup';
  standup_days: number;
}

/**
 * Single source of truth for computing brand KPI performance for a period (or single day).
 * Priority: Submitted/Reviewed Weekly Report (full-week only) > Real-time Daily Log aggregation.
 */
export async function computeBrandPeriodKpis(params: {
  brand_id: string;
  week_start: string;
  week_end: string;
  week_label: string;
  day?: string | null;
}): Promise<BrandPeriodKpiResult> {
  const { brand_id, week_start, week_end, week_label, day } = params;
  const rangeStart = day || week_start;
  const rangeEnd = day || week_end;

  await ensureOmzetLainnyaFixOnce();

  const [kpiConfigs, targets, standups, weeklyReport] = await Promise.all([
    prisma.kpiBrandConfig.findMany({
      where: { brand_id, is_enabled: true, kpi_item: { is_active: true } },
      include: { kpi_item: true },
    }),
    prisma.kpiWeeklyTarget.findMany({
      where: { brand_id, week_label },
    }),
    prisma.standup.findMany({
      where: {
        brand_id,
        standup_date: {
          gte: new Date(rangeStart + 'T00:00:00.000Z'),
          lte: new Date(rangeEnd + 'T23:59:59.999Z'),
        },
        session: 'sore',
        status: 'submitted',
      },
    }),
    !day
      ? prisma.weeklyReport.findFirst({
          where: { brand_id, week_label, status: { in: ['submitted', 'reviewed'] } },
        })
      : Promise.resolve(null),
  ]);

  kpiConfigs.sort((a, b) => a.kpi_item.order_num - b.kpi_item.order_num);

  const standupRows = standups.map((s) => ({
    ...s,
    standup_date: s.standup_date.toISOString().split('T')[0],
    daily_log: s.daily_log as Record<string, unknown>,
  }));

  const current = getCurrentWeek();
  const today = getBusinessDateISO();
  const isCurrentPeriod = week_label === current.week_label && !day;

  let daysElapsed = current.days_elapsed;
  let totalDays = current.total_days;
  if (!isCurrentPeriod && !day) {
    const span = Math.max(
      1,
      Math.round((new Date(week_end + 'T12:00:00').getTime() - new Date(week_start + 'T12:00:00').getTime()) / 86400000) + 1
    );
    totalDays = span;
    if (today < week_start) {
      daysElapsed = 0;
    } else if (today <= week_end) {
      daysElapsed = Math.round((new Date(today + 'T12:00:00').getTime() - new Date(week_start + 'T12:00:00').getTime()) / 86400000) + 1;
    } else {
      daysElapsed = span;
    }
  }

  const kpis: ComputedKpiRow[] = kpiConfigs.map((config) => {
    const kpi = config.kpi_item;
    const target = targets.find((t) => t.kpi_item_id === kpi.id);
    const targetValue = target?.target_value || 0;

    let actualValue: number | null = null;
    let isFromWeeklyReport = false;

    if (weeklyReport) {
      const wrKpis = (weeklyReport.kpis as { kpi_item_id?: string; kpi_name?: string; actual: string }[]) || [];
      const entry = wrKpis.find((k) => k.kpi_item_id === kpi.id || k.kpi_name === kpi.name);
      if (entry && entry.actual !== '' && entry.actual !== null && entry.actual !== undefined) {
        actualValue = parseNum(entry.actual);
        isFromWeeklyReport = true;
      }
    }

    if (actualValue === null) {
      if (kpi.category === 'auto_sum') {
        const sumConfig = parseAutoSumConfig(kpi.platform, kpi.auto_source_role);
        const sourceConfigs = selectAutoSumSources(
          kpiConfigs
            .filter((c) => c.is_enabled)
            .map((c) => ({
              kpi_item_id: c.kpi_item_id,
              kpi_name: c.kpi_name,
              unit: c.kpi_item.unit,
              category: c.kpi_item.category,
              auto_source_role: c.kpi_item.auto_source_role,
              aggregateTargetCode: c.kpi_item.aggregateTargetCode,
              kpi_item: c.kpi_item,
            })),
          sumConfig
        );
        let total = 0;
        for (const sk of sourceConfigs) {
          const val = aggregateKpi(standupRows, sk.kpi_item, rangeStart, rangeEnd);
          total += val || 0;
        }
        actualValue = total;
      } else if (kpi.category === 'auto_daily_log') {
        actualValue = aggregateKpi(standupRows, kpi, rangeStart, rangeEnd);
      }
    }

    const metricCategory = resolveMetricCategory(kpi.metricCategory, kpi.name);
    const higherIsBetter = kpi.higher_is_better !== false && kpi.scoringDirection !== 'LOWER_IS_BETTER';
    const scoringDirection = resolveScoringDirection(kpi.scoringDirection, higherIsBetter, metricCategory);
    const unitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.name);

    const evalRes = evaluateMetricScore({
      actual: actualValue,
      target: targetValue,
      metricCategory,
      scoringDirection,
    });

    const pct = evalRes.pct ?? calcPct(actualValue || 0, targetValue);
    const effectivePct = evalRes.score ?? 0;

    const pace =
      day || metricCategory === 'INFO_ONLY' || metricCategory === 'DAILY_ACTIVITY' || targetValue <= 0
        ? { expected_pct: 0, actual_pct: pct, required_daily: 0, pace_status: 'n_a' as const, pace_label: '—' }
        : getPaceStatus(actualValue || 0, targetValue, daysElapsed, totalDays, higherIsBetter);

    return {
      kpi_item_id: kpi.id,
      kpi_name: kpi.name,
      unit: kpi.unit,
      category: kpi.category,
      auto_aggregation: kpi.auto_aggregation,
      metricCategory,
      scoringDirection,
      unitType,
      aggregateTargetCode: kpi.aggregateTargetCode || null,
      target_value: targetValue,
      actual_value: actualValue,
      pct,
      effective_pct: effectivePct,
      score_kind: evalRes.kind,
      score_label: evalRes.label,
      higher_is_better: higherIsBetter,
      status: evalRes.status,
      status_label: evalRes.label,
      is_from_weekly_report: isFromWeeklyReport,
      pace_status: pace.pace_status,
      pace_label: pace.pace_label,
      expected_pct: pace.expected_pct,
      required_daily: pace.required_daily,
      days_elapsed: daysElapsed,
      total_days: totalDays,
    };
  });

  const standupDays = new Set(standupRows.map((s) => s.standup_date)).size;

  return {
    kpis,
    has_weekly_report: !!weeklyReport,
    weekly_status: weeklyReport?.status || null,
    data_source: weeklyReport ? 'frozen_weekly' : 'live_standup',
    standup_days: standupDays,
  };
}
