import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { BrandStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const data = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const updates: Prisma.BrandUpdateInput = {};
  let hasChanges = false;

  if (data.name !== undefined) {
    const name = String(data.name || '').trim();
    if (!name) {
      return NextResponse.json({ error: 'Nama brand tidak boleh kosong' }, { status: 400 });
    }
    updates.name = name;
    hasChanges = true;
  }

  if (data.description !== undefined) {
    updates.description = data.description === null ? null : String(data.description).trim() || null;
    hasChanges = true;
  }

  if (data.logo_url !== undefined) {
    updates.logo_url = data.logo_url === null ? null : String(data.logo_url).trim() || null;
    hasChanges = true;
  }

  if (data.status !== undefined) {
    if (data.status !== 'active' && data.status !== 'inactive') {
      return NextResponse.json({ error: 'Status brand harus active atau inactive' }, { status: 400 });
    }
    updates.status = data.status as BrandStatus;
    hasChanges = true;
  }

  if (data.wrm_day !== undefined) {
    const day = Number(data.wrm_day);
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      return NextResponse.json({ error: 'Hari WRM harus angka 0 (Minggu) sampai 6 (Sabtu)' }, { status: 400 });
    }
    updates.wrm_day = day;
    hasChanges = true;
  }

  if (data.wrm_time !== undefined) {
    const wrmTime = String(data.wrm_time || '').trim();
    if (!TIME_REGEX.test(wrmTime)) {
      return NextResponse.json({ error: 'Format jam WRM harus HH:MM (00:00 - 23:59)' }, { status: 400 });
    }
    updates.wrm_time = wrmTime;
    hasChanges = true;
  }

  if (data.wrm_reminder_time !== undefined) {
    const wrmReminderTime = String(data.wrm_reminder_time || '').trim();
    if (!TIME_REGEX.test(wrmReminderTime)) {
      return NextResponse.json({ error: 'Format jam reminder H-1 WRM harus HH:MM (00:00 - 23:59)' }, { status: 400 });
    }
    updates.wrm_reminder_time = wrmReminderTime;
    hasChanges = true;
  }

  if (data.telegram_chat_id !== undefined) {
    updates.telegram_chat_id = data.telegram_chat_id === null ? null : String(data.telegram_chat_id).trim() || null;
    hasChanges = true;
  }

  if (data.telegram_topic_id !== undefined) {
    updates.telegram_topic_id = data.telegram_topic_id === null ? null : String(data.telegram_topic_id).trim() || null;
    hasChanges = true;
  }

  if (!hasChanges) {
    return NextResponse.json({ error: 'Tidak ada field valid untuk diperbarui' }, { status: 400 });
  }

  const existing = await prisma.brand.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Brand tidak ditemukan' }, { status: 404 });
  }

  const brand = await prisma.brand.update({ where: { id }, data: updates });
  return NextResponse.json(brand);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const { id } = await params;
  await prisma.brand.update({ where: { id }, data: { status: 'inactive' } });
  return NextResponse.json({ ok: true });
}
