import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { ReportCategory, ReportStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData, SessionUser } from '@/lib/session';

const VALID_CATEGORIES = new Set<string>(['creative', 'public_relation', 'marketplace', 'rnd', 'general']);
const VALID_STATUSES = new Set<string>(['draft', 'submitted', 'reviewed', 'needs_revision']);

function canManageDailyReport(
  user: SessionUser,
  report: { user_id: string; brand_id: string }
): boolean {
  if (['owner', 'admin'].includes(user.role)) return true;
  if (user.role === 'brand_manager') {
    return Boolean(user.brand_id) && report.brand_id === user.brand_id;
  }
  return report.user_id === user.id;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.dailyReport.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Laporan harian tidak ditemukan' }, { status: 404 });
  }

  if (!canManageDailyReport(session.user, existing)) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin mengubah laporan ini' }, { status: 403 });
  }

  const data = (await req.json()) as Record<string, unknown>;
  const updateData: {
    title?: string;
    content?: string;
    category?: ReportCategory;
    status?: ReportStatus;
    report_date?: Date;
  } = {};

  if (data.title !== undefined) {
    const title = String(data.title || '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Judul laporan tidak boleh kosong' }, { status: 400 });
    }
    updateData.title = title;
  }

  if (data.content !== undefined) {
    updateData.content = String(data.content ?? '');
  }

  if (data.category !== undefined) {
    const category = String(data.category || '').trim();
    if (!VALID_CATEGORIES.has(category)) {
      return NextResponse.json({ error: 'Kategori laporan tidak valid' }, { status: 400 });
    }
    updateData.category = category as ReportCategory;
  }

  if (data.status !== undefined) {
    const status = String(data.status || '').trim();
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Status laporan tidak valid' }, { status: 400 });
    }
    updateData.status = status as ReportStatus;
  }

  if (data.report_date !== undefined) {
    const dateStr = String(data.report_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return NextResponse.json({ error: 'Format report_date harus YYYY-MM-DD' }, { status: 400 });
    }
    const parsedDate = new Date(`${dateStr}T00:00:00.000Z`);
    if (isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateStr) {
      return NextResponse.json({ error: 'Tanggal report_date tidak valid' }, { status: 400 });
    }
    updateData.report_date = parsedDate;
  }

  const report = await prisma.dailyReport.update({
    where: { id },
    data: updateData,
  });
  return NextResponse.json(report);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.dailyReport.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Laporan harian tidak ditemukan' }, { status: 404 });
  }

  if (!canManageDailyReport(session.user, existing)) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin menghapus laporan ini' }, { status: 403 });
  }

  await prisma.dailyReport.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
