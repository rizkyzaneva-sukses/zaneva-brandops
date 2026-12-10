import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  const user = session.user;
  if (!user || user.role !== 'owner') {
    return NextResponse.json({ error: 'Forbidden — khusus Owner' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()), 10);
  if (!year || year < 2020 || year > 2100) {
    return NextResponse.json({ error: 'Parameter year tidak valid' }, { status: 400 });
  }

  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

  const [
    brands,
    kpiItems,
    annualTargets,
    weeklyTargets,
    weeklyReports,
    monthlyReports,
    standups,
    dailyReports,
  ] = await Promise.all([
    prisma.brand.findMany({ orderBy: { name: 'asc' } }),
    prisma.kpiItem.findMany({ orderBy: { order_num: 'asc' } }),
    prisma.kpiAnnualTarget.findMany({ where: { year } }).catch(() => []),
    prisma.kpiWeeklyTarget.findMany({ where: { week_start_date: { gte: start, lte: end } }, orderBy: { week_start_date: 'asc' } }),
    prisma.weeklyReport.findMany({ where: { week_start: { gte: start, lte: end } }, orderBy: { week_start: 'asc' } }),
    prisma.monthlyReport.findMany({ where: { month_year: { startsWith: `${year}-` } }, orderBy: { month_year: 'asc' } }),
    prisma.standup.findMany({ where: { standup_date: { gte: start, lte: end } }, orderBy: { standup_date: 'asc' } }),
    prisma.dailyReport.findMany({ where: { report_date: { gte: start, lte: end } }, orderBy: { report_date: 'asc' } }),
  ]);

  const payload = {
    meta: {
      app: 'ZANEVA BrandOps',
      backup_type: 'annual_archive',
      year,
      exported_at: new Date().toISOString(),
      exported_by: user.full_name,
      counts: {
        brands: brands.length,
        kpi_items: kpiItems.length,
        annual_targets: annualTargets.length,
        weekly_targets: weeklyTargets.length,
        weekly_reports: weeklyReports.length,
        monthly_reports: monthlyReports.length,
        standups: standups.length,
        daily_reports: dailyReports.length,
      },
    },
    data: {
      brands,
      kpi_items: kpiItems,
      annual_targets: annualTargets,
      weekly_targets: weeklyTargets,
      weekly_reports: weeklyReports,
      monthly_reports: monthlyReports,
      standups,
      daily_reports: dailyReports,
    },
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="ZANEVA_Backup_${year}.json"`,
    },
  });
}
