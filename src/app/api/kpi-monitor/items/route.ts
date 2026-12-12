import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  ensureOmzetLainnyaFix,
  isOmzetLainnyaFixName,
  OMZET_LAINNYA_FIX_ID,
  OMZET_LAINNYA_FIX_NAME,
  OMZET_LAINNYA_FIX_SOURCE,
} from '@/lib/omzetLainnyaFix';
import {
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

const VALID_METRIC_CATEGORIES = new Set<string>(['KPI_UTAMA', 'DAILY_ACTIVITY', 'OKR', 'PROJECT', 'INFO_ONLY']);
const VALID_SCORING_DIRECTIONS = new Set<string>(['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'NO_SCORE']);
const VALID_UNIT_TYPES = new Set<string>(['CURRENCY', 'INTEGER', 'PERCENT', 'DECIMAL']);
const VALID_AUTO_SUM_FORMULAS = new Set<string>(['omzet', 'all_currency', 'all_number', 'by_role', 'custom', 'aggregate_target']);
const VALID_AGGREGATIONS = new Set<string>(['sum', 'avg', 'count']);

function syncUnitAndType(
  rawUnit: unknown,
  rawUnitType: unknown,
  name: string,
  existing?: { unit: string; unitType: UnitTypeValue }
): { unit: 'currency' | 'number' | 'percent'; unitType: UnitTypeValue } | { error: string } {
  if (rawUnitType !== undefined && rawUnitType !== null && rawUnitType !== '') {
    const ut = String(rawUnitType).trim().toUpperCase();
    if (!VALID_UNIT_TYPES.has(ut)) {
      return { error: 'unitType harus CURRENCY, INTEGER, PERCENT, atau DECIMAL' };
    }
    const unitType = ut as UnitTypeValue;
    const unit = unitType === 'CURRENCY' ? 'currency' : unitType === 'PERCENT' ? 'percent' : 'number';
    return { unit, unitType };
  }
  const u = String(rawUnit || existing?.unit || '').trim().toLowerCase();
  if (!['currency', 'number', 'percent'].includes(u)) {
    return { error: 'unit wajib berupa currency, number, atau percent' };
  }
  const unitType = existing && u === existing.unit
    ? resolveUnitType(u, existing.unitType, name)
    : resolveUnitType(u, undefined, name);
  return { unit: u as 'currency' | 'number' | 'percent', unitType };
}

function buildAutoSumPlatformJson(data: Record<string, unknown>): { platformData: string } | { error: string } {
  const formula = String(data.auto_sum_formula ?? data.formula ?? 'omzet').trim() || 'omzet';
  if (!VALID_AUTO_SUM_FORMULAS.has(formula)) {
    return { error: 'Formula auto_sum tidak valid' };
  }
  const kpiNames = String(data.auto_sum_kpi_names ?? data.kpi_names ?? '');
  if (formula === 'aggregate_target') {
    const targetCode = String(data.auto_sum_target_code ?? data.target_code ?? 'TOTAL_KONTEN_PUBLISH')
      .trim()
      .toUpperCase();
    if (!targetCode || !/^[A-Z0-9_]+$/.test(targetCode)) {
      return { error: 'target_code untuk formula aggregate_target tidak valid' };
    }
    return {
      platformData: JSON.stringify({ formula: 'aggregate_target', kpi_names: kpiNames, target_code: targetCode }),
    };
  }
  return {
    platformData: JSON.stringify({ formula, kpi_names: kpiNames }),
  };
}

export async function GET(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await ensureOmzetLainnyaFix();

  const { searchParams } = new URL(req.url);
  const brand_id = searchParams.get('brand_id');
  const enabled_only = searchParams.get('enabled_only') === 'true';

  if (brand_id) {
    // Return KPI brand configs for this brand
    let configs = await prisma.kpiBrandConfig.findMany({
      where: {
        brand_id,
        ...(enabled_only ? { is_enabled: true } : {}),
        kpi_item: { is_active: true },
      },
      include: { kpi_item: true },
    });

    if (!enabled_only) {
      const allMasterKpis = await prisma.kpiItem.findMany({ where: { is_active: true } });
      const existingKpiIds = new Set(configs.map(c => c.kpi_item_id));
      const missingKpis = allMasterKpis.filter(k => !existingKpiIds.has(k.id));

      if (missingKpis.length > 0) {
        const brand = await prisma.brand.findUnique({ where: { id: brand_id } });
        if (brand) {
          await prisma.kpiBrandConfig.createMany({
            data: missingKpis.map(k => ({
              brand_id: brand.id,
              brand_name: brand.name,
              kpi_item_id: k.id,
              kpi_name: k.name,
              is_enabled: false,
            })),
          });

          configs = await prisma.kpiBrandConfig.findMany({
            where: { brand_id, kpi_item: { is_active: true } },
            include: { kpi_item: true },
          });
        }
      }
    }

    configs.sort((a, b) => a.kpi_item.order_num - b.kpi_item.order_num);

    return NextResponse.json(configs);
  }

  // Return all master KPI items
  const items = await prisma.kpiItem.findMany({
    where: { is_active: true },
    orderBy: { order_num: 'asc' },
  });
  return NextResponse.json(items);
}

export async function PATCH(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { brand_id, kpi_item_id, is_enabled } = await req.json();

  const config = await prisma.kpiBrandConfig.updateMany({
    where: { brand_id, kpi_item_id },
    data: { is_enabled },
  });

  return NextResponse.json(config);
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const category = String(body.category || '').trim();
  const description = body.description !== undefined && body.description !== null ? String(body.description) : null;
  const auto_source_role = body.auto_source_role ? String(body.auto_source_role) : null;

  if (!name || !category || (!body.unit && !body.unitType)) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  if (isOmzetLainnyaFixName(name)) {
    await ensureOmzetLainnyaFix();
    const canonical = await prisma.kpiItem.findUnique({ where: { id: OMZET_LAINNYA_FIX_ID } });
    return NextResponse.json(canonical);
  }

  const unitRes = syncUnitAndType(body.unit, body.unitType, name);
  if ('error' in unitRes) {
    return NextResponse.json({ error: unitRes.error }, { status: 400 });
  }

  if (body.metricCategory !== undefined && body.metricCategory !== null && body.metricCategory !== '') {
    if (!VALID_METRIC_CATEGORIES.has(String(body.metricCategory))) {
      return NextResponse.json({ error: 'metricCategory tidak valid' }, { status: 400 });
    }
  }
  const metricCategory = resolveMetricCategory(
    body.metricCategory ? String(body.metricCategory) : undefined,
    name
  );

  let rawDirection: string | undefined;
  if (body.scoringDirection !== undefined && body.scoringDirection !== null && body.scoringDirection !== '') {
    const sd = String(body.scoringDirection).trim().toUpperCase();
    if (!VALID_SCORING_DIRECTIONS.has(sd)) {
      return NextResponse.json({ error: 'scoringDirection tidak valid' }, { status: 400 });
    }
    rawDirection = sd;
  }

  const higher_is_better =
    rawDirection === 'LOWER_IS_BETTER'
      ? false
      : rawDirection === 'HIGHER_IS_BETTER'
        ? true
        : body.higher_is_better !== false;

  const scoringDirection: ScoringDirectionType = resolveScoringDirection(
    rawDirection,
    higher_is_better,
    metricCategory
  );

  const aggregateTargetCode =
    body.aggregateTargetCode !== undefined && body.aggregateTargetCode !== null
      ? String(body.aggregateTargetCode).trim() || null
      : null;

  const rawAgg = body.auto_aggregation ? String(body.auto_aggregation).trim().toLowerCase() : '';
  const auto_aggregation = (
    VALID_AGGREGATIONS.has(rawAgg)
      ? rawAgg
      : unitRes.unitType === 'DECIMAL' || unitRes.unitType === 'PERCENT'
        ? 'avg'
        : 'sum'
  ) as 'sum' | 'avg' | 'count';

  // Get current max order_num
  const lastKpi = await prisma.kpiItem.findFirst({
    orderBy: { order_num: 'desc' },
  });
  const order_num = (lastKpi?.order_num || 0) + 1;

  const id = crypto.randomUUID();

  // Store auto_sum config in platform field as JSON
  let platformData: string | null = null;
  if (category === 'auto_sum') {
    const platRes = buildAutoSumPlatformJson(body);
    if ('error' in platRes) {
      return NextResponse.json({ error: platRes.error }, { status: 400 });
    }
    platformData = platRes.platformData;
  }

  const newKpi = await prisma.kpiItem.create({
    data: {
      id,
      name,
      category: category as 'manual' | 'auto_daily_log' | 'auto_sum',
      unit: unitRes.unit,
      unitType: unitRes.unitType,
      metricCategory,
      scoringDirection,
      aggregateTargetCode,
      description,
      order_num,
      is_active: true,
      higher_is_better,
      auto_aggregation,
      auto_source_role,
      auto_source: category === 'auto_daily_log' ? `custom_${id}` : null,
      platform: platformData,
    },
  });

  return NextResponse.json(newKpi);
}

export async function PUT(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const id = String(body.id || '').trim();
  const name = String(body.name || '').trim();
  const category = String(body.category || '').trim();
  const description = body.description !== undefined ? (body.description !== null ? String(body.description) : null) : undefined;
  const auto_source_role = body.auto_source_role ? String(body.auto_source_role) : null;

  if (!id || !name || !category || (!body.unit && !body.unitType)) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const existing = await prisma.kpiItem.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'KPI item tidak ditemukan' }, { status: 404 });
  }

  if (isOmzetLainnyaFixName(name) && id !== OMZET_LAINNYA_FIX_ID) {
    await ensureOmzetLainnyaFix();
    return NextResponse.json({ error: 'Gunakan KPI "Omzet Lainnya FIX" yang sudah disediakan.' }, { status: 400 });
  }

  const isOmzetLainnyaFix = id === OMZET_LAINNYA_FIX_ID || isOmzetLainnyaFixName(name);

  const unitRes = syncUnitAndType(body.unit, body.unitType, name, {
    unit: existing.unit,
    unitType: existing.unitType,
  });
  if ('error' in unitRes) {
    return NextResponse.json({ error: unitRes.error }, { status: 400 });
  }

  if (body.metricCategory !== undefined && body.metricCategory !== null && body.metricCategory !== '') {
    if (!VALID_METRIC_CATEGORIES.has(String(body.metricCategory))) {
      return NextResponse.json({ error: 'metricCategory tidak valid' }, { status: 400 });
    }
  }
  const metricCategory: MetricCategoryType = body.metricCategory
    ? (String(body.metricCategory) as MetricCategoryType)
    : existing.metricCategory;

  let rawDirection: string | undefined;
  if (body.scoringDirection !== undefined && body.scoringDirection !== null && body.scoringDirection !== '') {
    const sd = String(body.scoringDirection).trim().toUpperCase();
    if (!VALID_SCORING_DIRECTIONS.has(sd)) {
      return NextResponse.json({ error: 'scoringDirection tidak valid' }, { status: 400 });
    }
    rawDirection = sd;
  } else if (
    (metricCategory === 'KPI_UTAMA' || metricCategory === 'OKR') &&
    existing.scoringDirection !== 'NO_SCORE' &&
    body.higher_is_better === undefined
  ) {
    rawDirection = existing.scoringDirection;
  }

  const higher_is_better =
    rawDirection === 'LOWER_IS_BETTER'
      ? false
      : rawDirection === 'HIGHER_IS_BETTER'
        ? true
        : body.higher_is_better !== undefined
          ? body.higher_is_better !== false
          : existing.higher_is_better;

  const scoringDirection: ScoringDirectionType = resolveScoringDirection(
    rawDirection,
    higher_is_better,
    metricCategory
  );

  const aggregateTargetCode =
    body.aggregateTargetCode !== undefined
      ? body.aggregateTargetCode !== null
        ? String(body.aggregateTargetCode).trim() || null
        : null
      : existing.aggregateTargetCode;

  // Store auto_sum config in platform field as JSON
  let platformData: string | null =
    existing.platform && !existing.platform.trim().startsWith('{') ? existing.platform : null;
  if (category === 'auto_sum') {
    const platRes = buildAutoSumPlatformJson(body);
    if ('error' in platRes) {
      return NextResponse.json({ error: platRes.error }, { status: 400 });
    }
    platformData = platRes.platformData;
  }

  // CRITICAL: NEVER overwrite existing.auto_source if it already has a non-empty auto_source!
  const nextAutoSource = isOmzetLainnyaFix
    ? OMZET_LAINNYA_FIX_SOURCE
    : existing.auto_source
      ? existing.auto_source
      : category === 'auto_daily_log'
        ? `custom_${id}`
        : null;

  const rawAgg = body.auto_aggregation ? String(body.auto_aggregation).trim().toLowerCase() : '';
  const nextAutoAggregation = VALID_AGGREGATIONS.has(rawAgg)
    ? (rawAgg as 'sum' | 'avg' | 'count')
    : undefined;

  // Update master KPI
  const updatedKpi = await prisma.kpiItem.update({
    where: { id },
    data: {
      name: isOmzetLainnyaFix ? OMZET_LAINNYA_FIX_NAME : name,
      category: isOmzetLainnyaFix ? 'auto_daily_log' : (category as 'manual' | 'auto_daily_log' | 'auto_sum'),
      unit: isOmzetLainnyaFix ? 'currency' : unitRes.unit,
      unitType: isOmzetLainnyaFix ? 'CURRENCY' : unitRes.unitType,
      metricCategory: isOmzetLainnyaFix ? 'KPI_UTAMA' : metricCategory,
      scoringDirection: isOmzetLainnyaFix ? 'HIGHER_IS_BETTER' : scoringDirection,
      aggregateTargetCode: isOmzetLainnyaFix ? null : aggregateTargetCode,
      description: isOmzetLainnyaFix
        ? 'KPI omzet lainnya yang diambil dari Daily Log sore.'
        : description !== undefined
          ? description
          : existing.description,
      higher_is_better: isOmzetLainnyaFix ? true : higher_is_better,
      auto_source_role: isOmzetLainnyaFix ? 'brand_manager' : auto_source_role,
      auto_source: nextAutoSource,
      auto_aggregation: isOmzetLainnyaFix ? 'sum' : nextAutoAggregation,
      platform: isOmzetLainnyaFix ? null : platformData,
    },
  });

  // Update denormalized kpi_name in all brand configs
  await prisma.kpiBrandConfig.updateMany({
    where: { kpi_item_id: id },
    data: { kpi_name: isOmzetLainnyaFix ? OMZET_LAINNYA_FIX_NAME : name },
  });

  return NextResponse.json(updatedKpi);
}

export async function DELETE(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user || !['owner', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Missing KPI item id' }, { status: 400 });
  }

  if (id === OMZET_LAINNYA_FIX_ID) {
    return NextResponse.json({ error: 'KPI "Omzet Lainnya FIX" wajib dipertahankan dan tidak bisa dihapus.' }, { status: 400 });
  }

  // Delete related records first
  await prisma.kpiDailySnapshot.deleteMany({ where: { kpi_item_id: id } });
  await prisma.kpiWeeklyTarget.deleteMany({ where: { kpi_item_id: id } });
  await prisma.kpiBrandConfig.deleteMany({ where: { kpi_item_id: id } });

  // Soft-delete: mark as inactive (or hard delete if preferred)
  await prisma.kpiItem.update({
    where: { id },
    data: { is_active: false },
  });

  return NextResponse.json({ success: true, message: 'KPI item berhasil dihapus' });
}
