import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { buildReportDeckContext, getAiCopilotConfigServer } from '@/lib/aiCopilot';
import type { DeckContextResponse } from '@/lib/aiCopilotShared';

const ALL_AUTHENTICATED_ROLES = [
  'owner',
  'admin',
  'brand_manager',
  'creative',
  'public_relation',
  'admin_marketplace',
  'rnd',
] as const;

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role as (typeof ALL_AUTHENTICATED_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode');
  const reportId = (searchParams.get('report_id') || '').trim();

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

  const isOwnerOrAdmin = ['owner', 'admin'].includes(session.user.role);
  if (!isOwnerOrAdmin && (!session.user.brand_id || report.brand_id !== session.user.brand_id)) {
    return NextResponse.json(
      { error: 'Hanya dapat mengakses konteks laporan brand sendiri' },
      { status: 403 }
    );
  }

  const [context, cfg] = await Promise.all([
    buildReportDeckContext({ mode, report }),
    getAiCopilotConfigServer(),
  ]);

  const payload: DeckContextResponse = {
    trends: context.trends,
    daily_activity_summary: context.daily_activity_summary,
    ai_configured: Boolean(cfg.apiKey),
    ai_enabled: cfg.enabled,
    ai_model: cfg.model,
  };

  return NextResponse.json(payload);
}
