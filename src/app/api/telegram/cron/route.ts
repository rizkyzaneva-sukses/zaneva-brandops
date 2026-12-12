import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DailySprintSession, isActiveWeekday, parseDailySchedule } from '@/lib/telegramSchedule';
import { getBrandsDueForWrmH1, getNotificationScheduleConfig, getWibNow } from '@/lib/opsAlerts';

const DEFAULT_CRON_TOLERANCE_MINUTES = 10;

function parseTimeToMinutes(time: string) {
  const [hour = '0', minute = '0'] = time.split(':');
  return Number(hour) * 60 + Number(minute);
}

function isDueWithinWindow(scheduleTime: string, currentMinutes: number, toleranceMinutes: number) {
  const diff = currentMinutes - parseTimeToMinutes(scheduleTime);
  return diff >= 0 && diff <= toleranceMinutes;
}

function getScheduledUtcFromWibDateStr(dateStr: string, time: string) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour - 7, minute, 0, 0));
}

async function reserveDelivery(deliveryKey: string, deliveryType: string, configIds: string[], scheduledFor: Date) {
  try {
    await prisma.telegramDeliveryLog.create({
      data: {
        delivery_key: deliveryKey,
        delivery_type: deliveryType,
        telegram_config_ids: configIds.join(','),
        scheduled_for: scheduledFor,
        result: { status: 'reserved' },
      },
    });
    return true;
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code?: string }).code === 'P2002') {
      return false;
    }
    throw error;
  }
}

async function markDelivery(deliveryKey: string, result: Prisma.InputJsonValue) {
  await prisma.telegramDeliveryLog.update({
    where: { delivery_key: deliveryKey },
    data: { result },
  });
}

async function releaseDeliveries(deliveryKeys: string[]) {
  if (deliveryKeys.length === 0) return;
  await prisma.telegramDeliveryLog.deleteMany({
    where: { delivery_key: { in: deliveryKeys } },
  });
}

// GET - Cron endpoint called every minute by scheduler: /api/telegram/cron?secret=...
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const secret = searchParams.get('secret');

  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const wib = getWibNow();
  const currentTimeStr = `${String(wib.hours).padStart(2, '0')}:${String(wib.minutes).padStart(2, '0')}`;
  const currentDateKey = wib.dateStr;
  const currentWeekday = wib.dayOfWeek;
  const currentMinutes = wib.totalMinutes;

  const configuredTolerance = Number(process.env.CRON_TOLERANCE_MINUTES || DEFAULT_CRON_TOLERANCE_MINUTES);
  const toleranceMinutes =
    Number.isFinite(configuredTolerance) && configuredTolerance >= 0
      ? configuredTolerance
      : DEFAULT_CRON_TOLERANCE_MINUTES;

  // Clean up failed delivery logs from today so they can be retried within the tolerance window
  await prisma.telegramDeliveryLog.deleteMany({
    where: {
      OR: [
        { delivery_key: { startsWith: `daily:${currentDateKey}:` } },
        { delivery_key: `morning_nudge:${currentDateKey}` },
        { delivery_key: `midweek_pace:${currentDateKey}` },
        { delivery_key: { startsWith: `wrm_h1:${currentDateKey}:` } },
        { delivery_key: `weekly_exec:${currentDateKey}` },
      ],
      result: { path: ['status'], equals: 'failed' },
    },
  });

  const [schedule, configs] = await Promise.all([
    getNotificationScheduleConfig(),
    prisma.telegramConfig.findMany({ where: { is_active: true } }),
  ]);

  const results: string[] = [];
  const baseUrl = req.nextUrl.origin;
  const encodedSecret = encodeURIComponent(process.env.CRON_SECRET);

  // 1. Dynamic Job: Personal Morning Brief Nudge
  if (
    schedule.morning_brief_enabled &&
    isActiveWeekday(currentWeekday, schedule.morning_brief_days) &&
    isDueWithinWindow(schedule.morning_brief_time, currentMinutes, toleranceMinutes)
  ) {
    const key = `morning_nudge:${currentDateKey}`;
    const reserved = await reserveDelivery(
      key,
      'morning-nudge',
      [],
      getScheduledUtcFromWibDateStr(currentDateKey, schedule.morning_brief_time)
    );
    if (reserved) {
      try {
        const res = await fetch(`${baseUrl}/api/telegram/daily-summary?mode=morning_nudge&secret=${encodedSecret}`, {
          method: 'POST',
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok && body?.ok) {
          await markDelivery(key, { status: 'sent', response: body } as Prisma.InputJsonValue);
          results.push(`morning-nudge sent (missing=${String(body.missing_count ?? 0)}, dm=${String(body.dm_sent ?? 0)})`);
        } else {
          await releaseDeliveries([key]);
          results.push(`morning-nudge failed: ${String(body?.error || res.statusText)}`);
        }
      } catch (e) {
        await releaseDeliveries([key]);
        results.push(`morning-nudge failed: ${String(e)}`);
      }
    }
  }

  // 2. Dynamic Job: Mid-Week Pace Check (PDF + In-App)
  if (
    schedule.midweek_pace_enabled &&
    currentWeekday === schedule.midweek_pace_day &&
    isDueWithinWindow(schedule.midweek_pace_time, currentMinutes, toleranceMinutes)
  ) {
    const key = `midweek_pace:${currentDateKey}`;
    const reserved = await reserveDelivery(
      key,
      'midweek-pace',
      [],
      getScheduledUtcFromWibDateStr(currentDateKey, schedule.midweek_pace_time)
    );
    if (reserved) {
      try {
        const res = await fetch(`${baseUrl}/api/telegram/midweek-pace?secret=${encodedSecret}`, {
          method: 'POST',
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok && body?.ok) {
          await markDelivery(key, { status: 'sent', response: body } as Prisma.InputJsonValue);
          results.push(`midweek-pace sent (lagging=${String(body.lagging_count ?? 0)})`);
        } else {
          await releaseDeliveries([key]);
          results.push(`midweek-pace failed: ${String(body?.error || res.statusText)}`);
        }
      } catch (e) {
        await releaseDeliveries([key]);
        results.push(`midweek-pace failed: ${String(e)}`);
      }
    }
  }

  // 3. Dynamic Job: Per-Brand WRM H-1 Reminder
  if (schedule.wrm_h1_reminder_enabled) {
    const dueBrands = await getBrandsDueForWrmH1(currentWeekday);
    for (const brand of dueBrands) {
      const reminderTime = brand.wrm_reminder_time || '15:00';
      if (!isDueWithinWindow(reminderTime, currentMinutes, toleranceMinutes)) continue;

      const key = `wrm_h1:${currentDateKey}:${brand.id}`;
      const reserved = await reserveDelivery(
        key,
        'wrm-h1-reminder',
        [brand.id],
        getScheduledUtcFromWibDateStr(currentDateKey, reminderTime)
      );
      if (!reserved) continue;

      try {
        const res = await fetch(`${baseUrl}/api/telegram/wrm-h1-reminder?secret=${encodedSecret}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ brand_id: brand.id }),
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok && body?.ok) {
          await markDelivery(key, { status: 'sent', response: body } as Prisma.InputJsonValue);
          results.push(`wrm-h1-reminder sent (${brand.name})`);
        } else {
          await releaseDeliveries([key]);
          results.push(`wrm-h1-reminder failed (${brand.name}): ${String(body?.error || res.statusText)}`);
        }
      } catch (e) {
        await releaseDeliveries([key]);
        results.push(`wrm-h1-reminder failed (${brand.name}): ${String(e)}`);
      }
    }
  }

  // 4. Dynamic Job: Weekly Executive Summary (PDF + In-App)
  if (
    schedule.weekly_summary_enabled &&
    currentWeekday === schedule.weekly_summary_day &&
    isDueWithinWindow(schedule.weekly_summary_time, currentMinutes, toleranceMinutes)
  ) {
    const key = `weekly_exec:${currentDateKey}`;
    const reserved = await reserveDelivery(
      key,
      'weekly-exec-summary',
      [],
      getScheduledUtcFromWibDateStr(currentDateKey, schedule.weekly_summary_time)
    );
    if (reserved) {
      try {
        const res = await fetch(`${baseUrl}/api/telegram/weekly-report?secret=${encodedSecret}`, {
          method: 'POST',
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok && body?.ok) {
          await markDelivery(key, { status: 'sent', response: body } as Prisma.InputJsonValue);
          results.push(`weekly-exec-summary sent (red=${String(body.red_kpis_count ?? 0)}, carry=${String(body.carry_over_count ?? 0)})`);
        } else {
          await releaseDeliveries([key]);
          results.push(`weekly-exec-summary failed: ${String(body?.error || res.statusText)}`);
        }
      } catch (e) {
        await releaseDeliveries([key]);
        results.push(`weekly-exec-summary failed: ${String(e)}`);
      }
    }
  }

  // Preserved Legacy Job: Per-TelegramConfig Group Daily Recap (pagi / sore)
  const dailyConfigIdsBySession: Record<DailySprintSession, Set<string>> = {
    pagi: new Set<string>(),
    sore: new Set<string>(),
  };
  const dailyDeliveryKeysBySession: Record<DailySprintSession, string[]> = {
    pagi: [],
    sore: [],
  };

  for (const config of configs) {
    const dailySchedule = parseDailySchedule(config.schedule_daily);
    const dailyActiveToday = isActiveWeekday(currentWeekday, config.active_days);
    if (!dailyActiveToday) continue;

    for (const session of ['pagi', 'sore'] as const) {
      const scheduledTime = dailySchedule[session];
      if (!isDueWithinWindow(scheduledTime, currentMinutes, toleranceMinutes)) continue;

      const deliveryKey = `daily:${currentDateKey}:${session}:${config.id}`;
      const reserved = await reserveDelivery(
        deliveryKey,
        'daily-summary',
        [config.id],
        getScheduledUtcFromWibDateStr(currentDateKey, scheduledTime)
      );
      if (!reserved) continue;

      dailyConfigIdsBySession[session].add(config.id);
      dailyDeliveryKeysBySession[session].push(deliveryKey);
    }
  }

  for (const session of ['pagi', 'sore'] as const) {
    const configIds = [...dailyConfigIdsBySession[session]];
    if (configIds.length === 0) continue;

    try {
      const res = await fetch(
        `${baseUrl}/api/telegram/daily-summary?mode=group_summary&session=${session}&config_ids=${configIds.join(',')}&secret=${encodedSecret}`,
        { method: 'POST' }
      );
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      const success = res.ok && body?.ok;
      if (success) {
        await Promise.all(
          dailyDeliveryKeysBySession[session].map((deliveryKey) =>
            markDelivery(deliveryKey, {
              status: 'sent',
              response: body,
            } as Prisma.InputJsonValue)
          )
        );
        results.push(`daily-summary ${session} sent (${configIds.length} destination${configIds.length > 1 ? 's' : ''})`);
      } else {
        await releaseDeliveries(dailyDeliveryKeysBySession[session]);
        results.push(`daily-summary ${session} failed: ${String(body?.error || res.statusText)}`);
      }
    } catch (e) {
      await releaseDeliveries(dailyDeliveryKeysBySession[session]);
      results.push(`daily-summary ${session} failed: ` + String(e));
    }
  }

  return NextResponse.json({
    ok: true,
    time_wib: currentTimeStr,
    date_wib: currentDateKey,
    weekday: currentWeekday,
    tolerance_minutes: toleranceMinutes,
    active_telegram_configs: configs.length,
    dynamic_schedule: {
      morning_brief: {
        enabled: schedule.morning_brief_enabled,
        time: schedule.morning_brief_time,
        days: schedule.morning_brief_days,
      },
      midweek_pace: {
        enabled: schedule.midweek_pace_enabled,
        day: schedule.midweek_pace_day,
        time: schedule.midweek_pace_time,
        threshold: schedule.midweek_pace_threshold,
      },
      wrm_h1_reminder_enabled: schedule.wrm_h1_reminder_enabled,
      weekly_summary: {
        enabled: schedule.weekly_summary_enabled,
        day: schedule.weekly_summary_day,
        time: schedule.weekly_summary_time,
      },
    },
    daily_report_schedule: configs.map((config) => ({
      config_id: config.id,
      name: config.name,
      ...parseDailySchedule(config.schedule_daily),
    })),
    daily_report_sessions: (['pagi', 'sore'] as const).filter((session) => dailyConfigIdsBySession[session].size > 0),
    triggered: results.length > 0 ? results : 'nothing to send',
  });
}
