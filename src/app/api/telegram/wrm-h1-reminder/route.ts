import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  createInAppNotifications,
  getBrandsDueForWrmH1,
  getWibNow,
  type CreateNotificationInput,
} from '@/lib/opsAlerts';
import { getActiveDestinations, resolvePrimaryBotToken, sendTelegramMessage } from '@/lib/telegram';
import { ROLE_LABELS } from '@/lib/utils';

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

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

  const body = (await req.json().catch(() => ({}))) as { brand_id?: string };
  const requestedBrandId = (typeof body?.brand_id === 'string' && body.brand_id.trim()) || searchParams.get('brand_id')?.trim() || '';

  const wib = getWibNow();

  const dueBrands = requestedBrandId
    ? await prisma.brand.findMany({
        where: {
          id: requestedBrandId,
          status: 'active',
          name: { not: 'Holding' },
        },
        include: {
          users: {
            where: { is_active: true, role: { notIn: ['owner', 'admin'] } },
            select: { id: true, full_name: true, role: true, telegram_chat_id: true },
          },
        },
      })
    : await getBrandsDueForWrmH1(wib.dayOfWeek);

  if (requestedBrandId && dueBrands.length === 0) {
    return NextResponse.json({ error: 'Brand aktif tidak ditemukan' }, { status: 404 });
  }

  const [primaryBotToken, activeDestinations] = await Promise.all([
    resolvePrimaryBotToken(),
    getActiveDestinations(),
  ]);

  const brandsNotified: {
    brand_id: string;
    brand_name: string;
    wrm_day: number;
    wrm_time: string;
    group_sent: number;
    dm_sent: number;
    failed: number;
  }[] = [];

  const inAppEntries: CreateNotificationInput[] = [];

  for (const brand of dueBrands) {
    const dayName = DAY_NAMES_ID[brand.wrm_day] || 'Senin';
    const wrmTime = brand.wrm_time || '09:00';
    const sentTargets = new Set<string>();
    let groupSent = 0;
    let dmSent = 0;
    let failed = 0;

    const groupMessage = [
      `📢 <b>Reminder H-1 WRM — ${escapeHtml(brand.name)}</b>`,
      '',
      `Besok jadwal Weekly Report Meeting (WRM): <b>${dayName}, ${escapeHtml(wrmTime)} WIB</b>.`,
      '',
      `Mohon tim <b>${escapeHtml(brand.name)}</b> melengkapi hari ini:`,
      `• <b>Staff Divisi:</b> Isi kontribusi <i>Root Cause</i> (#Analisis / #Dugaan) &amp; usulan <i>Action Plan</i>.`,
      `• <b>Brand Manager:</b> Kurasi masukan tim, review <i>Action Items Carry-Over</i>, dan finalisasi Weekly Report.`,
      '',
      `🔗 Akses menu <b>Weekly Report</b> di ZANEVA BrandOps.`,
    ].join('\n');

    const brandChatId = brand.telegram_chat_id?.trim() || '';
    if (brandChatId && primaryBotToken) {
      const topicId = brand.telegram_topic_id?.trim() || null;
      const key = `${primaryBotToken}:${brandChatId}:${topicId || ''}`;
      if (!sentTargets.has(key)) {
        sentTargets.add(key);
        const res = await sendTelegramMessage(primaryBotToken, brandChatId, groupMessage, topicId);
        if (res.ok) groupSent++;
        else failed++;
      }
    } else if (activeDestinations.length > 0) {
      for (const dest of activeDestinations) {
        const topicId = dest.topic_weekly || dest.topic_daily || null;
        const key = `${dest.bot_token}:${dest.chat_id}:${topicId || ''}`;
        if (sentTargets.has(key)) continue;
        sentTargets.add(key);
        const res = await sendTelegramMessage(dest.bot_token, dest.chat_id, groupMessage, topicId);
        if (res.ok) groupSent++;
        else failed++;
      }
    }

    if (primaryBotToken) {
      for (const u of brand.users) {
        const chatId = u.telegram_chat_id?.trim() || '';
        if (!chatId) continue;
        const key = `${primaryBotToken}:${chatId}:`;
        if (sentTargets.has(key)) continue;
        sentTargets.add(key);

        const roleLabel = ROLE_LABELS[u.role] || u.role;
        const taskHint =
          u.role === 'brand_manager'
            ? 'Mohon lakukan kurasi kontribusi divisi, review Action Items Carry-Over, dan siapkan finalisasi Weekly Report sebelum WRM besok.'
            : 'Mohon isi kontribusi Root Cause (#Analisis / #Dugaan) &amp; Usulan Action Plan divisi kamu sebelum WRM besok.';

        const dmText = [
          `⏰ <b>Reminder H-1 WRM — ${escapeHtml(brand.name)}</b>`,
          '',
          `Halo <b>${escapeHtml(u.full_name)}</b> (${escapeHtml(roleLabel)}),`,
          `Besok jadwal WRM ${escapeHtml(brand.name)}: <b>${dayName}, ${escapeHtml(wrmTime)} WIB</b>.`,
          '',
          taskHint,
        ].join('\n');

        const res = await sendTelegramMessage(primaryBotToken, chatId, dmText);
        if (res.ok) dmSent++;
        else failed++;
      }
    }

    inAppEntries.push({
      user_id: null,
      brand_id: brand.id,
      target_role: null,
      type: 'wrm_h1_reminder',
      title: `Reminder H-1 WRM ${brand.name}`,
      message: `WRM ${brand.name} dijadwalkan besok (${dayName}, ${wrmTime} WIB). Staff: lengkapi Root Cause & Usulan Action Plan; BM: kurasi & finalisasi Weekly Report.`,
      link: '/weekly-report',
      meta: {
        brand_id: brand.id,
        brand_name: brand.name,
        wrm_day: brand.wrm_day,
        wrm_time: wrmTime,
      },
    });

    brandsNotified.push({
      brand_id: brand.id,
      brand_name: brand.name,
      wrm_day: brand.wrm_day,
      wrm_time: wrmTime,
      group_sent: groupSent,
      dm_sent: dmSent,
      failed,
    });
  }

  await createInAppNotifications(inAppEntries);

  return NextResponse.json({
    ok: true,
    brands_notified: brandsNotified,
  });
}
