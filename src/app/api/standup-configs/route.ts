import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { Prisma, StandupSession, UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { getStandupQuestions, type StandupSection } from '@/lib/standupConfig';

const VALID_ROLES: UserRole[] = [
  'owner',
  'admin',
  'brand_manager',
  'creative',
  'public_relation',
  'admin_marketplace',
  'rnd',
];

const VALID_SESSIONS: StandupSession[] = ['pagi', 'sore'];

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const role = (searchParams.get('role') || session.user.role) as UserRole;
  const sessionType = (searchParams.get('session') || 'pagi') as StandupSession;
  const brand_id = searchParams.get('brand_id') || null;

  if (!VALID_ROLES.includes(role) || !VALID_SESSIONS.includes(sessionType)) {
    return NextResponse.json({ error: 'role atau session tidak valid' }, { status: 400 });
  }

  // Prefer brand-specific config, fall back to global config for (role, session), fall back to static default
  const configs = await prisma.standupConfig.findMany({
    where: {
      role,
      session: sessionType,
      ...(brand_id ? { OR: [{ brand_id }, { brand_id: null }] } : { brand_id: null }),
    },
    orderBy: { updated_at: 'desc' },
  });

  const brandSpecific = brand_id ? configs.find((c) => c.brand_id === brand_id) : null;
  const globalCfg = configs.find((c) => c.brand_id === null);
  const chosen = brandSpecific || globalCfg || null;

  if (chosen && Array.isArray(chosen.sections) && chosen.sections.length > 0) {
    return NextResponse.json({
      role,
      session: sessionType,
      is_custom: true,
      sections: chosen.sections as unknown as StandupSection[],
    });
  }

  return NextResponse.json({
    role,
    session: sessionType,
    is_custom: false,
    sections: getStandupQuestions(role, sessionType),
  });
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Hanya owner/admin yang dapat mengubah pertanyaan sprint' }, { status: 403 });
  }

  const body = await req.json();
  const role = body.role as UserRole;
  const sessionType = body.session as StandupSession;
  const sections = Array.isArray(body.sections) ? (body.sections as StandupSection[]) : [];

  if (!VALID_ROLES.includes(role) || !VALID_SESSIONS.includes(sessionType)) {
    return NextResponse.json({ error: 'role atau session tidak valid' }, { status: 400 });
  }
  if (sections.length === 0) {
    return NextResponse.json({ error: 'Minimal 1 section pertanyaan wajib diisi' }, { status: 400 });
  }

  const existing = await prisma.standupConfig.findFirst({
    where: { role, session: sessionType, brand_id: null },
  });

  const saved = existing
    ? await prisma.standupConfig.update({
        where: { id: existing.id },
        data: { sections: sections as unknown as Prisma.InputJsonValue },
      })
    : await prisma.standupConfig.create({
        data: {
          role,
          session: sessionType,
          brand_id: null,
          sections: sections as unknown as Prisma.InputJsonValue,
        },
      });

  return NextResponse.json({ ok: true, config: saved });
}

export async function DELETE(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const role = searchParams.get('role') as UserRole;
  const sessionType = searchParams.get('session') as StandupSession;

  if (!VALID_ROLES.includes(role) || !VALID_SESSIONS.includes(sessionType)) {
    return NextResponse.json({ error: 'role atau session tidak valid' }, { status: 400 });
  }

  await prisma.standupConfig.deleteMany({
    where: { role, session: sessionType, brand_id: null },
  });

  return NextResponse.json({
    ok: true,
    sections: getStandupQuestions(role, sessionType),
  });
}
