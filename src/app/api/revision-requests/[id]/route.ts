import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma, RevisionRequestStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  canManageRevisionRequest,
  normalizeRevisionPriority,
  normalizeRevisionScreenshots,
  normalizeRevisionStatus,
  REVISION_STATUS_MAP,
} from '@/lib/revisionRequests';

function serializeRequest(row: {
  id: string;
  title: string;
  description: string;
  page_path: string | null;
  priority: string;
  status: RevisionRequestStatus;
  screenshots: Prisma.JsonValue;
  requested_by_id: string;
  requested_by_name: string;
  requested_by_role: string;
  brand_id: string | null;
  brand_name: string | null;
  is_checked: boolean;
  it_notes: string | null;
  resolved_by_id: string | null;
  resolved_by_name: string | null;
  resolved_at: Date | null;
  created_at: Date;
  updated_at: Date;
}) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    page_path: row.page_path,
    priority: normalizeRevisionPriority(row.priority),
    status: row.status,
    screenshots: normalizeRevisionScreenshots(row.screenshots),
    requested_by_id: row.requested_by_id,
    requested_by_name: row.requested_by_name,
    requested_by_role: row.requested_by_role,
    brand_id: row.brand_id,
    brand_name: row.brand_name,
    is_checked: row.is_checked,
    it_notes: row.it_notes,
    resolved_by_id: row.resolved_by_id,
    resolved_by_name: row.resolved_by_name,
    resolved_at: row.resolved_at ? row.resolved_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
  }

  const existing = await prisma.revisionRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Request revisi tidak ditemukan' }, { status: 404 });
  }

  const isIt = canManageRevisionRequest(session.user);
  const isRequester = existing.requested_by_id === session.user.id;

  if (!isIt && !isRequester) {
    return NextResponse.json({ error: 'Tidak punya akses mengubah request ini' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const updateData: Prisma.RevisionRequestUpdateInput = {};

  // Field yang boleh diubah pelapor saat status masih OPEN (atau Tim IT kapan saja)
  const canEditContent = isIt || (isRequester && existing.status === 'OPEN');
  if (canEditContent) {
    if (typeof body.title === 'string' && body.title.trim()) {
      updateData.title = body.title.trim().slice(0, 200);
    }
    if (typeof body.description === 'string') {
      updateData.description = body.description.trim();
    }
    if (typeof body.page_path === 'string') {
      updateData.page_path = body.page_path.trim().slice(0, 160) || null;
    }
    if (body.priority !== undefined) {
      updateData.priority = normalizeRevisionPriority(body.priority);
    }
    if (Array.isArray(body.screenshots)) {
      updateData.screenshots = normalizeRevisionScreenshots(
        body.screenshots
      ) as unknown as Prisma.InputJsonValue;
    }
  }

  // Field khusus Tim IT (ceklist, ganti status, catatan perbaikan)
  const hasItAction =
    body.is_checked !== undefined || body.status !== undefined || body.it_notes !== undefined;

  if (hasItAction && !isIt) {
    return NextResponse.json(
      { error: 'Hanya Tim IT (Owner / Admin / Alawi) yang dapat ceklist atau mengubah status revisi.' },
      { status: 403 }
    );
  }

  let nextStatus: RevisionRequestStatus = existing.status;

  if (isIt) {
    if (typeof body.it_notes === 'string') {
      updateData.it_notes = body.it_notes.trim() || null;
    }

    const explicitStatus = body.status !== undefined ? normalizeRevisionStatus(body.status) : null;
    if (body.status !== undefined && !explicitStatus) {
      return NextResponse.json({ error: 'Status revisi tidak valid' }, { status: 400 });
    }

    if (explicitStatus) {
      nextStatus = explicitStatus;
      updateData.status = explicitStatus;
      if (explicitStatus === 'DONE') {
        updateData.is_checked = true;
        updateData.resolved_by_id = session.user.id;
        updateData.resolved_by_name = session.user.full_name;
        updateData.resolved_at = new Date();
      } else if (explicitStatus === 'REJECTED') {
        updateData.is_checked = false;
        updateData.resolved_by_id = session.user.id;
        updateData.resolved_by_name = session.user.full_name;
        updateData.resolved_at = new Date();
      } else {
        updateData.is_checked = false;
        updateData.resolved_by_id = null;
        updateData.resolved_by_name = null;
        updateData.resolved_at = null;
      }
    } else if (typeof body.is_checked === 'boolean') {
      updateData.is_checked = body.is_checked;
      if (body.is_checked) {
        nextStatus = 'DONE';
        updateData.status = 'DONE';
        updateData.resolved_by_id = session.user.id;
        updateData.resolved_by_name = session.user.full_name;
        updateData.resolved_at = new Date();
      } else {
        nextStatus = 'OPEN';
        updateData.status = 'OPEN';
        updateData.resolved_by_id = null;
        updateData.resolved_by_name = null;
        updateData.resolved_at = null;
      }
    }
  }

  const updated = await prisma.revisionRequest.update({
    where: { id },
    data: updateData,
  });

  // Beri notifikasi in-app ke pelapor saat status berubah ke DONE / IN_PROGRESS / REJECTED
  if (
    isIt &&
    nextStatus !== existing.status &&
    existing.requested_by_id !== session.user.id &&
    (nextStatus === 'DONE' || nextStatus === 'IN_PROGRESS' || nextStatus === 'REJECTED')
  ) {
    try {
      const statusLabel = REVISION_STATUS_MAP[nextStatus].label;
      await prisma.inAppNotification.create({
        data: {
          user_id: existing.requested_by_id,
          type: 'revision_update',
          title: `Request Revisi: ${statusLabel}`,
          message: `"${updated.title}" diperbarui oleh ${session.user.full_name}${
            updated.it_notes ? ` — ${updated.it_notes}` : ''
          }`,
          link: '/request-revisi',
          meta: {
            revision_id: updated.id,
            status: nextStatus,
          } as Prisma.InputJsonValue,
        },
      });
    } catch {
      // Abaikan error notifikasi agar status utama tetap tersimpan
    }
  }

  return NextResponse.json({ request: serializeRequest(updated) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
  }

  const existing = await prisma.revisionRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Request revisi tidak ditemukan' }, { status: 404 });
  }

  const isIt = canManageRevisionRequest(session.user);
  const isRequester = existing.requested_by_id === session.user.id;

  if (!isIt && !(isRequester && existing.status === 'OPEN')) {
    return NextResponse.json(
      { error: 'Hanya Tim IT atau pelapor (saat status masih Menunggu) yang boleh menghapus.' },
      { status: 403 }
    );
  }

  await prisma.revisionRequest.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
