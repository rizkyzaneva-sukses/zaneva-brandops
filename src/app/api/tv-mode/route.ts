import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { computeBrandPeriodKpis, type ComputedKpiRow } from '@/lib/kpiEngine';
import { getOperationalActiveBrands, getWibNow } from '@/lib/opsAlerts';
import {
  calcPct,
  formatMetricValue,
  getBusinessDateISO,
  getCurrentWeek,
  isActionItemCarryOver,
  isPrimaryGmvKpi,
  normalizeActionItems,
} from '@/lib/utils';

function brandSortRank(name: string): number {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (n.includes('zaneva')) return 0;
  if (n.includes('besyari')) return 1;
  if (n.includes('oberbe')) return 2;
  return 3;
}

function computeKpiAndon(k: ComputedKpiRow): 'GREEN' | 'YELLOW' | 'RED' {
  if (k.score_kind === 'no_target') return 'YELLOW';
  if (k.score_kind === 'no_data') return k.target_value > 0 ? 'RED' : 'YELLOW';
  if (k.effective_pct >= 70) return 'GREEN';
  if (k.effective_pct >= 50) return 'YELLOW';
  return 'RED';
}

export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const wib = getWibNow();
  const todayIso = getBusinessDateISO();
  const week = getCurrentWeek();
  const brands = await getOperationalActiveBrands();

  brands.sort((a, b) => {
    const ra = brandSortRank(a.name);
    const rb = brandSortRank(b.name);
    return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
  });

  const brandCards = await Promise.all(
    brands.map(async (brand) => {
      const [kpiRes, latestSubmittedWeekly, latestAnyWeekly] = await Promise.all([
        computeBrandPeriodKpis({
          brand_id: brand.id,
          week_start: week.week_start,
          week_end: week.week_end,
          week_label: week.week_label,
        }),
        prisma.weeklyReport.findFirst({
          where: { brand_id: brand.id, status: { in: ['submitted', 'reviewed'] } },
          orderBy: { week_start: 'desc' },
        }),
        prisma.weeklyReport.findFirst({
          where: { brand_id: brand.id },
          orderBy: { week_start: 'desc' },
        }),
      ]);

      const latestWeekly = latestSubmittedWeekly || latestAnyWeekly;
      const actions = normalizeActionItems(latestWeekly?.action_items);
      const openActions = actions.filter((a) => a.title.trim() && a.status !== 'done').length;
      const carryOverActions = actions.filter((a) => a.title.trim() && isActionItemCarryOver(a, todayIso)).length;

      const utamaKpisAll = kpiRes.kpis.filter((k) => k.metricCategory === 'KPI_UTAMA');
      const scoredUtama = utamaKpisAll.filter((k) => k.score_kind === 'scored');
      const overallScore =
        scoredUtama.length > 0
          ? Math.round(scoredUtama.reduce((sum, k) => sum + k.effective_pct, 0) / scoredUtama.length)
          : null;

      const redCount = scoredUtama.filter((k) => k.effective_pct < 70).length;
      const brandAndon: 'GREEN' | 'YELLOW' | 'RED' =
        scoredUtama.length === 0
          ? 'YELLOW'
          : redCount >= 2 || (overallScore !== null && overallScore < 65)
            ? 'RED'
            : redCount >= 1 || (overallScore !== null && overallScore < 85)
              ? 'YELLOW'
              : 'GREEN';

      const gmvRow =
        kpiRes.kpis.find((k) => isPrimaryGmvKpi(k) && /^total\s*gmv/i.test(k.kpi_name)) ||
        kpiRes.kpis.find((k) => isPrimaryGmvKpi(k)) ||
        kpiRes.kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && k.unitType === 'CURRENCY') ||
        null;

      const gmvActual = gmvRow?.actual_value ?? 0;
      const gmvTarget = gmvRow?.target_value ?? 0;
      const gmvPct = calcPct(gmvActual, gmvTarget);

      const kpis = utamaKpisAll.slice(0, 6).map((k) => ({
        kpi_item_id: k.kpi_item_id,
        kpi_name: k.kpi_name,
        unitType: k.unitType,
        scoringDirection: k.scoringDirection,
        target_value: k.target_value,
        actual_value: k.actual_value,
        pct: k.pct,
        effective_pct: k.effective_pct,
        score_kind: k.score_kind,
        pace_status: k.pace_status,
        formatted_actual:
          k.actual_value === null ? '—' : formatMetricValue(k.actual_value, k.unitType, k.kpi_name),
        formatted_target:
          k.target_value > 0 ? formatMetricValue(k.target_value, k.unitType, k.kpi_name) : '—',
        andon: computeKpiAndon(k),
      }));

      return {
        brand_id: brand.id,
        brand_name: brand.name,
        andon: brandAndon,
        overall_score: overallScore,
        gmv_actual: gmvActual,
        gmv_target: gmvTarget,
        gmv_pct: gmvPct,
        gmv_actual_fmt: gmvRow ? formatMetricValue(gmvActual, gmvRow.unitType, gmvRow.kpi_name) : '—',
        gmv_target_fmt:
          gmvTarget > 0 && gmvRow ? formatMetricValue(gmvTarget, gmvRow.unitType, gmvRow.kpi_name) : '—',
        open_actions: openActions,
        carry_over_actions: carryOverActions,
        data_source: kpiRes.data_source,
        standup_days: kpiRes.standup_days,
        kpis,
      };
    })
  );

  const totalGmvActual = brandCards.reduce((sum, b) => sum + b.gmv_actual, 0);
  const totalGmvTarget = brandCards.reduce((sum, b) => sum + b.gmv_target, 0);
  const scoredBrands = brandCards.filter((b) => b.overall_score !== null);
  const groupScore =
    scoredBrands.length > 0
      ? Math.round(scoredBrands.reduce((sum, b) => sum + (b.overall_score || 0), 0) / scoredBrands.length)
      : null;

  return NextResponse.json({
    week_label: week.week_label,
    week_start: week.week_start,
    week_end: week.week_end,
    generated_at_wib: wib.displayWib,
    group: {
      total_gmv_actual: totalGmvActual,
      total_gmv_target: totalGmvTarget,
      total_gmv_actual_fmt: formatMetricValue(totalGmvActual, 'CURRENCY'),
      total_gmv_target_fmt: totalGmvTarget > 0 ? formatMetricValue(totalGmvTarget, 'CURRENCY') : '—',
      gmv_pct: calcPct(totalGmvActual, totalGmvTarget),
      overall_score: groupScore,
      open_actions: brandCards.reduce((sum, b) => sum + b.open_actions, 0),
      carry_over_actions: brandCards.reduce((sum, b) => sum + b.carry_over_actions, 0),
      total_brands: brandCards.length,
    },
    brands: brandCards,
  });
}
