import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import { runKpiLayerMigration } from '@/lib/kpiLayerMigration';

export async function POST() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.user.role !== 'owner') {
    return NextResponse.json(
      { error: 'Forbidden — hanya Owner yang dapat menjalankan migrasi KPI layer.' },
      { status: 403 }
    );
  }

  try {
    const result = await runKpiLayerMigration(prisma);
    return NextResponse.json({ ok: true, ...result });
  } catch (error: unknown) {
    console.error('[migrate-kpi-layers] Error:', error);
    const detail = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: 'Gagal menjalankan migrasi KPI layer', detail }, { status: 500 });
  }
}
