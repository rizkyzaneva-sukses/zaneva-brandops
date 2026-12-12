import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  createInAppNotifications,
  getNotificationScheduleConfig,
  getWeeklyExecutiveSummary,
  getWibNow,
} from '@/lib/opsAlerts';
import { generateWeeklySummaryPdf } from '@/lib/pdfReport';
import { getActiveDestinations, resolvePrimaryBotToken, sendPdfToRecipients } from '@/lib/telegram';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// POST - Trigger Weekly Executive Summary PDF report to Telegram + in-app notification
export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cronSecret = searchParams.get('secret');
  const validCron = Boolean(process.env.CRON_SECRET && cronSecret && cronSecret === process.env.CRON_SECRET);

  if (!validCron) {
    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    if (!session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['owner', 'admin'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const body = (await req.json().catch(() => ({}))) as { week_label?: string; config_ids?: string[] };
  const weekLabelOverride =
    searchParams.get('week_label')?.trim() ||
    (typeof body?.week_label === 'string' ? body.week_label.trim() : '') ||
    undefined;

  const queryConfigIds = searchParams
    .get('config_ids')
    ?.split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const bodyConfigIds = Array.isArray(body?.config_ids)
    ? body.config_ids.map((id) => String(id).trim()).filter(Boolean)
    : undefined;
  const configIds = queryConfigIds?.length ? queryConfigIds : bodyConfigIds?.length ? bodyConfigIds : undefined;

  const wib = getWibNow();
  const [schedule, summary, primaryBotToken, activeDestinations] = await Promise.all([
    getNotificationScheduleConfig(),
    getWeeklyExecutiveSummary(weekLabelOverride),
    resolvePrimaryBotToken(),
    getActiveDestinations(configIds),
  ]);

  const pdfBytes = await generateWeeklySummaryPdf(summary);

  const recipients: { botToken: string; chatId: string; topicId?: string | null }[] = [];

  if (primaryBotToken) {
    for (const ceo of schedule.ceo_chat_ids) {
      recipients.push({
        botToken: primaryBotToken,
        chatId: ceo.chat_id,
        topicId: null,
      });
    }
  }

  for (const dest of activeDestinations) {
    recipients.push({
      botToken: dest.bot_token,
      chatId: dest.chat_id,
      topicId: dest.topic_weekly || dest.topic_daily || null,
    });
  }

  const caption = `📊 <b>Weekly Executive Summary (${escapeHtml(summary.week_label)})</b>: ${summary.red_kpis.length} KPI merah, ${summary.carry_over_actions.length} action carry-over, dan ${summary.pending_escalations.length} eskalasi CEO — detail lengkap terlampir pada PDF.`;
  const filename = `ZANEVA_Weekly_Summary_${wib.dateStr}.pdf`;

  const telegram =
    recipients.length > 0
      ? await sendPdfToRecipients(pdfBytes, filename, caption, recipients)
      : { sent: 0, failed: 0, errors: ['Tidak ada destinasi Telegram atau CEO chat ID yang dikonfigurasi'] };

  await createInAppNotifications([
    {
      user_id: null,
      brand_id: null,
      target_role: 'owner',
      type: 'weekly_exec_summary',
      title: `Weekly Executive Summary (${summary.week_label})`,
      message: `${summary.red_kpis.length} KPI merah, ${summary.carry_over_actions.length} action carry-over, ${summary.pending_escalations.length} eskalasi CEO siap direview.`,
      link: '/portfolio',
      meta: {
        week_label: summary.week_label,
        red_kpis_count: summary.red_kpis.length,
        carry_over_count: summary.carry_over_actions.length,
        escalations_count: summary.pending_escalations.length,
      },
    },
    {
      user_id: null,
      brand_id: null,
      target_role: 'admin',
      type: 'weekly_exec_summary',
      title: `Weekly Executive Summary (${summary.week_label})`,
      message: `${summary.red_kpis.length} KPI merah, ${summary.carry_over_actions.length} action carry-over, ${summary.pending_escalations.length} eskalasi CEO siap direview.`,
      link: '/portfolio',
      meta: {
        week_label: summary.week_label,
        red_kpis_count: summary.red_kpis.length,
        carry_over_count: summary.carry_over_actions.length,
        escalations_count: summary.pending_escalations.length,
      },
    },
  ]);

  return NextResponse.json({
    ok: true,
    week_label: summary.week_label,
    red_kpis_count: summary.red_kpis.length,
    carry_over_count: summary.carry_over_actions.length,
    escalations_count: summary.pending_escalations.length,
    sent: telegram.sent,
    failed: telegram.failed,
    telegram,
  });
}
