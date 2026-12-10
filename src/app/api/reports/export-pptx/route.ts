import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import PptxGenJS from 'pptxgenjs';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  calcEffectivePct,
  calcPct,
  formatNum,
  getKpiStatus,
  normalizeActionItems,
  parseNarrativePoints,
  parseNum,
} from '@/lib/utils';
import type { MonthlyDeckReport, WeeklyDeckReport } from '@/lib/exportPptx';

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
};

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

  const parsed = parseNarrativePoints(body);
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
    text: pt,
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

function buildWeeklyDeck(report: WeeklyDeckReport) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'ZANEVA BrandOps';
  pptx.title = `WRM — ${report.brand_name} — ${report.week_label}`;

  const kpis = (report.kpis || []).map((k) => {
    const targetVal = parseNum(k.target);
    const actualVal = parseNum(k.actual);
    const higher = k.higher_is_better !== false;
    const pct = targetVal > 0 ? calcPct(actualVal, targetVal) : k.pct || 0;
    const score = typeof k.score === 'number' ? k.score : calcEffectivePct(actualVal, targetVal, higher);
    return { ...k, targetVal, actualVal, pct, score, statusInfo: getKpiStatus(score) };
  });

  const scoredKpis = kpis.filter((k) => k.targetVal > 0);
  const overallScore =
    scoredKpis.length > 0 ? Math.round(scoredKpis.reduce((s, k) => s + k.score, 0) / scoredKpis.length) : 0;
  const achievedCount = scoredKpis.filter((k) => k.score >= 100).length;
  const behindCount = scoredKpis.filter((k) => k.score < 70).length;
  const gmvKpi = kpis.find((k) => k.category === 'auto_sum' || /^total\s*gmv/i.test(k.kpi_name)) || kpis[0];
  const actions = normalizeActionItems(report.action_items);
  const openActions = actions.filter((a) => a.status !== 'done').length;
  const totalPages = 5;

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
    { label: 'OVERALL SCORE', value: `${overallScore}%`, sub: `${scoredKpis.length} KPI bertarget`, accent: scoreHex(overallScore) },
    {
      label: (gmvKpi?.kpi_name || 'PRIMARY KPI').toUpperCase(),
      value: gmvKpi ? formatNum(gmvKpi.actualVal, gmvKpi.unit) : '—',
      sub: gmvKpi ? `Target ${formatNum(gmvKpi.targetVal, gmvKpi.unit)} (${gmvKpi.pct}%)` : '—',
      accent: C.gold,
    },
    { label: 'KPI ACHIEVED / BEHIND', value: `${achievedCount} / ${behindCount}`, sub: `${achievedCount} tercapai · ${behindCount} < 70%`, accent: behindCount > 0 ? C.red : C.green },
    { label: 'ACTION ITEMS', value: `${actions.length}`, sub: `${openActions} open/blocked · ${actions.length - openActions} done`, accent: openActions > 0 ? C.amber : C.green },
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
    s1.addText(report.review_notes, { x: 0.9, y: 5.62, w: 11.5, h: 0.85, fontFace: 'Calibri', fontSize: 11.5, color: C.ink, valign: 'top' });
  }
  s1.addText('ZANEVA BrandOps — Executive Review Deck', { x: 0.7, y: 7.05, w: 6, h: 0.25, fontFace: 'Calibri', fontSize: 9, color: C.muted });
  s1.addText(`1 / ${totalPages}`, { x: 10.7, y: 7.05, w: 1.93, h: 0.25, fontFace: 'Calibri', fontSize: 9, bold: true, color: C.gold, align: 'right' });

  // Slide 2
  const s2 = pptx.addSlide();
  addSlideHeader(s2, { kicker: 'KPI Scorecard', title: 'Performa KPI Mingguan — Target vs Aktual', brand: report.brand_name, period: report.week_label, pageNum: 2, totalPages });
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
  kpis.slice(0, 12).forEach((k, i) => {
    const rowBg = i % 2 === 0 ? C.card : C.bg;
    kpiRows.push([
      { text: k.kpi_name, options: { color: C.ink, bold: true, fill: { color: rowBg } } },
      { text: k.targetVal ? formatNum(k.targetVal, k.unit) : '—', options: { color: C.muted, fill: { color: rowBg }, align: 'right' } },
      { text: formatNum(k.actualVal, k.unit), options: { color: C.ink, bold: true, fill: { color: rowBg }, align: 'right' } },
      { text: `${k.pct}%`, options: { color: scoreHex(k.score), bold: true, fill: { color: rowBg }, align: 'center' } },
      { text: k.statusInfo.label, options: { color: scoreHex(k.score), bold: true, fill: { color: rowBg }, align: 'center' } },
      { text: k.notes || '—', options: { color: C.muted, fill: { color: rowBg } } },
    ]);
  });
  s2.addTable(kpiRows, { x: 0.6, y: 1.28, w: 12.13, fontFace: 'Calibri', fontSize: 10.5, border: { pt: 0.5, color: C.border }, colW: [2.7, 1.9, 1.9, 1.1, 1.35, 3.18], margin: [0.06, 0.08, 0.06, 0.08], valign: 'middle' });

  // Slide 3
  const s3 = pptx.addSlide();
  addSlideHeader(s3, { kicker: 'Refleksi Mingguan', title: 'Highlights & Lowlights', brand: report.brand_name, period: report.week_label, pageNum: 3, totalPages });
  drawPanel(s3, 0.6, 1.32, 5.9, 5.4, 'Highlights — Pencapaian Terbaik', report.highlights || '', C.green);
  drawPanel(s3, 6.83, 1.32, 5.9, 5.4, 'Lowlights — Kendala & Gap', report.lowlights || '', C.amber);

  // Slide 4
  const s4 = pptx.addSlide();
  addSlideHeader(s4, { kicker: 'Analisa & Keputusan', title: 'Root Cause, Action Plan & Eskalasi Owner', brand: report.brand_name, period: report.week_label, pageNum: 4, totalPages });
  drawPanel(s4, 0.6, 1.32, 5.9, 5.4, 'Root Cause — Akar Masalah', report.root_cause || '', C.red);
  drawPanel(s4, 6.83, 1.32, 5.9, 2.55, 'Action Plan (Narasi)', report.action_plan || '', C.gold);
  drawPanel(s4, 6.83, 4.17, 5.9, 2.55, 'Eskalasi ke Owner', report.eskalasi || 'Tidak ada eskalasi khusus minggu ini.', C.blue);

  // Slide 5
  const s5 = pptx.addSlide();
  addSlideHeader(s5, { kicker: 'Komitmen Eksekusi', title: 'Action Items Minggu Depan', brand: report.brand_name, period: report.week_label, pageNum: 5, totalPages });
  if (actions.length === 0) {
    s5.addShape('roundRect', { x: 0.6, y: 1.5, w: 12.13, h: 2.2, fill: { color: C.card }, line: { color: C.border, pt: 1 }, rectRadius: 0.1 });
    s5.addText('Belum ada Action Item yang dicatat pada Weekly Report ini.', { x: 1, y: 2.3, w: 11.3, h: 0.5, fontFace: 'Calibri', fontSize: 14, color: C.muted, align: 'center' });
  } else {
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
    actions.slice(0, 10).forEach((a, i) => {
      const rowBg = i % 2 === 0 ? C.card : C.bg;
      const stColor = a.status === 'done' ? C.green : a.status === 'blocked' ? C.red : C.amber;
      const isMeeting = a.source === 'meeting_decision';
      actRows.push([
        { text: String(i + 1), options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: a.title || '—', options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        { text: isMeeting ? 'Keputusan Meeting' : 'Usulan Tim', options: { color: isMeeting ? C.gold : C.blue, bold: true, fill: { color: rowBg }, align: 'center' } },
        { text: a.owner || '—', options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        { text: a.due_date || '—', options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: a.status.toUpperCase(), options: { color: stColor, bold: true, fill: { color: rowBg }, align: 'center' } },
      ]);
    });
    s5.addTable(actRows, { x: 0.6, y: 1.32, w: 12.13, fontFace: 'Calibri', fontSize: 10.5, border: { pt: 0.5, color: C.border }, colW: [0.55, 5.18, 1.85, 1.75, 1.5, 1.3], margin: [0.08, 0.09, 0.08, 0.09], valign: 'middle' });
  }

  return pptx;
}

function buildMonthlyDeck(report: MonthlyDeckReport) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'ZANEVA BrandOps';
  pptx.title = `MRM — ${report.brand_name} — ${report.month_label}`;

  const scorecard = report.scorecard || [];
  const overallScore =
    scorecard.length > 0 ? Math.round(scorecard.reduce((s, e) => s + (e.score || 0), 0) / scorecard.length) : 0;
  const achievedCount = scorecard.filter((e) => e.score >= 100).length;
  const onTrackCount = scorecard.filter((e) => e.score >= 70 && e.score < 100).length;
  const behindCount = scorecard.filter((e) => e.score < 70).length;
  const gmvRow = scorecard.find((e) => /^total\s*gmv/i.test(e.kpi_name)) || scorecard.find((e) => e.unit === 'currency') || scorecard[0];
  const monthlyActions = normalizeActionItems(report.action_items);
  const totalPages = 5;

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
    { label: 'OVERALL MONTHLY SCORE', value: `${overallScore}%`, sub: `Rata-rata ${scorecard.length} KPI`, accent: scoreHex(overallScore) },
    {
      label: (gmvRow?.kpi_name || 'TOTAL GMV').toUpperCase(),
      value: gmvRow ? formatNum(gmvRow.actual_monthly, gmvRow.unit) : '—',
      sub: gmvRow ? `Target ${formatNum(gmvRow.target_monthly, gmvRow.unit)} (${gmvRow.pct}%)` : '—',
      accent: C.gold,
    },
    { label: 'ACHIEVED / ON TRACK', value: `${achievedCount} / ${onTrackCount}`, sub: `${achievedCount} >= 100% · ${onTrackCount} 70-99%`, accent: C.green },
    { label: 'AT RISK / BEHIND', value: `${behindCount}`, sub: 'KPI skor < 70% bulan ini', accent: behindCount > 0 ? C.red : C.green },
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
    s1.addText(report.review_notes, { x: 0.9, y: 5.62, w: 11.5, h: 0.85, fontFace: 'Calibri', fontSize: 11.5, color: C.ink, valign: 'top' });
  }
  s1.addText('ZANEVA BrandOps — Executive Review Deck', { x: 0.7, y: 7.05, w: 6, h: 0.25, fontFace: 'Calibri', fontSize: 9, color: C.muted });
  s1.addText(`1 / ${totalPages}`, { x: 10.7, y: 7.05, w: 1.93, h: 0.25, fontFace: 'Calibri', fontSize: 9, bold: true, color: C.gold, align: 'right' });

  // Slide 2
  const s2 = pptx.addSlide();
  addSlideHeader(s2, { kicker: 'Monthly Scorecard', title: 'Rekap Pencapaian KPI Bulanan', brand: report.brand_name, period: report.month_label, pageNum: 2, totalPages });
  const scRows: any[] = [
    [
      { text: 'KPI', options: { bold: true, color: C.gold, fill: { color: C.subtle } } },
      { text: 'Mode', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
      { text: 'Target Bulanan', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
      { text: 'Aktual Bulanan', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'right' } },
      { text: 'Capaian', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
      { text: 'Effective Score', options: { bold: true, color: C.gold, fill: { color: C.subtle }, align: 'center' } },
    ],
  ];
  scorecard.slice(0, 12).forEach((e, i) => {
    const rowBg = i % 2 === 0 ? C.card : C.bg;
    scRows.push([
      { text: e.kpi_name, options: { color: C.ink, bold: true, fill: { color: rowBg } } },
      { text: (e.agg_mode || 'sum').toUpperCase(), options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
      { text: formatNum(e.target_monthly, e.unit), options: { color: C.muted, fill: { color: rowBg }, align: 'right' } },
      { text: formatNum(e.actual_monthly, e.unit), options: { color: C.ink, bold: true, fill: { color: rowBg }, align: 'right' } },
      { text: `${e.pct}%`, options: { color: scoreHex(e.score), bold: true, fill: { color: rowBg }, align: 'center' } },
      { text: `${e.score}`, options: { color: scoreHex(e.score), bold: true, fill: { color: rowBg }, align: 'center' } },
    ]);
  });
  s2.addTable(scRows, { x: 0.6, y: 1.28, w: 12.13, fontFace: 'Calibri', fontSize: 10.5, border: { pt: 0.5, color: C.border }, colW: [3.2, 1.0, 2.35, 2.35, 1.53, 1.7], margin: [0.06, 0.08, 0.06, 0.08], valign: 'middle' });

  // Slide 3
  const s3 = pptx.addSlide();
  addSlideHeader(s3, { kicker: 'Refleksi Bulanan', title: 'Keberhasilan & Kendala Bulan Ini', brand: report.brand_name, period: report.month_label, pageNum: 3, totalPages });
  drawPanel(s3, 0.6, 1.32, 5.9, 5.4, 'Keberhasilan Terbesar Bulan Ini', report.keberhasilan || '', C.green);
  drawPanel(s3, 6.83, 1.32, 5.9, 5.4, 'Kendala & Pelajaran Bulan Ini', report.kegagalan || '', C.red);

  // Slide 4
  const s4 = pptx.addSlide();
  addSlideHeader(s4, { kicker: 'Strategi Bulan Depan', title: 'Insight Kompetitor & Rencana Strategis', brand: report.brand_name, period: report.month_label, pageNum: 4, totalPages });
  drawPanel(s4, 0.6, 1.32, 5.9, 5.4, 'Insight Kompetitor', report.insight_kompetitor || '', C.blue);
  drawPanel(s4, 6.83, 1.32, 5.9, 5.4, 'Rencana Strategis Bulan Depan', report.rencana_strategis || '', C.gold);

  // Slide 5: Monthly Action Items (Usulan Tim & Keputusan Meeting)
  const s5 = pptx.addSlide();
  addSlideHeader(s5, { kicker: 'Komitmen Bulanan', title: 'Action Plan — Usulan Tim & Keputusan Meeting', brand: report.brand_name, period: report.month_label, pageNum: 5, totalPages });
  if (monthlyActions.length === 0) {
    s5.addShape('roundRect', { x: 0.6, y: 1.5, w: 12.13, h: 2.2, fill: { color: C.card }, line: { color: C.border, pt: 1 }, rectRadius: 0.1 });
    s5.addText('Belum ada Action Item bulanan yang dicatat pada Monthly Report ini.', { x: 1, y: 2.3, w: 11.3, h: 0.5, fontFace: 'Calibri', fontSize: 14, color: C.muted, align: 'center' });
  } else {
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
    monthlyActions.slice(0, 10).forEach((a, i) => {
      const rowBg = i % 2 === 0 ? C.card : C.bg;
      const stColor = a.status === 'done' ? C.green : a.status === 'blocked' ? C.red : C.amber;
      const isMeeting = a.source === 'meeting_decision';
      actRows.push([
        { text: String(i + 1), options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: a.title || '—', options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        { text: isMeeting ? 'Keputusan Meeting' : 'Usulan Tim', options: { color: isMeeting ? C.gold : C.blue, bold: true, fill: { color: rowBg }, align: 'center' } },
        { text: a.owner || '—', options: { color: C.ink, bold: true, fill: { color: rowBg } } },
        { text: a.due_date || '—', options: { color: C.muted, fill: { color: rowBg }, align: 'center' } },
        { text: a.status.toUpperCase(), options: { color: stColor, bold: true, fill: { color: rowBg }, align: 'center' } },
      ]);
    });
    s5.addTable(actRows, { x: 0.6, y: 1.32, w: 12.13, fontFace: 'Calibri', fontSize: 10.5, border: { pt: 0.5, color: C.border }, colW: [0.55, 5.18, 1.85, 1.75, 1.5, 1.3], margin: [0.08, 0.09, 0.08, 0.09], valign: 'middle' });
  }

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

  const pptx = mode === 'weekly' ? buildWeeklyDeck(report) : buildMonthlyDeck(report);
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
