import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { computeBrandPeriodKpis } from './kpiEngine';
import {
  formatMetricValue,
  getCurrentWeek,
  getEffectiveDueDate,
  getPreviousWeek,
  isActionItemCarryOver,
  isPrimaryGmvKpi,
  normalizeActionItems,
  parseNarrativePoints,
  type CarryOverDisposition,
} from './utils';

export interface CeoChatRecipient {
  name: string;
  chat_id: string;
}

export interface NotificationScheduleConfigData {
  id: string;
  morning_brief_enabled: boolean;
  morning_brief_time: string;
  morning_brief_days: string;
  midweek_pace_enabled: boolean;
  midweek_pace_day: number;
  midweek_pace_time: string;
  midweek_pace_threshold: number;
  wrm_h1_reminder_enabled: boolean;
  weekly_summary_enabled: boolean;
  weekly_summary_day: number;
  weekly_summary_time: string;
  ceo_chat_ids: CeoChatRecipient[];
  updated_by: string | null;
  updated_at: string;
}

export interface WibNowInfo {
  dateStr: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  hours: number;
  minutes: number;
  totalMinutes: number;
  displayWib: string;
}

export function getWibNow(baseDate: Date = new Date()): WibNowInfo {
  const wib = new Date(baseDate.getTime() + 7 * 3600_000);
  const year = wib.getUTCFullYear();
  const month = wib.getUTCMonth() + 1;
  const day = wib.getUTCDate();
  const hours = wib.getUTCHours();
  const minutes = wib.getUTCMinutes();
  const dayOfWeek = wib.getUTCDay();
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const displayWib = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year} ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} WIB`;
  return {
    dateStr,
    dayOfWeek,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
    displayWib,
  };
}

export function normalizeCeoChatIds(raw: unknown): CeoChatRecipient[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CeoChatRecipient[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const cid = item.trim();
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      out.push({ name: 'CEO / Owner', chat_id: cid });
    } else if (item && typeof item === 'object') {
      const r = item as Record<string, unknown>;
      const cid = String(r.chat_id || '').trim();
      const name = String(r.name || 'CEO / Owner').trim() || 'CEO / Owner';
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      out.push({ name, chat_id: cid });
    }
  }
  return out;
}

export const DEFAULT_NOTIFICATION_SCHEDULE: NotificationScheduleConfigData = {
  id: 'default',
  morning_brief_enabled: true,
  morning_brief_time: '09:30',
  morning_brief_days: '1,2,3,4,5,6',
  midweek_pace_enabled: true,
  midweek_pace_day: 4, // Kamis
  midweek_pace_time: '13:00',
  midweek_pace_threshold: 66.7,
  wrm_h1_reminder_enabled: true,
  weekly_summary_enabled: true,
  weekly_summary_day: 1, // Senin
  weekly_summary_time: '08:00',
  ceo_chat_ids: [],
  updated_by: null,
  updated_at: new Date().toISOString(),
};

export async function getNotificationScheduleConfig(): Promise<NotificationScheduleConfigData> {
  try {
    const row = await prisma.notificationScheduleConfig.findUnique({ where: { id: 'default' } });
    if (!row) return { ...DEFAULT_NOTIFICATION_SCHEDULE };
    return {
      id: row.id,
      morning_brief_enabled: row.morning_brief_enabled,
      morning_brief_time: row.morning_brief_time,
      morning_brief_days: row.morning_brief_days,
      midweek_pace_enabled: row.midweek_pace_enabled,
      midweek_pace_day: row.midweek_pace_day,
      midweek_pace_time: row.midweek_pace_time,
      midweek_pace_threshold: row.midweek_pace_threshold,
      wrm_h1_reminder_enabled: row.wrm_h1_reminder_enabled,
      weekly_summary_enabled: row.weekly_summary_enabled,
      weekly_summary_day: row.weekly_summary_day,
      weekly_summary_time: row.weekly_summary_time,
      ceo_chat_ids: normalizeCeoChatIds(row.ceo_chat_ids),
      updated_by: row.updated_by,
      updated_at: row.updated_at.toISOString(),
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_SCHEDULE };
  }
}

export async function getOperationalActiveBrands() {
  return prisma.brand.findMany({
    where: {
      status: 'active',
      name: { not: 'Holding' },
    },
    orderBy: { name: 'asc' },
  });
}

export interface MissingMorningUser {
  user_id: string;
  full_name: string;
  role: string;
  brand_id: string;
  brand_name: string;
  telegram_chat_id: string | null;
}

export async function getMissingMorningBriefToday(): Promise<{
  date_str: string;
  display_wib: string;
  total_staff: number;
  submitted_count: number;
  missing_users: MissingMorningUser[];
}> {
  const wib = getWibNow();
  const [users, submitted] = await Promise.all([
    prisma.user.findMany({
      where: {
        is_active: true,
        role: { notIn: ['owner', 'admin'] },
        brand_id: { not: null },
        brand_name: { not: 'Holding' },
      },
      select: {
        id: true,
        full_name: true,
        role: true,
        brand_id: true,
        brand_name: true,
        telegram_chat_id: true,
      },
      orderBy: [{ brand_name: 'asc' }, { full_name: 'asc' }],
    }),
    prisma.standup.findMany({
      where: {
        session: 'pagi',
        status: 'submitted',
        standup_date: {
          gte: new Date(`${wib.dateStr}T00:00:00.000Z`),
          lte: new Date(`${wib.dateStr}T23:59:59.999Z`),
        },
      },
      select: { user_id: true },
    }),
  ]);

  const submittedIds = new Set(submitted.map((s) => s.user_id));
  const missingUsers: MissingMorningUser[] = users
    .filter((u) => u.brand_id && !submittedIds.has(u.id))
    .map((u) => ({
      user_id: u.id,
      full_name: u.full_name,
      role: u.role,
      brand_id: u.brand_id as string,
      brand_name: u.brand_name || '',
      telegram_chat_id: u.telegram_chat_id || null,
    }));

  return {
    date_str: wib.dateStr,
    display_wib: wib.displayWib,
    total_staff: users.length,
    submitted_count: users.length - missingUsers.length,
    missing_users: missingUsers,
  };
}

export interface MidweekPaceAlertRow {
  brand_id: string;
  brand_name: string;
  kpi_item_id: string;
  kpi_name: string;
  unitType: 'CURRENCY' | 'INTEGER' | 'PERCENT' | 'DECIMAL';
  scoringDirection: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER' | 'NO_SCORE';
  target_value: number;
  actual_value: number;
  target_fmt: string;
  actual_fmt: string;
  pct: number;
  effective_pct: number;
  shortfall_pct: number;
  andon: 'GREEN' | 'YELLOW' | 'RED';
  required_daily_fmt: string;
}

export interface MidweekBrandOverview {
  brand_id: string;
  brand_name: string;
  overall_score: number | null;
  lagging_count: number;
  andon: 'GREEN' | 'YELLOW' | 'RED';
  gmv_actual_fmt: string;
  gmv_target_fmt: string;
}

export interface MidweekPaceResult {
  week_label: string;
  week_start: string;
  week_end: string;
  threshold: number;
  generated_at_wib: string;
  total_brands: number;
  lagging_count: number;
  brand_overviews: MidweekBrandOverview[];
  alerts: MidweekPaceAlertRow[];
}

export async function getMidweekPaceAlerts(threshold = 66.7): Promise<MidweekPaceResult> {
  const wib = getWibNow();
  const week = getCurrentWeek();
  const brands = await getOperationalActiveBrands();

  const brandOverviews: MidweekBrandOverview[] = [];
  const alerts: MidweekPaceAlertRow[] = [];

  await Promise.all(
    brands.map(async (brand) => {
      const res = await computeBrandPeriodKpis({
        brand_id: brand.id,
        week_start: week.week_start,
        week_end: week.week_end,
        week_label: week.week_label,
      });

      const scoredKpis = res.kpis.filter((k) => k.score_kind === 'scored');
      const avgScore =
        scoredKpis.length > 0
          ? Math.round(scoredKpis.reduce((sum, k) => sum + k.effective_pct, 0) / scoredKpis.length)
          : null;

      const gmvRow =
        res.kpis.find((k) => isPrimaryGmvKpi(k)) ||
        res.kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && k.unitType === 'CURRENCY') ||
        null;

      let brandLagCount = 0;

      for (const k of res.kpis) {
        if (k.metricCategory !== 'KPI_UTAMA' || k.target_value <= 0) continue;
        const actualNum = k.actual_value ?? 0;
        const isLower = k.scoringDirection === 'LOWER_IS_BETTER';
        const isLagging = isLower ? actualNum > k.target_value : k.pct < threshold;
        if (!isLagging) continue;

        brandLagCount++;
        const andon: 'GREEN' | 'YELLOW' | 'RED' =
          isLower
            ? actualNum > k.target_value * 1.15
              ? 'RED'
              : 'YELLOW'
            : k.pct < 50
              ? 'RED'
              : 'YELLOW';

        alerts.push({
          brand_id: brand.id,
          brand_name: brand.name,
          kpi_item_id: k.kpi_item_id,
          kpi_name: k.kpi_name,
          unitType: k.unitType,
          scoringDirection: k.scoringDirection,
          target_value: k.target_value,
          actual_value: actualNum,
          target_fmt: formatMetricValue(k.target_value, k.unitType, k.kpi_name),
          actual_fmt: k.actual_value === null ? 'Belum diisi' : formatMetricValue(actualNum, k.unitType, k.kpi_name),
          pct: k.pct,
          effective_pct: k.effective_pct,
          shortfall_pct: isLower ? Math.max(0, k.pct - 100) : Math.max(0, Math.round((threshold - k.pct) * 10) / 10),
          andon,
          required_daily_fmt:
            !isLower && k.required_daily > 0
              ? formatMetricValue(Math.max(0, k.required_daily), k.unitType, k.kpi_name)
              : '—',
        });
      }

      const brandAndon: 'GREEN' | 'YELLOW' | 'RED' =
        brandLagCount >= 2 || (avgScore !== null && avgScore < 55)
          ? 'RED'
          : brandLagCount >= 1 || (avgScore !== null && avgScore < 80)
            ? 'YELLOW'
            : 'GREEN';

      brandOverviews.push({
        brand_id: brand.id,
        brand_name: brand.name,
        overall_score: avgScore,
        lagging_count: brandLagCount,
        andon: brandAndon,
        gmv_actual_fmt: gmvRow ? formatMetricValue(gmvRow.actual_value ?? 0, gmvRow.unitType, gmvRow.kpi_name) : '—',
        gmv_target_fmt: gmvRow && gmvRow.target_value > 0 ? formatMetricValue(gmvRow.target_value, gmvRow.unitType, gmvRow.kpi_name) : '—',
      });
    })
  );

  alerts.sort((a, b) => a.effective_pct - b.effective_pct);
  brandOverviews.sort((a, b) => a.brand_name.localeCompare(b.brand_name));

  return {
    week_label: week.week_label,
    week_start: week.week_start,
    week_end: week.week_end,
    threshold,
    generated_at_wib: wib.displayWib,
    total_brands: brands.length,
    lagging_count: alerts.length,
    brand_overviews: brandOverviews,
    alerts,
  };
}

export interface RedKpiSummaryRow {
  brand_id: string;
  brand_name: string;
  kpi_name: string;
  target_fmt: string;
  actual_fmt: string;
  pct: number;
  score: number;
  scoringDirection: string;
}

export interface CarryOverActionSummaryRow {
  id: string;
  report_id: string;
  report_type: 'weekly' | 'monthly';
  brand_id: string;
  brand_name: string;
  week_label: string;
  title: string;
  owner: string;
  initial_due_date: string;
  revised_due_date: string;
  effective_due_date: string;
  status: string;
  carry_over_action: CarryOverDisposition | '';
  source: string;
}

export interface EscalationSummaryRow {
  brand_id: string;
  brand_name: string;
  week_label: string;
  source_type: 'wrm_eskalasi' | 'action_eskalasi_h1';
  text: string;
  owner?: string;
}

export interface WeeklyBrandExecSummary {
  brand_id: string;
  brand_name: string;
  gmv_actual: number;
  gmv_target: number;
  gmv_actual_fmt: string;
  gmv_target_fmt: string;
  gmv_pct: number;
  overall_score: number | null;
  red_kpi_count: number;
  open_action_count: number;
  carry_over_count: number;
  has_weekly_report: boolean;
  weekly_status: string;
  andon: 'GREEN' | 'YELLOW' | 'RED';
}

export interface WeeklyExecutiveSummaryResult {
  week_label: string;
  week_start: string;
  week_end: string;
  generated_at_wib: string;
  brand_summaries: WeeklyBrandExecSummary[];
  red_kpis: RedKpiSummaryRow[];
  carry_over_actions: CarryOverActionSummaryRow[];
  pending_escalations: EscalationSummaryRow[];
}

export async function getWeeklyExecutiveSummary(weekLabelOverride?: string): Promise<WeeklyExecutiveSummaryResult> {
  const wib = getWibNow();
  const prevWeek = getPreviousWeek();
  const currentWeek = getCurrentWeek();
  const targetWeek = weekLabelOverride
    ? {
        week_label: weekLabelOverride,
        week_start: prevWeek.week_start,
        week_end: prevWeek.week_end,
      }
    : prevWeek;

  // Check if prevWeek has any submitted WRM or standups; if empty AND override not given, keep prevWeek unless currentWeek requested
  const brands = await getOperationalActiveBrands();
  const brandIds = brands.map((b) => b.id);

  const [weeklyReportsAll, monthlyReportsAll] = await Promise.all([
    prisma.weeklyReport.findMany({
      where: { brand_id: { in: brandIds } },
      orderBy: { week_start: 'desc' },
      take: 200,
    }),
    prisma.monthlyReport.findMany({
      where: { brand_id: { in: brandIds } },
      orderBy: { month_year: 'desc' },
      take: 80,
    }),
  ]);

  const effectiveWeek = (() => {
    if (weekLabelOverride) {
      const matched = weeklyReportsAll.find((r) => r.week_label === weekLabelOverride);
      if (matched) {
        return {
          week_label: matched.week_label,
          week_start: matched.week_start.toISOString().substring(0, 10),
          week_end: matched.week_end.toISOString().substring(0, 10),
        };
      }
      return targetWeek;
    }
    const prevHasWr = weeklyReportsAll.some(
      (r) => r.week_label === prevWeek.week_label && ['submitted', 'reviewed'].includes(r.status)
    );
    if (prevHasWr) return prevWeek;
    const curHasWr = weeklyReportsAll.some(
      (r) => r.week_label === currentWeek.week_label && ['submitted', 'reviewed'].includes(r.status)
    );
    return curHasWr ? currentWeek : prevWeek;
  })();

  const brandSummaries: WeeklyBrandExecSummary[] = [];
  const redKpis: RedKpiSummaryRow[] = [];
  const carryOverActions: CarryOverActionSummaryRow[] = [];
  const pendingEscalations: EscalationSummaryRow[] = [];

  for (const r of weeklyReportsAll) {
    const actions = normalizeActionItems(r.action_items);
    for (const a of actions) {
      if (!a.title.trim()) continue;
      if (isActionItemCarryOver(a, wib.dateStr)) {
        carryOverActions.push({
          id: a.id,
          report_id: r.id,
          report_type: 'weekly',
          brand_id: r.brand_id,
          brand_name: r.brand_name,
          week_label: r.week_label,
          title: a.title,
          owner: a.owner || '—',
          initial_due_date: a.initial_due_date || a.due_date || '',
          revised_due_date: a.revised_due_date || '',
          effective_due_date: getEffectiveDueDate(a),
          status: a.status,
          carry_over_action: (a.carry_over_action as CarryOverDisposition) || '',
          source: a.source || 'team_proposal',
        });
      }
      if (a.status !== 'done' && a.carry_over_action === 'eskalasi_h1') {
        pendingEscalations.push({
          brand_id: r.brand_id,
          brand_name: r.brand_name,
          week_label: r.week_label,
          source_type: 'action_eskalasi_h1',
          text: `${a.title}${a.owner ? ` (PIC: ${a.owner})` : ''}`,
          owner: a.owner,
        });
      }
    }

    if (r.week_label === effectiveWeek.week_label && r.eskalasi && r.eskalasi.trim()) {
      const pts = parseNarrativePoints(r.eskalasi).items;
      for (const p of pts) {
        if (!p.trim()) continue;
        pendingEscalations.push({
          brand_id: r.brand_id,
          brand_name: r.brand_name,
          week_label: r.week_label,
          source_type: 'wrm_eskalasi',
          text: p.trim(),
          owner: r.submitted_by || undefined,
        });
      }
    }
  }

  for (const mr of monthlyReportsAll) {
    const actions = normalizeActionItems(mr.action_items);
    for (const a of actions) {
      if (!a.title.trim()) continue;
      if (isActionItemCarryOver(a, wib.dateStr)) {
        carryOverActions.push({
          id: a.id,
          report_id: mr.id,
          report_type: 'monthly',
          brand_id: mr.brand_id,
          brand_name: mr.brand_name,
          week_label: mr.month_label,
          title: a.title,
          owner: a.owner || '—',
          initial_due_date: a.initial_due_date || a.due_date || '',
          revised_due_date: a.revised_due_date || '',
          effective_due_date: getEffectiveDueDate(a),
          status: a.status,
          carry_over_action: (a.carry_over_action as CarryOverDisposition) || '',
          source: a.source || 'team_proposal',
        });
      }
    }
  }

  await Promise.all(
    brands.map(async (brand) => {
      const kpiRes = await computeBrandPeriodKpis({
        brand_id: brand.id,
        week_start: effectiveWeek.week_start,
        week_end: effectiveWeek.week_end,
        week_label: effectiveWeek.week_label,
      });

      const scoredKpis = kpiRes.kpis.filter((k) => k.score_kind === 'scored');
      const avgScore =
        scoredKpis.length > 0
          ? Math.round(scoredKpis.reduce((sum, k) => sum + k.effective_pct, 0) / scoredKpis.length)
          : null;

      const brandRed = scoredKpis.filter((k) => k.effective_pct < 70);
      for (const rk of brandRed) {
        redKpis.push({
          brand_id: brand.id,
          brand_name: brand.name,
          kpi_name: rk.kpi_name,
          target_fmt: formatMetricValue(rk.target_value, rk.unitType, rk.kpi_name),
          actual_fmt:
            rk.actual_value === null ? 'Belum diisi' : formatMetricValue(rk.actual_value, rk.unitType, rk.kpi_name),
          pct: rk.pct,
          score: rk.effective_pct,
          scoringDirection: rk.scoringDirection,
        });
      }

      const gmvRow =
        kpiRes.kpis.find((k) => isPrimaryGmvKpi(k)) ||
        kpiRes.kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && k.unitType === 'CURRENCY') ||
        null;
      const gmvActual = gmvRow?.actual_value ?? 0;
      const gmvTarget = gmvRow?.target_value ?? 0;

      const brandLatestWr = weeklyReportsAll.find(
        (r) => r.brand_id === brand.id && r.week_label === effectiveWeek.week_label
      );
      const brandAllLatestActions = weeklyReportsAll
        .filter((r) => r.brand_id === brand.id)
        .flatMap((r) => normalizeActionItems(r.action_items));
      const openActionsCount = brandAllLatestActions.filter((a) => a.title.trim() && a.status !== 'done').length;
      const brandCarryCount = carryOverActions.filter((c) => c.brand_id === brand.id).length;

      const andon: 'GREEN' | 'YELLOW' | 'RED' =
        brandRed.length >= 2 || (avgScore !== null && avgScore < 65)
          ? 'RED'
          : brandRed.length >= 1 || (avgScore !== null && avgScore < 85)
            ? 'YELLOW'
            : 'GREEN';

      brandSummaries.push({
        brand_id: brand.id,
        brand_name: brand.name,
        gmv_actual: gmvActual,
        gmv_target: gmvTarget,
        gmv_actual_fmt: gmvRow ? formatMetricValue(gmvActual, gmvRow.unitType, gmvRow.kpi_name) : '—',
        gmv_target_fmt: gmvTarget > 0 && gmvRow ? formatMetricValue(gmvTarget, gmvRow.unitType, gmvRow.kpi_name) : '—',
        gmv_pct: gmvRow ? gmvRow.pct : 0,
        overall_score: avgScore,
        red_kpi_count: brandRed.length,
        open_action_count: openActionsCount,
        carry_over_count: brandCarryCount,
        has_weekly_report: Boolean(kpiRes.has_weekly_report),
        weekly_status: brandLatestWr?.status || 'belum_buat',
        andon,
      });
    })
  );

  brandSummaries.sort((a, b) => a.brand_name.localeCompare(b.brand_name));
  redKpis.sort((a, b) => a.score - b.score);

  return {
    week_label: effectiveWeek.week_label,
    week_start: effectiveWeek.week_start,
    week_end: effectiveWeek.week_end,
    generated_at_wib: wib.displayWib,
    brand_summaries: brandSummaries,
    red_kpis: redKpis,
    carry_over_actions: carryOverActions,
    pending_escalations: pendingEscalations,
  };
}

export async function getBrandsDueForWrmH1(dayOfWeek: number) {
  const brands = await prisma.brand.findMany({
    where: {
      status: 'active',
      name: { not: 'Holding' },
    },
    include: {
      users: {
        where: { is_active: true, role: { notIn: ['owner', 'admin'] } },
        select: { id: true, full_name: true, role: true, telegram_chat_id: true },
      },
    },
    orderBy: { name: 'asc' },
  });

  return brands.filter((b) => ((b.wrm_day + 6) % 7) === dayOfWeek);
}

export interface CreateNotificationInput {
  user_id?: string | null;
  brand_id?: string | null;
  target_role?: string | null;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  meta?: Record<string, unknown>;
}

export async function createInAppNotifications(entries: CreateNotificationInput[]) {
  if (entries.length === 0) return;
  try {
    await prisma.inAppNotification.createMany({
      data: entries.map((e) => ({
        user_id: e.user_id ?? null,
        brand_id: e.brand_id ?? null,
        target_role: e.target_role ?? null,
        type: e.type,
        title: e.title,
        message: e.message,
        link: e.link ?? null,
        meta: (e.meta || {}) as Prisma.InputJsonValue,
      })),
    });
  } catch (err) {
    console.warn('[opsAlerts] createInAppNotifications skipped:', err instanceof Error ? err.message : err);
  }
}
