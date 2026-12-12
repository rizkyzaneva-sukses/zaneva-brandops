// Idempotent 3-Layer KPI classification & duplicate upload cleanup migration
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function classifyKpiByName(name, current) {
  const n = String(name || '').trim().toLowerCase();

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

  if (/^(upload\s*(reels|feed|story|tik\s*tok|shopee)|feed\s*upload)/i.test(n)) {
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

  if (/editing|follow-?up|upload\s*konten|order\s*selesai|order\s*cancel|produk\s*terjual/i.test(n)) {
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

  if (/photoshoot|ngonten|campaign\s*aktif|campaign\s*yang\s*didaftarkan|bundling|event\s*&?\s*komunitas|pop\s*up\s*booth/i.test(n)) {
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

  if (/gmv|om[sz]et|revenue/i.test(n) || current.unit === 'currency') {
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

  const isPercent = current.unit === 'percent' || /%/.test(n);
  return {
    metricCategory: 'KPI_UTAMA',
    scoringDirection: current.higher_is_better === false ? 'LOWER_IS_BETTER' : 'HIGHER_IS_BETTER',
    unitType: isPercent ? 'PERCENT' : 'INTEGER',
    higher_is_better: current.higher_is_better !== false,
    unit: isPercent ? 'percent' : 'number',
    aggregateTargetCode: null,
  };
}

const DUPLICATE_RULES = [
  {
    label: 'Upload TikTok Video',
    canonicalName: 'Upload Tiktok Video',
    matcher: (name) => /^upload\s*tik\s*tok(\s*video)?$/i.test(String(name || '').trim()),
  },
  {
    label: 'Upload Feed',
    canonicalName: 'Upload Feed',
    matcher: (name) => /^(upload\s*feed|feed\s*upload)$/i.test(String(name || '').trim()),
  },
];

async function main() {
  let mergedCount = 0;

  for (const rule of DUPLICATE_RULES) {
    const active = await prisma.kpiItem.findMany({ where: { is_active: true }, orderBy: { order_num: 'asc' } });
    const candidates = active.filter((m) => rule.matcher(m.name));
    if (candidates.length <= 1) {
      if (candidates.length === 1 && candidates[0].name !== rule.canonicalName) {
        await prisma.kpiItem.update({ where: { id: candidates[0].id }, data: { name: rule.canonicalName } });
      }
      continue;
    }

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

    await prisma.$transaction(async (tx) => {
      if (canonical.name !== rule.canonicalName) {
        await tx.kpiItem.update({ where: { id: canonical.id }, data: { name: rule.canonicalName } });
        await tx.kpiBrandConfig.updateMany({ where: { kpi_item_id: canonical.id }, data: { kpi_name: rule.canonicalName } });
      }
      for (const dup of duplicates) {
        const dupConfigs = await tx.kpiBrandConfig.findMany({ where: { kpi_item_id: dup.id } });
        for (const dc of dupConfigs) {
          const exists = await tx.kpiBrandConfig.findUnique({
            where: { brand_id_kpi_item_id: { brand_id: dc.brand_id, kpi_item_id: canonical.id } },
          });
          if (!exists) {
            await tx.kpiBrandConfig.update({ where: { id: dc.id }, data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName } });
          } else {
            if (!exists.is_enabled && dc.is_enabled) {
              await tx.kpiBrandConfig.update({ where: { id: exists.id }, data: { is_enabled: true } });
            }
            await tx.kpiBrandConfig.delete({ where: { id: dc.id } });
          }
        }
        const dupWeekly = await tx.kpiWeeklyTarget.findMany({ where: { kpi_item_id: dup.id } });
        for (const wt of dupWeekly) {
          const exists = await tx.kpiWeeklyTarget.findUnique({
            where: { brand_id_week_label_kpi_item_id: { brand_id: wt.brand_id, week_label: wt.week_label, kpi_item_id: canonical.id } },
          });
          if (!exists) await tx.kpiWeeklyTarget.update({ where: { id: wt.id }, data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName } });
          else await tx.kpiWeeklyTarget.delete({ where: { id: wt.id } });
        }
        const dupAnnual = await tx.kpiAnnualTarget.findMany({ where: { kpi_item_id: dup.id } });
        for (const at of dupAnnual) {
          const exists = await tx.kpiAnnualTarget.findUnique({
            where: { brand_id_year_kpi_item_id: { brand_id: at.brand_id, year: at.year, kpi_item_id: canonical.id } },
          });
          if (!exists) await tx.kpiAnnualTarget.update({ where: { id: at.id }, data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName } });
          else await tx.kpiAnnualTarget.delete({ where: { id: at.id } });
        }
        const dupSnaps = await tx.kpiDailySnapshot.findMany({ where: { kpi_item_id: dup.id } });
        for (const snap of dupSnaps) {
          const exists = await tx.kpiDailySnapshot.findUnique({
            where: { brand_id_snapshot_date_kpi_item_id: { brand_id: snap.brand_id, snapshot_date: snap.snapshot_date, kpi_item_id: canonical.id } },
          });
          if (!exists) await tx.kpiDailySnapshot.update({ where: { id: snap.id }, data: { kpi_item_id: canonical.id, kpi_name: rule.canonicalName } });
          else await tx.kpiDailySnapshot.delete({ where: { id: snap.id } });
        }
        if (dup.auto_source && canonical.auto_source && dup.auto_source !== canonical.auto_source) {
          const standups = await tx.standup.findMany({ where: { session: 'sore' }, select: { id: true, daily_log: true } });
          for (const st of standups) {
            const log = st.daily_log && typeof st.daily_log === 'object' ? Object.assign({}, st.daily_log) : {};
            if (log[dup.auto_source] === undefined) continue;
            if (log[canonical.auto_source] === undefined || log[canonical.auto_source] === '' || log[canonical.auto_source] === null) {
              log[canonical.auto_source] = log[dup.auto_source];
            }
            delete log[dup.auto_source];
            await tx.standup.update({ where: { id: st.id }, data: { daily_log: log } });
          }
        }
        await tx.kpiItem.update({ where: { id: dup.id }, data: { is_active: false } });
        mergedCount++;
      }
    });
  }

  const items = await prisma.kpiItem.findMany({ where: { is_active: true } });
  let classified = 0;
  for (const item of items) {
    const spec = classifyKpiByName(item.name, item);
    await prisma.kpiItem.update({
      where: { id: item.id },
      data: {
        metricCategory: spec.metricCategory,
        scoringDirection: spec.scoringDirection,
        unitType: spec.unitType,
        higher_is_better: spec.higher_is_better,
        unit: spec.unit,
        aggregateTargetCode: spec.aggregateTargetCode || null,
        ...(spec.auto_aggregation ? { auto_aggregation: spec.auto_aggregation } : {}),
        ...(spec.platform ? { platform: spec.platform } : {}),
      },
    });
    classified++;
  }

  const publishConfigJson = JSON.stringify({ formula: 'aggregate_target', target_code: 'TOTAL_KONTEN_PUBLISH', kpi_names: '' });
  const existingPublish = await prisma.kpiItem.findFirst({
    where: {
      is_active: true,
      OR: [{ id: 'kpi-total-konten-publish' }, { name: { equals: 'Total Konten Publish', mode: 'insensitive' } }, { name: { equals: 'Konten Publish', mode: 'insensitive' } }],
    },
  });
  const publishKpi = existingPublish
    ? await prisma.kpiItem.update({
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
    : await prisma.kpiItem.create({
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
          description: 'Total akumulasi seluruh upload konten harian.',
        },
      });

  const existingAcos = await prisma.kpiItem.findFirst({
    where: {
      is_active: true,
      OR: [{ id: 'kpi-acos' }, { name: { contains: 'acos', mode: 'insensitive' } }, { name: { equals: 'Persentase Iklan', mode: 'insensitive' } }],
    },
  });
  if (!existingAcos) {
    await prisma.kpiItem.upsert({
      where: { id: 'kpi-acos' },
      update: { is_active: true, metricCategory: 'KPI_UTAMA', scoringDirection: 'LOWER_IS_BETTER', unitType: 'PERCENT', unit: 'percent', higher_is_better: false, auto_aggregation: 'avg' },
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
        description: 'Advertising Cost of Sales (%) — makin kecil makin efisien.',
      },
    });
  }

  const brandsWithUploads = await prisma.kpiBrandConfig.findMany({
    where: { is_enabled: true, kpi_item: { is_active: true, aggregateTargetCode: 'TOTAL_KONTEN_PUBLISH' } },
    select: { brand_id: true, brand_name: true },
    distinct: ['brand_id'],
  });
  for (const b of brandsWithUploads) {
    await prisma.kpiBrandConfig.upsert({
      where: { brand_id_kpi_item_id: { brand_id: b.brand_id, kpi_item_id: publishKpi.id } },
      update: { is_enabled: true, kpi_name: publishKpi.name, brand_name: b.brand_name },
      create: { brand_id: b.brand_id, brand_name: b.brand_name, kpi_item_id: publishKpi.id, kpi_name: publishKpi.name, is_enabled: true },
    });
  }

  console.log(`✅ KPI 3-Layer migration complete: mergedDuplicates=${mergedCount}, classified=${classified}`);
}

main()
  .catch((e) => {
    console.error('KPI layer migration failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
