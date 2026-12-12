'use client';

import { useState, useEffect } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Paperclip,
  Plus,
  Presentation,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import BulletPointsInput from '@/components/reports/BulletPointsInput';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import SearchableSelect from '@/components/ui/SearchableSelect';
import ReportDeckModal, { type LiveMeetingActionInput } from '@/components/reports/ReportDeckModal';
import { exportWeeklyPptx, type WeeklyDeckReport } from '@/lib/exportPptx';
import { createDemoWeeklyReport, DEMO_WEEKLY_DECK_CONTEXT } from '@/lib/demoDeckData';
import type { AiAnalysisResult } from '@/lib/aiCopilotShared';
import {
  CARRY_OVER_DISPOSITION_OPTIONS,
  ROLE_CLASS,
  ROLE_LABELS,
  getWeekOptions,
  parseNum,
  hasNumericValue,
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
  isActionItemCarryOver,
  isStaffRole,
  normalizeActionItems,
  normalizeDivisionContributions,
  normalizeRootCauseItems,
  serializeNarrativePoints,
  validateActionItemTransition,
  type ActionItem,
  type ActionItemSource,
  type ActionItemStatus,
  type CarryOverDisposition,
  type DivisionContribution,
  type RootCauseItem,
  type RootCauseTag,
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

interface AuthUser {
  id?: string;
  role: string;
  brand_id: string | null;
  full_name: string;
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

function formatRootCauseNarrative(items: RootCauseItem[]): string {
  const cleaned = items.filter((rc) => rc.text.trim());
  if (cleaned.length === 0) return '';
  return serializeNarrativePoints(
    cleaned.map((rc) => `[#${rc.tag}${rc.kpi_name ? ` · ${rc.kpi_name}` : ''}] ${rc.text.trim()}`),
    'numbered'
  );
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
  root_cause_items?: RootCauseItem[];
  division_contributions?: DivisionContribution[];
  action_plan: string;
  eskalasi: string;
  action_items?: ActionItem[];
  submitted_by: string;
  reviewed_by?: string | null;
  review_notes?: string | null;
  meeting_notes?: string | null;
  ai_analysis?: AiAnalysisResult | null;
}

interface Brand {
  id: string;
  name: string;
}

const ROOT_CAUSE_TAG_OPTIONS = [
  { value: 'Analisis', label: '#Analisis (Fakta Data)', badge: 'FAKTA' },
  { value: 'Dugaan', label: '#Dugaan (Hipotesis)', badge: 'HIPOTESIS' },
];

const ACTION_SOURCE_OPTIONS = [
  { value: 'team_proposal', label: 'Usulan Tim' },
  { value: 'meeting_decision', label: 'Keputusan Meeting' },
];

const ACTION_STATUS_OPTIONS = [
  { value: 'open', label: 'open' },
  { value: 'done', label: 'done' },
  { value: 'blocked', label: 'blocked' },
];

const CARRY_OVER_OPTIONS = CARRY_OVER_DISPOSITION_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
}));

export default function WeeklyReportPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [reports, setReports] = useState<WeeklyReport[]>([]);
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingReport, setEditingReport] = useState<Partial<WeeklyReport> | null>(null);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedWeek, setSelectedWeek] = useState('');
  const [kpiData, setKpiData] = useState<KpiEntry[]>([]);
  const [narasi, setNarasi] = useState({ highlights: '', lowlights: '', root_cause: '', action_plan: '', eskalasi: '' });
  const [meetingNotes, setMeetingNotes] = useState('');
  const [rootCauseItems, setRootCauseItems] = useState<RootCauseItem[]>([]);
  const [divisionContributions, setDivisionContributions] = useState<DivisionContribution[]>([]);
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [savedActionIds, setSavedActionIds] = useState<Set<string>>(new Set());

  // Step 3: previous week's actions inline review
  const [prevReportId, setPrevReportId] = useState('');
  const [prevActions, setPrevActions] = useState<ActionItem[]>([]);
  const [prevWeekLabel, setPrevWeekLabel] = useState('');
  const [savingPrevActionId, setSavingPrevActionId] = useState<string | null>(null);

  // Staff H-1 Collaborative WRM states
  const [staffRootCauses, setStaffRootCauses] = useState<RootCauseItem[]>([]);
  const [staffProposedActions, setStaffProposedActions] = useState<ActionItem[]>([]);
  const [savingCollab, setSavingCollab] = useState(false);

  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [approvingActionId, setApprovingActionId] = useState<string | null>(null);
  const [refreshingContrib, setRefreshingContrib] = useState(false);

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reviewModalReport, setReviewModalReport] = useState<WeeklyReport | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'reviewed' | 'needs_revision'>('reviewed');
  const [reviewNotes, setReviewNotes] = useState('');
  const [presentingReport, setPresentingReport] = useState<WeeklyReport | null>(null);
  const [demoDeckReport, setDemoDeckReport] = useState<WeeklyDeckReport | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const currentYear = new Date().getFullYear();
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>(String(currentYear));
  const [listBrandFilter, setListBrandFilter] = useState<string>('');
  const [archivedYears, setArchivedYears] = useState<number[]>([]);

  const isManager = Boolean(user && ['owner', 'admin', 'brand_manager'].includes(user.role));
  const isOwnerOrAdmin = Boolean(user && ['owner', 'admin'].includes(user.role));
  const isStaff = isStaffRole(user?.role);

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

  const yearFilterOptions = Array.from(new Set([currentYear + 1, currentYear, currentYear - 1, ...archivedYears])).sort(
    (a, b) => b - a
  );
  const isArchivedYear = (dateStr?: string) => {
    const m = String(dateStr || '').match(/^(\d{4})/);
    return m ? archivedYears.includes(parseInt(m[1], 10)) : false;
  };
  const viewingArchivedYear = selectedYearFilter !== 'all' && archivedYears.includes(parseInt(selectedYearFilter, 10));

  function showToast(message: string, ms = 3500) {
    setToast(message);
    window.setTimeout(() => setToast(''), ms);
  }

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

  function hydrateStaffFields(report: Partial<WeeklyReport> | null, currentUser: AuthUser | null) {
    if (!currentUser || !isStaffRole(currentUser.role)) return;
    if (!report) {
      setStaffRootCauses([]);
      setStaffProposedActions([]);
      return;
    }
    const contribs = normalizeDivisionContributions(report.division_contributions);
    const myContrib = contribs.find(
      (c) => (currentUser.id && c.user_id === currentUser.id) || c.role === currentUser.role
    );
    const fallbackRootCauses = normalizeRootCauseItems(report.root_cause_items).filter(
      (rc) => rc.role === currentUser.role
    );
    setStaffRootCauses(myContrib ? myContrib.root_causes : fallbackRootCauses);

    const allActions = normalizeActionItems(report.action_items);
    const myActions = allActions.filter(
      (a) =>
        a.owner_role === currentUser.role ||
        (!a.owner_role && currentUser.full_name && a.owner.toLowerCase() === currentUser.full_name.toLowerCase())
    );
    setStaffProposedActions(myActions);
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
    setMeetingNotes(report.meeting_notes || '');
    const normActions = normalizeActionItems(report.action_items);
    setActionItems(normActions);
    setSavedActionIds(new Set(normActions.map((a) => a.id)));
    setRootCauseItems(normalizeRootCauseItems(report.root_cause_items));
    setDivisionContributions(normalizeDivisionContributions(report.division_contributions));
    setEditingReport(report);
    hydrateStaffFields(report, user);
  }

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user);
        if (d.user?.brand_id) setSelectedBrand(d.user.brand_id);
      })
      .catch(() => {});
    fetch('/api/brands?status=active')
      .then((r) => r.json())
      .then((list) => {
        if (Array.isArray(list)) setBrands(list);
      })
      .catch(() => {});
    fetch('/api/admin/year-archive')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.archived_years)) {
          setArchivedYears(d.archived_years.map((x: { year: number }) => x.year));
        }
      })
      .catch(() => {});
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
      if (isStaff && (!existing.kpis || existing.kpis.length === 0)) {
        loadWeekData(selectedBrand, selectedWeek);
      }
      return;
    }
    if (editingReport && (editingReport.brand_id !== selectedBrand || editingReport.week_label !== selectedWeek)) {
      setKpiData([]);
      setNarasi({ highlights: '', lowlights: '', root_cause: '', action_plan: '', eskalasi: '' });
      setMeetingNotes('');
      setActionItems([]);
      setSavedActionIds(new Set());
      setRootCauseItems([]);
      setDivisionContributions([]);
      setStaffRootCauses([]);
      setStaffProposedActions([]);
      setEditingReport(null);
    }
    if (isStaff) {
      loadWeekData(selectedBrand, selectedWeek);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrand, selectedWeek, view, reports]);

  async function loadWeekData(brandOverride?: string, weekOverride?: string) {
    const targetBrand = brandOverride || selectedBrand;
    const targetWeek = weekOverride || selectedWeek;
    if (!targetBrand || !targetWeek) return;
    const weekData = weekOptions.find((w) => w.week_label === targetWeek);
    if (!weekData) return;

    const [configsRes, targetsRes, standupRes] = await Promise.all([
      fetch(`/api/kpi-monitor/items?brand_id=${targetBrand}&enabled_only=true`),
      fetch(`/api/kpi-targets?brand_id=${targetBrand}&week_label=${encodeURIComponent(targetWeek)}`),
      fetch(
        `/api/standups?brand_id=${targetBrand}&date_from=${weekData.week_start}&date_to=${weekData.week_end}&session=sore&status=submitted`
      ),
    ]);
    const configsRaw = configsRes.ok ? await configsRes.json().catch(() => []) : [];
    const targetsRaw = targetsRes.ok ? await targetsRes.json().catch(() => []) : [];
    const standupsRaw = standupRes.ok ? await standupRes.json().catch(() => []) : [];

    const configs = Array.isArray(configsRaw) ? configsRaw : [];
    const targets = Array.isArray(targetsRaw) ? targetsRaw : [];
    const standups = Array.isArray(standupsRaw) ? standupsRaw : [];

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

    const standupRows = (
      standups as { session: string; user_role: string; standup_date: string; status: string; daily_log: Record<string, unknown> }[]
    ).map((s) => ({
      ...s,
      session: s.session || 'sore',
      status: s.status || 'submitted',
      daily_log: s.daily_log || {},
    }));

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

    const existingKpis: KpiEntry[] =
      (editingReport?.brand_id === targetBrand && editingReport?.week_label === targetWeek
        ? editingReport.kpis
        : reports.find((r) => r.brand_id === targetBrand && r.week_label === targetWeek)?.kpis) || [];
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
            target: entries[i].target || prev.target || '',
            notes: prev.notes || '',
          };
        }
      }
      entries = recalculateAutoSumRows(entries);
    }

    setKpiData(entries);
    await loadPrevActions(targetBrand, targetWeek);
  }

  async function loadPrevActions(brandId: string, weekLabel: string) {
    const idx = weekOptions.findIndex((w) => w.week_label === weekLabel);
    const prev = idx >= 0 ? weekOptions[idx + 1] : null;
    if (!prev || !brandId) {
      setPrevReportId('');
      setPrevActions([]);
      setPrevWeekLabel('');
      return;
    }
    setPrevWeekLabel(prev.week_label);
    try {
      const res = await fetch(`/api/weekly-reports?brand_id=${brandId}&week_label=${encodeURIComponent(prev.week_label)}`);
      const list = await res.json();
      const prevReport = Array.isArray(list) ? list[0] : null;
      setPrevReportId(prevReport?.id || '');
      setPrevActions(normalizeActionItems(prevReport?.action_items));
    } catch {
      setPrevReportId('');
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
      setMeetingNotes('');
      setActionItems([]);
      setSavedActionIds(new Set());
      setRootCauseItems([]);
      setDivisionContributions([]);
      setStaffRootCauses([]);
      setStaffProposedActions([]);
      setEditingReport(null);
    }
    setPrevReportId('');
    setPrevActions([]);
    setPrevWeekLabel('');
    setView('form');
    if (brandId && defaultWeek) {
      loadPrevActions(brandId, defaultWeek.week_label);
      if (!existing && isStaff) {
        loadWeekData(brandId, defaultWeek.week_label);
      }
    }
  }

  function openEdit(report: WeeklyReport) {
    hydrateForm(report);
    setView('form');
    loadPrevActions(report.brand_id, report.week_label);
    if (isStaff && (!report.kpis || report.kpis.length === 0)) {
      loadWeekData(report.brand_id, report.week_label);
    }
  }

  async function handleRefreshContributions() {
    if (!selectedBrand || !selectedWeek) return;
    setRefreshingContrib(true);
    try {
      const res = await fetch(
        `/api/weekly-reports?brand_id=${selectedBrand}&week_label=${encodeURIComponent(selectedWeek)}`
      );
      const list = await res.json().catch(() => []);
      const fresh: WeeklyReport | undefined = Array.isArray(list) ? list[0] : undefined;
      if (fresh) {
        setDivisionContributions(normalizeDivisionContributions(fresh.division_contributions));
        const freshActions = normalizeActionItems(fresh.action_items);
        setActionItems(freshActions);
        setSavedActionIds(new Set(freshActions.map((a) => a.id)));
        const freshRc = normalizeRootCauseItems(fresh.root_cause_items);
        if (freshRc.length > 0 && rootCauseItems.length === 0) {
          setRootCauseItems(freshRc);
        }
        setEditingReport(fresh);
        setReports((prev) => prev.map((r) => (r.id === fresh.id ? fresh : r)));
        showToast('✅ Kontribusi tim terbaru berhasil dimuat');
      } else {
        showToast('ℹ️ Belum ada draft WRM untuk periode ini');
      }
    } catch {
      showToast('❌ Gagal refresh kontribusi tim');
    } finally {
      setRefreshingContrib(false);
    }
  }

  async function handleSaveCollaborative() {
    if (!selectedBrand || !selectedWeek) {
      showToast('❌ Pilih brand dan minggu dulu', 4000);
      return;
    }
    const weekData = weekOptions.find((w) => w.week_label === selectedWeek);
    if (!weekData?.week_start || !weekData?.week_end) {
      showToast('❌ Periode minggu tidak valid. Pilih ulang minggunya.', 4000);
      return;
    }

    const cleanRootCauses = staffRootCauses
      .filter((rc) => rc.text.trim())
      .map((rc) => ({
        ...rc,
        text: rc.text.trim(),
        tag: (rc.tag === 'Dugaan' ? 'Dugaan' : 'Analisis') as RootCauseTag,
      }));

    for (const rc of cleanRootCauses) {
      if (rc.tag !== 'Analisis' && rc.tag !== 'Dugaan') {
        showToast('❌ Setiap poin Root Cause wajib memilih tag #Analisis atau #Dugaan', 4000);
        return;
      }
    }

    const cleanProposedActions = staffProposedActions
      .filter((a) => a.title.trim())
      .map((a) => ({
        ...a,
        title: a.title.trim(),
        owner: a.owner.trim() || user?.full_name || '',
        due_date: a.initial_due_date || a.due_date || '',
        initial_due_date: a.initial_due_date || a.due_date || '',
        source: 'team_proposal' as const,
        owner_role: user?.role || '',
      }));

    if (cleanRootCauses.length === 0 && cleanProposedActions.length === 0) {
      showToast('❌ Isi minimal 1 Root Cause atau 1 Usulan Action Plan sebelum menyimpan', 4000);
      return;
    }

    setSavingCollab(true);
    const brand = brands.find((b) => b.id === selectedBrand);
    try {
      const res = await fetch('/api/weekly-reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_id: selectedBrand,
          brand_name: brand?.name || editingReport?.brand_name || '',
          week_label: selectedWeek,
          week_start: weekData.week_start,
          week_end: weekData.week_end,
          collaborative_update: {
            root_causes: cleanRootCauses,
            proposed_actions: cleanProposedActions,
          },
        }),
      });
      const saved = await res.json().catch(() => ({}));
      if (res.ok && saved?.id) {
        showToast('✅ Kontribusi divisi berhasil disimpan ke Draft WRM!');
        setEditingReport(saved);
        hydrateStaffFields(saved, user);
        setSavedActionIds(new Set(normalizeActionItems(saved.action_items).map((a) => a.id)));
        setReports((prev) => {
          const idx = prev.findIndex((r) => r.id === saved.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = saved;
            return next;
          }
          return [saved, ...prev];
        });
      } else {
        showToast(`❌ ${saved.error || 'Gagal menyimpan kontribusi divisi'}`, 4500);
      }
    } catch {
      showToast('❌ Gagal menyimpan kontribusi divisi. Cek koneksi lalu coba lagi.', 4000);
    } finally {
      setSavingCollab(false);
    }
  }

  async function handleUploadProofFile(file: File, target: { kind: 'step4'; index: number } | { kind: 'step3'; id: string }) {
    const key = target.kind === 'step4' ? `step4_${target.index}` : `step3_${target.id}`;
    setUploadingKey(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        if (target.kind === 'step4') {
          setActionItems((prev) => {
            const next = [...prev];
            if (next[target.index]) {
              next[target.index] = {
                ...next[target.index],
                proof_url: String(data.url),
                proof_name: String(data.filename || file.name),
              };
            }
            return next;
          });
        } else {
          setPrevActions((prev) =>
            prev.map((p) =>
              p.id === target.id
                ? { ...p, proof_url: String(data.url), proof_name: String(data.filename || file.name) }
                : p
            )
          );
        }
        showToast(`✅ Bukti "${data.filename || file.name}" diunggah`);
      } else {
        showToast(`❌ ${data.error || 'Gagal upload foto bukti'}`, 4000);
      }
    } catch {
      showToast('❌ Gagal upload foto bukti');
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSavePrevAction(item: ActionItem) {
    if (!prevReportId) {
      showToast('❌ ID laporan minggu lalu tidak ditemukan');
      return;
    }
    const isCarryOver = Boolean(item.is_carry_over || isActionItemCarryOver(item));
    if (item.status === 'done' && !String(item.proof_url || '').trim()) {
      showToast('❌ Status DONE ditolak: wajib isi Link Bukti atau upload foto terlebih dahulu!', 4500);
      return;
    }
    if (isCarryOver && !item.carry_over_action) {
      showToast('❌ Action Carry-Over wajib memilih Langkah Lanjutan (Lanjut / Tunda / Batalkan / Eskalasi H+1)', 4500);
      return;
    }

    setSavingPrevActionId(item.id);
    try {
      const res = await fetch('/api/action-items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report_id: prevReportId,
          report_type: 'weekly',
          action_id: item.id,
          status: item.status,
          proof_url: item.proof_url || '',
          proof_name: item.proof_name || '',
          carry_over_action: item.carry_over_action || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast('✅ Status action minggu lalu diperbarui');
        if (data.item) {
          setPrevActions((prev) => prev.map((x) => (x.id === item.id ? { ...x, ...data.item } : x)));
        }
      } else {
        showToast(`❌ ${data.error || 'Gagal menyimpan status action'}`, 4500);
      }
    } catch {
      showToast('❌ Koneksi bermasalah saat update action minggu lalu');
    } finally {
      setSavingPrevActionId(null);
    }
  }

  function handleCopyPrevActionToNextWeek(a: ActionItem) {
    if (!a.title.trim()) return;
    const alreadyExists = actionItems.some(
      (it) => it.title.trim().toLowerCase() === a.title.trim().toLowerCase()
    );
    if (alreadyExists) {
      showToast('ℹ️ Action dengan judul sama sudah ada di Step 4');
      return;
    }
    const isCarryOver = Boolean(a.is_carry_over || isActionItemCarryOver(a));
    const dueToCopy = a.revised_due_date || a.initial_due_date || a.due_date || '';
    const copied = createActionItem({
      title: a.title,
      owner: a.owner,
      owner_role: a.owner_role,
      due_date: dueToCopy,
      initial_due_date: dueToCopy,
      source: a.source || 'team_proposal',
      kpi_name: a.kpi_name,
      status: 'open',
      is_carry_over: isCarryOver,
      carry_over_action: a.carry_over_action || (isCarryOver ? 'lanjut' : ''),
      notes: a.notes || `Carry-over dari ${prevWeekLabel}`,
    });
    setActionItems((prev) => [...prev, copied]);
    showToast('✅ Disalin ke Action Items Minggu Depan (Step 4)');
  }

  async function handleToggleApproveStep4(index: number) {
    const item = actionItems[index];
    if (!item || !isManager) return;
    const nextApproved = !item.approved_by;

    if (editingReport?.id && savedActionIds.has(item.id)) {
      setApprovingActionId(item.id);
      try {
        const res = await fetch('/api/weekly-reports', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingReport.id,
            approve_action_item: { action_id: item.id, approved: nextApproved },
          }),
        });
        const updated = await res.json().catch(() => ({}));
        if (res.ok && updated?.id) {
          setActionItems(normalizeActionItems(updated.action_items));
          setEditingReport(updated);
          setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          showToast(nextApproved ? '✅ Action item disahkan' : '↩️ Pengesahan dibatalkan');
        } else {
          showToast(`❌ ${updated.error || 'Gagal mengubah pengesahan'}`, 4000);
        }
      } catch {
        showToast('❌ Koneksi bermasalah');
      } finally {
        setApprovingActionId(null);
      }
      return;
    }

    setActionItems((prev) => {
      const next = [...prev];
      next[index] = { ...item, approved_by: nextApproved ? user?.full_name || 'Manager' : '' };
      return next;
    });
  }

  function updateStructuredRootCauses(nextItems: RootCauseItem[]) {
    setRootCauseItems(nextItems);
    const syncedText = formatRootCauseNarrative(nextItems);
    if (syncedText || nextItems.length === 0) {
      setNarasi((p) => ({ ...p, root_cause: syncedText }));
    }
  }

  function adoptContributionPoint(c: DivisionContribution, rc: RootCauseItem) {
    const exists = rootCauseItems.some(
      (existing) => existing.text.trim().toLowerCase() === rc.text.trim().toLowerCase()
    );
    if (exists) {
      showToast('ℹ️ Poin Root Cause ini sudah ada di Step 5');
      return;
    }
    const next = [
      ...rootCauseItems,
      {
        ...rc,
        id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: rc.role || c.role,
        author_name: rc.author_name || c.user_name,
      },
    ];
    updateStructuredRootCauses(next);
    showToast('✅ Poin Root Cause ditambahkan ke Step 5');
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
    if (!isManager) return;
    if (!selectedBrand || !selectedWeek) {
      showToast('❌ Pilih brand dan minggu dulu', 4000);
      return;
    }
    const weekData = weekOptions.find((w) => w.week_label === selectedWeek);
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

    for (const item of actionItems) {
      if (!item.title.trim()) continue;
      const check = validateActionItemTransition(item);
      if (!check.valid) {
        showToast(`❌ ${check.error}`, 5000);
        return;
      }
    }

    const cleanStructuredRootCauses = rootCauseItems
      .filter((rc) => rc.text.trim())
      .map((rc) => ({
        ...rc,
        text: rc.text.trim(),
        tag: (rc.tag === 'Dugaan' ? 'Dugaan' : 'Analisis') as RootCauseTag,
      }));

    const effectiveRootCauseText =
      narasi.root_cause.trim() || formatRootCauseNarrative(cleanStructuredRootCauses);

    if (status === 'submitted') {
      const behind = kpiData.filter((k) => {
        const { evaluation } = evaluateKpiEntry(k);
        return evaluation.kind === 'scored' && (evaluation.score ?? 0) < 70;
      });
      if (behind.length > 0) {
        if (!effectiveRootCauseText.trim() && cleanStructuredRootCauses.length === 0) {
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
    const brand = brands.find((b) => b.id === selectedBrand);

    const payload = {
      brand_id: selectedBrand,
      brand_name: brand?.name || existing?.brand_name || '',
      week_label: selectedWeek,
      week_start: weekData.week_start,
      week_end: weekData.week_end,
      kpis: kpiData,
      action_items: actionItems,
      root_cause_items: cleanStructuredRootCauses,
      ...narasi,
      meeting_notes: meetingNotes,
      root_cause: effectiveRootCauseText,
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
        showToast(
          status === 'submitted'
            ? '✅ Weekly Report disubmit! Angka Monitor jadi Frozen.'
            : '💾 Draft tersimpan'
        );
        if (saved?.id) {
          setEditingReport(saved);
          setMeetingNotes(saved.meeting_notes ?? meetingNotes);
          setSavedActionIds(new Set(normalizeActionItems(saved.action_items).map((a) => a.id)));
          setReports((prev) => {
            const idx = prev.findIndex(
              (r) => r.id === saved.id || (r.brand_id === saved.brand_id && r.week_label === saved.week_label)
            );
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
        showToast(`❌ ${saved.error || 'Gagal menyimpan'}`, 4500);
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
        const norm = normalizeActionItems(updated.action_items);
        setActionItems(norm);
        setSavedActionIds(new Set(norm.map((a) => a.id)));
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
        const norm = normalizeActionItems(updated.action_items);
        setActionItems(norm);
        setSavedActionIds(new Set(norm.map((a) => a.id)));
      }
      showToast(`✅ Status action diubah ke ${status}`);
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(`❌ ${err.error || 'Gagal mengubah status action'}`, 4500);
    }
  }

  async function handleLiveSaveMeetingNotes(reportId: string, notes: string) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, update_meeting_notes: { meeting_notes: notes } }),
    });
    if (res.ok) {
      const updated: WeeklyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setMeetingNotes(updated.meeting_notes || '');
      }
      showToast('✅ Notulensi diskusi meeting tersimpan');
    } else {
      const err = await res.json().catch(() => ({}));
      const msg = err.error || 'Gagal menyimpan notulensi meeting';
      showToast(`❌ ${msg}`, 4000);
      throw new Error(msg);
    }
  }

  async function handleLiveApproveAction(reportId: string, actionId: string, approved: boolean) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, approve_action_item: { action_id: actionId, approved } }),
    });
    if (res.ok) {
      const updated: WeeklyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        const norm = normalizeActionItems(updated.action_items);
        setActionItems(norm);
        setSavedActionIds(new Set(norm.map((a) => a.id)));
      }
      showToast(
        approved
          ? '✅ Usulan tim disetujui menjadi Keputusan Meeting'
          : '↩️ Persetujuan action dikembalikan ke Usulan Tim'
      );
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(`❌ ${err.error || 'Gagal memperbarui persetujuan action'}`, 4000);
    }
  }

  async function handleLiveApplyAiKpiNotes(reportId: string, notesByKpi: Record<string, string>) {
    const res = await fetch('/api/weekly-reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId, apply_ai_kpi_notes: { notes_by_kpi: notesByKpi } }),
    });
    if (res.ok) {
      const updated: WeeklyReport = await res.json();
      setPresentingReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (editingReport?.id === updated.id) {
        setEditingReport(updated);
        setKpiData(updated.kpis || []);
      }
      showToast('✅ Catatan KPI dari AI Co-Pilot diterapkan ke Scorecard');
    } else {
      const err = await res.json().catch(() => ({}));
      const msg = err.error || 'Gagal menerapkan catatan KPI AI';
      showToast(`❌ ${msg}`, 4000);
      throw new Error(msg);
    }
  }

  function handleAiAnalysisUpdated(reportId: string, analysis: AiAnalysisResult) {
    setPresentingReport((prev) => (prev && prev.id === reportId ? { ...prev, ai_analysis: analysis } : prev));
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, ai_analysis: analysis } : r)));
    setEditingReport((prev) => (prev && prev.id === reportId ? { ...prev, ai_analysis: analysis } : prev));
  }

  const STATUS_CLASS: Record<string, string> = {
    draft: 'status-behind',
    submitted: 'status-on-track',
    reviewed: 'status-achieved',
    needs_revision: 'status-at-risk',
  };

  if (view === 'form') {
    const brandOptions =
      user && !['owner', 'admin'].includes(user.role) && user.brand_id
        ? brands.filter((b) => b.id === user.brand_id)
        : brands;
    const behindKpis = kpiData.filter((k) => {
      const { evaluation } = evaluateKpiEntry(k);
      return evaluation.kind === 'scored' && (evaluation.score ?? 0) < 70;
    });
    const kpiSelectOptions = kpiData.map((k) => ({ value: k.kpi_name, label: k.kpi_name }));
    const isStaffReportLocked = editingReport?.status === 'reviewed';

    return (
      <div className="max-w-5xl">
        <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <button className="btn btn-ghost btn-sm no-print" onClick={() => setView('list')}>
              ← Kembali
            </button>
            <div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                {isStaff
                  ? 'Kontribusi H-1 WRM (Divisi)'
                  : `${editingReport ? 'Edit' : 'Buat'} Weekly Report`}
              </h1>
              {isStaff && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Isi Root Cause (#Analisis / #Dugaan) dan Usulan Action Plan sebelum WRM bersama Brand Manager.
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap no-print">
            {editingReport?.id && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const full = reports.find((x) => x.id === editingReport.id) || (editingReport as WeeklyReport);
                  if (full) setPresentingReport(full);
                }}
              >
                <Presentation className="w-3.5 h-3.5" />
                Presentasi Interaktif
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              🖨️ Cetak / Save PDF
            </button>
          </div>
        </div>

        {editingReport?.review_notes && (
          <div
            className="mb-4 p-4 rounded-xl border"
            style={{
              background: editingReport.status === 'needs_revision' ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.1)',
              borderColor: editingReport.status === 'needs_revision' ? 'rgba(245,158,11,0.4)' : 'rgba(16,185,129,0.35)',
            }}
          >
            <div
              className="text-xs font-bold mb-1"
              style={{ color: editingReport.status === 'needs_revision' ? 'var(--amber)' : 'var(--green)' }}
            >
              {editingReport.status === 'needs_revision' ? '↩️ Catatan Revisi dari Owner' : '💬 Catatan Review Owner'}
              {editingReport.reviewed_by ? ` (${editingReport.reviewed_by})` : ''}
            </div>
            <div className="text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">
              {editingReport.review_notes}
            </div>
          </div>
        )}

        {/* Step 1: Brand & Week */}
        <div className="card mb-5">
          <h3 className="text-xs font-bold text-[#7A5223] dark:text-[#D7AF7C] uppercase tracking-wider mb-4">
            Step 1: Pilih Brand &amp; Minggu
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <SearchableSelect
                label="Brand"
                options={brandOptions.map((b) => ({ value: b.id, label: b.name }))}
                value={selectedBrand}
                onChange={setSelectedBrand}
                placeholder="Pilih brand..."
                searchPlaceholder="Cari brand..."
                disabled={Boolean(user && !['owner', 'admin'].includes(user.role) && brandOptions.length <= 1)}
              />
            </div>
            <div>
              <SearchableSelect
                label="Minggu"
                options={weekOptions.map((w) => ({ value: w.week_label, label: w.week_label }))}
                value={selectedWeek}
                onChange={setSelectedWeek}
                placeholder="Pilih minggu..."
                searchPlaceholder="Cari minggu..."
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadWeekData()}>
              🔄 {isStaff ? 'Muat Referensi KPI' : 'Load Data Otomatis'}
            </button>
            {editingReport && (
              <span
                className={`text-xs ${
                  editingReport.status === 'draft'
                    ? 'text-neutral-500 dark:text-neutral-400'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                }`}
              >
                {editingReport.status === 'draft'
                  ? 'Draft minggu ini sudah ada — lanjutkan dari data tersimpan.'
                  : `Laporan minggu ini berstatus "${editingReport.status}".`}
              </span>
            )}
          </div>
        </div>

        {/* Step 2: KPI Table (Manager editable / Staff read-only reference) */}
        {kpiData.length > 0 && (
          <div className="card mb-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="text-xs font-bold text-[#7A5223] dark:text-[#D7AF7C] uppercase tracking-wider">
                Step 2: KPI Scorecard {isStaff ? '(Referensi Read-Only)' : ''}
              </h3>
              {isStaff && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                  Mode Baca Saja untuk Staff
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="table w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th style={{ width: '24%' }}>KPI</th>
                    <th style={{ width: '16%' }}>Target</th>
                    <th style={{ width: '22%' }}>Aktual</th>
                    <th style={{ width: '16%' }}>Pencapaian</th>
                    <th style={{ width: '22%' }}>Catatan</th>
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
                          <div className="font-medium">{kpi.kpi_name}</div>
                          <div className="flex gap-1.5 flex-wrap items-center mt-0.5">
                            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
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
                        <td className="whitespace-nowrap tabular-nums">
                          {targetVal > 0 ? (
                            formatMetricValue(targetVal, meta.unitType, kpi.kpi_name)
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-neutral-400">Belum diisi</span>
                          )}
                        </td>
                        <td>
                          {isStaff ? (
                            <span className="font-semibold tabular-nums">
                              {hasNumericValue(kpi.actual)
                                ? formatMetricValue(parseNum(kpi.actual), meta.unitType, kpi.kpi_name)
                                : '—'}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              {meta.unitType === 'CURRENCY' && (
                                <span className="text-xs text-neutral-500 dark:text-neutral-400 shrink-0">Rp</span>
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
                                <span className="text-xs text-neutral-500 dark:text-neutral-400 shrink-0">%</span>
                              )}
                              {meta.unitType === 'DECIMAL' && !isDecimalRating && (
                                <span className="text-xs text-neutral-500 dark:text-neutral-400 shrink-0">x</span>
                              )}
                              {kpi.is_auto && !kpi.is_overridden && (
                                <span className="text-[10px] text-blue-600 dark:text-blue-400 shrink-0">🔄Auto</span>
                              )}
                            </div>
                          )}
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
                            <span className={`badge ${badgeClassForStatus(evaluation.status)}`}>
                              {evaluation.pct}%
                              {meta.scoringDirection === 'LOWER_IS_BETTER'
                                ? ` · ${evaluation.status === 'achieved' ? 'Aman' : 'Over'}`
                                : ''}
                            </span>
                          )}
                        </td>
                        <td>
                          {isStaff ? (
                            <span className="text-xs text-neutral-600 dark:text-neutral-400">
                              {kpi.notes || '—'}
                            </span>
                          ) : (
                            <input
                              className="input"
                              type="text"
                              placeholder="Catatan..."
                              value={kpi.notes}
                              style={{ width: '100%', minWidth: 120 }}
                              onChange={(e) => {
                                const n = [...kpiData];
                                n[i] = { ...kpi, notes: e.target.value };
                                setKpiData(n);
                              }}
                            />
                          )}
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
                {behindKpis.map((k) => k.kpi_name).join(', ')}.{' '}
                {isStaff
                  ? 'Bantu analisis penyebab pada form Kontribusi Divisi di bawah.'
                  : 'Wajib mengisi Root Cause dan minimal 1 Action Item (judul + PIC) sebelum submit.'}
              </div>
            )}
          </div>
        )}

        {/* STAFF VIEW: Kontribusi Divisi Saya (H-1 WRM) */}
        {isStaff && (
          <div className="card mb-5 space-y-5 border border-[#D7AF7C]/50">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#7A5223] dark:text-[#D7AF7C] uppercase tracking-wider">
                  Kontribusi Divisi Saya (H-1 WRM)
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Tambahkan analisis akar masalah (wajib tag <strong>#Analisis</strong> vs <strong>#Dugaan</strong>) dan usulan Action Plan divisi untuk masuk ke Draft WRM Brand Manager.
                </p>
              </div>
              {user && (
                <span className={`badge ${ROLE_CLASS[user.role] || 'role-creative'}`}>
                  {ROLE_LABELS[user.role] || user.role} · {user.full_name}
                </span>
              )}
            </div>

            {isStaffReportLocked && (
              <div className="rounded-lg p-3 text-xs bg-amber-50 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800">
                🔒 Laporan minggu ini sudah di-review oleh Owner/Admin sehingga kontribusi divisi terkunci.
              </div>
            )}

            {/* 1. Root Cause Divisi */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                  1. Root Cause Divisi (#Analisis = Fakta Data vs #Dugaan = Hipotesis)
                </label>
                {!isStaffReportLocked && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setStaffRootCauses((p) => [
                        ...p,
                        {
                          id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          text: '',
                          tag: 'Analisis',
                          kpi_name: '',
                        },
                      ])
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Root Cause
                  </button>
                )}
              </div>

              {staffRootCauses.length === 0 ? (
                <div className="rounded-xl p-4 border border-dashed border-neutral-300 dark:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400">
                  Belum ada poin Root Cause divisi. Klik &quot;Tambah Root Cause&quot; untuk menambahkan.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {staffRootCauses.map((rc, idx) => (
                    <div
                      key={rc.id}
                      className="rounded-xl p-3 bg-[var(--bg-surface)] border border-[var(--border)] grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start"
                    >
                      <div className="md:col-span-5">
                        <input
                          type="text"
                          className="input"
                          disabled={isStaffReportLocked}
                          placeholder="Jelaskan akar masalah / temuan data divisi..."
                          value={rc.text}
                          onChange={(e) => {
                            const next = [...staffRootCauses];
                            next[idx] = { ...rc, text: e.target.value };
                            setStaffRootCauses(next);
                          }}
                        />
                      </div>
                      <div className="md:col-span-3">
                        <SearchableSelect
                          options={ROOT_CAUSE_TAG_OPTIONS}
                          value={rc.tag || 'Analisis'}
                          disabled={isStaffReportLocked}
                          onChange={(val) => {
                            const next = [...staffRootCauses];
                            next[idx] = { ...rc, tag: (val === 'Dugaan' ? 'Dugaan' : 'Analisis') as RootCauseTag };
                            setStaffRootCauses(next);
                          }}
                          placeholder="Pilih tag..."
                          searchPlaceholder="Cari tag..."
                        />
                      </div>
                      <div className="md:col-span-3">
                        <SearchableSelect
                          options={kpiSelectOptions}
                          value={rc.kpi_name || ''}
                          disabled={isStaffReportLocked}
                          onChange={(val) => {
                            const next = [...staffRootCauses];
                            next[idx] = { ...rc, kpi_name: val };
                            setStaffRootCauses(next);
                          }}
                          placeholder="KPI terkait (opsional)"
                          searchPlaceholder="Cari KPI..."
                          allowClear={true}
                        />
                      </div>
                      <div className="md:col-span-1 flex justify-end">
                        {!isStaffReportLocked && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                            onClick={() => setStaffRootCauses((p) => p.filter((_, j) => j !== idx))}
                            aria-label="Hapus root cause"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Usulan Action Plan */}
            <div className="space-y-3 pt-2 border-t border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                  2. Usulan Action Plan Divisi
                </label>
                {!isStaffReportLocked && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setStaffProposedActions((p) => [
                        ...p,
                        createActionItem({
                          source: 'team_proposal',
                          owner: user?.full_name || '',
                          owner_role: user?.role || '',
                        }),
                      ])
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Usulan Action Plan
                  </button>
                )}
              </div>

              {staffProposedActions.length === 0 ? (
                <div className="rounded-xl p-4 border border-dashed border-neutral-300 dark:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400">
                  Belum ada usulan Action Plan. Klik &quot;Tambah Usulan Action Plan&quot; untuk mengajukan langkah perbaikan.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {staffProposedActions.map((act, idx) => {
                    const isDueLocked = savedActionIds.has(act.id) && Boolean(act.initial_due_date || act.due_date);
                    return (
                      <div
                        key={act.id}
                        className="rounded-xl p-3 bg-[var(--bg-surface)] border border-[var(--border)] grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                      >
                        <div className="md:col-span-4">
                          <input
                            type="text"
                            className="input"
                            disabled={isStaffReportLocked}
                            placeholder="Judul usulan action plan..."
                            value={act.title}
                            onChange={(e) => {
                              const next = [...staffProposedActions];
                              next[idx] = { ...act, title: e.target.value };
                              setStaffProposedActions(next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <input
                            type="text"
                            className="input"
                            disabled={isStaffReportLocked}
                            placeholder="PIC"
                            value={act.owner}
                            onChange={(e) => {
                              const next = [...staffProposedActions];
                              next[idx] = { ...act, owner: e.target.value };
                              setStaffProposedActions(next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="date"
                              className="input"
                              disabled={isStaffReportLocked || isDueLocked}
                              value={act.initial_due_date || act.due_date || ''}
                              onChange={(e) => {
                                const next = [...staffProposedActions];
                                next[idx] = {
                                  ...act,
                                  due_date: e.target.value,
                                  initial_due_date: e.target.value,
                                };
                                setStaffProposedActions(next);
                              }}
                            />
                            {isDueLocked && (
                              <span
                                title="Deadline awal terkunci"
                                className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[10px] font-semibold bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 shrink-0"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="md:col-span-2">
                          <SearchableSelect
                            options={kpiSelectOptions}
                            value={act.kpi_name || ''}
                            disabled={isStaffReportLocked}
                            onChange={(val) => {
                              const next = [...staffProposedActions];
                              next[idx] = { ...act, kpi_name: val };
                              setStaffProposedActions(next);
                            }}
                            placeholder="KPI (opsional)"
                            searchPlaceholder="Cari KPI..."
                            allowClear={true}
                          />
                        </div>
                        <div className="md:col-span-1 flex justify-end">
                          {!isStaffReportLocked && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                              onClick={() => setStaffProposedActions((p) => p.filter((_, j) => j !== idx))}
                              aria-label="Hapus usulan action"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!isStaffReportLocked && (
              <div className="flex justify-end pt-2 no-print">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={savingCollab}
                  onClick={handleSaveCollaborative}
                >
                  {savingCollab ? 'Menyimpan Kontribusi...' : '💾 Simpan Kontribusi Divisi ke Draft WRM'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* MANAGER VIEW */}
        {isManager && (
          <>
            {/* Kontribusi Tim Masuk */}
            <div className="card mb-5 border border-sky-300/60 dark:border-sky-800/50 bg-sky-50/30 dark:bg-sky-950/10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-xs font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider">
                    Kontribusi Tim Masuk (H-1 WRM)
                  </h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                    Masukan Root Cause (#Analisis / #Dugaan) dari divisi. Usulan Action Plan tim otomatis masuk ke Step 4.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm no-print"
                  disabled={refreshingContrib}
                  onClick={handleRefreshContributions}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingContrib ? 'animate-spin' : ''}`} />
                  {refreshingContrib ? 'Memuat...' : 'Refresh Kontribusi'}
                </button>
              </div>

              {divisionContributions.length === 0 ? (
                <div className="rounded-xl p-4 border border-dashed border-neutral-300 dark:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400">
                  Belum ada kontribusi divisi yang masuk untuk minggu ini.
                </div>
              ) : (
                <div className="grid gap-3">
                  {divisionContributions.map((contrib) => (
                    <div
                      key={contrib.id}
                      className="rounded-xl p-3.5 bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                            {contrib.user_name || 'Tim Divisi'}
                          </span>
                          <span className={`badge ${ROLE_CLASS[contrib.role] || 'role-creative'}`} style={{ fontSize: 9 }}>
                            {ROLE_LABELS[contrib.role] || contrib.role}
                          </span>
                        </div>
                        {contrib.updated_at && (
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            Update: {new Date(contrib.updated_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {contrib.root_causes.map((rc) => (
                          <div
                            key={rc.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border)] text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  rc.tag === 'Analisis'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                    : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                                }`}
                              >
                                #{rc.tag}
                              </span>
                              {rc.kpi_name && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                                  {rc.kpi_name}
                                </span>
                              )}
                              <span className="text-neutral-900 dark:text-neutral-100">{rc.text}</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-[11px] text-[#7A5223] dark:text-[#D7AF7C] no-print"
                              onClick={() => adoptContributionPoint(contrib, rc)}
                            >
                              + Ambil ke Step 5
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Action minggu lalu (Cek & Carry-Over inline) */}
            {prevActions.length > 0 && (
              <div className="card mb-5 border border-amber-400/50">
                <h3 className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider mb-1">
                  Step 3: Action Minggu Lalu — Cek &amp; Carry-Over
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
                  Review komitmen dari {prevWeekLabel}. Item yang belum selesai dan melewati deadline ditandai{' '}
                  <strong>Carry-Over</strong> — tentukan Langkah Lanjutan atau salin ke minggu depan.
                </p>
                <div className="space-y-3">
                  {prevActions.map((a) => {
                    const isCarryOver = Boolean(a.is_carry_over || isActionItemCarryOver(a));
                    const isBusyPrev = savingPrevActionId === a.id;
                    const upKey = `step3_${a.id}`;
                    const initialDue = a.initial_due_date || a.due_date || '';
                    return (
                      <div
                        key={a.id}
                        className={`rounded-xl p-3.5 border space-y-3 ${
                          isCarryOver
                            ? 'bg-amber-50/50 border-amber-300 dark:bg-amber-950/20 dark:border-amber-800/70'
                            : 'bg-[var(--bg-surface)] border-[var(--border)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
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
                              {isCarryOver && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-200/80 text-amber-950 border border-amber-400 dark:bg-amber-900/60 dark:text-amber-200 dark:border-amber-700">
                                  ↩️ Carry-Over
                                </span>
                              )}
                              <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                                {a.title || '—'}
                              </span>
                            </div>
                            <div className="text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap gap-2 items-center">
                              <span>PIC: {a.owner || '—'}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                Due Awal: {initialDue || '—'}
                              </span>
                              {a.revised_due_date && <span>· Revisi: {a.revised_due_date}</span>}
                              {a.kpi_name && <span>· KPI: {a.kpi_name}</span>}
                            </div>
                          </div>

                          {a.status !== 'done' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm no-print"
                              onClick={() => handleCopyPrevActionToNextWeek(a)}
                            >
                              <Copy className="w-3.5 h-3.5" />
                              + Salin ke Minggu Depan
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end no-print">
                          <div className="md:col-span-2">
                            <SearchableSelect
                              label="Status"
                              options={ACTION_STATUS_OPTIONS}
                              value={a.status}
                              onChange={(val) => {
                                const nextSt = (val || 'open') as ActionItemStatus;
                                if (nextSt === 'done' && !String(a.proof_url || '').trim()) {
                                  showToast(
                                    '❌ Status DONE ditolak: wajib lampirkan Link Bukti atau Upload Foto terlebih dahulu!',
                                    4500
                                  );
                                  return;
                                }
                                setPrevActions((prev) =>
                                  prev.map((x) => (x.id === a.id ? { ...x, status: nextSt } : x))
                                );
                              }}
                              placeholder="Status..."
                              searchPlaceholder="Cari..."
                            />
                          </div>

                          {isCarryOver && (
                            <div className="md:col-span-3">
                              <SearchableSelect
                                label="Langkah Lanjutan *"
                                options={CARRY_OVER_OPTIONS}
                                value={a.carry_over_action || ''}
                                onChange={(val) =>
                                  setPrevActions((prev) =>
                                    prev.map((x) =>
                                      x.id === a.id ? { ...x, carry_over_action: (val || '') as CarryOverDisposition | '' } : x
                                    )
                                  )
                                }
                                placeholder="Pilih langkah..."
                                searchPlaceholder="Cari langkah..."
                              />
                            </div>
                          )}

                          <div className={isCarryOver ? 'md:col-span-5' : 'md:col-span-8'}>
                            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                              Bukti Selesai (Link / Upload Foto)
                            </label>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                className="input flex-1 min-w-[160px]"
                                placeholder="Paste URL bukti atau upload foto..."
                                value={a.proof_url || ''}
                                onChange={(e) =>
                                  setPrevActions((prev) =>
                                    prev.map((x) => (x.id === a.id ? { ...x, proof_url: e.target.value } : x))
                                  )
                                }
                              />
                              <label className="btn btn-secondary btn-sm cursor-pointer shrink-0">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingKey === upKey ? '...' : '📷 Upload Foto'}
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif,.pdf,application/pdf"
                                  className="hidden"
                                  disabled={uploadingKey === upKey}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadProofFile(f, { kind: 'step3', id: a.id });
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {a.proof_url && (
                                <a
                                  href={a.proof_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-ghost btn-sm text-sky-700 dark:text-sky-300 shrink-0"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  Lihat
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="md:col-span-2 flex justify-end">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm w-full"
                              disabled={isBusyPrev}
                              onClick={() => handleSavePrevAction(a)}
                            >
                              {isBusyPrev ? 'Menyimpan...' : 'Simpan Status'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 4: Action items minggu depan (Anti-Bocor) */}
            <div className="card mb-5">
              <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                <h3 className="text-xs font-bold text-[#7A5223] dark:text-[#D7AF7C] uppercase tracking-wider">
                  Step 4: Action Items Minggu Depan (Anti-Bocor &amp; Kolaboratif)
                </h3>
                <div className="flex gap-2 no-print">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'team_proposal' })])}
                  >
                    + Usulan Tim
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setActionItems((p) => [...p, createActionItem({ source: 'meeting_decision' })])}
                  >
                    + Keputusan Meeting
                  </button>
                </div>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
                Deadline Awal terkunci otomatis setelah tersimpan (🔒). Status <strong>done</strong> wajib melampirkan Link / Upload Foto Bukti. Item yang melewati deadline menuntut pilihan <strong>Langkah Lanjutan</strong>.
              </p>

              {actionItems.length === 0 ? (
                <div className="text-sm text-neutral-500 dark:text-neutral-400 p-3">Belum ada action item.</div>
              ) : (
                <div className="space-y-3">
                  {actionItems.map((item, i) => {
                    const isCarryOver = Boolean(item.is_carry_over || isActionItemCarryOver(item));
                    const isLockedDue =
                      savedActionIds.has(item.id) && Boolean(item.initial_due_date || item.due_date);
                    const upKey = `step4_${i}`;
                    const hasProof = Boolean(String(item.proof_url || '').trim());

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl p-3.5 border space-y-3 ${
                          isCarryOver
                            ? 'bg-amber-50/50 border-amber-300 dark:bg-amber-950/20 dark:border-amber-800/70'
                            : 'bg-[var(--bg-surface)] border-[var(--border)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`badge ${
                                item.source === 'meeting_decision' ? 'role-owner' : 'role-admin_marketplace'
                              }`}
                              style={{ fontSize: 9 }}
                            >
                              {item.source === 'meeting_decision' ? 'Keputusan Meeting' : 'Usulan Tim'}
                            </span>
                            {item.owner_role && (
                              <span className={`badge ${ROLE_CLASS[item.owner_role] || 'role-creative'}`} style={{ fontSize: 9 }}>
                                {ROLE_LABELS[item.owner_role] || item.owner_role}
                              </span>
                            )}
                            {isCarryOver && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-200/80 text-amber-950 border border-amber-400 dark:bg-amber-900/60 dark:text-amber-200 dark:border-amber-700">
                                ↩️ Carry-Over
                              </span>
                            )}
                            {item.approved_by && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                                <Check className="w-3 h-3" />
                                Disahkan ({item.approved_by})
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 no-print">
                            <button
                              type="button"
                              disabled={approvingActionId === item.id}
                              onClick={() => handleToggleApproveStep4(i)}
                              className={`btn btn-sm text-xs ${
                                item.approved_by ? 'btn-secondary' : 'btn-ghost text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {item.approved_by ? 'Batal Sahkan' : '✓ Sahkan'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                              onClick={() => setActionItems((p) => p.filter((_, j) => j !== i))}
                              aria-label="Hapus action item"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-4">
                            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                              Judul Action *
                            </label>
                            <input
                              className="input"
                              placeholder="Apa yang dikerjakan?"
                              value={item.title}
                              onChange={(e) => {
                                const n = [...actionItems];
                                n[i] = { ...item, title: e.target.value };
                                setActionItems(n);
                              }}
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                              PIC *
                            </label>
                            <input
                              className="input"
                              placeholder="PIC"
                              value={item.owner}
                              onChange={(e) => {
                                const n = [...actionItems];
                                n[i] = { ...item, owner: e.target.value };
                                setActionItems(n);
                              }}
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                              <span>Deadline Awal</span>
                              {isLockedDue && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-[#7A5223] dark:text-[#D7AF7C]">
                                  <Lock className="w-2.5 h-2.5" />
                                  Terkunci
                                </span>
                              )}
                            </label>
                            <input
                              className="input"
                              type="date"
                              disabled={isLockedDue}
                              value={item.initial_due_date || item.due_date || ''}
                              onChange={(e) => {
                                const n = [...actionItems];
                                n[i] = { ...item, due_date: e.target.value, initial_due_date: e.target.value };
                                setActionItems(n);
                              }}
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                              Deadline Revisi (Opsional)
                            </label>
                            <input
                              className="input"
                              type="date"
                              value={item.revised_due_date || ''}
                              onChange={(e) => {
                                const n = [...actionItems];
                                n[i] = { ...item, revised_due_date: e.target.value };
                                setActionItems(n);
                              }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                          <div className="md:col-span-3">
                            <SearchableSelect
                              label="Sumber"
                              options={ACTION_SOURCE_OPTIONS}
                              value={item.source || 'team_proposal'}
                              onChange={(val) => {
                                const n = [...actionItems];
                                n[i] = { ...item, source: (val || 'team_proposal') as ActionItemSource };
                                setActionItems(n);
                              }}
                              placeholder="Pilih sumber..."
                              searchPlaceholder="Cari sumber..."
                            />
                          </div>
                          <div className="md:col-span-2">
                            <SearchableSelect
                              label="Status"
                              options={ACTION_STATUS_OPTIONS}
                              value={item.status}
                              onChange={(val) => {
                                const nextStatus = (val || 'open') as ActionItemStatus;
                                if (nextStatus === 'done' && !hasProof) {
                                  showToast(
                                    '❌ Status DONE ditolak: wajib isi Link Bukti atau Upload Foto terlebih dahulu!',
                                    4500
                                  );
                                  return;
                                }
                                const n = [...actionItems];
                                n[i] = { ...item, status: nextStatus };
                                setActionItems(n);
                              }}
                              placeholder="Status..."
                              searchPlaceholder="Cari status..."
                            />
                          </div>

                          {isCarryOver && (
                            <div className="md:col-span-3">
                              <SearchableSelect
                                label="Langkah Lanjutan *"
                                options={CARRY_OVER_OPTIONS}
                                value={item.carry_over_action || ''}
                                onChange={(val) => {
                                  const n = [...actionItems];
                                  n[i] = { ...item, carry_over_action: (val || '') as CarryOverDisposition | '' };
                                  setActionItems(n);
                                }}
                                placeholder="Pilih langkah..."
                                searchPlaceholder="Cari langkah..."
                              />
                            </div>
                          )}

                          <div className={isCarryOver ? 'md:col-span-4' : 'md:col-span-7'}>
                            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                              Bukti Selesai (Link / Foto)
                            </label>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                className="input flex-1 min-w-[140px]"
                                placeholder="Link bukti (wajib jika status DONE)..."
                                value={item.proof_url || ''}
                                onChange={(e) => {
                                  const n = [...actionItems];
                                  n[i] = { ...item, proof_url: e.target.value };
                                  setActionItems(n);
                                }}
                              />
                              <label className="btn btn-secondary btn-sm cursor-pointer shrink-0 no-print">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingKey === upKey ? '...' : '📷 Upload Foto'}
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif,.pdf,application/pdf"
                                  className="hidden"
                                  disabled={uploadingKey === upKey}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadProofFile(f, { kind: 'step4', index: i });
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {hasProof && (
                                <a
                                  href={item.proof_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-ghost btn-sm text-sky-700 dark:text-sky-300 shrink-0"
                                >
                                  <Paperclip className="w-3.5 h-3.5" />
                                  Lihat
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 5: Narasi & Root Cause Terstruktur */}
            <div className="card mb-5 space-y-5">
              <h3 className="text-xs font-bold text-[#7A5223] dark:text-[#D7AF7C] uppercase tracking-wider">
                Step 5: Narasi &amp; Root Cause Terstruktur (Format Slide PPT)
              </h3>

              {/* Structured Root Cause Builder (#Analisis / #Dugaan) */}
              <div className="rounded-xl p-4 bg-[var(--bg-surface)] border border-[var(--border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-neutral-800 dark:text-neutral-200">
                      🔍 Root Cause Terstruktur (#Analisis vs #Dugaan)
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Wajib pisahkan <strong>#Analisis</strong> (berbasis fakta data) dan <strong>#Dugaan</strong> (hipotesis). Ringkasan otomatis tersinkron ke poin Root Cause di bawah.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm no-print"
                    onClick={() =>
                      updateStructuredRootCauses([
                        ...rootCauseItems,
                        {
                          id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          text: '',
                          tag: 'Analisis',
                          kpi_name: '',
                        },
                      ])
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Poin Root Cause
                  </button>
                </div>

                {rootCauseItems.length === 0 ? (
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 italic">
                    Belum ada poin terstruktur. Klik &quot;Tambah Poin Root Cause&quot; atau ambil langsung dari Kontribusi Tim di atas.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {rootCauseItems.map((rc, idx) => (
                      <div
                        key={rc.id}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start bg-[var(--bg-card)] p-2.5 rounded-lg border border-[var(--border)]"
                      >
                        <div className="md:col-span-5">
                          <input
                            type="text"
                            className="input"
                            placeholder="Tulis akar masalah..."
                            value={rc.text}
                            onChange={(e) => {
                              const next = [...rootCauseItems];
                              next[idx] = { ...rc, text: e.target.value };
                              updateStructuredRootCauses(next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-3">
                          <SearchableSelect
                            options={ROOT_CAUSE_TAG_OPTIONS}
                            value={rc.tag || 'Analisis'}
                            onChange={(val) => {
                              const next = [...rootCauseItems];
                              next[idx] = {
                                ...rc,
                                tag: (val === 'Dugaan' ? 'Dugaan' : 'Analisis') as RootCauseTag,
                              };
                              updateStructuredRootCauses(next);
                            }}
                            placeholder="Tag..."
                            searchPlaceholder="Cari tag..."
                          />
                        </div>
                        <div className="md:col-span-3">
                          <SearchableSelect
                            options={kpiSelectOptions}
                            value={rc.kpi_name || ''}
                            onChange={(val) => {
                              const next = [...rootCauseItems];
                              next[idx] = { ...rc, kpi_name: val };
                              updateStructuredRootCauses(next);
                            }}
                            placeholder="KPI terkait (opsional)"
                            searchPlaceholder="Cari KPI..."
                            allowClear={true}
                          />
                        </div>
                        <div className="md:col-span-1 flex justify-end">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                            onClick={() => updateStructuredRootCauses(rootCauseItems.filter((_, j) => j !== idx))}
                            aria-label="Hapus poin root cause"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-4">
                {[
                  { key: 'highlights', label: '✨ Highlights — Pencapaian Terbaik Minggu Ini', defaultStyle: 'bullet' as const },
                  { key: 'lowlights', label: '⚠️ Lowlights — Masalah / Kekurangan', defaultStyle: 'bullet' as const },
                  { key: 'root_cause', label: '🔍 Ringkasan Root Cause — Wajib jika ada KPI score < 70%', defaultStyle: 'numbered' as const },
                  { key: 'action_plan', label: '📋 Action Plan (ringkasan poin, opsional)', defaultStyle: 'numbered' as const },
                  { key: 'eskalasi', label: '🚨 Eskalasi ke Owner (opsional)', defaultStyle: 'bullet' as const },
                ].map((field) => (
                  <BulletPointsInput
                    key={field.key}
                    label={field.label}
                    defaultStyle={field.defaultStyle}
                    value={narasi[field.key as keyof typeof narasi]}
                    onChange={(val) => setNarasi((p) => ({ ...p, [field.key]: val }))}
                  />
                ))}
                <BulletPointsInput
                  label="📝 Notulensi Diskusi Meeting (Rich Format — tersimpan otomatis juga lewat Presentasi)"
                  defaultStyle="bullet"
                  enableRichTools={true}
                  value={meetingNotes}
                  onChange={setMeetingNotes}
                />
              </div>
            </div>

            {/* Actions (Manager Only) */}
            <div className="no-print flex justify-end gap-3">
              <button
                className="btn btn-secondary"
                onClick={() => handleSave('draft')}
                disabled={saving || ['submitted', 'reviewed'].includes(editingReport?.status || '')}
              >
                💾 Simpan Draft
              </button>
              <button className="btn btn-primary" onClick={() => handleSave('submitted')} disabled={saving}>
                {editingReport && ['submitted', 'reviewed'].includes(editingReport.status || '')
                  ? '✅ Update Weekly Report'
                  : '✅ Submit Weekly Report'}
              </button>
            </div>
          </>
        )}

        {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
        {presentingReport &&
          (() => {
            const deckLocked = isArchivedYear(presentingReport.week_start);
            const allowLiveEdit = !deckLocked && Boolean(isManager);
            return (
              <ReportDeckModal
                mode="weekly"
                report={presentingReport}
                canReview={!deckLocked && Boolean(isOwnerOrAdmin && presentingReport.status !== 'draft')}
                canUseAi={allowLiveEdit}
                onClose={() => setPresentingReport(null)}
                onEdit={
                  allowLiveEdit
                    ? () => {
                        const target = presentingReport;
                        setPresentingReport(null);
                        openEdit(target);
                      }
                    : undefined
                }
                onReview={
                  !deckLocked && isOwnerOrAdmin
                    ? () => {
                        const target = presentingReport;
                        setPresentingReport(null);
                        openReviewModal(target);
                      }
                    : undefined
                }
                onAddMeetingAction={
                  allowLiveEdit ? (item) => handleLiveAddMeetingAction(presentingReport.id, item) : undefined
                }
                onToggleActionStatus={
                  allowLiveEdit
                    ? (actionId, status) => handleLiveToggleActionStatus(presentingReport.id, actionId, status)
                    : undefined
                }
                onSaveMeetingNotes={
                  allowLiveEdit ? (notes) => handleLiveSaveMeetingNotes(presentingReport.id, notes) : undefined
                }
                onApproveActionItem={
                  allowLiveEdit
                    ? (actionId, approved) => handleLiveApproveAction(presentingReport.id, actionId, approved)
                    : undefined
                }
                onApplyAiKpiNotes={
                  allowLiveEdit
                    ? (notesByKpi) => handleLiveApplyAiKpiNotes(presentingReport.id, notesByKpi)
                    : undefined
                }
                onAiAnalysisUpdated={
                  allowLiveEdit
                    ? (analysis) => handleAiAnalysisUpdated(presentingReport.id, analysis)
                    : undefined
                }
              />
            );
          })()}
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
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">Weekly Report</h1>
          <p className="text-[13px] text-neutral-600 dark:text-neutral-400">
            {isStaff
              ? 'Isi kontribusi Root Cause (#Analisis / #Dugaan) & Usulan Action Plan H-1 WRM untuk brand kamu'
              : 'Filter per tahun agar daftar laporan tetap bersih & data tahun sebelumnya tersimpan sebagai arsip'}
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
          {isOwnerOrAdmin && brands.length > 0 && (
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
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setDemoDeckReport(createDemoWeeklyReport(user?.brand_id))}
            title="Lihat contoh interaktif hasil akhir WRM (data simulasi, tidak mengubah database)"
          >
            <Sparkles className="w-4 h-4 text-[#7A5223] dark:text-[#D7AF7C]" />
            Demo WRM
          </button>
          <button className="btn btn-primary" onClick={openCreate}>
            {isStaff ? '📝 Isi Kontribusi WRM (H-1)' : '+ Buat Weekly Report'}
          </button>
        </div>
      </div>

      {viewingArchivedYear && (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#D7AF7C]/15 border border-[#D7AF7C]/40 text-[13px] text-[#7A5223] dark:text-[#D7AF7C]">
          📦 <strong>Mode Arsip Tahun {selectedYearFilter} (Read-Only)</strong> — Data terkunci aman. Kamu tetap bisa membuka <strong>Presentasi 16:9</strong> atau <strong>Download PPTX</strong>.
        </div>
      )}

      <div className="card">
        <div className="overflow-x-auto">
          <table className="table" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th>Minggu</th>
                <th>Brand</th>
                <th>Status</th>
                <th>Disubmit Oleh</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>
                    Belum ada weekly report untuk filter ini
                  </td>
                </tr>
              ) : (
                reports.map((r) => {
                  const locked = isArchivedYear(r.week_start);
                  const contribCount = Array.isArray(r.division_contributions) ? r.division_contributions.length : 0;
                  return (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 500 }}>
                        <div>{r.week_label}</div>
                        {contribCount > 0 && (
                          <div className="text-[11px] text-sky-700 dark:text-sky-300 mt-0.5">
                            👥 {contribCount} kontribusi divisi
                          </div>
                        )}
                      </td>
                      <td>{r.brand_name}</td>
                      <td>
                        <div className="flex gap-1.5 flex-wrap items-center">
                          <span className={`badge ${STATUS_CLASS[r.status] || 'status-on-track'}`}>
                            {r.status.replace('_', ' ')}
                          </span>
                          {locked && (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(215,175,124,0.16)',
                                color: 'var(--gold)',
                                border: '1px solid rgba(215,175,124,0.35)',
                                fontSize: 10,
                              }}
                            >
                              📦 Arsip
                            </span>
                          )}
                        </div>
                        {r.review_notes && (
                          <div
                            className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 max-w-[220px] truncate"
                            title={r.review_notes}
                          >
                            💬 {r.review_notes}
                          </div>
                        )}
                      </td>
                      <td className="text-[13px] text-neutral-500 dark:text-neutral-400">
                        {r.submitted_by || '—'}
                      </td>
                      <td>
                        <div className="flex gap-1.5 flex-wrap items-center">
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
                            <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>
                              {isStaff ? '📝 Kontribusi Divisi' : 'Edit'}
                            </button>
                          )}
                          {!locked && isOwnerOrAdmin && ['submitted', 'needs_revision'].includes(r.status) && (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ color: '#10B981' }}
                              onClick={() => openReviewModal(r)}
                            >
                              Review ✓
                            </button>
                          )}
                          {!locked && isOwnerOrAdmin && r.status === 'reviewed' && (
                            <button className="btn btn-ghost btn-sm" onClick={() => openReviewModal(r)}>
                              Edit Review
                            </button>
                          )}
                          {!locked && isManager && (isOwnerOrAdmin || r.status === 'draft') && (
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {reviewModalReport && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.7)',
            zIndex: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              width: '100%',
              maxWidth: 480,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Review Weekly Report</h2>
              <button
                onClick={() => setReviewModalReport(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: 18,
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 20, display: 'grid', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <b>{reviewModalReport.brand_name}</b> · {reviewModalReport.week_label}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>
                  Keputusan Review
                </label>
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
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>
                  Catatan / Arahan Owner (opsional)
                </label>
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
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleReview(reviewModalReport.id, 'submitted', reviewNotes)}
                  >
                    Unreview
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setReviewModalReport(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleReview(reviewModalReport.id, reviewDecision, reviewNotes)}
                >
                  Simpan Review
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {presentingReport &&
        (() => {
          const deckLocked = isArchivedYear(presentingReport.week_start);
          const allowLiveEdit = !deckLocked && Boolean(isManager);
          return (
            <ReportDeckModal
              mode="weekly"
              report={presentingReport}
              canReview={!deckLocked && Boolean(isOwnerOrAdmin && presentingReport.status !== 'draft')}
              canUseAi={allowLiveEdit}
              onClose={() => setPresentingReport(null)}
              onEdit={
                allowLiveEdit
                  ? () => {
                      const target = presentingReport;
                      setPresentingReport(null);
                      openEdit(target);
                    }
                  : undefined
              }
              onReview={
                !deckLocked && isOwnerOrAdmin
                  ? () => {
                      const target = presentingReport;
                      setPresentingReport(null);
                      openReviewModal(target);
                    }
                  : undefined
              }
              onAddMeetingAction={
                allowLiveEdit ? (item) => handleLiveAddMeetingAction(presentingReport.id, item) : undefined
              }
              onToggleActionStatus={
                allowLiveEdit
                  ? (actionId, status) => handleLiveToggleActionStatus(presentingReport.id, actionId, status)
                  : undefined
              }
              onSaveMeetingNotes={
                allowLiveEdit ? (notes) => handleLiveSaveMeetingNotes(presentingReport.id, notes) : undefined
              }
              onApproveActionItem={
                allowLiveEdit
                  ? (actionId, approved) => handleLiveApproveAction(presentingReport.id, actionId, approved)
                  : undefined
              }
              onApplyAiKpiNotes={
                allowLiveEdit
                  ? (notesByKpi) => handleLiveApplyAiKpiNotes(presentingReport.id, notesByKpi)
                  : undefined
              }
              onAiAnalysisUpdated={
                allowLiveEdit
                  ? (analysis) => handleAiAnalysisUpdated(presentingReport.id, analysis)
                  : undefined
              }
            />
          );
        })()}

      {demoDeckReport && (
        <ReportDeckModal
          mode="weekly"
          isDemo={true}
          initialDeckContext={DEMO_WEEKLY_DECK_CONTEXT}
          report={demoDeckReport}
          canUseAi={true}
          onClose={() => setDemoDeckReport(null)}
          onAddMeetingAction={async (item) => {
            const added = createActionItem({
              title: item.title,
              owner: item.owner || user?.full_name || 'Tim',
              owner_role: item.owner_role || '',
              due_date: item.due_date || '',
              initial_due_date: item.due_date || '',
              kpi_name: item.kpi_name || '',
              source: item.source,
              approved_by: item.source === 'meeting_decision' ? user?.full_name || 'Owner / BM' : '',
              status: 'open',
            });
            setDemoDeckReport((prev) =>
              prev ? { ...prev, action_items: [...normalizeActionItems(prev.action_items), added] } : prev
            );
            showToast('✅ [Demo] Keputusan ditambahkan ke slide (simulasi lokal)');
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
                        ? { proof_url: 'https://contoh-bukti-demo.local', proof_name: 'Bukti_Demo.png' }
                        : {}),
                    }
                  : a
              );
              return { ...prev, action_items: nextActions };
            });
            showToast(`✅ [Demo] Status action diubah ke ${status}`);
          }}
          onSaveMeetingNotes={async (notes) => {
            setDemoDeckReport((prev) => (prev ? { ...prev, meeting_notes: notes } : prev));
            showToast('✅ [Demo] Notulensi Live diperbarui (simulasi lokal)');
          }}
          onApproveActionItem={async (actionId, approved) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextActions = normalizeActionItems(prev.action_items).map((a) =>
                a.id === actionId ? { ...a, approved_by: approved ? user?.full_name || 'BM / Owner' : '' } : a
              );
              return { ...prev, action_items: nextActions };
            });
            showToast(approved ? '✅ [Demo] Usulan Tim disahkan' : '↩️ [Demo] Pengesahan dibatalkan');
          }}
          onApplyAiKpiNotes={async (notesByKpi) => {
            setDemoDeckReport((prev) => {
              if (!prev) return prev;
              const nextKpis = prev.kpis.map((k) => {
                const matched = notesByKpi[k.kpi_name];
                return matched ? { ...k, notes: matched } : k;
              });
              return { ...prev, kpis: nextKpis };
            });
            showToast('✅ [Demo] Catatan AI diterapkan ke Scorecard');
          }}
        />
      )}

      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
    </div>
  );
}
