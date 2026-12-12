'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, Presentation, Sparkles } from 'lucide-react';
import BulletPointsInput from '@/components/reports/BulletPointsInput';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import SearchableSelect from '@/components/ui/SearchableSelect';
import MonthlyRekapWorkspace from '@/components/rekap/MonthlyRekapWorkspace';
import ReportDeckModal, { type LiveMeetingActionInput } from '@/components/reports/ReportDeckModal';
import { exportMonthlyPptx, type MonthlyDeckReport } from '@/lib/exportPptx';
import { createDemoMonthlyReport, DEMO_MONTHLY_DECK_CONTEXT } from '@/lib/demoDeckData';
import type { AiAnalysisResult } from '@/lib/aiCopilotShared';
import {
  getMonthOptions,
  getPeriodsForMonth,
  parseNum,
  getMonthlyAggMode,
  rollupMonthlyValues,
  aggregateKpi,
  parseAutoSumConfig,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  evaluateMetricScore,
  formatMetricValue,
  createActionItem,
  normalizeActionItems,
  type ActionItem,
  type ActionItemSource,
  type ActionItemStatus,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
  type EvaluatedScoreStatus,
} from '@/lib/utils';

interface MonthlyReport {
  id: string;
  brand_id: string;
  brand_name: string;
  month_label: string;
  month_year: string;
  status: string;
  scorecard: ScorecardEntry[];
  keberhasilan: string;
  kegagalan: string;
  insight_kompetitor: string;
  rencana_strategis: string;
  action_items?: ActionItem[];
  submitted_by: string;
  reviewed_by?: string | null;
  review_notes?: string | null;
  meeting_notes?: string | null;
  ai_analysis?: AiAnalysisResult | null;
}
interface ScorecardEntry {
  kpi_name: string;
  unit: string;
  actual_monthly: number;
  target_monthly: number;
  pct: number;
  score: number;
  higher_is_better?: boolean;
  agg_mode?: 'sum' | 'avg';
  weeks_included?: number;
  metricCategory?: MetricCategoryType;
  scoringDirection?: ScoringDirectionType;
  unitType?: UnitTypeValue;
}
interface Brand { id: string; name: string; }

function resolveScorecardEntryMeta(entry: ScorecardEntry) {
  const metricCategory = resolveMetricCategory(entry.metricCategory, entry.kpi_name);
  const higherIsBetter = entry.higher_is_better !== false && entry.scoringDirection !== 'LOWER_IS_BETTER';
  const scoringDirection = resolveScoringDirection(entry.scoringDirection, higherIsBetter, metricCategory);
  const unitType = resolveUnitType(entry.unit, entry.unitType, entry.kpi_name);
  return { metricCategory, higherIsBetter, scoringDirection, unitType };
}

function evaluateScorecardEntry(entry: ScorecardEntry) {
  const meta = resolveScorecardEntryMeta(entry);
  const evaluation = evaluateMetricScore({
    actual: entry.actual_monthly,
    target: entry.target_monthly,
    metricCategory: meta.metricCategory,
    scoringDirection: meta.scoringDirection,
  });
  return { meta, evaluation };
}

function scoreColorForStatus(status: EvaluatedScoreStatus): string {
  if (status === 'achieved') return '#10B981';
  if (status === 'on_track') return '#22C55E';
  if (status === 'at_risk') return '#F59E0B';
  if (status === 'behind') return '#EF4444';
  return '#64748B';
}

function badgeClassForStatus(status: EvaluatedScoreStatus): string {
  if (status === 'achieved') return 'status-achieved';
  if (status === 'on_track') return 'status-on-track';
  if (status === 'at_risk') return 'status-at-risk';
  if (status === 'behind') return 'status-behind';
  return '';
}

function calcOverallScore(entries: ScorecardEntry[]): number {
  const scored: number[] = [];
  for (const entry of entries) {
    const { evaluation } = evaluateScorecardEntry(entry);
    if (evaluation.kind === 'scored' && evaluation.score !== null) {
      scored.push(evaluation.score);
    }
  }
  if (scored.length === 0) return 0;
  return Math.round(scored.reduce((sum, val) => sum + val, 0) / scored.length);
}

export default function MonthlyReportPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--text-muted)' }}>Memuat Monthly Report...</div>}>
      <MonthlyReportContent />
    </Suspense>
  );
}

function MonthlyReportContent() {
  const searchParams = useSearchParams();
  const [workspaceTab, setWorkspaceTab] = useState<'rekap' | 'mrm'>(
    searchParams.get('tab') === 'mrm' ? 'mrm' : 'rekap'
  );
  const [user, setUser] = useState<{ role: string; brand_id: string | null } | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingReport, setEditingReport] = useState<Partial<MonthlyReport> | null>(null);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [scorecard, setScorecard] = useState<ScorecardEntry[]>([]);
  const [weeksIncluded, setWeeksIncluded] = useState(0);
  const [narasi, setNarasi] = useState({ keberhasilan: '', kegagalan: '', insight_kompetitor: '', rencana_strategis: '' });
  const [meetingNotes, setMeetingNotes] = useState('');
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [reviewModalReport, setReviewModalReport] = useState<MonthlyReport | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'reviewed' | 'needs_revision'>('reviewed');
  const [reviewNotes, setReviewNotes] = useState('');
  const [presentingReport, setPresentingReport] = useState<MonthlyReport | null>(null);
  const [demoDeckReport, setDemoDeckReport] = useState<MonthlyDeckReport | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const currentYear = new Date().getFullYear();
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>(String(currentYear));
  const [listBrandFilter, setListBrandFilter] = useState<string>('');
  const [archivedYears, setArchivedYears] = useState<number[]>([]);
  const monthOptions = getMonthOptions(12);
  const yearFilterOptions = Array.from(new Set([currentYear + 1, currentYear, currentYear - 1, ...archivedYears])).sort((a, b) => b - a);
  const isArchivedMonth = (monthYear?: string) => {
    const m = String(monthYear || '').match(/^(\d{4})/);
    return m ? archivedYears.includes(parseInt(m[1], 10)) : false;
  };
  const viewingArchivedYear = selectedYearFilter !== 'all' && archivedYears.includes(parseInt(selectedYearFilter, 10));

  function loadMonthlyReports(yearVal = selectedYearFilter, brandVal = listBrandFilter) {
    const params = new URLSearchParams();
    if (yearVal && yearVal !== 'all') params.set('year', yearVal);
    if (brandVal) params.set('brand_id', brandVal);
    const qs = params.toString() ? `?${params.toString()}` : '';
    fetch(`/api/monthly-reports${qs}`)
      .then((r) => r.json())
      .then((list) => { if (Array.isArray(list)) setReports(list); })
      .catch(() => {});
  }

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => { setUser(d.user); if (d.user?.brand_id) setSelectedBrand(d.user.brand_id); });
    fetch('/api/brands?status=active').then(r => r.json()).then((list) => { if (Array.isArray(list)) setBrands(list); });
    fetch('/api/admin/year-archive').then(r => r.json()).then((d) => {
      if (Array.isArray(d?.archived_years)) {
        setArchivedYears(d.archived_years.map((x: { year: number }) => x.year));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadMonthlyReports(selectedYearFilter, listBrandFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYearFilter, listBrandFilter]);

  async function loadMonthData() {
    if (!selectedBrand || !selectedMonth) return;

    const weeklyRes = await fetch(`/api/weekly-reports?brand_id=${selectedBrand}`);
    const weeklyReports = await weeklyRes.json();

    const periods = getPeriodsForMonth(selectedMonth);
    const periodStarts = periods.map(p => p.week_start);

    const monthReports = (Array.isArray(weeklyReports) ? weeklyReports : []).filter((r: { week_start: string; status: string }) => {
      const weekStart = r.week_start ? r.week_start.substring(0, 10) : '';
      return periodStarts.includes(weekStart) && ['submitted', 'reviewed'].includes(r.status);
    });

    if (monthReports.length === 0) {
      alert('Tidak ada weekly report yang disubmit untuk bulan ini');
      return;
    }

    setWeeksIncluded(monthReports.length);

    // Load master KPI meta + 3-layer classification
    const itemsRes = await fetch(`/api/kpi-monitor/items?brand_id=${selectedBrand}&enabled_only=true`);
    const rawConfigs = await itemsRes.json();

    interface RawEnabledKpiConfig {
      kpi_item_id: string;
      kpi_name: string;
      kpi_item?: {
        unit?: string;
        category?: string;
        auto_source?: string | null;
        auto_source_role?: string | null;
        auto_aggregation?: string;
        platform?: string | null;
        higher_is_better?: boolean;
        order_num?: number;
        metricCategory?: string | null;
        scoringDirection?: string | null;
        unitType?: string | null;
        aggregateTargetCode?: string | null;
      };
    }

    const parsedConfigs = (Array.isArray(rawConfigs) ? rawConfigs : []).map((c: RawEnabledKpiConfig) => {
      const unit = c.kpi_item?.unit || 'number';
      const category = c.kpi_item?.category || 'manual';
      const metricCategory = resolveMetricCategory(c.kpi_item?.metricCategory, c.kpi_name);
      const higherIsBetter = c.kpi_item?.higher_is_better !== false && c.kpi_item?.scoringDirection !== 'LOWER_IS_BETTER';
      const scoringDirection = resolveScoringDirection(c.kpi_item?.scoringDirection, higherIsBetter, metricCategory);
      const unitType = resolveUnitType(unit, c.kpi_item?.unitType, c.kpi_name);
      const aggConfig = category === 'auto_sum'
        ? parseAutoSumConfig(c.kpi_item?.platform, c.kpi_item?.auto_source_role)
        : null;
      const isUploadAggregator = Boolean(
        category === 'auto_sum' &&
        (aggConfig?.formula === 'aggregate_target' || /total\s*konten\s*publish/i.test(c.kpi_name))
      );
      return {
        kpi_item_id: c.kpi_item_id,
        kpi_name: c.kpi_name,
        unit,
        category,
        auto_source: c.kpi_item?.auto_source || null,
        auto_source_role: c.kpi_item?.auto_source_role || null,
        auto_aggregation: c.kpi_item?.auto_aggregation || 'sum',
        order_num: c.kpi_item?.order_num ?? 999,
        higher_is_better: higherIsBetter,
        metricCategory,
        scoringDirection,
        unitType,
        aggregateTargetCode: c.kpi_item?.aggregateTargetCode || null,
        aggConfig,
        isUploadAggregator,
      };
    });

    // Strictly allow KPI_UTAMA and INFO_ONLY (exclude DAILY_ACTIVITY, OKR, PROJECT)
    const allowedConfigs = parsedConfigs.filter(
      (c) => c.metricCategory === 'KPI_UTAMA' || c.metricCategory === 'INFO_ONLY'
    );
    const metaByName = new Map(allowedConfigs.map((c) => [c.kpi_name, c]));

    const kpiMap: Record<
      string,
      {
        actuals: number[];
        targets: number[];
        meta: (typeof allowedConfigs)[number];
      }
    > = {};

    monthReports.forEach((r: { kpis: { kpi_name: string; unit: string; actual: string; target: string }[] }) => {
      (r.kpis || []).forEach((kpi) => {
        const meta = metaByName.get(kpi.kpi_name);
        if (!meta) return;
        if (!kpiMap[kpi.kpi_name]) {
          kpiMap[kpi.kpi_name] = {
            actuals: [],
            targets: [],
            meta,
          };
        }
        if (hasWeekValue(kpi.actual)) kpiMap[kpi.kpi_name].actuals.push(parseNum(kpi.actual));
        if (hasWeekValue(kpi.target)) kpiMap[kpi.kpi_name].targets.push(parseNum(kpi.target));
      });
    });

    // Fallback: if brand has an enabled upload aggregator (Total Konten Publish / formula: aggregate_target),
    // sum matching DAILY_ACTIVITY metrics across submitted sore standups if WR wasn't finalized higher.
    const uploadAggregators = allowedConfigs.filter((c) => c.isUploadAggregator);
    if (uploadAggregators.length > 0 && periods.length > 0) {
      const monthStart = periods[0].week_start;
      const monthEnd = periods[periods.length - 1].week_end;
      try {
        const standupRes = await fetch(
          `/api/standups?brand_id=${selectedBrand}&date_from=${monthStart}&date_to=${monthEnd}&session=sore&status=submitted`
        );
        if (standupRes.ok) {
          const standupsJson = await standupRes.json();
          const standupRows = (Array.isArray(standupsJson) ? standupsJson : []).map(
            (s: { session?: string; user_role: string; standup_date: string; status?: string; daily_log?: Record<string, unknown> }) => ({
              ...s,
              session: s.session || 'sore',
              status: s.status || 'submitted',
              daily_log: s.daily_log || {},
            })
          );

          for (const agg of uploadAggregators) {
            const targetCode = (agg.aggConfig?.target_code || agg.aggregateTargetCode || 'TOTAL_KONTEN_PUBLISH')
              .trim()
              .toUpperCase();
            const activitySources = parsedConfigs.filter(
              (s) =>
                s.metricCategory === 'DAILY_ACTIVITY' &&
                (s.aggregateTargetCode || '').trim().toUpperCase() === targetCode
            );
            if (activitySources.length === 0) continue;

            const standupUploadSum = activitySources.reduce((sum, src) => {
              const val = aggregateKpi(
                standupRows,
                {
                  auto_source: src.auto_source || `custom_${src.kpi_item_id}`,
                  auto_source_role: src.auto_source_role,
                  auto_aggregation: src.auto_aggregation || 'sum',
                },
                monthStart,
                monthEnd
              );
              return sum + (val || 0);
            }, 0);

            const existingBucket = kpiMap[agg.kpi_name];
            const wrActualSum = existingBucket ? rollupMonthlyValues(existingBucket.actuals, 'sum') : 0;
            if (standupUploadSum > wrActualSum) {
              kpiMap[agg.kpi_name] = {
                actuals: [standupUploadSum],
                targets: existingBucket?.targets || [],
                meta: agg,
              };
            }
          }
        }
      } catch {
        // Keep WR values if standup fetch fails
      }
    }

    const orderedEntries = allowedConfigs
      .filter((c) => Boolean(kpiMap[c.kpi_name]))
      .map((c) => {
        const data = kpiMap[c.kpi_name];
        const mode = getMonthlyAggMode(c.unit, c.kpi_name, c.auto_aggregation, c.unitType);
        const totalActual = rollupMonthlyValues(data.actuals, mode);
        const totalTarget = rollupMonthlyValues(data.targets, mode);
        const evalRes = evaluateMetricScore({
          actual: totalActual,
          target: totalTarget,
          metricCategory: c.metricCategory,
          scoringDirection: c.scoringDirection,
        });
        return {
          kpi_name: c.kpi_name,
          unit: c.unit,
          actual_monthly: totalActual,
          target_monthly: totalTarget,
          pct: evalRes.pct ?? 0,
          score: evalRes.score ?? 0,
          higher_is_better: c.higher_is_better,
          agg_mode: mode,
          weeks_included: Math.max(data.actuals.length, data.targets.length),
          metricCategory: c.metricCategory,
          scoringDirection: c.scoringDirection,
          unitType: c.unitType,
        } satisfies ScorecardEntry;
      });

    setScorecard(orderedEntries);
  }

  function hasWeekValue(val: unknown): boolean {
    if (val === '' || val === null || val === undefined) return false;
    return true;
  }

  async function handleSave(status: 'draft' | 'submitted') {
    if (!selectedBrand || !selectedMonth) return;
    if (status === 'submitted' && scorecard.length === 0) {
      setToast('❌ Aggregate scorecard dulu sebelum submit');
      setTimeout(() => setToast(''), 3000);
      return;
    }
    setSaving(true);
    const brand = brands.find(b => b.id === selectedBrand);
    const monthData = monthOptions.find(m => m.month_year === selectedMonth);

    const res = await fetch('/api/monthly-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand_id: selectedBrand,
        brand_name: brand?.name || '',
        month_label: monthData?.month_label || selectedMonth,
        month_year: selectedMonth,
        scorecard,
        ...narasi,
        meeting_notes: meetingNotes,
        action_items: actionItems,
        status,
      }),
    });

    const saved = await res.json().catch(() => null);
    setSaving(false);
    if (res.ok) {
      if (saved?.id) {
        setEditingReport(saved);
        setMeetingNotes(saved.meeting_notes ?? meetingNotes);
        setReports((prev) => {
          const idx = prev.findIndex(
            (r) => r.id === saved.id || (r.brand_id === saved.brand_id && r.month_year === saved.month_year)
          );
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = saved;
            return next;
          }
          return [saved, ...prev];
        });
      }
      setToast(status === 'submitted' ? '✅ Monthly Report disubmit!' : '💾 Draft tersimpan');
      setTimeout(() => setToast(''), 3000);
      loadMonthlyReports();
      if (status === 'submitted') setView('list');
    } else {
      setToast(`❌ ${saved?.error || 'Gagal menyimpan'}`);
      setTimeout(() => setToast(''), 4000);
    }
  }

  function openEdit(r: MonthlyReport) {
    setSelectedBrand(r.brand_id);
    setSelectedMonth(r.month_year);
    setScorecard(r.scorecard || []);
    setWeeksIncluded(0);
    setNarasi({ keberhasilan: r.keberhasilan || '', kegagalan: r.kegagalan || '', insight_kompetitor: r.insight_kompetitor || '', rencana_strategis: r.rencana_strategis || '' });
    setMeetingNotes(r.meeting_notes || '');
    setActionItems(normalizeActionItems(r.action_items));
    setEditingReport(r);
    setView('form');
  }

  function updateActual(i: number, num: number) {
    const entry = scorecard[i];
    const meta = resolveScorecardEntryMeta(entry);
    const evalRes = evaluateMetricScore({
      actual: num,
      target: entry.target_monthly,
      metricCategory: meta.metricCategory,
      scoringDirection: meta.scoringDirection,
    });
    const n = [...scorecard];
    n[i] = {
      ...entry,
      actual_monthly: num,
      pct: evalRes.pct ?? 0,
      score: evalRes.score ?? 0,
      metricCategory: entry.metricCategory || meta.metricCategory,
      scoringDirection: entry.scoringDirection || meta.scoringDirection,
      unitType: entry.unitType || meta.unitType,
    };
    setScorecard(n);
  }

  const STATUS_CLASS: Record<string, string> = {
    draft: 'status-behind',
    submitted: 'status-on-track',
    reviewed: 'status-achieved',
    needs_revision: 'status-at-risk',
  };

  async function handleReview(id: string, next: 'reviewed' | 'submitted' | 'needs_revision', notes?: string) {
    const res = await fetch('/api/monthly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: next, ...(notes !== undefined ? { review_notes: notes } : {}) }),
    });
    if (res.ok) {
      setToast(
        next === 'reviewed'
          ? '✅ Ditandai reviewed'
          : next === 'needs_revision'
            ? '↩️ Dikembalikan untuk revisi BM'
            : '↩️ Status dikembalikan'
      );
      setTimeout(() => setToast(''), 3000);
      setReviewModalReport(null);
      setReviewNotes('');
      loadMonthlyReports();
    }
  }

  function openReviewModal(r: MonthlyReport) {
    setReviewModalReport(r);
    setReviewDecision('reviewed');
    setReviewNotes(r.review_notes || '');
  }

  async function handleQuickPptx(r: MonthlyReport) {
    setExportingId(r.id);
    try {
      await exportMonthlyPptx(r);
      setToast('✅ File PowerPoint MRM (.pptx) berhasil diunduh');
      setTimeout(() => setToast(''), 3000);
    } catch {
      setToast('❌ Gagal membuat file PPTX');
      setTimeout(() => setToast(''), 3500);
    } finally {
      setExportingId(null);
    }
  }

  async function handleLiveAddMeetingAction(reportId: string, item: LiveMeetingActionInput) {
    const res = await fetch('/api/monthly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, add_action_item: item }),
    });
    if (res.ok) {
      const updated: MonthlyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setActionItems(normalizeActionItems(updated.action_items));
      }
      setToast('✅ Keputusan MRM ditambahkan ke Deck & Action Tracker');
      setTimeout(() => setToast(''), 3000);
    }
  }

  async function handleLiveToggleActionStatus(reportId: string, actionId: string, status: ActionItemStatus) {
    const res = await fetch('/api/monthly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, update_action_status: { action_id: actionId, status } }),
    });
    if (res.ok) {
      const updated: MonthlyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setActionItems(normalizeActionItems(updated.action_items));
      }
      setToast(`✅ Status action diubah ke ${status}`);
      setTimeout(() => setToast(''), 2500);
    }
  }

  async function handleLiveSaveMeetingNotes(reportId: string, notes: string) {
    const res = await fetch('/api/monthly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, update_meeting_notes: { meeting_notes: notes } }),
    });
    if (res.ok) {
      const updated: MonthlyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setMeetingNotes(updated.meeting_notes || '');
      }
      setToast('✅ Notulensi diskusi MRM tersimpan');
      setTimeout(() => setToast(''), 3000);
    } else {
      const err = await res.json().catch(() => ({}));
      const msg = err.error || 'Gagal menyimpan notulensi MRM';
      setToast(`❌ ${msg}`);
      setTimeout(() => setToast(''), 4000);
      throw new Error(msg);
    }
  }

  async function handleLiveApproveAction(reportId: string, actionId: string, approved: boolean) {
    const res = await fetch('/api/monthly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, approve_action_item: { action_id: actionId, approved } }),
    });
    if (res.ok) {
      const updated: MonthlyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setActionItems(normalizeActionItems(updated.action_items));
      }
      setToast(
        approved
          ? '✅ Usulan tim disetujui menjadi Keputusan Meeting'
          : '↩️ Persetujuan action dikembalikan ke Usulan Tim'
      );
      setTimeout(() => setToast(''), 3000);
    } else {
      const err = await res.json().catch(() => ({}));
      setToast(`❌ ${err.error || 'Gagal memperbarui persetujuan action'}`);
      setTimeout(() => setToast(''), 4000);
    }
  }

  function handleAiAnalysisUpdated(reportId: string, analysis: AiAnalysisResult) {
    setPresentingReport((prev) => (prev && prev.id === reportId ? { ...prev, ai_analysis: analysis } : prev));
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, ai_analysis: analysis } : r)));
    setEditingReport((prev) => (prev && prev.id === reportId ? { ...prev, ai_analysis: analysis } : prev));
  }

  if (view === 'form') {
    const overallScore = calcOverallScore(scorecard);
    const brandOptions = user && !['owner', 'admin'].includes(user.role) && user.brand_id
      ? brands.filter(b => b.id === user.brand_id)
      : brands;

    return (
      <div style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-ghost btn-sm no-print" onClick={() => setView('list')}>← Kembali</button>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>{editingReport ? 'Edit' : 'Buat'} Monthly Report</h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
            {editingReport?.id && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const full = reports.find((x) => x.id === editingReport.id) || (editingReport as MonthlyReport);
                  if (full) setPresentingReport(full);
                }}
              >
                <Presentation className="w-3.5 h-3.5" />
                Mode Presentasi Interaktif
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              🖨️ Cetak / Save PDF
            </button>
          </div>
        </div>

        {editingReport?.review_notes && (
          <div style={{
            padding: '12px 16px',
            marginBottom: 18,
            borderRadius: 10,
            background: editingReport.status === 'needs_revision' ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.1)',
            border: `1px solid ${editingReport.status === 'needs_revision' ? 'rgba(245,158,11,0.4)' : 'rgba(16,185,129,0.35)'}`,
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: editingReport.status === 'needs_revision' ? 'var(--amber)' : 'var(--green)', marginBottom: 4 }}>
              {editingReport.status === 'needs_revision' ? '↩️ Catatan Revisi dari Owner' : '💬 Catatan Review Owner'}
              {editingReport.reviewed_by ? ` (${editingReport.reviewed_by})` : ''}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>{editingReport.review_notes}</div>
          </div>
        )}

        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 1: Pilih Brand & Bulan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Brand</label>
              <SearchableSelect
                options={brandOptions.map(b => ({ value: b.id, label: b.name }))}
                value={selectedBrand}
                onChange={setSelectedBrand}
                placeholder="Pilih brand..."
                searchPlaceholder="Cari brand..."
                disabled={Boolean(user && !['owner', 'admin'].includes(user.role) && brandOptions.length <= 1)}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Bulan</label>
              <SearchableSelect
                options={monthOptions.map(m => ({ value: m.month_year, label: m.month_label }))}
                value={selectedMonth}
                onChange={setSelectedMonth}
                placeholder="Pilih bulan..."
                searchPlaceholder="Cari bulan..."
              />
            </div>
          </div>
          <button className="btn btn-secondary" onClick={loadMonthData}>🔄 Auto-aggregate dari Weekly Reports</button>
          {weeksIncluded > 0 && (
            <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
              📦 {weeksIncluded} dari 4 weekly report submitted/reviewed dihitung · sum untuk omzet/spend, avg untuk ROAS/rating
            </div>
          )}
        </div>

        {scorecard.length > 0 && (
          <div className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px' }}>Step 2: Monthly Scorecard</h3>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 28, fontWeight: 700, color: overallScore >= 100 ? '#10B981' : overallScore >= 70 ? '#22C55E' : overallScore >= 50 ? '#F59E0B' : '#EF4444' }}>{overallScore}%</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Overall Score (effective)</div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="table" style={{ width: '100%', minWidth: 680 }}>
                <thead>
                  <tr>
                    <th style={{ width: '24%' }}>KPI</th>
                    <th style={{ width: '18%' }}>Target Bulanan</th>
                    <th style={{ width: '22%' }}>Aktual Bulanan</th>
                    <th style={{ width: '22%' }}>Pencapaian</th>
                    <th style={{ width: '14%' }}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {scorecard.map((entry, i) => {
                    const { meta, evaluation } = evaluateScorecardEntry(entry);
                    const scoreColor = scoreColorForStatus(evaluation.status);
                    const isDecimalRating = /rating/i.test(entry.kpi_name);
                    return (
                      <tr key={entry.kpi_name}>
                        <td style={{ fontWeight: 500, wordBreak: 'break-word' }}>
                          <div>{entry.kpi_name}</div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                            {entry.agg_mode && (
                              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                {entry.agg_mode === 'avg' ? 'avg minggu' : 'sum minggu'}
                              </span>
                            )}
                            {meta.metricCategory === 'INFO_ONLY' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                                Info
                              </span>
                            )}
                            {meta.scoringDirection === 'LOWER_IS_BETTER' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                                ↓ Lower Better
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                          {entry.target_monthly > 0
                            ? formatMetricValue(entry.target_monthly, meta.unitType, entry.kpi_name)
                            : <span className="text-xs text-slate-500 dark:text-neutral-400">Belum diisi</span>}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            {meta.unitType === 'CURRENCY' && (
                              <span style={{ fontSize: 13, color: 'var(--text-muted)', flexShrink: 0 }}>Rp</span>
                            )}
                            <FormattedNumberInput
                              className="input"
                              allowDecimal={meta.unitType === 'PERCENT' || meta.unitType === 'DECIMAL'}
                              value={entry.actual_monthly}
                              style={{ width: '100%', minWidth: 110 }}
                              onValueChange={(_, num) => updateActual(i, num)}
                            />
                            {meta.unitType === 'PERCENT' && (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>%</span>
                            )}
                            {meta.unitType === 'DECIMAL' && !isDecimalRating && (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>x</span>
                            )}
                          </div>
                        </td>
                        <td>
                          {evaluation.kind === 'info_only' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                              Info Referensi
                            </span>
                          ) : evaluation.kind === 'no_target' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-300 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700">
                              Target Belum Diisi
                            </span>
                          ) : evaluation.kind === 'no_data' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-300 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700">
                              Belum Ada Data
                            </span>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div style={{ width: 48, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden', flexShrink: 0 }}>
                                <div style={{ height: '100%', width: `${Math.min(evaluation.score ?? 0, 100)}%`, background: scoreColor, borderRadius: 3 }} />
                              </div>
                              <span className={`badge ${badgeClassForStatus(evaluation.status)}`} style={{ fontSize: 10 }}>
                                {evaluation.pct}%
                              </span>
                            </div>
                          )}
                        </td>
                        <td>
                          {evaluation.kind === 'scored' ? (
                            <div>
                              <span style={{ fontWeight: 700, color: scoreColor }}>{evaluation.score}</span>
                              {meta.scoringDirection === 'LOWER_IS_BETTER' && (
                                <div className="text-[10px] font-medium" style={{ color: scoreColor }}>
                                  {evaluation.status === 'achieved' ? 'Aman' : 'Over'}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 3: Analisis Bulanan (Format Poin / Bullet untuk Slide PPT)</h3>
          <div style={{ display: 'grid', gap: 18 }}>
            {[
              { key: 'keberhasilan', label: '🏆 Keberhasilan Terbesar Bulan Ini', defaultStyle: 'bullet' as const },
              { key: 'kegagalan', label: '⚠️ Kendala & Pelajaran Bulan Ini', defaultStyle: 'bullet' as const },
              { key: 'insight_kompetitor', label: '🔭 Insight Kompetitor', defaultStyle: 'bullet' as const },
              { key: 'rencana_strategis', label: '🎯 Rencana Strategis Bulan Depan', defaultStyle: 'numbered' as const },
            ].map(field => (
              <BulletPointsInput
                key={field.key}
                label={field.label}
                defaultStyle={field.defaultStyle}
                value={narasi[field.key as keyof typeof narasi]}
                onChange={val => setNarasi(p => ({ ...p, [field.key]: val }))}
              />
            ))}
          </div>
        </div>

        <div className="card" style={{ marginBottom: 20 }}>
          <BulletPointsInput
            label="📝 Notulensi Diskusi MRM (Rich Format — dapat diedit live saat Presentasi)"
            defaultStyle="bullet"
            enableRichTools={true}
            value={meetingNotes}
            onChange={setMeetingNotes}
          />
        </div>

        {/* Step 4: Action Plan Bulanan (Usulan Tim & Keputusan MRM) */}
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px' }}>Step 4: Action Plan Bulanan (Usulan Tim &amp; Keputusan Meeting)</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'team_proposal' })])}>+ Usulan Tim</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'meeting_decision' })])}>+ Keputusan Meeting</button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>Tim isi usulan action bulanan terlebih dahulu. Saat rapat MRM berlangsung, tambahan keputusan bisa langsung diinput live dari Slide Presentasi PPT dan otomatis masuk ke Action Tracker.</p>
          {actionItems.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: 12 }}>Belum ada action item bulanan.</div>
          ) : (
            <div className="overflow-x-auto">
              <div style={{ minWidth: 680 }}>
                {actionItems.map((item, i) => (
                  <div key={item.id} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr auto', gap: 8, marginBottom: 8 }}>
                    <input className="input" placeholder="Apa yang dikerjakan bulan depan?" value={item.title} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, title: e.target.value }; setActionItems(n);
                    }} />
                    <input className="input" placeholder="PIC" value={item.owner} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, owner: e.target.value }; setActionItems(n);
                    }} />
                    <input className="input" type="date" value={item.due_date} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, due_date: e.target.value }; setActionItems(n);
                    }} />
                    <SearchableSelect
                      value={item.source || 'team_proposal'}
                      onChange={(val) => {
                        const n = [...actionItems]; n[i] = { ...item, source: val as ActionItemSource }; setActionItems(n);
                      }}
                      options={[
                        { value: 'team_proposal', label: 'Usulan Tim' },
                        { value: 'meeting_decision', label: 'Keputusan Meeting' },
                      ]}
                    />
                    <SearchableSelect
                      value={item.status}
                      onChange={(val) => {
                        const n = [...actionItems]; n[i] = { ...item, status: val as ActionItemStatus }; setActionItems(n);
                      }}
                      options={[
                        { value: 'open', label: 'Open' },
                        { value: 'done', label: 'Done' },
                        { value: 'blocked', label: 'Blocked' },
                      ]}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#EF4444' }} onClick={() => setActionItems((p) => p.filter((_, j) => j !== i))}>✕</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button className="btn btn-secondary" onClick={() => handleSave('draft')} disabled={saving}>💾 Simpan Draft</button>
          <button className="btn btn-primary" onClick={() => handleSave('submitted')} disabled={saving}>✅ Submit Monthly Report</button>
        </div>
        {demoDeckReport && (
        <ReportDeckModal
          mode="monthly"
          isDemo={true}
          initialDeckContext={DEMO_MONTHLY_DECK_CONTEXT}
          report={demoDeckReport}
          canUseAi={true}
          onClose={() => setDemoDeckReport(null)}
          onAddMeetingAction={async (item) => {
            const added = createActionItem({
              title: item.title,
              owner: item.owner || 'Tim',
              owner_role: item.owner_role || '',
              due_date: item.due_date || '',
              initial_due_date: item.due_date || '',
              kpi_name: item.kpi_name || '',
              source: item.source,
              approved_by: item.source === 'meeting_decision' ? 'Owner / BM' : '',
              status: 'open',
            });
            setDemoDeckReport((prev) =>
              prev ? { ...prev, action_items: [...normalizeActionItems(prev.action_items), added] } : prev
            );
            setToast('✅ [Demo] Keputusan MRM ditambahkan (simulasi lokal)');
            setTimeout(() => setToast(''), 3000);
          }}
          onToggleActionStatus={async (actionId, status) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextActions = normalizeActionItems(prev.action_items).map((a) =>
                a.id === actionId
                  ? {
                      ...a,
                      status,
                      ...(status === 'done' && !a.proof_url
                        ? { proof_url: 'https://contoh-bukti-demo.local', proof_name: 'Bukti_Demo.pdf' }
                        : {}),
                    }
                  : a
              );
              return { ...prev, action_items: nextActions };
            });
            setToast(`✅ [Demo] Status action diubah ke ${status}`);
            setTimeout(() => setToast(''), 2500);
          }}
          onSaveMeetingNotes={async (notes) => {
            setDemoDeckReport((prev) => (prev ? { ...prev, meeting_notes: notes } : prev));
            setToast('✅ [Demo] Notulensi Live MRM diperbarui (simulasi lokal)');
            setTimeout(() => setToast(''), 3000);
          }}
          onApproveActionItem={async (actionId, approved) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextActions = normalizeActionItems(prev.action_items).map((a) =>
                a.id === actionId ? { ...a, approved_by: approved ? 'BM / Owner' : '' } : a
              );
              return { ...prev, action_items: nextActions };
            });
            setToast(approved ? '✅ [Demo] Usulan Tim disahkan' : '↩️ [Demo] Pengesahan dibatalkan');
            setTimeout(() => setToast(''), 2500);
          }}
        />
      )}
      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
        {presentingReport && (() => {
          const deckLocked = isArchivedMonth(presentingReport.month_year);
          return (
            <ReportDeckModal
              mode="monthly"
              report={presentingReport}
              canReview={!deckLocked && Boolean(user && ['owner', 'admin'].includes(user.role) && presentingReport.status !== 'draft')}
              canUseAi={!deckLocked}
              onClose={() => setPresentingReport(null)}
              onEdit={deckLocked ? undefined : () => {
                const target = presentingReport;
                setPresentingReport(null);
                openEdit(target);
              }}
              onReview={deckLocked ? undefined : () => {
                const target = presentingReport;
                setPresentingReport(null);
                openReviewModal(target);
              }}
              onAddMeetingAction={deckLocked ? undefined : (item) => handleLiveAddMeetingAction(presentingReport.id, item)}
              onToggleActionStatus={deckLocked ? undefined : (actionId, status) => handleLiveToggleActionStatus(presentingReport.id, actionId, status)}
              onSaveMeetingNotes={deckLocked ? undefined : (notes) => handleLiveSaveMeetingNotes(presentingReport.id, notes)}
              onApproveActionItem={deckLocked ? undefined : (actionId, approved) => handleLiveApproveAction(presentingReport.id, actionId, approved)}
              onAiAnalysisUpdated={deckLocked ? undefined : (analysis) => handleAiAnalysisUpdated(presentingReport.id, analysis)}
            />
          );
        })()}
      </div>
    );
  }

  function openNewMonthlyForm() {
    setScorecard([]);
    setWeeksIncluded(0);
    setNarasi({ keberhasilan: '', kegagalan: '', insight_kompetitor: '', rencana_strategis: '' });
    setMeetingNotes('');
    setActionItems([]);
    setEditingReport(null);
    if (!selectedBrand) {
      setSelectedBrand(listBrandFilter || user?.brand_id || brands[0]?.id || '');
    }
    setView('form');
  }

  const yearSelectOptions = [
    ...yearFilterOptions.map((y) => ({
      value: String(y),
      label: `Tahun ${y}${archivedYears.includes(y) ? ' (Arsip)' : ''}`,
    })),
    { value: 'all', label: 'Semua Tahun' },
  ];

  const brandFilterOptions = [
    { value: '', label: 'Semua Brand' },
    ...brands.map((b) => ({ value: b.id, label: b.name })),
  ];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Monthly Report &amp; Rekap</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Rekap bulanan 3-Layer (KPI Utama, Daily Activity, OKR &amp; Project) serta Laporan MRM &amp; Presentasi PPT
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setDemoDeckReport(createDemoMonthlyReport(user?.brand_id))}
            title="Lihat contoh interaktif hasil akhir MRM (data simulasi, tidak mengubah database)"
          >
            <Sparkles className="w-4 h-4 text-[#7A5223] dark:text-[#D7AF7C]" />
            Demo MRM
          </button>
          <button className="btn btn-primary" onClick={openNewMonthlyForm}>+ Buat Monthly Report</button>
        </div>
      </div>

      {/* Top Workspace View Switcher */}
      <div
        className="flex flex-wrap gap-1.5 mb-5 p-1 rounded-xl border w-fit"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          onClick={() => setWorkspaceTab('rekap')}
          className="px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer"
          style={{
            background: workspaceTab === 'rekap' ? 'var(--gold-fill)' : 'transparent',
            color: workspaceTab === 'rekap' ? '#0B0B0B' : 'var(--text-secondary)',
            border: 'none',
          }}
        >
          📊 Rekap 3-Layer (KPI / Activity / OKR)
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceTab('mrm')}
          className="px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer"
          style={{
            background: workspaceTab === 'mrm' ? 'var(--gold-fill)' : 'transparent',
            color: workspaceTab === 'mrm' ? '#0B0B0B' : 'var(--text-secondary)',
            border: 'none',
          }}
        >
          📑 Laporan MRM &amp; Presentasi PPT
        </button>
      </div>

      {workspaceTab === 'rekap' ? (
        <MonthlyRekapWorkspace
          initialBrandId={listBrandFilter || user?.brand_id || ''}
          hideHeader={true}
        />
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Filter per tahun agar daftar MRM rapi &amp; arsip tahun sebelumnya tetap aman dibuka kapan saja
            </p>
            <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
              <div className="w-full sm:w-48">
                <SearchableSelect
                  options={yearSelectOptions}
                  value={selectedYearFilter}
                  onChange={setSelectedYearFilter}
                  placeholder="Filter tahun..."
                  searchPlaceholder="Cari tahun..."
                />
              </div>
              {user && ['owner', 'admin'].includes(user.role) && brands.length > 0 && (
                <div className="w-full sm:w-52">
                  <SearchableSelect
                    options={brandFilterOptions}
                    value={listBrandFilter}
                    onChange={setListBrandFilter}
                    placeholder="Semua Brand"
                    searchPlaceholder="Cari brand..."
                    allowClear={true}
                  />
                </div>
              )}
            </div>
          </div>

          {viewingArchivedYear && (
            <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'rgba(215,175,124,0.12)', border: '1px solid rgba(215,175,124,0.35)', fontSize: 13, color: 'var(--gold)' }}>
              📦 <strong>Mode Arsip Tahun {selectedYearFilter} (Read-Only)</strong> — Data terkunci aman. Kamu tetap bisa membuka <strong>Presentasi 16:9</strong> atau <strong>Download PPTX</strong>.
            </div>
          )}

          <div className="card">
            <div className="overflow-x-auto">
              <table className="table" style={{ minWidth: 640 }}>
                <thead>
                  <tr><th>Bulan</th><th>Brand</th><th>Rata-rata Score</th><th>Status</th><th>Aksi</th></tr>
                </thead>
                <tbody>
                  {reports.length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>Belum ada monthly report untuk filter ini</td></tr>
                  ) : reports.map(r => {
                    const avgScore = calcOverallScore(r.scorecard || []);
                    const locked = isArchivedMonth(r.month_year);
                    return (
                      <tr key={r.id}>
                        <td style={{ fontWeight: 500 }}>{r.month_label}</td>
                        <td>{r.brand_name}</td>
                        <td>
                          <span style={{ fontWeight: 700, color: avgScore >= 100 ? '#10B981' : avgScore >= 70 ? '#22C55E' : avgScore >= 50 ? '#F59E0B' : '#EF4444', fontSize: 15 }}>{avgScore}%</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span className={`badge ${STATUS_CLASS[r.status] || 'status-on-track'}`}>{r.status.replace('_', ' ')}</span>
                            {locked && (
                              <span className="badge" style={{ background: 'rgba(215,175,124,0.16)', color: 'var(--gold)', border: '1px solid rgba(215,175,124,0.35)', fontSize: 10 }}>
                                📦 Arsip
                              </span>
                            )}
                          </div>
                          {r.review_notes && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.review_notes}>
                              💬 {r.review_notes}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => setPresentingReport(r)}
                              title="Buka tampilan Slide Presentasi Interaktif 16:9 dengan AI Co-Pilot & Notulensi Live"
                            >
                              <Presentation className="w-3.5 h-3.5" />
                              Presentasi Interaktif
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleQuickPptx(r)}
                              disabled={exportingId === r.id}
                              title="Opsional: Download file PowerPoint (.pptx)"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {exportingId === r.id ? '...' : 'PPTX'}
                            </button>
                            {!locked && (
                              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>Edit</button>
                            )}
                            {!locked && user && ['owner', 'admin'].includes(user.role) && ['submitted', 'needs_revision'].includes(r.status) && (
                              <button className="btn btn-ghost btn-sm" style={{ color: '#10B981' }} onClick={() => openReviewModal(r)}>Review ✓</button>
                            )}
                            {!locked && user && ['owner', 'admin'].includes(user.role) && r.status === 'reviewed' && (
                              <button className="btn btn-ghost btn-sm" onClick={() => openReviewModal(r)}>Edit Review</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {reviewModalReport && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, width: '100%', maxWidth: 480 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Review Monthly Report</h2>
              <button onClick={() => setReviewModalReport(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 18 }}>✕</button>
            </div>
            <div style={{ padding: 20, display: 'grid', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <b>{reviewModalReport.brand_name}</b> · {reviewModalReport.month_label}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Keputusan Review</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${reviewDecision === 'reviewed' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setReviewDecision('reviewed')}
                    style={{ justifyContent: 'center' }}
                  >
                    ✅ Approved (Reviewed)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${reviewDecision === 'needs_revision' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setReviewDecision('needs_revision')}
                    style={{ justifyContent: 'center' }}
                  >
                    ↩️ Minta Revisi BM
                  </button>
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Catatan / Arahan Owner (opsional)</label>
                <textarea
                  className="input"
                  rows={4}
                  placeholder="Tulis feedback, arah strategi bulan depan, atau poin revisi..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                {reviewModalReport.status === 'reviewed' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleReview(reviewModalReport.id, 'submitted', reviewNotes)}>
                    Unreview
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReviewModalReport(null)}>Batal</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleReview(reviewModalReport.id, reviewDecision, reviewNotes)}>
                  Simpan Review
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {presentingReport && (() => {
        const deckLocked = isArchivedMonth(presentingReport.month_year);
        return (
        <ReportDeckModal
          mode="monthly"
          report={presentingReport}
          canReview={!deckLocked && Boolean(user && ['owner', 'admin'].includes(user.role) && presentingReport.status !== 'draft')}
          canUseAi={!deckLocked}
          onClose={() => setPresentingReport(null)}
          onEdit={deckLocked ? undefined : () => {
            const target = presentingReport;
            setPresentingReport(null);
            openEdit(target);
          }}
          onReview={deckLocked ? undefined : () => {
            const target = presentingReport;
            setPresentingReport(null);
            openReviewModal(target);
          }}
          onAddMeetingAction={deckLocked ? undefined : (item) => handleLiveAddMeetingAction(presentingReport.id, item)}
          onToggleActionStatus={deckLocked ? undefined : (actionId, status) => handleLiveToggleActionStatus(presentingReport.id, actionId, status)}
          onSaveMeetingNotes={deckLocked ? undefined : (notes) => handleLiveSaveMeetingNotes(presentingReport.id, notes)}
          onApproveActionItem={deckLocked ? undefined : (actionId, approved) => handleLiveApproveAction(presentingReport.id, actionId, approved)}
          onAiAnalysisUpdated={deckLocked ? undefined : (analysis) => handleAiAnalysisUpdated(presentingReport.id, analysis)}
        />
        );
      })()}
      {demoDeckReport && (
        <ReportDeckModal
          mode="monthly"
          isDemo={true}
          initialDeckContext={DEMO_MONTHLY_DECK_CONTEXT}
          report={demoDeckReport}
          canUseAi={true}
          onClose={() => setDemoDeckReport(null)}
          onAddMeetingAction={async (item) => {
            const added = createActionItem({
              title: item.title,
              owner: item.owner || 'Tim',
              owner_role: item.owner_role || '',
              due_date: item.due_date || '',
              initial_due_date: item.due_date || '',
              kpi_name: item.kpi_name || '',
              source: item.source,
              approved_by: item.source === 'meeting_decision' ? 'Owner / BM' : '',
              status: 'open',
            });
            setDemoDeckReport((prev) =>
              prev ? { ...prev, action_items: [...normalizeActionItems(prev.action_items), added] } : prev
            );
            setToast('✅ [Demo] Keputusan MRM ditambahkan (simulasi lokal)');
            setTimeout(() => setToast(''), 3000);
          }}
          onToggleActionStatus={async (actionId, status) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextActions = normalizeActionItems(prev.action_items).map((a) =>
                a.id === actionId
                  ? {
                      ...a,
                      status,
                      ...(status === 'done' && !a.proof_url
                        ? { proof_url: 'https://contoh-bukti-demo.local', proof_name: 'Bukti_Demo.pdf' }
                        : {}),
                    }
                  : a
              );
              return { ...prev, action_items: nextActions };
            });
            setToast(`✅ [Demo] Status action diubah ke ${status}`);
            setTimeout(() => setToast(''), 2500);
          }}
          onSaveMeetingNotes={async (notes) => {
            setDemoDeckReport((prev) => (prev ? { ...prev, meeting_notes: notes } : prev));
            setToast('✅ [Demo] Notulensi Live MRM diperbarui (simulasi lokal)');
            setTimeout(() => setToast(''), 3000);
          }}
          onApproveActionItem={async (actionId, approved) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextActions = normalizeActionItems(prev.action_items).map((a) =>
                a.id === actionId ? { ...a, approved_by: approved ? 'BM / Owner' : '' } : a
              );
              return { ...prev, action_items: nextActions };
            });
            setToast(approved ? '✅ [Demo] Usulan Tim disahkan' : '↩️ [Demo] Pengesahan dibatalkan');
            setTimeout(() => setToast(''), 2500);
          }}
        />
      )}
      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
    </div>
  );
}
