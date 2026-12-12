import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData, SessionUser } from '@/lib/session';

function buildUserNotificationScope(user: SessionUser): Prisma.InAppNotificationWhereInput {
  const brandScope = user.brand_id || '__none__';
  return {
    OR: [
      { user_id: user.id },
      { user_id: null, target_role: user.role, brand_id: null },
      { user_id: null, brand_id: brandScope, target_role: null },
      { user_id: null, target_role: user.role, brand_id: brandScope },
    ],
  };
}

export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const scope = buildUserNotificationScope(session.user);

  const [notifications, unreadCount] = await Promise.all([
    prisma.inAppNotification.findMany({
      where: scope,
      orderBy: { created_at: 'desc' },
      take: 30,
    }),
    prisma.inAppNotification.count({
      where: { AND: [scope, { is_read: false }] },
    }),
  ]);

  return NextResponse.json({ notifications, unread_count: unreadCount });
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { id?: string; mark_all_read?: boolean } | null;
  if (!body) {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const scope = buildUserNotificationScope(session.user);

  if (body.mark_all_read) {
    await prisma.inAppNotification.updateMany({
      where: { AND: [scope, { is_read: false }] },
      data: { is_read: true },
    });
    return NextResponse.json({ ok: true });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ error: 'Parameter id atau mark_all_read wajib diisi' }, { status: 400 });
  }

  await prisma.inAppNotification.updateMany({
    where: { AND: [scope, { id }] },
    data: { is_read: true },
  });

  return NextResponse.json({ ok: true });
}
