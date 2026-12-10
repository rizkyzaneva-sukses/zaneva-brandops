import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { createActionItem, normalizeActionItems, type ActionItemStatus } from '@/lib/utils';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const month_year = searchParams.get('month_year');
  const yearParam = searchParams.get('year');

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brand_id) where.brand_id = brand_id;
  } else {
    where.brand_id = session.user.brand_id;
  }
  if (month_year) {
    where.month_year = month_year;
  } else if (yearParam && yearParam !== 'all' && /^\d{4}$/.test(yearParam)) {
    where.month_year = { startsWith: `${yearParam}-` };
  }

  const reports = await prisma.monthlyReport.findMany({ where, orderBy: { month_year: 'desc' } });
  return NextResponse.json(reports);
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();

  if (!data.brand_id || !data.month_year) {
    return NextResponse.json({ error: 'brand_id dan month_year wajib' }, { status: 400 });
  }

  if (session.user.role === 'brand_manager' && data.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya brand sendiri yang bisa disimpan' }, { status: 403 });
  }

  const targetYear = extractYearFromDate(data.month_year);
  if (await isYearArchived(targetYear)) {
    return NextResponse.json({
      error: `Tahun ${targetYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
    }, { status: 423 });
  }

  const status = data.status || 'draft';
  const scorecard = Array.isArray(data.scorecard) ? data.scorecard : [];
  const actionItems = normalizeActionItems(data.action_items);
  const actionItemsJson = actionItems as unknown as Prisma.InputJsonValue;

  if (status === 'submitted' && scorecard.length === 0) {
    return NextResponse.json({ error: 'Submit gagal: aggregate scorecard dulu sebelum submit' }, { status: 400 });
  }

  const report = await prisma.monthlyReport.upsert({
    where: { brand_id_month_year: { brand_id: data.brand_id, month_year: data.month_year } },
    update: {
      scorecard,
      keberhasilan: data.keberhasilan,
      kegagalan: data.kegagalan,
      insight_kompetitor: data.insight_kompetitor,
      rencana_strategis: data.rencana_strategis,
      action_items: actionItemsJson,
      status,
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      ...(status === 'submitted' || status === 'draft' ? { reviewed_by: null, reviewed_at: null } : {}),
    },
    create: {
      brand_id: data.brand_id,
      brand_name: data.brand_name,
      month_label: data.month_label,
      month_year: data.month_year,
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      scorecard,
      keberhasilan: data.keberhasilan,
      kegagalan: data.kegagalan,
      insight_kompetitor: data.insight_kompetitor,
      rencana_strategis: data.rencana_strategis,
      action_items: actionItemsJson,
      status,
    },
  });

  return NextResponse.json(report);
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  if (!data.id) return NextResponse.json({ error: 'id wajib' }, { status: 400 });

  const existing = await prisma.monthlyReport.findUnique({ where: { id: data.id } });
  if (!existing) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });

  const patchYear = extractYearFromDate(existing.month_year);
  if (await isYearArchived(patchYear)) {
    return NextResponse.json({
      error: `Tahun ${patchYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
    }, { status: 423 });
  }

  if (session.user.role === 'brand_manager' && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya laporan brand sendiri yang dapat diubah' }, { status: 403 });
  }

  // Live add meeting action item directly from MRM presentation deck
  if (data.add_action_item) {
    const raw = data.add_action_item as { title?: string; owner?: string; due_date?: string; kpi_name?: string; source?: string };
    const title = String(raw.title || '').trim();
    if (!title) return NextResponse.json({ error: 'Judul action wajib diisi' }, { status: 400 });

    const currentItems = normalizeActionItems(existing.action_items);
    const newItem = createActionItem({
      title,
      owner: String(raw.owner || '').trim(),
      due_date: String(raw.due_date || '').trim(),
      kpi_name: String(raw.kpi_name || '').trim(),
      status: 'open',
      source: raw.source === 'team_proposal' ? 'team_proposal' : 'meeting_decision',
    });
    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { action_items: [...currentItems, newItem] as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Live toggle action status directly from MRM presentation deck
  if (data.update_action_status) {
    const { action_id, status } = data.update_action_status as { action_id?: string; status?: ActionItemStatus };
    const nextSt: ActionItemStatus = status === 'done' || status === 'blocked' ? status : 'open';
    const currentItems = normalizeActionItems(existing.action_items);
    const updatedItems = currentItems.map((it) => (it.id === action_id ? { ...it, status: nextSt } : it));
    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (existing.status === 'draft') {
    return NextResponse.json({ error: 'Hanya report submitted yang bisa di-review' }, { status: 400 });
  }

  const nextStatus =
    data.status === 'submitted'
      ? 'submitted'
      : data.status === 'needs_revision'
        ? 'needs_revision'
        : 'reviewed';

  const reviewNotes = typeof data.review_notes === 'string' ? data.review_notes.trim() || null : existing.review_notes;

  const report = await prisma.monthlyReport.update({
    where: { id: data.id },
    data:
      nextStatus === 'reviewed'
        ? { status: 'reviewed', reviewed_by: session.user.full_name, reviewed_at: new Date(), review_notes: reviewNotes }
        : nextStatus === 'needs_revision'
          ? { status: 'needs_revision', reviewed_by: session.user.full_name, reviewed_at: new Date(), review_notes: reviewNotes }
          : { status: 'submitted', reviewed_by: null, reviewed_at: null, review_notes: reviewNotes },
  });

  return NextResponse.json(report);
}
