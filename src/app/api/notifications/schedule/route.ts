import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { getNotificationScheduleConfig, normalizeCeoChatIds } from '@/lib/opsAlerts';
import { parseActiveDays, serializeActiveDays } from '@/lib/telegramSchedule';

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_REGEX.test(value.trim());
}

function parseWeekday(value: unknown): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(num) && num >= 0 && num <= 6 ? num : null;
}

export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const [schedule, brands] = await Promise.all([
    getNotificationScheduleConfig(),
    prisma.brand.findMany({
      where: { status: 'active', name: { not: 'Holding' } },
      select: {
        id: true,
        name: true,
        wrm_day: true,
        wrm_time: true,
        wrm_reminder_time: true,
        telegram_chat_id: true,
        telegram_topic_id: true,
      },
      orderBy: { name: 'asc' },
    }),
  ]);

  return NextResponse.json({ schedule, brands });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const current = await getNotificationScheduleConfig();

  const morningBriefEnabled =
    body.morning_brief_enabled !== undefined ? Boolean(body.morning_brief_enabled) : current.morning_brief_enabled;

  let morningBriefTime = current.morning_brief_time;
  if (body.morning_brief_time !== undefined) {
    if (!isValidTime(body.morning_brief_time)) {
      return NextResponse.json({ error: 'Format jam Morning Brief harus HH:MM (00:00 - 23:59)' }, { status: 400 });
    }
    morningBriefTime = body.morning_brief_time.trim();
  }

  let morningBriefDays = current.morning_brief_days;
  if (body.morning_brief_days !== undefined) {
    if (Array.isArray(body.morning_brief_days)) {
      const parsed = body.morning_brief_days
        .map((d) => Number(d))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      if (parsed.length === 0) {
        return NextResponse.json({ error: 'Pilih minimal 1 hari aktif (0..6) untuk Morning Brief' }, { status: 400 });
      }
      morningBriefDays = serializeActiveDays(parsed);
    } else if (typeof body.morning_brief_days === 'string') {
      const raw = body.morning_brief_days.trim();
      const parts = raw
        .split(',')
        .map((v) => parseInt(v.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      if (parts.length === 0) {
        return NextResponse.json({ error: 'Format hari aktif Morning Brief tidak valid (gunakan 0..6)' }, { status: 400 });
      }
      morningBriefDays = serializeActiveDays(parseActiveDays(raw));
    } else {
      return NextResponse.json({ error: 'Format hari aktif Morning Brief tidak valid' }, { status: 400 });
    }
  }

  const midweekPaceEnabled =
    body.midweek_pace_enabled !== undefined ? Boolean(body.midweek_pace_enabled) : current.midweek_pace_enabled;

  let midweekPaceDay = current.midweek_pace_day;
  if (body.midweek_pace_day !== undefined) {
    const parsedDay = parseWeekday(body.midweek_pace_day);
    if (parsedDay === null) {
      return NextResponse.json({ error: 'Hari Mid-Week Pace harus angka 0 (Minggu) sampai 6 (Sabtu)' }, { status: 400 });
    }
    midweekPaceDay = parsedDay;
  }

  let midweekPaceTime = current.midweek_pace_time;
  if (body.midweek_pace_time !== undefined) {
    if (!isValidTime(body.midweek_pace_time)) {
      return NextResponse.json({ error: 'Format jam Mid-Week Pace harus HH:MM (00:00 - 23:59)' }, { status: 400 });
    }
    midweekPaceTime = body.midweek_pace_time.trim();
  }

  let midweekPaceThreshold = current.midweek_pace_threshold || 66.7;
  if (body.midweek_pace_threshold !== undefined && body.midweek_pace_threshold !== null && body.midweek_pace_threshold !== '') {
    const threshold = Number(body.midweek_pace_threshold);
    if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 200) {
      return NextResponse.json({ error: 'Threshold Mid-Week Pace harus angka antara 1 sampai 200 (%)' }, { status: 400 });
    }
    midweekPaceThreshold = Math.round(threshold * 10) / 10;
  } else if (body.midweek_pace_threshold === null || body.midweek_pace_threshold === '') {
    midweekPaceThreshold = 66.7;
  }

  const wrmH1ReminderEnabled =
    body.wrm_h1_reminder_enabled !== undefined ? Boolean(body.wrm_h1_reminder_enabled) : current.wrm_h1_reminder_enabled;

  const weeklySummaryEnabled =
    body.weekly_summary_enabled !== undefined ? Boolean(body.weekly_summary_enabled) : current.weekly_summary_enabled;

  let weeklySummaryDay = current.weekly_summary_day;
  if (body.weekly_summary_day !== undefined) {
    const parsedDay = parseWeekday(body.weekly_summary_day);
    if (parsedDay === null) {
      return NextResponse.json({ error: 'Hari Weekly Summary harus angka 0 (Minggu) sampai 6 (Sabtu)' }, { status: 400 });
    }
    weeklySummaryDay = parsedDay;
  }

  let weeklySummaryTime = current.weekly_summary_time;
  if (body.weekly_summary_time !== undefined) {
    if (!isValidTime(body.weekly_summary_time)) {
      return NextResponse.json({ error: 'Format jam Weekly Summary harus HH:MM (00:00 - 23:59)' }, { status: 400 });
    }
    weeklySummaryTime = body.weekly_summary_time.trim();
  }

  const ceoChatIds =
    body.ceo_chat_ids !== undefined ? normalizeCeoChatIds(body.ceo_chat_ids) : current.ceo_chat_ids;

  const payload = {
    morning_brief_enabled: morningBriefEnabled,
    morning_brief_time: morningBriefTime,
    morning_brief_days: morningBriefDays,
    midweek_pace_enabled: midweekPaceEnabled,
    midweek_pace_day: midweekPaceDay,
    midweek_pace_time: midweekPaceTime,
    midweek_pace_threshold: midweekPaceThreshold,
    wrm_h1_reminder_enabled: wrmH1ReminderEnabled,
    weekly_summary_enabled: weeklySummaryEnabled,
    weekly_summary_day: weeklySummaryDay,
    weekly_summary_time: weeklySummaryTime,
    ceo_chat_ids: ceoChatIds as unknown as Prisma.InputJsonValue,
    updated_by: session.user.full_name,
  };

  await prisma.notificationScheduleConfig.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      ...payload,
    },
    update: payload,
  });

  const schedule = await getNotificationScheduleConfig();
  return NextResponse.json({ ok: true, schedule });
}
