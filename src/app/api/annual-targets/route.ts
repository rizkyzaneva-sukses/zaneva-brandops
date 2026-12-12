import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  aggregateKpi,
  calcEffectivePct,
  calcPct,
  DEFAULT_MONTHLY_WEIGHTS,
  distributeAnnualToMonthly,
  distributeMonthlyToPeriods,
  evaluateMetricScore,
  getAllPeriodsForYear,
  getBusinessNow,
  getKpiStatus,
  getMonthlyAggMode,
  isPrimaryGmvKpi,
  parseAutoSumConfig,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  rollupMonthlyValues,
  selectAutoSumSources,
} from '@/lib/utils';
import { ensureOmzetLainnyaFixOnce } from '@/lib/kpiEngine';
import { isYearArchived } from '@/lib/yearArchive';

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function toNumArray12(raw: unknown, fallback: number[]): number[] {
  if (!Array.isArray(raw) || raw.length !== 12) return [...fallback];
  return raw.map((v, i) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback[i] ?? 0;
  });
}

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  let brand_id = searchParams.get('brand_id') || session.user.brand_id;
  if (session.user.role === 'brand_manager') {
    brand_id = session.user.brand_id;
  }

  const now = getBusinessNow();
  const year = parseInt(searchParams.get('year') || String(now.getFullYear()), 10) || now.getFullYear();

  if (!brand_id) {
    return NextResponse.json({ error: 'brand_id wajib' }, { status: 400 });
  }

  await ensureOmzetLainnyaFixOnce();

  const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
  if (!brand) return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });

  const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
  const yearEnd = new Date(`${year}-12-31T23:59:59.999Z`);
  const yearPeriods = getAllPeriodsForYear(year);
  const weekLabels = yearPeriods.map((p) => p.week_label);

  const prevYear = year - 1;
  const prevYearPeriods = getAllPeriodsForYear(prevYear);
  const prevWeekLabels = prevYearPeriods.map((p) => p.week_label);

  const [
    kpiConfigs,
    annualTargets,
    weeklyTargets,
    weeklyReports,
    monthlyReports,
    standups,
    prevWeeklyReports,
    prevMonthlyReports,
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
    prisma.weeklyReport.findMany({
      where: { brand_id, week_label: { in: weekLabels }, status: { in: ['submitted', 'reviewed'] } },
    }),
    prisma.monthlyReport.findMany({
      where: { brand_id, month_year: { startsWith: `${year}-` }, status: { in: ['submitted', 'reviewed'] } },
    }),
    prisma.standup.findMany({
      where: {
        brand_id,
        standup_date: { gte: yearStart, lte: yearEnd },
        session: 'sore',
        status: 'submitted',
      },
    }),
    prisma.weeklyReport.findMany({
      where: { brand_id, week_label: { in: prevWeekLabels }, status: { in: ['submitted', 'reviewed'] } },
    }),
    prisma.monthlyReport.findMany({
      where: { brand_id, month_year: { startsWith: `${prevYear}-` }, status: { in: ['submitted', 'reviewed'] } },
    }),
    isYearArchived(year),
  ]);

  kpiConfigs.sort((a, b) => a.kpi_item.order_num - b.kpi_item.order_num);

  const standupRows = standups.map((s) => ({
    ...s,
    standup_date: s.standup_date.toISOString().split('T')[0],
    daily_log: s.daily_log as Record<string, unknown>,
  }));

  const currentYear = now.getFullYear();
  const currentMonthIdx = year < currentYear ? 11 : year > currentYear ? -1 : now.getMonth();
  const elapsedMonths = year < currentYear ? 12 : year > currentYear ? 0 : now.getMonth() + 1;

  // Map monthly reports by month_index (0..11)
  const monthlyReportByIdx = new Map<number, (typeof monthlyReports)[number]>();
  for (const mr of monthlyReports) {
    const parts = mr.month_year.split('-');
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx <= 11) monthlyReportByIdx.set(mIdx, mr);
  }

  // Group periods by month_index
  const periodsByMonth: (typeof yearPeriods)[] = Array.from({ length: 12 }, () => []);
  for (const p of yearPeriods) {
    periodsByMonth[p.month_index].push(p);
  }

  const wrByWeekLabel = new Map<string, (typeof weeklyReports)[number]>();
  for (const wr of weeklyReports) {
    wrByWeekLabel.set(wr.week_label, wr);
  }

  // Previous year maps for YoY comparison
  const prevMonthlyReportByIdx = new Map<number, (typeof prevMonthlyReports)[number]>();
  for (const mr of prevMonthlyReports) {
    const parts = mr.month_year.split('-');
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx <= 11) prevMonthlyReportByIdx.set(mIdx, mr);
  }
  const prevPeriodsByMonth: (typeof prevYearPeriods)[] = Array.from({ length: 12 }, () => []);
  for (const p of prevYearPeriods) {
    prevPeriodsByMonth[p.month_index].push(p);
  }
  const prevWrByWeekLabel = new Map<string, (typeof prevWeeklyReports)[number]>();
  for (const wr of prevWeeklyReports) {
    prevWrByWeekLabel.set(wr.week_label, wr);
  }

  const kpiRows = kpiConfigs.map((cfg) => {
    const kpi = cfg.kpi_item;
    const metricCategory = resolveMetricCategory(kpi.metricCategory, kpi.name);
    const higherIsBetter = kpi.higher_is_better !== false && kpi.scoringDirection !== 'LOWER_IS_BETTER';
    const scoringDirection = resolveScoringDirection(kpi.scoringDirection, higherIsBetter, metricCategory);
    const unitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.name);
    const aggMode = getMonthlyAggMode(kpi.unit, kpi.name, kpi.auto_aggregation, unitType);
    const savedAnnual = annualTargets.find((a) => a.kpi_item_id === kpi.id);

    // Fallback monthly targets from KpiWeeklyTarget if annual not explicitly configured
    const weeklyFallbackMonthly: number[] = Array.from({ length: 12 }, (_, mIdx) => {
      const mLabels = periodsByMonth[mIdx].map((p) => p.week_label);
      const vals = weeklyTargets
        .filter((t) => t.kpi_item_id === kpi.id && mLabels.includes(t.week_label))
        .map((t) => t.target_value);
      return vals.length > 0 ? rollupMonthlyValues(vals, aggMode) : 0;
    });

    const monthlyWeights = savedAnnual
      ? toNumArray12(savedAnnual.monthly_weights, DEFAULT_MONTHLY_WEIGHTS)
      : [...DEFAULT_MONTHLY_WEIGHTS];

    const fallbackAnnualTarget =
      aggMode === 'avg'
        ? rollupMonthlyValues(weeklyFallbackMonthly.filter((v) => v > 0), 'avg')
        : weeklyFallbackMonthly.reduce((a, b) => a + b, 0);

    const annualTarget = savedAnnual ? savedAnnual.annual_target : fallbackAnnualTarget;
    const computedMonthlyDefaults = distributeAnnualToMonthly(annualTarget, monthlyWeights, aggMode);
    const monthlyTargets = savedAnnual
      ? toNumArray12(savedAnnual.monthly_targets, computedMonthlyDefaults)
      : weeklyFallbackMonthly.some((v) => v > 0)
        ? weeklyFallbackMonthly
        : computedMonthlyDefaults;

    // Monthly actuals: MonthlyReport > WeeklyReports > Live Standups
    const monthlyActuals: (number | null)[] = Array.from({ length: 12 }, (_, mIdx) => {
      const mr = monthlyReportByIdx.get(mIdx);
      if (mr && Array.isArray(mr.scorecard)) {
        const scEntry = (mr.scorecard as { kpi_name?: string; actual_monthly?: number }[]).find(
          (e) => e.kpi_name?.toLowerCase() === kpi.name.toLowerCase()
        );
        if (scEntry && scEntry.actual_monthly !== undefined && scEntry.actual_monthly !== null) {
          return Number(scEntry.actual_monthly) || 0;
        }
      }

      const mPeriods = periodsByMonth[mIdx];
      const periodValues: number[] = [];

      for (const p of mPeriods) {
        const wr = wrByWeekLabel.get(p.week_label);
        if (wr && Array.isArray(wr.kpis)) {
          const wrEntry = (wr.kpis as { kpi_item_id?: string; kpi_name?: string; actual?: string }[]).find(
            (e) => e.kpi_item_id === kpi.id || e.kpi_name === kpi.name
          );
          if (wrEntry && wrEntry.actual !== '' && wrEntry.actual !== null && wrEntry.actual !== undefined) {
            periodValues.push(parseNum(wrEntry.actual));
            continue;
          }
        }

        // Live standups fallback for period
        if (kpi.category === 'auto_sum') {
          const rawConfig = parseAutoSumConfig(kpi.platform, kpi.auto_source_role);
          const sumConfig =
            /total\s*konten\s*publish/i.test(kpi.name) && rawConfig.formula === 'omzet' && !rawConfig.target_code
              ? {
                  ...rawConfig,
                  formula: 'aggregate_target' as const,
                  target_code: kpi.aggregateTargetCode || 'TOTAL_KONTEN_PUBLISH',
                }
              : rawConfig;
          const sourceConfigs = selectAutoSumSources(
            kpiConfigs.map((c) => ({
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
          let sum = 0;
          let hasAny = false;
          for (const sk of sourceConfigs) {
            const v = aggregateKpi(standupRows, sk.kpi_item, p.week_start, p.week_end);
            if (v !== null) {
              sum += v;
              hasAny = true;
            }
          }
          if (hasAny) periodValues.push(sum);
        } else if (kpi.category === 'auto_daily_log') {
          const v = aggregateKpi(standupRows, kpi, p.week_start, p.week_end);
          if (v !== null) periodValues.push(v);
        }
      }

      if (periodValues.length === 0) return null;
      return rollupMonthlyValues(periodValues, aggMode);
    });

    const ytdSliceLimit = currentMonthIdx >= 0 ? currentMonthIdx + 1 : 0;
    const ytdTargetSlice = monthlyTargets.slice(0, ytdSliceLimit);
    const ytdActualSlice = monthlyActuals.slice(0, ytdSliceLimit).filter((v): v is number => v !== null);

    const ytdTarget =
      aggMode === 'avg'
        ? rollupMonthlyValues(ytdTargetSlice.filter((v) => v > 0), 'avg')
        : ytdTargetSlice.reduce((a, b) => a + b, 0);

    const hasYtdActual = ytdActualSlice.length > 0;
    const ytdActual = hasYtdActual ? rollupMonthlyValues(ytdActualSlice, aggMode) : 0;

    const ytdEval = evaluateMetricScore({
      actual: hasYtdActual ? ytdActual : null,
      target: ytdTarget,
      metricCategory,
      scoringDirection,
    });

    const ytdPct = ytdEval.pct ?? calcPct(ytdActual, ytdTarget);
    const ytdEffectivePct = ytdEval.score ?? calcEffectivePct(ytdActual, ytdTarget, higherIsBetter);
    const ytdStatus =
      ytdEval.kind === 'scored'
        ? { status: ytdEval.status, label: ytdEval.label }
        : ytdEval.kind === 'info_only'
          ? { status: 'info', label: ytdEval.label }
          : getKpiStatus(ytdEffectivePct);
    const annualPct = calcPct(ytdActual, annualTarget);
    const projectedAnnual =
      aggMode === 'avg'
        ? ytdActual
        : elapsedMonths > 0
          ? Math.round((ytdActual / elapsedMonths) * 12)
          : 0;

    // Previous year monthly actuals (YoY): MonthlyReport > WeeklyReports
    const monthlyPrevActuals: (number | null)[] = Array.from({ length: 12 }, (_, mIdx) => {
      const mr = prevMonthlyReportByIdx.get(mIdx);
      if (mr && Array.isArray(mr.scorecard)) {
        const scEntry = (mr.scorecard as { kpi_name?: string; actual_monthly?: number }[]).find(
          (e) => e.kpi_name?.toLowerCase() === kpi.name.toLowerCase()
        );
        if (scEntry && scEntry.actual_monthly !== undefined && scEntry.actual_monthly !== null) {
          return Number(scEntry.actual_monthly) || 0;
        }
      }
      const mPeriods = prevPeriodsByMonth[mIdx];
      const periodValues: number[] = [];
      for (const p of mPeriods) {
        const wr = prevWrByWeekLabel.get(p.week_label);
        if (wr && Array.isArray(wr.kpis)) {
          const wrEntry = (wr.kpis as { kpi_item_id?: string; kpi_name?: string; actual?: string }[]).find(
            (e) => e.kpi_item_id === kpi.id || e.kpi_name === kpi.name
          );
          if (wrEntry && wrEntry.actual !== '' && wrEntry.actual !== null && wrEntry.actual !== undefined) {
            periodValues.push(parseNum(wrEntry.actual));
          }
        }
      }
      if (periodValues.length === 0) return null;
      return rollupMonthlyValues(periodValues, aggMode);
    });

    const prevYtdSlice = monthlyPrevActuals.slice(0, ytdSliceLimit).filter((v): v is number => v !== null);
    const prevYtdActual = prevYtdSlice.length > 0 ? rollupMonthlyValues(prevYtdSlice, aggMode) : 0;
    const prevAllSlice = monthlyPrevActuals.filter((v): v is number => v !== null);
    const prevAnnualActual = prevAllSlice.length > 0 ? rollupMonthlyValues(prevAllSlice, aggMode) : 0;
    const yoyYtdPct =
      prevYtdActual > 0 && ytdActual > 0
        ? Math.round(((ytdActual - prevYtdActual) / prevYtdActual) * 1000) / 10
        : null;

    return {
      kpi_item_id: kpi.id,
      kpi_name: kpi.name,
      unit: kpi.unit,
      category: kpi.category,
      metricCategory,
      scoringDirection,
      unitType,
      aggregateTargetCode: kpi.aggregateTargetCode || null,
      score_kind: ytdEval.kind,
      agg_mode: aggMode,
      higher_is_better: higherIsBetter,
      has_saved_annual: !!savedAnnual,
      annual_target: annualTarget,
      monthly_weights: monthlyWeights,
      monthly_targets: monthlyTargets,
      monthly_actuals: monthlyActuals,
      monthly_prev_actuals: monthlyPrevActuals,
      prev_ytd_actual: prevYtdActual,
      prev_annual_actual: prevAnnualActual,
      yoy_ytd_pct: yoyYtdPct,
      ytd_target: ytdTarget,
      ytd_actual: ytdActual,
      ytd_gap: ytdActual - ytdTarget,
      ytd_pct: ytdPct,
      ytd_effective_pct: ytdEffectivePct,
      ytd_status: ytdStatus.status,
      ytd_status_label: ytdStatus.label,
      annual_pct: annualPct,
      projected_annual: projectedAnnual,
      notes: savedAnnual?.notes || '',
    };
  });

  // Identify primary GMV KPI for executive summary cards
  const primaryKpi =
    kpiRows.find((k) => isPrimaryGmvKpi(k)) ||
    kpiRows.find((k) => k.metricCategory === 'KPI_UTAMA' && (k.unit === 'currency' || k.unitType === 'CURRENCY')) ||
    kpiRows.find((k) => k.unit === 'currency' || k.unitType === 'CURRENCY') ||
    kpiRows[0] ||
    null;

  const monthlySeries = MONTH_SHORT_ID.map((label, idx) => {
    const target = primaryKpi ? primaryKpi.monthly_targets[idx] || 0 : 0;
    const actual = primaryKpi ? primaryKpi.monthly_actuals[idx] ?? 0 : 0;
    return {
      month: label,
      month_index: idx,
      target,
      actual,
    };
  });

  const activeScored = kpiRows.filter(
    (k) =>
      k.metricCategory === 'KPI_UTAMA' &&
      k.score_kind === 'scored' &&
      (k.ytd_target > 0 || k.annual_target > 0)
  );

  return NextResponse.json({
    year,
    prev_year: prevYear,
    is_archived: archivedFlag,
    brand_id: brand.id,
    brand_name: brand.name,
    current_month_index: currentMonthIdx,
    elapsed_months: elapsedMonths,
    primary_kpi_id: primaryKpi?.kpi_item_id || null,
    primary_kpi_name: primaryKpi?.kpi_name || 'Total GMV',
    summary: {
      gmv_annual_target: primaryKpi?.annual_target || 0,
      gmv_ytd_target: primaryKpi?.ytd_target || 0,
      gmv_ytd_actual: primaryKpi?.ytd_actual || 0,
      gmv_ytd_pct: primaryKpi?.ytd_pct || 0,
      gmv_annual_pct: primaryKpi?.annual_pct || 0,
      gmv_projected: primaryKpi?.projected_annual || 0,
      gmv_gap: primaryKpi?.ytd_gap || 0,
      gmv_prev_ytd_actual: primaryKpi?.prev_ytd_actual || 0,
      gmv_prev_annual_actual: primaryKpi?.prev_annual_actual || 0,
      gmv_yoy_pct: primaryKpi?.yoy_ytd_pct ?? null,
      has_prev_year_data: kpiRows.some((k) => k.prev_annual_actual > 0),
      achieved_count: activeScored.filter((k) => k.ytd_status === 'achieved').length,
      on_track_count: activeScored.filter((k) => k.ytd_status === 'on_track').length,
      at_risk_count: activeScored.filter((k) => k.ytd_status === 'at_risk').length,
      behind_count: activeScored.filter((k) => k.ytd_status === 'behind').length,
    },
    monthly_series: monthlySeries,
    kpis: kpiRows,
  });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Hanya owner, admin, atau Brand Manager yang dapat mengatur target tahunan' }, { status: 403 });
  }

  const body = await req.json();
  let brand_id = String(body.brand_id || '').trim();
  if (session.user.role === 'brand_manager') {
    if (!session.user.brand_id) {
      return NextResponse.json({ error: 'Brand tidak terikat ke akun Brand Manager' }, { status: 403 });
    }
    if (brand_id && brand_id !== session.user.brand_id) {
      return NextResponse.json({ error: 'Brand Manager hanya dapat mengatur target untuk brand sendiri' }, { status: 403 });
    }
    brand_id = session.user.brand_id;
  }
  const year = parseInt(String(body.year || ''), 10);
  const items = Array.isArray(body.items) ? body.items : [];
  const autoCascade = Boolean(body.auto_cascade_weeks);
  const cascadeMode: 'all_year' | 'remaining_months' = body.cascade_mode === 'all_year' ? 'all_year' : 'remaining_months';

  if (!brand_id || !year || items.length === 0) {
    return NextResponse.json({ error: 'brand_id, year, dan items wajib diisi' }, { status: 400 });
  }

  if (await isYearArchived(year)) {
    return NextResponse.json({
      error: `Tahun ${year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah target.`,
    }, { status: 423 });
  }

  const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
  if (!brand) return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });

  const kpiIds = items.map((i: { kpi_item_id: string }) => i.kpi_item_id);
  const kpiItems = await prisma.kpiItem.findMany({ where: { id: { in: kpiIds } } });
  const kpiMap = new Map(kpiItems.map((k) => [k.id, k]));

  const yearPeriods = getAllPeriodsForYear(year);
  const now = getBusinessNow();
  const minMonthIdx = cascadeMode === 'remaining_months' && year === now.getFullYear() ? now.getMonth() : 0;

  let savedAnnual = 0;
  let generatedWeekly = 0;

  for (const item of items as {
    kpi_item_id: string;
    annual_target: number | string;
    monthly_weights?: number[];
    monthly_targets?: number[];
    notes?: string;
  }[]) {
    const kpi = kpiMap.get(item.kpi_item_id);
    if (!kpi) continue;

    const aggMode = getMonthlyAggMode(kpi.unit, kpi.name, kpi.auto_aggregation, kpi.unitType);
    const annualVal = parseNum(item.annual_target);
    const weights = toNumArray12(item.monthly_weights, DEFAULT_MONTHLY_WEIGHTS);
    const monthlyTargets =
      Array.isArray(item.monthly_targets) && item.monthly_targets.length === 12
        ? item.monthly_targets.map((v) => parseNum(v))
        : distributeAnnualToMonthly(annualVal, weights, aggMode);

    // Recompute annual_target cleanly if monthly_targets were edited manually
    const effectiveAnnual =
      aggMode === 'avg'
        ? annualVal || rollupMonthlyValues(monthlyTargets.filter((v) => v > 0), 'avg')
        : monthlyTargets.reduce((a, b) => a + b, 0);

    await prisma.kpiAnnualTarget.upsert({
      where: {
        brand_id_year_kpi_item_id: {
          brand_id: brand.id,
          year,
          kpi_item_id: kpi.id,
        },
      },
      update: {
        brand_name: brand.name,
        kpi_name: kpi.name,
        annual_target: effectiveAnnual,
        monthly_weights: weights as unknown as Prisma.InputJsonValue,
        monthly_targets: monthlyTargets as unknown as Prisma.InputJsonValue,
        notes: item.notes || null,
      },
      create: {
        brand_id: brand.id,
        brand_name: brand.name,
        kpi_item_id: kpi.id,
        kpi_name: kpi.name,
        year,
        annual_target: effectiveAnnual,
        monthly_weights: weights as unknown as Prisma.InputJsonValue,
        monthly_targets: monthlyTargets as unknown as Prisma.InputJsonValue,
        notes: item.notes || null,
      },
    });
    savedAnnual++;

    if (autoCascade && effectiveAnnual > 0) {
      for (let mIdx = minMonthIdx; mIdx < 12; mIdx++) {
        const mTarget = monthlyTargets[mIdx] || 0;
        if (mTarget <= 0) continue;
        const periodTargets = distributeMonthlyToPeriods(mTarget, aggMode);
        const mPeriods = yearPeriods.filter((p) => p.month_index === mIdx);

        for (let pIdx = 0; pIdx < mPeriods.length; pIdx++) {
          const pd = mPeriods[pIdx];
          const val = periodTargets[pIdx] ?? periodTargets[0];
          await prisma.kpiWeeklyTarget.upsert({
            where: {
              brand_id_week_label_kpi_item_id: {
                brand_id: brand.id,
                week_label: pd.week_label,
                kpi_item_id: kpi.id,
              },
            },
            update: {
              brand_name: brand.name,
              kpi_name: kpi.name,
              week_start_date: new Date(pd.week_start + 'T00:00:00.000Z'),
              week_end_date: new Date(pd.week_end + 'T23:59:59.999Z'),
              target_value: val,
            },
            create: {
              brand_id: brand.id,
              brand_name: brand.name,
              kpi_item_id: kpi.id,
              kpi_name: kpi.name,
              week_label: pd.week_label,
              week_start_date: new Date(pd.week_start + 'T00:00:00.000Z'),
              week_end_date: new Date(pd.week_end + 'T23:59:59.999Z'),
              target_value: val,
            },
          });
          generatedWeekly++;
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    saved_annual: savedAnnual,
    generated_weekly: generatedWeekly,
  });
}
