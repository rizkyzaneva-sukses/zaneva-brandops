import { NextRequest, NextResponse } from 'next/server';
import {
  getMidweekPaceAlerts,
  getMissingMorningBriefToday,
  getNotificationScheduleConfig,
  getWeeklyExecutiveSummary,
  getWibNow,
} from '@/lib/opsAlerts';

export async function GET(req: NextRequest) {
  const expected = process.env.AI_SUMMARY_API_KEY;
  if (!expected) {
    return NextResponse.json(
      { error: 'AI_SUMMARY_API_KEY belum dikonfigurasi di server' },
      { status: 503 }
    );
  }

  const provided = req.headers.get('x-api-key');
  if (!provided || provided !== expected) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const wib = getWibNow();
  const [midweek, missingMorning, weekly] = await Promise.all([
    getNotificationScheduleConfig().then((s) => getMidweekPaceAlerts(s.midweek_pace_threshold)),
    getMissingMorningBriefToday(),
    getWeeklyExecutiveSummary(),
  ]);

  return NextResponse.json({
    generated_at_wib: wib.displayWib,
    week_label: weekly.week_label,
    red_kpis: weekly.red_kpis,
    midweek_pace_alerts: {
      week_label: midweek.week_label,
      threshold: midweek.threshold,
      lagging_count: midweek.lagging_count,
      alerts: midweek.alerts,
    },
    missing_morning_brief_today: missingMorning,
    carry_over_actions: weekly.carry_over_actions,
    pending_escalations: weekly.pending_escalations,
  });
}
