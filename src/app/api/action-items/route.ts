import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { createInAppNotifications } from '@/lib/opsAlerts';
import {
  getBusinessDateISO,
  getEffectiveDueDate,
  isActionItemCarryOver,
  normalizeActionItems,
  validateActionItemTransition,
  type ActionItem,
  type ActionItemSource,
  type ActionItemStatus,
  type CarryOverDisposition,
  type RootCauseTag,
} from '@/lib/utils';
import { extractYearFromDate, getArchivedYearSet, isYearArchived } from '@/lib/yearArchive';

const ALL_AUTHENTICATED_ROLES = [
  'owner',
  'admin',
  'brand_manager',
  'creative',
  'public_relation',
  'admin_marketplace',
  'rnd',
] as const;
const MANAGER_ROLES = ['owner', 'admin', 'brand_manager'] as const;
const VALID_CARRY_OVER_ACTIONS = new Set<string>(['lanjut', 'tunda', 'batalkan', 'eskalasi_h1']);

interface ActionTrackerRow {
  id: string;
  report_id: string;
  report_type: 'weekly' | 'monthly';
  report_year: number;
  is_carryover: boolean;
  is_carry_over: boolean;
  is_archived_year: boolean;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start: string;
  report_status: string;
  title: string;
  owner: string;
  owner_role: string;
  due_date: string;
  initial_due_date: string;
  revised_due_date: string;
  effective_due_date: string;
  status: ActionItemStatus;
  source: ActionItemSource;
  approved_by: string;
  kpi_name: string;
  root_cause_tag: RootCauseTag | '';
  proof_url: string;
  proof_name: string;
  carry_over_action: CarryOverDisposition | '';
  notes: string;
  is_overdue: boolean;
}

function buildActionTrackerRows(params: {
  reportId: string;
  reportType: 'weekly' | 'monthly';
  reportYear: number;
  brandId: string;
  brandName: string;
  periodLabel: string;
  periodStart: string;
  reportStatus: string;
  rawActionItems: unknown;
  selectedYear: number | null;
  includeCarryover: boolean;
  statusFilter: string | null;
  archivedYears: Set<number>;
  today: string;
}): ActionTrackerRow[] {
  const {
    reportId,
    reportType,
    reportYear,
    brandId,
    brandName,
    periodLabel,
    periodStart,
    reportStatus,
    rawActionItems,
    selectedYear,
    includeCarryover,
    statusFilter,
    archivedYears,
    today,
  } = params;

  const isYearCarryover = selectedYear !== null && reportYear < selectedYear;
  const normalized = normalizeActionItems(rawActionItems);
  const out: ActionTrackerRow[] = [];

  for (const a of normalized) {
    if (!a.title.trim()) continue;
    if (isYearCarryover && (!includeCarryover || a.status === 'done')) continue;
    if (statusFilter && a.status !== statusFilter) continue;

    const initialDueDate = a.initial_due_date || a.due_date || '';
    const revisedDueDate = a.revised_due_date || '';
    const effectiveDueDate = getEffectiveDueDate(a);
    const isItemCarryOver = isActionItemCarryOver(a, today);
    const isOverdue = a.status !== 'done' && Boolean(effectiveDueDate) && effectiveDueDate < today;

    out.push({
      id: a.id,
      report_id: reportId,
      report_type: reportType,
      report_year: reportYear,
      is_carryover: isYearCarryover,
      is_carry_over: isItemCarryOver,
      is_archived_year: archivedYears.has(reportYear),
      brand_id: brandId,
      brand_name: brandName,
      week_label: periodLabel,
      week_start: periodStart,
      report_status: reportStatus,
      title: a.title,
      owner: a.owner,
      owner_role: a.owner_role || '',
      due_date: a.due_date || initialDueDate,
      initial_due_date: initialDueDate,
      revised_due_date: revisedDueDate,
      effective_due_date: effectiveDueDate,
      status: a.status,
      source: a.source === 'meeting_decision' ? 'meeting_decision' : 'team_proposal',
      approved_by: a.approved_by || '',
      kpi_name: a.kpi_name || '',
      root_cause_tag: a.root_cause_tag || '',
      proof_url: a.proof_url || '',
      proof_name: a.proof_name || '',
      carry_over_action: a.carry_over_action || '',
      notes: a.notes || '',
      is_overdue: isOverdue,
    });
  }

  return out;
}

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role as (typeof ALL_AUTHENTICATED_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const statusFilter = searchParams.get('status');
  const yearParam = searchParams.get('year');
  const includeCarryover = searchParams.get('include_carryover') !== '0';
  const selectedYear = yearParam && yearParam !== 'all' && /^\d{4}$/.test(yearParam) ? parseInt(yearParam, 10) : null;
  const today = getBusinessDateISO();

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brand_id) where.brand_id = brand_id;
  } else {
    if (!session.user.brand_id) {
      return NextResponse.json({
        today,
        selected_year: selectedYear,
        archived_years: [],
        summary: { total: 0, open: 0, blocked: 0, overdue: 0, done: 0, carryover: 0 },
        items: [],
      });
    }
    where.brand_id = session.user.brand_id;
  }

  const weeklyWhere: Record<string, unknown> = { ...where };
  const monthlyWhere: Record<string, unknown> = { ...where };
  if (selectedYear !== null) {
    if (includeCarryover) {
      weeklyWhere.week_start = { lte: new Date(Date.UTC(selectedYear, 11, 31, 23, 59, 59, 999)) };
    } else {
      weeklyWhere.week_start = {
        gte: new Date(Date.UTC(selectedYear, 0, 1)),
        lte: new Date(Date.UTC(selectedYear, 11, 31, 23, 59, 59, 999)),
      };
      monthlyWhere.month_year = { startsWith: `${selectedYear}-` };
    }
  }

  const [weeklyReports, monthlyReports, archivedYears] = await Promise.all([
    prisma.weeklyReport.findMany({ where: weeklyWhere, orderBy: { week_start: 'desc' }, take: 250 }),
    prisma.monthlyReport.findMany({ where: monthlyWhere, orderBy: { month_year: 'desc' }, take: 100 }),
    getArchivedYearSet(),
  ]);

  const items: ActionTrackerRow[] = [];

  for (const r of weeklyReports) {
    const rYear = extractYearFromDate(r.week_start) || new Date().getFullYear();
    if (selectedYear !== null && rYear > selectedYear) continue;
    items.push(
      ...buildActionTrackerRows({
        reportId: r.id,
        reportType: 'weekly',
        reportYear: rYear,
        brandId: r.brand_id,
        brandName: r.brand_name,
        periodLabel: r.week_label,
        periodStart: r.week_start.toISOString().substring(0, 10),
        reportStatus: r.status,
        rawActionItems: r.action_items,
        selectedYear,
        includeCarryover,
        statusFilter,
        archivedYears,
        today,
      })
    );
  }

  for (const r of monthlyReports) {
    const rYear = extractYearFromDate(r.month_year) || new Date().getFullYear();
    if (selectedYear !== null && rYear > selectedYear) continue;
    items.push(
      ...buildActionTrackerRows({
        reportId: r.id,
        reportType: 'monthly',
        reportYear: rYear,
        brandId: r.brand_id,
        brandName: r.brand_name,
        periodLabel: r.month_label,
        periodStart: `${r.month_year}-01`,
        reportStatus: r.status,
        rawActionItems: r.action_items,
        selectedYear,
        includeCarryover,
        statusFilter,
        archivedYears,
        today,
      })
    );
  }

  const rank = (x: ActionTrackerRow) => {
    if (x.status === 'blocked') return 0;
    if (x.status === 'open' && (x.is_overdue || x.is_carry_over)) return 1;
    if (x.status === 'open') return 2;
    return 3;
  };
  items.sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return (b.week_start || '').localeCompare(a.week_start || '');
  });

  return NextResponse.json({
    today,
    selected_year: selectedYear,
    archived_years: Array.from(archivedYears),
    summary: {
      total: items.length,
      open: items.filter((i) => i.status === 'open').length,
      blocked: items.filter((i) => i.status === 'blocked').length,
      overdue: items.filter((i) => i.is_overdue).length,
      done: items.filter((i) => i.status === 'done').length,
      carryover: items.filter((i) => i.is_carry_over || i.is_carryover).length,
    },
    items,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role as (typeof ALL_AUTHENTICATED_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const report_id = String(body.report_id || '');
  const report_type = body.report_type === 'monthly' ? 'monthly' : 'weekly';
  const action_id = String(body.action_id || '');

  if (!report_id || !action_id) {
    return NextResponse.json({ error: 'report_id dan action_id wajib' }, { status: 400 });
  }

  if (body.approve !== undefined && !MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
    return NextResponse.json(
      { error: 'Hanya Owner, Admin, atau Brand Manager yang dapat menyetujui action item.' },
      { status: 403 }
    );
  }

  const isOwnerOrAdmin = ['owner', 'admin'].includes(session.user.role);
  const report =
    report_type === 'monthly'
      ? await prisma.monthlyReport.findUnique({ where: { id: report_id } })
      : await prisma.weeklyReport.findUnique({ where: { id: report_id } });

  if (!report) {
    return NextResponse.json(
      { error: report_type === 'monthly' ? 'Monthly Report tidak ditemukan' : 'Weekly Report tidak ditemukan' },
      { status: 404 }
    );
  }

  if (!isOwnerOrAdmin && (!session.user.brand_id || report.brand_id !== session.user.brand_id)) {
    return NextResponse.json({ error: 'Hanya action brand sendiri yang dapat diubah' }, { status: 403 });
  }

  const rYear =
    report_type === 'monthly'
      ? extractYearFromDate((report as { month_year: string }).month_year)
      : extractYearFromDate((report as { week_start: Date }).week_start);

  if (await isYearArchived(rYear)) {
    return NextResponse.json(
      {
        error: `Tahun ${rYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah.`,
      },
      { status: 423 }
    );
  }

  const currentItems = normalizeActionItems(report.action_items);
  const existingItem = currentItems.find((item) => item.id === action_id);
  if (!existingItem) {
    return NextResponse.json({ error: 'Action item tidak ditemukan' }, { status: 404 });
  }

  let nextCarryOverAction: CarryOverDisposition | '' = existingItem.carry_over_action || '';
  if (body.carry_over_action !== undefined) {
    const rawCarry = String(body.carry_over_action || '').trim();
    if (rawCarry === '') {
      nextCarryOverAction = '';
    } else if (VALID_CARRY_OVER_ACTIONS.has(rawCarry)) {
      nextCarryOverAction = rawCarry as CarryOverDisposition;
    } else {
      return NextResponse.json({ error: 'Pilihan Langkah Lanjutan tidak valid' }, { status: 400 });
    }
  }

  const today = getBusinessDateISO();
  const lockedInitialDue = existingItem.initial_due_date || existingItem.due_date || '';
  const nextStatus: ActionItemStatus =
    body.status !== undefined
      ? body.status === 'done' || body.status === 'blocked'
        ? body.status
        : 'open'
      : existingItem.status;

  const updatedItem: ActionItem = {
    ...existingItem,
    due_date: lockedInitialDue,
    initial_due_date: lockedInitialDue,
    revised_due_date:
      body.revised_due_date !== undefined
        ? String(body.revised_due_date || '').trim()
        : existingItem.revised_due_date || '',
    status: nextStatus,
    proof_url: body.proof_url !== undefined ? String(body.proof_url || '').trim() : existingItem.proof_url || '',
    proof_name: body.proof_name !== undefined ? String(body.proof_name || '').trim() : existingItem.proof_name || '',
    carry_over_action: nextCarryOverAction,
    notes: typeof body.notes === 'string' ? body.notes : existingItem.notes || '',
    approved_by:
      body.approve !== undefined
        ? body.approve
          ? session.user.full_name
          : ''
        : existingItem.approved_by || '',
  };
  updatedItem.is_carry_over = isActionItemCarryOver(updatedItem, today);

  const transitionCheck = validateActionItemTransition(updatedItem, today);
  if (!transitionCheck.valid) {
    return NextResponse.json({ error: transitionCheck.error }, { status: 400 });
  }

  const updatedItems = currentItems.map((item) => (item.id === action_id ? updatedItem : item));

  if (report_type === 'monthly') {
    await prisma.monthlyReport.update({
      where: { id: report.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.weeklyReport.update({
      where: { id: report.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
  }

  if (updatedItem.carry_over_action === 'eskalasi_h1' && updatedItem.status !== 'done') {
    const periodLabel =
      report_type === 'monthly'
        ? (report as { month_label: string }).month_label
        : (report as { week_label: string }).week_label;
    await createInAppNotifications([
      {
        brand_id: report.brand_id,
        target_role: 'owner',
        type: 'action_eskalasi_h1',
        title: `Eskalasi H+1 — ${report.brand_name}`,
        message: `Action "${updatedItem.title}" (PIC: ${updatedItem.owner || '—'}) pada ${periodLabel} dieskalasi H+1 oleh ${session.user.full_name}.`,
        link: '/action-tracker',
        meta: { report_id: report.id, report_type, action_id: updatedItem.id },
      },
    ]);
  }

  return NextResponse.json({ ok: true, item: updatedItem });
}
