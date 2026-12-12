import { Prisma, type PrismaClient } from '@prisma/client';
import {
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

export interface ClassificationSpec {
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  unitType: UnitTypeValue;
  higher_is_better: boolean;
  unit: 'currency' | 'number' | 'percent';
  auto_aggregation?: 'sum' | 'avg';
  aggregateTargetCode?: string | null;
  platform?: string;
}

export function classifyKpiByName(
  name: string,
  current?: {
    unit?: string;
    category?: string;
    higher_is_better?: boolean;
    auto_aggregation?: string;
    platform?: string | null;
  }
): ClassificationSpec {
  const n = name.trim().toLowerCase();

  // Total Konten Publish (auto_sum aggregator for upload daily metrics)
  if (/^(total\s*)?konten\s*publish$/i.test(n)) {
    return {
      metricCategory: 'KPI_UTAMA',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'INTEGER',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
      platform: JSON.stringify({ formula: 'aggregate_target', target_code: 'TOTAL_KONTEN_PUBLISH', kpi_names: '' }),
    };
  }

  // Info Only: Spend Iklan / Biaya Marketing (reference only, never scored green/red)
  if (/^(iklan\s*spend|spend\s*iklan|spending\s*iklan|biaya\s*marketing)/i.test(n)) {
    return {
      metricCategory: 'INFO_ONLY',
      scoringDirection: 'NO_SCORE',
      unitType: 'CURRENCY',
      higher_is_better: false,
      unit: 'currency',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }

  // Lower-is-better KPI Utama (ACOS, Persentase Iklan, Rasio Batal/Retur)
  if (/(^acos\b|persentase\s*iklan|rasio\s*batal|rasio\s*retur|retur\s*%)/i.test(n)) {
    return {
      metricCategory: 'KPI_UTAMA',
      scoringDirection: 'LOWER_IS_BETTER',
      unitType: 'PERCENT',
      higher_is_better: false,
      unit: 'percent',
      auto_aggregation: 'avg',
      aggregateTargetCode: null,
    };
  }

  // Upload metrics feeding Total Konten Publish
  if (
    /^(upload\s*(reels|feed|story|tik\s*tok|shopee)|feed\s*upload)/i.test(n)
  ) {
    return {
      metricCategory: 'DAILY_ACTIVITY',
      scoringDirection: 'NO_SCORE',
      unitType: 'INTEGER',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: 'sum',
      aggregateTargetCode: 'TOTAL_KONTEN_PUBLISH',
    };
  }

  // Other Daily Activity (Editing, Follow-up, Upload Konten Affiliate, Order Selesai/Cancel, Produk Terjual)
  if (
    /editing|follow-?up|upload\s*konten|order\s*selesai|order\s*cancel|produk\s*terjual/i.test(n)
  ) {
    return {
      metricCategory: 'DAILY_ACTIVITY',
      scoringDirection: 'NO_SCORE',
      unitType: 'INTEGER',
      higher_is_better: !/cancel/.test(n),
      unit: 'number',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }

  // Project / Initiative metrics
  if (
    /photoshoot|ngonten|campaign\s*aktif|campaign\s*yang\s*didaftarkan|bundling|event\s*&?\s*komunitas|pop\s*up\s*booth/i.test(n)
  ) {
    return {
      metricCategory: 'PROJECT',
      scoringDirection: 'NO_SCORE',
      unitType: 'INTEGER',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }

  // OKR metrics (Quarterly 90-day focus or new growth breakthroughs)
  if (/kontribusi\s*om[sz]et\s*pr/i.test(n)) {
    return {
      metricCategory: 'OKR',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'CURRENCY',
      higher_is_better: true,
      unit: 'currency',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }
  if (/affiliator|affiliate|sku\s*release|konten\s*signature|kol\/?influencer/i.test(n)) {
    return {
      metricCategory: 'OKR',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'INTEGER',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: /aktif/.test(n) ? 'avg' : 'sum',
      aggregateTargetCode: null,
    };
  }

  // Ratio / ROAS / Rating KPI Utama
  if (/roas|rating/i.test(n)) {
    return {
      metricCategory: 'KPI_UTAMA',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'DECIMAL',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: 'avg',
      aggregateTargetCode: null,
    };
  }

  // Currency Sales KPI Utama (GMV, Omzet Shopee/TikTok/Lainnya)
  if (/gmv|om[sz]et|revenue/i.test(n) || current?.unit === 'currency') {
    return {
      metricCategory: 'KPI_UTAMA',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'CURRENCY',
      higher_is_better: true,
      unit: 'currency',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }

  // Integer Medsos / Order KPI Utama
  if (/order|jangkauan|follower|viewer|reach|impresi|impression/i.test(n)) {
    return {
      metricCategory: 'KPI_UTAMA',
      scoringDirection: 'HIGHER_IS_BETTER',
      unitType: 'INTEGER',
      higher_is_better: true,
      unit: 'number',
      auto_aggregation: 'sum',
      aggregateTargetCode: null,
    };
  }

  // Default preserve unit mapping cleanly
  const isPercent = current?.unit === 'percent' || /%/.test(n);
  return {
    metricCategory: 'KPI_UTAMA',
    scoringDirection: current?.higher_is_better === false ? 'LOWER_IS_BETTER' : 'HIGHER_IS_BETTER',
    unitType: isPercent ? 'PERCENT' : 'INTEGER',
    higher_is_better: current?.higher_is_better !== false,
    unit: isPercent ? 'percent' : 'number',
    aggregateTargetCode: null,
  };
}

interface DuplicateGroupRule {
  label: string;
  canonicalName: string;
  matcher: (name: string) => boolean;
}

const DUPLICATE_RULES: DuplicateGroupRule[] = [
  {
    label: 'Upload TikTok Video',
    canonicalName: 'Upload Tiktok Video',
    matcher: (name) => /^upload\s*tik\s*tok(\s*video)?$/i.test(name.trim()),
  },
  {
    label: 'Upload Feed',
    canonicalName: 'Upload Feed',
    matcher: (name) => /^(upload\s*feed|feed\s*upload)$/i.test(name.trim()),
  },
];

export interface KpiLayerMigrationResult {
  merged_duplicates: { group: string; kept_id: string; deactivated_ids: string[]; standups_migrated: number }[];
  classified_count: number;
  ensured_kpis: string[];
  enabled_total_konten_brands: number;
}

export async function runKpiLayerMigration(prismaClient: PrismaClient): Promise<KpiLayerMigrationResult> {
  const mergedDuplicates: KpiLayerMigrationResult['merged_duplicates'] = [];

  // 1. Merge duplicate upload KPIs safely without double-counting
  for (const rule of DUPLICATE_RULES) {
    const matches = await prismaClient.kpiItem.findMany({
      where: { is_active: true },
      orderBy: { order_num: 'asc' },
    });
    const candidates = matches.filter((m) => rule.matcher(m.name));
    if (candidates.length <= 1) {
      if (candidates.length === 1 && candidates[0].name !== rule.canonicalName) {
        await prismaClient.kpiItem.update({
          where: { id: candidates[0].id },
          data: { name: rule.canonicalName },
        });
      }
      continue;
    }

    // Prefer exact canonical name, then non-legacy auto_daily_log, then lowest order_num
    candidates.sort((a, b) => {
      const aExact = a.name.toLowerCase() === rule.canonicalName.toLowerCase() ? 0 : 1;
      const bExact = b.name.toLowerCase() === rule.canonicalName.toLowerCase() ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const aAuto = a.category === 'auto_daily_log' ? 0 : 1;
      const bAuto = b.category === 'auto_daily_log' ? 0 : 1;
      if (aAuto !== bAuto) return aAuto - bAuto;
      return a.order_num - b.order_num;
    });

    const canonical = candidates[0];
    const duplicates = candidates.slice(1);
    const deactivatedIds: string[] = [];
    let standupsMigrated = 0;

    await prismaClient.$transaction(async (tx) => {
      if (canonical.name !== rule.canonicalName) {
        await tx.kpiItem.update({ where: { id: canonical.id }, data: { name: rule.canonicalName } });
        await tx.kpiBrandConfig.updateMany({
          where: { kpi_item_id: canonical.id },
          data: { kpi_name: rule.canonicalName },
        });
      }

      for (const dup of duplicates) {
        // Re-key KpiBrandConfig
        const dupConfigs = await tx.kpiBrandConfig.findMany({ where: { kpi_item_id: dup.id } });
        for (const dc of dupConfigs) {
          const existingCanonicalCfg = await tx.kpiBrandConfig.findUnique({
            where: { brand_id_kpi_item_id: { brand_id: dc.brand_id, kpi_item_id: canonical.id } },
          });
          if (!existingCanonicalCfg) {
            await tx.kpiBrandConfig.update({
              where: { id: dc.id },
              data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName },
            });
          } else {
            if (!existingCanonicalCfg.is_enabled && dc.is_enabled) {
              await tx.kpiBrandConfig.update({
                where: { id: existingCanonicalCfg.id },
                data: { is_enabled: true },
              });
            }
            await tx.kpiBrandConfig.delete({ where: { id: dc.id } });
          }
        }

        // Re-key KpiWeeklyTarget
        const dupWeekly = await tx.kpiWeeklyTarget.findMany({ where: { kpi_item_id: dup.id } });
        for (const wt of dupWeekly) {
          const existing = await tx.kpiWeeklyTarget.findUnique({
            where: {
              brand_id_week_label_kpi_item_id: {
                brand_id: wt.brand_id,
                week_label: wt.week_label,
                kpi_item_id: canonical.id,
              },
            },
          });
          if (!existing) {
            await tx.kpiWeeklyTarget.update({
              where: { id: wt.id },
              data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName },
            });
          } else {
            await tx.kpiWeeklyTarget.delete({ where: { id: wt.id } });
          }
        }

        // Re-key KpiAnnualTarget
        const dupAnnual = await tx.kpiAnnualTarget.findMany({ where: { kpi_item_id: dup.id } });
        for (const at of dupAnnual) {
          const existing = await tx.kpiAnnualTarget.findUnique({
            where: {
              brand_id_year_kpi_item_id: {
                brand_id: at.brand_id,
                year: at.year,
                kpi_item_id: canonical.id,
              },
            },
          });
          if (!existing) {
            await tx.kpiAnnualTarget.update({
              where: { id: at.id },
              data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName },
            });
          } else {
            await tx.kpiAnnualTarget.delete({ where: { id: at.id } });
          }
        }

        // Re-key KpiDailySnapshot
        const dupSnapshots = await tx.kpiDailySnapshot.findMany({ where: { kpi_item_id: dup.id } });
        for (const snap of dupSnapshots) {
          const existing = await tx.kpiDailySnapshot.findUnique({
            where: {
              brand_id_snapshot_date_kpi_item_id: {
                brand_id: snap.brand_id,
                snapshot_date: snap.snapshot_date,
                kpi_item_id: canonical.id,
              },
            },
          });
          if (!existing) {
            await tx.kpiDailySnapshot.update({
              where: { id: snap.id },
              data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName },
            });
          } else {
            await tx.kpiDailySnapshot.delete({ where: { id: snap.id } });
          }
        }

        // Merge Standup.daily_log keys without double counting
        if (dup.auto_source && canonical.auto_source && dup.auto_source !== canonical.auto_source) {
          const standups = await tx.standup.findMany({
            where: { session: 'sore' },
            select: { id: true, daily_log: true },
          });
          for (const st of standups) {
            const log = (st.daily_log && typeof st.daily_log === 'object' ? { ...st.daily_log } : {}) as Record<string, unknown>;
            if (log[dup.auto_source] === undefined) continue;
            if (log[canonical.auto_source] === undefined || log[canonical.auto_source] === '' || log[canonical.auto_source] === null) {
              log[canonical.auto_source] = log[dup.auto_source];
            }
            delete log[dup.auto_source];
            await tx.standup.update({
              where: { id: st.id },
              data: { daily_log: log as Prisma.InputJsonValue },
            });
            standupsMigrated++;
          }
        }

        await tx.kpiItem.update({ where: { id: dup.id }, data: { is_active: false } });
        deactivatedIds.push(dup.id);
      }
    });

    if (deactivatedIds.length > 0) {
      mergedDuplicates.push({
        group: rule.label,
        kept_id: canonical.id,
        deactivated_ids: deactivatedIds,
        standups_migrated: standupsMigrated,
      });
    }
  }

  // 2. Classify all active KpiItem records safely
  const activeItems = await prismaClient.kpiItem.findMany({ where: { is_active: true } });
  let classifiedCount = 0;
  for (const item of activeItems) {
    const spec = classifyKpiByName(item.name, {
      unit: item.unit,
      category: item.category,
      higher_is_better: item.higher_is_better,
      auto_aggregation: item.auto_aggregation,
      platform: item.platform,
    });
    await prismaClient.kpiItem.update({
      where: { id: item.id },
      data: {
        metricCategory: spec.metricCategory,
        scoringDirection: spec.scoringDirection,
        unitType: spec.unitType,
        higher_is_better: spec.higher_is_better,
        unit: spec.unit,
        aggregateTargetCode: spec.aggregateTargetCode ?? null,
        ...(spec.auto_aggregation ? { auto_aggregation: spec.auto_aggregation } : {}),
        ...(spec.platform ? { platform: spec.platform } : {}),
      },
    });
    classifiedCount++;
  }

  // 3. Ensure canonical "Total Konten Publish" auto_sum KPI exists and is enabled for brands with upload KPIs
  const ensuredKpis: string[] = [];
  const existingPublish = await prismaClient.kpiItem.findFirst({
    where: {
      is_active: true,
      OR: [{ id: 'kpi-total-konten-publish' }, { name: { equals: 'Total Konten Publish', mode: 'insensitive' } }, { name: { equals: 'Konten Publish', mode: 'insensitive' } }],
    },
  });

  const publishConfigJson = JSON.stringify({ formula: 'aggregate_target', target_code: 'TOTAL_KONTEN_PUBLISH', kpi_names: '' });
  const publishKpi = existingPublish
    ? await prismaClient.kpiItem.update({
        where: { id: existingPublish.id },
        data: {
          name: 'Total Konten Publish',
          category: 'auto_sum',
          metricCategory: 'KPI_UTAMA',
          scoringDirection: 'HIGHER_IS_BETTER',
          unitType: 'INTEGER',
          unit: 'number',
          auto_aggregation: 'sum',
          higher_is_better: true,
          platform: publishConfigJson,
        },
      })
    : await prismaClient.kpiItem.create({
        data: {
          id: 'kpi-total-konten-publish',
          name: 'Total Konten Publish',
          category: 'auto_sum',
          auto_source_role: 'creative',
          auto_aggregation: 'sum',
          unit: 'number',
          unitType: 'INTEGER',
          metricCategory: 'KPI_UTAMA',
          scoringDirection: 'HIGHER_IS_BETTER',
          higher_is_better: true,
          platform: publishConfigJson,
          order_num: 12,
          is_active: true,
          description: 'Total akumulasi seluruh upload konten harian (Reels, Feed, Story, TikTok Video, Shopee Video).',
        },
      });
  ensuredKpis.push(publishKpi.name);

  // Ensure ACOS exists if no ACOS / Persentase Iklan KPI is active
  const existingAcos = await prismaClient.kpiItem.findFirst({
    where: {
      is_active: true,
      OR: [{ id: 'kpi-acos' }, { name: { contains: 'acos', mode: 'insensitive' } }, { name: { equals: 'Persentase Iklan', mode: 'insensitive' } }],
    },
  });
  if (!existingAcos) {
    const acos = await prismaClient.kpiItem.upsert({
      where: { id: 'kpi-acos' },
      update: {
        is_active: true,
        metricCategory: 'KPI_UTAMA',
        scoringDirection: 'LOWER_IS_BETTER',
        unitType: 'PERCENT',
        unit: 'percent',
        higher_is_better: false,
        auto_aggregation: 'avg',
      },
      create: {
        id: 'kpi-acos',
        name: 'ACOS',
        category: 'auto_daily_log',
        auto_source_role: 'admin_marketplace',
        auto_source: 'acos',
        auto_aggregation: 'avg',
        unit: 'percent',
        unitType: 'PERCENT',
        metricCategory: 'KPI_UTAMA',
        scoringDirection: 'LOWER_IS_BETTER',
        higher_is_better: false,
        order_num: 13,
        is_active: true,
        description: 'Advertising Cost of Sales (%) — makin kecil makin efisien (<= Target = hijau).',
      },
    });
    ensuredKpis.push(acos.name);
  }

  // Enable Total Konten Publish on active brands that have upload sources enabled
  const brandsWithUploads = await prismaClient.kpiBrandConfig.findMany({
    where: {
      is_enabled: true,
      kpi_item: { is_active: true, aggregateTargetCode: 'TOTAL_KONTEN_PUBLISH' },
    },
    select: { brand_id: true, brand_name: true },
    distinct: ['brand_id'],
  });

  let enabledTotalKontenBrands = 0;
  for (const b of brandsWithUploads) {
    await prismaClient.kpiBrandConfig.upsert({
      where: { brand_id_kpi_item_id: { brand_id: b.brand_id, kpi_item_id: publishKpi.id } },
      update: { is_enabled: true, kpi_name: publishKpi.name, brand_name: b.brand_name },
      create: {
        brand_id: b.brand_id,
        brand_name: b.brand_name,
        kpi_item_id: publishKpi.id,
        kpi_name: publishKpi.name,
        is_enabled: true,
      },
    });
    enabledTotalKontenBrands++;
  }

  return {
    merged_duplicates: mergedDuplicates,
    classified_count: classifiedCount,
    ensured_kpis: ensuredKpis,
    enabled_total_konten_brands: enabledTotalKontenBrands,
  };
}
