import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { getArchivedYearList } from '@/lib/yearArchive';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  const user = session.user;
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const includeStats = searchParams.get('include_stats') === '1';

  const archived = await getArchivedYearList();
  const archivedMap = new Map(archived.map((r) => [r.year, r]));

  if (!includeStats || !['owner', 'admin'].includes(user.role)) {
    return NextResponse.json({ archived_years: archived });
  }

  const currentYear = new Date().getFullYear();
  const candidateYears = Array.from(
    new Set([currentYear - 1, currentYear, currentYear + 1, ...archived.map((a) => a.year)])
  ).sort((a, b) => b - a);

  const yearStats = await Promise.all(
    candidateYears.map(async (year) => {
      const start = new Date(Date.UTC(year, 0, 1));
      const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

      const [standups, weeklyReports, monthlyReports, annualTargets, dailyReports] = await Promise.all([
        prisma.standup.count({ where: { standup_date: { gte: start, lte: end } } }),
        prisma.weeklyReport.count({ where: { week_start: { gte: start, lte: end } } }),
        prisma.monthlyReport.count({ where: { month_year: { startsWith: `${year}-` } } }),
        prisma.kpiAnnualTarget.count({ where: { year } }).catch(() => 0),
        prisma.dailyReport.count({ where: { report_date: { gte: start, lte: end } } }),
      ]);

      const meta = archivedMap.get(year);
      return {
        year,
        is_archived: Boolean(meta?.is_archived),
        archived_by: meta?.archived_by || null,
        archived_at: meta?.archived_at || null,
        notes: meta?.notes || null,
        counts: {
          standups,
          weekly_reports: weeklyReports,
          monthly_reports: monthlyReports,
          annual_targets: annualTargets,
          daily_reports: dailyReports,
        },
      };
    })
  );

  return NextResponse.json({
    archived_years: archived,
    year_stats: yearStats,
  });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  const user = session.user;
  if (!user || !['owner', 'admin'].includes(user.role)) {
    return NextResponse.json({ error: 'Forbidden — hanya Owner/Admin yang dapat mengarsipkan tahun' }, { status: 403 });
  }

  const body = await req.json();
  const year = parseInt(String(body.year || ''), 10);
  const isArchived = body.is_archived !== false;
  const notes = typeof body.notes === 'string' ? body.notes.trim() : null;

  if (!year || year < 2020 || year > 2100) {
    return NextResponse.json({ error: 'Tahun tidak valid' }, { status: 400 });
  }

  const record = await prisma.archivedYear.upsert({
    where: { year },
    update: {
      is_archived: isArchived,
      archived_by: user.full_name,
      archived_at: new Date(),
      ...(notes !== null ? { notes } : {}),
    },
    create: {
      year,
      is_archived: isArchived,
      archived_by: user.full_name,
      archived_at: new Date(),
      notes,
    },
  });

  return NextResponse.json({
    year: record.year,
    is_archived: record.is_archived,
    archived_by: record.archived_by,
    archived_at: record.archived_at.toISOString(),
    notes: record.notes,
    message: isArchived
      ? `Tahun ${year} berhasil diarsipkan (Read-Only). Data tetap aman & bisa dilihat lewat filter Arsip.`
      : `Kunci arsip Tahun ${year} berhasil dibuka kembali.`,
  });
}
