import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { calcPct, getCurrentWeek, isPrimaryGmvKpi, normalizeActionItems } from '@/lib/utils';
import { computeBrandPeriodKpis } from '@/lib/kpiEngine';

export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const week = getCurrentWeek();
  const brands = await prisma.brand.findMany({
    where: { status: 'active', name: { not: 'Holding' } },
    orderBy: { name: 'asc' },
  });

  const brandCards = await Promise.all(
    brands.map(async (brand) => {
      const [kpiRes, latestWeekly, teamSize] = await Promise.all([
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
        prisma.user.count({
          where: { brand_id: brand.id, is_active: true, role: { notIn: ['owner', 'admin'] } },
        }),
      ]);

      let gmvActual: number | null = null;
      let gmvTarget = 0;
      let hasPrimaryGmv = false;
      let behindCount = 0;
      let achievedCount = 0;
      let totalKpis = 0;
      let scoreSum = 0;

      for (const kpi of kpiRes.kpis) {
        if (kpi.score_kind === 'scored') {
          totalKpis += 1;
          scoreSum += kpi.effective_pct;
          if (kpi.status === 'behind' || kpi.status === 'at_risk') behindCount += 1;
          if (kpi.status === 'achieved') achievedCount += 1;
        }
        if (isPrimaryGmvKpi(kpi) && (!hasPrimaryGmv || /^total\s*gmv/i.test(kpi.kpi_name))) {
          gmvActual = kpi.actual_value;
          gmvTarget = kpi.target_value;
          hasPrimaryGmv = true;
        }
      }

      const actions = normalizeActionItems(latestWeekly?.action_items);
      const openActions = actions.filter((a) => a.status === 'open' || a.status === 'blocked').length;

      return {
        brand_id: brand.id,
        brand_name: brand.name,
        week_label: week.week_label,
        gmv_actual: gmvActual,
        gmv_target: gmvTarget,
        gmv_pct: calcPct(gmvActual || 0, gmvTarget),
        avg_score: totalKpis > 0 ? Math.round(scoreSum / totalKpis) : 0,
        behind_count: behindCount,
        achieved_count: achievedCount,
        total_kpis: totalKpis,
        open_actions: openActions,
        has_weekly_report: kpiRes.has_weekly_report,
        weekly_status: kpiRes.weekly_status,
        active_standup_days: kpiRes.standup_days,
        team_size: teamSize,
        data_source: kpiRes.data_source,
      };
    })
  );

  // Sort worst first (behind + low score)
  brandCards.sort((a, b) => {
    if (b.behind_count !== a.behind_count) return b.behind_count - a.behind_count;
    return a.avg_score - b.avg_score;
  });

  return NextResponse.json({
    week_label: week.week_label,
    week_start: week.week_start,
    week_end: week.week_end,
    brands: brandCards,
  });
}
