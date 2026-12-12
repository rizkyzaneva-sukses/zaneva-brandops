'use client';

import { useState, useEffect } from 'react';
import { Download, Presentation } from 'lucide-react';
import BulletPointsInput from '@/components/reports/BulletPointsInput';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import SearchableSelect from '@/components/ui/SearchableSelect';
import ReportDeckModal, { type LiveMeetingActionInput } from '@/components/reports/ReportDeckModal';
import { exportWeeklyPptx } from '@/lib/exportPptx';
import {
  getWeekOptions,
  parseNum,
  hasNumericValue,
  formatDateShort,
  aggregateKpi,
  parseAutoSumConfig,
  selectAutoSumSources,
  sumAutoSumActuals,
  evaluateMetricScore,
  formatMetricValue,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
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

interface KpiEntry {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  category: string;
  target: string;
  actual: string;
  pct: number;
  score?: number;
  notes: string;
  is_auto: boolean;
  is_overridden: boolean;
  higher_is_better?: boolean;
  auto_source_role?: string | null;
  auto_sum_platform?: string | null;
  metricCategory?: MetricCategoryType;
  scoringDirection?: ScoringDirectionType;
  unitType?: UnitTypeValue;
  aggregateTargetCode?: string | null;
}

function resolveKpiEntryMeta(entry: KpiEntry) {
  const metricCategory = resolveMetricCategory(entry.metricCategory, entry.kpi_name);
  const higherIsBetter = entry.higher_is_better !== false && entry.scoringDirection !== 'LOWER_IS_BETTER';
  const scoringDirection = resolveScoringDirection(entry.scoringDirection, higherIsBetter, metricCategory);
  const unitType = resolveUnitType(entry.unit, entry.unitType, entry.kpi_name);
  return { metricCategory, higherIsBetter, scoringDirection, unitType };
}

function evaluateKpiEntry(entry: KpiEntry) {
  const meta = resolveKpiEntryMeta(entry);
  const actualNum = hasNumericValue(entry.actual) ? parseNum(entry.actual) : null;
  const targetNum = parseNum(entry.target);
  const evaluation = evaluateMetricScore({
    actual: actualNum,
    target: targetNum,
    metricCategory: meta.metricCategory,
    scoringDirection: meta.scoringDirection,
  });
  return { meta, evaluation };
}

function badgeClassForStatus(status: EvaluatedScoreStatus): string {
  if (status === 'achieved') return 'status-achieved';
  if (status === 'on_track') return 'status-on-track';
  if (status === 'at_risk') return 'status-at-risk';
  if (status === 'behind') return 'status-behind';
  return '';
}

function recalculateAutoSumRows(entries: KpiEntry[]): KpiEntry[] {
  const next = [...entries];
  for (let i = 0; i < next.length; i++) {
    const entry = next[i];
    if (entry.category !== 'auto_sum' || entry.is_overridden) continue;
    const rawConfig = parseAutoSumConfig(entry.auto_sum_platform, entry.auto_source_role);
    const sumConfig =
      /total\s*konten\s*publish/i.test(entry.kpi_name) && rawConfig.formula === 'omzet' && !rawConfig.target_code
        ? {
            ...rawConfig,
            formula: 'aggregate_target' as const,
            target_code: entry.aggregateTargetCode || 'TOTAL_KONTEN_PUBLISH',
          }
        : rawConfig;
    const sourceMeta = selectAutoSumSources(
      next.map((e) => ({
        kpi_item_id: e.kpi_item_id,
        kpi_name: e.kpi_name,
        unit: e.unit,
        category: e.category,
        auto_source_role: e.auto_source_role,
        aggregateTargetCode: e.aggregateTargetCode,
      })),
      sumConfig
    );
    const sourceIds = new Set(sourceMeta.map((s) => s.kpi_item_id));
    const total = sumAutoSumActuals(next.filter((e) => sourceIds.has(e.kpi_item_id)));
    const meta = resolveKpiEntryMeta(entry);
    const ev = evaluateMetricScore({
      actual: total,
      target: parseNum(entry.target),
      metricCategory: meta.metricCategory,
      scoringDirection: meta.scoringDirection,
    });
    next[i] = {
      ...entry,
      actual: String(total),
      pct: ev.pct ?? 0,
      score: ev.score ?? 0,
      is_auto: true,
    };
  }
  return next;
}
interface WeeklyReport {
  id: string;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start: string;
  week_end?: string;
  status: string;
  kpis: KpiEntry[];
  highlights: string;
  lowlights: string;
  root_cause: string;
  action_plan: string;
  eskalasi: string;
  action_items?: ActionItem[];
  submitted_by: string;
  reviewed_by?: string | null;
  review_notes?: string | null;
}
interface Brand { id: string; name: string; }

export default function WeeklyReportPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [user, setUser] = useState<{ role: string; brand_id: string | null; full_name: string } | null>(null);
  const [reports, setReports] = useState<WeeklyReport[]>([]);
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingReport, setEditingReport] = useState<Partial<WeeklyReport> | null>(null);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedWeek, setSelectedWeek] = useState('');
  const [kpiData, setKpiData] = useState<KpiEntry[]>([]);
  const [narasi, setNarasi] = useState({ highlights: '', lowlights: '', root_cause: '', action_plan: '', eskalasi: '' });
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [prevActions, setPrevActions] = useState<ActionItem[]>([]);
  const [prevWeekLabel, setPrevWeekLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reviewModalReport, setReviewModalReport] = useState<WeeklyReport | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'reviewed' | 'needs_revision'>('reviewed');
  const [reviewNotes, setReviewNotes] = useState('');
  const [presentingReport, setPresentingReport] = useState<WeeklyReport | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const currentYear = new Date().getFullYear();
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>(String(currentYear));
  const [listBrandFilter, setListBrandFilter] = useState<string>('');
  const [archivedYears, setArchivedYears] = useState<number[]>([]);
  const baseWeekOptions = getWeekOptions(6);
  const extraWeeks = reports
    .filter((r) => !baseWeekOptions.some((w) => w.week_label === r.week_label))
    .reduce<{ week_label: string; week_start: string; week_end: string }[]>((acc, r) => {
      if (acc.some((w) => w.week_label === r.week_label)) return acc;
      acc.push({
        week_label: r.week_label,
        week_start: r.week_start ? String(r.week_start).substring(0, 10) : '',
        week_end: r.week_end ? String(r.week_end).substring(0, 10) : '',
      });
      return acc;
    }, []);
  const weekOptions = extraWeeks.length ? [...baseWeekOptions, ...extraWeeks] : baseWeekOptions;

  const yearFilterOptions = Array.from(new Set([currentYear + 1, currentYear, currentYear - 1, ...archivedYears])).sort((a, b) => b - a);
  const isArchivedYear = (dateStr?: string) => {
    const m = String(dateStr || '').match(/^(\d{4})/);
    return m ? archivedYears.includes(parseInt(m[1], 10)) : false;
  };
  const viewingArchivedYear = selectedYearFilter !== 'all' && archivedYears.includes(parseInt(selectedYearFilter, 10));

  function applyReports(data: unknown) {
    if (Array.isArray(data)) setReports(data);
  }

  function refreshReports(yearVal = selectedYearFilter, brandVal = listBrandFilter) {
    const params = new URLSearchParams();
    if (user && !['owner', 'admin'].includes(user.role)) {
      if (user.brand_id) params.set('brand_id', user.brand_id);
    } else if (brandVal) {
      params.set('brand_id', brandVal);
    }
    if (yearVal && yearVal !== 'all') params.set('year', yearVal);
    const qs = params.toString() ? `?${params.toString()}` : '';
    fetch(`/api/weekly-reports${qs}`)
      .then((r) => r.json())
      .then(applyReports)
      .catch(() => {});
  }

  function hydrateForm(report: WeeklyReport) {
    setSelectedBrand(report.brand_id);
    setSelectedWeek(report.week_label);
    setKpiData(report.kpis || []);
    setNarasi({
      highlights: report.highlights || '',
      lowlights: report.lowlights || '',
      root_cause: report.root_cause || '',
      action_plan: report.action_plan || '',
      eskalasi: report.eskalasi || '',
    });
    setActionItems(normalizeActionItems(report.action_items));
    setEditingReport(report);
  }

  function showToast(message: string, ms = 3000) {
    setToast(message);
    setTimeout(() => setToast(''), ms);
  }

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => {
      setUser(d.user);
      if (d.user?.brand_id) setSelectedBrand(d.user.brand_id);
    });
    fetch('/api/brands?status=active').then(r => r.json()).then((list) => {
      if (Array.isArray(list)) setBrands(list);
    });
    fetch('/api/admin/year-archive').then(r => r.json()).then((d) => {
      if (Array.isArray(d?.archived_years)) {
        setArchivedYears(d.archived_years.map((x: { year: number }) => x.year));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    const brandFilter = user.brand_id || '';
    if (!brandFilter && !['owner', 'admin'].includes(user.role)) return;
    refreshReports(selectedYearFilter, listBrandFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, selectedYearFilter, listBrandFilter]);

  useEffect(() => {
    if (user && ['owner', 'admin'].includes(user.role) && !selectedBrand && brands.length > 0) {
      setSelectedBrand(brands[0].id);
    }
  }, [user, brands, selectedBrand]);

  useEffect(() => {
    if (view !== 'form' || !selectedBrand || !selectedWeek) return;
    loadPrevActions(selectedBrand, selectedWeek);
    const existing = reports.find((r) => r.brand_id === selectedBrand && r.week_label === selectedWeek);
    if (existing) {
      if (editingReport?.id !== existing.id) hydrateForm(existing);
      return;
    }
    if (editingReport && (editingReport.brand_id !== selectedBrand || editingReport.week_label !== selectedWeek)) {
      setKpiData([]);
      setNarasi({ highlights: '', lowlights: '', root_cause: '', action_plan: '', eskalasi: '' });
      setActionItems([]);
      setEditingReport(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrand, selectedWeek, view, reports]);

  async function loadWeekData() {
    if (!selectedBrand || !selectedWeek) return;
    const weekData = weekOptions.find(w => w.week_label === selectedWeek);
    if (!weekData) return;

    // Load KPI configs
    const [configsRes, targetsRes, standupRes] = await Promise.all([
      fetch(`/api/kpi-monitor/items?brand_id=${selectedBrand}&enabled_only=true`),
      fetch(`/api/kpi-targets?brand_id=${selectedBrand}&week_label=${encodeURIComponent(selectedWeek)}`),
      fetch(`/api/standups?brand_id=${selectedBrand}&date_from=${weekData.week_start}&date_to=${weekData.week_end}&session=sore&status=submitted`),
    ]);
    const configs = await configsRes.json();
    const targets = await targetsRes.json();
    const standups = await standupRes.json();

    type ConfigRow = {
      kpi_item_id: string;
      kpi_name: string;
      kpi_item: {
        unit: string;
        category: string;
        auto_source: string;
        auto_source_role: string | null;
        auto_aggregation: string;
        platform?: string | null;
        higher_is_better?: boolean;
        metricCategory?: string | null;
        scoringDirection?: string | null;
        unitType?: string | null;
        aggregateTargetCode?: string | null;
      };
    };

    const standupRows = (standups as { session: string; user_role: string; standup_date: string; status: string; daily_log: Record<string, unknown> }[]).map((s) => ({
      ...s,
      session: s.session || 'sore',
      status: s.status || 'submitted',
      daily_log: s.daily_log || {},
    }));

    // Auto-aggregate daily_log KPIs via shared aggregateKpi (parseNum + skip empty)
    let entries: KpiEntry[] = (configs as ConfigRow[]).map((c) => {
      const target = targets.find((t: { kpi_item_id: string; target_value: number }) => t.kpi_item_id === c.kpi_item_id);
      let actual = '';
      let isAuto = false;

      if (c.kpi_item.category === 'auto_daily_log') {
        const val = aggregateKpi(
          standupRows,
          { ...c.kpi_item, auto_source: c.kpi_item.auto_source || `custom_${c.kpi_item_id}` },
          weekData.week_start,
          weekData.week_end
        );
        if (val !== null) {
          actual = String(val);
          isAuto = true;
        }
      }

      const metricCategory = resolveMetricCategory(c.kpi_item.metricCategory, c.kpi_name);
      const higherIsBetter = c.kpi_item.higher_is_better !== false && c.kpi_item.scoringDirection !== 'LOWER_IS_BETTER';
      const scoringDirection = resolveScoringDirection(c.kpi_item.scoringDirection, higherIsBetter, metricCategory);
      const unitType = resolveUnitType(c.kpi_item.unit, c.kpi_item.unitType, c.kpi_name);
      const targetVal = target ? target.target_value : 0;
      const evalRes = evaluateMetricScore({
        actual: actual === '' ? null : parseNum(actual),
        target: targetVal,
        metricCategory,
        scoringDirection,
      });

      return {
        kpi_item_id: c.kpi_item_id,
        kpi_name: c.kpi_name,
        unit: c.kpi_item.unit,
        category: c.kpi_item.category,
        target: target ? String(target.target_value) : '',
        actual,
        pct: evalRes.pct ?? 0,
        score: evalRes.score ?? 0,
        notes: '',
        is_auto: isAuto,
        is_overridden: false,
        higher_is_better: higherIsBetter,
        auto_source_role: c.kpi_item.auto_source_role,
        auto_sum_platform: c.kpi_item.platform ?? null,
        metricCategory,
        scoringDirection,
        unitType,
        aggregateTargetCode: c.kpi_item.aggregateTargetCode ?? null,
      };
    });

    entries = recalculateAutoSumRows(entries);

    const existingKpis: KpiEntry[] = (editingReport?.brand_id === selectedBrand && editingReport?.week_label === selectedWeek
      ? editingReport.kpis
      : reports.find((r) => r.brand_id === selectedBrand && r.week_label === selectedWeek)?.kpis) || [];
    const existingById = new Map(existingKpis.map((k) => [k.kpi_item_id, k]));
    if (existingById.size > 0) {
      for (let i = 0; i < entries.length; i++) {
        const prev = existingById.get(entries[i].kpi_item_id);
        if (!prev) continue;
        if (prev.is_overridden) {
          const updatedEntry = { ...entries[i], notes: prev.notes || '', actual: prev.actual, is_overridden: true };
          const { evaluation } = evaluateKpiEntry(updatedEntry);
          entries[i] = {
            ...updatedEntry,
            pct: evaluation.pct ?? 0,
            score: evaluation.score ?? 0,
          };
        } else {
          entries[i] = {
            ...entries[i],
            notes: prev.notes || '',
          };
        }
      }
      entries = recalculateAutoSumRows(entries);
    }

    setKpiData(entries);
    await loadPrevActions(selectedBrand, selectedWeek);
  }

  async function loadPrevActions(brandId: string, weekLabel: string) {
    const idx = weekOptions.findIndex((w) => w.week_label === weekLabel);
    const prev = idx >= 0 ? weekOptions[idx + 1] : null;
    if (!prev || !brandId) {
      setPrevActions([]);
      setPrevWeekLabel('');
      return;
    }
    setPrevWeekLabel(prev.week_label);
    try {
      const res = await fetch(`/api/weekly-reports?brand_id=${brandId}&week_label=${encodeURIComponent(prev.week_label)}`);
      const list = await res.json();
      const prevReport = Array.isArray(list) ? list[0] : null;
      setPrevActions(normalizeActionItems(prevReport?.action_items));
    } catch {
      setPrevActions([]);
    }
  }

  function openCreate() {
    const defaultWeek = weekOptions[0];
    const brandId = selectedBrand || user?.brand_id || brands[0]?.id || '';
    if (brandId) setSelectedBrand(brandId);
    setSelectedWeek(defaultWeek?.week_label || '');
    const existing = reports.find((r) => r.brand_id === brandId && r.week_label === defaultWeek?.week_label);
    if (existing) {
      hydrateForm(existing);
    } else {
      setKpiData([]);
      setNarasi({ highlights: '', lowlights: '', root_cause: '', action_plan: '', eskalasi: '' });
      setActionItems([]);
      setEditingReport(null);
    }
    setPrevActions([]);
    setPrevWeekLabel('');
    setView('form');
    if (brandId && defaultWeek) loadPrevActions(brandId, defaultWeek.week_label);
  }

  function openEdit(report: WeeklyReport) {
    hydrateForm(report);
    setView('form');
    loadPrevActions(report.brand_id, report.week_label);
  }

  async function handleDelete(id: string) {
    if (!confirm('Yakin hapus Weekly Report ini? Aksi tidak bisa dibatalkan.')) return;
    setDeletingId(id);
    const res = await fetch(`/api/weekly-reports?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('✅ Weekly Report berhasil dihapus');
      refreshReports();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(`❌ ${d.error || 'Gagal menghapus'}`, 4000);
    }
    setDeletingId(null);
  }

  async function handleSave(status: 'draft' | 'submitted') {
    if (!selectedBrand || !selectedWeek) {
      showToast('❌ Pilih brand dan minggu dulu', 4000);
      return;
    }
    const weekData = weekOptions.find(w => w.week_label === selectedWeek);
    if (!weekData?.week_start || !weekData?.week_end) {
      showToast('❌ Periode minggu tidak valid. Pilih ulang minggunya.', 4000);
      return;
    }
    const existing = reports.find((r) => r.brand_id === selectedBrand && r.week_label === selectedWeek);
    if (existing && ['submitted', 'reviewed'].includes(existing.status) && status === 'draft') {
      showToast('❌ Laporan ini sudah disubmit. Gunakan Submit untuk update, bukan Simpan Draft.', 5000);
      return;
    }
    if (existing?.status === 'reviewed' && user?.role === 'brand_manager') {
      showToast('❌ Laporan sudah di-review. Hubungi owner/admin untuk mengubah.', 5000);
      return;
    }
    if (status === 'submitted' && kpiData.length === 0) {
      showToast('❌ Load data KPI dulu sebelum submit', 4000);
      return;
    }
    if (status === 'submitted') {
      const behind = kpiData.filter((k) => {
        const { evaluation } = evaluateKpiEntry(k);
        return evaluation.kind === 'scored' && (evaluation.score ?? 0) < 70;
      });
      if (behind.length > 0) {
        if (!narasi.root_cause.trim()) {
          showToast(`❌ ${behind.length} KPI di bawah 70% — isi Root Cause`, 4000);
          return;
        }
        if (!actionItems.some((a) => a.title.trim() && a.owner.trim())) {
          showToast('❌ Minimal 1 Action Item (judul + PIC) karena ada KPI behind', 4000);
          return;
        }
      }
    }
    setSaving(true);
    const brand = brands.find(b => b.id === selectedBrand);

    const payload = {
      brand_id: selectedBrand,
      brand_name: brand?.name || existing?.brand_name || '',
      week_label: selectedWeek,
      week_start: weekData.week_start,
      week_end: weekData.week_end,
      kpis: kpiData,
      action_items: actionItems,
      ...narasi,
      status,
    };

    try {
      const res = await fetch('/api/weekly-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const saved = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(status === 'submitted' ? '✅ Weekly Report disubmit! Angka Monitor jadi Frozen.' : '💾 Draft tersimpan');
        if (saved?.id) {
          setEditingReport(saved);
          setReports((prev) => {
            const idx = prev.findIndex((r) => r.id === saved.id || (r.brand_id === saved.brand_id && r.week_label === saved.week_label));
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = saved;
              return next;
            }
            return [saved, ...prev];
          });
        }
        refreshReports();
        if (status === 'submitted') setView('list');
      } else {
        showToast(`❌ ${saved.error || 'Gagal menyimpan'}`, 4000);
      }
    } catch {
      showToast('❌ Gagal menyimpan. Cek koneksi lalu coba lagi.', 4000);
    } finally {
      setSaving(false);
    }
  }

  async function handleReview(id: string, next: 'reviewed' | 'submitted' | 'needs_revision', notes?: string) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: next, ...(notes !== undefined ? { review_notes: notes } : {}) }),
    });
    if (res.ok) {
      showToast(
        next === 'reviewed'
          ? '✅ Ditandai reviewed'
          : next === 'needs_revision'
            ? '↩️ Dikembalikan untuk revisi BM'
            : '↩️ Status dikembalikan ke submitted'
      );
      setReviewModalReport(null);
      setReviewNotes('');
      refreshReports();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(`❌ ${d.error || 'Gagal review'}`, 4000);
    }
  }

  function openReviewModal(r: WeeklyReport) {
    setReviewModalReport(r);
    setReviewDecision('reviewed');
    setReviewNotes(r.review_notes || '');
  }

  async function handleQuickPptx(r: WeeklyReport) {
    setExportingId(r.id);
    try {
      await exportWeeklyPptx(r);
      showToast('✅ File PowerPoint WRM (.pptx) berhasil diunduh');
    } catch {
      showToast('❌ Gagal membuat file PPTX', 4000);
    } finally {
      setExportingId(null);
    }
  }

  async function handleLiveAddMeetingAction(reportId: string, item: LiveMeetingActionInput) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, add_action_item: item }),
    });
    if (res.ok) {
      const updated: WeeklyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setActionItems(normalizeActionItems(updated.action_items));
      }
      showToast('✅ Keputusan meeting ditambahkan ke Deck & Action Tracker');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(`❌ ${err.error || 'Gagal menambahkan action'}`, 4000);
    }
  }

  async function handleLiveToggleActionStatus(reportId: string, actionId: string, status: ActionItemStatus) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, update_action_status: { action_id: actionId, status } }),
    });
    if (res.ok) {
      const updated: WeeklyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setActionItems(normalizeActionItems(updated.action_items));
      }
      showToast(`✅ Status action diubah ke ${status}`);
    }
  }

  const STATUS_CLASS: Record<string, string> = {
    draft: 'status-behind',
    submitted: 'status-on-track',
    reviewed: 'status-achieved',
    needs_revision: 'status-at-risk',
  };

  if (view === 'form') {
    const brandOptions = user && !['owner', 'admin'].includes(user.role) && user.brand_id
      ? brands.filter(b => b.id === user.brand_id)
      : brands;
    const behindKpis = kpiData.filter((k) => {
      const { evaluation } = evaluateKpiEntry(k);
      return evaluation.kind === 'scored' && (evaluation.score ?? 0) < 70;
    });

    return (
      <div style={{ maxWidth: 900 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-ghost btn-sm no-print" onClick={() => setView('list')}>← Kembali</button>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>{editingReport ? 'Edit' : 'Buat'} Weekly Report</h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
            {editingReport?.id && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const full = reports.find((x) => x.id === editingReport.id);
                  if (full) setPresentingReport(full);
                }}
              >
                <Presentation className="w-3.5 h-3.5" />
                Mode Presentasi (PPT)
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

        {/* Step 1: Brand & Week */}
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 1: Pilih Brand & Minggu</h3>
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
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Minggu</label>
              <SearchableSelect
                options={weekOptions.map(w => ({ value: w.week_label, label: w.week_label }))}
                value={selectedWeek}
                onChange={setSelectedWeek}
                placeholder="Pilih minggu..."
                searchPlaceholder="Cari minggu..."
              />
            </div>
          </div>
          <button className="btn btn-secondary" onClick={loadWeekData}>🔄 Load Data Otomatis</button>
          {editingReport && (
            <div style={{ marginTop: 12, fontSize: 12, color: editingReport.status === 'draft' ? 'var(--text-muted)' : '#F59E0B' }}>
              {editingReport.status === 'draft'
                ? 'Draft minggu ini sudah ada — lanjutkan dari data tersimpan.'
                : `Laporan minggu ini sudah ${editingReport.status}. Simpan Draft tidak akan menimpa. Gunakan Submit untuk update.`}
            </div>
          )}
        </div>

        {/* Step 2: KPI Table */}
        {kpiData.length > 0 && (
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 2: Tabel KPI</h3>
            <div className="overflow-x-auto">
              <table className="table" style={{ width: '100%', minWidth: 720 }}>
                <thead>
                  <tr>
                    <th style={{ width: '22%' }}>KPI</th>
                    <th style={{ width: '16%' }}>Target</th>
                    <th style={{ width: '22%' }}>Aktual</th>
                    <th style={{ width: '16%' }}>Pencapaian</th>
                    <th style={{ width: '24%' }}>Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {kpiData.map((kpi, i) => {
                    const { meta, evaluation } = evaluateKpiEntry(kpi);
                    const targetVal = parseNum(kpi.target);
                    const isDecimalRating = /rating/i.test(kpi.kpi_name);
                    return (
                      <tr key={kpi.kpi_item_id}>
                        <td style={{ wordBreak: 'break-word' }}>
                          <div style={{ fontWeight: 500 }}>{kpi.kpi_name}</div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                              {meta.metricCategory === 'INFO_ONLY'
                                ? 'Info'
                                : meta.metricCategory === 'DAILY_ACTIVITY'
                                  ? 'Activity'
                                  : meta.metricCategory === 'OKR'
                                    ? 'OKR'
                                    : meta.metricCategory === 'PROJECT'
                                      ? 'Project'
                                      : 'KPI Utama'}
                            </span>
                            {meta.scoringDirection === 'LOWER_IS_BETTER' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                                ↓ Lower Better
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                          {targetVal > 0
                            ? formatMetricValue(targetVal, meta.unitType, kpi.kpi_name)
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
                              value={kpi.actual}
                              style={{ width: '100%', minWidth: 100 }}
                              readOnly={kpi.category === 'auto_sum'}
                              onValueChange={(stored) => {
                                if (kpi.category === 'auto_sum') return;
                                let newKpis = [...kpiData];
                                const updatedRow: KpiEntry = {
                                  ...kpi,
                                  actual: stored,
                                  is_overridden: kpi.is_auto,
                                };
                                const { evaluation: rowEval } = evaluateKpiEntry(updatedRow);
                                newKpis[i] = {
                                  ...updatedRow,
                                  pct: rowEval.pct ?? 0,
                                  score: rowEval.score ?? 0,
                                };
                                newKpis = recalculateAutoSumRows(newKpis);
                                setKpiData(newKpis);
                              }}
                            />
                            {meta.unitType === 'PERCENT' && (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>%</span>
                            )}
                            {meta.unitType === 'DECIMAL' && !isDecimalRating && (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>x</span>
                            )}
                            {kpi.is_auto && !kpi.is_overridden && <span style={{ fontSize: 10, color: 'var(--blue)', flexShrink: 0 }}>🔄Auto</span>}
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className={`badge ${badgeClassForStatus(evaluation.status)}`}>
                                {evaluation.pct}%
                                {meta.scoringDirection === 'LOWER_IS_BETTER'
                                  ? ` · ${evaluation.status === 'achieved' ? 'Aman' : 'Over'}`
                                  : ''}
                              </span>
                            </div>
                          )}
                        </td>
                        <td>
                          <input className="input" type="text" placeholder="Catatan..." value={kpi.notes}
                            style={{ width: '100%', minWidth: 120 }}
                            onChange={e => { const n = [...kpiData]; n[i] = { ...kpi, notes: e.target.value }; setKpiData(n); }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {behindKpis.length > 0 && (
              <div className="mt-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 text-xs">
                <strong>⚠️ {behindKpis.length} KPI di bawah 70%:</strong>{' '}
                {behindKpis.map((k) => k.kpi_name).join(', ')}. Wajib mengisi <strong>Root Cause</strong> dan minimal <strong>1 Action Item</strong> (judul + PIC) sebelum submit.
              </div>
            )}
          </div>
        )}

        {/* Step 3: Action minggu lalu (check-in) */}
        {prevActions.length > 0 && (
          <div className="card" style={{ marginBottom: 20, borderColor: 'rgba(245,158,11,0.35)' }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: '#F59E0B', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 8 }}>Step 3: Action Minggu Lalu</h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>Cek dulu komitmen dari {prevWeekLabel} sebelum bikin action baru.</p>
            <div style={{ display: 'grid', gap: 8 }}>
              {prevActions.map((a) => (
                <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', background: 'var(--bg-surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <span className={`badge ${a.status === 'done' ? 'status-achieved' : a.status === 'blocked' ? 'status-behind' : 'status-at-risk'}`}>{a.status}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500, fontSize: 13 }}>{a.title || '—'}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>PIC: {a.owner || '—'} · Due: {a.due_date || '—'}{a.kpi_name ? ` · ${a.kpi_name}` : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Action items minggu ini */}
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px' }}>Step 4: Action Items Minggu Depan (Usulan Tim &amp; Keputusan Meeting)</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'team_proposal' })])}>+ Usulan Tim</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'meeting_decision' })])}>+ Keputusan Meeting</button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>BM isi Usulan Tim dulu sebelum rapat (wajib jika KPI &lt; 70%). Tambahan saat rapat bisa ditandai Keputusan Meeting — atau ditambahkan live dari layar Presentasi PPT.</p>
          {actionItems.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: 12 }}>Belum ada action item.</div>
          ) : (
            <div className="overflow-x-auto">
              <div style={{ minWidth: 680 }}>
                {actionItems.map((item, i) => (
                  <div key={item.id} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr auto', gap: 8, marginBottom: 8 }}>
                    <input className="input" placeholder="Apa yang dikerjakan?" value={item.title} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, title: e.target.value }; setActionItems(n);
                    }} />
                    <input className="input" placeholder="PIC" value={item.owner} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, owner: e.target.value }; setActionItems(n);
                    }} />
                    <input className="input" type="date" value={item.due_date} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, due_date: e.target.value }; setActionItems(n);
                    }} />
                    <select className="input" value={item.source || 'team_proposal'} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, source: e.target.value as ActionItemSource }; setActionItems(n);
                    }}>
                      <option value="team_proposal">Usulan Tim</option>
                      <option value="meeting_decision">Keputusan Meeting</option>
                    </select>
                    <select className="input" value={item.status} onChange={(e) => {
                      const n = [...actionItems]; n[i] = { ...item, status: e.target.value as ActionItem['status'] }; setActionItems(n);
                    }}>
                      <option value="open">open</option>
                      <option value="done">done</option>
                      <option value="blocked">blocked</option>
                    </select>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#EF4444' }} onClick={() => setActionItems((p) => p.filter((_, j) => j !== i))}>✕</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Step 5: Narasi (Structured Bullet & Numbering for PPT) */}
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 5: Narasi (Format Poin / Bullet untuk Slide PPT)</h3>
          <div style={{ display: 'grid', gap: 18 }}>
            {[
              { key: 'highlights', label: '✨ Highlights — Pencapaian Terbaik Minggu Ini', defaultStyle: 'bullet' as const },
              { key: 'lowlights', label: '⚠️ Lowlights — Masalah / Kekurangan', defaultStyle: 'bullet' as const },
              { key: 'root_cause', label: '🔍 Root Cause — Wajib jika ada KPI score < 70%', defaultStyle: 'numbered' as const },
              { key: 'action_plan', label: '📋 Action Plan (ringkasan poin, opsional)', defaultStyle: 'numbered' as const },
              { key: 'eskalasi', label: '🚨 Eskalasi ke Owner (opsional)', defaultStyle: 'bullet' as const },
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

        {/* Actions */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button
            className="btn btn-secondary"
            onClick={() => handleSave('draft')}
            disabled={saving || ['submitted', 'reviewed'].includes(editingReport?.status || '')}
          >
            💾 Simpan Draft
          </button>
          <button className="btn btn-primary" onClick={() => handleSave('submitted')} disabled={saving}>
            {editingReport && ['submitted', 'reviewed'].includes(editingReport.status || '') ? '✅ Update Weekly Report' : '✅ Submit Weekly Report'}
          </button>
        </div>

        {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
        {presentingReport && (
          <ReportDeckModal
            mode="weekly"
            report={presentingReport}
            canReview={Boolean(user && ['owner', 'admin'].includes(user.role) && presentingReport.status !== 'draft')}
            onClose={() => setPresentingReport(null)}
            onEdit={() => {
              const target = presentingReport;
              setPresentingReport(null);
              openEdit(target);
            }}
            onReview={() => {
              const target = presentingReport;
              setPresentingReport(null);
              openReviewModal(target);
            }}
            onAddMeetingAction={(item) => handleLiveAddMeetingAction(presentingReport.id, item)}
            onToggleActionStatus={(actionId, status) => handleLiveToggleActionStatus(presentingReport.id, actionId, status)}
          />
        )}
      </div>
    );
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Weekly Report</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Filter per tahun agar daftar laporan tetap bersih &amp; data tahun sebelumnya tersimpan sebagai arsip
          </p>
        </div>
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
          <button className="btn btn-primary" onClick={openCreate}>+ Buat Weekly Report</button>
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
            <tr><th>Minggu</th><th>Brand</th><th>Status</th><th>Disubmit Oleh</th><th>Aksi</th></tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>Belum ada weekly report untuk filter ini</td></tr>
            ) : reports.map(r => {
              const locked = isArchivedYear(r.week_start);
              return (
              <tr key={r.id}>
                <td style={{ fontWeight: 500 }}>{r.week_label}</td>
                <td>{r.brand_name}</td>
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
                <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{r.submitted_by || '—'}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => setPresentingReport(r)}
                      title="Buka tampilan Slide Presentasi 16:9 ala PowerPoint"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      Presentasi
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleQuickPptx(r)}
                      disabled={exportingId === r.id}
                      title="Download file PowerPoint (.pptx)"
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
                    {!locked && user && (['owner', 'admin'].includes(user.role) || r.status === 'draft') && (
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ color: '#EF4444' }}
                        onClick={() => handleDelete(r.id)}
                        disabled={deletingId === r.id}
                      >
                        🗑 Hapus
                      </button>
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
      {reviewModalReport && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, width: '100%', maxWidth: 480 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Review Weekly Report</h2>
              <button onClick={() => setReviewModalReport(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 18 }}>✕</button>
            </div>
            <div style={{ padding: 20, display: 'grid', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <b>{reviewModalReport.brand_name}</b> · {reviewModalReport.week_label}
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
                  placeholder="Tulis feedback, keputusan budget, atau hal yang perlu direvisi BM..."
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
        const deckLocked = isArchivedYear(presentingReport.week_start);
        return (
        <ReportDeckModal
          mode="weekly"
          report={presentingReport}
          canReview={!deckLocked && Boolean(user && ['owner', 'admin'].includes(user.role) && presentingReport.status !== 'draft')}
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
        />
        );
      })()}
      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
    </div>
  );
}
