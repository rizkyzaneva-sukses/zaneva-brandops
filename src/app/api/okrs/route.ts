import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { parseNum, type UnitTypeValue } from '@/lib/utils';
import { isYearArchived } from '@/lib/yearArchive';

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
const VALID_QUARTERS = new Set(['Q1', 'Q2', 'Q3', 'Q4']);
const VALID_UNIT_TYPES = new Set<string>(['CURRENCY', 'INTEGER', 'PERCENT', 'DECIMAL']);

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!ALL_AUTHENTICATED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const brandParam = searchParams.get('brand_id');
  const yearParam = searchParams.get('year');
  const quarterParam = searchParams.get('quarter')?.trim().toUpperCase();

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
  if (quarterParam && quarterParam !== 'ALL' && VALID_QUARTERS.has(quarterParam)) {
    where.quarter = quarterParam;
  }

  const entries = await prisma.okrEntry.findMany({
    where,
    include: {
      kpi_item: { select: { id: true, name: true, unit: true, unitType: true } },
    },
    orderBy: [{ year: 'desc' }, { quarter: 'asc' }, { created_at: 'asc' }],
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

  const year = parseInt(String(data.year || ''), 10);
  const quarter = String(data.quarter || '').trim().toUpperCase();
  const objective = String(data.objective || '').trim();
  const key_result = String(data.key_result || '').trim();

  if (!brand_id || !Number.isFinite(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ error: 'brand_id dan year (valid) wajib diisi' }, { status: 400 });
  }
  if (!VALID_QUARTERS.has(quarter)) {
    return NextResponse.json({ error: 'quarter harus Q1, Q2, Q3, atau Q4' }, { status: 400 });
  }
  if (!objective || !key_result) {
    return NextResponse.json({ error: 'Objective dan Key Result wajib diisi' }, { status: 400 });
  }

  if (await isYearArchived(year)) {
    return NextResponse.json(
      {
        error: `Tahun ${year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah OKR.`,
      },
      { status: 423 }
    );
  }

  const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
  if (!brand) {
    return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });
  }

  const kpiItemId = data.kpi_item_id ? String(data.kpi_item_id).trim() : null;
  let linkedKpi: { id: string; unitType: UnitTypeValue } | null = null;
  if (kpiItemId) {
    const found = await prisma.kpiItem.findUnique({
      where: { id: kpiItemId },
      select: { id: true, unitType: true },
    });
    if (!found) {
      return NextResponse.json({ error: 'KPI item yang ditautkan tidak ditemukan' }, { status: 400 });
    }
    linkedKpi = found;
  }

  const rawUnitType = data.unit_type ? String(data.unit_type).trim().toUpperCase() : '';
  if (rawUnitType && !VALID_UNIT_TYPES.has(rawUnitType)) {
    return NextResponse.json({ error: 'unit_type harus CURRENCY, INTEGER, PERCENT, atau DECIMAL' }, { status: 400 });
  }
  const unit_type: UnitTypeValue = (
    rawUnitType && VALID_UNIT_TYPES.has(rawUnitType)
      ? rawUnitType
      : linkedKpi?.unitType || 'INTEGER'
  ) as UnitTypeValue;

  const created = await prisma.okrEntry.create({
    data: {
      brand_id: brand.id,
      brand_name: brand.name,
      year,
      quarter,
      objective,
      key_result,
      kpi_item_id: linkedKpi?.id || null,
      unit_type,
      target: parseNum(data.target ?? 0),
      actual: parseNum(data.actual ?? 0),
      owner_name: String(data.owner_name || '').trim(),
      due_date: data.due_date ? String(data.due_date).trim() : null,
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
  if (!MANAGER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await req.json();
  const id = String(data.id || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 });
  }

  const existing = await prisma.okrEntry.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'OKR tidak ditemukan' }, { status: 404 });
  }

  if (session.user.role === 'brand_manager' && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya OKR brand sendiri yang bisa diubah' }, { status: 403 });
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

  if (data.year !== undefined) {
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

  if (data.quarter !== undefined) {
    const q = String(data.quarter || '').trim().toUpperCase();
    if (!VALID_QUARTERS.has(q)) {
      return NextResponse.json({ error: 'quarter harus Q1, Q2, Q3, atau Q4' }, { status: 400 });
    }
    updateData.quarter = q;
  }

  if (data.objective !== undefined) {
    const obj = String(data.objective || '').trim();
    if (!obj) return NextResponse.json({ error: 'Objective tidak boleh kosong' }, { status: 400 });
    updateData.objective = obj;
  }

  if (data.key_result !== undefined) {
    const kr = String(data.key_result || '').trim();
    if (!kr) return NextResponse.json({ error: 'Key Result tidak boleh kosong' }, { status: 400 });
    updateData.key_result = kr;
  }

  if (data.target !== undefined) updateData.target = parseNum(data.target);
  if (data.actual !== undefined) updateData.actual = parseNum(data.actual);
  if (data.owner_name !== undefined) updateData.owner_name = String(data.owner_name || '').trim();
  if (data.due_date !== undefined) updateData.due_date = data.due_date ? String(data.due_date).trim() : null;
  if (data.notes !== undefined) updateData.notes = data.notes ? String(data.notes).trim() : null;

  if (data.kpi_item_id !== undefined) {
    const kpiId = data.kpi_item_id ? String(data.kpi_item_id).trim() : null;
    if (kpiId) {
      const kpi = await prisma.kpiItem.findUnique({ where: { id: kpiId }, select: { id: true } });
      if (!kpi) return NextResponse.json({ error: 'KPI item yang ditautkan tidak ditemukan' }, { status: 400 });
    }
    updateData.kpi_item_id = kpiId;
  }

  if (data.unit_type !== undefined) {
    const ut = String(data.unit_type || '').trim().toUpperCase();
    if (!VALID_UNIT_TYPES.has(ut)) {
      return NextResponse.json({ error: 'unit_type harus CURRENCY, INTEGER, PERCENT, atau DECIMAL' }, { status: 400 });
    }
    updateData.unit_type = ut as UnitTypeValue;
  }

  const updated = await prisma.okrEntry.update({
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

  const existing = await prisma.okrEntry.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'OKR tidak ditemukan' }, { status: 404 });

  if (session.user.role === 'brand_manager' && existing.brand_id !== session.user.brand_id) {
    return NextResponse.json({ error: 'Hanya OKR brand sendiri yang bisa dihapus' }, { status: 403 });
  }

  if (await isYearArchived(existing.year)) {
    return NextResponse.json(
      {
        error: `Tahun ${existing.year} sudah diarsipkan (Read-Only). Buka kunci arsip di Pengaturan → Sistem jika perlu menghapus.`,
      },
      { status: 423 }
    );
  }

  await prisma.okrEntry.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
