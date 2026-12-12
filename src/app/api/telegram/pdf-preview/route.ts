import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  getMidweekPaceAlerts,
  getNotificationScheduleConfig,
  getWeeklyExecutiveSummary,
  getWibNow,
} from '@/lib/opsAlerts';
import { generateMidweekPacePdf, generateWeeklySummaryPdf } from '@/lib/pdfReport';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');
  const weekLabel = searchParams.get('week_label') || undefined;
  const wib = getWibNow();

  if (type === 'midweek') {
    const schedule = await getNotificationScheduleConfig();
    const data = await getMidweekPaceAlerts(schedule.midweek_pace_threshold);
    const pdfBytes = await generateMidweekPacePdf(data);
    const filename = `ZANEVA_Midweek_Pace_${wib.dateStr}.pdf`;

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (type === 'weekly') {
    const summary = await getWeeklyExecutiveSummary(weekLabel);
    const pdfBytes = await generateWeeklySummaryPdf(summary);
    const filename = `ZANEVA_Weekly_Summary_${wib.dateStr}.pdf`;

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.json({ error: 'Parameter type harus midweek atau weekly' }, { status: 400 });
}
