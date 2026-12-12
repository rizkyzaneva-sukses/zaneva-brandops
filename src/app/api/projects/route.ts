import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { getBusinessNow, isStaffRole, type ProjectStatusValue } from '@/lib/utils';
import { extractYearFromDate, isYearArchived } from '@/lib/yearArchive';

const ALL_AUTHENTICATED_ROLES = [
  'owner',
  'admin',
  'brand_manager',
  'creative',
  'public_relation',
  'admin_marketplace',
  'rnd',
];
const MANAGER_ROLES = ['owner', 'admin', 'brand_manager'];
const VALID_STATUSES = new Set<string>(['TODO', 'IN_PROGRESS', 'DONE']);

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brandParam = searchParams.get('brand_id');
  const yearParam = searchParams.get('year');
  const statusParam = searchParams.get('status')?.trim().toUpperCase();
  const monthYearParam = searchParams.get('month_year')?.trim();

  const where: Record<string, unknown> = {};
  if (['owner', 'admin'].includes(session.user.role)) {
    if (brandParam) where.brand_id = brandParam;
  } else {
    if (!session.user.brand_id) {
      return NextResponse.json({ error: 'Brand tidak terikat ke akun pengguna' }, { status: 403 });
    }
    where.brand_id = session.user.brand_id;
  }

  if (yearParam && yearParam !== 'all' && /^\d{4}$/.test(yearParam)) {
    where.year = parseInt(yearParam, 10);
  }
  if (monthYearParam) {
    where.month_year = monthYearParam;
  }
  if (statusParam && statusParam !== 'ALL') {
    if (!VALID_STATUSES.has(statusParam)) {
      return NextResponse.json({ error: 'Status project harus TODO, IN_PROGRESS, atau DONE' }, { status: 400 });
    }
    where.status = statusParam as ProjectStatusValue;
  }

  const entries = await prisma.projectEntry.findMany({
    where,
    include: {
      kpi_item: { select: { id: true, name: true, unit: true, unitType: true } },
    },
    orderBy: [{ created_at: 'desc' }],
  });

  return NextResponse.json(entries);
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!MANAGER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  let brand_id = String(data.brand_id || '').trim();
  if (session.user.role === 'brand_manager') {
    if (!session.user.brand_id) {
      return NextResponse.json({ error: 'Brand tidak terikat ke akun Brand Manager' }, { status: 403 });
    }
    if (brand_id && brand_id !== session.user.brand_id) {
      return NextResponse.json({ error: 'Hanya brand sendiri yang bisa dikelola' }, { status: 403 });
    }
    brand_id = session.user.brand_id;
  }

  const month_year = data.month_year ? String(data.month_year).trim() : null;
  const inferredYear = extractYearFromDate(month_year) || getBusinessNow().getFullYear();
  const year = data.year !== undefined ? parseInt(String(data.year), 10) : inferredYear;
  const name = String(data.name || '').trim();

  if (!brand_id || !Number.isFinite(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ error: 'brand_id dan year (valid) wajib diisi' }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: 'Nama project wajib diisi' }, { status: 400 });
  }

  const rawStatus = data.status ? String(data.status).trim().toUpperCase() : 'TODO';
  if (!VALID_STATUSES.has(rawStatus)) {
    return NextResponse.json({ error: 'Status project harus TODO, IN_PROGRESS, atau DONE' }, { status: 400 });
  }

  if (await isYearArchived(year)) {
    return NextResponse.json(
      {
        error: `Tahun ${year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah Project.`,
      },
      { status: 423 }
    );
  }

  const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
  if (!brand) {
    return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });
  }

  const kpiItemId = data.kpi_item_id ? String(data.kpi_item_id).trim() : null;
  if (kpiItemId) {
    const found = await prisma.kpiItem.findUnique({ where: { id: kpiItemId }, select: { id: true } });
    if (!found) {
      return NextResponse.json({ error: 'KPI item yang ditautkan tidak ditemukan' }, { status: 400 });
    }
  }

  const created = await prisma.projectEntry.create({
    data: {
      brand_id: brand.id,
      brand_name: brand.name,
      year,
      month_year: month_year || null,
      name,
      deliverable: String(data.deliverable || '').trim(),
      status: rawStatus as ProjectStatusValue,
      owner_name: String(data.owner_name || '').trim(),
      deadline: data.deadline ? String(data.deadline).trim() : null,
      kpi_item_id: kpiItemId,
      notes: data.notes ? String(data.notes).trim() : null,
    },
    include: {
      kpi_item: { select: { id: true, name: true, unit: true, unitType: true } },
    },
  });

  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  const id = String(data.id || '').trim();
  if (!id) return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 });

  const existing = await prisma.projectEntry.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 });

  const isOwnerOrAdmin = ['owner', 'admin'].includes(session.user.role);
  if (!isOwnerOrAdmin && (!session.user.brand_id || existing.brand_id !== session.user.brand_id)) {
    return NextResponse.json({ error: 'Hanya project brand sendiri yang bisa diubah' }, { status: 403 });
  }

  if (await isYearArchived(existing.year)) {
    return NextResponse.json(
      {
        error: `Tahun ${existing.year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu revisi.`,
      },
      { status: 423 }
    );
  }

  const updateData: Record<string, unknown> = {};
  const staffOnly = isStaffRole(session.user.role);

  if (staffOnly) {
    const attemptedRestrictedChange =
      (data.name !== undefined && String(data.name || '').trim() !== existing.name) ||
      (data.deliverable !== undefined && String(data.deliverable || '').trim() !== existing.deliverable) ||
      (data.owner_name !== undefined && String(data.owner_name || '').trim() !== existing.owner_name) ||
      (data.deadline !== undefined && (data.deadline ? String(data.deadline).trim() : null) !== existing.deadline) ||
      (data.year !== undefined && parseInt(String(data.year), 10) !== existing.year) ||
      (data.month_year !== undefined && (data.month_year ? String(data.month_year).trim() : null) !== existing.month_year) ||
      (data.kpi_item_id !== undefined && (data.kpi_item_id ? String(data.kpi_item_id).trim() : null) !== existing.kpi_item_id);

    if (attemptedRestrictedChange) {
      return NextResponse.json(
        { error: 'Staff hanya dapat memperbarui status dan catatan project.' },
        { status: 403 }
      );
    }
  }

  if (!staffOnly && data.year !== undefined) {
    const nextYear = parseInt(String(data.year), 10);
    if (!Number.isFinite(nextYear) || nextYear < 2020 || nextYear > 2100) {
      return NextResponse.json({ error: 'Tahun tidak valid' }, { status: 400 });
    }
    if (nextYear !== existing.year && (await isYearArchived(nextYear))) {
      return NextResponse.json(
        { error: `Tahun ${nextYear} sudah diarsipkan (Read-Only).` },
        { status: 423 }
      );
    }
    updateData.year = nextYear;
  }

  if (data.status !== undefined) {
    const nextStatus = String(data.status || '').trim().toUpperCase();
    if (!VALID_STATUSES.has(nextStatus)) {
      return NextResponse.json({ error: 'Status project harus TODO, IN_PROGRESS, atau DONE' }, { status: 400 });
    }
    updateData.status = nextStatus as ProjectStatusValue;
  }

  if (!staffOnly && data.name !== undefined) {
    const nm = String(data.name || '').trim();
    if (!nm) return NextResponse.json({ error: 'Nama project tidak boleh kosong' }, { status: 400 });
    updateData.name = nm;
  }

  if (!staffOnly && data.deliverable !== undefined) updateData.deliverable = String(data.deliverable || '').trim();
  if (!staffOnly && data.owner_name !== undefined) updateData.owner_name = String(data.owner_name || '').trim();
  if (!staffOnly && data.deadline !== undefined) updateData.deadline = data.deadline ? String(data.deadline).trim() : null;
  if (!staffOnly && data.month_year !== undefined) updateData.month_year = data.month_year ? String(data.month_year).trim() : null;
  if (data.notes !== undefined) updateData.notes = data.notes ? String(data.notes).trim() : null;

  if (!staffOnly && data.kpi_item_id !== undefined) {
    const kpiId = data.kpi_item_id ? String(data.kpi_item_id).trim() : null;
    if (kpiId) {
      const kpi = await prisma.kpiItem.findUnique({ where: { id: kpiId }, select: { id: true } });
      if (!kpi) return NextResponse.json({ error: 'KPI item yang ditautkan tidak ditemukan' }, { status: 400 });
    }
    updateData.kpi_item_id = kpiId;
  }

  const updated = await prisma.projectEntry.update({
    where: { id },
    data: updateData,
    include: {
      kpi_item: { select: { id: true, name: true, unit: true, unitType: true } },
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!MANAGER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  let id = searchParams.get('id')?.trim() || '';
  if (!id) {
    try {
      const body = await req.json();
      id = String(body?.id || '').trim();
    } catch {
      // ignore empty body
    }
  }
  if (!id) return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 });

  const existing = await prisma.projectEntry.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Project tidak ditemukan' }, { status: 404 });

  if (session.user.role === 'brand_manager' && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya project brand sendiri yang bisa dihapus' }, { status: 403 });
  }

  if (await isYearArchived(existing.year)) {
    return NextResponse.json(
      {
        error: `Tahun ${existing.year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu menghapus.`,
      },
      { status: 423 }
    );
  }

  await prisma.projectEntry.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
