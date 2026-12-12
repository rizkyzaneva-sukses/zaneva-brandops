import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  createActionItem,
  evaluateMetricScore,
  hasNumericValue,
  normalizeActionItems,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  type ActionItemStatus,
} from '@/lib/utils';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

const FINAL_STATUSES = ['submitted', 'reviewed'] as const;

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const week_label = searchParams.get('week_label');
  const yearParam = searchParams.get('year');

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brand_id) where.brand_id = brand_id;
  } else {
    where.brand_id = session.user.brand_id;
  }
  if (week_label) where.week_label = week_label;
  if (yearParam && yearParam !== 'all' && /^\d{4}$/.test(yearParam)) {
    const y = parseInt(yearParam, 10);
    where.week_start = {
      gte: new Date(Date.UTC(y, 0, 1)),
      lte: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
    };
  }

  const reports = await prisma.weeklyReport.findMany({
    where,
    orderBy: { week_start: 'desc' },
  });

  return NextResponse.json(reports);
}

export async function DELETE(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const report = await prisma.weeklyReport.findUnique({ where: { id } });
  if (!report) return NextResponse.json({ error: 'Laporan tidak ditemukan' }, { status: 404 });

  if (session.user.role === 'brand_manager' && report.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya laporan brand sendiri yang bisa dihapus' }, { status: 403 });
  }

  if (session.user.role === 'brand_manager' && report.status !== 'draft') {
    return NextResponse.json({
      error: 'Laporan yang sudah disubmit/di-review tidak bisa dihapus. Hubungi owner/admin.',
    }, { status: 403 });
  }

  const reportYear = extractYearFromDate(report.week_start);
  if (await isYearArchived(reportYear)) {
    return NextResponse.json({
      error: `Tahun ${reportYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah.`,
    }, { status: 423 });
  }

  await prisma.weeklyReport.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const data = await req.json();

  if (!data.brand_id || !data.week_label) {
    return NextResponse.json({ error: 'brand_id dan week_label wajib' }, { status: 400 });
  }

  if (session.user.role === 'brand_manager' && data.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya brand sendiri yang bisa disimpan' }, { status: 403 });
  }

  const status = data.status === 'submitted' ? 'submitted' : 'draft';
  let kpis = Array.isArray(data.kpis) ? data.kpis : [];
  const actionItems = normalizeActionItems(data.action_items);
  const actionItemsJson = actionItems as unknown as Prisma.InputJsonValue;

  const existing = await prisma.weeklyReport.findUnique({
    where: { brand_id_week_label: { brand_id: data.brand_id, week_label: data.week_label } },
  });

  const targetYear = extractYearFromDate(data.week_start || existing?.week_start);
  if (await isYearArchived(targetYear)) {
    return NextResponse.json({
      error: `Tahun ${targetYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
    }, { status: 423 });
  }

  if (existing?.status === 'reviewed' && session.user.role === 'brand_manager') {
    return NextResponse.json({
      error: 'Laporan minggu ini sudah di-review. Hubungi owner/admin untuk mengubah.',
    }, { status: 403 });
  }

  if (existing && FINAL_STATUSES.includes(existing.status as typeof FINAL_STATUSES[number]) && status === 'draft') {
    return NextResponse.json({
      error: 'Laporan minggu ini sudah disubmit. Gunakan Submit untuk update, bukan Simpan Draft, agar datanya tidak ter-reset.',
    }, { status: 400 });
  }

  const existingKpis = Array.isArray(existing?.kpis) ? existing.kpis : [];
  if (kpis.length === 0 && existingKpis.length > 0) {
    kpis = existingKpis;
  }

  if (!existing && (!data.week_start || !data.week_end)) {
    return NextResponse.json({ error: 'week_start dan week_end wajib' }, { status: 400 });
  }

  if (status === 'submitted') {
    if (kpis.length === 0) {
      return NextResponse.json({ error: 'Submit gagal: load KPI dulu sebelum submit' }, { status: 400 });
    }
    if (!data.week_start || !data.week_end) {
      return NextResponse.json({ error: 'week_start dan week_end wajib' }, { status: 400 });
    }

    const allKpiItems = await prisma.kpiItem.findMany({
      select: {
        id: true,
        name: true,
        metricCategory: true,
        scoringDirection: true,
        higher_is_better: true,
      },
    });
    const metaById = new Map(allKpiItems.map((item) => [item.id, item]));
    const metaByName = new Map(allKpiItems.map((item) => [item.name.toLowerCase(), item]));

    // Quality gate: any behind KPI (scored < 70) requires root cause + action items
    const behind = kpis.filter(
      (k: {
        kpi_item_id?: string;
        kpi_name?: string;
        actual?: unknown;
        target?: unknown;
        higher_is_better?: boolean;
        metricCategory?: string;
        scoringDirection?: string;
      }) => {
        const meta =
          (k.kpi_item_id ? metaById.get(k.kpi_item_id) : undefined) ||
          (k.kpi_name ? metaByName.get(String(k.kpi_name).toLowerCase()) : undefined);

        const metricCategory = resolveMetricCategory(
          k.metricCategory || meta?.metricCategory,
          k.kpi_name || meta?.name
        );
        if (metricCategory === 'INFO_ONLY' || metricCategory === 'DAILY_ACTIVITY' || metricCategory === 'PROJECT') {
          return false;
        }

        const higherIsBetter =
          k.higher_is_better !== undefined
            ? k.higher_is_better !== false
            : meta
              ? meta.higher_is_better !== false
              : true;

        const scoringDirection = resolveScoringDirection(
          k.scoringDirection || meta?.scoringDirection,
          higherIsBetter,
          metricCategory
        );
        if (scoringDirection === 'NO_SCORE') {
          return false;
        }

        const target = parseNum(k.target);
        if (target <= 0) {
          return false;
        }

        const actual = hasNumericValue(k.actual) ? parseNum(k.actual) : null;
        const evalRes = evaluateMetricScore({
          actual,
          target,
          metricCategory,
          scoringDirection,
        });

        return evalRes.kind === 'scored' && evalRes.score !== null && evalRes.score < 70;
      }
    );

    if (behind.length > 0) {
      if (!String(data.root_cause || '').trim()) {
        return NextResponse.json({
          error: `Submit gagal: ada ${behind.length} KPI di bawah 70%. Isi Root Cause wajib.`,
        }, { status: 400 });
      }
      const validActions = actionItems.filter((a) => a.title.trim() && a.owner.trim());
      if (validActions.length === 0) {
        return NextResponse.json({
          error: 'Submit gagal: minimal 1 Action Item (judul + PIC) karena ada KPI behind.',
        }, { status: 400 });
      }
    }
  }

  const nextStatus = existing?.status === 'reviewed' && status === 'submitted' ? 'reviewed' : status;

  const report = await prisma.weeklyReport.upsert({
    where: { brand_id_week_label: { brand_id: data.brand_id, week_label: data.week_label } },
    update: {
      kpis,
      highlights: data.highlights ?? existing?.highlights,
      lowlights: data.lowlights ?? existing?.lowlights,
      root_cause: data.root_cause ?? existing?.root_cause,
      action_plan: data.action_plan ?? existing?.action_plan,
      eskalasi: data.eskalasi ?? existing?.eskalasi,
      action_items: actionItemsJson,
      status: nextStatus,
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      ...(data.brand_name ? { brand_name: data.brand_name } : {}),
      ...(nextStatus === 'draft' ? { reviewed_by: null, reviewed_at: null } : {}),
      ...(data.week_start ? { week_start: new Date(data.week_start + 'T00:00:00.000Z') } : {}),
      ...(data.week_end ? { week_end: new Date(data.week_end + 'T23:59:59.999Z') } : {}),
    },
    create: {
      brand_id: data.brand_id,
      brand_name: data.brand_name || existing?.brand_name || '',
      week_label: data.week_label,
      week_start: new Date(data.week_start + 'T00:00:00.000Z'),
      week_end: new Date(data.week_end + 'T23:59:59.999Z'),
      submitted_by: session.user.full_name,
      submitted_by_role: session.user.role,
      kpis,
      highlights: data.highlights,
      lowlights: data.lowlights,
      root_cause: data.root_cause,
      action_plan: data.action_plan,
      eskalasi: data.eskalasi,
      action_items: actionItemsJson,
      status,
    },
  });

  return NextResponse.json(report);
}

/** Owner/admin mark weekly report as reviewed/needs_revision, or add/update meeting action items live */
export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  if (!data.id) return NextResponse.json({ error: 'id wajib' }, { status: 400 });

  const existing = await prisma.weeklyReport.findUnique({ where: { id: data.id } });
  if (!existing) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });

  const patchYear = extractYearFromDate(existing.week_start);
  if (await isYearArchived(patchYear)) {
    return NextResponse.json({
      error: `Tahun ${patchYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
    }, { status: 423 });
  }

  if (session.user.role === 'brand_manager' && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya laporan brand sendiri yang dapat diubah' }, { status: 403 });
  }

  // Live add meeting action item directly from presentation deck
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
    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { action_items: [...currentItems, newItem] as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Live toggle action status directly from presentation deck
  if (data.update_action_status) {
    const { action_id, status } = data.update_action_status as { action_id?: string; status?: ActionItemStatus };
    const nextSt: ActionItemStatus = status === 'done' || status === 'blocked' ? status : 'open';
    const currentItems = normalizeActionItems(existing.action_items);
    const updatedItems = currentItems.map((it) => (it.id === action_id ? { ...it, status: nextSt } : it));
    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Owner/admin formal review flow
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (existing.status === 'draft') {
    return NextResponse.json({ error: 'Hanya report submitted/needs_revision yang bisa di-review' }, { status: 400 });
  }

  const nextStatus =
    data.status === 'submitted'
      ? 'submitted'
      : data.status === 'needs_revision'
        ? 'needs_revision'
        : 'reviewed';

  const reviewNotes = typeof data.review_notes === 'string' ? data.review_notes.trim() || null : existing.review_notes;

  const report = await prisma.weeklyReport.update({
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
