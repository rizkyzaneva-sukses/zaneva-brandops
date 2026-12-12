import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  createInAppNotifications,
  getMidweekPaceAlerts,
  getNotificationScheduleConfig,
  getWibNow,
  type CreateNotificationInput,
} from '@/lib/opsAlerts';
import { generateMidweekPacePdf } from '@/lib/pdfReport';
import { getActiveDestinations, resolvePrimaryBotToken, sendPdfToRecipients } from '@/lib/telegram';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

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

  const wib = getWibNow();
  const schedule = await getNotificationScheduleConfig();
  const data = await getMidweekPaceAlerts(schedule.midweek_pace_threshold);
  const pdfBytes = await generateMidweekPacePdf(data);

  const [primaryBotToken, activeDestinations] = await Promise.all([
    resolvePrimaryBotToken(),
    getActiveDestinations(),
  ]);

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

  const summaryCaption =
    data.lagging_count > 0
      ? `🚨 <b>Mid-Week Pace Check (${escapeHtml(data.week_label)})</b>: ${data.lagging_count} KPI Utama di bawah ${data.threshold}% — detail &amp; target kejar harian terlampir pada PDF.`
      : `✅ <b>Mid-Week Pace Check (${escapeHtml(data.week_label)})</b>: Seluruh KPI Utama di ${data.total_brands} brand sudah &gt;= ${data.threshold}% — ringkasan terlampir pada PDF.`;

  const filename = `ZANEVA_Midweek_Pace_${wib.dateStr}.pdf`;
  const sendRes =
    recipients.length > 0
      ? await sendPdfToRecipients(pdfBytes, filename, summaryCaption, recipients)
      : { sent: 0, failed: 0, errors: ['Tidak ada destinasi Telegram atau CEO chat ID yang dikonfigurasi'] };

  const laggingBrands = data.brand_overviews.filter((b) => b.lagging_count > 0);
  const notifEntries: CreateNotificationInput[] = [
    {
      user_id: null,
      brand_id: null,
      target_role: 'owner',
      type: 'midweek_pace',
      title:
        data.lagging_count > 0
          ? `Mid-Week Pace Alert: ${data.lagging_count} KPI < ${data.threshold}%`
          : `Mid-Week Pace Aman (${data.week_label})`,
      message:
        laggingBrands.length > 0
          ? `${laggingBrands.map((b) => `${b.brand_name} (${b.lagging_count} KPI)`).join(', ')} tertinggal di bawah ${data.threshold}%.`
          : `Seluruh KPI Utama pada ${data.total_brands} brand berada >= ${data.threshold}% pada ${data.week_label}.`,
      link: '/kpi-monitor',
      meta: {
        week_label: data.week_label,
        threshold: data.threshold,
        lagging_count: data.lagging_count,
      },
    },
  ];

  for (const brand of laggingBrands) {
    const brandAlerts = data.alerts.filter((a) => a.brand_id === brand.brand_id);
    const kpiSummary = brandAlerts
      .slice(0, 3)
      .map((a) => `${a.kpi_name} (${a.pct}%)`)
      .join(', ');
    notifEntries.push({
      user_id: null,
      brand_id: brand.brand_id,
      target_role: 'brand_manager',
      type: 'midweek_pace',
      title: `Mid-Week Pace ${brand.brand_name}: ${brand.lagging_count} KPI Tertinggal`,
      message: `${kpiSummary}${brandAlerts.length > 3 ? `, +${brandAlerts.length - 3} lainnya` : ''} masih di bawah ${data.threshold}%. Segera kejar di 2 hari terakhir.`,
      link: '/kpi-monitor',
      meta: {
        week_label: data.week_label,
        threshold: data.threshold,
        lagging_count: brand.lagging_count,
      },
    });
  }

  await createInAppNotifications(notifEntries);

  return NextResponse.json({
    ok: true,
    lagging_count: data.lagging_count,
    week_label: data.week_label,
    telegram: sendRes,
  });
}
