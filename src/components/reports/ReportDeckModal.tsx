'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Table2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import BulletPointsInput from '@/components/reports/BulletPointsInput';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import {
  type AiAnalysisResult,
  type AiKpiNote,
  type AiSuggestedAction,
  type DeckContextResponse,
  checkHumanFirstGate,
  normalizeAiAnalysis,
  splitBoldSegments,
} from '@/lib/aiCopilotShared';
import {
  CARRY_OVER_DISPOSITION_OPTIONS,
  ROLE_LABELS,
  cn,
  evaluateMetricScore,
  formatMetricValue,
  getEffectiveDueDate,
  getProgressColor,
  hasNumericValue,
  isPrimaryGmvKpi,
  normalizeActionItems,
  normalizeDivisionContributions,
  normalizeRootCauseItems,
  parseNarrativePoints,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type ActionItem,
  type ActionItemStatus,
  type EvaluatedScoreKind,
  type EvaluatedScoreStatus,
  type MetricCategoryType,
  type RootCauseItem,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';
import {
  exportMonthlyPptx,
  exportWeeklyPptx,
  type MonthlyDeckReport,
  type WeeklyDeckReport,
} from '@/lib/exportPptx';

export interface LiveMeetingActionInput {
  title: string;
  owner: string;
  due_date: string;
  source: 'meeting_decision' | 'team_proposal';
  kpi_name?: string;
  owner_role?: string;
  notes?: string;
}

type DeckProps =
  | {
      mode: 'weekly';
      report: WeeklyDeckReport;
      canReview?: boolean;
      canUseAi?: boolean;
      isDemo?: boolean;
      initialDeckContext?: DeckContextResponse | null;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
      onAddMeetingAction?: (item: LiveMeetingActionInput) => Promise<void>;
      onToggleActionStatus?: (actionId: string, status: ActionItemStatus) => Promise<void>;
      onSaveMeetingNotes?: (notes: string) => Promise<void>;
      onApproveActionItem?: (actionId: string, approved: boolean) => Promise<void>;
      onAiAnalysisUpdated?: (analysis: AiAnalysisResult) => void;
      onApplyAiKpiNotes?: (notesByKpi: Record<string, string>) => Promise<void>;
    }
  | {
      mode: 'monthly';
      report: MonthlyDeckReport;
      canReview?: boolean;
      canUseAi?: boolean;
      isDemo?: boolean;
      initialDeckContext?: DeckContextResponse | null;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
      onAddMeetingAction?: (item: LiveMeetingActionInput) => Promise<void>;
      onToggleActionStatus?: (actionId: string, status: ActionItemStatus) => Promise<void>;
      onSaveMeetingNotes?: (notes: string) => Promise<void>;
      onApproveActionItem?: (actionId: string, approved: boolean) => Promise<void>;
      onAiAnalysisUpdated?: (analysis: AiAnalysisResult) => void;
      onApplyAiKpiNotes?: (notesByKpi: Record<string, string>) => Promise<void>;
    };

interface SlideDef {
  id: string;
  label: string;
  kicker: string;
  title: string;
  render: () => React.ReactNode;
}

interface NormalizedDeckKpiRow {
  id: string;
  kpi_name: string;
  unit: string;
  agg_mode?: 'sum' | 'avg';
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  unitType: UnitTypeValue;
  targetVal: number;
  actualVal: number | null;
  notes: string;
  evalRes: {
    kind: EvaluatedScoreKind;
    pct: number | null;
    score: number | null;
    status: EvaluatedScoreStatus;
    label: string;
  };
}

type ScorecardFilter = 'all' | 'attention' | 'achieved' | 'sales' | 'ads' | 'social';
type ScorecardViewMode = 'cards' | 'table';
type ActionFilterMode = 'all' | 'pending_proposals' | 'ratified_or_meeting';
type DrawerTab = 'notes' | 'decision';

type SnapshotMetaFields = {
  metricCategory?: string | null;
  scoringDirection?: string | null;
  unitType?: string | null;
  notes?: string | null;
};

const ACTION_SOURCE_OPTIONS: SearchableOption[] = [
  { value: 'meeting_decision', label: 'Keputusan Meeting' },
  { value: 'team_proposal', label: 'Usulan Tim' },
];

const ACTION_STATUS_OPTIONS: SearchableOption[] = [
  { value: 'open', label: 'OPEN' },
  { value: 'done', label: 'DONE' },
  { value: 'blocked', label: 'BLOCKED' },
];

const MEETING_NOTE_TAGS = ['[Keputusan]', '[Arahan Owner]', '[Tindak Lanjut]'] as const;

const SCORECARD_FILTER_PILLS: { id: ScorecardFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'attention', label: 'Perlu Perhatian' },
  { id: 'achieved', label: 'Tercapai' },
  { id: 'sales', label: 'Sales' },
  { id: 'ads', label: 'Ads' },
  { id: 'social', label: 'Medsos & Konten' },
];

const DARK_INPUT_CLS =
  'w-full rounded-lg border border-white/15 bg-[#0D0D0D] px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#D7AF7C] transition-colors';

function getSafeProofUrl(raw?: string): string {
  const url = String(raw || '').trim();
  if (!url) return '';
  if (url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://')) {
    return url;
  }
  return '';
}

function getBadgeClassForEval(status: EvaluatedScoreStatus): string {
  switch (status) {
    case 'achieved':
      return 'status-achieved';
    case 'on_track':
      return 'status-on-track';
    case 'at_risk':
      return 'status-at-risk';
    case 'behind':
      return 'status-behind';
    default:
      return 'bg-white/10 text-neutral-200 border-white/20';
  }
}

function renderInlineBoldText(text: string): React.ReactNode {
  const trimmed = String(text || '').trim();
  const matchedTag = MEETING_NOTE_TAGS.find((t) => trimmed === t || trimmed.startsWith(`${t} `));
  const bodyText = matchedTag ? trimmed.slice(matchedTag.length).trim() : trimmed;
  const segments = splitBoldSegments(bodyText);

  return (
    <>
      {matchedTag && (
        <span
          className={cn(
            'inline-flex items-center px-1.5 py-0.5 mr-1.5 rounded text-[10px] font-mono font-bold border align-middle',
            matchedTag === '[Keputusan]'
              ? 'bg-[#2A2216] text-[#E6C495] border-[#D7AF7C]/45'
              : matchedTag === '[Arahan Owner]'
                ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
          )}
        >
          {matchedTag.slice(1, -1)}
        </span>
      )}
      {segments.map((seg, i) =>
        seg.bold ? (
          <strong key={i} className="font-semibold text-white">
            {seg.text}
          </strong>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  );
}

function normalizeDeckKpis(
  mode: 'weekly' | 'monthly',
  report: WeeklyDeckReport | MonthlyDeckReport
): { visibleRows: NormalizedDeckKpiRow[]; excludedCount: number } {
  const allRows: NormalizedDeckKpiRow[] =
    mode === 'weekly'
      ? ((report as WeeklyDeckReport).kpis || []).map((k) => {
          const ext = k as typeof k & SnapshotMetaFields;
          const metricCategory = resolveMetricCategory(ext.metricCategory, k.kpi_name);
          const inferredHigher =
            k.higher_is_better === undefined
              ? !/(^acos\b|persentase\s*iklan|rasio\s*batal|rasio\s*retur|retur\s*%)/i.test(k.kpi_name)
              : k.higher_is_better !== false;
          const scoringDirection = resolveScoringDirection(ext.scoringDirection, inferredHigher, metricCategory);
          const unitType = resolveUnitType(k.unit, ext.unitType, k.kpi_name);
          const targetVal = parseNum(k.target);
          const actualVal = hasNumericValue(k.actual) ? parseNum(k.actual) : null;
          const evalRes = evaluateMetricScore({
            actual: actualVal,
            target: targetVal,
            metricCategory,
            scoringDirection,
          });
          return {
            id: k.kpi_item_id || k.kpi_name,
            kpi_name: k.kpi_name,
            unit: k.unit,
            metricCategory,
            scoringDirection,
            unitType,
            targetVal,
            actualVal,
            notes: k.notes || '',
            evalRes,
          };
        })
      : ((report as MonthlyDeckReport).scorecard || []).map((e) => {
          const ext = e as typeof e & SnapshotMetaFields;
          const metricCategory = resolveMetricCategory(ext.metricCategory, e.kpi_name);
          const inferredHigher =
            e.higher_is_better === undefined
              ? !/(^acos\b|persentase\s*iklan|rasio\s*batal|rasio\s*retur|retur\s*%)/i.test(e.kpi_name)
              : e.higher_is_better !== false;
          const scoringDirection = resolveScoringDirection(ext.scoringDirection, inferredHigher, metricCategory);
          const unitType = resolveUnitType(e.unit, ext.unitType, e.kpi_name);
          const targetVal = parseNum(e.target_monthly);
          const actualVal = hasNumericValue(e.actual_monthly) ? parseNum(e.actual_monthly) : null;
          const evalRes = evaluateMetricScore({
            actual: actualVal,
            target: targetVal,
            metricCategory,
            scoringDirection,
          });
          return {
            id: e.kpi_name,
            kpi_name: e.kpi_name,
            unit: e.unit,
            agg_mode: e.agg_mode,
            metricCategory,
            scoringDirection,
            unitType,
            targetVal,
            actualVal,
            notes: ext.notes || '',
            evalRes,
          };
        });

  const visibleRows = allRows.filter(
    (k) => k.metricCategory === 'KPI_UTAMA' || k.metricCategory === 'INFO_ONLY'
  );
  return {
    visibleRows,
    excludedCount: allRows.length - visibleRows.length,
  };
}

function getAllRootCauseItems(report: WeeklyDeckReport | MonthlyDeckReport): RootCauseItem[] {
  const r = report as WeeklyDeckReport;
  const direct = normalizeRootCauseItems(r.root_cause_items);
  const contribs = normalizeDivisionContributions(r.division_contributions);
  const fromContribs: RootCauseItem[] = contribs.flatMap((c) =>
    c.root_causes.map((rc) => ({
      ...rc,
      role: rc.role || c.role,
      author_name: rc.author_name || c.user_name,
    }))
  );
  const seen = new Set<string>();
  const combined: RootCauseItem[] = [];
  for (const item of [...direct, ...fromContribs]) {
    const key = `${item.id}:${item.text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }
  return combined;
}

function findMatchedRootCauses(items: RootCauseItem[], kpiName: string): RootCauseItem[] {
  const normKpi = kpiName.trim().toLowerCase();
  if (!normKpi) return [];
  const stopWords = new Set(['total', 'iklan', 'persentase', 'rasio', 'bulanan', 'mingguan', 'konten', 'target']);
  const keywords = normKpi
    .split(/[\s/&_-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !stopWords.has(w));

  return items.filter((item) => {
    const itemKpi = String(item.kpi_name || '').trim().toLowerCase();
    if (itemKpi && itemKpi === normKpi) return true;
    const textLower = item.text.toLowerCase();
    return keywords.some((kw) => textLower.includes(kw));
  });
}

function findAiKpiNote(
  kpiNotes: Record<string, AiKpiNote> | undefined,
  kpiName: string
): AiKpiNote | null {
  if (!kpiNotes) return null;
  if (kpiNotes[kpiName]) return kpiNotes[kpiName];
  const target = kpiName.trim().toLowerCase();
  for (const [k, v] of Object.entries(kpiNotes)) {
    if (k.trim().toLowerCase() === target) return v;
  }
  return null;
}

function matchesScorecardFilter(row: NormalizedDeckKpiRow, filter: ScorecardFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'attention') {
    return row.evalRes.status === 'at_risk' || row.evalRes.status === 'behind';
  }
  if (filter === 'achieved') {
    return row.evalRes.status === 'achieved';
  }
  const name = row.kpi_name.toLowerCase();
  if (filter === 'sales') {
    return (
      /om[sz]et|gmv|order|revenue|penjualan|aov|conversion|cvr|shopee|tiktok|lainnya/i.test(name) ||
      (row.unitType === 'CURRENCY' && row.metricCategory === 'KPI_UTAMA')
    );
  }
  if (filter === 'ads') {
    return /\broas\b|\bacos\b|spend|iklan|\bads\b|\bcpc\b|\bctr\b|\bcpm\b|\bcpa\b|persentase\s*iklan/i.test(
      name
    );
  }
  if (filter === 'social') {
    return /instagram|tiktok|konten|publish|upload|reach|jangkauan|follower|view|engagement|affiliator|creator|live|story|reels|feeds|video/i.test(
      name
    );
  }
  return true;
}

function formatCompactChartVal(val: number, unitType: UnitTypeValue, kpiName: string): string {
  if (unitType === 'CURRENCY') {
    const abs = Math.abs(val);
    if (abs >= 1_000_000_000) return `Rp${(val / 1_000_000_000).toFixed(1)}M`;
    if (abs >= 1_000_000) return `Rp${(val / 1_000_000).toFixed(1)}jt`;
    if (abs >= 1_000) return `Rp${Math.round(val / 1_000)}rb`;
    return `Rp${Math.round(val)}`;
  }
  return formatMetricValue(val, unitType, kpiName);
}

function getDeltaInfo(points: { label: string; value: number }[] | undefined): {
  pctDelta: number | null;
  direction: 'up' | 'down' | 'flat';
} {
  if (!points || points.length < 2) return { pctDelta: null, direction: 'flat' };
  const prev = points[points.length - 2].value;
  const curr = points[points.length - 1].value;
  if (!Number.isFinite(prev) || !Number.isFinite(curr) || prev === 0) {
    if (curr === prev) return { pctDelta: 0, direction: 'flat' };
    return { pctDelta: null, direction: curr > prev ? 'up' : 'down' };
  }
  const pctDelta = Math.round(((curr - prev) / Math.abs(prev)) * 100);
  const direction = pctDelta > 0 ? 'up' : pctDelta < 0 ? 'down' : 'flat';
  return { pctDelta, direction };
}

function KpiMiniSparkline({
  points,
  lowerIsBetter,
  isInfoOnly,
}: {
  points?: { label: string; value: number }[];
  lowerIsBetter: boolean;
  isInfoOnly: boolean;
}) {
  if (!points || points.length < 2) {
    return <span className="text-[10px] font-mono text-neutral-500">Histori &lt; 2 periode</span>;
  }

  const w = 64;
  const h = 20;
  const pad = 2.5;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min;

  const coords = vals.map((v, i) => {
    const x = pad + (i / Math.max(vals.length - 1, 1)) * (w - pad * 2);
    const y = span === 0 ? h / 2 : h - pad - ((v - min) / span) * (h - pad * 2);
    return { x, y };
  });

  const { pctDelta, direction } = getDeltaInfo(points);
  const isGood =
    isInfoOnly || direction === 'flat'
      ? null
      : lowerIsBetter
        ? direction === 'down'
        : direction === 'up';

  const strokeColor =
    isGood === null ? '#94A3B8' : isGood ? '#34D399' : '#F87171';

  return (
    <div className="inline-flex items-center gap-1.5">
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="overflow-visible shrink-0"
        aria-hidden="true"
      >
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}
        />
        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r={2.2}
          fill={strokeColor}
        />
      </svg>
      {pctDelta !== null && (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold tabular-nums',
            isGood === null
              ? 'text-neutral-300'
              : isGood
                ? 'text-emerald-300'
                : 'text-red-300'
          )}
        >
          {direction === 'up' ? (
            <TrendingUp className="w-2.5 h-2.5" />
          ) : direction === 'down' ? (
            <TrendingDown className="w-2.5 h-2.5" />
          ) : null}
          {pctDelta > 0 ? `+${pctDelta}%` : `${pctDelta}%`}
        </span>
      )}
    </div>
  );
}

function BulletGaugeBar({ row }: { row: NormalizedDeckKpiRow }) {
  const isInfoOnly = row.evalRes.kind === 'info_only';
  const isNoTarget = row.evalRes.kind === 'no_target';
  const isNoData = row.evalRes.kind === 'no_data';
  const isLowerBetter = row.scoringDirection === 'LOWER_IS_BETTER';

  if (isInfoOnly || isNoTarget || isNoData) {
    return (
      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
        <div className="h-full w-full bg-white/5" />
      </div>
    );
  }

  const rawPct = row.evalRes.pct ?? 0;
  const maxScale = isLowerBetter ? 150 : 125;
  const targetTickLeft = (100 / maxScale) * 100;
  const fillWidth = Math.max(3, Math.min((rawPct / maxScale) * 100, 100));
  const barColor = isLowerBetter
    ? (row.actualVal ?? 0) <= row.targetVal
      ? '#10B981'
      : '#EF4444'
    : getProgressColor(row.evalRes.score ?? 0);

  return (
    <div className="relative h-2.5 w-full rounded-full bg-white/10 overflow-hidden" title={`Pencapaian ${rawPct}% vs Target 100%`}>
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{ width: `${fillWidth}%`, background: barColor }}
      />
      <div
        className="absolute top-0 bottom-0 w-[2px] bg-white/95 shadow-[0_0_5px_rgba(255,255,255,0.75)]"
        style={{ left: `${targetTickLeft}%` }}
        title="Garis Target 100%"
      />
    </div>
  );
}

function KpiTrendSvgChart({
  points,
  unitType,
  kpiName,
  targetVal,
}: {
  points?: { label: string; value: number }[];
  unitType: UnitTypeValue;
  kpiName: string;
  targetVal: number;
}) {
  if (!points || points.length < 2) {
    return (
      <div className="rounded-lg border border-white/10 bg-[#0D0D0D] px-3 py-4 text-center text-xs text-neutral-400">
        Belum cukup data historis (&ge; 2 periode) untuk grafik tren 4 periode KPI ini.
      </div>
    );
  }

  const w = 360;
  const h = 120;
  const padL = 18;
  const padR = 18;
  const padT = 22;
  const padB = 24;

  const vals = points.map((p) => p.value);
  const allVals = targetVal > 0 ? [...vals, targetVal] : vals;
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const rawSpan = maxVal - minVal;
  const paddedMin = rawSpan === 0 ? minVal * 0.8 : Math.max(0, minVal - rawSpan * 0.12);
  const paddedMax = rawSpan === 0 ? (maxVal === 0 ? 10 : maxVal * 1.2) : maxVal + rawSpan * 0.14;
  const span = Math.max(paddedMax - paddedMin, 1e-6);

  const toY = (v: number) => h - padB - ((v - paddedMin) / span) * (h - padT - padB);
  const coords = points.map((p, idx) => {
    const x = padL + (idx / Math.max(points.length - 1, 1)) * (w - padL - padR);
    const y = toY(p.value);
    return { x, y, ...p };
  });

  const polylineStr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaStr = `${coords[0].x.toFixed(1)},${(h - padB).toFixed(1)} ${polylineStr} ${coords[coords.length - 1].x.toFixed(1)},${(h - padB).toFixed(1)}`;
  const targetY = targetVal > 0 ? toY(targetVal) : null;

  return (
    <div className="rounded-lg border border-white/10 bg-[#0D0D0D] p-2.5">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[120px] overflow-visible" role="img" aria-label={`Tren ${kpiName}`}>
        <defs>
          <linearGradient id="deckTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D7AF7C" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#D7AF7C" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((ratio) => {
          const gy = padT + ratio * (h - padT - padB);
          return (
            <line
              key={ratio}
              x1={padL}
              x2={w - padR}
              y1={gy}
              y2={gy}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
          );
        })}

        {targetY !== null && targetY >= padT - 4 && targetY <= h - padB + 4 && (
          <g>
            <line
              x1={padL}
              x2={w - padR}
              y1={targetY}
              y2={targetY}
              stroke="rgba(255,255,255,0.45)"
              strokeDasharray="4 3"
              strokeWidth={1}
            />
            <text
              x={w - padR}
              y={Math.max(10, targetY - 4)}
              textAnchor="end"
              fill="#D4D4D4"
              fontSize="9"
              fontFamily="monospace"
            >
              Target
            </text>
          </g>
        )}

        <polygon points={areaStr} fill="url(#deckTrendGrad)" />
        <polyline
          fill="none"
          stroke="#D7AF7C"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylineStr}
        />

        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r={3.5} fill="#0D0D0D" stroke="#E6C495" strokeWidth={2} />
            <text
              x={c.x}
              y={Math.max(11, c.y - 8)}
              textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
              fill="#F5F5F5"
              fontSize="9.5"
              fontFamily="monospace"
              fontWeight="600"
            >
              {formatCompactChartVal(c.value, unitType, kpiName)}
            </text>
            <text
              x={c.x}
              y={h - 6}
              textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
              fill="#A3A3A3"
              fontSize="9"
              fontFamily="monospace"
            >
              {c.label.split(' ')[0]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function ReportDeckModal(props: DeckProps) {
  const {
    mode,
    canReview,
    canUseAi,
    isDemo,
    initialDeckContext,
    onClose,
    onEdit,
    onReview,
    onAddMeetingAction,
    onToggleActionStatus,
    onSaveMeetingNotes,
    onApproveActionItem,
    onAiAnalysisUpdated,
    onApplyAiKpiNotes,
  } = props;

  const [slideIdx, setSlideIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Context & AI Co-Pilot state
  const [deckContext, setDeckContext] = useState<DeckContextResponse | null>(() => initialDeckContext ?? null);
  const [contextLoading, setContextLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysisResult | null>(() =>
    normalizeAiAnalysis(props.report.ai_analysis)
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiHighlightPulse, setAiHighlightPulse] = useState(false);
  const [adoptedActionKeys, setAdoptedActionKeys] = useState<Record<string, boolean>>({});
  const [adoptingKey, setAdoptingKey] = useState<string | null>(null);
  const [applyingAiNotes, setApplyingAiNotes] = useState(false);
  const [aiNotesAppliedMsg, setAiNotesAppliedMsg] = useState<string | null>(null);

  // Slide 2 interactive Scorecard state
  const [scorecardFilter, setScorecardFilter] = useState<ScorecardFilter>('all');
  const [scorecardView, setScorecardView] = useState<ScorecardViewMode>('cards');
  const [selectedKpiName, setSelectedKpiName] = useState<string>('');

  // Right Side Drawer (Notulensi & Keputusan Live)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('notes');
  const [meetingNotes, setMeetingNotes] = useState<string>(() => props.report.meeting_notes || '');
  const [meetingNotesDraft, setMeetingNotesDraft] = useState<string>(() => props.report.meeting_notes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesFeedback, setNotesFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Drawer quick decision state
  const [drawerAction, setDrawerAction] = useState<LiveMeetingActionInput>({
    title: '',
    owner: '',
    due_date: '',
    source: 'meeting_decision',
    kpi_name: '',
  });
  const [addingDrawerAction, setAddingDrawerAction] = useState(false);

  // Slide 5 action plan state
  const [actionFilter, setActionFilter] = useState<ActionFilterMode>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAction, setNewAction] = useState<LiveMeetingActionInput>({
    title: '',
    owner: '',
    due_date: '',
    source: 'meeting_decision',
    kpi_name: '',
  });
  const [addingAction, setAddingAction] = useState(false);
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);
  const [approvingActionId, setApprovingActionId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const aiPanelRef = useRef<HTMLDivElement>(null);

  const brandName = props.report.brand_name;
  const periodLabel = mode === 'weekly' ? props.report.week_label : props.report.month_label;

  const { visibleRows, excludedCount } = useMemo(
    () => normalizeDeckKpis(mode, props.report),
    [mode, props.report]
  );

  const kpiSelectOptions: SearchableOption[] = useMemo(
    () => visibleRows.map((row) => ({ value: row.kpi_name, label: row.kpi_name })),
    [visibleRows]
  );

  const gate = useMemo(() => checkHumanFirstGate(mode, props.report), [mode, props.report]);

  // Reset report-scoped local states when switching report ID
  useEffect(() => {
    setAiAnalysis(normalizeAiAnalysis(props.report.ai_analysis));
    const initialNotes = props.report.meeting_notes || '';
    setMeetingNotes(initialNotes);
    setMeetingNotesDraft(initialNotes);
    setNotesFeedback(null);
    setAiError(null);
    setAdoptedActionKeys({});
    setAiNotesAppliedMsg(null);
    setSelectedKpiName(visibleRows[0]?.kpi_name || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.report.id]);

  // Sync external updates to ai_analysis or meeting_notes on same report
  useEffect(() => {
    const incomingAi = normalizeAiAnalysis(props.report.ai_analysis);
    if (incomingAi) setAiAnalysis(incomingAi);
  }, [props.report.ai_analysis]);

  useEffect(() => {
    const incomingNotes = props.report.meeting_notes || '';
    setMeetingNotes(incomingNotes);
  }, [props.report.meeting_notes]);

  // Fetch 4-period trends, daily activity summary & AI config status
  useEffect(() => {
    if (initialDeckContext) {
      setDeckContext(initialDeckContext);
      setContextLoading(false);
      return;
    }
    if (isDemo || !props.report.id) return;
    const ctrl = new AbortController();
    setContextLoading(true);
    fetch(
      `/api/reports/deck-context?mode=${encodeURIComponent(mode)}&report_id=${encodeURIComponent(props.report.id)}`,
      { signal: ctrl.signal }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as DeckContextResponse;
      })
      .then((data) => {
        if (data) setDeckContext(data);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setDeckContext(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setContextLoading(false);
      });

    return () => ctrl.abort();
  }, [mode, props.report.id, isDemo, initialDeckContext]);

  // Keep selectedKpiName valid
  useEffect(() => {
    if (visibleRows.length === 0) return;
    if (!selectedKpiName || !visibleRows.some((r) => r.kpi_name === selectedKpiName)) {
      setSelectedKpiName(visibleRows[0].kpi_name);
    }
  }, [visibleRows, selectedKpiName]);

  const isNotesDirty = meetingNotesDraft !== meetingNotes;
  const notesPointCount = useMemo(
    () => parseNarrativePoints(meetingNotesDraft).items.length,
    [meetingNotesDraft]
  );

  async function handleSaveNotes() {
    if (!onSaveMeetingNotes) return;
    setSavingNotes(true);
    setNotesFeedback(null);
    try {
      await onSaveMeetingNotes(meetingNotesDraft);
      setMeetingNotes(meetingNotesDraft);
      setNotesFeedback({ type: 'ok', text: 'Notulensi tersimpan' });
    } catch (err) {
      setNotesFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan notulensi',
      });
    } finally {
      setSavingNotes(false);
    }
  }

  async function submitDrawerDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddMeetingAction || !drawerAction.title.trim()) return;
    setAddingDrawerAction(true);
    try {
      await onAddMeetingAction({
        title: drawerAction.title.trim(),
        owner: drawerAction.owner.trim(),
        due_date: drawerAction.due_date,
        source: 'meeting_decision',
        ...(drawerAction.kpi_name ? { kpi_name: drawerAction.kpi_name } : {}),
      });
      setDrawerAction({
        title: '',
        owner: '',
        due_date: '',
        source: 'meeting_decision',
        kpi_name: '',
      });
    } finally {
      setAddingDrawerAction(false);
    }
  }

  async function submitLiveAction(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddMeetingAction || !newAction.title.trim()) return;
    setAddingAction(true);
    try {
      await onAddMeetingAction({
        title: newAction.title.trim(),
        owner: newAction.owner.trim(),
        due_date: newAction.due_date,
        source: newAction.source,
        ...(newAction.kpi_name ? { kpi_name: newAction.kpi_name } : {}),
      });
      setNewAction({
        title: '',
        owner: '',
        due_date: '',
        source: 'meeting_decision',
        kpi_name: '',
      });
      setShowAddForm(false);
    } finally {
      setAddingAction(false);
    }
  }

  async function handleStatusToggle(actionId: string, status: ActionItemStatus) {
    if (!onToggleActionStatus) return;
    setUpdatingActionId(actionId);
    try {
      await onToggleActionStatus(actionId, status);
    } finally {
      setUpdatingActionId(null);
    }
  }

  async function handleApproveToggle(actionId: string, approved: boolean) {
    if (!onApproveActionItem) return;
    setApprovingActionId(actionId);
    try {
      await onApproveActionItem(actionId, approved);
    } finally {
      setApprovingActionId(null);
    }
  }

  async function handleRunAiAnalysis(force = false) {
    if (!gate.allowed || aiLoading) return;
    if (isDemo) {
      const demoSnapshot = normalizeAiAnalysis(props.report.ai_analysis);
      if (demoSnapshot) setAiAnalysis(demoSnapshot);
      setAiNotesAppliedMsg('Mode Demo: menampilkan hasil analisa AI Co-Pilot simulasi (di laporan nyata akan memanggil OpenRouter).');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiNotesAppliedMsg(null);
    try {
      const res = await fetch('/api/ai-copilot/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          report_id: props.report.id,
          ...(force ? { force: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data.error || 'Gagal menjalankan analisa AI Co-Pilot.');
        return;
      }
      const normalized = normalizeAiAnalysis(data.ai_analysis);
      if (normalized) {
        setAiAnalysis(normalized);
        onAiAnalysisUpdated?.(normalized);
      } else {
        setAiError('Respons AI kosong atau belum valid.');
      }
    } catch {
      setAiError('Koneksi ke layanan AI Co-Pilot terputus.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleAdoptSuggestedAction(act: AiSuggestedAction) {
    if (!onAddMeetingAction) return;
    const key = act.id || act.title;
    setAdoptingKey(key);
    try {
      await onAddMeetingAction({
        title: act.title,
        owner: act.owner_hint || ROLE_LABELS[act.owner_role] || act.owner_role || '',
        due_date: '',
        source: 'meeting_decision',
        ...(act.kpi_name ? { kpi_name: act.kpi_name } : {}),
        ...(act.owner_role ? { owner_role: act.owner_role } : {}),
        ...(act.reason ? { notes: `AI Co-Pilot: ${act.reason}` } : {}),
      });
      setAdoptedActionKeys((prev) => ({ ...prev, [key]: true }));
    } finally {
      setAdoptingKey(null);
    }
  }

  async function handleApplyAiNotesToKpis() {
    if (!onApplyAiKpiNotes || !aiAnalysis) return;
    const notesByKpi: Record<string, string> = {};
    for (const [rawKey, entry] of Object.entries(aiAnalysis.kpi_notes)) {
      const val = (entry.note || entry.insight || '').trim();
      if (!val) continue;
      const canonical =
        visibleRows.find((r) => r.kpi_name.toLowerCase() === rawKey.trim().toLowerCase())?.kpi_name ||
        rawKey;
      notesByKpi[canonical] = val;
    }
    if (Object.keys(notesByKpi).length === 0) return;

    setApplyingAiNotes(true);
    setAiNotesAppliedMsg(null);
    try {
      await onApplyAiKpiNotes(notesByKpi);
      setAiNotesAppliedMsg('Catatan AI berhasil diterapkan ke KPI.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menerapkan catatan AI.');
    } finally {
      setApplyingAiNotes(false);
    }
  }

  function focusAiCopilotPanel() {
    setSlideIdx(1);
    setScorecardView('cards');
    requestAnimationFrame(() => {
      aiPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      setAiHighlightPulse(true);
      window.setTimeout(() => setAiHighlightPulse(false), 1600);
    });
  }

  const renderScorecardSlide = () => {
    const scored = visibleRows.filter((k) => k.evalRes.kind === 'scored');
    const achievedRows = scored.filter((k) => k.evalRes.status === 'achieved');
    const attentionRows = scored.filter(
      (k) => k.evalRes.status === 'at_risk' || k.evalRes.status === 'behind'
    );

    const gmvRow =
      visibleRows.find((k) => isPrimaryGmvKpi(k)) ||
      visibleRows.find((k) => k.unitType === 'CURRENCY' && k.metricCategory === 'KPI_UTAMA') ||
      visibleRows[0];

    // Channel mix breakdown for Hero Card 1
    const shopeeRow = visibleRows.find(
      (k) =>
        !isPrimaryGmvKpi(k) &&
        k.metricCategory === 'KPI_UTAMA' &&
        k.unitType === 'CURRENCY' &&
        /shopee/i.test(k.kpi_name)
    );
    const tiktokRow = visibleRows.find(
      (k) =>
        !isPrimaryGmvKpi(k) &&
        k.metricCategory === 'KPI_UTAMA' &&
        k.unitType === 'CURRENCY' &&
        /tiktok/i.test(k.kpi_name)
    );
    const otherChannelRows = visibleRows.filter(
      (k) =>
        !isPrimaryGmvKpi(k) &&
        k.metricCategory === 'KPI_UTAMA' &&
        k.unitType === 'CURRENCY' &&
        k.kpi_name !== shopeeRow?.kpi_name &&
        k.kpi_name !== tiktokRow?.kpi_name &&
        !/spend|biaya/i.test(k.kpi_name)
    );
    const shopeeVal = shopeeRow?.actualVal ?? 0;
    const tiktokVal = tiktokRow?.actualVal ?? 0;
    const otherVal = otherChannelRows.reduce((sum, r) => sum + (r.actualVal ?? 0), 0);
    const channelTotal = shopeeVal + tiktokVal + otherVal;
    const hasChannelMix = channelTotal > 0 && [shopeeRow, tiktokRow, ...otherChannelRows].filter(Boolean).length >= 2;

    // Ads Efficiency Triad for Hero Card 2
    const roasRow = visibleRows.find((k) => /\broas\b/i.test(k.kpi_name));
    const acosRow = visibleRows.find((k) => /\bacos\b|persentase\s*iklan/i.test(k.kpi_name));
    const spendRow = visibleRows.find(
      (k) =>
        k.metricCategory === 'INFO_ONLY' ||
        /spend\s*iklan|iklan\s*spend|biaya\s*(iklan|marketing)/i.test(k.kpi_name)
    );

    // Output & Demand Pulse for Hero Card 3
    const contentRow = visibleRows.find((k) => /konten\s*publish|total\s*konten/i.test(k.kpi_name))
      || visibleRows.find((k) => /konten|upload/i.test(k.kpi_name));
    const orderRow = visibleRows.find((k) => /total\s*order|\border\b/i.test(k.kpi_name));
    const reachRow = visibleRows.find((k) => /jangkauan|reach|follower/i.test(k.kpi_name));

    const filteredRows = visibleRows.filter((r) => matchesScorecardFilter(r, scorecardFilter));
    const activeKpi =
      filteredRows.find((r) => r.kpi_name === selectedKpiName) ||
      filteredRows[0] ||
      visibleRows.find((r) => r.kpi_name === selectedKpiName) ||
      visibleRows[0];

    const allRootCauses = getAllRootCauseItems(props.report);
    const matchedRootCauses = activeKpi ? findMatchedRootCauses(allRootCauses, activeKpi.kpi_name) : [];
    const activeAiKpiNote = activeKpi ? findAiKpiNote(aiAnalysis?.kpi_notes, activeKpi.kpi_name) : null;
    const activeTrendPoints = activeKpi ? deckContext?.trends?.[activeKpi.kpi_name] : undefined;
    const canTriggerAi = canUseAi !== false;

    const filterCounts: Record<ScorecardFilter, number> = {
      all: visibleRows.length,
      attention: attentionRows.length,
      achieved: achievedRows.length,
      sales: visibleRows.filter((r) => matchesScorecardFilter(r, 'sales')).length,
      ads: visibleRows.filter((r) => matchesScorecardFilter(r, 'ads')).length,
      social: visibleRows.filter((r) => matchesScorecardFilter(r, 'social')).length,
    };

    return (
      <div className="space-y-4">
        {/* 1. Top 3-Pillar Executive Hero Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Pillar 1: Revenue Mix & Primary GMV */}
          <div className="rounded-xl bg-[#131313] border border-white/10 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C]">
                  1. Revenue Mix &amp; Primary GMV
                </div>
                <div className="text-xl font-mono font-bold text-white mt-1 tabular-nums">
                  {gmvRow && gmvRow.actualVal !== null
                    ? formatMetricValue(gmvRow.actualVal, gmvRow.unitType, gmvRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                  {gmvRow
                    ? gmvRow.targetVal > 0
                      ? `Target: ${formatMetricValue(gmvRow.targetVal, gmvRow.unitType, gmvRow.kpi_name)}`
                      : 'Target belum diisi'
                    : 'Belum ada KPI GMV'}
                </div>
              </div>
              {gmvRow && (
                <span className={`badge shrink-0 ${getBadgeClassForEval(gmvRow.evalRes.status)}`}>
                  {gmvRow.evalRes.kind === 'scored' && gmvRow.evalRes.pct !== null
                    ? `${gmvRow.evalRes.pct}%`
                    : gmvRow.evalRes.label}
                </span>
              )}
            </div>

            {hasChannelMix ? (
              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full overflow-hidden bg-white/10 flex">
                  {shopeeVal > 0 && (
                    <div
                      style={{ width: `${(shopeeVal / channelTotal) * 100}%` }}
                      className="bg-orange-400 h-full"
                      title={`Shopee: ${formatMetricValue(shopeeVal, 'CURRENCY')}`}
                    />
                  )}
                  {tiktokVal > 0 && (
                    <div
                      style={{ width: `${(tiktokVal / channelTotal) * 100}%` }}
                      className="bg-sky-400 h-full"
                      title={`TikTok: ${formatMetricValue(tiktokVal, 'CURRENCY')}`}
                    />
                  )}
                  {otherVal > 0 && (
                    <div
                      style={{ width: `${(otherVal / channelTotal) * 100}%` }}
                      className="bg-[#D7AF7C] h-full"
                      title={`Lainnya: ${formatMetricValue(otherVal, 'CURRENCY')}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-neutral-300">
                  {shopeeRow && (
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-orange-400" />
                      Shopee {Math.round((shopeeVal / channelTotal) * 100)}%
                    </span>
                  )}
                  {tiktokRow && (
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-sky-400" />
                      TikTok {Math.round((tiktokVal / channelTotal) * 100)}%
                    </span>
                  )}
                  {otherVal > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#D7AF7C]" />
                      Lainnya {Math.round((otherVal / channelTotal) * 100)}%
                    </span>
                  )}
                </div>
              </div>
            ) : (
              gmvRow && <BulletGaugeBar row={gmvRow} />
            )}
          </div>

          {/* Pillar 2: Ads Efficiency Triad */}
          <div className="rounded-xl bg-[#131313] border border-white/10 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C]">
                2. Ads Efficiency Triad
              </div>
              <span className="text-[10px] font-mono text-neutral-400">ROAS · ACOS · Spend</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2">
                <div className="text-[10px] font-mono text-neutral-400">ROAS</div>
                <div className="text-sm font-mono font-bold text-white mt-0.5 tabular-nums">
                  {roasRow && roasRow.actualVal !== null
                    ? formatMetricValue(roasRow.actualVal, roasRow.unitType, roasRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[10px] font-mono text-neutral-400 truncate mt-0.5">
                  {roasRow && roasRow.targetVal > 0
                    ? `Target ${formatMetricValue(roasRow.targetVal, roasRow.unitType, roasRow.kpi_name)}`
                    : '—'}
                </div>
              </div>

              <div
                className={cn(
                  'rounded-lg border p-2',
                  acosRow?.evalRes.status === 'behind'
                    ? 'bg-red-950/35 border-red-400/40'
                    : acosRow?.evalRes.status === 'achieved'
                      ? 'bg-emerald-950/30 border-emerald-400/35'
                      : 'bg-[#0D0D0D] border-white/10'
                )}
              >
                <div className="text-[10px] font-mono text-neutral-300">ACOS &le; Target</div>
                <div
                  className={cn(
                    'text-sm font-mono font-bold mt-0.5 tabular-nums',
                    acosRow?.evalRes.status === 'behind'
                      ? 'text-red-300'
                      : acosRow?.evalRes.status === 'achieved'
                        ? 'text-emerald-300'
                        : 'text-white'
                  )}
                >
                  {acosRow && acosRow.actualVal !== null
                    ? formatMetricValue(acosRow.actualVal, acosRow.unitType, acosRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[10px] font-mono text-neutral-400 truncate mt-0.5">
                  {acosRow && acosRow.targetVal > 0
                    ? `Max ${formatMetricValue(acosRow.targetVal, acosRow.unitType, acosRow.kpi_name)}`
                    : '—'}
                </div>
              </div>

              <div className="rounded-lg bg-slate-900/50 border border-slate-500/25 p-2">
                <div className="text-[10px] font-mono text-slate-300">Spend</div>
                <div className="text-sm font-mono font-bold text-slate-100 mt-0.5 tabular-nums truncate">
                  {spendRow && spendRow.actualVal !== null
                    ? formatCompactChartVal(spendRow.actualVal, spendRow.unitType, spendRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5">Info Referensi</div>
              </div>
            </div>
          </div>

          {/* Pillar 3: Output & Demand Pulse */}
          <div className="rounded-xl bg-[#131313] border border-white/10 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C]">
                3. Output &amp; Demand Pulse
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                Achieved: {achievedRows.length}/{scored.length}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2">
                <div className="text-[10px] font-mono text-neutral-400 truncate">Konten Publish</div>
                <div className="text-sm font-mono font-bold text-white mt-0.5 tabular-nums">
                  {contentRow && contentRow.actualVal !== null
                    ? formatMetricValue(contentRow.actualVal, contentRow.unitType, contentRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[10px] font-mono text-neutral-400 truncate mt-0.5">
                  {contentRow?.evalRes.kind === 'scored' && contentRow.evalRes.pct !== null
                    ? `${contentRow.evalRes.pct}% target`
                    : 'Output'}
                </div>
              </div>

              <div className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2">
                <div className="text-[10px] font-mono text-neutral-400 truncate">Total Order</div>
                <div className="text-sm font-mono font-bold text-white mt-0.5 tabular-nums">
                  {orderRow && orderRow.actualVal !== null
                    ? formatMetricValue(orderRow.actualVal, orderRow.unitType, orderRow.kpi_name)
                    : '—'}
                </div>
                <div className="text-[10px] font-mono text-neutral-400 truncate mt-0.5">
                  {orderRow?.evalRes.kind === 'scored' && orderRow.evalRes.pct !== null
                    ? `${orderRow.evalRes.pct}% target`
                    : 'Demand'}
                </div>
              </div>

              <div className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2">
                <div className="text-[10px] font-mono text-neutral-400 truncate">
                  {reachRow ? reachRow.kpi_name.split(' ')[0] : 'Perhatian'}
                </div>
                <div className="text-sm font-mono font-bold text-white mt-0.5 tabular-nums truncate">
                  {reachRow && reachRow.actualVal !== null
                    ? formatCompactChartVal(reachRow.actualVal, reachRow.unitType, reachRow.kpi_name)
                    : `${attentionRows.length} KPI`}
                </div>
                <div className="text-[10px] font-mono text-neutral-400 truncate mt-0.5">
                  {reachRow?.evalRes.kind === 'scored' && reachRow.evalRes.pct !== null
                    ? `${reachRow.evalRes.pct}% target`
                    : `${attentionRows.length} perlu atensi`}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Controls Bar: Filter Pills & View Mode Toggle */}
        <div className="no-print flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {SCORECARD_FILTER_PILLS.map((pill) => {
              const active = scorecardFilter === pill.id;
              const cnt = filterCounts[pill.id];
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setScorecardFilter(pill.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors',
                    active
                      ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C] font-semibold'
                      : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                  )}
                >
                  <span>{pill.label}</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono px-1 rounded',
                      active ? 'bg-black/15 text-[#0B0B0B]' : 'bg-white/10 text-neutral-400'
                    )}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#141414] border border-white/15">
            <button
              type="button"
              onClick={() => setScorecardView('cards')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                scorecardView === 'cards'
                  ? 'bg-[#D7AF7C] text-[#0B0B0B]'
                  : 'text-neutral-300 hover:text-white'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Visual Cards
            </button>
            <button
              type="button"
              onClick={() => setScorecardView('table')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                scorecardView === 'table'
                  ? 'bg-[#D7AF7C] text-[#0B0B0B]'
                  : 'text-neutral-300 hover:text-white'
              )}
            >
              <Table2 className="w-3.5 h-3.5" />
              Tabel Ringkas
            </button>
          </div>
        </div>

        {/* 3. Split Workspace (Visual Cards) OR Compact Table */}
        {visibleRows.length === 0 ? (
          <div className="py-10 text-center text-neutral-400 rounded-xl border border-white/10 bg-[#121212] text-sm">
            Belum ada data KPI utama.
          </div>
        ) : scorecardView === 'table' ? (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#111111]">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                    <th className="py-2.5 px-3 text-left">KPI</th>
                    <th className="py-2.5 px-3 text-right">Target</th>
                    <th className="py-2.5 px-3 text-right">Aktual</th>
                    <th className="py-2.5 px-3 text-left">Bullet Gauge</th>
                    <th className="py-2.5 px-3 text-left">Tren 4P</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-left">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-neutral-400 text-xs">
                        Tidak ada KPI yang cocok dengan filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((k) => {
                      const isSelected = activeKpi?.kpi_name === k.kpi_name;
                      const isLowerBetter = k.scoringDirection === 'LOWER_IS_BETTER';
                      const aiNote = findAiKpiNote(aiAnalysis?.kpi_notes, k.kpi_name);
                      return (
                        <tr
                          key={k.id}
                          onClick={() => setSelectedKpiName(k.kpi_name)}
                          className={cn(
                            'border-b border-white/5 cursor-pointer transition-colors',
                            isSelected ? 'bg-[#D7AF7C]/10' : 'hover:bg-white/[0.03]'
                          )}
                        >
                          <td className="py-2.5 px-3 font-medium text-white">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{k.kpi_name}</span>
                              {isLowerBetter && (
                                <span className="text-[10px] font-mono text-[#D7AF7C]">(&le; Target)</span>
                              )}
                              {k.agg_mode && (
                                <span className="text-[10px] font-mono uppercase text-neutral-500">
                                  ({k.agg_mode})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-neutral-400 tabular-nums">
                            {k.targetVal > 0
                              ? formatMetricValue(k.targetVal, k.unitType, k.kpi_name)
                              : 'Target Belum Diisi'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                            {k.actualVal !== null
                              ? formatMetricValue(k.actualVal, k.unitType, k.kpi_name)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 min-w-[130px]">
                            <div className="flex items-center gap-2">
                              <div className="w-20 shrink-0">
                                <BulletGaugeBar row={k} />
                              </div>
                              <span className="text-[11px] font-mono font-bold text-neutral-200 tabular-nums">
                                {k.evalRes.kind === 'scored' && k.evalRes.pct !== null
                                  ? `${k.evalRes.pct}%`
                                  : '—'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <KpiMiniSparkline
                              points={deckContext?.trends?.[k.kpi_name]}
                              lowerIsBetter={isLowerBetter}
                              isInfoOnly={k.evalRes.kind === 'info_only'}
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`badge ${getBadgeClassForEval(k.evalRes.status)}`}>
                              {k.evalRes.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-neutral-300 max-w-[240px]">
                            <div>{k.notes || aiNote?.note || '—'}</div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {activeKpi && (
              <div className="no-print rounded-xl bg-[#131313] border border-[#D7AF7C]/35 p-3.5 flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                    KPI Terpilih · Klik baris tabel untuk mengganti
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    {activeKpi.kpi_name} —{' '}
                    <span className="font-mono text-[#E6C495]">
                      {activeKpi.actualVal !== null
                        ? formatMetricValue(activeKpi.actualVal, activeKpi.unitType, activeKpi.kpi_name)
                        : '—'}
                    </span>
                    {activeKpi.notes ? ` · ${activeKpi.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setScorecardView('cards')}
                  className="btn btn-primary btn-sm shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Buka Panel Bedah &amp; AI Co-Pilot
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Interactive KPI Cards */}
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredRows.length === 0 ? (
                <div className="sm:col-span-2 py-10 text-center text-neutral-400 rounded-xl border border-white/10 bg-[#121212] text-sm">
                  Tidak ada KPI pada filter ini.
                </div>
              ) : (
                filteredRows.map((k) => {
                  const isSelected = activeKpi?.kpi_name === k.kpi_name;
                  const isLowerBetter = k.scoringDirection === 'LOWER_IS_BETTER';
                  const isBehind = k.evalRes.status === 'behind';
                  const isAtRisk = k.evalRes.status === 'at_risk';
                  const isInfoOnly = k.evalRes.kind === 'info_only';
                  const aiNote = findAiKpiNote(aiAnalysis?.kpi_notes, k.kpi_name);

                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setSelectedKpiName(k.kpi_name)}
                      className={cn(
                        'text-left rounded-xl p-3 border transition-all flex flex-col gap-2.5',
                        isSelected
                          ? 'bg-[#191610] border-[#D7AF7C] ring-1 ring-[#D7AF7C]/50'
                          : 'bg-[#131313] border-white/10 hover:border-white/25 hover:bg-[#171717]',
                        isBehind && 'border-l-4 border-l-red-400',
                        !isBehind && isAtRisk && 'border-l-4 border-l-amber-400'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white leading-snug">
                            {k.kpi_name}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            {isLowerBetter && (
                              <span className="text-[10px] font-mono text-[#D7AF7C]">&le; Target</span>
                            )}
                            {isInfoOnly && (
                              <span className="text-[10px] font-mono text-slate-300">Info Referensi</span>
                            )}
                            {k.agg_mode && (
                              <span className="text-[10px] font-mono uppercase text-neutral-500">
                                {k.agg_mode}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`badge shrink-0 ${getBadgeClassForEval(k.evalRes.status)}`}>
                          {k.evalRes.kind === 'scored' && k.evalRes.pct !== null && !isLowerBetter
                            ? `${k.evalRes.pct}%`
                            : k.evalRes.label}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 w-full">
                        <span className="font-mono text-base font-bold text-white tabular-nums">
                          {k.actualVal !== null
                            ? formatMetricValue(k.actualVal, k.unitType, k.kpi_name)
                            : '—'}
                        </span>
                        <span className="text-[11px] font-mono text-neutral-400 tabular-nums truncate">
                          {k.targetVal > 0
                            ? `Tgt: ${formatMetricValue(k.targetVal, k.unitType, k.kpi_name)}`
                            : 'Target belum diisi'}
                        </span>
                      </div>

                      <BulletGaugeBar row={k} />

                      <div className="flex items-center justify-between gap-2 w-full pt-0.5">
                        <KpiMiniSparkline
                          points={deckContext?.trends?.[k.kpi_name]}
                          lowerIsBetter={isLowerBetter}
                          isInfoOnly={isInfoOnly}
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          {k.notes && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-white/10 text-neutral-300"
                              title={k.notes}
                            >
                              Catatan
                            </span>
                          )}
                          {aiNote && (
                            <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-[#2A2216] text-[#E6C495] border border-[#D7AF7C]/35">
                              AI
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Column: Panel Bedah KPI & AI Co-Pilot */}
            <div
              ref={aiPanelRef}
              className={cn(
                'lg:col-span-5 rounded-xl bg-[#131313] border p-4 space-y-3.5 transition-all',
                aiHighlightPulse
                  ? 'border-[#E6C495] ring-2 ring-[#D7AF7C]/60'
                  : 'border-white/15'
              )}
            >
              {activeKpi ? (
                <>
                  {/* Selected KPI Header */}
                  <div className="border-b border-white/10 pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                          Panel Bedah KPI
                        </div>
                        <h3 className="text-base font-bold text-white mt-0.5">{activeKpi.kpi_name}</h3>
                      </div>
                      <span className={`badge shrink-0 ${getBadgeClassForEval(activeKpi.evalRes.status)}`}>
                        {activeKpi.evalRes.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2.5">
                      <div className="rounded-lg bg-[#0D0D0D] border border-white/10 px-2.5 py-1.5">
                        <div className="text-[10px] font-mono text-neutral-400">Aktual</div>
                        <div className="text-sm font-mono font-bold text-white tabular-nums">
                          {activeKpi.actualVal !== null
                            ? formatMetricValue(activeKpi.actualVal, activeKpi.unitType, activeKpi.kpi_name)
                            : '—'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0D0D0D] border border-white/10 px-2.5 py-1.5">
                        <div className="text-[10px] font-mono text-neutral-400">Target</div>
                        <div className="text-sm font-mono font-bold text-neutral-200 tabular-nums">
                          {activeKpi.targetVal > 0
                            ? formatMetricValue(activeKpi.targetVal, activeKpi.unitType, activeKpi.kpi_name)
                            : 'Belum diisi'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SVG 4-Period Trend Chart */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                      <span>Tren 4 Periode Terakhir</span>
                      {contextLoading && <span className="text-[#D7AF7C]">Memuat tren...</span>}
                    </div>
                    <KpiTrendSvgChart
                      points={activeTrendPoints}
                      unitType={activeKpi.unitType}
                      kpiName={activeKpi.kpi_name}
                      targetVal={activeKpi.targetVal}
                    />
                  </div>

                  {/* Catatan KPI & Kontribusi Staf */}
                  <div className="rounded-lg border border-white/10 bg-[#0D0D0D] p-3 space-y-2">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-300">
                      Catatan KPI &amp; Kontribusi Staf
                    </div>
                    <div className="text-xs text-neutral-200 leading-relaxed">
                      {activeKpi.notes ? (
                        activeKpi.notes
                      ) : (
                        <span className="text-neutral-500 italic">Belum ada catatan manual pada KPI ini.</span>
                      )}
                    </div>

                    {matchedRootCauses.length > 0 && (
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        {matchedRootCauses.map((rc) => {
                          const isDugaan = rc.tag === 'Dugaan';
                          const roleName = rc.role ? ROLE_LABELS[rc.role] || rc.role : '';
                          const author = [rc.author_name, roleName].filter(Boolean).join(' · ');
                          return (
                            <div
                              key={rc.id}
                              className="rounded-md bg-white/[0.03] border border-white/10 px-2.5 py-2 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border',
                                    isDugaan
                                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                                      : 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                                  )}
                                >
                                  #{rc.tag}
                                </span>
                                {author && (
                                  <span className="text-[10px] font-mono text-neutral-400">{author}</span>
                                )}
                              </div>
                              <div className="text-neutral-200 leading-relaxed">{rc.text}</div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {deckContext && deckContext.daily_activity_summary.length > 0 && (
                      <div className="pt-2 border-t border-white/10">
                        <div className="text-[10px] font-mono text-neutral-400 mb-1">
                          Aktivitas Harian Terkait (Layer Daily Sprint):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {deckContext.daily_activity_summary.slice(0, 4).map((da) => (
                            <span
                              key={da.kpi_name}
                              className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/5 border border-white/10 text-neutral-300"
                            >
                              {da.kpi_name}: <strong className="text-white">{da.total.toLocaleString('id-ID')}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* AI Co-Pilot Second Opinion Card */}
                  <div className="rounded-xl border border-[#D7AF7C]/35 bg-[#15120D] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        {gate.allowed ? (
                          <Sparkles className="w-4 h-4 text-[#D7AF7C]" />
                        ) : (
                          <Lock className="w-4 h-4 text-amber-300" />
                        )}
                        <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#E6C495]">
                          AI Co-Pilot Second Opinion
                        </span>
                      </div>
                      {(aiAnalysis?.model || deckContext?.ai_model) && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/40 border border-white/10 text-neutral-400 truncate max-w-[160px]">
                          {aiAnalysis?.model || deckContext?.ai_model}
                        </span>
                      )}
                    </div>

                    {!gate.allowed ? (
                      <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 p-3 space-y-1.5">
                        <div className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          Human-First Gate: Tim Wajib Isi Analisis Dulu
                        </div>
                        <ul className="space-y-1 text-[11px] text-amber-100/90 list-disc pl-4">
                          {gate.missingReasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>
                    ) : contextLoading && !deckContext ? (
                      <div className="flex items-center gap-2 text-xs text-neutral-300 py-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D7AF7C]" />
                        Memeriksa status AI Co-Pilot...
                      </div>
                    ) : !deckContext?.ai_enabled || !deckContext?.ai_configured ? (
                      <div className="rounded-lg border border-white/10 bg-[#0D0D0D] p-3 text-xs text-neutral-300 leading-relaxed">
                        AI Co-Pilot belum aktif atau belum terkonfigurasi. Owner/Admin dapat menambahkan API Key OpenRouter di{' '}
                        <strong className="text-[#E6C495]">Pengaturan &rarr; AI Co-Pilot</strong>.
                      </div>
                    ) : (
                      canTriggerAi && (
                        <div className="no-print flex items-center justify-between gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleRunAiAnalysis(Boolean(aiAnalysis))}
                            disabled={aiLoading}
                            className="btn btn-primary btn-sm"
                          >
                            {aiLoading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Menganalisa data...
                              </>
                            ) : aiAnalysis ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5" />
                                Analisa Ulang
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5" />
                                Analisa AI Co-Pilot
                              </>
                            )}
                          </button>
                          {aiAnalysis && onApplyAiKpiNotes && Object.keys(aiAnalysis.kpi_notes).length > 0 && (
                            <button
                              type="button"
                              onClick={handleApplyAiNotesToKpis}
                              disabled={applyingAiNotes}
                              className="btn btn-sm bg-white/10 text-[#E6C495] border border-[#D7AF7C]/40 hover:bg-white/15"
                            >
                              {applyingAiNotes ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Menerapkan...
                                </>
                              ) : (
                                'Terapkan Catatan AI ke KPI'
                              )}
                            </button>
                          )}
                        </div>
                      )
                    )}

                    {aiError && (
                      <div className="rounded-lg border border-red-400/40 bg-red-950/40 px-3 py-2 text-xs text-red-200 flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{aiError}</span>
                      </div>
                    )}

                    {aiNotesAppliedMsg && (
                      <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/35 px-3 py-1.5 text-xs text-emerald-200">
                        {aiNotesAppliedMsg}
                      </div>
                    )}

                    {aiAnalysis && (
                      <div className="space-y-3 pt-1">
                        {aiAnalysis.executive_summary && (
                          <div className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2.5 text-xs text-neutral-200 leading-relaxed">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#D7AF7C] mb-1">
                              Ringkasan Eksekutif AI
                            </div>
                            {renderInlineBoldText(aiAnalysis.executive_summary)}
                          </div>
                        )}

                        {activeAiKpiNote && (
                          <div className="rounded-lg bg-[#1A1610] border border-[#D7AF7C]/40 p-2.5 space-y-1.5 text-xs">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#E6C495]">
                              Insight AI untuk {activeKpi.kpi_name}
                            </div>
                            {activeAiKpiNote.note && (
                              <div className="text-neutral-200">
                                <span className="font-semibold text-white">Ringkas: </span>
                                {activeAiKpiNote.note}
                              </div>
                            )}
                            {activeAiKpiNote.insight && (
                              <div className="text-neutral-200 leading-relaxed">
                                {renderInlineBoldText(activeAiKpiNote.insight)}
                              </div>
                            )}
                            {activeAiKpiNote.blind_spot && (
                              <div className="rounded bg-amber-500/15 border border-amber-400/30 px-2 py-1 text-[11px] text-amber-200">
                                <strong>Blind Spot:</strong> {activeAiKpiNote.blind_spot}
                              </div>
                            )}
                          </div>
                        )}

                        {aiAnalysis.blind_spots.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                              Blind Spots Terdeteksi
                            </div>
                            <ul className="space-y-1">
                              {aiAnalysis.blind_spots.map((bs, idx) => (
                                <li
                                  key={idx}
                                  className="text-xs text-amber-100/90 bg-amber-500/10 border border-amber-400/25 rounded-md px-2.5 py-1.5 leading-snug"
                                >
                                  {renderInlineBoldText(bs)}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {aiAnalysis.suggested_actions.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                              Saran Action Tambahan ({aiAnalysis.suggested_actions.length})
                            </div>
                            <div className="space-y-2">
                              {aiAnalysis.suggested_actions.map((act) => {
                                const key = act.id || act.title;
                                const isAdopted = Boolean(adoptedActionKeys[key]);
                                const isAdopting = adoptingKey === key;
                                return (
                                  <div
                                    key={key}
                                    className="rounded-lg bg-[#0D0D0D] border border-white/10 p-2.5 space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="text-xs font-semibold text-white leading-snug">
                                        {act.title}
                                      </div>
                                      <span
                                        className={cn(
                                          'px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase font-bold border shrink-0',
                                          act.priority === 'high'
                                            ? 'bg-red-500/20 text-red-300 border-red-400/40'
                                            : act.priority === 'low'
                                              ? 'bg-white/10 text-neutral-300 border-white/20'
                                              : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                                        )}
                                      >
                                        {act.priority}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-neutral-400">
                                      {act.kpi_name && (
                                        <span className="text-[#D7AF7C]">KPI: {act.kpi_name}</span>
                                      )}
                                      <span>
                                        PIC: {act.owner_hint || ROLE_LABELS[act.owner_role] || act.owner_role}
                                      </span>
                                    </div>
                                    {act.reason && (
                                      <div className="text-[11px] text-neutral-300 leading-snug">
                                        {act.reason}
                                      </div>
                                    )}
                                    {onAddMeetingAction && (
                                      <div className="no-print pt-1">
                                        <button
                                          type="button"
                                          disabled={isAdopted || isAdopting}
                                          onClick={() => handleAdoptSuggestedAction(act)}
                                          className={cn(
                                            'btn btn-sm w-full text-[11px]',
                                            isAdopted
                                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                              : 'bg-[#2A2216] text-[#E6C495] border border-[#D7AF7C]/45 hover:bg-[#382C1B]'
                                          )}
                                        >
                                          {isAdopted ? (
                                            <>
                                              <Check className="w-3 h-3" />
                                              Diadopsi ke Keputusan Meeting
                                            </>
                                          ) : isAdopting ? (
                                            <>
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                              Menambahkan...
                                            </>
                                          ) : (
                                            <>
                                              <Plus className="w-3 h-3" />
                                              Adopsi ke Keputusan Meeting
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-xs text-neutral-400">
                  Pilih salah satu KPI di sebelah kiri untuk melihat bedah tren &amp; AI Co-Pilot.
                </div>
              )}
            </div>
          </div>
        )}

        {excludedCount > 0 && (
          <div className="text-[11px] text-neutral-400 font-mono">
            Catatan: {excludedCount} metrik aktivitas harian / OKR / project tidak ditampilkan di Scorecard Utama dan dapat dipantau di Rekap KPI Bulanan.
          </div>
        )}
      </div>
    );
  };

  const renderActionsSlide = (rawActions: ActionItem[] | undefined, emptyLabel: string) => {
    const actions = normalizeActionItems(rawActions);
    const meetingCount = actions.filter((a) => a.source === 'meeting_decision').length;
    const teamProposals = actions.filter((a) => a.source !== 'meeting_decision');
    const pendingProposalsCount = teamProposals.filter((a) => !a.approved_by?.trim()).length;
    const ratifiedAndMeetingCount = actions.filter(
      (a) => a.source === 'meeting_decision' || Boolean(a.approved_by?.trim())
    ).length;

    const visibleActions = actions.filter((a) => {
      if (actionFilter === 'pending_proposals') {
        return a.source !== 'meeting_decision' && !a.approved_by?.trim();
      }
      if (actionFilter === 'ratified_or_meeting') {
        return a.source === 'meeting_decision' || Boolean(a.approved_by?.trim());
      }
      return true;
    });

    return (
      <div className="space-y-4">
        <div className="no-print flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
            <span className="px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-300 border border-sky-400/30">
              Usulan Tim: {teamProposals.length} ({pendingProposalsCount} menunggu)
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[#2A2216] text-[#E6C495] border border-[#D7AF7C]/40">
              Keputusan Meeting: {meetingCount}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#141414] border border-white/10">
              {(
                [
                  { id: 'all', label: `Semua (${actions.length})` },
                  { id: 'pending_proposals', label: `Usulan Tim (Menunggu) (${pendingProposalsCount})` },
                  { id: 'ratified_or_meeting', label: `Sudah Disahkan & Keputusan (${ratifiedAndMeetingCount})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setActionFilter(pill.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors',
                    actionFilter === pill.id
                      ? 'bg-[#D7AF7C] text-[#0B0B0B] font-semibold'
                      : 'text-neutral-300 hover:text-white'
                  )}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {onAddMeetingAction && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="btn btn-primary btn-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                {showAddForm ? 'Tutup Form' : 'Tambah Keputusan Meeting'}
              </button>
            )}
          </div>
        </div>

        {showAddForm && onAddMeetingAction && (
          <form
            onSubmit={submitLiveAction}
            className="no-print rounded-xl p-4 bg-[#141414] border border-[#D7AF7C]/40 space-y-3"
          >
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C]">
              Tambah Keputusan / Usulan Baru (Live saat Meeting)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                className={cn(DARK_INPUT_CLS, 'md:col-span-4')}
                placeholder="Apa keputusan / aksi yang harus dikerjakan?"
                value={newAction.title}
                onChange={(e) => setNewAction((p) => ({ ...p, title: e.target.value }))}
                required
              />
              <input
                className={cn(DARK_INPUT_CLS, 'md:col-span-2')}
                placeholder="PIC"
                value={newAction.owner}
                onChange={(e) => setNewAction((p) => ({ ...p, owner: e.target.value }))}
              />
              <div className="md:col-span-2">
                <SearchableSelect
                  options={kpiSelectOptions}
                  value={newAction.kpi_name || ''}
                  onChange={(val) => setNewAction((p) => ({ ...p, kpi_name: val }))}
                  placeholder="KPI (Opsional)"
                  searchPlaceholder="Cari KPI..."
                  allowClear
                />
              </div>
              <input
                className={cn(DARK_INPUT_CLS, 'md:col-span-2')}
                type="date"
                value={newAction.due_date}
                onChange={(e) => setNewAction((p) => ({ ...p, due_date: e.target.value }))}
              />
              <div className="md:col-span-2">
                <SearchableSelect
                  options={ACTION_SOURCE_OPTIONS}
                  value={newAction.source}
                  onChange={(val) =>
                    setNewAction((p) => ({
                      ...p,
                      source: val === 'team_proposal' ? 'team_proposal' : 'meeting_decision',
                    }))
                  }
                  placeholder="Pilih sumber..."
                  searchPlaceholder="Cari sumber..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20"
              >
                Batal
              </button>
              <button type="submit" disabled={addingAction} className="btn btn-primary btn-sm">
                {addingAction ? 'Menyimpan...' : 'Simpan ke Deck & Action Tracker'}
              </button>
            </div>
          </form>
        )}

        {visibleActions.length === 0 ? (
          <div className="py-12 text-center text-neutral-400 text-sm rounded-xl border border-white/10 bg-[#121212]">
            {actions.length === 0 ? emptyLabel : 'Tidak ada action item pada filter ini.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3 text-left">Action Item</th>
                  <th className="py-2.5 px-3 text-center">Sumber &amp; Pengesahan</th>
                  <th className="py-2.5 px-3 text-left">PIC</th>
                  <th className="py-2.5 px-3 text-center">Deadline</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleActions.map((a, idx) => {
                  const isMeeting = a.source === 'meeting_decision';
                  const isApproved = Boolean(a.approved_by && a.approved_by.trim());
                  const safeProofHref = getSafeProofUrl(a.proof_url);
                  const dispOption = CARRY_OVER_DISPOSITION_OPTIONS.find(
                    (opt) => opt.value === a.carry_over_action
                  );
                  const effectiveDue = getEffectiveDueDate(a);
                  const hasRevisedDue = Boolean(
                    a.revised_due_date && a.initial_due_date && a.revised_due_date !== a.initial_due_date
                  );
                  return (
                    <tr key={a.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 text-center font-mono text-neutral-400">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-medium text-white">
                        <div>{a.title || '—'}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {a.kpi_name && (
                            <span className="text-[11px] font-mono text-[#D7AF7C]">KPI: {a.kpi_name}</span>
                          )}
                          {a.is_carry_over && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                              Carry-Over
                            </span>
                          )}
                          {safeProofHref && (
                            <a
                              href={safeProofHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-sky-500/20 text-sky-300 border border-sky-400/40 hover:bg-sky-500/30 transition-colors"
                              title={a.proof_name ? `Bukti: ${a.proof_name}` : 'Buka bukti selesai'}
                            >
                              Bukti Selesai ✓
                            </a>
                          )}
                          {dispOption && (
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border',
                                a.carry_over_action === 'eskalasi_h1'
                                  ? 'bg-red-500/20 text-red-300 border-red-400/45'
                                  : 'bg-purple-500/20 text-purple-300 border-purple-400/45'
                              )}
                            >
                              Langkah Lanjutan: {dispOption.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border',
                              isMeeting
                                ? 'bg-[#2A2216] text-[#E6C495] border-[#D7AF7C]/45'
                                : 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                            )}
                          >
                            {isMeeting ? 'Keputusan Meeting' : 'Usulan Tim'}
                          </span>

                          {!isMeeting && !isApproved && onApproveActionItem && (
                            <button
                              type="button"
                              disabled={approvingActionId === a.id}
                              onClick={() => handleApproveToggle(a.id, true)}
                              className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/45 hover:bg-emerald-500/30 transition-colors disabled:opacity-50"
                            >
                              {approvingActionId === a.id ? 'Mengesahkan...' : '✓ Sahkan'}
                            </button>
                          )}

                          {isApproved &&
                            (onApproveActionItem && !isMeeting ? (
                              <button
                                type="button"
                                disabled={approvingActionId === a.id}
                                onClick={() => handleApproveToggle(a.id, false)}
                                title={`Disahkan oleh ${a.approved_by} — klik untuk batalkan pengesahan`}
                                className="group inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 hover:bg-red-500/15 hover:text-red-200 hover:border-red-400/40 transition-colors"
                              >
                                <span className="group-hover:hidden">✓ Disahkan ({a.approved_by})</span>
                                <span className="hidden group-hover:inline">Batal Sahkan ×</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                                ✓ Disahkan ({a.approved_by})
                              </span>
                            ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#D7AF7C]">{a.owner || '—'}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-neutral-300">
                        {hasRevisedDue ? (
                          <div className="space-y-0.5">
                            <div className="text-amber-300 font-semibold">
                              Revisi: {a.revised_due_date}
                            </div>
                            <div className="text-[10px] text-neutral-400 line-through">
                              🔒 Awal: {a.initial_due_date}
                            </div>
                          </div>
                        ) : effectiveDue ? (
                          <div className="space-y-0.5">
                            <div>{effectiveDue}</div>
                            {a.initial_due_date && (
                              <div className="text-[10px] text-neutral-400">🔒 Awal</div>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {onToggleActionStatus ? (
                          <>
                            <div className="no-print min-w-[116px]">
                              <SearchableSelect
                                options={ACTION_STATUS_OPTIONS}
                                value={a.status}
                                disabled={updatingActionId === a.id}
                                onChange={(val) => handleStatusToggle(a.id, val as ActionItemStatus)}
                                searchPlaceholder="Ubah status..."
                              />
                            </div>
                            <span
                              className={`hidden print:inline-block badge ${
                                a.status === 'done'
                                  ? 'status-achieved'
                                  : a.status === 'blocked'
                                    ? 'status-behind'
                                    : 'status-at-risk'
                              }`}
                            >
                              {a.status}
                            </span>
                          </>
                        ) : (
                          <span
                            className={`badge ${
                              a.status === 'done'
                                ? 'status-achieved'
                                : a.status === 'blocked'
                                  ? 'status-behind'
                                  : 'status-at-risk'
                            }`}
                          >
                            {a.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const slides: SlideDef[] =
    mode === 'weekly'
      ? buildWeeklySlides(props.report, visibleRows, renderScorecardSlide, renderActionsSlide)
      : buildMonthlySlides(props.report, visibleRows, renderScorecardSlide, renderActionsSlide);

  const total = slides.length;
  const safeIdx = Math.min(Math.max(slideIdx, 0), total - 1);
  const current = slides[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const targetEl = e.target as HTMLElement | null;
      const isEditingControl = (el: HTMLElement | null) =>
        Boolean(
          el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.tagName === 'SELECT' ||
              el.isContentEditable)
        );
      const isTyping = isEditingControl(activeEl) || isEditingControl(targetEl);

      if (e.key === 'Escape') {
        if (document.querySelector('[role="listbox"]')) return;
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
        return;
      }

      if (isTyping) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideIdx((i) => Math.min(i + 1, total - 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideIdx((i) => Math.max(i - 1, 0));
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleFullscreen();
      } else if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total, onClose, drawerOpen]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  async function handleDownloadPptx() {
    setExporting(true);
    try {
      if (props.mode === 'weekly') {
        await exportWeeklyPptx(props.report);
      } else {
        await exportMonthlyPptx(props.report);
      }
    } finally {
      setExporting(false);
    }
  }

  const recentMeetingDecisions = useMemo(
    () => normalizeActionItems(props.report.action_items).filter((a) => a.source === 'meeting_decision'),
    [props.report.action_items]
  );

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#050505] text-[#FAFAFA] flex flex-col overflow-hidden"
    >
      {/* Top Executive Presentation Toolbar */}
      <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 bg-[#0A0A0A] border-b border-white/10 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors shrink-0"
            title="Tutup presentasi (Esc)"
            aria-label="Tutup presentasi"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#2A2216] text-[#D7AF7C] border border-[#D7AF7C]/40">
                {mode === 'weekly' ? 'WRM' : 'MRM'}
              </span>
              {isDemo && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40">
                  Mode Demo (Simulasi)
                </span>
              )}
              <span className="font-display font-bold text-sm text-white truncate">{brandName}</span>
            </div>
            <div className="text-xs text-neutral-400 font-mono truncate">{periodLabel}</div>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={cn(
              'btn btn-sm border transition-colors',
              drawerOpen
                ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C]'
                : 'bg-white/10 text-neutral-100 border-white/15 hover:bg-white/20'
            )}
            title="Buka/Tutup Notulensi & Keputusan Live (N)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Notulensi Live</span>
            {notesPointCount > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-mono font-bold',
                  drawerOpen ? 'bg-black/20 text-[#0B0B0B]' : 'bg-[#2A2216] text-[#E6C495]'
                )}
              >
                {notesPointCount}
              </span>
            )}
            {isNotesDirty && (
              <span
                className="w-2 h-2 rounded-full bg-amber-400"
                title="Ada perubahan notulensi belum disimpan"
              />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={focusAiCopilotPanel}
            className={cn(
              'btn btn-sm border transition-colors',
              gate.allowed
                ? 'bg-[#2A2216] text-[#E6C495] border-[#D7AF7C]/45 hover:bg-[#3A2E1D]'
                : 'bg-white/5 text-neutral-300 border-white/15 hover:bg-white/10'
            )}
            title={
              gate.allowed
                ? 'Buka Panel AI Co-Pilot di Scorecard'
                : 'AI Co-Pilot terkunci sebelum analisis & usulan tim diisi'
            }
          >
            {gate.allowed ? (
              <Sparkles className="w-3.5 h-3.5 text-[#D7AF7C]" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>AI Co-Pilot</span>
            {aiAnalysis && (
              <span className="px-1 py-0.5 rounded text-[9.5px] font-mono bg-emerald-500/20 text-emerald-300">
                ✓
              </span>
            )}
          </button>

          {canReview && onReview && (
            <button
              type="button"
              onClick={onReview}
              className="btn btn-sm bg-[#0F3027] text-[#34D399] border border-[#34D399]/40 hover:bg-[#144236]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Review Owner
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/15"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Form
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/15"
            title="Cetak semua slide / Save PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadPptx}
            disabled={exporting}
            className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/15"
            title="Download file PowerPoint (.pptx)"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Membuat PPTX...' : 'Download .pptx'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="btn btn-primary btn-sm"
            title="Layar penuh (F)"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Keluar Fullscreen (F)' : 'Presentasi Fullscreen (F)'}</span>
          </button>
        </div>
      </div>

      {/* Main Stage + Slide-Over Notulensi & Keputusan Live Drawer */}
      <div className="no-print relative flex-1 flex overflow-hidden">
        <div className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-[1260px] min-h-[540px] max-h-full bg-[#0A0A0A] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden relative">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#D7AF7C] via-[#E6C495] to-[#BD9159] shrink-0" />

            {safeIdx > 0 && (
              <div className="px-6 sm:px-8 pt-5 pb-3.5 border-b border-white/10 flex items-end justify-between gap-4 shrink-0">
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D7AF7C]">
                    {current.kicker}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-1 tracking-tight">
                    {current.title}
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-semibold text-white">{brandName}</div>
                  <div className="text-[11px] font-mono text-neutral-400">{periodLabel}</div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-5">{current.render()}</div>

            <div className="px-6 sm:px-8 py-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-400 shrink-0 bg-[#080808]">
              <span className="font-mono">ZANEVA BrandOps · Interactive Presentation Room</span>
              <span className="font-mono font-semibold text-[#D7AF7C]">
                Slide {safeIdx + 1} / {total}
              </span>
            </div>
          </div>
        </div>

        {/* Right Side Drawer: Notulensi & Keputusan Live */}
        {drawerOpen && (
          <aside
            aria-label="Notulensi dan Keputusan Live"
            className="w-full sm:w-[420px] shrink-0 bg-[#0D0D0D] border-l border-white/15 shadow-2xl flex flex-col z-20"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#111111]">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#E6C495]">
                  Notulensi &amp; Keputusan Live
                </div>
                <div className="text-[11px] font-mono text-neutral-400 truncate mt-0.5">
                  Aktif di Slide {safeIdx + 1}: {current.label} · Tekan N untuk tutup
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 shrink-0"
                title="Tutup panel (Esc / N)"
                aria-label="Tutup drawer notulensi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 pt-3 pb-2 border-b border-white/10 flex gap-1.5">
              <button
                type="button"
                onClick={() => setDrawerTab('notes')}
                className={cn(
                  'flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5',
                  drawerTab === 'notes'
                    ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C]'
                    : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                )}
              >
                <span>Notulensi (Rich)</span>
                {isNotesDirty && (
                  <span
                    className={cn(
                      'w-2 h-2 rounded-full',
                      drawerTab === 'notes' ? 'bg-amber-900' : 'bg-amber-400'
                    )}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('decision')}
                className={cn(
                  'flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5',
                  drawerTab === 'decision'
                    ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C]'
                    : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                )}
              >
                <span>+ Keputusan Cepat</span>
                {recentMeetingDecisions.length > 0 && (
                  <span
                    className={cn(
                      'px-1.5 py-0.2 rounded text-[10px] font-mono',
                      drawerTab === 'decision' ? 'bg-black/20 text-[#0B0B0B]' : 'bg-white/10 text-neutral-300'
                    )}
                  >
                    {recentMeetingDecisions.length}
                  </span>
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {drawerTab === 'notes' ? (
                onSaveMeetingNotes ? (
                  <div className="space-y-3">
                    <BulletPointsInput
                      darkSurface
                      enableRichTools
                      compact
                      label="Notulensi Diskusi Meeting"
                      value={meetingNotesDraft}
                      onChange={(nextVal) => {
                        setMeetingNotesDraft(nextVal);
                        if (notesFeedback) setNotesFeedback(null);
                      }}
                      defaultStyle="bullet"
                      placeholder="Catat arahan owner, keputusan penting, atau tindak lanjut..."
                      maxRowsHeightClass="max-h-[46vh]"
                    />

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] font-mono">
                        {isNotesDirty ? (
                          <span className="text-amber-300">● Belum disimpan</span>
                        ) : notesFeedback ? (
                          <span className={notesFeedback.type === 'ok' ? 'text-emerald-300' : 'text-red-300'}>
                            {notesFeedback.text}
                          </span>
                        ) : meetingNotes.trim() ? (
                          <span className="text-emerald-300">✓ Tersimpan</span>
                        ) : (
                          <span className="text-neutral-400">Belum ada notulensi</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleSaveNotes}
                        disabled={savingNotes || !isNotesDirty}
                        className="btn btn-primary btn-sm"
                      >
                        {savingNotes ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Menyimpan...
                          </>
                        ) : (
                          'Simpan Notulensi'
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                      Notulensi Meeting (Read-Only)
                    </div>
                    {parseNarrativePoints(meetingNotes).items.length === 0 ? (
                      <div className="text-xs text-neutral-400 italic py-4">
                        Belum ada notulensi meeting tersimpan.
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {parseNarrativePoints(meetingNotes).items.map((pt, idx) => (
                          <li
                            key={idx}
                            className="rounded-lg bg-[#141414] border border-white/10 p-2.5 text-xs text-neutral-100 leading-relaxed flex items-start gap-2"
                          >
                            <span className="font-mono text-[#D7AF7C] font-bold shrink-0">
                              {parseNarrativePoints(meetingNotes).style === 'numbered' ? `${idx + 1}.` : '•'}
                            </span>
                            <span>{renderInlineBoldText(pt)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  {onAddMeetingAction ? (
                    <form onSubmit={submitDrawerDecision} className="space-y-2.5 rounded-xl bg-[#141414] border border-white/15 p-3">
                      <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C]">
                        Catat Keputusan Meeting Baru
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono text-neutral-300 mb-1">
                          Aksi / Keputusan
                        </label>
                        <input
                          className={DARK_INPUT_CLS}
                          placeholder="Contoh: Fokus live 2 jam/hari di jam prime time"
                          value={drawerAction.title}
                          onChange={(e) => setDrawerAction((p) => ({ ...p, title: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-mono text-neutral-300 mb-1">
                            PIC
                          </label>
                          <input
                            className={DARK_INPUT_CLS}
                            placeholder="Nama / Role PIC"
                            value={drawerAction.owner}
                            onChange={(e) => setDrawerAction((p) => ({ ...p, owner: e.target.value }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono text-neutral-300 mb-1">
                            Deadline
                          </label>
                          <input
                            type="date"
                            className={DARK_INPUT_CLS}
                            value={drawerAction.due_date}
                            onChange={(e) => setDrawerAction((p) => ({ ...p, due_date: e.target.value }))}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono text-neutral-300 mb-1">
                          KPI Terkait (Opsional)
                        </label>
                        <SearchableSelect
                          options={kpiSelectOptions}
                          value={drawerAction.kpi_name || ''}
                          onChange={(val) => setDrawerAction((p) => ({ ...p, kpi_name: val }))}
                          placeholder="Pilih KPI terkait..."
                          searchPlaceholder="Cari KPI..."
                          allowClear
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={addingDrawerAction || !drawerAction.title.trim()}
                        className="btn btn-primary btn-sm w-full"
                      >
                        {addingDrawerAction ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Menyimpan...
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Simpan Keputusan Meeting
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <div className="rounded-lg bg-[#141414] border border-white/10 p-3 text-xs text-neutral-400">
                      Mode baca saja — penambahan keputusan tidak aktif pada laporan ini.
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300">
                      Keputusan Meeting Tercatat ({recentMeetingDecisions.length})
                    </div>
                    {recentMeetingDecisions.length === 0 ? (
                      <div className="text-xs text-neutral-500 italic">
                        Belum ada Keputusan Meeting ditambahkan.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recentMeetingDecisions.map((dec) => (
                          <div
                            key={dec.id}
                            className="rounded-lg bg-[#141414] border border-white/10 p-2.5 space-y-1"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-white leading-snug">
                                {dec.title}
                              </span>
                              <span
                                className={`badge shrink-0 ${
                                  dec.status === 'done'
                                    ? 'status-achieved'
                                    : dec.status === 'blocked'
                                      ? 'status-behind'
                                      : 'status-at-risk'
                                }`}
                              >
                                {dec.status}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-neutral-400">
                              <span className="text-[#D7AF7C]">PIC: {dec.owner || '—'}</span>
                              {dec.kpi_name && <span>KPI: {dec.kpi_name}</span>}
                              {getEffectiveDueDate(dec) && <span>Due: {getEffectiveDueDate(dec)}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Slide Controls & Thumbnails */}
      <div className="no-print px-4 py-2.5 bg-[#0A0A0A] border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSlideIdx(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                idx === safeIdx
                  ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C] font-semibold'
                  : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
              }`}
            >
              {idx + 1}. {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden lg:inline text-[11px] text-neutral-400 font-mono mr-2">
            &larr; / &rarr; slide &middot; N notulensi &middot; F fullscreen
          </span>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.max(i - 1, 0))}
            disabled={safeIdx === 0}
            className="btn btn-sm bg-white/10 text-white hover:bg-white/20 disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" />
            Prev
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.min(i + 1, total - 1))}
            disabled={safeIdx === total - 1}
            className="btn btn-primary btn-sm disabled:opacity-35"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Print-Only View: All Slides Stacked Cleanly */}
      <div className="hidden print:block bg-white text-black p-4">
        {slides.map((s, idx) => (
          <div
            key={s.id}
            style={{ pageBreakAfter: idx < total - 1 ? 'always' : 'auto', marginBottom: 24 }}
            className="border border-neutral-300 rounded-xl p-6"
          >
            <div className="flex justify-between items-center border-b border-neutral-300 pb-2 mb-4">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-600">{s.kicker}</div>
                <div className="text-lg font-bold">{s.title}</div>
              </div>
              <div className="text-right text-xs text-neutral-600">
                <div className="font-semibold">{brandName}</div>
                <div>
                  {periodLabel} &middot; Slide {idx + 1}/{total}
                </div>
              </div>
            </div>
            {s.render()}
          </div>
        ))}
      </div>
    </div>
  );
}

function NarrativeCard({
  title,
  accent,
  body,
}: {
  title: string;
  accent: string;
  body?: string | null;
}) {
  const parsed = parseNarrativePoints(body);
  return (
    <div className="rounded-xl bg-[#131313] border border-white/10 overflow-hidden flex flex-col h-full">
      <div className="h-1 w-full" style={{ background: accent }} />
      <div className="p-5 flex-1 flex flex-col">
        <div
          className="text-xs font-mono font-bold uppercase tracking-widest mb-3.5"
          style={{ color: accent }}
        >
          {title}
        </div>
        {parsed.items.length === 0 ? (
          <div className="text-sm text-neutral-500 italic">Belum diisi.</div>
        ) : (
          <ul className="space-y-2.5 flex-1">
            {parsed.items.map((pt, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-neutral-100 leading-relaxed">
                <span
                  className="font-mono text-xs font-bold shrink-0 mt-0.5 min-w-[18px]"
                  style={{ color: accent }}
                >
                  {parsed.style === 'numbered' ? `${idx + 1}.` : '•'}
                </span>
                <span>{renderInlineBoldText(pt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function RootCauseSlideCard({
  body,
  items,
  divisionContributions,
}: {
  body?: string | null;
  items?: unknown;
  divisionContributions?: unknown;
}) {
  const direct = normalizeRootCauseItems(items);
  const contribs = normalizeDivisionContributions(divisionContributions);
  const combined: RootCauseItem[] = [...direct];
  const seen = new Set(direct.map((d) => `${d.id}:${d.text.toLowerCase()}`));
  for (const c of contribs) {
    for (const rc of c.root_causes) {
      const key = `${rc.id}:${rc.text.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        ...rc,
        role: rc.role || c.role,
        author_name: rc.author_name || c.user_name,
      });
    }
  }

  if (combined.length === 0) {
    return <NarrativeCard title="Root Cause — Akar Masalah" accent="#F87171" body={body} />;
  }

  return (
    <div className="rounded-xl bg-[#131313] border border-white/10 overflow-hidden flex flex-col h-full">
      <div className="h-1 w-full bg-[#F87171]" />
      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#F87171]">
            Root Cause — Akar Masalah
          </div>
          <span className="text-[10px] font-mono text-neutral-400">
            {combined.length} poin terstruktur
          </span>
        </div>
        <ul className="space-y-2.5 flex-1">
          {combined.map((item) => {
            const isDugaan = item.tag === 'Dugaan';
            const roleLabel = item.role ? ROLE_LABELS[item.role] || item.role : '';
            const authorInfo = [item.author_name, roleLabel].filter(Boolean).join(' · ');
            return (
              <li
                key={item.id}
                className="rounded-lg bg-white/[0.03] border border-white/10 p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                      isDugaan
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400/45'
                        : 'bg-sky-500/20 text-sky-300 border-sky-400/45'
                    }`}
                  >
                    #{item.tag}
                  </span>
                  {item.kpi_name && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#2A2216] text-[#D7AF7C] border border-[#D7AF7C]/35">
                      KPI: {item.kpi_name}
                    </span>
                  )}
                  {authorInfo && (
                    <span className="text-[11px] font-mono text-neutral-400 ml-auto">
                      {authorInfo}
                    </span>
                  )}
                </div>
                <div className="text-sm text-neutral-100 leading-relaxed">
                  {renderInlineBoldText(item.text)}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function buildWeeklySlides(
  report: WeeklyDeckReport,
  kpis: NormalizedDeckKpiRow[],
  renderScorecardSlide: () => React.ReactNode,
  renderActionsSlide: (rawActions: ActionItem[] | undefined, emptyLabel: string) => React.ReactNode
): SlideDef[] {
  const scored = kpis.filter((k) => k.evalRes.kind === 'scored');
  const overallScore =
    scored.length > 0
      ? Math.round(scored.reduce((s, k) => s + (k.evalRes.score ?? 0), 0) / scored.length)
      : null;
  const achievedCount = scored.filter((k) => k.evalRes.status === 'achieved').length;
  const behindCount = scored.filter(
    (k) => k.evalRes.status === 'behind' || k.evalRes.status === 'at_risk'
  ).length;
  const gmvKpi =
    kpis.find((k) => isPrimaryGmvKpi(k)) ||
    kpis.find((k) => k.unitType === 'CURRENCY' && k.metricCategory === 'KPI_UTAMA') ||
    kpis[0];
  const actions = normalizeActionItems(report.action_items);
  const openActions = actions.filter((a) => a.status !== 'done').length;

  return [
    {
      id: 'cover',
      label: 'Ringkasan',
      kicker: 'Weekly Report Meeting (WRM)',
      title: `${report.brand_name} — ${report.week_label}`,
      render: () => (
        <div className="h-full flex flex-col justify-between gap-6">
          <div className="pt-2">
            <div className="text-xs font-mono font-bold uppercase tracking-[0.25em] text-[#D7AF7C]">
              WEEKLY REPORT MEETING (WRM) · ZANEVA HOLDING
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-tight mt-2">
              {report.brand_name}
            </h1>
            <div className="text-lg text-neutral-400 font-mono mt-1">{report.week_label}</div>
            <div className="flex items-center gap-3 flex-wrap mt-4">
              <span
                className={`badge ${
                  report.status === 'reviewed'
                    ? 'status-achieved'
                    : report.status === 'needs_revision'
                      ? 'status-at-risk'
                      : 'status-on-track'
                }`}
              >
                {report.status.replace('_', ' ')}
              </span>
              <span className="text-xs text-neutral-400">
                Disubmit oleh: <strong className="text-neutral-200">{report.submitted_by || '—'}</strong>
              </span>
              {report.reviewed_by && (
                <span className="text-xs text-neutral-400">
                  Reviewer: <strong className="text-[#D7AF7C]">{report.reviewed_by}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Overall Effective Score',
                value: overallScore !== null ? `${overallScore}%` : '—',
                sub: overallScore !== null ? `${scored.length} KPI bertarget dinilai` : 'Belum ada KPI bertarget',
                color: overallScore !== null ? getProgressColor(overallScore) : '#9A9A9A',
              },
              {
                label: gmvKpi?.kpi_name || 'Total GMV',
                value:
                  gmvKpi && gmvKpi.actualVal !== null
                    ? formatMetricValue(gmvKpi.actualVal, gmvKpi.unitType, gmvKpi.kpi_name)
                    : '—',
                sub: gmvKpi
                  ? gmvKpi.targetVal > 0
                    ? `Target ${formatMetricValue(gmvKpi.targetVal, gmvKpi.unitType, gmvKpi.kpi_name)}${
                        gmvKpi.evalRes.kind === 'scored' && gmvKpi.evalRes.pct !== null
                          ? ` (${gmvKpi.evalRes.pct}%)`
                          : ''
                      }`
                    : 'Target belum diisi'
                  : '—',
                color: '#D7AF7C',
              },
              {
                label: 'Achieved / Behind',
                value: `${achievedCount} / ${behindCount}`,
                sub: `${achievedCount} tercapai · ${behindCount} < 70%`,
                color: behindCount > 0 ? '#F87171' : '#34D399',
              },
              {
                label: 'Action Items',
                value: `${actions.length}`,
                sub: `${openActions} open/blocked · ${actions.length - openActions} done`,
                color: openActions > 0 ? '#F59E0B' : '#34D399',
              },
            ].map((c) => (
              <div key={c.label} className="rounded-xl bg-[#141414] border border-white/10 overflow-hidden">
                <div className="h-1 w-full" style={{ background: c.color }} />
                <div className="p-4">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">{c.label}</div>
                  <div className="font-mono text-2xl font-bold mt-2 tabular-nums" style={{ color: c.color }}>
                    {c.value}
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1.5">{c.sub}</div>
                </div>
              </div>
            ))}
          </div>

          {report.review_notes && (
            <div className="rounded-xl bg-[#1A1610] border border-[#D7AF7C]/40 p-4">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C] mb-1">
                Catatan Review Owner {report.reviewed_by ? `(${report.reviewed_by})` : ''}
              </div>
              <div className="text-sm text-neutral-100 whitespace-pre-wrap">{report.review_notes}</div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'scorecard',
      label: 'KPI Scorecard',
      kicker: 'KPI Scorecard & AI Co-Pilot',
      title: 'Performa KPI Mingguan — Target, Tren & Diagnosa',
      render: renderScorecardSlide,
    },
    {
      id: 'highlights',
      label: 'Highlights',
      kicker: 'Refleksi Mingguan',
      title: 'Highlights & Lowlights',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-full min-h-[340px]">
          <NarrativeCard title="Highlights — Pencapaian Terbaik" accent="#34D399" body={report.highlights} />
          <NarrativeCard title="Lowlights — Kendala & Kekurangan" accent="#F59E0B" body={report.lowlights} />
        </div>
      ),
    },
    {
      id: 'rootcause',
      label: 'Root Cause',
      kicker: 'Analisa & Keputusan',
      title: 'Root Cause, Action Plan & Eskalasi Owner',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-full min-h-[340px]">
          <RootCauseSlideCard
            body={report.root_cause}
            items={report.root_cause_items}
            divisionContributions={report.division_contributions}
          />
          <div className="grid grid-rows-2 gap-4">
            <NarrativeCard title="Action Plan (Poin Utama)" accent="#D7AF7C" body={report.action_plan} />
            <NarrativeCard
              title="Eskalasi ke Owner"
              accent="#60A5FA"
              body={report.eskalasi || 'Tidak ada eskalasi khusus minggu ini.'}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'actions',
      label: 'Action Items',
      kicker: 'Komitmen Eksekusi (Usulan Tim + Keputusan Meeting)',
      title: 'Action Items Minggu Depan',
      render: () =>
        renderActionsSlide(
          report.action_items,
          'Belum ada Action Item. Klik "Tambah Keputusan Meeting" di atas untuk menambahkan langsung saat rapat.'
        ),
    },
  ];
}

function buildMonthlySlides(
  report: MonthlyDeckReport,
  scorecard: NormalizedDeckKpiRow[],
  renderScorecardSlide: () => React.ReactNode,
  renderActionsSlide: (rawActions: ActionItem[] | undefined, emptyLabel: string) => React.ReactNode
): SlideDef[] {
  const scored = scorecard.filter((e) => e.evalRes.kind === 'scored');
  const overallScore =
    scored.length > 0
      ? Math.round(scored.reduce((s, e) => s + (e.evalRes.score ?? 0), 0) / scored.length)
      : null;
  const achievedCount = scored.filter((e) => e.evalRes.status === 'achieved').length;
  const onTrackCount = scored.filter((e) => e.evalRes.status === 'on_track').length;
  const behindCount = scored.filter(
    (e) => e.evalRes.status === 'behind' || e.evalRes.status === 'at_risk'
  ).length;
  const gmvRow =
    scorecard.find((e) => isPrimaryGmvKpi(e)) ||
    scorecard.find((e) => e.unitType === 'CURRENCY' && e.metricCategory === 'KPI_UTAMA') ||
    scorecard[0];

  return [
    {
      id: 'cover',
      label: 'Ringkasan',
      kicker: 'Monthly Report Meeting (MRM)',
      title: `${report.brand_name} — ${report.month_label}`,
      render: () => (
        <div className="h-full flex flex-col justify-between gap-6">
          <div className="pt-2">
            <div className="text-xs font-mono font-bold uppercase tracking-[0.25em] text-[#D7AF7C]">
              MONTHLY REPORT MEETING (MRM) · ZANEVA HOLDING
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-tight mt-2">
              {report.brand_name}
            </h1>
            <div className="text-lg text-neutral-400 font-mono mt-1">{report.month_label}</div>
            <div className="flex items-center gap-3 flex-wrap mt-4">
              <span
                className={`badge ${
                  report.status === 'reviewed'
                    ? 'status-achieved'
                    : report.status === 'needs_revision'
                      ? 'status-at-risk'
                      : 'status-on-track'
                }`}
              >
                {report.status.replace('_', ' ')}
              </span>
              <span className="text-xs text-neutral-400">
                Disubmit oleh: <strong className="text-neutral-200">{report.submitted_by || '—'}</strong>
              </span>
              {report.reviewed_by && (
                <span className="text-xs text-neutral-400">
                  Reviewer: <strong className="text-[#D7AF7C]">{report.reviewed_by}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Overall Monthly Score',
                value: overallScore !== null ? `${overallScore}%` : '—',
                sub: overallScore !== null ? `Rata-rata ${scored.length} KPI bertarget` : 'Belum ada KPI bertarget',
                color: overallScore !== null ? getProgressColor(overallScore) : '#9A9A9A',
              },
              {
                label: gmvRow?.kpi_name || 'Total GMV',
                value:
                  gmvRow && gmvRow.actualVal !== null
                    ? formatMetricValue(gmvRow.actualVal, gmvRow.unitType, gmvRow.kpi_name)
                    : '—',
                sub: gmvRow
                  ? gmvRow.targetVal > 0
                    ? `Target ${formatMetricValue(gmvRow.targetVal, gmvRow.unitType, gmvRow.kpi_name)}${
                        gmvRow.evalRes.kind === 'scored' && gmvRow.evalRes.pct !== null
                          ? ` (${gmvRow.evalRes.pct}%)`
                          : ''
                      }`
                    : 'Target belum diisi'
                  : '—',
                color: '#D7AF7C',
              },
              {
                label: 'Achieved / On Track',
                value: `${achievedCount} / ${onTrackCount}`,
                sub: `${achievedCount} >= 100% · ${onTrackCount} 70-99%`,
                color: '#34D399',
              },
              {
                label: 'At Risk / Behind',
                value: `${behindCount}`,
                sub: 'KPI skor < 70% bulan ini',
                color: behindCount > 0 ? '#F87171' : '#34D399',
              },
            ].map((c) => (
              <div key={c.label} className="rounded-xl bg-[#141414] border border-white/10 overflow-hidden">
                <div className="h-1 w-full" style={{ background: c.color }} />
                <div className="p-4">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">{c.label}</div>
                  <div className="font-mono text-2xl font-bold mt-2 tabular-nums" style={{ color: c.color }}>
                    {c.value}
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1.5">{c.sub}</div>
                </div>
              </div>
            ))}
          </div>

          {report.review_notes && (
            <div className="rounded-xl bg-[#1A1610] border border-[#D7AF7C]/40 p-4">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D7AF7C] mb-1">
                Catatan Review Owner {report.reviewed_by ? `(${report.reviewed_by})` : ''}
              </div>
              <div className="text-sm text-neutral-100 whitespace-pre-wrap">{report.review_notes}</div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'scorecard',
      label: 'Monthly Scorecard',
      kicker: 'Monthly Scorecard & AI Co-Pilot',
      title: 'Rekap Pencapaian KPI Bulanan — Target, Tren & Diagnosa',
      render: renderScorecardSlide,
    },
    {
      id: 'reflection',
      label: 'Keberhasilan & Kendala',
      kicker: 'Refleksi Bulanan',
      title: 'Keberhasilan & Kendala Bulan Ini',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-full min-h-[340px]">
          <NarrativeCard title="Keberhasilan Terbesar Bulan Ini" accent="#34D399" body={report.keberhasilan} />
          <NarrativeCard title="Kendala & Pelajaran Bulan Ini" accent="#F87171" body={report.kegagalan} />
        </div>
      ),
    },
    {
      id: 'strategy',
      label: 'Kompetitor & Strategi',
      kicker: 'Strategi Bulan Depan',
      title: 'Insight Kompetitor & Rencana Strategis',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-full min-h-[340px]">
          <NarrativeCard title="Insight Kompetitor" accent="#60A5FA" body={report.insight_kompetitor} />
          <NarrativeCard title="Rencana Strategis Bulan Depan" accent="#D7AF7C" body={report.rencana_strategis} />
        </div>
      ),
    },
    {
      id: 'actions',
      label: 'Action Plan',
      kicker: 'Komitmen Bulanan (Usulan Tim + Keputusan Meeting)',
      title: 'Action Items & Keputusan MRM',
      render: () =>
        renderActionsSlide(
          report.action_items,
          'Belum ada Action Item bulanan. Klik "Tambah Keputusan Meeting" di atas untuk menambahkan langsung saat rapat MRM.'
        ),
    },
  ];
}
