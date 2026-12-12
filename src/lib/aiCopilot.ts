import { prisma } from '@/lib/prisma';
import {
  aggregateKpi,
  evaluateMetricScore,
  formatMetricValue,
  getPeriodsForMonth,
  getPreviousWeek,
  hasNumericValue,
  normalizeActionItems,
  normalizeDivisionContributions,
  normalizeRootCauseItems,
  parseBusinessDate,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  toDateOnly,
  type MetricCategoryType,
  type UnitTypeValue,
} from '@/lib/utils';
import {
  DEFAULT_ZANEVA_KNOWLEDGE_BASE,
  normalizeAiAnalysis,
  stripBoldSyntax,
  type AiAnalysisResult,
  type AiCopilotConfigPublic,
  type DeckContextResponse,
} from '@/lib/aiCopilotShared';

export interface AiCopilotServerConfig {
  enabled: boolean;
  provider: string;
  baseUrl: string;
  apiKey: string;
  apiKeySource: 'db' | 'env' | 'none';
  model: string;
  knowledgeBase: string;
  updatedBy: string | null;
  updatedAt: string;
}

export interface OpenRouterChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface WeeklyReportLike {
  id: string;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start: Date | string;
  week_end: Date | string;
  status: string;
  kpis: unknown;
  highlights?: string | null;
  lowlights?: string | null;
  root_cause?: string | null;
  root_cause_items?: unknown;
  division_contributions?: unknown;
  action_plan?: string | null;
  eskalasi?: string | null;
  action_items?: unknown;
}

export interface MonthlyReportLike {
  id: string;
  brand_id: string;
  brand_name: string;
  month_label: string;
  month_year: string;
  status: string;
  scorecard: unknown;
  keberhasilan?: string | null;
  kegagalan?: string | null;
  insight_kompetitor?: string | null;
  rencana_strategis?: string | null;
  action_items?: unknown;
}

interface KpiMetaItem {
  id: string;
  name: string;
  metricCategory: string;
  scoringDirection: string;
  unitType: string;
  higher_is_better: boolean;
}

export async function getAiCopilotConfigServer(): Promise<AiCopilotServerConfig> {
  let row: {
    enabled: boolean;
    provider: string;
    base_url: string;
    api_key: string | null;
    model: string;
    knowledge_base: string | null;
    updated_by: string | null;
    updated_at: Date;
  } | null = null;

  try {
    row = await prisma.aiCopilotConfig.findUnique({ where: { id: 'default' } });
  } catch {
    row = null;
  }

  const dbKey = String(row?.api_key || '').trim();
  const envKey = String(process.env.OPENROUTER_API_KEY || '').trim();
  const apiKey = dbKey || envKey;
  const apiKeySource: 'db' | 'env' | 'none' = dbKey ? 'db' : envKey ? 'env' : 'none';

  const baseUrl =
    String(row?.base_url || '').trim() ||
    String(process.env.OPENROUTER_BASE_URL || '').trim() ||
    'https://openrouter.ai/api/v1';

  const model =
    String(row?.model || '').trim() ||
    String(process.env.OPENROUTER_MODEL || '').trim() ||
    'google/gemini-2.5-flash';

  const knowledgeBase =
    String(row?.knowledge_base || '').trim() || DEFAULT_ZANEVA_KNOWLEDGE_BASE;

  return {
    enabled: row ? Boolean(row.enabled) : true,
    provider: String(row?.provider || '').trim() || 'openrouter',
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    apiKeySource,
    model,
    knowledgeBase,
    updatedBy: row?.updated_by ?? null,
    updatedAt: row?.updated_at ? row.updated_at.toISOString() : '',
  };
}

export function maskApiKey(apiKey: string): string {
  const trimmed = String(apiKey || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) {
    const tail = trimmed.length > 4 ? trimmed.slice(-4) : '';
    return `••••${tail}`;
  }
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

export function toPublicAiConfig(cfg: AiCopilotServerConfig): AiCopilotConfigPublic {
  return {
    enabled: cfg.enabled,
    provider: cfg.provider,
    base_url: cfg.baseUrl,
    model: cfg.model,
    knowledge_base: cfg.knowledgeBase,
    has_api_key: Boolean(cfg.apiKey),
    api_key_source: cfg.apiKeySource,
    api_key_preview: maskApiKey(cfg.apiKey),
    updated_by: cfg.updatedBy,
    updated_at: cfg.updatedAt,
  };
}

export async function callOpenRouterChat(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: OpenRouterChatMessage[];
  maxTokens?: number;
  temperature?: number;
}): Promise<{ content: string; model: string }> {
  const apiKey = String(params.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('API Key OpenRouter belum diatur.');
  }

  const baseUrl = String(params.baseUrl || 'https://openrouter.ai/api/v1').trim().replace(/\/+$/, '');
  const model = String(params.model || 'google/gemini-2.5-flash').trim();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXTAUTH_URL || 'https://zaneva-brandops.local',
        'X-Title': 'ZANEVA BrandOps',
      },
      body: JSON.stringify({
        model,
        messages: params.messages,
        max_tokens: params.maxTokens ?? 2200,
        temperature: params.temperature ?? 0.25,
      }),
      signal: controller.signal,
    });

    const rawText = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errObj = parsed?.error as Record<string, unknown> | undefined;
      const upstreamMsg = String(errObj?.message || parsed?.message || rawText || '').trim().slice(0, 260);
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `Autentikasi OpenRouter gagal (${res.status}): API Key tidak valid atau akses ditolak.${upstreamMsg ? ` (${upstreamMsg})` : ''}`
        );
      }
      if (res.status === 402) {
        throw new Error(
          `Saldo/kredit OpenRouter tidak mencukupi (402). Silakan isi kredit atau pilih model hemat.${upstreamMsg ? ` (${upstreamMsg})` : ''}`
        );
      }
      if (res.status === 404) {
        throw new Error(
          `Model "${model}" atau endpoint OpenRouter tidak ditemukan (404). Periksa nama model dan Base URL.${upstreamMsg ? ` (${upstreamMsg})` : ''}`
        );
      }
      if (res.status === 429) {
        throw new Error(
          `Batas rate limit OpenRouter tercapai (429). Tunggu beberapa saat lalu coba lagi.${upstreamMsg ? ` (${upstreamMsg})` : ''}`
        );
      }
      throw new Error(`OpenRouter mengembalikan error HTTP ${res.status}${upstreamMsg ? `: ${upstreamMsg}` : '.'}`);
    }

    const choices = Array.isArray(parsed?.choices) ? (parsed.choices as Record<string, unknown>[]) : [];
    const message = choices[0]?.message as Record<string, unknown> | undefined;
    const rawContent = message?.content;

    let text = '';
    if (typeof rawContent === 'string') {
      text = rawContent.trim();
    } else if (Array.isArray(rawContent)) {
      text = rawContent
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
            return (part as { text: string }).text;
          }
          return '';
        })
        .join('')
        .trim();
    }

    if (!text) {
      throw new Error('OpenRouter mengembalikan respons kosong. Silakan coba lagi atau ganti model.');
    }

    return {
      content: text,
      model: String(parsed?.model || model),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Permintaan ke OpenRouter timeout setelah 45 detik. Silakan coba lagi atau gunakan model yang lebih cepat.');
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('Gagal menghubungi server OpenRouter.');
  } finally {
    clearTimeout(timeout);
  }
}

function getShortWeekLabel(weekLabel: string): string {
  const m = String(weekLabel || '').trim().match(/^(W\d+)/i);
  return m ? m[1].toUpperCase() : String(weekLabel || '').split(' ')[0] || weekLabel;
}

function getPreviousMonthYear(monthYear: string): string {
  const [yStr, mStr] = String(monthYear || '').split('-');
  let y = parseInt(yStr, 10);
  let m = parseInt(mStr, 10) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    return monthYear;
  }
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export async function buildReportDeckContext(params: {
  mode: 'weekly' | 'monthly';
  report: WeeklyReportLike | MonthlyReportLike;
}): Promise<Pick<DeckContextResponse, 'trends' | 'daily_activity_summary'>> {
  const { mode, report } = params;

  const currentRows = (
    mode === 'weekly'
      ? Array.isArray((report as WeeklyReportLike).kpis)
        ? (report as WeeklyReportLike).kpis
        : []
      : Array.isArray((report as MonthlyReportLike).scorecard)
        ? (report as MonthlyReportLike).scorecard
        : []
  ) as { kpi_item_id?: string; kpi_name?: string; actual?: unknown; actual_monthly?: unknown }[];

  const canonicalById = new Map<string, string>();
  const canonicalByLower = new Map<string, string>();
  for (const r of currentRows) {
    const name = String(r.kpi_name || '').trim();
    if (!name) continue;
    if (r.kpi_item_id) canonicalById.set(r.kpi_item_id, name);
    canonicalByLower.set(name.toLowerCase(), name);
  }

  const resolveCanonicalName = (kpiItemId?: string, kpiName?: string): string => {
    const rawName = String(kpiName || '').trim();
    if (kpiItemId && canonicalById.has(kpiItemId)) return canonicalById.get(kpiItemId)!;
    if (rawName && canonicalByLower.has(rawName.toLowerCase())) return canonicalByLower.get(rawName.toLowerCase())!;
    return rawName;
  };

  let currStartStr = '';
  let currEndStr = '';
  let prevStartStr = '';
  let prevEndStr = '';

  const trends: Record<string, { label: string; value: number }[]> = {};

  if (mode === 'weekly') {
    const wr = report as WeeklyReportLike;
    currStartStr = toDateOnly(wr.week_start);
    currEndStr = toDateOnly(wr.week_end);
    const prevWeek = getPreviousWeek(parseBusinessDate(currStartStr));
    prevStartStr = prevWeek.week_start;
    prevEndStr = prevWeek.week_end;

    const history = await prisma.weeklyReport.findMany({
      where: {
        brand_id: wr.brand_id,
        week_start: { lte: new Date(`${currStartStr}T23:59:59.999Z`) },
      },
      orderBy: { week_start: 'desc' },
      take: 4,
      select: {
        id: true,
        week_label: true,
        week_start: true,
        kpis: true,
      },
    });

    const ordered = [...history].reverse();
    for (const item of ordered) {
      const label = getShortWeekLabel(item.week_label);
      const rows = Array.isArray(item.kpis)
        ? (item.kpis as { kpi_item_id?: string; kpi_name?: string; actual?: unknown }[])
        : [];
      for (const row of rows) {
        if (!hasNumericValue(row.actual)) continue;
        const name = resolveCanonicalName(row.kpi_item_id, row.kpi_name);
        if (!name) continue;
        if (!trends[name]) trends[name] = [];
        trends[name].push({ label, value: parseNum(row.actual) });
      }
    }
  } else {
    const mr = report as MonthlyReportLike;
    const currPeriods = getPeriodsForMonth(mr.month_year);
    currStartStr = currPeriods[0].week_start;
    currEndStr = currPeriods[currPeriods.length - 1].week_end;

    const prevMonthYear = getPreviousMonthYear(mr.month_year);
    const prevPeriods = getPeriodsForMonth(prevMonthYear);
    prevStartStr = prevPeriods[0].week_start;
    prevEndStr = prevPeriods[prevPeriods.length - 1].week_end;

    const history = await prisma.monthlyReport.findMany({
      where: {
        brand_id: mr.brand_id,
        month_year: { lte: mr.month_year },
      },
      orderBy: { month_year: 'desc' },
      take: 4,
      select: {
        id: true,
        month_year: true,
        scorecard: true,
      },
    });

    const ordered = [...history].reverse();
    for (const item of ordered) {
      const label = item.month_year;
      const rows = Array.isArray(item.scorecard)
        ? (item.scorecard as { kpi_item_id?: string; kpi_name?: string; actual_monthly?: unknown }[])
        : [];
      for (const row of rows) {
        if (row.actual_monthly === null || row.actual_monthly === undefined || !hasNumericValue(row.actual_monthly)) {
          continue;
        }
        const name = resolveCanonicalName(row.kpi_item_id, row.kpi_name);
        if (!name) continue;
        if (!trends[name]) trends[name] = [];
        trends[name].push({ label, value: parseNum(row.actual_monthly) });
      }
    }
  }

  const [brandConfigs, standups] = await Promise.all([
    prisma.kpiBrandConfig.findMany({
      where: { brand_id: report.brand_id, is_enabled: true, kpi_item: { is_active: true } },
      include: { kpi_item: true },
    }),
    prisma.standup.findMany({
      where: {
        brand_id: report.brand_id,
        session: 'sore',
        status: 'submitted',
        standup_date: {
          gte: new Date(`${prevStartStr}T00:00:00.000Z`),
          lte: new Date(`${currEndStr}T23:59:59.999Z`),
        },
      },
    }),
  ]);

  let dailyKpiItems = brandConfigs
    .map((c) => c.kpi_item)
    .filter((kpi) => resolveMetricCategory(kpi.metricCategory, kpi.name) === 'DAILY_ACTIVITY')
    .sort((a, b) => a.order_num - b.order_num);

  if (dailyKpiItems.length === 0) {
    const allActiveDaily = await prisma.kpiItem.findMany({
      where: { is_active: true, metricCategory: 'DAILY_ACTIVITY' },
      orderBy: { order_num: 'asc' },
    });
    dailyKpiItems = allActiveDaily;
  }

  const standupRows = standups.map((s) => ({
    session: s.session,
    user_role: s.user_role,
    standup_date: toDateOnly(s.standup_date),
    status: s.status,
    daily_log: (s.daily_log && typeof s.daily_log === 'object' ? s.daily_log : {}) as Record<string, unknown>,
  }));

  const daily_activity_summary: DeckContextResponse['daily_activity_summary'] = [];
  for (const kpi of dailyKpiItems) {
    const fallbackCustomKey = `custom_${kpi.id}`;
    const hasCustomData =
      !kpi.auto_source && standupRows.some((s) => hasNumericValue(s.daily_log[fallbackCustomKey]));
    const sourceKey = kpi.auto_source || (hasCustomData ? fallbackCustomKey : '');
    if (!sourceKey) continue;

    const kpiForAgg = {
      auto_source_role: kpi.auto_source_role,
      auto_source: sourceKey,
      auto_aggregation: kpi.auto_aggregation || 'sum',
    };

    const currTotal = aggregateKpi(standupRows, kpiForAgg, currStartStr, currEndStr);
    const prevTotal = aggregateKpi(standupRows, kpiForAgg, prevStartStr, prevEndStr);

    if (currTotal === null && prevTotal === null && !kpi.auto_source) {
      continue;
    }

    daily_activity_summary.push({
      kpi_name: kpi.name,
      total: currTotal ?? 0,
      prev_total: prevTotal,
      role: kpi.auto_source_role || null,
    });
  }

  return { trends, daily_activity_summary };
}

function stripJsonCodeFences(raw: string): string {
  let cleaned = String(raw || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return cleaned;
}

function parseJsonFromAiReply(raw: string): unknown {
  const cleaned = stripJsonCodeFences(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const slice = cleaned.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(slice);
      } catch {
        // fall through to descriptive error
      }
    }
    throw new Error('Respons AI tidak berupa JSON yang valid. Silakan coba analisa ulang.');
  }
}

function sanitizeAnalysisMarkdown(analysis: AiAnalysisResult): AiAnalysisResult {
  const cleanedNotes: AiAnalysisResult['kpi_notes'] = {};
  for (const [k, v] of Object.entries(analysis.kpi_notes)) {
    cleanedNotes[k] = {
      note: stripBoldSyntax(v.note).trim(),
      insight: stripBoldSyntax(v.insight).trim(),
      ...(v.blind_spot ? { blind_spot: stripBoldSyntax(v.blind_spot).trim() } : {}),
    };
  }
  return {
    ...analysis,
    executive_summary: stripBoldSyntax(analysis.executive_summary).trim(),
    kpi_notes: cleanedNotes,
    blind_spots: analysis.blind_spots.map((b) => stripBoldSyntax(b).trim()).filter(Boolean),
    suggested_actions: analysis.suggested_actions.map((a) => ({
      ...a,
      title: stripBoldSyntax(a.title).trim(),
      reason: stripBoldSyntax(a.reason).trim(),
      owner_hint: a.owner_hint ? stripBoldSyntax(a.owner_hint).trim() : '',
    })),
  };
}

export async function generateReportAiAnalysis(params: {
  mode: 'weekly' | 'monthly';
  report: WeeklyReportLike | MonthlyReportLike;
  trends: DeckContextResponse['trends'];
  dailyActivity: DeckContextResponse['daily_activity_summary'];
  config: AiCopilotServerConfig;
}): Promise<AiAnalysisResult> {
  const { mode, report, trends, dailyActivity, config } = params;

  const dbKpis = await prisma.kpiItem
    .findMany({
      select: {
        id: true,
        name: true,
        metricCategory: true,
        scoringDirection: true,
        unitType: true,
        higher_is_better: true,
      },
    })
    .catch(() => [] as KpiMetaItem[]);

  const metaById = new Map(dbKpis.map((k) => [k.id, k]));
  const metaByLowerName = new Map(dbKpis.map((k) => [k.name.toLowerCase(), k]));

  const unitByLowerName = new Map<string, { unitType: UnitTypeValue; kpiName: string }>();
  const exactKpiNames: string[] = [];
  const layerLines: Record<'KPI_UTAMA' | 'OKR' | 'INFO_ONLY' | 'OTHER', string[]> = {
    KPI_UTAMA: [],
    OKR: [],
    INFO_ONLY: [],
    OTHER: [],
  };

  if (mode === 'weekly') {
    const wr = report as WeeklyReportLike;
    const rows = (Array.isArray(wr.kpis) ? wr.kpis : []) as {
      kpi_item_id?: string;
      kpi_name?: string;
      unit?: string;
      target?: unknown;
      actual?: unknown;
      notes?: string;
      higher_is_better?: boolean;
      metricCategory?: string;
      scoringDirection?: string;
      unitType?: string;
    }[];

    for (const r of rows) {
      const kpiName = String(r.kpi_name || '').trim();
      if (!kpiName) continue;
      exactKpiNames.push(kpiName);
      const meta =
        (r.kpi_item_id ? metaById.get(r.kpi_item_id) : undefined) ||
        metaByLowerName.get(kpiName.toLowerCase());
      const metricCategory: MetricCategoryType = resolveMetricCategory(
        r.metricCategory ?? meta?.metricCategory,
        kpiName
      );
      const higher =
        r.higher_is_better !== undefined
          ? r.higher_is_better !== false
          : meta
            ? meta.higher_is_better !== false
            : true;
      const scoringDirection = resolveScoringDirection(
        r.scoringDirection ?? meta?.scoringDirection,
        higher,
        metricCategory
      );
      const unitType = resolveUnitType(r.unit, r.unitType ?? meta?.unitType, kpiName);
      unitByLowerName.set(kpiName.toLowerCase(), { unitType, kpiName });

      const targetVal = parseNum(r.target);
      const actualVal = hasNumericValue(r.actual) ? parseNum(r.actual) : null;
      const evalRes = evaluateMetricScore({
        actual: actualVal,
        target: targetVal,
        metricCategory,
        scoringDirection,
      });

      const actualText = actualVal !== null ? formatMetricValue(actualVal, unitType, kpiName) : 'Belum ada data';
      const targetText =
        metricCategory === 'INFO_ONLY'
          ? 'Info Referensi'
          : targetVal > 0
            ? formatMetricValue(targetVal, unitType, kpiName)
            : 'Belum diisi';
      const pctText = evalRes.pct !== null ? `${evalRes.pct}%` : '—';
      const noteText = String(r.notes || '').trim();
      const line = `- ${kpiName} | Target: ${targetText} | Aktual: ${actualText} | Capaian: ${pctText} | Status: ${evalRes.label}${noteText ? ` | Catatan Tim: ${noteText}` : ''}`;

      if (metricCategory === 'KPI_UTAMA') layerLines.KPI_UTAMA.push(line);
      else if (metricCategory === 'OKR') layerLines.OKR.push(line);
      else if (metricCategory === 'INFO_ONLY') layerLines.INFO_ONLY.push(line);
      else layerLines.OTHER.push(line);
    }
  } else {
    const mr = report as MonthlyReportLike;
    const rows = (Array.isArray(mr.scorecard) ? mr.scorecard : []) as {
      kpi_item_id?: string;
      kpi_name?: string;
      unit?: string;
      target_monthly?: unknown;
      actual_monthly?: unknown;
      agg_mode?: string;
      higher_is_better?: boolean;
      metricCategory?: string;
      scoringDirection?: string;
      unitType?: string;
    }[];

    for (const r of rows) {
      const kpiName = String(r.kpi_name || '').trim();
      if (!kpiName) continue;
      exactKpiNames.push(kpiName);
      const meta =
        (r.kpi_item_id ? metaById.get(r.kpi_item_id) : undefined) ||
        metaByLowerName.get(kpiName.toLowerCase());
      const metricCategory: MetricCategoryType = resolveMetricCategory(
        r.metricCategory ?? meta?.metricCategory,
        kpiName
      );
      const higher =
        r.higher_is_better !== undefined
          ? r.higher_is_better !== false
          : meta
            ? meta.higher_is_better !== false
            : true;
      const scoringDirection = resolveScoringDirection(
        r.scoringDirection ?? meta?.scoringDirection,
        higher,
        metricCategory
      );
      const unitType = resolveUnitType(r.unit, r.unitType ?? meta?.unitType, kpiName);
      unitByLowerName.set(kpiName.toLowerCase(), { unitType, kpiName });

      const targetVal = parseNum(r.target_monthly);
      const actualVal =
        r.actual_monthly !== null && r.actual_monthly !== undefined && hasNumericValue(r.actual_monthly)
          ? parseNum(r.actual_monthly)
          : null;
      const evalRes = evaluateMetricScore({
        actual: actualVal,
        target: targetVal,
        metricCategory,
        scoringDirection,
      });

      const actualText = actualVal !== null ? formatMetricValue(actualVal, unitType, kpiName) : 'Belum ada data';
      const targetText =
        metricCategory === 'INFO_ONLY'
          ? 'Info Referensi'
          : targetVal > 0
            ? formatMetricValue(targetVal, unitType, kpiName)
            : 'Belum diisi';
      const pctText = evalRes.pct !== null ? `${evalRes.pct}%` : '—';
      const line = `- ${kpiName} (${(r.agg_mode || 'sum').toUpperCase()}) | Target: ${targetText} | Aktual: ${actualText} | Capaian: ${pctText} | Status: ${evalRes.label}`;

      if (metricCategory === 'KPI_UTAMA') layerLines.KPI_UTAMA.push(line);
      else if (metricCategory === 'OKR') layerLines.OKR.push(line);
      else if (metricCategory === 'INFO_ONLY') layerLines.INFO_ONLY.push(line);
      else layerLines.OTHER.push(line);
    }
  }

  const trendLines: string[] = [];
  for (const [kpiName, points] of Object.entries(trends)) {
    if (!points || points.length === 0) continue;
    const unitInfo = unitByLowerName.get(kpiName.toLowerCase());
    const formattedPts = points
      .map((p) => {
        const valText = unitInfo
          ? formatMetricValue(p.value, unitInfo.unitType, kpiName)
          : p.value.toLocaleString('id-ID');
        return `${p.label}=${valText}`;
      })
      .join(' -> ');
    trendLines.push(`- ${kpiName}: ${formattedPts}`);
  }

  const dailyLines = dailyActivity.map((d) => {
    const prevStr = d.prev_total !== null ? d.prev_total.toLocaleString('id-ID') : 'belum ada data';
    let diffNote = '';
    if (d.prev_total !== null && d.prev_total > 0) {
      const pctDiff = Math.round(((d.total - d.prev_total) / d.prev_total) * 100);
      diffNote = ` (${pctDiff >= 0 ? '+' : ''}${pctDiff}%)`;
    }
    return `- ${d.kpi_name}${d.role ? ` [${d.role}]` : ''}: Periode ini=${d.total.toLocaleString('id-ID')} vs Periode lalu=${prevStr}${diffNote}`;
  });

  const actionItems = normalizeActionItems(report.action_items).filter((a) => a.title.trim());
  const actionLines = actionItems.map(
    (a, idx) =>
      `${idx + 1}. [${a.source === 'meeting_decision' ? 'Keputusan Meeting' : 'Usulan Tim'}] ${a.title} | KPI: ${a.kpi_name || '—'} | PIC: ${a.owner || '—'} (${a.owner_role || '—'}) | Status: ${a.status}${a.is_carry_over ? ` [CARRY-OVER: ${a.carry_over_action || 'belum diputuskan'}]` : ''}`
  );

  let teamNarrativeSection = '';
  if (mode === 'weekly') {
    const wr = report as WeeklyReportLike;
    const rcItems = normalizeRootCauseItems(wr.root_cause_items);
    const contribs = normalizeDivisionContributions(wr.division_contributions);
    const rcLines: string[] = rcItems.map(
      (rc) => `- [#${rc.tag}]${rc.kpi_name ? ` (${rc.kpi_name})` : ''} ${rc.text}${rc.author_name ? ` — ${rc.author_name}` : ''}`
    );
    for (const c of contribs) {
      for (const rc of c.root_causes) {
        const line = `- [#${rc.tag}] [${c.role}]${rc.kpi_name ? ` (${rc.kpi_name})` : ''} ${rc.text} — ${c.user_name}`;
        if (!rcLines.some((existing) => existing.includes(rc.text))) {
          rcLines.push(line);
        }
      }
    }
    if (String(wr.root_cause || '').trim()) {
      rcLines.push(`Narasi Root Cause BM: ${String(wr.root_cause).trim()}`);
    }

    teamNarrativeSection = [
      `HIGHLIGHTS TIM:\n${String(wr.highlights || '').trim() || '(kosong)'}`,
      `LOWLIGHTS TIM:\n${String(wr.lowlights || '').trim() || '(kosong)'}`,
      `ROOT CAUSE TIM (#Analisis / #Dugaan):\n${rcLines.join('\n') || '(kosong)'}`,
      `RENCANA / ACTION PLAN NARASI:\n${String(wr.action_plan || '').trim() || '(kosong)'}`,
      `ESKALASI:\n${String(wr.eskalasi || '').trim() || '(tidak ada)'}`,
    ].join('\n\n');
  } else {
    const mr = report as MonthlyReportLike;
    teamNarrativeSection = [
      `KEBERHASILAN TERBESAR:\n${String(mr.keberhasilan || '').trim() || '(kosong)'}`,
      `KENDALA & KEGAGALAN:\n${String(mr.kegagalan || '').trim() || '(kosong)'}`,
      `INSIGHT KOMPETITOR:\n${String(mr.insight_kompetitor || '').trim() || '(kosong)'}`,
      `RENCANA STRATEGIS BULAN DEPAN:\n${String(mr.rencana_strategis || '').trim() || '(kosong)'}`,
    ].join('\n\n');
  }

  const periodTitle =
    mode === 'weekly'
      ? `Weekly Report ${(report as WeeklyReportLike).week_label}`
      : `Monthly Report ${(report as MonthlyReportLike).month_label} (${(report as MonthlyReportLike).month_year})`;

  const systemPrompt = `Anda adalah AI Business Performance Co-Pilot untuk ZANEVA Holding.
Tugas Anda memberi Second Opinion berbasis data nyata terhadap laporan ${mode === 'weekly' ? 'WRM (Mingguan)' : 'MRM (Bulanan)'} yang sudah diisi tim.

${config.knowledgeBase}

ATURAN OUTPUT KETAT:
1. Jawab HANYA dengan 1 objek JSON valid tanpa teks pengantar, tanpa markdown code fence (\`\`\`), dan tanpa formatting markdown (**bold**, *italic*, #heading) di dalam string JSON.
2. Gunakan Bahasa Indonesia eksekutif yang lugas, berbasis angka aktual, singkat, dan langsung ke inti masalah.
3. Skema JSON wajib:
{
  "executive_summary": "string (2-4 kalimat ringkasan kondisi brand & temuan utama)",
  "kpi_notes": {
    "<EXACT_KPI_NAME>": {
      "note": "string (1 kalimat catatan fakta singkat untuk Scorecard, misal: 'GMV Rp 42 jt (84% target), tertahan TikTok yang baru 62%.' )",
      "insight": "string (1-2 kalimat diagnosa penyebab berdasarkan tren/aktivitas)",
      "blind_spot": "string (opsional, kosongkan jika tidak ada kontradiksi)"
    }
  },
  "blind_spots": ["string (temuan blind spot korelasi Scorecard vs Tren 4 Periode vs Daily Activity vs klaim Root Cause tim)"],
  "suggested_actions": [
    {
      "id": "ai_act_1",
      "title": "string (judul action plan konkret yang belum ada di daftar tim)",
      "kpi_name": "<EXACT_KPI_NAME>",
      "owner_role": "creative | public_relation | admin_marketplace | rnd | brand_manager",
      "owner_hint": "string (saran PIC/divisi)",
      "reason": "string (alasan spesifik berbasis angka data)",
      "priority": "high | medium | low"
    }
  ]
}
4. Key pada "kpi_notes" WAJIB memakai nama KPI persis seperti daftar KPI di Scorecard user prompt.
5. Jangan menyarankan action item yang duplikat dengan Action Items yang sudah diajukan tim.`;

  const userPrompt = `BRAND: ${report.brand_name}
PERIODE: ${periodTitle}

DAFTAR NAMA KPI SCORECARD PERSIS (gunakan sebagai key "kpi_notes"):
${exactKpiNames.length > 0 ? exactKpiNames.map((n) => `- ${n}`).join('\n') : '(tidak ada)'}

LAYER 1 — KPI UTAMA:
${layerLines.KPI_UTAMA.join('\n') || '(tidak ada)'}

${layerLines.OKR.length > 0 ? `LAYER OKR:\n${layerLines.OKR.join('\n')}\n` : ''}LAYER 2 — INFO ONLY (Referensi Biaya, jangan anggap error jika ROAS/ACOS sehat):
${layerLines.INFO_ONLY.join('\n') || '(tidak ada)'}

TREN 4 PERIODE TERAKHIR (kronologis):
${trendLines.join('\n') || '(belum ada histori periode sebelumnya)'}

LAYER 3 — DAILY ACTIVITY (Standup Sore Periode Ini vs Periode Lalu):
${dailyLines.join('\n') || '(belum ada data Daily Activity di Standup sore)'}

ANALISA & NARASI TIM (Human-First Input):
${teamNarrativeSection}

ACTION ITEMS YANG SUDAH DIUSULKAN TIM:
${actionLines.join('\n') || '(belum ada)'}

Buat analisa JSON Second Opinion sekarang.`;

  const aiReply = await callOpenRouterChat({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    maxTokens: 2400,
    temperature: 0.25,
  });

  const parsedJson = parseJsonFromAiReply(aiReply.content);

  // Reconcile kpi_notes keys back to exact report KPI names (case-insensitive)
  if (parsedJson && typeof parsedJson === 'object') {
    const obj = parsedJson as Record<string, unknown>;
    if (obj.kpi_notes && typeof obj.kpi_notes === 'object' && !Array.isArray(obj.kpi_notes)) {
      const exactByLower = new Map(exactKpiNames.map((n) => [n.trim().toLowerCase(), n]));
      const remapped: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(obj.kpi_notes as Record<string, unknown>)) {
        const exactKey = exactByLower.get(k.trim().toLowerCase()) || k.trim();
        remapped[exactKey] = val;
      }
      obj.kpi_notes = remapped;
    }
  }

  const normalized = normalizeAiAnalysis(parsedJson);
  if (!normalized) {
    throw new Error('Respons AI tidak mengandung ringkasan atau catatan KPI yang valid. Silakan analisa ulang.');
  }

  return sanitizeAnalysisMarkdown({
    ...normalized,
    model: aiReply.model || config.model,
    generated_at: new Date().toISOString(),
  });
}
