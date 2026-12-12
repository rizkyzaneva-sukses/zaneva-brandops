import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  sendDailySummary,
  formatDailySummary,
  formatDailyPicReminder,
  resolvePrimaryBotToken,
  sendTelegramMessage,
} from '@/lib/telegram';
import {
  createInAppNotifications,
  getMissingMorningBriefToday,
  getWibNow,
  type CreateNotificationInput,
} from '@/lib/opsAlerts';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

type DailySprintSession = 'pagi' | 'sore';

function resolveSession(value: string | null | undefined, hoursWib: number): DailySprintSession {
  if (value === 'pagi' || value === 'sore') return value;
  return hoursWib < 12 ? 'pagi' : 'sore';
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// POST - Trigger morning brief nudge or daily standup group summary to Telegram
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

  const body = (await req.json().catch(() => ({}))) as { mode?: string; session?: string };
  const modeParam = searchParams.get('mode') || body?.mode || 'group_summary';
  const mode = modeParam === 'morning_nudge' ? 'morning_nudge' : 'group_summary';

  if (mode === 'morning_nudge') {
    const [missingData, primaryBotToken] = await Promise.all([
      getMissingMorningBriefToday(),
      resolvePrimaryBotToken(),
    ]);

    let dmSent = 0;
    let dmFailed = 0;
    let skippedNoChatId = 0;
    const inAppEntries: CreateNotificationInput[] = [];

    for (const u of missingData.missing_users) {
      inAppEntries.push({
        user_id: u.user_id,
        brand_id: u.brand_id,
        target_role: null,
        type: 'morning_brief_nudge',
        title: 'Pengingat Morning Brief (Sprint Pagi)',
        message: `Halo ${u.full_name}, kamu belum submit Morning Brief hari ini (${missingData.date_str}). Yuk segera lengkapi.`,
        link: '/standup?tab=pagi',
        meta: { date_str: missingData.date_str, brand_name: u.brand_name },
      });

      const chatId = u.telegram_chat_id?.trim() || '';
      if (!chatId) {
        skippedNoChatId++;
        continue;
      }
      if (!primaryBotToken) continue;

      const dmText = [
        `☀️ <b>Pengingat Morning Brief (Sprint Pagi)</b>`,
        '',
        `Halo <b>${escapeHtml(u.full_name)}</b> (${escapeHtml(u.brand_name)}),`,
        `Kamu belum mengisi <b>Morning Brief / Sprint Pagi</b> hari ini (${escapeHtml(missingData.date_str)}).`,
        '',
        `Yuk lengkapi sekarang di ZANEVA BrandOps menu <b>Daily Sprint → Pagi</b> 🙏`,
      ].join('\n');

      const res = await sendTelegramMessage(primaryBotToken, chatId, dmText);
      if (res.ok) dmSent++;
      else dmFailed++;
    }

    await createInAppNotifications(inAppEntries);

    return NextResponse.json({
      ok: true,
      mode: 'morning_nudge',
      date: missingData.date_str,
      total_staff: missingData.total_staff,
      submitted_count: missingData.submitted_count,
      missing_count: missingData.missing_users.length,
      dm_sent: dmSent,
      dm_failed: dmFailed,
      skipped_no_chat_id: skippedNoChatId,
      bot_configured: Boolean(primaryBotToken),
    });
  }

  const wib = getWibNow();
  const todayStr = wib.dateStr;
  const [y, m, d] = todayStr.split('-').map(Number);
  const dateLabel = format(new Date(Date.UTC(y, m - 1, d, 12)), 'EEEE, d MMMM yyyy', { locale: idLocale });
  const sprintSession = resolveSession(searchParams.get('session') || body?.session, wib.hours);
  const configIds = searchParams
    .get('config_ids')
    ?.split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  const [brands, allUsers, todayStandups] = await Promise.all([
    prisma.brand.findMany({
      where: { status: 'active', name: { not: 'Holding' } },
      orderBy: { name: 'asc' },
    }),
    prisma.user.findMany({
      where: {
        is_active: true,
        role: { notIn: ['owner', 'admin'] },
        brand_id: { not: null },
        brand_name: { not: 'Holding' },
      },
      orderBy: { full_name: 'asc' },
    }),
    prisma.standup.findMany({
      where: {
        standup_date: {
          gte: new Date(`${todayStr}T00:00:00.000Z`),
          lte: new Date(`${todayStr}T23:59:59.999Z`),
        },
        status: 'submitted',
      },
    }),
  ]);

  const brandData = brands
    .map((brand) => {
      const brandUsers = allUsers.filter((u) => u.brand_id === brand.id);
      const users = brandUsers.map((u) => ({
        name: u.full_name,
        role: u.role,
        pagi: todayStandups.some((s) => s.user_id === u.id && s.session === 'pagi'),
        sore: todayStandups.some((s) => s.user_id === u.id && s.session === 'sore'),
      }));
      return { name: brand.name, users };
    })
    .filter((b) => b.users.length > 0);

  const message = formatDailySummary({ date: dateLabel, session: sprintSession, brands: brandData });
  const result = await sendDailySummary(
    message,
    (picNames) => formatDailyPicReminder({ date: dateLabel, session: sprintSession, picNames, brands: brandData }),
    configIds
  );

  const ok = result.group_sent > 0 || (result.group_sent === 0 && result.group_failed === 0);
  return NextResponse.json({
    ok,
    mode: 'group_summary',
    session: sprintSession,
    message_preview: message.substring(0, 200),
    ...result,
  });
}
