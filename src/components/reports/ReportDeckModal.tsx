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
  Plus,
  Printer,
  X,
} from 'lucide-react';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import {
  CARRY_OVER_DISPOSITION_OPTIONS,
  ROLE_LABELS,
  evaluateMetricScore,
  formatMetricValue,
  getEffectiveDueDate,
  getProgressColor,
  hasNumericValue,
  isPrimaryGmvKpi,
  normalizeActionItems,
  normalizeRootCauseItems,
  parseNarrativePoints,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type ActionItem,
  type ActionItemStatus,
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
}

type DeckProps =
  | {
      mode: 'weekly';
      report: WeeklyDeckReport;
      canReview?: boolean;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
      onAddMeetingAction?: (item: LiveMeetingActionInput) => Promise<void>;
      onToggleActionStatus?: (actionId: string, status: ActionItemStatus) => Promise<void>;
    }
  | {
      mode: 'monthly';
      report: MonthlyDeckReport;
      canReview?: boolean;
      onClose: () => void;
      onEdit?: () => void;
      onReview?: () => void;
      onAddMeetingAction?: (item: LiveMeetingActionInput) => Promise<void>;
      onToggleActionStatus?: (actionId: string, status: ActionItemStatus) => Promise<void>;
    };

interface SlideDef {
  id: string;
  label: string;
  kicker: string;
  title: string;
  render: () => React.ReactNode;
}

const ACTION_SOURCE_OPTIONS: SearchableOption[] = [
  { value: 'meeting_decision', label: 'Keputusan Meeting' },
  { value: 'team_proposal', label: 'Usulan Tim' },
];

const ACTION_STATUS_OPTIONS: SearchableOption[] = [
  { value: 'open', label: 'OPEN' },
  { value: 'done', label: 'DONE' },
  { value: 'blocked', label: 'BLOCKED' },
];

function getSafeProofUrl(raw?: string): string {
  const url = String(raw || '').trim();
  if (!url) return '';
  if (url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://')) {
    return url;
  }
  return '';
}

export default function ReportDeckModal(props: DeckProps) {
  const { mode, canReview, onClose, onEdit, onReview, onAddMeetingAction, onToggleActionStatus } = props;
  const [slideIdx, setSlideIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Live meeting action quick-add state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAction, setNewAction] = useState<LiveMeetingActionInput>({
    title: '',
    owner: '',
    due_date: '',
    source: 'meeting_decision',
  });
  const [addingAction, setAddingAction] = useState(false);
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const brandName = props.report.brand_name;
  const periodLabel = mode === 'weekly' ? props.report.week_label : props.report.month_label;

  async function submitLiveAction(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddMeetingAction || !newAction.title.trim()) return;
    setAddingAction(true);
    try {
      await onAddMeetingAction({
        ...newAction,
        title: newAction.title.trim(),
        owner: newAction.owner.trim(),
      });
      setNewAction({ title: '', owner: '', due_date: '', source: 'meeting_decision' });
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

  const renderActionsSlide = (rawActions: ActionItem[] | undefined, emptyLabel: string) => {
    const actions = normalizeActionItems(rawActions);
    const meetingCount = actions.filter((a) => a.source === 'meeting_decision').length;
    const teamCount = actions.length - meetingCount;

    return (
      <div className="space-y-4">
        <div className="no-print flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-300 border border-sky-400/30">
              Usulan Tim: {teamCount}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[#2A2216] text-[#E6C495] border border-[#D7AF7C]/40">
              Keputusan Meeting: {meetingCount}
            </span>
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
                className="input md:col-span-5"
                placeholder="Apa keputusan / aksi yang harus dikerjakan?"
                value={newAction.title}
                onChange={(e) => setNewAction((p) => ({ ...p, title: e.target.value }))}
                required
              />
              <input
                className="input md:col-span-2"
                placeholder="PIC"
                value={newAction.owner}
                onChange={(e) => setNewAction((p) => ({ ...p, owner: e.target.value }))}
              />
              <input
                className="input md:col-span-2"
                type="date"
                value={newAction.due_date}
                onChange={(e) => setNewAction((p) => ({ ...p, due_date: e.target.value }))}
              />
              <div className="md:col-span-3">
                <SearchableSelect
                  options={ACTION_SOURCE_OPTIONS}
                  value={newAction.source}
                  onChange={(val) =>
                    setNewAction((p) => ({
                      ...p,
                      source: (val === 'team_proposal' ? 'team_proposal' : 'meeting_decision'),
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

        {actions.length === 0 ? (
          <div className="py-12 text-center text-neutral-400 text-sm rounded-xl border border-white/10 bg-[#121212]">
            {emptyLabel}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[#151515] border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#D7AF7C]">
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3 text-left">Action Item</th>
                  <th className="py-2.5 px-3 text-center">Sumber</th>
                  <th className="py-2.5 px-3 text-left">PIC</th>
                  <th className="py-2.5 px-3 text-center">Deadline</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {actions.map((a, idx) => {
                  const isMeeting = a.source === 'meeting_decision';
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
                          {a.approved_by && a.approved_by.trim() && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                              title={`Disahkan oleh ${a.approved_by}`}
                            >
                              Disahkan ✓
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
                              Bukti ✓
                            </a>
                          )}
                          {dispOption && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                                a.carry_over_action === 'eskalasi_h1'
                                  ? 'bg-red-500/20 text-red-300 border-red-400/45'
                                  : 'bg-purple-500/20 text-purple-300 border-purple-400/45'
                              }`}
                            >
                              Langkah: {dispOption.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                            isMeeting
                              ? 'bg-[#2A2216] text-[#E6C495] border-[#D7AF7C]/45'
                              : 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                          }`}
                        >
                          {isMeeting ? 'Keputusan Meeting' : 'Usulan Tim'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#D7AF7C]">{a.owner || '—'}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-neutral-300">
                        <div>{effectiveDue || '—'}</div>
                        {hasRevisedDue && (
                          <div className="text-[10px] text-neutral-500 line-through">{a.initial_due_date}</div>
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
      ? buildWeeklySlides(props.report, renderActionsSlide)
      : buildMonthlySlides(props.report, renderActionsSlide);
  const total = slides.length;
  const safeIdx = Math.min(Math.max(slideIdx, 0), total - 1);
  const current = slides[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (isTyping) return;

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
          <div className="h-1.5 w-full bg-gradient-to-r from-[#D7AF7C] via-[#E6C495] to-[#BD9159] shrink-0" />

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

          <div className="flex-1 overflow-y-auto px-8 py-6">{current.render()}</div>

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
                <span>{pt}</span>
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
}: {
  body?: string | null;
  items?: unknown;
}) {
  const structured = normalizeRootCauseItems(items);
  if (structured.length === 0) {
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
            {structured.length} poin terstruktur
          </span>
        </div>
        <ul className="space-y-2.5 flex-1">
          {structured.map((item) => {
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
                <div className="text-sm text-neutral-100 leading-relaxed">{item.text}</div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

type SnapshotMetaFields = {
  metricCategory?: string | null;
  scoringDirection?: string | null;
  unitType?: string | null;
};

function getBadgeClassForEval(status: 'achieved' | 'on_track' | 'at_risk' | 'behind' | 'info' | 'neutral'): string {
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

function buildWeeklySlides(
  report: WeeklyDeckReport,
  renderActionsSlide: (rawActions: ActionItem[] | undefined, emptyLabel: string) => React.ReactNode
): SlideDef[] {
  const allKpis = (report.kpis || []).map((k) => {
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
      ...k,
      metricCategory,
      scoringDirection,
      unitType,
      targetVal,
      actualVal,
      evalRes,
    };
  });

  const kpis = allKpis.filter((k) => k.metricCategory === 'KPI_UTAMA' || k.metricCategory === 'INFO_ONLY');
  const excludedCount = allKpis.length - kpis.length;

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
      kicker: 'KPI Scorecard',
      title: 'Performa KPI Mingguan — Target vs Aktual',
      render: () => (
        <div className="space-y-3">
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
                      Belum ada data KPI utama.
                    </td>
                  </tr>
                ) : (
                  kpis.map((k) => {
                    const isInfoOnly = k.evalRes.kind === 'info_only';
                    const isNoTarget = k.evalRes.kind === 'no_target';
                    const isNoData = k.evalRes.kind === 'no_data';
                    const isLowerBetter = k.scoringDirection === 'LOWER_IS_BETTER';
                    const scoreVal = k.evalRes.score ?? 0;
                    const barColor = isLowerBetter
                      ? (k.actualVal ?? 0) <= k.targetVal
                        ? '#10B981'
                        : '#EF4444'
                      : getProgressColor(scoreVal);
                    const barWidth = isLowerBetter ? 100 : Math.min(scoreVal, 100);

                    return (
                      <tr key={k.kpi_item_id || k.kpi_name} className="border-b border-white/5 hover:bg-white/[0.03]">
                        <td className="py-2.5 px-3 font-medium text-white">
                          <span>{k.kpi_name}</span>
                          {isLowerBetter && (
                            <span className="ml-2 text-[10px] font-mono text-[#D7AF7C]">(≤ Target)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-neutral-400 tabular-nums">
                          {k.targetVal > 0 ? formatMetricValue(k.targetVal, k.unitType, k.kpi_name) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                          {k.actualVal !== null ? formatMetricValue(k.actualVal, k.unitType, k.kpi_name) : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {isInfoOnly ? (
                            <span className="text-xs font-mono text-neutral-400">Tanpa skor</span>
                          ) : isNoTarget || isNoData ? (
                            <span className="text-xs font-mono text-neutral-400">—</span>
                          ) : (
                            <div className="flex items-center gap-2.5">
                              <div className="w-20 h-2 bg-white/10 rounded-full overflow-hidden shrink-0">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${barWidth}%`, background: barColor }}
                                />
                              </div>
                              <span className="font-mono font-bold text-xs tabular-nums" style={{ color: barColor }}>
                                {k.evalRes.pct ?? 0}%
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`badge ${getBadgeClassForEval(k.evalRes.status)}`}>
                            {k.evalRes.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-neutral-300">{k.notes || '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {excludedCount > 0 && (
            <div className="text-[11px] text-neutral-400 font-mono">
              Catatan: {excludedCount} metrik aktivitas harian / OKR / project tidak ditampilkan di Scorecard Utama dan dapat dipantau di Rekap KPI Bulanan.
            </div>
          )}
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
          <RootCauseSlideCard
            body={report.root_cause}
            items={(report as WeeklyDeckReport & { root_cause_items?: unknown }).root_cause_items}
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
  renderActionsSlide: (rawActions: ActionItem[] | undefined, emptyLabel: string) => React.ReactNode
): SlideDef[] {
  const allRows = (report.scorecard || []).map((e) => {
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
      ...e,
      metricCategory,
      scoringDirection,
      unitType,
      targetVal,
      actualVal,
      evalRes,
    };
  });

  const scorecard = allRows.filter((e) => e.metricCategory === 'KPI_UTAMA' || e.metricCategory === 'INFO_ONLY');
  const excludedCount = allRows.length - scorecard.length;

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
      kicker: 'Monthly Scorecard',
      title: 'Rekap Pencapaian KPI Bulanan',
      render: () => (
        <div className="space-y-3">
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
                      Belum ada data scorecard utama.
                    </td>
                  </tr>
                ) : (
                  scorecard.map((e) => {
                    const isInfoOnly = e.evalRes.kind === 'info_only';
                    const isNoTarget = e.evalRes.kind === 'no_target';
                    const isNoData = e.evalRes.kind === 'no_data';
                    const isLowerBetter = e.scoringDirection === 'LOWER_IS_BETTER';
                    const scoreVal = e.evalRes.score ?? 0;
                    const barColor = isLowerBetter
                      ? (e.actualVal ?? 0) <= e.targetVal
                        ? '#10B981'
                        : '#EF4444'
                      : getProgressColor(scoreVal);
                    const barWidth = isLowerBetter ? 100 : Math.min(scoreVal, 100);

                    return (
                      <tr key={e.kpi_name} className="border-b border-white/5 hover:bg-white/[0.03]">
                        <td className="py-2.5 px-3 font-medium text-white">
                          <span>{e.kpi_name}</span>
                          {isLowerBetter && (
                            <span className="ml-2 text-[10px] font-mono text-[#D7AF7C]">(≤ Target)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-[11px] uppercase text-neutral-400">
                          {e.agg_mode || 'sum'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-neutral-400 tabular-nums">
                          {e.targetVal > 0 ? formatMetricValue(e.targetVal, e.unitType, e.kpi_name) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                          {e.actualVal !== null ? formatMetricValue(e.actualVal, e.unitType, e.kpi_name) : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {isInfoOnly || isNoTarget || isNoData ? (
                            <span className={`badge ${getBadgeClassForEval(e.evalRes.status)}`}>
                              {e.evalRes.label}
                            </span>
                          ) : (
                            <div className="flex items-center gap-2.5">
                              <div className="w-20 h-2 bg-white/10 rounded-full overflow-hidden shrink-0">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${barWidth}%`, background: barColor }}
                                />
                              </div>
                              <span className={`badge ${getBadgeClassForEval(e.evalRes.status)}`}>
                                {isLowerBetter ? e.evalRes.label : `${e.evalRes.pct ?? 0}%`}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                          {isInfoOnly || isNoTarget || isNoData ? (
                            <span className="text-neutral-400 font-normal">—</span>
                          ) : (
                            <span style={{ color: barColor }}>{scoreVal}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {excludedCount > 0 && (
            <div className="text-[11px] text-neutral-400 font-mono">
              Catatan: {excludedCount} metrik aktivitas harian / OKR / project tidak ditampilkan di Scorecard Utama dan dapat dipantau di Rekap KPI Bulanan.
            </div>
          )}
        </div>
      ),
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
