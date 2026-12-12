import { prisma } from './prisma';

export interface TelegramPicRecipient {
    name: string;
    chat_id: string;
}

interface TelegramDestination {
    id: string;
    bot_token: string;
    chat_id: string;
    topic_daily: string | null;
    topic_weekly: string | null;
    daily_pics: TelegramPicRecipient[];
}

export function normalizePicRecipients(raw: unknown, legacyDwi?: string | null, legacyKania?: string | null): TelegramPicRecipient[] {
    const out: TelegramPicRecipient[] = [];
    const seen = new Set<string>();
    if (Array.isArray(raw)) {
        for (const item of raw) {
            const r = (item || {}) as Record<string, unknown>;
            const chatId = String(r.chat_id || '').trim();
            const name = String(r.name || '').trim();
            if (!chatId || seen.has(chatId)) continue;
            seen.add(chatId);
            out.push({ name: name || 'PIC', chat_id: chatId });
        }
    }
    if (out.length === 0) {
        if (legacyDwi && !seen.has(legacyDwi.trim())) {
            seen.add(legacyDwi.trim());
            out.push({ name: 'Kak Dwi', chat_id: legacyDwi.trim() });
        }
        if (legacyKania && !seen.has(legacyKania.trim())) {
            seen.add(legacyKania.trim());
            out.push({ name: 'Kak Kania', chat_id: legacyKania.trim() });
        }
    }
    return out;
}

type TelegramSendResult = {
    sent: number;
    failed: number;
    group_sent: number;
    group_failed: number;
    pic_sent: number;
    pic_failed: number;
};

type TelegramSendOne = { ok: boolean; error?: string };

// Send a message to a specific Telegram chat/topic
export async function sendTelegramMessage(
    botToken: string,
    chatId: string,
    text: string,
    topicId?: string | null
): Promise<TelegramSendOne> {
    try {
        const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
        const body: Record<string, unknown> = {
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
        };
        if (topicId && String(topicId).trim()) {
            const threadId = parseInt(String(topicId).trim(), 10);
            if (!isNaN(threadId)) body.message_thread_id = threadId;
        }

        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({})) as { description?: string };
            const errorMsg = err?.description || `HTTP ${res.status}`;
            console.error('[Telegram] Send failed:', errorMsg);
            return { ok: false, error: errorMsg };
        }
        return { ok: true };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error('[Telegram] Error:', errorMsg);
        return { ok: false, error: errorMsg };
    }
}

// Send a PDF/document attachment to a Telegram chat/topic via multipart FormData
export async function sendTelegramDocument(
    botToken: string,
    chatId: string,
    pdfBytes: Uint8Array,
    filename: string,
    caption: string,
    topicId?: string | null
): Promise<TelegramSendOne> {
    try {
        const url = `https://api.telegram.org/bot${botToken}/sendDocument`;
        const form = new FormData();
        form.append('chat_id', chatId);
        if (topicId && String(topicId).trim()) {
            const threadId = parseInt(String(topicId).trim(), 10);
            if (!isNaN(threadId)) form.append('message_thread_id', String(threadId));
        }
        if (caption.trim()) {
            form.append('caption', caption.slice(0, 1020));
            form.append('parse_mode', 'HTML');
        }
        const safeCopy = new Uint8Array(pdfBytes.byteLength);
        safeCopy.set(pdfBytes);
        const blob = new Blob([safeCopy.buffer], { type: 'application/pdf' });
        form.append('document', blob, filename);

        const res = await fetch(url, { method: 'POST', body: form });
        if (!res.ok) {
            const err = await res.json().catch(() => ({})) as { description?: string };
            const errorMsg = err?.description || `HTTP ${res.status}`;
            console.error('[Telegram] sendDocument failed:', errorMsg);
            return { ok: false, error: errorMsg };
        }
        return { ok: true };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error('[Telegram] sendDocument error:', errorMsg);
        return { ok: false, error: errorMsg };
    }
}

export async function resolvePrimaryBotToken(): Promise<string | null> {
    const active = await prisma.telegramConfig.findFirst({
        where: { is_active: true },
        orderBy: { created_at: 'asc' },
    });
    if (active?.bot_token) return active.bot_token;
    const anyCfg = await prisma.telegramConfig.findFirst({ orderBy: { created_at: 'asc' } });
    return anyCfg?.bot_token || null;
}

export async function sendPdfToRecipients(
    pdfBytes: Uint8Array,
    filename: string,
    caption: string,
    recipients: { botToken: string; chatId: string; topicId?: string | null }[]
): Promise<{ sent: number; failed: number; errors: string[] }> {
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];
    const seen = new Set<string>();

    for (const r of recipients) {
        const cid = String(r.chatId || '').trim();
        const tid = r.topicId ? String(r.topicId).trim() : '';
        if (!r.botToken || !cid) continue;
        const key = `${r.botToken}:${cid}:${tid}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const res = await sendTelegramDocument(r.botToken, cid, pdfBytes, filename, caption, tid || null);
        if (res.ok) sent++;
        else {
            failed++;
            if (res.error) errors.push(`${cid}: ${res.error}`);
        }
    }
    return { sent, failed, errors };
}

// Get all active Telegram destinations
export async function getActiveDestinations(configIds?: string[]): Promise<TelegramDestination[]> {
    const configs = await prisma.telegramConfig.findMany({
        where: {
            is_active: true,
            ...(configIds?.length ? { id: { in: configIds } } : {}),
        },
    });
    return configs.map(c => ({
        id: c.id,
        bot_token: c.bot_token,
        chat_id: c.chat_id,
        topic_daily: c.topic_daily,
        topic_weekly: c.topic_weekly,
        daily_pics: normalizePicRecipients(c.pic_recipients, c.daily_pic_dwi_chat_id, c.daily_pic_kania_chat_id),
    }));
}

// Send daily summary to all active destinations, or a scheduled subset.
export async function sendDailySummary(
    message: string,
    picMessageOrFactory?: string | ((picNames: string[]) => string | null) | null,
    configIds?: string[]
): Promise<TelegramSendResult> {
    const destinations = await getActiveDestinations(configIds);
    let sent = 0;
    let failed = 0;
    let groupSent = 0;
    let groupFailed = 0;
    let picSent = 0;
    let picFailed = 0;
    const sentPicKeys = new Set<string>();

    for (const dest of destinations) {
        const { ok } = await sendTelegramMessage(dest.bot_token, dest.chat_id, message, dest.topic_daily);
        if (ok) {
            sent++;
            groupSent++;
        } else {
            failed++;
            groupFailed++;
        }

        if (picMessageOrFactory && dest.daily_pics.length > 0) {
            for (const pic of dest.daily_pics) {
                const picKey = `${dest.bot_token}:${pic.chat_id}`;
                if (sentPicKeys.has(picKey)) continue;
                sentPicKeys.add(picKey);

                const resolvedMsg = typeof picMessageOrFactory === 'function'
                    ? picMessageOrFactory([pic.name])
                    : picMessageOrFactory;
                if (!resolvedMsg) continue;

                const { ok: picOk } = await sendTelegramMessage(dest.bot_token, pic.chat_id, resolvedMsg);
                if (picOk) {
                    sent++;
                    picSent++;
                } else {
                    failed++;
                    picFailed++;
                }
            }
        }
    }

    return { sent, failed, group_sent: groupSent, group_failed: groupFailed, pic_sent: picSent, pic_failed: picFailed };
}

// Send weekly report to all active destinations
export async function sendWeeklyReport(message: string, configIds?: string[]): Promise<{ sent: number; failed: number }> {
    const destinations = await getActiveDestinations(configIds);
    let sent = 0;
    let failed = 0;

    for (const dest of destinations) {
        const { ok } = await sendTelegramMessage(dest.bot_token, dest.chat_id, message, dest.topic_weekly);
        if (ok) sent++;
        else failed++;
    }

    return { sent, failed };
}

// Send test message to a specific config — returns detailed result
export async function sendTestMessage(configId: string): Promise<{ ok: boolean; group_ok: boolean; group_error?: string; pic_results: { chat_id: string; ok: boolean; error?: string }[] }> {
    const config = await prisma.telegramConfig.findUnique({ where: { id: configId } });
    if (!config) return { ok: false, group_ok: false, group_error: 'Config not found', pic_results: [] };

    const testMsg = `✅ <b>Test dari Zaneva BrandOps</b>\n\nKoneksi Telegram berhasil!\nDestinasi: ${config.name}\nWaktu: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;

    const groupResult = await sendTelegramMessage(config.bot_token, config.chat_id, testMsg, config.topic_daily);
    const pics = normalizePicRecipients(config.pic_recipients, config.daily_pic_dwi_chat_id, config.daily_pic_kania_chat_id);
    const picResults = await Promise.all(pics.map(pic => sendTelegramMessage(config.bot_token, pic.chat_id, testMsg)));
    const pic_results = pics.map((pic, i) => ({ chat_id: pic.chat_id, name: pic.name, ok: picResults[i].ok, error: picResults[i].error }));

    return { ok: groupResult.ok, group_ok: groupResult.ok, group_error: groupResult.error, pic_results };
}

type DailySprintSession = 'pagi' | 'sore';

// Format daily standup summary message
export function formatDailySummary(data: {
    date: string;
    session: DailySprintSession;
    brands: {
        name: string;
        users: { name: string; role: string; pagi: boolean; sore: boolean }[];
    }[];
}): string {
    const lines: string[] = [];
    const isMorning = data.session === 'pagi';
    const title = isMorning ? '🌤️ <b>Report Sprint Pagi</b>' : '🌆 <b>Report Sprint Sore</b>';
    const sessionLabel = isMorning ? 'Sprint Pagi' : 'Sprint Sore';

    lines.push(title);
    lines.push(`📅 ${data.date}`);
    lines.push('');

    let totalMissing = 0;

    for (const brand of data.brands) {
        const missingUsers = brand.users.filter(u => !u[data.session]);
        if (missingUsers.length === 0) continue;

        lines.push(`<b>🏷 ${brand.name}</b>`);
        for (const user of missingUsers) {
            lines.push(`• ${user.name}`);
            totalMissing++;
        }
        lines.push('');
    }

    if (totalMissing === 0) {
        lines.push('Alhamdulillah Done All ✅🎉');
    } else {
        lines.push(`Yuk dilengkapi ${sessionLabel}-nya ya teman-teman 🙏✨`);
    }

    return lines.join('\n');
}

export function formatDailyPicReminder(data: {
    date: string;
    session: DailySprintSession;
    picNames?: string[];
    brands: {
        name: string;
        users: { name: string; role: string; pagi: boolean; sore: boolean }[];
    }[];
}): string | null {
    const lines: string[] = [];
    const isMorning = data.session === 'pagi';
    const sessionLabel = isMorning ? 'Sprint Pagi' : 'Sprint Sore';
    let totalMissing = 0;

    const greetingName = data.picNames && data.picNames.length > 0 ? data.picNames.join(' & ') : 'PIC BrandOps';
    lines.push(`Halo ${greetingName} 👋`);
    lines.push(`Ada tim yang belum isi ${sessionLabel} ya.`);
    lines.push(`📅 ${data.date}`);
    lines.push('');

    for (const brand of data.brands) {
        const missingUsers = brand.users.filter(u => !u[data.session]);
        if (missingUsers.length === 0) continue;

        lines.push(`<b>🏷 ${brand.name}</b>`);
        for (const user of missingUsers) {
            lines.push(`• ${user.name}`);
            totalMissing++;
        }
        lines.push('');
    }

    if (totalMissing === 0) return null;

    lines.push(`Tolong bantu ingatkan mereka untuk isi ${sessionLabel} ya 🙏✨`);

    return lines.join('\n');
}

// Format weekly performance message
export function formatWeeklyPerformance(data: {
    week_label: string;
    brands: {
        name: string;
        kpis: { name: string; target: number; actual: number; pct: number; unit: string }[];
        overall_pct: number;
    }[];
}): string {
    const lines: string[] = [];
    lines.push(`📊 <b>Weekly Performance Report</b>`);
    lines.push(`📅 ${data.week_label}`);
    lines.push('');

    for (const brand of data.brands) {
        const statusIcon = brand.overall_pct >= 100 ? '🟢' : brand.overall_pct >= 80 ? '🟡' : '🔴';
        lines.push(`<b>${statusIcon} ${brand.name}</b> — ${brand.overall_pct.toFixed(0)}% overall`);

        for (const kpi of brand.kpis) {
            const icon = kpi.pct >= 100 ? '✅' : kpi.pct >= 80 ? '⚠️' : '❌';
            const actualStr = kpi.unit === 'currency' ? formatRp(kpi.actual) : kpi.actual.toLocaleString('id-ID');
            const targetStr = kpi.unit === 'currency' ? formatRp(kpi.target) : kpi.target.toLocaleString('id-ID');
            lines.push(`  ${icon} ${kpi.name}: ${actualStr}/${targetStr} (${kpi.pct.toFixed(0)}%)`);
        }
        lines.push('');
    }

    // Top performer
    const sorted = [...data.brands].sort((a, b) => b.overall_pct - a.overall_pct);
    if (sorted.length > 0) {
        lines.push(`🏆 <b>Top:</b> ${sorted[0].name} (${sorted[0].overall_pct.toFixed(0)}%)`);
    }

    // Alert: brands below 80%
    const alerts = data.brands.filter(b => b.overall_pct < 80);
    if (alerts.length > 0) {
        lines.push('');
        lines.push(`⚠️ <b>Perlu perhatian:</b>`);
        for (const a of alerts) {
            lines.push(`  🔴 ${a.name} — ${a.overall_pct.toFixed(0)}%`);
        }
    }

    return lines.join('\n');
}

function formatRp(value: number): string {
    if (value >= 1_000_000) return `Rp${(value / 1_000_000).toFixed(1)}jt`;
    if (value >= 1_000) return `Rp${(value / 1_000).toFixed(0)}rb`;
    return `Rp${value.toLocaleString('id-ID')}`;
}
