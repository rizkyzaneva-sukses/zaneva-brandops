import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  buildReportDeckContext,
  generateReportAiAnalysis,
  getAiCopilotConfigServer,
} from '@/lib/aiCopilot';
import { checkHumanFirstGate, normalizeAiAnalysis } from '@/lib/aiCopilotShared';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

const MANAGER_ROLES = ['owner', 'admin', 'brand_manager'] as const;

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as {
    mode?: unknown;
    report_id?: unknown;
    force?: unknown;
  } | null;

  const mode = body?.mode;
  const reportId = typeof body?.report_id === 'string' ? body.report_id.trim() : '';
  const force = Boolean(body?.force);

  if ((mode !== 'weekly' && mode !== 'monthly') || !reportId) {
    return NextResponse.json(
      { error: 'Parameter mode (weekly/monthly) dan report_id wajib diisi' },
      { status: 400 }
    );
  }

  const report =
    mode === 'weekly'
      ? await prisma.weeklyReport.findUnique({ where: { id: reportId } })
      : await prisma.monthlyReport.findUnique({ where: { id: reportId } });

  if (!report) {
    return NextResponse.json({ error: 'Laporan tidak ditemukan' }, { status: 404 });
  }

  if (session.user.role === 'brand_manager' && report.brand_id !== session.user.brand_id) {
    return NextResponse.json(
      { error: 'Hanya laporan brand sendiri yang dapat dianalisa' },
      { status: 403 }
    );
  }

  const reportYear =
    mode === 'weekly'
      ? extractYearFromDate((report as { week_start: Date }).week_start)
      : extractYearFromDate((report as { month_year: string }).month_year);

  if (await isYearArchived(reportYear)) {
    return NextResponse.json(
      {
        error: `Tahun ${reportYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah.`,
      },
      { status: 423 }
    );
  }

  const gate = checkHumanFirstGate(mode, report);
  if (!gate.allowed) {
    return NextResponse.json(
      { error: gate.missingReasons.join(' '), gate },
      { status: 400 }
    );
  }

  const existingAnalysis = normalizeAiAnalysis(report.ai_analysis);
  if (!force && existingAnalysis) {
    return NextResponse.json({ ai_analysis: existingAnalysis, cached: true });
  }

  const cfg = await getAiCopilotConfigServer();
  if (!cfg.enabled) {
    return NextResponse.json(
      { error: 'AI Co-Pilot sedang dinonaktifkan di Pengaturan.' },
      { status: 400 }
    );
  }
  if (!cfg.apiKey) {
    return NextResponse.json(
      { error: 'API Key OpenRouter belum diatur di Pengaturan -> AI Co-Pilot.' },
      { status: 400 }
    );
  }

  try {
    const context = await buildReportDeckContext({ mode, report });
    const aiAnalysis = await generateReportAiAnalysis({
      mode,
      report,
      trends: context.trends,
      dailyActivity: context.daily_activity_summary,
      config: cfg,
    });

    const aiAnalysisJson = aiAnalysis as unknown as Prisma.InputJsonValue;
    if (mode === 'weekly') {
      await prisma.weeklyReport.update({
        where: { id: report.id },
        data: { ai_analysis: aiAnalysisJson },
      });
    } else {
      await prisma.monthlyReport.update({
        where: { id: report.id },
        data: { ai_analysis: aiAnalysisJson },
      });
    }

    return NextResponse.json({ ai_analysis: aiAnalysis, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menjalankan analisa AI Co-Pilot.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
