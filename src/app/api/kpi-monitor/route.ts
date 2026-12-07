import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { sessionOptions, SessionData } from '@/lib/session';
import { computeBrandPeriodKpis } from '@/lib/kpiEngine';

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  let brand_id = searchParams.get('brand_id') || session.user.brand_id;
  const week_start = searchParams.get('week_start');
  const week_end = searchParams.get('week_end');
  const week_label = searchParams.get('week_label');
  const day = searchParams.get('day');

  if (session.user.role === 'brand_manager') {
    brand_id = session.user.brand_id;
  }

  if (!brand_id || !week_start || !week_end || !week_label) {
    return NextResponse.json({ error: 'Missing params' }, { status: 400 });
  }

  const result = await computeBrandPeriodKpis({
    brand_id,
    week_start,
    week_end,
    week_label,
    day,
  });

  return NextResponse.json({
    kpis: result.kpis,
    has_weekly_report: result.has_weekly_report,
    weekly_status: result.weekly_status,
    data_source: result.data_source,
  });
}
