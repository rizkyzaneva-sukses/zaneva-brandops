import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import PptxGenJS from 'pptxgenjs';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  evaluateMetricScore,
  formatMetricValue,
  getBusinessDateISO,
  getEffectiveDueDate,
  hasNumericValue,
  isActionItemCarryOver,
  isPrimaryGmvKpi,
  normalizeActionItems,
  normalizeRootCauseItems,
  parseNarrativePoints,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type ActionItem,
} from '@/lib/utils';
import type { MonthlyDeckReport, WeeklyDeckReport } from '@/lib/exportPptx';
import { stripBoldSyntax } from '@/lib/aiCopilotShared';
import type { UnitTypeValue } from '@/lib/utils';

const C = {
  bg: '0A0A0A',
  card: '141414',
  subtle: '1D1D1D',
  border: '2E2E2E',
  ink: 'FAFAFA',
  muted: 'A3A3A3',
  gold: 'D7AF7C',
  green: '34D399',
  amber: 'F59E0B',
  red: 'F87171',
  blue: '60A5FA',
  slateBg: '1E293B',
  slateText: 'CBD5E1',
};

interface KpiMetaLookup {
  byId: Map<
    string,
    {
      id: string;
      name: string;
      metricCategory: string;
      scoringDirection: string;
      unitType: string;
      higher_is_better: boolean;
    }
  >;
  byName: Map<
    string,
    {
      id: string;
      name: string;
      metricCategory: string;
      scoringDirection: string;
      unitType: string;
      higher_is_better: boolean;
    }
  >;
}

type WeeklyKpiRowInput = WeeklyDeckReport['kpis'][number] & {
  metricCategory?: string;
  scoringDirection?: string;
  unitType?: string;
};

type MonthlyScorecardRowInput = MonthlyDeckReport['scorecard'][number] & {
  kpi_item_id?: string;
  metricCategory?: string;
  scoringDirection?: string;
  unitType?: string;
};

const SCORECARD_ROWS_PER_SLIDE = 9;
const ACTION_ROWS_PER_SLIDE = 10;

type WeeklyDeckReportInput = WeeklyDeckReport & {
  root_cause_items?: unknown;
  division_contributions?: unknown;
};

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function evalColorHex(evalRes: ReturnType<typeof evaluateMetricScore>): string {
  if (evalRes.kind === 'info_only') return C.slateText;
  if (evalRes.kind === 'no_target' || evalRes.kind === 'no_data') return C.muted;
  if (evalRes.status === 'achieved') return C.green;
  if (evalRes.status === 'on_track') return '22C55E';
  if (evalRes.status === 'at_risk') return C.amber;
  return C.red;
}

function sanitizeFilePart(v: string) {
  return String(v || 'report').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
}

function scoreHex(score: number) {
  if (score >= 100) return C.green;
  if (score >= 70) return '22C55E';
  if (score >= 50) return C.amber;
  return C.red;
}

function addSlideHeader(
  slide: any,
  opts: { kicker: string; title: string; brand: string; period: string; pageNum: number; totalPages: number }
) {
  slide.background = { color: C.bg };
  slide.addShape('rect', { x: 0, y: 0, w: 13.333, h: 0.06, fill: { color: C.gold } });
  slide.addText(opts.kicker.toUpperCase(), {
    x: 0.6,
    y: 0.28,
    w: 8,
    h: 0.25,
    fontFace: 'Calibri',
    fontSize: 10,
    bold: true,
    color: C.gold,
    charSpacing: 2,
  });
  slide.addText(opts.title, {
    x: 0.6,
    y: 0.52,
    w: 9.2,
    h: 0.45,
    fontFace: 'Calibri',
    fontSize: 22,
    bold: true,
    color: C.ink,
  });
  slide.addText(`${opts.brand}  |  ${opts.period}`, {
    x: 8.8,
    y: 0.38,
    w: 3.93,
    h: 0.35,
    fontFace: 'Calibri',
    fontSize: 10.5,
    bold: true,
    color: C.muted,
    align: 'right',
  });
  slide.addShape('rect', { x: 0.6, y: 1.05, w: 12.13, h: 0.015, fill: { color: C.border } });
  slide.addText('ZANEVA BrandOps — Executive Review Deck', {
    x: 0.6,
    y: 7.08,
    w: 6,
    h: 0.25,
    fontFace: 'Calibri',
    fontSize: 9,
    color: C.muted,
  });
  slide.addText(`${opts.pageNum} / ${opts.totalPages}`, {
    x: 10.7,
    y: 7.08,
    w: 2.03,
    h: 0.25,
    fontFace: 'Calibri',
    fontSize: 9,
    bold: true,
    color: C.gold,
    align: 'right',
  });
}

function drawPanel(slide: any, x: number, y: number, w: number, h: number, title: string, body: string, accent: string) {
  slide.addShape('roundRect', { x, y, w, h, fill: { color: C.card }, line: { color: C.border, pt: 1 }, rectRadius: 0.1 });
  slide.addShape('rect', { x, y, w, h: 0.07, fill: { color: accent } });
  slide.addText(title.toUpperCase(), {
    x: x + 0.25,
    y: y + 0.22,
    w: w - 0.5,
    h: 0.32,
    fontFace: 'Calibri',
    fontSize: 12,
    bold: true,
    color: accent,
    charSpacing: 1,
  });

  const parsed = parseNarrativePoints(stripBoldSyntax(body));
  if (parsed.items.length === 0) {
    slide.addText('Belum diisi.', {
      x: x + 0.25,
      y: y + 0.65,
      w: w - 0.5,
      h: h - 0.85,
      fontFace: 'Calibri',
      fontSize: 12.5,
      italic: true,
      color: C.muted,
      valign: 'top',
    });
    return;
  }

  const bulletOpt = parsed.style === 'numbered' ? { type: 'number' as const } : true;
  const textItems = parsed.items.map((pt) => ({
    text: stripBoldSyntax(pt),
    options: {
      bullet: bulletOpt,
      paraSpaceAfter: 6,
      breakLine: true,
    },
  }));

  slide.addText(textItems, {
    x: x + 0.25,
    y: y + 0.62,
    w: w - 0.5,
    h: h - 0.82,
    fontFace: 'Calibri',
    fontSize: parsed.items.length > 6 ? 11.5 : 13,
    color: C.ink,
    valign: 'top',
  });
}

interface ScorecardPillarMetric {
  kpi_name: string;
  unitType: UnitTypeValue;
  targetVal: number;
  actualVal: number | null;
  evalRes: ReturnType<typeof evaluateMetricScore>;
}

interface ScorecardHeroPillar {
  label: string;
  value: string;
  sub: string;
  accent: string;
}

function buildScorecardPillars(opts: {
  rows: ScorecardPillarMetric[];
  primaryRow?: ScorecardPillarMetric;
  overallScore: number;
  achievedCount: number;
  behindCount: number;
  scoredCount: number;
}): ScorecardHeroPillar[] {
  const { rows, primaryRow, overallScore, achievedCount, behindCount, scoredCount } = opts;

  // Pillar 1: Primary GMV / Omzet vs Target
  const p1Value =
    primaryRow && primaryRow.actualVal !== null
      ? formatMetricValue(primaryRow.actualVal, primaryRow.unitType, primaryRow.kpi_name)
      : '—';
  const p1Sub = primaryRow
    ? primaryRow.targetVal > 0
      ? `Target ${formatMetricValue(primaryRow.targetVal, primaryRow.unitType, primaryRow.kpi_name)} (${primaryRow.evalRes.pct ?? 0}%)`
      : 'Target Belum Diisi'
    : 'Belum ada data KPI utama';
  const p1Accent =
    primaryRow && primaryRow.evalRes.kind === 'scored' ? evalColorHex(primaryRow.evalRes) : C.gold;

  // Pillar 2: Ads Efficiency (ROAS + ACOS)
  const roasRow = rows.find((r) => /\broas\b/i.test(r.kpi_name));
  const acosRow = rows.find((r) => /(\bacos\b|persentase\s*iklan)/i.test(r.kpi_name));
  const spendRow = rows.find((r) => /(spend\s*iklan|iklan\s*spend|biaya\s*marketing)/i.test(r.kpi_name));

  const roasText =
    roasRow && roasRow.actualVal !== null
      ? formatMetricValue(roasRow.actualVal, roasRow.unitType, roasRow.kpi_name)
      : '—';
  const acosText =
    acosRow && acosRow.actualVal !== null
      ? formatMetricValue(acosRow.actualVal, acosRow.unitType, acosRow.kpi_name)
      : '—';

  let p2Value = '—';
  if (roasRow && acosRow) {
    p2Value = `ROAS ${roasText}  |  ACOS ${acosText}`;
  } else if (roasRow) {
    p2Value = `ROAS ${roasText}`;
  } else if (acosRow) {
    p2Value = `ACOS ${acosText}`;
  } else if (spendRow && spendRow.actualVal !== null) {
    p2Value = `Spend ${formatMetricValue(spendRow.actualVal, spendRow.unitType, spendRow.kpi_name)}`;
  }

  const p2SubParts: string[] = [];
  if (roasRow && roasRow.targetVal > 0) {
    p2SubParts.push(`Tgt ROAS ${formatMetricValue(roasRow.targetVal, roasRow.unitType, roasRow.kpi_name)}`);
  }
  if (acosRow && acosRow.targetVal > 0) {
    p2SubParts.push(`Tgt ACOS <= ${formatMetricValue(acosRow.targetVal, acosRow.unitType, acosRow.kpi_name)}`);
  }
  if (p2SubParts.length === 0 && spendRow && spendRow.actualVal !== null) {
    p2SubParts.push(`Spend ${formatMetricValue(spendRow.actualVal, spendRow.unitType, spendRow.kpi_name)}`);
  }
  const p2Sub = p2SubParts.length > 0 ? p2SubParts.join(' · ') : 'Efisiensi belanja iklan';
  const adsBehind = [roasRow, acosRow].some(
    (r) => r && (r.evalRes.status === 'behind' || r.evalRes.status === 'at_risk')
  );
  const adsHealthy = [roasRow, acosRow].some(
    (r) => r && (r.evalRes.status === 'achieved' || r.evalRes.status === 'on_track')
  );
  const p2Accent = adsBehind ? C.amber : adsHealthy ? C.green : C.blue;

  // Pillar 3: Output Konten / Order + Overall Achieved / Behind
  const kontenRow = rows.find((r) => /konten\s*publish/i.test(r.kpi_name));
  const orderRow = rows.find((r) => /total\s*order|^order\b/i.test(r.kpi_name));
  const outParts: string[] = [];
  if (orderRow && orderRow.actualVal !== null) {
    outParts.push(`Order ${formatMetricValue(orderRow.actualVal, orderRow.unitType, orderRow.kpi_name)}`);
  }
  if (kontenRow && kontenRow.actualVal !== null) {
    outParts.push(`Konten ${formatMetricValue(kontenRow.actualVal, kontenRow.unitType, kontenRow.kpi_name)}`);
  }
  const p3Value = outParts.length > 0 ? outParts.join('  ·  ') : `Score ${overallScore}%`;
  const p3Sub = `Achieved ${achievedCount}/${scoredCount} · Behind ${behindCount} · Avg ${overallScore}%`;
  const p3Accent = behindCount > 0 ? (behindCount >= 2 ? C.red : C.amber) : C.green;

  return [
    {
      label: (primaryRow?.kpi_name || 'PRIMARY GMV / OMZET').toUpperCase(),
      value: p1Value,
      sub: p1Sub,
      accent: p1Accent,
    },
    {
      label: 'EFISIENSI IKLAN (ROAS & ACOS)',
      value: p2Value,
      sub: p2Sub,
      accent: p2Accent,
    },
    {
      label: 'OUTPUT & CAPAIAN SCORECARD',
      value: p3Value,
      sub: p3Sub,
      accent: p3Accent,
    },
  ];
}

function drawScorecardHeroStrip(slide: any, pillars: ScorecardHeroPillar[]) {
  const gap = 0.215;
  const cardW = 3.9;
  pillars.forEach((card, idx) => {
    const cx = 0.6 + idx * (cardW + gap);
    slide.addShape('roundRect', {
      x: cx,
      y: 1.24,
      w: cardW,
      h: 1.05,
      fill: { color: C.card },
      line: { color: C.border, pt: 1 },
      rectRadius: 0.08,
    });
    slide.addShape('rect', { x: cx, y: 1.24, w: cardW, h: 0.05, fill: { color: card.accent } });
    slide.addText(card.label, {
      x: cx + 0.16,
      y: 1.33,
      w: cardW - 0.32,
      h: 0.2,
      fontFace: 'Calibri',
      fontSize: 8.5,
      bold: true,
      color: C.muted,
    });
    slide.addText(card.value, {
      x: cx + 0.16,
      y: 1.54,
      w: cardW - 0.32,
      h: 0.38,
      fontFace: 'Calibri',
      fontSize: card.value.length > 24 ? 13.5 : 16,
      bold: true,
      color: card.accent,
    });
    slide.addText(card.sub, {
      x: cx + 0.16,
      y: 1.95,
      w: cardW - 0.32,
      h: 0.26,
      fontFace: 'Calibri',
      fontSize: 9,
      color: C.muted,
    });
  });
}

function addMeetingNotesSlide(
  pptx: PptxGenJS,
  opts: {
    meetingNotes: string;
    brand: string;
    period: string;
    pageNum: number;
    totalPages: number;
  }
) {
  const slide = pptx.addSlide();
  addSlideHeader(slide, {
    kicker: 'Notulensi Meeting',
    title: 'Notulensi & Keputusan Meeting',
    brand: opts.brand,
    period: opts.period,
    pageNum: opts.pageNum,
    totalPages: opts.totalPages,
  });

  const parsed = parseNarrativePoints(stripBoldSyntax(opts.meetingNotes));
  const cleanItems = parsed.items.map((pt) => stripBoldSyntax(pt).trim()).filter(Boolean);

  if (cleanItems.length > 10) {
    const mid = Math.ceil(cleanItems.length / 2);
    const leftText = cleanItems.slice(0, mid).map((it) => `- ${it}`).join('\n');
    const rightText = cleanItems.slice(mid).map((it) => `- ${it}`).join('\n');
    drawPanel(slide, 0.6, 1.32, 5.9, 5.4, 'Notulensi Meeting (Bagian 1)', leftText, C.gold);
    drawPanel(slide, 6.83, 1.32, 5.9, 5.4, 'Notulensi Meeting (Bagian 2)', rightText, C.gold);
  } else {
    drawPanel(slide, 0.6, 1.32, 12.13, 5.4, 'Catatan & Keputusan Meeting', opts.meetingNotes, C.gold);
  }
}

function addActionItemsSlides(
  pptx: PptxGenJS,
  opts: {
    actions: ActionItem[];
    kicker: string;
    titleBase: string;
    brand: string;
    period: string;
    emptyMessage: string;
    startPageNum: number;
    totalPages: number;
  }
) {
  const actionChunks = chunkArray(opts.actions, ACTION_ROWS_PER_SLIDE);
  const todayIso = getBusinessDateISO();

  actionChunks.forEach((chunk, chunkIdx) => {
    const slide = pptx.addSlide();
    addSlideHeader(slide, {
      kicker: opts.kicker,
      title:
        actionChunks.length > 1
          ? `${opts.titleBase} (${chunkIdx + 1}/${actionChunks.length})`
          : opts.titleBase,
      brand: opts.brand,
      period: opts.period,
      pageNum: opts.startPageNum + chunkIdx,
      totalPages: opts.totalPages,
    });

    if (chunk.length === 0) {
      slide.addShape('roundRect', {
        x: 0.6,
        y: 1.5,
        w: 12.13,
        h: 2.2,
        fill: { color: C.card },
        line: { color: C.border, pt: 1 },
        rectRadius: 0.1,
      });
      slide.addText(opts.emptyMessage, {
        x: 1,
        y: 2.3,
        w: 11.3,
        h: 0.5,
        fontFace: 'Calibri',
        fontSize: 14,
        color: C.muted,
        align: 'center',
      });
      return;
    }

    const actRows: any[] = [
      [
        { text: '#', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Action Item', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
        { text: 'Sumber', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'PIC', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
        { text: 'Deadline', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Status', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
      ],
    ];

    chunk.forEach((a, i) => {
      const globalIdx = chunkIdx * ACTION_ROWS_PER_SLIDE + i + 1;
      const rowBg = i % 2 === 0 ? C.card : C.bg;
      const stColor = a.status === 'done' ? C.green : a.status === 'blocked' ? C.red : C.amber;
      const isMeeting = a.source === 'meeting_decision';
      const isCarryOver = Boolean(a.is_carry_over || isActionItemCarryOver(a, todayIso));
      const hasProof = Boolean(String(a.proof_url || '').trim());

      const metaTags: string[] = [];
      if (a.root_cause_tag) metaTags.push(`#${a.root_cause_tag}`);
      if (isCarryOver) {
        metaTags.push(
          `Carry-Over${a.carry_over_action ? `: ${a.carry_over_action.replace('_', ' ').toUpperCase()}` : ''}`
        );
      }
      if (hasProof) metaTags.push('Bukti ✓');

      const titleDisplay = `${stripBoldSyntax(a.title || '—')}${metaTags.length > 0 ? `\n[${metaTags.join('] [')}]` : ''}`;
      const effectiveDue = getEffectiveDueDate(a);
      const dueDisplay =
        a.revised_due_date && a.initial_due_date && a.revised_due_date !== a.initial_due_date
          ? `${a.revised_due_date}\n(Awal: ${a.initial_due_date})`
          : effectiveDue || '—';

      const statusParts = [a.status.toUpperCase()];
      if (isCarryOver) statusParts.push('Carry-Over');
      if (hasProof) statusParts.push('Bukti ✓');

      actRows.push([
        { text: String(globalIdx), options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: titleDisplay, options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        {
          text: isMeeting ? 'Keputusan Meeting' : 'Usulan Tim',
          options: { color: isMeeting ? C.gold : C.blue, bold: true, fill: { color: rowBg }, align: 'center' },
        },
        { text: a.owner || '—', options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        { text: dueDisplay, options: { color: isCarryOver ? C.amber : C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: statusParts.join('\n'), options: { color: stColor, bold: true, fill: { color: rowBg }, align: 'center' } },
      ]);
    });

    slide.addTable(actRows, {
      x: 0.6,
      y: 1.32,
      w: 12.13,
      fontFace: 'Calibri',
      fontSize: 10,
      border: { pt: 0.5, color: C.border },
      colW: [0.55, 5.08, 1.8, 1.65, 1.6, 1.45],
      margin: [0.06, 0.08, 0.06, 0.08],
      valign: 'middle',
    });
  });
}

function buildWeeklyDeck(report: WeeklyDeckReportInput, kpiMeta: KpiMetaLookup) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'ZANEVA BrandOps';
  pptx.title = `WRM — ${report.brand_name} — ${report.week_label}`;

  const kpis = ((report.kpis || []) as WeeklyKpiRowInput[])
    .map((k) => {
      const meta =
        (k.kpi_item_id ? kpiMeta.byId.get(k.kpi_item_id) : undefined) ||
        kpiMeta.byName.get(String(k.kpi_name || '').toLowerCase());
      const metricCategory = resolveMetricCategory(k.metricCategory ?? meta?.metricCategory, k.kpi_name);
      const higher =
        k.higher_is_better !== undefined
          ? k.higher_is_better !== false
          : meta
            ? meta.higher_is_better !== false
            : true;
      const scoringDirection = resolveScoringDirection(
        k.scoringDirection ?? meta?.scoringDirection,
        higher,
        metricCategory
      );
      const unitType = resolveUnitType(k.unit, k.unitType ?? meta?.unitType, k.kpi_name);
      const targetVal = parseNum(k.target);
      const actualVal = hasNumericValue(k.actual) ? parseNum(k.actual) : null;
      const evalRes = evaluateMetricScore({
        actual: actualVal,
        target: targetVal,
        metricCategory,
        scoringDirection,
      });

      return {
        ...k,
        metricCategory,
        scoringDirection,
        unitType,
        targetVal,
        actualVal,
        evalRes,
      };
    })
    .filter((r) => r.metricCategory === 'KPI_UTAMA' || r.metricCategory === 'INFO_ONLY');

  const scoredKpis = kpis.filter((k) => k.evalRes.kind === 'scored' && k.evalRes.score !== null);
  const overallScore =
    scoredKpis.length > 0
      ? Math.round(scoredKpis.reduce((s, k) => s + (k.evalRes.score || 0), 0) / scoredKpis.length)
      : 0;
  const achievedCount = scoredKpis.filter((k) => k.evalRes.status === 'achieved').length;
  const behindCount = scoredKpis.filter(
    (k) => k.evalRes.status === 'behind' || k.evalRes.status === 'at_risk'
  ).length;
  const gmvKpi =
    kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && isPrimaryGmvKpi(k) && /^total\s*gmv/i.test(k.kpi_name)) ||
    kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && isPrimaryGmvKpi(k)) ||
    kpis.find((k) => k.metricCategory === 'KPI_UTAMA' && k.unitType === 'CURRENCY') ||
    kpis.find((k) => k.metricCategory === 'KPI_UTAMA') ||
    kpis[0];
  const actions = normalizeActionItems(report.action_items);
  const openActions = actions.filter((a) => a.status !== 'done').length;
  const actionChunks = chunkArray(actions, ACTION_ROWS_PER_SLIDE);

  const meetingNotesClean = stripBoldSyntax(report.meeting_notes || '').trim();
  const hasMeetingNotes = parseNarrativePoints(meetingNotesClean).items.length > 0;

  const kpiChunks = chunkArray(kpis, SCORECARD_ROWS_PER_SLIDE);
  const totalPages = 1 + kpiChunks.length + 2 + (hasMeetingNotes ? 1 : 0) + actionChunks.length;

  // Slide 1
  const s1 = pptx.addSlide();
  s1.background = { color: C.bg };
  s1.addShape('rect', { x: 0, y: 0, w: 13.333, h: 0.1, fill: { color: C.gold } });
  s1.addText('WEEKLY REPORT MEETING (WRM)  •  ZANEVA HOLDING', {
    x: 0.7, y: 0.55, w: 9, h: 0.3, fontFace: 'Calibri', fontSize: 11, bold: true, color: C.gold, charSpacing: 2.5,
  });
  s1.addText(report.brand_name, {
    x: 0.7, y: 0.92, w: 8.5, h: 0.75, fontFace: 'Calibri', fontSize: 40, bold: true, color: C.ink,
  });
  s1.addText(report.week_label, {
    x: 0.7, y: 1.72, w: 8.5, h: 0.4, fontFace: 'Calibri', fontSize: 18, color: C.muted,
  });
  s1.addText(
    `Status: ${report.status.replace('_', ' ').toUpperCase()}   •   Disubmit oleh: ${report.submitted_by || '—'}${
      report.reviewed_by ? `   •   Reviewer: ${report.reviewed_by}` : ''
    }`,
    { x: 0.7, y: 2.22, w: 11.8, h: 0.32, fontFace: 'Calibri', fontSize: 11, color: C.gold }
  );

  const cards = [
    {
      label: 'OVERALL SCORE',
      value: scoredKpis.length > 0 ? `${overallScore}%` : '—',
      sub: `${scoredKpis.length} KPI bertarget`,
      accent: scoredKpis.length > 0 ? scoreHex(overallScore) : C.muted,
    },
    {
      label: (gmvKpi?.kpi_name || 'PRIMARY KPI').toUpperCase(),
      value:
        gmvKpi && gmvKpi.actualVal !== null
          ? formatMetricValue(gmvKpi.actualVal, gmvKpi.unitType, gmvKpi.kpi_name)
          : '—',
      sub: gmvKpi
        ? gmvKpi.targetVal > 0
          ? `Target ${formatMetricValue(gmvKpi.targetVal, gmvKpi.unitType, gmvKpi.kpi_name)} (${gmvKpi.evalRes.pct ?? 0}%)`
          : 'Target Belum Diisi'
        : '—',
      accent: C.gold,
    },
    {
      label: 'KPI ACHIEVED / BEHIND',
      value: `${achievedCount} / ${behindCount}`,
      sub: `${achievedCount} tercapai · ${behindCount} perlu perhatian`,
      accent: behindCount > 0 ? C.red : C.green,
    },
    {
      label: 'ACTION ITEMS',
      value: `${actions.length}`,
      sub: `${openActions} open/blocked · ${actions.length - openActions} done`,
      accent: openActions > 0 ? C.amber : C.green,
    },
  ];

  cards.forEach((card, idx) => {
    const cx = 0.7 + idx * 3.03;
    s1.addShape('roundRect', { x: cx, y: 2.85, w: 2.83, h: 1.95, fill: { color: C.card }, line: { color: C.border, pt: 1 }, rectRadius: 0.1 });
    s1.addShape('rect', { x: cx, y: 2.85, w: 2.83, h: 0.06, fill: { color: card.accent } });
    s1.addText(card.label, { x: cx + 0.18, y: 3.06, w: 2.47, h: 0.25, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: C.muted });
    s1.addText(card.value, { x: cx + 0.18, y: 3.42, w: 2.47, h: 0.65, fontFace: 'Calibri', fontSize: 22, bold: true, color: card.accent });
    s1.addText(card.sub, { x: cx + 0.18, y: 4.18, w: 2.47, h: 0.45, fontFace: 'Calibri', fontSize: 10, color: C.muted });
  });

  if (report.review_notes) {
    s1.addShape('roundRect', { x: 0.7, y: 5.15, w: 11.93, h: 1.45, fill: { color: C.subtle }, line: { color: C.gold, pt: 1 }, rectRadius: 0.08 });
    s1.addText(`CATATAN REVIEW OWNER (${report.reviewed_by || 'Owner'})`, { x: 0.9, y: 5.3, w: 11.5, h: 0.28, fontFace: 'Calibri', fontSize: 10, bold: true, color: C.gold });
    s1.addText(stripBoldSyntax(report.review_notes), { x: 0.9, y: 5.62, w: 11.5, h: 0.85, fontFace: 'Calibri', fontSize: 11.5, color: C.ink, valign: 'top' });
  }
  s1.addText('ZANEVA BrandOps — Executive Review Deck', { x: 0.7, y: 7.05, w: 6, h: 0.25, fontFace: 'Calibri', fontSize: 9, color: C.muted });
  s1.addText(`1 / ${totalPages}`, { x: 10.7, y: 7.05, w: 1.93, h: 0.25, fontFace: 'Calibri', fontSize: 9, bold: true, color: C.gold, align: 'right' });

  const weeklyPillars = buildScorecardPillars({
    rows: kpis,
    primaryRow: gmvKpi,
    overallScore,
    achievedCount,
    behindCount,
    scoredCount: scoredKpis.length,
  });

  // Slide 2+ (KPI Scorecard, paginated up to 9 rows per slide + top 3-pillar hero strip)
  kpiChunks.forEach((chunk, chunkIdx) => {
    const s2 = pptx.addSlide();
    addSlideHeader(s2, {
      kicker: 'KPI Scorecard',
      title:
        kpiChunks.length > 1
          ? `Performa KPI Mingguan — Target vs Aktual (${chunkIdx + 1}/${kpiChunks.length})`
          : 'Performa KPI Mingguan — Target vs Aktual',
      brand: report.brand_name,
      period: report.week_label,
      pageNum: 2 + chunkIdx,
      totalPages,
    });
    if (chunkIdx === 0) {
      drawScorecardHeroStrip(s2, weeklyPillars);
    }
    const kpiRows: any[] = [
      [
        { text: 'KPI', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
        { text: 'Target', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
        { text: 'Aktual', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
        { text: 'Capaian', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Status', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Catatan', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
      ],
    ];
    if (chunk.length === 0) {
      kpiRows.push([
        { text: 'Belum ada KPI Scorecard untuk minggu ini.', options: { color: C.muted, italic: true, fill: { color: C.card }, colspan: 6, align: 'center' } },
      ]);
    } else {
      chunk.forEach((k, i) => {
        const rowBg = i % 2 === 0 ? C.card : C.bg;
        const statusColor = evalColorHex(k.evalRes);
        const isInfoOnly = k.evalRes.kind === 'info_only';
        const targetCellText = isInfoOnly
          ? '—'
          : k.targetVal > 0
            ? formatMetricValue(k.targetVal, k.unitType, k.kpi_name)
            : 'Target Belum Diisi';
        const actualCellText =
          k.actualVal !== null ? formatMetricValue(k.actualVal, k.unitType, k.kpi_name) : '—';
        const pctCellText = k.evalRes.pct !== null ? `${k.evalRes.pct}%` : '—';

        kpiRows.push([
          { text: k.kpi_name, options: { color: C.ink, bold: true, fill: { color: rowBg } } },
          { text: targetCellText, options: { color: C.muted, fill: { color: rowBg }, align: 'right' } },
          { text: actualCellText, options: { color: C.ink, bold: true, fill: { color: rowBg }, align: 'right' } },
          { text: pctCellText, options: { color: statusColor, bold: true, fill: { color: rowBg }, align: 'center' } },
          {
            text: k.evalRes.label,
            options: {
              color: statusColor,
              bold: true,
              fill: { color: isInfoOnly ? C.slateBg : rowBg },
              align: 'center',
            },
          },
          { text: k.notes ? stripBoldSyntax(k.notes) : '—', options: { color: C.muted, fill: { color: rowBg } } },
        ]);
      });
    }
    s2.addTable(kpiRows, {
      x: 0.6,
      y: chunkIdx === 0 ? 2.42 : 1.28,
      w: 12.13,
      fontFace: 'Calibri',
      fontSize: 10,
      border: { pt: 0.5, color: C.border },
      colW: [2.7, 1.9, 1.9, 1.1, 1.55, 2.98],
      margin: [0.04, 0.08, 0.04, 0.08],
      valign: 'middle',
    });
  });

  const slideOffset = kpiChunks.length;

  // Slide 3
  const s3 = pptx.addSlide();
  addSlideHeader(s3, { kicker: 'Refleksi Mingguan', title: 'Highlights & Lowlights', brand: report.brand_name, period: report.week_label, pageNum: 2 + slideOffset, totalPages });
  drawPanel(s3, 0.6, 1.32, 5.9, 5.4, 'Highlights — Pencapaian Terbaik', report.highlights || '', C.green);
  drawPanel(s3, 6.83, 1.32, 5.9, 5.4, 'Lowlights — Kendala & Gap', report.lowlights || '', C.amber);

  // Slide 4
  const rootCauseItems = normalizeRootCauseItems(report.root_cause_items);
  const rootCauseDisplay = (() => {
    if (rootCauseItems.length === 0) return report.root_cause || '';
    const taggedLines = rootCauseItems.map(
      (it) =>
        `[#${it.tag}]${it.kpi_name ? ` (${it.kpi_name})` : ''} ${it.text}${it.author_name ? ` — ${it.author_name}` : ''}`
    );
    const rawLines = parseNarrativePoints(report.root_cause || '').items;
    const itemTexts = new Set(rootCauseItems.map((it) => it.text.toLowerCase()));
    const extraLines = rawLines.filter(
      (line) => !itemTexts.has(line.toLowerCase()) && !/^\[?#(analisis|dugaan)\]/i.test(line)
    );
    return [...taggedLines, ...extraLines].join('\n');
  })();

  const s4 = pptx.addSlide();
  addSlideHeader(s4, { kicker: 'Analisa & Keputusan', title: 'Root Cause, Action Plan & Eskalasi Owner', brand: report.brand_name, period: report.week_label, pageNum: 3 + slideOffset, totalPages });
  drawPanel(s4, 0.6, 1.32, 5.9, 5.4, 'Root Cause — Akar Masalah (#Analisis / #Dugaan)', rootCauseDisplay, C.red);
  drawPanel(s4, 6.83, 1.32, 5.9, 2.55, 'Action Plan (Narasi)', report.action_plan || '', C.gold);
  drawPanel(s4, 6.83, 4.17, 5.9, 2.55, 'Eskalasi ke Owner', report.eskalasi || 'Tidak ada eskalasi khusus minggu ini.', C.blue);

  // Optional Slide 5: Notulensi Meeting (before Action Items)
  if (hasMeetingNotes) {
    addMeetingNotesSlide(pptx, {
      meetingNotes: meetingNotesClean,
      brand: report.brand_name,
      period: report.week_label,
      pageNum: 4 + slideOffset,
      totalPages,
    });
  }

  // Slide 5+/6+ (Paginated Action Items)
  addActionItemsSlides(pptx, {
    actions,
    kicker: 'Komitmen Eksekusi',
    titleBase: 'Action Items Minggu Depan',
    brand: report.brand_name,
    period: report.week_label,
    emptyMessage: 'Belum ada Action Item yang dicatat pada Weekly Report ini.',
    startPageNum: (hasMeetingNotes ? 5 : 4) + slideOffset,
    totalPages,
  });

  return pptx;
}

function buildMonthlyDeck(report: MonthlyDeckReport, kpiMeta: KpiMetaLookup) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'ZANEVA BrandOps';
  pptx.title = `MRM — ${report.brand_name} — ${report.month_label}`;

  const scorecard = ((report.scorecard || []) as MonthlyScorecardRowInput[])
    .map((e) => {
      const meta =
        (e.kpi_item_id ? kpiMeta.byId.get(e.kpi_item_id) : undefined) ||
        kpiMeta.byName.get(String(e.kpi_name || '').toLowerCase());
      const metricCategory = resolveMetricCategory(e.metricCategory ?? meta?.metricCategory, e.kpi_name);
      const higher =
        e.higher_is_better !== undefined
          ? e.higher_is_better !== false
          : meta
            ? meta.higher_is_better !== false
            : true;
      const scoringDirection = resolveScoringDirection(
        e.scoringDirection ?? meta?.scoringDirection,
        higher,
        metricCategory
      );
      const unitType = resolveUnitType(e.unit, e.unitType ?? meta?.unitType, e.kpi_name);
      const targetVal = parseNum(e.target_monthly);
      const actualVal =
        e.actual_monthly !== null && e.actual_monthly !== undefined && hasNumericValue(e.actual_monthly)
          ? parseNum(e.actual_monthly)
          : null;
      const evalRes = evaluateMetricScore({
        actual: actualVal,
        target: targetVal,
        metricCategory,
        scoringDirection,
      });

      return {
        ...e,
        metricCategory,
        scoringDirection,
        unitType,
        targetVal,
        actualVal,
        evalRes,
      };
    })
    .filter((r) => r.metricCategory === 'KPI_UTAMA' || r.metricCategory === 'INFO_ONLY');

  const scoredRows = scorecard.filter((e) => e.evalRes.kind === 'scored' && e.evalRes.score !== null);
  const overallScore =
    scoredRows.length > 0
      ? Math.round(scoredRows.reduce((s, e) => s + (e.evalRes.score || 0), 0) / scoredRows.length)
      : 0;
  const achievedCount = scoredRows.filter((e) => e.evalRes.status === 'achieved').length;
  const onTrackCount = scoredRows.filter((e) => e.evalRes.status === 'on_track').length;
  const behindCount = scoredRows.filter(
    (e) => e.evalRes.status === 'behind' || e.evalRes.status === 'at_risk'
  ).length;
  const gmvRow =
    scorecard.find((e) => e.metricCategory === 'KPI_UTAMA' && isPrimaryGmvKpi(e) && /^total\s*gmv/i.test(e.kpi_name)) ||
    scorecard.find((e) => e.metricCategory === 'KPI_UTAMA' && isPrimaryGmvKpi(e)) ||
    scorecard.find((e) => e.metricCategory === 'KPI_UTAMA' && e.unitType === 'CURRENCY') ||
    scorecard.find((e) => e.metricCategory === 'KPI_UTAMA') ||
    scorecard[0];
  const monthlyActions = normalizeActionItems(report.action_items);
  const monthlyActionChunks = chunkArray(monthlyActions, ACTION_ROWS_PER_SLIDE);

  const meetingNotesClean = stripBoldSyntax(report.meeting_notes || '').trim();
  const hasMeetingNotes = parseNarrativePoints(meetingNotesClean).items.length > 0;

  const scorecardChunks = chunkArray(scorecard, SCORECARD_ROWS_PER_SLIDE);
  const totalPages = 1 + scorecardChunks.length + 2 + (hasMeetingNotes ? 1 : 0) + monthlyActionChunks.length;

  // Slide 1
  const s1 = pptx.addSlide();
  s1.background = { color: C.bg };
  s1.addShape('rect', { x: 0, y: 0, w: 13.333, h: 0.1, fill: { color: C.gold } });
  s1.addText('MONTHLY REPORT MEETING (MRM)  •  ZANEVA HOLDING', {
    x: 0.7, y: 0.55, w: 9, h: 0.3, fontFace: 'Calibri', fontSize: 11, bold: true, color: C.gold, charSpacing: 2.5,
  });
  s1.addText(report.brand_name, {
    x: 0.7, y: 0.92, w: 8.5, h: 0.75, fontFace: 'Calibri', fontSize: 40, bold: true, color: C.ink,
  });
  s1.addText(report.month_label, {
    x: 0.7, y: 1.72, w: 8.5, h: 0.4, fontFace: 'Calibri', fontSize: 18, color: C.muted,
  });
  s1.addText(
    `Status: ${report.status.replace('_', ' ').toUpperCase()}   •   Disubmit oleh: ${report.submitted_by || '—'}${
      report.reviewed_by ? `   •   Reviewer: ${report.reviewed_by}` : ''
    }`,
    { x: 0.7, y: 2.22, w: 11.8, h: 0.32, fontFace: 'Calibri', fontSize: 11, color: C.gold }
  );

  const mCards = [
    {
      label: 'OVERALL MONTHLY SCORE',
      value: scoredRows.length > 0 ? `${overallScore}%` : '—',
      sub: `Rata-rata ${scoredRows.length} KPI bertarget`,
      accent: scoredRows.length > 0 ? scoreHex(overallScore) : C.muted,
    },
    {
      label: (gmvRow?.kpi_name || 'TOTAL GMV').toUpperCase(),
      value:
        gmvRow && gmvRow.actualVal !== null
          ? formatMetricValue(gmvRow.actualVal, gmvRow.unitType, gmvRow.kpi_name)
          : '—',
      sub: gmvRow
        ? gmvRow.targetVal > 0
          ? `Target ${formatMetricValue(gmvRow.targetVal, gmvRow.unitType, gmvRow.kpi_name)} (${gmvRow.evalRes.pct ?? 0}%)`
          : 'Target Belum Diisi'
        : '—',
      accent: C.gold,
    },
    {
      label: 'ACHIEVED / ON TRACK',
      value: `${achievedCount} / ${onTrackCount}`,
      sub: `${achievedCount} achieved · ${onTrackCount} on track`,
      accent: C.green,
    },
    {
      label: 'AT RISK / BEHIND',
      value: `${behindCount}`,
      sub: 'KPI at risk / behind bulan ini',
      accent: behindCount > 0 ? C.red : C.green,
    },
  ];

  mCards.forEach((card, idx) => {
    const cx = 0.7 + idx * 3.03;
    s1.addShape('roundRect', { x: cx, y: 2.85, w: 2.83, h: 1.95, fill: { color: C.card }, line: { color: C.border, pt: 1 }, rectRadius: 0.1 });
    s1.addShape('rect', { x: cx, y: 2.85, w: 2.83, h: 0.06, fill: { color: card.accent } });
    s1.addText(card.label, { x: cx + 0.18, y: 3.06, w: 2.47, h: 0.25, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: C.muted });
    s1.addText(card.value, { x: cx + 0.18, y: 3.42, w: 2.47, h: 0.65, fontFace: 'Calibri', fontSize: 22, bold: true, color: card.accent });
    s1.addText(card.sub, { x: cx + 0.18, y: 4.18, w: 2.47, h: 0.45, fontFace: 'Calibri', fontSize: 10, color: C.muted });
  });

  if (report.review_notes) {
    s1.addShape('roundRect', { x: 0.7, y: 5.15, w: 11.93, h: 1.45, fill: { color: C.subtle }, line: { color: C.gold, pt: 1 }, rectRadius: 0.08 });
    s1.addText(`CATATAN REVIEW OWNER (${report.reviewed_by || 'Owner'})`, { x: 0.9, y: 5.3, w: 11.5, h: 0.28, fontFace: 'Calibri', fontSize: 10, bold: true, color: C.gold });
    s1.addText(stripBoldSyntax(report.review_notes), { x: 0.9, y: 5.62, w: 11.5, h: 0.85, fontFace: 'Calibri', fontSize: 11.5, color: C.ink, valign: 'top' });
  }
  s1.addText('ZANEVA BrandOps — Executive Review Deck', { x: 0.7, y: 7.05, w: 6, h: 0.25, fontFace: 'Calibri', fontSize: 9, color: C.muted });
  s1.addText(`1 / ${totalPages}`, { x: 10.7, y: 7.05, w: 1.93, h: 0.25, fontFace: 'Calibri', fontSize: 9, bold: true, color: C.gold, align: 'right' });

  const monthlyPillars = buildScorecardPillars({
    rows: scorecard,
    primaryRow: gmvRow,
    overallScore,
    achievedCount,
    behindCount,
    scoredCount: scoredRows.length,
  });

  // Slide 2+ (Monthly Scorecard, paginated up to 9 rows per slide + top 3-pillar hero strip)
  scorecardChunks.forEach((chunk, chunkIdx) => {
    const s2 = pptx.addSlide();
    addSlideHeader(s2, {
      kicker: 'Monthly Scorecard',
      title:
        scorecardChunks.length > 1
          ? `Rekap Pencapaian KPI Bulanan (${chunkIdx + 1}/${scorecardChunks.length})`
          : 'Rekap Pencapaian KPI Bulanan',
      brand: report.brand_name,
      period: report.month_label,
      pageNum: 2 + chunkIdx,
      totalPages,
    });
    if (chunkIdx === 0) {
      drawScorecardHeroStrip(s2, monthlyPillars);
    }
    const scRows: any[] = [
      [
        { text: 'KPI', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
        { text: 'Mode', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Target Bulanan', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
        { text: 'Aktual Bulanan', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
        { text: 'Capaian', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
        { text: 'Status / Skor', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
      ],
    ];
    if (chunk.length === 0) {
      scRows.push([
        { text: 'Belum ada KPI Scorecard untuk bulan ini.', options: { color: C.muted, italic: true, fill: { color: C.card }, colspan: 6, align: 'center' } },
      ]);
    } else {
      chunk.forEach((e, i) => {
        const rowBg = i % 2 === 0 ? C.card : C.bg;
        const statusColor = evalColorHex(e.evalRes);
        const isInfoOnly = e.evalRes.kind === 'info_only';
        const targetText = isInfoOnly
          ? '—'
          : e.targetVal > 0
            ? formatMetricValue(e.targetVal, e.unitType, e.kpi_name)
            : 'Target Belum Diisi';
        const actualText =
          e.actualVal !== null ? formatMetricValue(e.actualVal, e.unitType, e.kpi_name) : '—';
        const pctText = e.evalRes.pct !== null ? `${e.evalRes.pct}%` : '—';
        const scoreStatusText =
          e.evalRes.kind === 'info_only'
            ? 'Info Referensi'
            : e.evalRes.kind === 'no_target'
              ? 'Target Belum Diisi'
              : e.evalRes.kind === 'no_data'
                ? 'Belum Ada Data'
                : `${e.evalRes.score} · ${e.evalRes.label}`;

        scRows.push([
          { text: e.kpi_name, options: { color: C.ink, bold: true, fill: { color: rowBg } } },
          { text: (e.agg_mode || 'sum').toUpperCase(), options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
          { text: targetText, options: { color: C.muted, fill: { color: rowBg }, align: 'right' } },
          { text: actualText, options: { color: C.ink, bold: true, fill: { color: rowBg }, align: 'right' } },
          { text: pctText, options: { color: statusColor, bold: true, fill: { color: rowBg }, align: 'center' } },
          {
            text: scoreStatusText,
            options: {
              color: statusColor,
              bold: true,
              fill: { color: isInfoOnly ? C.slateBg : rowBg },
              align: 'center',
            },
          },
        ]);
      });
    }
    s2.addTable(scRows, {
      x: 0.6,
      y: chunkIdx === 0 ? 2.42 : 1.28,
      w: 12.13,
      fontFace: 'Calibri',
      fontSize: 10,
      border: { pt: 0.5, color: C.border },
      colW: [3.0, 0.9, 2.25, 2.25, 1.33, 2.4],
      margin: [0.04, 0.08, 0.04, 0.08],
      valign: 'middle',
    });
  });

  const slideOffset = scorecardChunks.length;

  // Slide 3
  const s3 = pptx.addSlide();
  addSlideHeader(s3, { kicker: 'Refleksi Bulanan', title: 'Keberhasilan & Kendala Bulan Ini', brand: report.brand_name, period: report.month_label, pageNum: 2 + slideOffset, totalPages });
  drawPanel(s3, 0.6, 1.32, 5.9, 5.4, 'Keberhasilan Terbesar Bulan Ini', report.keberhasilan || '', C.green);
  drawPanel(s3, 6.83, 1.32, 5.9, 5.4, 'Kendala & Pelajaran Bulan Ini', report.kegagalan || '', C.red);

  // Slide 4
  const s4 = pptx.addSlide();
  addSlideHeader(s4, { kicker: 'Strategi Bulan Depan', title: 'Insight Kompetitor & Rencana Strategis', brand: report.brand_name, period: report.month_label, pageNum: 3 + slideOffset, totalPages });
  drawPanel(s4, 0.6, 1.32, 5.9, 5.4, 'Insight Kompetitor', report.insight_kompetitor || '', C.blue);
  drawPanel(s4, 6.83, 1.32, 5.9, 5.4, 'Rencana Strategis Bulan Depan', report.rencana_strategis || '', C.gold);

  // Optional Slide 5: Notulensi Meeting (before Action Items)
  if (hasMeetingNotes) {
    addMeetingNotesSlide(pptx, {
      meetingNotes: meetingNotesClean,
      brand: report.brand_name,
      period: report.month_label,
      pageNum: 4 + slideOffset,
      totalPages,
    });
  }

  // Slide 5+/6+: Monthly Action Items (Paginated)
  addActionItemsSlides(pptx, {
    actions: monthlyActions,
    kicker: 'Komitmen Bulanan',
    titleBase: 'Action Plan — Usulan Tim & Keputusan Meeting',
    brand: report.brand_name,
    period: report.month_label,
    emptyMessage: 'Belum ada Action Item bulanan yang dicatat pada Monthly Report ini.',
    startPageNum: (hasMeetingNotes ? 5 : 4) + slideOffset,
    totalPages,
  });

  return pptx;
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['owner', 'admin', 'brand_manager'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json();
  const mode = body.mode as 'weekly' | 'monthly';
  const report = body.report;

  if (!report || (mode !== 'weekly' && mode !== 'monthly')) {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  if (session.user.role === 'brand_manager' && report.brand_id !== session.user.brand_id) {
    return NextResponse.json(
      { error: 'Forbidden — hanya dapat mengekspor laporan brand sendiri' },
      { status: 403 }
    );
  }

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
    .catch(() => []);

  const kpiMeta: KpiMetaLookup = {
    byId: new Map(dbKpis.map((k) => [k.id, k])),
    byName: new Map(dbKpis.map((k) => [k.name.toLowerCase(), k])),
  };

  const pptx = mode === 'weekly' ? buildWeeklyDeck(report, kpiMeta) : buildMonthlyDeck(report, kpiMeta);
  const buffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;

  const filename =
    mode === 'weekly'
      ? `WRM_${sanitizeFilePart(report.brand_name)}_${sanitizeFilePart(report.week_label)}.pptx`
      : `MRM_${sanitizeFilePart(report.brand_name)}_${sanitizeFilePart(report.month_year)}.pptx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
