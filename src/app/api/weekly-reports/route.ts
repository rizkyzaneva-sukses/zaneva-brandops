import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { createInAppNotifications } from '@/lib/opsAlerts';
import {
  createActionItem,
  evaluateMetricScore,
  getBusinessDateISO,
  hasNumericValue,
  isActionItemCarryOver,
  normalizeActionItems,
  normalizeDivisionContributions,
  normalizeRootCauseItems,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  validateActionItemTransition,
  type ActionItem,
  type ActionItemStatus,
  type CarryOverDisposition,
  type DivisionContribution,
  type RootCauseTag,
} from '@/lib/utils';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

const FINAL_STATUSES = ['submitted', 'reviewed'] as const;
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

async function emitActionEscalationNotifications(
  report: { id: string; brand_id: string; brand_name: string; week_label: string },
  items: ActionItem[],
  actorName?: string
) {
  const escalated = items.filter(
    (a) => a.title.trim() && a.carry_over_action === 'eskalasi_h1' && a.status !== 'done'
  );
  if (escalated.length === 0) return;
  await createInAppNotifications(
    escalated.map((item) => ({
      brand_id: report.brand_id,
      target_role: 'owner',
      type: 'action_eskalasi_h1',
      title: `Eskalasi H+1 — ${report.brand_name || 'Brand'}`,
      message: `Action "${item.title}" (PIC: ${item.owner || '—'}) dieskalasi H+1 pada ${report.week_label}${actorName ? ` oleh ${actorName}` : ''}.`,
      link: '/action-tracker',
      meta: { report_id: report.id, action_id: item.id, week_label: report.week_label },
    }))
  );
}

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const week_label = searchParams.get('week_label');
  const yearParam = searchParams.get('year');

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brand_id) where.brand_id = brand_id;
  } else {
    if (!session.user.brand_id) {
      return NextResponse.json([]);
    }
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
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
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
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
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

  const existing = await prisma.weeklyReport.findUnique({
    where: { brand_id_week_label: { brand_id: data.brand_id, week_label: data.week_label } },
  });

  const existingActionItems = normalizeActionItems(existing?.action_items);
  const actionItems =
    data.action_items !== undefined
      ? normalizeActionItems(data.action_items, existingActionItems)
      : existingActionItems;
  const actionItemsJson = actionItems as unknown as Prisma.InputJsonValue;

  const rootCauseItems =
    data.root_cause_items !== undefined
      ? normalizeRootCauseItems(data.root_cause_items)
      : normalizeRootCauseItems(existing?.root_cause_items);
  const rootCauseItemsJson = rootCauseItems as unknown as Prisma.InputJsonValue;

  const divisionContributions =
    data.division_contributions !== undefined
      ? normalizeDivisionContributions(data.division_contributions)
      : normalizeDivisionContributions(existing?.division_contributions);
  const divisionContributionsJson = divisionContributions as unknown as Prisma.InputJsonValue;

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

    const today = getBusinessDateISO();
    for (const item of actionItems) {
      if (!item.title.trim()) continue;
      const transitionCheck = validateActionItemTransition(item, today);
      if (!transitionCheck.valid) {
        return NextResponse.json({ error: transitionCheck.error }, { status: 400 });
      }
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
      const effectiveRootCauseText = String(data.root_cause ?? existing?.root_cause ?? '').trim();
      const hasRootCause = Boolean(effectiveRootCauseText) || rootCauseItems.length > 0;
      if (!hasRootCause) {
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
      root_cause_items: rootCauseItemsJson,
      division_contributions: divisionContributionsJson,
      action_plan: data.action_plan ?? existing?.action_plan,
      eskalasi: data.eskalasi ?? existing?.eskalasi,
      action_items: actionItemsJson,
      meeting_notes: data.meeting_notes ?? existing?.meeting_notes,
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
      root_cause_items: rootCauseItemsJson,
      division_contributions: divisionContributionsJson,
      action_plan: data.action_plan,
      eskalasi: data.eskalasi,
      action_items: actionItemsJson,
      meeting_notes: data.meeting_notes ?? existing?.meeting_notes,
      status,
    },
  });

  await emitActionEscalationNotifications(report, actionItems, session.user.full_name);

  return NextResponse.json(report);
}

/** Collaborative WRM inputs, live action item updates/approvals, and owner/admin formal review */
export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role as (typeof ALL_AUTHENTICATED_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  const isOwnerOrAdmin = ['owner', 'admin'].includes(session.user.role);

  // Branch A: Staff/BM collaborative pre-WRM division contribution (root causes + proposed actions)
  if (data.collaborative_update) {
    const collab = (
      typeof data.collaborative_update === 'object' && data.collaborative_update !== null
        ? { ...data, ...data.collaborative_update }
        : data
    ) as Record<string, unknown>;

    const targetId = String(collab.id || data.id || '').trim();
    const reqBrandId = String(collab.brand_id || '').trim() || (!isOwnerOrAdmin ? session.user.brand_id || '' : '');
    const reqWeekLabel = String(collab.week_label || '').trim();

    let existing = targetId
      ? await prisma.weeklyReport.findUnique({ where: { id: targetId } })
      : null;

    if (!existing && reqBrandId && reqWeekLabel) {
      existing = await prisma.weeklyReport.findUnique({
        where: { brand_id_week_label: { brand_id: reqBrandId, week_label: reqWeekLabel } },
      });
    }

    const effectiveBrandId = existing?.brand_id || reqBrandId;
    if (!effectiveBrandId) {
      return NextResponse.json({ error: 'brand_id wajib diisi' }, { status: 400 });
    }
    if (!isOwnerOrAdmin && (!session.user.brand_id || effectiveBrandId !== session.user.brand_id)) {
      return NextResponse.json({ error: 'Hanya laporan brand sendiri yang dapat diubah' }, { status: 403 });
    }

    const weekLabel = existing?.week_label || reqWeekLabel;
    if (!weekLabel) {
      return NextResponse.json({ error: 'week_label wajib diisi' }, { status: 400 });
    }

    const rawWeekStart = collab.week_start ? String(collab.week_start).slice(0, 10) : '';
    const rawWeekEnd = collab.week_end ? String(collab.week_end).slice(0, 10) : '';

    if (!existing && (!/^\d{4}-\d{2}-\d{2}$/.test(rawWeekStart) || !/^\d{4}-\d{2}-\d{2}$/.test(rawWeekEnd))) {
      return NextResponse.json({ error: 'week_start dan week_end (YYYY-MM-DD) wajib diisi' }, { status: 400 });
    }

    const targetYear = extractYearFromDate(rawWeekStart || existing?.week_start);
    if (await isYearArchived(targetYear)) {
      return NextResponse.json({
        error: `Tahun ${targetYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
      }, { status: 423 });
    }

    if (!isOwnerOrAdmin && existing?.status === 'reviewed') {
      return NextResponse.json({
        error: 'Laporan minggu ini sudah di-review dan tidak dapat diubah lagi oleh staff/BM.',
      }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const existingContribs = normalizeDivisionContributions(existing?.division_contributions);
    const existingRootCauses = normalizeRootCauseItems(existing?.root_cause_items);

    let nextContribs: DivisionContribution[] = existingContribs;
    let nextRootCauses = existingRootCauses;

    if (collab.root_causes !== undefined) {
      const normalizedMyRootCauses = normalizeRootCauseItems(collab.root_causes).map((rc) => ({
        ...rc,
        role: session.user!.role,
        author_name: session.user!.full_name,
        tag: (rc.tag === 'Dugaan' ? 'Dugaan' : 'Analisis') as RootCauseTag,
        created_at: rc.created_at || nowIso,
      }));

      const otherContribs = existingContribs.filter((c) => c.role !== session.user!.role);
      nextContribs =
        normalizedMyRootCauses.length > 0
          ? [
              ...otherContribs,
              {
                id: `div_${session.user.role}`,
                role: session.user.role,
                user_id: session.user.id,
                user_name: session.user.full_name,
                root_causes: normalizedMyRootCauses,
                updated_at: nowIso,
              },
            ]
          : otherContribs;

      const otherRootCauses = existingRootCauses.filter((rc) => rc.role !== session.user!.role);
      nextRootCauses = [...otherRootCauses, ...normalizedMyRootCauses];
    }

    const existingActions = normalizeActionItems(existing?.action_items);
    let mergedActions = [...existingActions];

    if (Array.isArray(collab.proposed_actions)) {
      const today = getBusinessDateISO();
      const incomingNormalized = normalizeActionItems(collab.proposed_actions, existingActions).filter((it) =>
        it.title.trim()
      );
      const existingIdxById = new Map<string, number>();
      mergedActions.forEach((it, idx) => existingIdxById.set(it.id, idx));

      for (const proposed of incomingNormalized) {
        const idx = existingIdxById.get(proposed.id);
        const prev = idx !== undefined ? mergedActions[idx] : undefined;
        const lockedInitialDue = prev?.initial_due_date || prev?.due_date || proposed.initial_due_date || proposed.due_date;
        const mergedItem: ActionItem = {
          ...proposed,
          due_date: lockedInitialDue,
          initial_due_date: lockedInitialDue,
          source: prev ? prev.source : 'team_proposal',
          owner_role: prev?.owner_role || session.user.role,
          owner: proposed.owner.trim() || prev?.owner || session.user.full_name,
        };
        mergedItem.is_carry_over = isActionItemCarryOver(mergedItem, today);

        const check = validateActionItemTransition(mergedItem, today);
        if (!check.valid) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }

        if (idx !== undefined) {
          mergedActions[idx] = mergedItem;
        } else {
          existingIdxById.set(mergedItem.id, mergedActions.length);
          mergedActions.push(mergedItem);
        }
      }
    }

    let brandName = String(collab.brand_name || existing?.brand_name || '').trim();
    if (!brandName) {
      const brandRow = await prisma.brand.findUnique({
        where: { id: effectiveBrandId },
        select: { name: true },
      });
      brandName = brandRow?.name || '';
    }

    const rootCauseItemsJson = nextRootCauses as unknown as Prisma.InputJsonValue;
    const divisionContributionsJson = nextContribs as unknown as Prisma.InputJsonValue;
    const actionItemsJson = mergedActions as unknown as Prisma.InputJsonValue;

    const savedReport = existing
      ? await prisma.weeklyReport.update({
          where: { id: existing.id },
          data: {
            root_cause_items: rootCauseItemsJson,
            division_contributions: divisionContributionsJson,
            action_items: actionItemsJson,
          },
        })
      : await prisma.weeklyReport.create({
          data: {
            brand_id: effectiveBrandId,
            brand_name: brandName,
            week_label: weekLabel,
            week_start: new Date(`${rawWeekStart}T00:00:00.000Z`),
            week_end: new Date(`${rawWeekEnd}T23:59:59.999Z`),
            kpis: [],
            root_cause_items: rootCauseItemsJson,
            division_contributions: divisionContributionsJson,
            action_items: actionItemsJson,
            status: 'draft',
          },
        });

    await createInAppNotifications([
      {
        brand_id: savedReport.brand_id,
        target_role: 'brand_manager',
        type: 'wrm_collaborative_update',
        title: `Masukan WRM — ${savedReport.brand_name || 'Brand'}`,
        message: `${session.user.full_name} (${session.user.role}) menambahkan Root Cause / Usulan WRM untuk ${savedReport.week_label}.`,
        link: '/weekly-report',
        meta: {
          report_id: savedReport.id,
          week_label: savedReport.week_label,
          contributor_role: session.user.role,
        },
      },
    ]);

    await emitActionEscalationNotifications(savedReport, mergedActions, session.user.full_name);

    return NextResponse.json(savedReport);
  }

  if (!data.id) return NextResponse.json({ error: 'id wajib' }, { status: 400 });

  const existing = await prisma.weeklyReport.findUnique({ where: { id: data.id } });
  if (!existing) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });

  const patchYear = extractYearFromDate(existing.week_start);
  if (await isYearArchived(patchYear)) {
    return NextResponse.json({
      error: `Tahun ${patchYear} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
    }, { status: 423 });
  }

  if (!isOwnerOrAdmin && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya laporan brand sendiri yang dapat diubah' }, { status: 403 });
  }

  // Branch B: Live add meeting action item directly from presentation deck
  if (data.add_action_item) {
    if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
      return NextResponse.json({ error: 'Hanya Owner, Admin, atau Brand Manager yang dapat menambah action item' }, { status: 403 });
    }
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
      root_cause_tag?: string;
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
      root_cause_tag: raw.root_cause_tag === 'Dugaan' ? 'Dugaan' : raw.root_cause_tag === 'Analisis' ? 'Analisis' : '',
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
    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { action_items: [...currentItems, newItem] as unknown as Prisma.InputJsonValue },
    });
    await emitActionEscalationNotifications(updated, [newItem], session.user.full_name);
    return NextResponse.json(updated);
  }

  // Branch C: Live update action item status/proof/revised_due_date/carry_over_action/notes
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
    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });

    if (updatedTarget.carry_over_action === 'eskalasi_h1' && updatedTarget.status !== 'done') {
      await emitActionEscalationNotifications(updated, [updatedTarget], session.user.full_name);
    }

    return NextResponse.json(updated);
  }

  // Branch D: Approve / unapprove action item (strictly owner/admin/brand_manager)
  if (data.approve_action_item) {
    if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
      return NextResponse.json(
        { error: 'Hanya Owner, Admin, atau Brand Manager yang dapat menyetujui action item' },
        { status: 403 }
      );
    }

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
    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { action_items: updatedItems as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Branch D2: Live update meeting notes from presentation deck / WRM workspace
  if (data.update_meeting_notes) {
    if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
      return NextResponse.json(
        { error: 'Hanya Owner, Admin, atau Brand Manager yang dapat mengubah notulensi meeting' },
        { status: 403 }
      );
    }

    const payload =
      typeof data.update_meeting_notes === 'object' && data.update_meeting_notes !== null
        ? (data.update_meeting_notes as { meeting_notes?: unknown })
        : { meeting_notes: data.meeting_notes };

    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { meeting_notes: String(payload.meeting_notes ?? '') },
    });
    return NextResponse.json(updated);
  }

  // Branch D3: Apply AI-generated KPI notes onto WeeklyReport.kpis rows
  if (data.apply_ai_kpi_notes) {
    if (!MANAGER_ROLES.includes(session.user.role as (typeof MANAGER_ROLES)[number])) {
      return NextResponse.json(
        { error: 'Hanya Owner, Admin, atau Brand Manager yang dapat menerapkan catatan AI ke KPI' },
        { status: 403 }
      );
    }

    const payload = data.apply_ai_kpi_notes as {
      notes_by_kpi?: Record<string, unknown>;
      overwrite?: boolean;
    };
    const notesByKpi =
      payload && typeof payload.notes_by_kpi === 'object' && payload.notes_by_kpi !== null
        ? payload.notes_by_kpi
        : null;
    if (!notesByKpi) {
      return NextResponse.json({ error: 'notes_by_kpi wajib berupa objek' }, { status: 400 });
    }

    const overwrite = Boolean(payload.overwrite);
    const exactNotes = new Map<string, string>();
    const lowerNotes = new Map<string, string>();
    for (const [k, v] of Object.entries(notesByKpi)) {
      const cleaned = String(v ?? '').trim();
      if (!cleaned) continue;
      exactNotes.set(k, cleaned);
      lowerNotes.set(k.trim().toLowerCase(), cleaned);
    }

    const currentKpis = Array.isArray(existing.kpis) ? (existing.kpis as Record<string, unknown>[]) : [];
    const nextKpis = currentKpis.map((row) => {
      if (!row || typeof row !== 'object') return row;
      const kpiName = String(row.kpi_name || '');
      const aiNote = exactNotes.get(kpiName) ?? lowerNotes.get(kpiName.trim().toLowerCase());
      if (!aiNote) return row;
      const existingNote = String(row.notes ?? '').trim();
      if (!overwrite && existingNote) return row;
      return { ...row, notes: aiNote };
    });

    const updated = await prisma.weeklyReport.update({
      where: { id: existing.id },
      data: { kpis: nextKpis as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json(updated);
  }

  // Branch E: Owner/admin formal review flow
  if (!isOwnerOrAdmin) {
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

  await createInAppNotifications([
    {
      brand_id: report.brand_id,
      target_role: 'brand_manager',
      type: `wrm_${nextStatus}`,
      title:
        nextStatus === 'reviewed'
          ? `WRM Disetujui — ${report.brand_name}`
          : nextStatus === 'needs_revision'
            ? `WRM Perlu Revisi — ${report.brand_name}`
            : `Status WRM Diubah — ${report.brand_name}`,
      message: `Weekly Report ${report.week_label} ditandai "${nextStatus}" oleh ${session.user.full_name}.${reviewNotes ? ` Catatan: ${reviewNotes}` : ''}`,
      link: '/weekly-report',
      meta: { report_id: report.id, status: nextStatus, week_label: report.week_label },
    },
  ]);

  return NextResponse.json(report);
}
