'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Maximize2,
  Minimize2,
  Printer,
  X,
} from 'lucide-react';
import {
  calcEffectivePct,
  calcPct,
  formatNum,
  getKpiStatus,
  getKpiStatusClass,
  getProgressColor,
  normalizeActionItems,
  parseNum,
} from '@/lib/utils';
import {
  exportMonthlyPptx,
  exportWeeklyPptx,
  type MonthlyDeckReport,
  type WeeklyDeckReport,
} from '@/lib/exportPptx';

type DeckProps =
  | {
      mode: 'weekly';
      report: WeeklyDeckReport;
      canReview?: boolean;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
    }
  | {
      mode: 'monthly';
      report: MonthlyDeckReport;
      canReview?: boolean;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
    };

interface SlideDef {
  id: string;
  label: string;
  kicker: string;
  title: string;
  render: () => React.ReactNode;
}

export default function ReportDeckModal(props: DeckProps) {
  const { mode, canReview, onClose, onEdit, onReview } = props;
  const [slideIdx, setSlideIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const brandName = props.report.brand_name;
  const periodLabel = mode === 'weekly' ? props.report.week_label : props.report.month_label;

  const slides: SlideDef[] = mode === 'weekly' ? buildWeeklySlides(props.report) : buildMonthlySlides(props.report);
  const total = slides.length;
  const safeIdx = Math.min(Math.max(slideIdx, 0), total - 1);
  const current = slides[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideIdx((i) => Math.min(i + 1, total - 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, onClose]);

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

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#050505] text-[#FAFAFA] flex flex-col overflow-hidden"
    >
      {/* Top Presentation Toolbar */}
      <div className="no-print flex items-center justify-between gap-3 px-4 py-3 bg-[#0A0A0A] border-b border-white/10 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors shrink-0"
            title="Tutup presentasi (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#2A2216] text-[#D7AF7C] border border-[#D7AF7C]/40">
                {mode === 'weekly' ? 'WRM DECK' : 'MRM DECK'}
              </span>
              <span className="font-display font-bold text-sm text-white truncate">{brandName}</span>
            </div>
            <div className="text-xs text-neutral-400 font-mono truncate">{periodLabel}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
              className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/10"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Data
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-sm bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/10"
            title="Cetak semua slide / Save PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadPptx}
            disabled={exporting}
            className="btn btn-primary btn-sm"
            title="Download file PowerPoint (.pptx)"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Membuat PPTX...' : 'Download .pptx'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors"
            title="Layar penuh (F)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Interactive 16:9 Slide Stage (Screen) */}
      <div className="no-print flex-1 overflow-auto flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[1180px] aspect-[16/9] min-h-[540px] bg-[#0A0A0A] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden relative">
          {/* Top Gold Rule */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#D7AF7C] via-[#E6C495] to-[#BD9159] shrink-0" />

          {/* Slide Header (except Cover slide 0) */}
          {safeIdx > 0 && (
            <div className="px-8 pt-6 pb-4 border-b border-white/10 flex items-end justify-between gap-4 shrink-0">
              <div>
                <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D7AF7C]">
                  {current.kicker}
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-1 tracking-tight">
                  {current.title}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs font-semibold text-white">{brandName}</div>
                <div className="text-[11px] font-mono text-neutral-400">{periodLabel}</div>
              </div>
            </div>
          )}

          {/* Slide Body */}
          <div className="flex-1 overflow-y-auto px-8 py-6">{current.render()}</div>

          {/* Slide Footer */}
          <div className="px-8 py-3 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-400 shrink-0 bg-[#080808]">
            <span className="font-mono">ZANEVA BrandOps · Executive Review Deck</span>
            <span className="font-mono font-semibold text-[#D7AF7C]">
              Slide {safeIdx + 1} / {total}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Slide Controls & Thumbnails */}
      <div className="no-print px-4 py-3 bg-[#0A0A0A] border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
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
          <span className="hidden md:inline text-[11px] text-neutral-400 font-mono mr-2">
            ← / → pindah slide · F fullscreen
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
                <div>{periodLabel} · Slide {idx + 1}/{total}</div>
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
  const hasText = Boolean(body && body.trim());
  return (
    <div className="rounded-xl bg-[#131313] border border-white/10 overflow-hidden flex flex-col h-full">
      <div className="h-1 w-full" style={{ background: accent }} />
      <div className="p-5 flex-1 flex flex-col">
        <div
          className="text-xs font-mono font-bold uppercase tracking-widest mb-3"
          style={{ color: accent }}
        >
          {title}
        </div>
        <div
          className={`text-sm leading-relaxed whitespace-pre-wrap flex-1 ${
            hasText ? 'text-neutral-100' : 'text-neutral-500 italic'
          }`}
        >
          {hasText ? body : 'Belum diisi.'}
        </div>
      </div>
    </div>
  );
}

function buildWeeklySlides(report: WeeklyDeckReport): SlideDef[] {
  const kpis = (report.kpis || []).map((k) => {
    const targetVal = parseNum(k.target);
    const actualVal = parseNum(k.actual);
    const higher = k.higher_is_better !== false;
    const pct = targetVal > 0 ? calcPct(actualVal, targetVal) : k.pct || 0;
    const score = typeof k.score === 'number' ? k.score : calcEffectivePct(actualVal, targetVal, higher);
    return { ...k, targetVal, actualVal, pct, score, statusInfo: getKpiStatus(score) };
  });

  const scored = kpis.filter((k) => k.targetVal > 0);
  const overallScore =
    scored.length > 0 ? Math.round(scored.reduce((s, k) => s + k.score, 0) / scored.length) : 0;
  const achievedCount = scored.filter((k) => k.score >= 100).length;
  const behindCount = scored.filter((k) => k.score < 70).length;
  const gmvKpi = kpis.find((k) => k.category === 'auto_sum' || /^total\s*gmv/i.test(k.kpi_name)) || kpis[0];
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
              <span className={`badge ${report.status === 'reviewed' ? 'status-achieved' : report.status === 'needs_revision' ? 'status-at-risk' : 'status-on-track'}`}>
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
                value: `${overallScore}%`,
                sub: `${scored.length} KPI bertarget`,
                color: getProgressColor(overallScore),
              },
              {
                label: gmvKpi?.kpi_name || 'Total GMV',
                value: gmvKpi ? formatNum(gmvKpi.actualVal, gmvKpi.unit) : '—',
                sub: gmvKpi ? `Target ${formatNum(gmvKpi.targetVal, gmvKpi.unit)} (${gmvKpi.pct}%)` : '—',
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
      kicker: 'KPI Scorecard',
      title: 'Performa KPI Mingguan — Target vs Aktual',
      render: () => (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                <th className="py-2.5 px-3 text-left">KPI</th>
                <th className="py-2.5 px-3 text-right">Target</th>
                <th className="py-2.5 px-3 text-right">Aktual</th>
                <th className="py-2.5 px-3 text-left">Pencapaian</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-left">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {kpis.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-neutral-400">
                    Belum ada data KPI.
                  </td>
                </tr>
              ) : (
                kpis.map((k) => {
                  const color = getProgressColor(k.score);
                  return (
                    <tr key={k.kpi_item_id} className="border-b border-white/5 hover:bg-white/[0.03]">
                      <td className="py-2.5 px-3 font-medium text-white">
                        {k.kpi_name}
                        {k.higher_is_better === false && (
                          <span className="ml-2 text-[10px] font-mono text-amber-300">(lower better)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-neutral-400 tabular-nums">
                        {k.targetVal ? formatNum(k.targetVal, k.unit) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNum(k.actualVal, k.unit)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-20 h-2 bg-white/10 rounded-full overflow-hidden shrink-0">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(k.score, 100)}%`, background: color }}
                            />
                          </div>
                          <span className="font-mono font-bold text-xs tabular-nums" style={{ color }}>
                            {k.pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`badge ${getKpiStatusClass(k.score)}`}>{k.statusInfo.label}</span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-neutral-300">{k.notes || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ),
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
          <NarrativeCard title="Root Cause — Akar Masalah" accent="#F87171" body={report.root_cause} />
          <div className="grid grid-rows-2 gap-4">
            <NarrativeCard title="Action Plan (Narasi)" accent="#D7AF7C" body={report.action_plan} />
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
      kicker: 'Komitmen Eksekusi',
      title: 'Action Items Minggu Depan',
      render: () =>
        actions.length === 0 ? (
          <div className="h-full flex items-center justify-center text-neutral-400 text-sm">
            Belum ada Action Item yang dicatat pada Weekly Report ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-3 text-left">Komitmen / Action Item</th>
                  <th className="py-3 px-3 text-left">PIC</th>
                  <th className="py-3 px-3 text-center">Deadline</th>
                  <th className="py-3 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {actions.map((a, idx) => (
                  <tr key={a.id} className="border-b border-white/5">
                    <td className="py-3 px-3 text-center font-mono text-neutral-400">{idx + 1}</td>
                    <td className="py-3 px-3 font-medium text-white">
                      {a.title || '—'}
                      {a.kpi_name && <div className="text-[11px] font-mono text-[#D7AF7C] mt-0.5">KPI: {a.kpi_name}</div>}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#D7AF7C]">{a.owner || '—'}</td>
                    <td className="py-3 px-3 text-center font-mono text-neutral-300">{a.due_date || '—'}</td>
                    <td className="py-3 px-3 text-center">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
    },
  ];
}

function buildMonthlySlides(report: MonthlyDeckReport): SlideDef[] {
  const scorecard = report.scorecard || [];
  const overallScore =
    scorecard.length > 0 ? Math.round(scorecard.reduce((s, e) => s + (e.score || 0), 0) / scorecard.length) : 0;
  const achievedCount = scorecard.filter((e) => e.score >= 100).length;
  const onTrackCount = scorecard.filter((e) => e.score >= 70 && e.score < 100).length;
  const behindCount = scorecard.filter((e) => e.score < 70).length;
  const gmvRow =
    scorecard.find((e) => /^total\s*gmv/i.test(e.kpi_name)) ||
    scorecard.find((e) => e.unit === 'currency') ||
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
              <span className={`badge ${report.status === 'reviewed' ? 'status-achieved' : report.status === 'needs_revision' ? 'status-at-risk' : 'status-on-track'}`}>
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
                value: `${overallScore}%`,
                sub: `Rata-rata ${scorecard.length} KPI`,
                color: getProgressColor(overallScore),
              },
              {
                label: gmvRow?.kpi_name || 'Total GMV',
                value: gmvRow ? formatNum(gmvRow.actual_monthly, gmvRow.unit) : '—',
                sub: gmvRow ? `Target ${formatNum(gmvRow.target_monthly, gmvRow.unit)} (${gmvRow.pct}%)` : '—',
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
      kicker: 'Monthly Scorecard',
      title: 'Rekap Pencapaian KPI Bulanan',
      render: () => (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                <th className="py-2.5 px-3 text-left">KPI</th>
                <th className="py-2.5 px-3 text-center">Mode</th>
                <th className="py-2.5 px-3 text-right">Target Bulanan</th>
                <th className="py-2.5 px-3 text-right">Aktual Bulanan</th>
                <th className="py-2.5 px-3 text-left">Pencapaian</th>
                <th className="py-2.5 px-3 text-center">Score</th>
              </tr>
            </thead>
            <tbody>
              {scorecard.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-neutral-400">
                    Belum ada data scorecard.
                  </td>
                </tr>
              ) : (
                scorecard.map((e) => {
                  const color = getProgressColor(e.score);
                  return (
                    <tr key={e.kpi_name} className="border-b border-white/5 hover:bg-white/[0.03]">
                      <td className="py-2.5 px-3 font-medium text-white">{e.kpi_name}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] uppercase text-neutral-400">
                        {e.agg_mode || 'sum'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-neutral-400 tabular-nums">
                        {formatNum(e.target_monthly, e.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNum(e.actual_monthly, e.unit)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-20 h-2 bg-white/10 rounded-full overflow-hidden shrink-0">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(e.score, 100)}%`, background: color }}
                            />
                          </div>
                          <span className={`badge ${getKpiStatusClass(e.score)}`}>{e.pct}%</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums" style={{ color }}>
                        {e.score}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ),
    },
    {
      id: 'reflection',
      label: 'Keberhasilan & Pelajaran',
      kicker: 'Refleksi Bulanan',
      title: 'Keberhasilan & Kegagalan Bulan Ini',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-full min-h-[340px]">
          <NarrativeCard title="Keberhasilan Terbesar Bulan Ini" accent="#34D399" body={report.keberhasilan} />
          <NarrativeCard title="Kegagalan & Pelajaran" accent="#F87171" body={report.kegagalan} />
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
  ];
}
