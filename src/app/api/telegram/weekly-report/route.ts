import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { sendWeeklyReport, formatWeeklyPerformance } from '@/lib/telegram';
import { calcEffectivePct, getCurrentWeek, getPreviousWeek, parseNum } from '@/lib/utils';

function getWibDate() {
    const now = new Date();
    const wibOffset = 7 * 60;
    return new Date(now.getTime() + (wibOffset + now.getTimezoneOffset()) * 60000);
}

// POST - Trigger weekly performance report to Telegram
// Auto-triggered every Monday at schedule_weekly time (reports the most recently completed period)
export async function POST(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const cronSecret = searchParams.get('secret');
    const forceWeekLabel = searchParams.get('week_label'); // optional override
    const configIds = searchParams.get('config_ids')?.split(',').map(id => id.trim()).filter(Boolean);

    // Auth: cron secret OR session
    const validCron = Boolean(process.env.CRON_SECRET && cronSecret && cronSecret === process.env.CRON_SECRET);
    if (!validCron) {
        const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
        if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
    }

    const wibNow = getWibDate();
    const prevWeek = getPreviousWeek(wibNow);
    const currWeek = getCurrentWeek(wibNow);

    // Resolve target period: explicit override -> previous completed period (if reports exist) -> current period
    let weekLabel = forceWeekLabel || prevWeek.week_label;
    let reports = await prisma.weeklyReport.findMany({
        where: { week_label: weekLabel, status: { in: ['submitted', 'reviewed'] } },
    });

    if (!forceWeekLabel && reports.length === 0) {
        const currentReports = await prisma.weeklyReport.findMany({
            where: { week_label: currWeek.week_label, status: { in: ['submitted', 'reviewed'] } },
        });
        if (currentReports.length > 0) {
            weekLabel = currWeek.week_label;
            reports = currentReports;
        }
    }

    const brands = await prisma.brand.findMany({ where: { status: 'active' }, orderBy: { name: 'asc' } });

    const brandPerformance = brands.map(brand => {
        const report = reports.find(r => r.brand_id === brand.id);
        let kpis: { name: string; target: number; actual: number; pct: number; score: number; unit: string }[] = [];

        if (report && Array.isArray(report.kpis)) {
            kpis = (report.kpis as { kpi_name: string; target: string; actual: string; pct: number; score?: number; higher_is_better?: boolean; unit: string }[]).map(k => {
                const targetNum = parseNum(k.target);
                const actualNum = parseNum(k.actual);
                const higher = k.higher_is_better !== false;
                const effective = typeof k.score === 'number' ? k.score : calcEffectivePct(actualNum, targetNum, higher);
                return {
                    name: k.kpi_name,
                    target: targetNum,
                    actual: actualNum,
                    pct: effective,
                    score: effective,
                    unit: k.unit || 'number',
                };
            });
        }

        const overall_pct = kpis.length > 0
            ? kpis.reduce((sum, k) => sum + k.score, 0) / kpis.length
            : 0;

        return { name: brand.name, kpis, overall_pct };
    }).filter(b => b.kpis.length > 0);

    if (brandPerformance.length === 0) {
        return NextResponse.json({
            ok: false,
            error: `Belum ada weekly report yang disubmit untuk periode ${prevWeek.week_label} maupun ${currWeek.week_label}`,
        });
    }

    const message = formatWeeklyPerformance({ week_label: weekLabel, brands: brandPerformance });
    const result = await sendWeeklyReport(message, configIds);

    return NextResponse.json({ ok: result.sent > 0, week_label: weekLabel, message_preview: message.substring(0, 200), ...result });
}
