import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  getBusinessDateISO,
  normalizeActionItems,
  type ActionItemSource,
  type ActionItemStatus,
} from '@/lib/utils';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const statusFilter = searchParams.get('status');

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brand_id) where.brand_id = brand_id;
  } else {
    where.brand_id = session.user.brand_id;
  }

  const [weeklyReports, monthlyReports] = await Promise.all([
    prisma.weeklyReport.findMany({ where, orderBy: { week_start: 'desc' }, take: 150 }),
    prisma.monthlyReport.findMany({ where, orderBy: { month_year: 'desc' }, take: 60 }),
  ]);

  const today = getBusinessDateISO();
  const items: {
    id: string;
    report_id: string;
    report_type: 'weekly' | 'monthly';
    brand_id: string;
    brand_name: string;
    week_label: string;
    week_start: string;
    report_status: string;
    title: string;
    owner: string;
    due_date: string;
    status: ActionItemStatus;
    source: ActionItemSource;
    kpi_name: string;
    notes: string;
    is_overdue: boolean;
  }[] = [];

  for (const r of weeklyReports) {
    const normalized = normalizeActionItems(r.action_items);
    for (const a of normalized) {
      if (!a.title.trim()) continue;
      if (statusFilter && a.status !== statusFilter) continue;
      const isOverdue = a.status !== 'done' && Boolean(a.due_date) && a.due_date < today;
      items.push({
        id: a.id,
        report_id: r.id,
        report_type: 'weekly',
        brand_id: r.brand_id,
        brand_name: r.brand_name,
        week_label: r.week_label,
        week_start: r.week_start.toISOString().substring(0, 10),
        report_status: r.status,
        title: a.title,
        owner: a.owner,
        due_date: a.due_date,
        status: a.status,
        source: a.source === 'meeting_decision' ? 'meeting_decision' : 'team_proposal',
        kpi_name: a.kpi_name || '',
        notes: a.notes || '',
        is_overdue: isOverdue,
      });
    }
  }

  for (const r of monthlyReports) {
    const normalized = normalizeActionItems(r.action_items);
    for (const a of normalized) {
      if (!a.title.trim()) continue;
      if (statusFilter && a.status !== statusFilter) continue;
      const isOverdue = a.status !== 'done' && Boolean(a.due_date) && a.due_date < today;
      items.push({
        id: a.id,
        report_id: r.id,
        report_type: 'monthly',
        brand_id: r.brand_id,
        brand_name: r.brand_name,
        week_label: r.month_label,
        week_start: `${r.month_year}-01`,
        report_status: r.status,
        title: a.title,
        owner: a.owner,
        due_date: a.due_date,
        status: a.status,
        source: a.source === 'meeting_decision' ? 'meeting_decision' : 'team_proposal',
        kpi_name: a.kpi_name || '',
        notes: a.notes || '',
        is_overdue: isOverdue,
      });
    }
  }

  const rank = (x: (typeof items)[number]) => {
    if (x.status === 'blocked') return 0;
    if (x.status === 'open' && x.is_overdue) return 1;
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
    summary: {
      total: items.length,
      open: items.filter((i) => i.status === 'open').length,
      blocked: items.filter((i) => i.status === 'blocked').length,
      overdue: items.filter((i) => i.is_overdue).length,
      done: items.filter((i) => i.status === 'done').length,
    },
    items,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json();
  const report_id = String(body.report_id || '');
  const report_type = body.report_type === 'monthly' ? 'monthly' : 'weekly';
  const action_id = String(body.action_id || '');
  const nextStatus: ActionItemStatus = body.status === 'done' || body.status === 'blocked' ? body.status : 'open';
  const notes = typeof body.notes === 'string' ? body.notes : undefined;

  if (!report_id || !action_id) {
    return NextResponse.json({ error: 'report_id dan action_id wajib' }, { status: 400 });
  }

  if (report_type === 'monthly') {
    const report = await prisma.monthlyReport.findUnique({ where: { id: report_id } });
    if (!report) return NextResponse.json({ error: 'Monthly Report tidak ditemukan' }, { status: 404 });
    if (session.user.role === 'brand_manager' && report.brand_id !== session.user.brand_id) {
      return NextResponse.json({ error: 'Hanya action brand sendiri yang dapat diubah' }, { status: 403 });
    }
    const currentItems = normalizeActionItems(report.action_items);
    let found = false;
    const updatedItems = currentItems.map((item) => {
      if (item.id !== action_id) return item;
      found = true;
      return { ...item, status: nextStatus, ...(notes !== undefined ? { notes } : {}) };
    });
    if (!found) return NextResponse.json({ error: 'Action item tidak ditemukan' }, { status: 404 });
    await prisma.monthlyReport.update({
      where: { id: report.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json({ ok: true });
  }

  const report = await prisma.weeklyReport.findUnique({ where: { id: report_id } });
  if (!report) return NextResponse.json({ error: 'Weekly Report tidak ditemukan' }, { status: 404 });

  if (session.user.role === 'brand_manager' && report.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya action brand sendiri yang dapat diubah' }, { status: 403 });
  }

  const currentItems = normalizeActionItems(report.action_items);
  let found = false;
  const updatedItems = currentItems.map((item) => {
    if (item.id !== action_id) return item;
    found = true;
    return {
      ...item,
      status: nextStatus,
      ...(notes !== undefined ? { notes } : {}),
    };
  });

  if (!found) {
    return NextResponse.json({ error: 'Action item tidak ditemukan' }, { status: 404 });
  }

  await prisma.weeklyReport.update({
    where: { id: report.id },
    data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
  });

  return NextResponse.json({ ok: true });
}
