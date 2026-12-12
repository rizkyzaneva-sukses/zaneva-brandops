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

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const statusParam = searchParams.get('status');
  const mineOnly = searchParams.get('mine') === 'true';
  const search = (searchParams.get('search') || '').trim();

  const baseWhere: Prisma.RevisionRequestWhereInput = {};
  if (mineOnly) {
    baseWhere.requested_by_id = session.user.id;
  }

  const listWhere: Prisma.RevisionRequestWhereInput = { ...baseWhere };
  const parsedStatus = statusParam && statusParam !== 'ALL' ? normalizeRevisionStatus(statusParam) : null;
  if (parsedStatus) {
    listWhere.status = parsedStatus;
  }
  if (search) {
    listWhere.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { requested_by_name: { contains: search, mode: 'insensitive' } },
      { page_path: { contains: search, mode: 'insensitive' } },
      { it_notes: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [rows, groupedCounts] = await Promise.all([
    prisma.revisionRequest.findMany({
      where: listWhere,
      orderBy: [{ is_checked: 'asc' }, { created_at: 'desc' }],
      take: 200,
    }),
    prisma.revisionRequest.groupBy({
      by: ['status'],
      where: baseWhere,
      _count: { _all: true },
    }),
  ]);

  const counts = {
    total: 0,
    open: 0,
    in_progress: 0,
    done: 0,
    rejected: 0,
  };
  for (const g of groupedCounts) {
    const c = g._count._all;
    counts.total += c;
    if (g.status === 'OPEN') counts.open = c;
    else if (g.status === 'IN_PROGRESS') counts.in_progress = c;
    else if (g.status === 'DONE') counts.done = c;
    else if (g.status === 'REJECTED') counts.rejected = c;
  }

  return NextResponse.json({
    requests: rows.map(serializeRequest),
    counts,
    can_manage_it: canManageRevisionRequest(session.user),
  });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const screenshots = normalizeRevisionScreenshots(body.screenshots);
  const pagePath =
    typeof body.page_path === 'string' && body.page_path.trim()
      ? body.page_path.trim().slice(0, 160)
      : null;
  const priority = normalizeRevisionPriority(body.priority);

  if (!title && !description && screenshots.length === 0) {
    return NextResponse.json(
      { error: 'Isi keluhan / detail revisi atau tempel minimal 1 screenshot.' },
      { status: 400 }
    );
  }

  const finalTitle =
    title ||
    (description ? description.split('\n')[0].slice(0, 120) : 'Request Revisi dengan Screenshot');

  const created = await prisma.revisionRequest.create({
    data: {
      title: finalTitle.slice(0, 200),
      description,
      page_path: pagePath,
      priority,
      status: 'OPEN',
      screenshots: screenshots as unknown as Prisma.InputJsonValue,
      requested_by_id: session.user.id,
      requested_by_name: session.user.full_name,
      requested_by_role: session.user.role,
      brand_id: session.user.brand_id,
      brand_name: session.user.brand_name,
      is_checked: false,
    },
  });

  // Kirim notifikasi in-app ke tim IT (Owner, Admin, serta user bernama Alawi bila beda role)
  try {
    const itUsers = await prisma.user.findMany({
      where: {
        is_active: true,
        id: { not: session.user.id },
        OR: [
          { role: { in: ['owner', 'admin'] } },
          { full_name: { contains: 'alawi', mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });

    if (itUsers.length > 0) {
      await prisma.inAppNotification.createMany({
        data: itUsers.map((u) => ({
          user_id: u.id,
          type: 'revision_request',
          title: `Request Revisi Baru dari ${session.user!.full_name}`,
          message: finalTitle.slice(0, 160),
          link: '/request-revisi',
          meta: {
            revision_id: created.id,
            priority,
            page_path: pagePath,
          } as Prisma.InputJsonValue,
        })),
      });
    }
  } catch {
    // Jangan gagalkan penyimpanan request revisi bila notifikasi in-app bermasalah
  }

  return NextResponse.json({ request: serializeRequest(created) }, { status: 201 });
}
