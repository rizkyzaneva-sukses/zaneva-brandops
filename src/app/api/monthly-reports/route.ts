import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  createActionItem,
  getBusinessDateISO,
  isActionItemCarryOver,
  normalizeActionItems,
  validateActionItemTransition,
  type ActionItem,
  type ActionItemStatus,
  type CarryOverDisposition,
} from '@/lib/utils';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

const FINAL_STATUSES = ['submitted', 'reviewed'] as const;
const VALID_CARRY_OVER_ACTIONS = new Set<string>(['lanjut', 'tunda', 'batalkan', 'eskalasi_h1']);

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
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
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

  const existing = await prisma.monthlyReport.findUnique({
    where: { brand_id_month_year: { brand_id: data.brand_id, month_year: data.month_year } },
  });

  const status = data.status === 'submitted' ? 'submitted' : 'draft';

  if (existing?.status === 'reviewed' && session.user.role === 'brand_manager') {
    return NextResponse.json({
      error: 'Laporan bulan ini sudah di-review. Hubungi owner/admin untuk mengubah.',
    }, { status: 403 });
  }

  if (existing && FINAL_STATUSES.includes(existing.status as (typeof FINAL_STATUSES)[number]) && status === 'draft') {
    return NextResponse.json({
      error: 'Laporan bulan ini sudah disubmit. Gunakan Submit untuk update, bukan Simpan Draft, agar datanya tidak ter-reset.',
    }, { status: 400 });
  }

  const scorecard = Array.isArray(data.scorecard)
    ? data.scorecard
    : Array.isArray(existing?.scorecard)
      ? existing.scorecard
      : [];

  const existingActionItems = normalizeActionItems(existing?.action_items);
  const actionItems =
    data.action_items !== undefined
      ? normalizeActionItems(data.action_items, existingActionItems)
      : existingActionItems;
  const actionItemsJson = actionItems as unknown as Prisma.InputJsonValue;

  if (status === 'submitted') {
    if (scorecard.length === 0) {
      return NextResponse.json({ error: 'Submit gagal: aggregate scorecard dulu sebelum submit' }, { status: 400 });
    }
    const today = getBusinessDateISO();
    for (const item of actionItems) {
      if (!item.title.trim()) continue;
      const transitionCheck = validateActionItemTransition(item, today);
      if (!transitionCheck.valid) {
        return NextResponse.json({ error: transitionCheck.error }, { status: 400 });
      }
    }
  }

  const nextStatus = existing?.status === 'reviewed' && status === 'submitted' ? 'reviewed' : status;

  const report = await prisma.monthlyReport.upsert({
    where: { brand_id_month_year: { brand_id: data.brand_id, month_year: data.month_year } },
    update: {
      scorecard,
      keberhasilan: data.keberhasilan ?? existing?.keberhasilan,
      kegagalan: data.kegagalan ?? existing?.kegagalan,
      insight_kompetitor: data.insight_kompetitor ?? existing?.insight_kompetitor,
      rencana_strategis: data.rencana_strategis ?? existing?.rencana_strategis,
      action_items: actionItemsJson,
      meeting_notes: data.meeting_notes ?? existing?.meeting_notes,
      status: nextStatus,
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      ...(data.brand_name ? { brand_name: data.brand_name } : {}),
      ...(nextStatus === 'draft' ? { reviewed_by: null, reviewed_at: null } : {}),
    },
    create: {
      brand_id: data.brand_id,
      brand_name: data.brand_name || '',
      month_label: data.month_label || data.month_year,
      month_year: data.month_year,
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      scorecard,
      keberhasilan: data.keberhasilan,
      kegagalan: data.kegagalan,
      insight_kompetitor: data.insight_kompetitor,
      rencana_strategis: data.rencana_strategis,
      action_items: actionItemsJson,
      meeting_notes: data.meeting_notes ?? existing?.meeting_notes,
      status: nextStatus,
    },
  });

  return NextResponse.json(report);
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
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
    if (session.user.role === 'brand_manager' && existing.status === 'reviewed') {
      return NextResponse.json({ error: 'Laporan sudah di-review. Hubungi owner/admin untuk menambah action item.' }, { status: 403 });
    }
    const raw = data.add_action_item as {
      title?: string;
      owner?: string;
      owner_role?: string;
      due_date?: string;
      kpi_name?: string;
      source?: string;
      carry_over_action?: string;
      notes?: string;
    };
    const title = String(raw.title || '').trim();
    if (!title) return NextResponse.json({ error: 'Judul action wajib diisi' }, { status: 400 });

    const today = getBusinessDateISO();
    const dueStr = String(raw.due_date || '').trim();
    const itemSource = raw.source === 'team_proposal' ? 'team_proposal' : 'meeting_decision';
    const newItem = createActionItem({
      title,
      owner: String(raw.owner || '').trim(),
      owner_role: String(raw.owner_role || '').trim(),
      due_date: dueStr,
      initial_due_date: dueStr,
      kpi_name: String(raw.kpi_name || '').trim(),
      status: 'open',
      source: itemSource,
      approved_by: itemSource === 'meeting_decision' ? session.user.full_name : '',
      carry_over_action: VALID_CARRY_OVER_ACTIONS.has(String(raw.carry_over_action || ''))
        ? (String(raw.carry_over_action) as CarryOverDisposition)
        : '',
      notes: String(raw.notes || ''),
    });
    newItem.is_carry_over = isActionItemCarryOver(newItem, today);

    const check = validateActionItemTransition(newItem, today);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const currentItems = normalizeActionItems(existing.action_items);
    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { action_items: [...currentItems, newItem] as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Live toggle action status directly from MRM presentation deck
  if (data.update_action_status) {
    const payload = data.update_action_status as {
      action_id?: string;
      status?: ActionItemStatus;
      proof_url?: string;
      proof_name?: string;
      revised_due_date?: string;
      carry_over_action?: string;
      notes?: string;
    };
    const actionId = String(payload.action_id || '').trim();
    if (!actionId) return NextResponse.json({ error: 'action_id wajib diisi' }, { status: 400 });

    const currentItems = normalizeActionItems(existing.action_items);
    const targetItem = currentItems.find((it) => it.id === actionId);
    if (!targetItem) return NextResponse.json({ error: 'Action item tidak ditemukan' }, { status: 404 });

    let nextCarryOver: CarryOverDisposition | '' = targetItem.carry_over_action || '';
    if (payload.carry_over_action !== undefined) {
      const rawCarry = String(payload.carry_over_action || '').trim();
      if (rawCarry === '') {
        nextCarryOver = '';
      } else if (VALID_CARRY_OVER_ACTIONS.has(rawCarry)) {
        nextCarryOver = rawCarry as CarryOverDisposition;
      } else {
        return NextResponse.json({ error: 'Pilihan Langkah Lanjutan tidak valid' }, { status: 400 });
      }
    }

    const today = getBusinessDateISO();
    const lockedInitialDue = targetItem.initial_due_date || targetItem.due_date || '';
    const nextStatus: ActionItemStatus =
      payload.status !== undefined
        ? payload.status === 'done' || payload.status === 'blocked'
          ? payload.status
          : 'open'
        : targetItem.status;

    const updatedTarget: ActionItem = {
      ...targetItem,
      due_date: lockedInitialDue,
      initial_due_date: lockedInitialDue,
      revised_due_date:
        payload.revised_due_date !== undefined
          ? String(payload.revised_due_date || '').trim()
          : targetItem.revised_due_date || '',
      status: nextStatus,
      proof_url:
        payload.proof_url !== undefined ? String(payload.proof_url || '').trim() : targetItem.proof_url || '',
      proof_name:
        payload.proof_name !== undefined ? String(payload.proof_name || '').trim() : targetItem.proof_name || '',
      carry_over_action: nextCarryOver,
      notes: payload.notes !== undefined ? String(payload.notes || '') : targetItem.notes || '',
    };
    updatedTarget.is_carry_over = isActionItemCarryOver(updatedTarget, today);

    const check = validateActionItemTransition(updatedTarget, today);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const updatedItems = currentItems.map((it) => (it.id === actionId ? updatedTarget : it));
    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Approve / unapprove action item (owner/admin/brand_manager)
  if (data.approve_action_item) {
    const payload = data.approve_action_item as { action_id?: string; approved?: boolean };
    const actionId = String(payload.action_id || '').trim();
    if (!actionId) return NextResponse.json({ error: 'action_id wajib diisi' }, { status: 400 });

    const approved = payload.approved !== undefined ? Boolean(payload.approved) : true;
    const currentItems = normalizeActionItems(existing.action_items);
    const exists = currentItems.some((it) => it.id === actionId);
    if (!exists) return NextResponse.json({ error: 'Action item tidak ditemukan' }, { status: 404 });

    const updatedItems = currentItems.map((it) =>
      it.id === actionId ? { ...it, approved_by: approved ? session.user!.full_name : '' } : it
    );
    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Live update meeting notes from MRM presentation deck / workspace
  if (data.update_meeting_notes) {
    const payload =
      typeof data.update_meeting_notes === 'object' && data.update_meeting_notes !== null
        ? (data.update_meeting_notes as { meeting_notes?: unknown })
        : { meeting_notes: data.meeting_notes };

    const updated = await prisma.monthlyReport.update({
      where: { id: existing.id },
      data: { meeting_notes: String(payload.meeting_notes ?? '') },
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
