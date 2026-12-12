'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderKanban,
  Info,
  Layers,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import {
  ROLE_LABELS,
  cn,
  formatMetricValue,
  getBusinessDateISO,
  getMonthOptions,
  getProgressColor,
  parseNum,
  type MetricCategoryType,
  type ProjectStatusValue,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

export interface MonthlyRekapWorkspaceProps {
  initialBrandId?: string;
  initialMonth?: string;
  hideHeader?: boolean;
}

type ActiveTab = 'kpi' | 'activity' | 'okr_project';
type QuarterFilter = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'ALL';
type QuarterValue = 'Q1' | 'Q2' | 'Q3' | 'Q4';

interface AuthUser {
  id: string;
  full_name: string;
  role: string;
  brand_id: string | null;
  brand_name: string | null;
}

interface Brand {
  id: string;
  name: string;
}

interface KpiBulananRow {
  kpi_item_id: string;
  kpi_name: string;
  group: string;
  category: string;
  unit: string;
  unitType: UnitTypeValue;
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  higher_is_better: boolean;
  agg_mode: 'sum' | 'avg';
  target: number;
  target_source: string;
  actual: number | null;
  source_note: string;
  pct: number | null;
  score: number | null;
  score_kind: 'info_only' | 'no_target' | 'no_data' | 'scored';
  status: 'achieved' | 'on_track' | 'at_risk' | 'behind' | 'info' | 'neutral';
  status_label: string;
  days_logged: number;
  p1: number | null;
  p2: number | null;
  p3: number | null;
  p4: number | null;
  breakdown?: { kpi_name: string; actual: number }[];
  aggregateTargetCode: string | null;
  auto_source: string | null;
  auto_source_role: string | null;
}

interface DailyActivityRow {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  unitType: UnitTypeValue;
  agg_mode: 'sum' | 'avg';
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  total_monthly: number;
  days_logged: number;
  auto_source: string | null;
  auto_source_role: string | null;
  aggregateTargetCode: string | null;
  source_note: string;
}

interface OkrRow {
  id: string;
  brand_id: string;
  brand_name: string;
  year: number;
  quarter: QuarterValue;
  objective: string;
  key_result: string;
  kpi_item_id: string | null;
  kpi_name: string | null;
  unit_type: UnitTypeValue;
  target: number;
  actual: number;
  linked_kpi_actual: number | null;
  effective_actual: number;
  progress_pct: number;
  owner_name: string;
  due_date: string | null;
  notes: string | null;
}

interface ProjectRow {
  id: string;
  brand_id: string;
  brand_name: string;
  year: number;
  month_year: string | null;
  name: string;
  deliverable: string;
  status: ProjectStatusValue;
  owner_name: string;
  deadline: string | null;
  kpi_item_id: string | null;
  kpi_name: string | null;
  notes: string | null;
}

interface MetricOkrItem {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  unitType: UnitTypeValue;
  agg_mode: 'sum' | 'avg';
  target: number;
  target_source: string;
  actual: number | null;
  source_note: string;
  days_logged: number;
  auto_source_role: string | null;
}

interface MetricProjectItem {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  unitType: UnitTypeValue;
  agg_mode: 'sum' | 'avg';
  actual: number | null;
  source_note: string;
  days_logged: number;
  auto_source_role: string | null;
}

interface KpiOptionItem {
  id: string;
  name: string;
  unit: string;
  unitType: UnitTypeValue;
  metricCategory: MetricCategoryType;
}

interface MonthlyRekapResponse {
  meta: {
    brand_id: string;
    brand_name: string;
    month_year: string;
    month_label: string;
    year: number;
    month_index: number;
    quarter: QuarterFilter;
    active_quarter: QuarterValue;
    is_archived: boolean;
    has_monthly_report: boolean;
    monthly_report_status: string | null;
    weekly_reports_count: number;
    standups_count: number;
    standup_days: number;
    periods: {
      period: number;
      week_label: string;
      week_start: string;
      week_end: string;
      has_weekly_report: boolean;
    }[];
  };
  summary: {
    overall_score: number | null;
    scored_count: number;
    total_kpi_bulanan: number;
    achieved: number;
    on_track: number;
    at_risk: number;
    behind: number;
    no_target: number;
    no_data: number;
    info_only: number;
  };
  kpi_bulanan: KpiBulananRow[];
  daily_activity: DailyActivityRow[];
  okr_project: {
    okrs: OkrRow[];
    projects: ProjectRow[];
    metric_okrs: MetricOkrItem[];
    metric_projects: MetricProjectItem[];
    kpi_options: KpiOptionItem[];
  };
}

interface OkrFormState {
  id?: string;
  quarter: QuarterValue;
  year: number;
  objective: string;
  key_result: string;
  kpi_item_id: string;
  unit_type: UnitTypeValue;
  target: string;
  actual: string;
  owner_name: string;
  due_date: string;
  notes: string;
}

interface ProjectFormState {
  id?: string;
  name: string;
  deliverable: string;
  status: ProjectStatusValue;
  owner_name: string;
  deadline: string;
  month_year: string;
  kpi_item_id: string;
  notes: string;
}

function getQuarterFromMonthYear(monthYear: string): QuarterValue {
  const m = parseInt((monthYear || '').split('-')[1] || '1', 10);
  if (m <= 3) return 'Q1';
  if (m <= 6) return 'Q2';
  if (m <= 9) return 'Q3';
  return 'Q4';
}

function buildMonthOptions(): { month_year: string; month_label: string }[] {
  const base = getMonthOptions(18);
  const map = new Map<string, string>();
  for (const m of base) {
    map.set(m.month_year, m.month_label);
  }
  for (const year of [2026, 2027]) {
    for (let m = 0; m < 12; m++) {
      const d = new Date(year, m, 1);
      const my = format(d, 'yyyy-MM');
      if (!map.has(my)) {
        map.set(my, format(d, 'MMMM yyyy', { locale: idLocale }));
      }
    }
  }
  return Array.from(map.entries())
    .map(([month_year, month_label]) => ({ month_year, month_label }))
    .sort((a, b) => b.month_year.localeCompare(a.month_year));
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatSourceNote(note: string): string {
  switch (note) {
    case 'monthly_report':
      return 'MRM Final';
    case 'weekly_reports':
      return 'Akumulasi WRM';
    case 'auto_aggregate':
      return 'Auto Aggregate';
    case 'live_standup':
      return 'Daily Sprint';
    default:
      return 'Belum Ada Data';
  }
}

const GROUP_OPTIONS: SearchableOption[] = [
  { value: '', label: 'Semua Kelompok' },
  { value: 'Sales', label: 'Sales' },
  { value: 'Ads', label: 'Ads' },
  { value: 'Medsos', label: 'Medsos' },
  { value: 'Creative Output', label: 'Creative Output' },
  { value: 'Lainnya', label: 'Lainnya' },
];

const ROLE_FILTER_OPTIONS: SearchableOption[] = [
  { value: '', label: 'Semua Role / Divisi' },
  { value: 'brand_manager', label: 'Brand Manager' },
  { value: 'admin_marketplace', label: 'Admin Marketplace' },
  { value: 'public_relation', label: 'Public Relation' },
  { value: 'creative', label: 'Creative' },
  { value: 'rnd', label: 'R&D' },
];

const QUARTER_FILTER_OPTIONS: SearchableOption[] = [
  { value: 'Q1', label: 'Q1 (Jan – Mar)' },
  { value: 'Q2', label: 'Q2 (Apr – Jun)' },
  { value: 'Q3', label: 'Q3 (Jul – Sep)' },
  { value: 'Q4', label: 'Q4 (Okt – Des)' },
  { value: 'ALL', label: 'Semua Kuartal (Q1–Q4)' },
];

const QUARTER_FORM_OPTIONS: SearchableOption[] = [
  { value: 'Q1', label: 'Q1 (Jan – Mar)' },
  { value: 'Q2', label: 'Q2 (Apr – Jun)' },
  { value: 'Q3', label: 'Q3 (Jul – Sep)' },
  { value: 'Q4', label: 'Q4 (Okt – Des)' },
];

const UNIT_TYPE_OPTIONS: SearchableOption[] = [
  { value: 'INTEGER', label: 'Angka Bulat (INTEGER)', badge: '123' },
  { value: 'CURRENCY', label: 'Rupiah (CURRENCY)', badge: 'Rp' },
  { value: 'PERCENT', label: 'Persentase (PERCENT)', badge: '%' },
  { value: 'DECIMAL', label: 'Desimal / Rasio (DECIMAL)', badge: 'x' },
];

const PROJECT_FILTER_OPTIONS: SearchableOption[] = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'DONE', label: 'Done' },
];

const PROJECT_STATUS_OPTIONS: SearchableOption[] = [
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'DONE', label: 'Done' },
];

const PROJECT_STATUS_LABELS: Record<ProjectStatusValue, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  DONE: 'Done',
};

function getKpiBadgeClass(row: KpiBulananRow): string {
  if (row.score_kind === 'info_only' || row.score_kind === 'no_target' || row.score_kind === 'no_data') {
    return 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800/80 dark:text-neutral-200 dark:border-neutral-700';
  }
  switch (row.status) {
    case 'achieved':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/50';
    case 'on_track':
      return 'bg-green-100 text-green-800 border-green-300 dark:bg-emerald-950/45 dark:text-emerald-200 dark:border-emerald-700/40';
    case 'at_risk':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700/50';
    case 'behind':
      return 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-700/50';
    default:
      return 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800/80 dark:text-neutral-200 dark:border-neutral-700';
  }
}

function getRoleBadgeClass(role: string | null): string {
  switch (role) {
    case 'brand_manager':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700/50';
    case 'admin_marketplace':
      return 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700/50';
    case 'public_relation':
      return 'bg-pink-100 text-pink-900 border-pink-300 dark:bg-pink-950/60 dark:text-pink-200 dark:border-pink-700/50';
    case 'creative':
      return 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-700/50';
    case 'rnd':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700/50';
    default:
      return 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700';
  }
}

export default function MonthlyRekapWorkspace(props?: MonthlyRekapWorkspaceProps) {
  const { initialBrandId, initialMonth, hideHeader = false } = props || {};
  const monthOptions = useMemo(() => buildMonthOptions(), []);
  const currentMonth = getBusinessDateISO().slice(0, 7);
  const defaultMonth = initialMonth || (monthOptions.some((m) => m.month_year === currentMonth) ? currentMonth : monthOptions[0]?.month_year || '2026-01');

  const [user, setUser] = useState<AuthUser | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState<string>(initialBrandId || '');
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [quarterFilter, setQuarterFilter] = useState<QuarterFilter>(() => getQuarterFromMonthYear(defaultMonth));
  const [activeTab, setActiveTab] = useState<ActiveTab>('kpi');

  const [data, setData] = useState<MonthlyRekapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const lastExportAtRef = useRef<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Tab 1 filters
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [kpiSearch, setKpiSearch] = useState<string>('');

  // Tab 2 filters
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [activitySearch, setActivitySearch] = useState<string>('');

  // Tab 3 filters & inline edits
  const [projectStatusFilter, setProjectStatusFilter] = useState<string>('ALL');
  const [updatingProjectId, setUpdatingProjectId] = useState<string | null>(null);
  const [inlineOkrId, setInlineOkrId] = useState<string | null>(null);
  const [inlineOkrActual, setInlineOkrActual] = useState<string>('');
  const [savingInlineOkr, setSavingInlineOkr] = useState<boolean>(false);

  // OKR Modal
  const [okrModalOpen, setOkrModalOpen] = useState<boolean>(false);
  const [okrSaving, setOkrSaving] = useState<boolean>(false);
  const [okrForm, setOkrForm] = useState<OkrFormState>({
    quarter: getQuarterFromMonthYear(defaultMonth),
    year: parseInt(defaultMonth.slice(0, 4), 10) || 2026,
    objective: '',
    key_result: '',
    kpi_item_id: '',
    unit_type: 'INTEGER',
    target: '',
    actual: '',
    owner_name: '',
    due_date: '',
    notes: '',
  });

  // Project Modal
  const [projectModalOpen, setProjectModalOpen] = useState<boolean>(false);
  const [projectSaving, setProjectSaving] = useState<boolean>(false);
  const [projectForm, setProjectForm] = useState<ProjectFormState>({
    name: '',
    deliverable: '',
    status: 'TODO',
    owner_name: '',
    deadline: '',
    month_year: defaultMonth,
    kpi_item_id: '',
    notes: '',
  });

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'okr' | 'project'; id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/auth/me').then((r) => (r.ok ? r.json() : { user: null })),
      fetch('/api/brands?status=active').then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([meRes, brandList]) => {
        if (cancelled) return;
        const authUser: AuthUser | null = meRes?.user || null;
        const list: Brand[] = Array.isArray(brandList) ? brandList : [];
        setUser(authUser);
        setBrands(list);

        if (authUser && !['owner', 'admin'].includes(authUser.role) && authUser.brand_id) {
          setSelectedBrandId(authUser.brand_id);
        } else if (initialBrandId && list.some((b) => b.id === initialBrandId)) {
          setSelectedBrandId(initialBrandId);
        } else if (authUser?.brand_id && list.some((b) => b.id === authUser.brand_id)) {
          setSelectedBrandId(authUser.brand_id);
        } else if (list.length > 0) {
          setSelectedBrandId((prev) => prev || list[0].id);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Gagal memuat data pengguna & brand.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initialBrandId]);

  const loadRekap = useCallback(async () => {
    if (!selectedBrandId || !selectedMonth) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({
        brand_id: selectedBrandId,
        month_year: selectedMonth,
        quarter: quarterFilter,
      });
      const res = await fetch(`/api/monthly-rekap?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Gagal memuat rekap bulanan.');
        setData(null);
      } else {
        setData(json as MonthlyRekapResponse);
      }
    } catch {
      setErrorMsg('Terjadi kesalahan jaringan saat memuat rekap.');
    } finally {
      setLoading(false);
    }
  }, [selectedBrandId, selectedMonth, quarterFilter]);

  useEffect(() => {
    if (selectedBrandId && selectedMonth) {
      loadRekap();
    }
  }, [selectedBrandId, selectedMonth, quarterFilter, loadRekap]);

  const userRole = user?.role || '';
  const isPrivileged = Boolean(user && ['owner', 'admin'].includes(user.role));
  const canManageOkr = ['owner', 'admin', 'brand_manager'].includes(userRole);
  const canManageProject = ['owner', 'admin', 'brand_manager'].includes(userRole);
  const canUpdateProjectProgress = true;
  const isArchived = Boolean(data?.meta?.is_archived);
  const selectedYear = parseInt(selectedMonth.slice(0, 4), 10) || 2026;

  const brandOptions = useMemo<SearchableOption[]>(() => {
    if (brands.length > 0) {
      return brands.map((b) => ({ value: b.id, label: b.name }));
    }
    if (user?.brand_id && user?.brand_name) {
      return [{ value: user.brand_id, label: user.brand_name }];
    }
    return [];
  }, [brands, user]);

  const monthSelectOptions = useMemo<SearchableOption[]>(
    () =>
      monthOptions.map((m) => ({
        value: m.month_year,
        label: m.month_label,
        subtitle: m.month_year,
      })),
    [monthOptions]
  );

  const kpiSelectOptions = useMemo<SearchableOption[]>(() => {
    const opts = data?.okr_project?.kpi_options || [];
    return opts.map((k) => ({
      value: k.id,
      label: k.name,
      badge: k.metricCategory,
      subtitle: `Satuan: ${k.unitType}`,
    }));
  }, [data]);

  const filteredKpis = useMemo(() => {
    const rows = data?.kpi_bulanan || [];
    const q = kpiSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (groupFilter && r.group !== groupFilter) return false;
      if (q && !`${r.kpi_name} ${r.group}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, groupFilter, kpiSearch]);

  const filteredActivities = useMemo(() => {
    const rows = data?.daily_activity || [];
    const q = activitySearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (roleFilter && (r.auto_source_role || '') !== roleFilter) return false;
      if (q) {
        const roleLabel = r.auto_source_role ? ROLE_LABELS[r.auto_source_role] || r.auto_source_role : '';
        if (!`${r.kpi_name} ${roleLabel}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [data, roleFilter, activitySearch]);

  const filteredProjects = useMemo(() => {
    const rows = data?.okr_project?.projects || [];
    if (projectStatusFilter === 'ALL') return rows;
    return rows.filter((p) => p.status === projectStatusFilter);
  }, [data, projectStatusFilter]);

  function handleMonthChange(nextMonth: string) {
    setSelectedMonth(nextMonth);
    if (quarterFilter !== 'ALL') {
      setQuarterFilter(getQuarterFromMonthYear(nextMonth));
    }
  }

  function handleExportCsv(e?: React.MouseEvent<HTMLButtonElement>) {
    e?.currentTarget?.blur();
    if (!data) return;
    const now = Date.now();
    if (exportingCsv || now - lastExportAtRef.current < 1500) return;
    lastExportAtRef.current = now;
    setExportingCsv(true);

    const brandSlug = (data.meta.brand_name || 'Brand').replace(/[^a-zA-Z0-9_-]+/g, '_');
    let filename = `Rekap_${brandSlug}_${selectedMonth}.csv`;
    let lines: string[][] = [];

    if (activeTab === 'kpi') {
      filename = `Rekap_KPI_Bulanan_${brandSlug}_${selectedMonth}.csv`;
      lines = [
        ['KPI', 'Kelompok', 'Kategori', 'Arah Skor', 'Target Bulanan', 'Aktual Bulanan', 'Capaian (%)', 'Score', 'Status', 'P1', 'P2', 'P3', 'P4', 'Hari Terisi', 'Sumber'],
        ...filteredKpis.map((r) => [
          r.kpi_name,
          r.group,
          r.metricCategory,
          r.scoringDirection,
          r.target > 0 ? formatMetricValue(r.target, r.unitType, r.kpi_name) : '-',
          r.actual !== null ? formatMetricValue(r.actual, r.unitType, r.kpi_name) : '-',
          r.score_kind === 'scored' && r.pct !== null ? `${r.pct}%` : '-',
          r.score_kind === 'scored' && r.score !== null ? String(r.score) : '-',
          r.status_label,
          r.p1 !== null ? formatMetricValue(r.p1, r.unitType, r.kpi_name) : '-',
          r.p2 !== null ? formatMetricValue(r.p2, r.unitType, r.kpi_name) : '-',
          r.p3 !== null ? formatMetricValue(r.p3, r.unitType, r.kpi_name) : '-',
          r.p4 !== null ? formatMetricValue(r.p4, r.unitType, r.kpi_name) : '-',
          String(r.days_logged),
          formatSourceNote(r.source_note),
        ]),
      ];
    } else if (activeTab === 'activity') {
      filename = `Rekap_Daily_Activity_${brandSlug}_${selectedMonth}.csv`;
      lines = [
        ['Metrik Aktivitas', 'Divisi / Role', 'P1', 'P2', 'P3', 'P4', 'Total Bulan Ini', 'Hari Terisi', 'Kontribusi'],
        ...filteredActivities.map((r) => [
          r.kpi_name,
          r.auto_source_role ? ROLE_LABELS[r.auto_source_role] || r.auto_source_role : '-',
          formatMetricValue(r.p1, 'INTEGER', r.kpi_name),
          formatMetricValue(r.p2, 'INTEGER', r.kpi_name),
          formatMetricValue(r.p3, 'INTEGER', r.kpi_name),
          formatMetricValue(r.p4, 'INTEGER', r.kpi_name),
          formatMetricValue(r.total_monthly, 'INTEGER', r.kpi_name),
          String(r.days_logged),
          r.aggregateTargetCode === 'TOTAL_KONTEN_PUBLISH' ? 'Total Konten Publish' : '-',
        ]),
      ];
    } else {
      filename = `Rekap_OKR_Project_${brandSlug}_${selectedYear}_${quarterFilter}.csv`;
      lines = [
        ['Tipe', 'Kuartal / Status', 'Judul / Objective', 'Key Result / Deliverable', 'Target', 'Aktual', 'Progress (%)', 'Owner', 'Tenggat / Deadline'],
        ...(data.okr_project.okrs || []).map((o) => [
          'OKR',
          o.quarter,
          o.objective,
          o.key_result,
          formatMetricValue(o.target, o.unit_type),
          formatMetricValue(o.effective_actual, o.unit_type),
          `${Math.max(0, Math.min(100, o.progress_pct))}%`,
          o.owner_name || '-',
          o.due_date || '-',
        ]),
        ...filteredProjects.map((p) => [
          'PROJECT',
          PROJECT_STATUS_LABELS[p.status],
          p.name,
          p.deliverable || '-',
          '-',
          '-',
          '-',
          p.owner_name || '-',
          p.deadline || '-',
        ]),
      ];
    }

    const csvContent = '\uFEFF' + lines.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    window.setTimeout(() => setExportingCsv(false), 1500);
    showToast('success', `File ${filename} berhasil diunduh.`);
  }

  function openNewOkrModal(prefill?: MetricOkrItem) {
    const q: QuarterValue = quarterFilter === 'ALL' ? data?.meta?.active_quarter || getQuarterFromMonthYear(selectedMonth) : quarterFilter;
    setOkrForm({
      quarter: q,
      year: selectedYear,
      objective: prefill ? `Optimalkan ${prefill.kpi_name}` : '',
      key_result: prefill ? `${prefill.kpi_name} mencapai target kuartalan` : '',
      kpi_item_id: prefill?.kpi_item_id || '',
      unit_type: prefill?.unitType || 'INTEGER',
      target: prefill && prefill.target > 0 ? String(prefill.target) : '',
      actual: prefill && prefill.actual !== null ? String(prefill.actual) : '',
      owner_name: prefill?.auto_source_role ? ROLE_LABELS[prefill.auto_source_role] || '' : '',
      due_date: '',
      notes: '',
    });
    setOkrModalOpen(true);
  }

  function openEditOkrModal(okr: OkrRow) {
    setOkrForm({
      id: okr.id,
      quarter: okr.quarter,
      year: okr.year,
      objective: okr.objective,
      key_result: okr.key_result,
      kpi_item_id: okr.kpi_item_id || '',
      unit_type: okr.unit_type || 'INTEGER',
      target: okr.target ? String(okr.target) : '',
      actual: okr.actual ? String(okr.actual) : '',
      owner_name: okr.owner_name || '',
      due_date: okr.due_date || '',
      notes: okr.notes || '',
    });
    setOkrModalOpen(true);
  }

  async function submitOkrForm(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBrandId) return;
    if (!okrForm.objective.trim() || !okrForm.key_result.trim()) {
      showToast('error', 'Objective dan Key Result wajib diisi.');
      return;
    }

    setOkrSaving(true);
    try {
      const payload = {
        ...(okrForm.id ? { id: okrForm.id } : { brand_id: selectedBrandId }),
        year: okrForm.year,
        quarter: okrForm.quarter,
        objective: okrForm.objective.trim(),
        key_result: okrForm.key_result.trim(),
        kpi_item_id: okrForm.kpi_item_id || null,
        unit_type: okrForm.unit_type,
        target: parseNum(okrForm.target),
        actual: parseNum(okrForm.actual),
        owner_name: okrForm.owner_name.trim(),
        due_date: okrForm.due_date || null,
        notes: okrForm.notes.trim() || null,
      };
      const res = await fetch('/api/okrs', {
        method: okrForm.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Gagal menyimpan OKR.');
        return;
      }
      setOkrModalOpen(false);
      showToast('success', okrForm.id ? 'OKR berhasil diperbarui.' : 'OKR baru berhasil ditambahkan.');
      await loadRekap();
    } finally {
      setOkrSaving(false);
    }
  }

  async function saveInlineOkrActual(okr: OkrRow) {
    setSavingInlineOkr(true);
    try {
      const res = await fetch('/api/okrs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: okr.id, actual: parseNum(inlineOkrActual) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Gagal update aktual OKR.');
        return;
      }
      setInlineOkrId(null);
      showToast('success', 'Aktual OKR diperbarui.');
      await loadRekap();
    } finally {
      setSavingInlineOkr(false);
    }
  }

  function openNewProjectModal(prefill?: MetricProjectItem) {
    setProjectForm({
      name: prefill ? prefill.kpi_name : '',
      deliverable: prefill ? `Output ${prefill.kpi_name} bulan ${data?.meta?.month_label || selectedMonth}` : '',
      status: 'TODO',
      owner_name: prefill?.auto_source_role ? ROLE_LABELS[prefill.auto_source_role] || '' : '',
      deadline: '',
      month_year: selectedMonth,
      kpi_item_id: prefill?.kpi_item_id || '',
      notes: '',
    });
    setProjectModalOpen(true);
  }

  function openEditProjectModal(proj: ProjectRow) {
    setProjectForm({
      id: proj.id,
      name: proj.name,
      deliverable: proj.deliverable || '',
      status: proj.status,
      owner_name: proj.owner_name || '',
      deadline: proj.deadline || '',
      month_year: proj.month_year || selectedMonth,
      kpi_item_id: proj.kpi_item_id || '',
      notes: proj.notes || '',
    });
    setProjectModalOpen(true);
  }

  async function submitProjectForm(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBrandId) return;
    if (!projectForm.name.trim()) {
      showToast('error', 'Nama project wajib diisi.');
      return;
    }

    setProjectSaving(true);
    try {
      const payload = {
        ...(projectForm.id ? { id: projectForm.id } : { brand_id: selectedBrandId, year: selectedYear }),
        name: projectForm.name.trim(),
        deliverable: projectForm.deliverable.trim(),
        status: projectForm.status,
        owner_name: projectForm.owner_name.trim(),
        deadline: projectForm.deadline || null,
        month_year: projectForm.month_year || selectedMonth,
        kpi_item_id: projectForm.kpi_item_id || null,
        notes: projectForm.notes.trim() || null,
      };
      const res = await fetch('/api/projects', {
        method: projectForm.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Gagal menyimpan project.');
        return;
      }
      setProjectModalOpen(false);
      showToast('success', projectForm.id ? 'Project berhasil diperbarui.' : 'Project baru berhasil ditambahkan.');
      await loadRekap();
    } finally {
      setProjectSaving(false);
    }
  }

  async function handleInlineProjectStatusChange(projectId: string, nextStatus: ProjectStatusValue) {
    setUpdatingProjectId(projectId);
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: projectId, status: nextStatus }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Gagal mengubah status project.');
        return;
      }
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          okr_project: {
            ...prev.okr_project,
            projects: prev.okr_project.projects.map((p) => (p.id === projectId ? { ...p, status: nextStatus } : p)),
          },
        };
      });
      showToast('success', `Status project diubah ke ${PROJECT_STATUS_LABELS[nextStatus]}.`);
    } finally {
      setUpdatingProjectId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const endpoint = deleteTarget.type === 'okr' ? '/api/okrs' : '/api/projects';
      const res = await fetch(`${endpoint}?id=${encodeURIComponent(deleteTarget.id)}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Gagal menghapus data.');
        return;
      }
      setDeleteTarget(null);
      showToast('success', `${deleteTarget.type === 'okr' ? 'OKR' : 'Project'} berhasil dihapus.`);
      await loadRekap();
    } finally {
      setDeleting(false);
    }
  }

  const summary = data?.summary;
  const periods = data?.meta?.periods || [];

  return (
    <div className="space-y-6">
      {/* Header & Top Controls */}
      <div className="flex flex-col gap-4">
        {!hideHeader && (
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-widest text-[#7A5223] dark:text-[#D7AF7C]">
                <Layers className="w-3.5 h-3.5" />
                <span>Rekap Kinerja Bulanan</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                Rekap KPI Bulanan
              </h1>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
                Pemisahan scorecard KPI utama, progres Daily Sprint harian, serta OKR kuartalan &amp; project brand.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {canManageOkr && (
                <Link
                  href="/monthly-report"
                  className="btn btn-secondary btn-sm text-neutral-800 dark:text-neutral-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Monthly Report
                </Link>
              )}
              <button
                type="button"
                onClick={(e) => handleExportCsv(e)}
                onKeyDown={(e) => {
                  if (e.repeat) e.preventDefault();
                }}
                disabled={!data || exportingCsv}
                className="btn btn-secondary btn-sm text-neutral-800 dark:text-neutral-100"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingCsv ? 'Mengunduh...' : 'Export CSV'}
              </button>
              <button
                type="button"
                onClick={loadRekap}
                disabled={loading || !selectedBrandId}
                className="btn btn-primary btn-sm"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                Refresh
              </button>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <SearchableSelect
                label="Brand"
                options={brandOptions}
                value={selectedBrandId}
                onChange={setSelectedBrandId}
                placeholder="Pilih brand..."
                searchPlaceholder="Cari brand..."
                disabled={!isPrivileged}
              />
            </div>
            <div className="lg:col-span-4">
              <SearchableSelect
                label="Bulan & Tahun"
                options={monthSelectOptions}
                value={selectedMonth}
                onChange={handleMonthChange}
                placeholder="Pilih bulan..."
                searchPlaceholder="Cari bulan atau tahun (2026/2027)..."
              />
            </div>
            <div className="lg:col-span-4 flex flex-wrap items-center justify-between lg:justify-end gap-2">
              {data?.meta && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-mono font-medium',
                      data.meta.has_monthly_report
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/50'
                        : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
                    )}
                  >
                    {data.meta.has_monthly_report ? `MRM: ${data.meta.monthly_report_status}` : 'Live Rekap'}
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1.5 rounded-lg border font-mono bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                    {data.meta.weekly_reports_count}/4 WRM · {data.meta.standup_days} hari sprint
                  </span>
                </div>
              )}
              {hideHeader && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => handleExportCsv(e)}
                    onKeyDown={(e) => {
                      if (e.repeat) e.preventDefault();
                    }}
                    disabled={!data || exportingCsv}
                    className="btn btn-secondary btn-sm"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingCsv ? 'Mengunduh...' : 'Export CSV'}
                  </button>
                  <button
                    type="button"
                    onClick={loadRekap}
                    disabled={loading || !selectedBrandId}
                    className="btn btn-primary btn-sm"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                    Refresh
                  </button>
                </div>
              )}
            </div>
          </div>

          {!isPrivileged && user?.brand_name && (
            <div className="mt-2.5 text-xs text-neutral-600 dark:text-neutral-400">
              Brand terkunci sesuai akun ({ROLE_LABELS[user.role] || user.role}): <strong className="text-neutral-900 dark:text-neutral-200">{user.brand_name}</strong>
            </div>
          )}
        </div>
      </div>

      {isArchived && (
        <div className="rounded-xl px-4 py-3 border border-[#7A5223]/30 dark:border-[#D7AF7C]/40 bg-[#F7F0E5] dark:bg-[#2A2216] text-[#7A5223] dark:text-[#E6C495] text-sm flex items-center gap-2.5">
          <Archive className="w-4 h-4 shrink-0" />
          <span>
            <strong>Arsip Tahun {selectedYear} (Read-Only):</strong> Data OKR dan Project pada tahun yang diarsipkan tidak dapat diubah.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl px-4 py-3 border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 3-Tab Navigation */}
      <div
        role="tablist"
        aria-label="Kategori Rekap KPI Bulanan"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-xl bg-neutral-100 dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800"
      >
        {[
          {
            id: 'kpi' as const,
            title: 'KPI Bulanan',
            sub: 'Scorecard MRM — Jaga Aman',
            icon: Target,
            count: data?.kpi_bulanan?.length ?? null,
          },
          {
            id: 'activity' as const,
            title: 'Daily Activity',
            sub: 'Progres Sprint Harian',
            icon: Activity,
            count: data?.daily_activity?.length ?? null,
          },
          {
            id: 'okr_project' as const,
            title: 'OKR & Project',
            sub: 'Misi 90 Hari & Inisiatif',
            icon: FolderKanban,
            count: data
              ? (data.okr_project.okrs?.length || 0) + (data.okr_project.projects?.length || 0)
              : null,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center justify-between gap-3 px-4 py-3 rounded-lg text-left transition-all border',
                active
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#7A5223]/40 dark:border-[#D7AF7C]/60 shadow-sm'
                  : 'border-transparent hover:bg-white/60 dark:hover:bg-white/5 text-neutral-600 dark:text-neutral-400'
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                    active
                      ? 'bg-[#F7F0E5] text-[#7A5223] dark:bg-[#D7AF7C]/20 dark:text-[#D7AF7C]'
                      : 'bg-neutral-200/70 text-neutral-600 dark:bg-white/5 dark:text-neutral-400'
                  )}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div
                    className={cn(
                      'text-sm font-bold truncate',
                      active ? 'text-neutral-900 dark:text-white' : 'text-neutral-700 dark:text-neutral-300'
                    )}
                  >
                    {tab.title}
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {tab.sub}
                  </div>
                </div>
              </div>
              {tab.count !== null && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-xs font-mono font-bold shrink-0',
                    active
                      ? 'bg-[#F7F0E5] text-[#7A5223] dark:bg-[#D7AF7C]/20 dark:text-[#D7AF7C]'
                      : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="card space-y-3 bg-white dark:bg-[#0D0D0D]">
          <div className="skeleton h-8 w-64" />
          <div className="skeleton h-48 w-full" />
        </div>
      )}

      {/* TAB 1: KPI BULANAN */}
      {data && activeTab === 'kpi' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Overall Score
              </div>
              <div
                className="text-2xl sm:text-3xl font-mono font-bold mt-1.5 tabular-nums"
                style={{
                  color:
                    summary && summary.overall_score !== null
                      ? getProgressColor(summary.overall_score)
                      : undefined,
                }}
              >
                {summary && summary.overall_score !== null ? `${summary.overall_score}%` : '—'}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                {summary?.scored_count || 0} KPI bertarget dinilai
              </div>
            </div>

            <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Achieved / On Track
              </div>
              <div className="text-2xl sm:text-3xl font-mono font-bold mt-1.5 tabular-nums text-emerald-700 dark:text-emerald-400">
                {summary?.achieved ?? 0} / {summary?.on_track ?? 0}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                {summary?.achieved ?? 0} tercapai · {summary?.on_track ?? 0} on track
              </div>
            </div>

            <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                At Risk / Behind
              </div>
              <div
                className={cn(
                  'text-2xl sm:text-3xl font-mono font-bold mt-1.5 tabular-nums',
                  (summary?.at_risk ?? 0) + (summary?.behind ?? 0) > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                )}
              >
                {(summary?.at_risk ?? 0) + (summary?.behind ?? 0)}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                {summary?.at_risk ?? 0} at risk · {summary?.behind ?? 0} behind
              </div>
            </div>

            <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Target Belum Diisi
              </div>
              <div className="text-2xl sm:text-3xl font-mono font-bold mt-1.5 tabular-nums text-neutral-800 dark:text-neutral-200">
                {summary?.no_target ?? 0}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                {summary?.no_data ?? 0} belum ada data · {summary?.info_only ?? 0} info referensi
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="card !p-4 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {GROUP_OPTIONS.map((g) => {
                  const active = groupFilter === g.value;
                  return (
                    <button
                      key={g.value || 'all'}
                      type="button"
                      onClick={() => setGroupFilter(g.value)}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                        active
                          ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C]'
                          : 'bg-neutral-100 text-neutral-700 border-neutral-200 hover:bg-neutral-200 dark:bg-[#151515] dark:text-neutral-300 dark:border-neutral-800 dark:hover:bg-white/10'
                      )}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="w-full md:w-52">
                  <SearchableSelect
                    options={GROUP_OPTIONS}
                    value={groupFilter}
                    onChange={setGroupFilter}
                    placeholder="Kelompok KPI..."
                    searchPlaceholder="Cari kelompok..."
                  />
                </div>
                <div className="relative flex-1 md:w-60">
                  <Search className="w-4 h-4 text-neutral-500 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={kpiSearch}
                    onChange={(e) => setKpiSearch(e.target.value)}
                    placeholder="Cari nama KPI..."
                    aria-label="Cari nama KPI"
                    className="input !pl-9 !py-2 min-h-[42px] bg-white dark:bg-[#141414]"
                  />
                </div>
              </div>
            </div>

            {/* KPI Bulanan Table */}
            <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
              <table className="table min-w-[820px]">
                <thead>
                  <tr>
                    <th>Metrik KPI</th>
                    <th>Kelompok</th>
                    <th className="!text-right">Target Bulanan</th>
                    <th className="!text-right">Aktual Bulanan</th>
                    <th>Pencapaian</th>
                    <th className="!text-center">Status</th>
                    <th>P1 – P4</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKpis.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-neutral-500 dark:text-neutral-400">
                        Tidak ada metrik KPI yang cocok dengan filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredKpis.map((row) => {
                      const isInfoOnly = row.metricCategory === 'INFO_ONLY';
                      const isScored = row.score_kind === 'scored';
                      const isLowerBetter = row.scoringDirection === 'LOWER_IS_BETTER';
                      const isOverLowerBetter = isLowerBetter && (row.actual ?? 0) > row.target;
                      const barColor = isLowerBetter
                        ? isOverLowerBetter
                          ? '#EF4444'
                          : '#10B981'
                        : getProgressColor(row.score ?? 0);
                      const barWidth = isLowerBetter
                        ? 100
                        : Math.max(0, Math.min(100, row.score ?? 0));

                      return (
                        <tr key={row.kpi_item_id}>
                          <td className="align-top">
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100 flex flex-wrap items-center gap-1.5">
                              <span>{row.kpi_name}</span>
                              {isLowerBetter && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/35">
                                  ≤ Target Lebih Baik
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono">
                              Mode: {row.agg_mode === 'avg' ? 'Rata-rata' : 'Total'} · {formatSourceNote(row.source_note)}
                            </div>
                            {row.breakdown && row.breakdown.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {row.breakdown.map((b) => (
                                  <span
                                    key={b.kpi_name}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-[#171717] dark:text-neutral-300 dark:border-neutral-800"
                                  >
                                    {b.kpi_name.replace(/^Upload\s+/i, '')}:{' '}
                                    <strong className="ml-1 text-neutral-900 dark:text-white">
                                      {formatMetricValue(b.actual, 'INTEGER', b.kpi_name)}
                                    </strong>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td className="align-top">
                            <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/5 dark:text-neutral-300 dark:border-white/10">
                              {row.group}
                            </span>
                          </td>

                          <td className="text-right font-mono align-top text-neutral-700 dark:text-neutral-300">
                            {row.target > 0 ? formatMetricValue(row.target, row.unitType, row.kpi_name) : '—'}
                          </td>

                          <td className="text-right font-mono font-bold align-top text-neutral-900 dark:text-white">
                            {row.actual !== null ? formatMetricValue(row.actual, row.unitType, row.kpi_name) : '—'}
                          </td>

                          <td className="align-top min-w-[165px]">
                            {isInfoOnly ? (
                              <span className="inline-flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                                <Info className="w-3.5 h-3.5" />
                                Referensi (tanpa skor)
                              </span>
                            ) : !isScored ? (
                              <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">—</span>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <div className="w-24 h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden shrink-0">
                                    <div
                                      className="h-full rounded-full transition-all"
                                      style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                                    />
                                  </div>
                                  <span
                                    className="font-mono text-xs font-bold tabular-nums"
                                    style={{ color: barColor }}
                                  >
                                    {row.pct ?? 0}%
                                  </span>
                                </div>
                                {isLowerBetter && (
                                  <div className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                                    Skor efektif: {row.score ?? 0}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="text-center align-top">
                            <span className={cn('badge', getKpiBadgeClass(row))}>
                              {isInfoOnly ? 'Info Referensi' : row.status_label}
                            </span>
                          </td>

                          <td className="align-top">
                            <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 space-y-0.5 whitespace-nowrap">
                              <div>
                                P1: {row.p1 !== null ? formatMetricValue(row.p1, row.unitType, row.kpi_name) : '—'} · P2:{' '}
                                {row.p2 !== null ? formatMetricValue(row.p2, row.unitType, row.kpi_name) : '—'}
                              </div>
                              <div>
                                P3: {row.p3 !== null ? formatMetricValue(row.p3, row.unitType, row.kpi_name) : '—'} · P4:{' '}
                                {row.p4 !== null ? formatMetricValue(row.p4, row.unitType, row.kpi_name) : '—'}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {periods.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                <span>Periode bulan ini:</span>
                {periods.map((pd) => (
                  <span
                    key={pd.week_label}
                    className={cn(
                      'px-2 py-0.5 rounded border',
                      pd.has_weekly_report
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50'
                        : 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-[#151515] dark:text-neutral-400 dark:border-neutral-800'
                    )}
                  >
                    P{pd.period}: {pd.week_start.slice(8, 10)}–{pd.week_end.slice(8, 10)} {pd.has_weekly_report ? '✓ WRM' : '(Sprint)'}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DAILY ACTIVITY */}
      {data && activeTab === 'activity' && (
        <div className="card !p-4 sm:!p-5 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-neutral-900 dark:text-white">
                Progres Sprint Harian (Tanpa Target Bulanan &amp; Skor)
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Menampilkan total output operasional harian dari Daily Sprint per periode P1–P4. Metrik upload konten otomatis menyumbang ke Total Konten Publish.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto">
              <div className="w-full sm:w-56">
                <SearchableSelect
                  options={ROLE_FILTER_OPTIONS}
                  value={roleFilter}
                  onChange={setRoleFilter}
                  placeholder="Semua Role..."
                  searchPlaceholder="Cari divisi/role..."
                />
              </div>
              <div className="relative w-full sm:w-60">
                <Search className="w-4 h-4 text-neutral-500 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  placeholder="Cari aktivitas..."
                  aria-label="Cari metrik aktivitas"
                  className="input !pl-9 !py-2 min-h-[42px] bg-white dark:bg-[#141414]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
            <table className="table min-w-[780px]">
              <thead>
                <tr>
                  <th>Metrik Aktivitas</th>
                  <th>Divisi / Role</th>
                  <th className="!text-right">P1</th>
                  <th className="!text-right">P2</th>
                  <th className="!text-right">P3</th>
                  <th className="!text-right">P4</th>
                  <th className="!text-right">Total Bulan Ini</th>
                  <th className="!text-center">Hari Terisi</th>
                  <th>Kontribusi</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivities.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-10 text-neutral-500 dark:text-neutral-400">
                      Belum ada metrik aktivitas harian untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredActivities.map((row) => {
                    const roleLabel = row.auto_source_role
                      ? ROLE_LABELS[row.auto_source_role] || row.auto_source_role
                      : 'Umum';
                    return (
                      <tr key={row.kpi_item_id}>
                        <td className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {row.kpi_name}
                        </td>
                        <td>
                          <span className={cn('badge', getRoleBadgeClass(row.auto_source_role))}>
                            {roleLabel}
                          </span>
                        </td>
                        <td className="text-right font-mono text-neutral-700 dark:text-neutral-300">
                          {formatMetricValue(row.p1, 'INTEGER', row.kpi_name)}
                        </td>
                        <td className="text-right font-mono text-neutral-700 dark:text-neutral-300">
                          {formatMetricValue(row.p2, 'INTEGER', row.kpi_name)}
                        </td>
                        <td className="text-right font-mono text-neutral-700 dark:text-neutral-300">
                          {formatMetricValue(row.p3, 'INTEGER', row.kpi_name)}
                        </td>
                        <td className="text-right font-mono text-neutral-700 dark:text-neutral-300">
                          {formatMetricValue(row.p4, 'INTEGER', row.kpi_name)}
                        </td>
                        <td className="text-right font-mono font-bold text-neutral-900 dark:text-white">
                          {formatMetricValue(row.total_monthly, 'INTEGER', row.kpi_name)}
                        </td>
                        <td className="text-center font-mono text-xs text-neutral-700 dark:text-neutral-300">
                          {row.days_logged} hari
                        </td>
                        <td>
                          {row.aggregateTargetCode === 'TOTAL_KONTEN_PUBLISH' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/35">
                              ↳ Total Konten Publish
                            </span>
                          ) : (
                            <span className="text-neutral-400 text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: OKR & PROJECT */}
      {data && activeTab === 'okr_project' && (
        <div className="space-y-6">
          {!canManageOkr && (
            <div className="rounded-xl px-4 py-3 border border-sky-300/70 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 text-xs sm:text-sm flex items-center gap-2.5">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Mode baca — hanya Owner/Admin/BM yang dapat mengubah OKR &amp; inisiatif baru; tim dapat memperbarui status progres Project.
              </span>
            </div>
          )}

          {/* SECTION 1: OKR KUARTALAN */}
          <div className="card !p-4 sm:!p-5 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold text-neutral-900 dark:text-white">
                  Section 1 — OKR Kuartalan ({selectedYear})
                </h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Misi 90 hari brand. Bisa ditautkan langsung ke metrik otomatis atau di-update aktualnya secara manual.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-48">
                  <SearchableSelect
                    options={QUARTER_FILTER_OPTIONS}
                    value={quarterFilter}
                    onChange={(v) => setQuarterFilter((v || 'ALL') as QuarterFilter)}
                    placeholder="Pilih Kuartal..."
                    searchPlaceholder="Cari kuartal..."
                  />
                </div>
                {!isArchived && canManageOkr && (
                  <button
                    type="button"
                    onClick={() => openNewOkrModal()}
                    className="btn btn-primary btn-sm min-h-[42px]"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah OKR
                  </button>
                )}
              </div>
            </div>

            {/* OKR Table */}
            <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
              <table className="table min-w-[880px]">
                <thead>
                  <tr>
                    <th>Kuartal</th>
                    <th>Objective</th>
                    <th>Key Result</th>
                    <th className="!text-right">Target</th>
                    <th className="!text-right">Aktual</th>
                    <th>Progress</th>
                    <th>Owner Tunggal</th>
                    <th>Tenggat</th>
                    <th className="!text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.okr_project.okrs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-neutral-500 dark:text-neutral-400">
                        Belum ada OKR untuk filter kuartal ini.
                        {!isArchived && canManageOkr && (
                          <> Klik <strong>+ Tambah OKR</strong> untuk membuat misi kuartalan.</>
                        )}
                      </td>
                    </tr>
                  ) : (
                    data.okr_project.okrs.map((okr) => {
                      const clampedPct = Math.max(0, Math.min(100, okr.progress_pct || 0));
                      const barColor = getProgressColor(clampedPct);
                      const isInlineEditing = inlineOkrId === okr.id;

                      return (
                        <tr key={okr.id}>
                          <td className="align-top">
                            <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40">
                              {okr.quarter}
                            </span>
                          </td>
                          <td className="align-top font-semibold text-neutral-900 dark:text-white max-w-[220px]">
                            {okr.objective}
                          </td>
                          <td className="align-top text-neutral-700 dark:text-neutral-300 max-w-[240px]">
                            <div>{okr.key_result}</div>
                            {okr.kpi_item_id && okr.kpi_name && (
                              <div className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-100 text-sky-900 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/50">
                                <Link2 className="w-3 h-3" />
                                Auto: {okr.kpi_name}
                              </div>
                            )}
                          </td>
                          <td className="align-top text-right font-mono text-neutral-700 dark:text-neutral-300">
                            {formatMetricValue(okr.target, okr.unit_type)}
                          </td>
                          <td className="align-top text-right font-mono">
                            {isInlineEditing ? (
                              <div className="flex items-center justify-end gap-1.5 min-w-[170px]">
                                <FormattedNumberInput
                                  allowDecimal={okr.unit_type === 'PERCENT' || okr.unit_type === 'DECIMAL'}
                                  value={inlineOkrActual}
                                  onValueChange={(canonical) => setInlineOkrActual(canonical)}
                                  className="input !py-1 !px-2 !text-xs w-24 text-right bg-white dark:bg-[#141414]"
                                />
                                <button
                                  type="button"
                                  disabled={savingInlineOkr}
                                  onClick={() => saveInlineOkrActual(okr)}
                                  className="btn btn-primary btn-sm !px-2 !py-1 text-[11px]"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineOkrId(null)}
                                  className="btn btn-ghost btn-sm !p-1"
                                  aria-label="Batal"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-bold text-neutral-900 dark:text-white">
                                  {formatMetricValue(okr.effective_actual, okr.unit_type)}
                                </span>
                                {!okr.kpi_item_id && !isArchived && canManageOkr && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineOkrId(okr.id);
                                      setInlineOkrActual(String(okr.actual ?? 0));
                                    }}
                                    className="text-[11px] font-sans text-[#7A5223] dark:text-[#D7AF7C] hover:underline"
                                  >
                                    Update aktual
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="align-top min-w-[140px]">
                            <div className="flex items-center gap-2">
                              <div className="w-20 h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden shrink-0">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{ width: `${clampedPct}%`, backgroundColor: barColor }}
                                />
                              </div>
                              <span
                                className="font-mono text-xs font-bold tabular-nums"
                                style={{ color: barColor }}
                              >
                                {clampedPct}%
                              </span>
                            </div>
                          </td>
                          <td className="align-top text-sm font-medium text-neutral-800 dark:text-neutral-200">
                            {okr.owner_name || '—'}
                          </td>
                          <td className="align-top font-mono text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                            {okr.due_date || '—'}
                          </td>
                          <td className="align-top text-right whitespace-nowrap">
                            {!isArchived && canManageOkr ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditOkrModal(okr)}
                                  className="btn btn-ghost btn-sm !p-1.5"
                                  title="Edit OKR"
                                  aria-label={`Edit OKR ${okr.objective}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ type: 'okr', id: okr.id, title: okr.key_result })}
                                  className="btn btn-ghost btn-sm !p-1.5 text-red-600 dark:text-red-400"
                                  title="Hapus OKR"
                                  aria-label={`Hapus OKR ${okr.objective}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-neutral-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Metric OKRs from Daily Sprint */}
            {data.okr_project.metric_okrs.length > 0 && (
              <div className="pt-2 space-y-2.5">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                  Metrik Fokus OKR dari Daily Sprint
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.okr_project.metric_okrs.map((m) => (
                    <div
                      key={m.kpi_item_id}
                      className="rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#141414] flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-neutral-900 dark:text-white">
                            {m.kpi_name}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {m.auto_source_role ? ROLE_LABELS[m.auto_source_role] || m.auto_source_role : 'Tim'} · {m.days_logged} hari terisi
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-base font-bold text-neutral-900 dark:text-white">
                            {m.actual !== null ? formatMetricValue(m.actual, m.unitType, m.kpi_name) : '—'}
                          </div>
                          {m.target > 0 && (
                            <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                              Target: {formatMetricValue(m.target, m.unitType, m.kpi_name)}
                            </div>
                          )}
                        </div>
                      </div>
                      {!isArchived && canManageOkr && (
                        <button
                          type="button"
                          onClick={() => openNewOkrModal(m)}
                          className="btn btn-secondary btn-sm w-full justify-center"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Jadikan OKR Kuartal Ini
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: PROJECT / INISIATIF */}
          <div className="card !p-4 sm:!p-5 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold text-neutral-900 dark:text-white">
                  Section 2 — Project / Inisiatif ({selectedYear})
                </h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Pantau inisiatif strategis brand seperti photoshoot, bundling SKU, campaign besar, atau pop-up event.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-44">
                  <SearchableSelect
                    options={PROJECT_FILTER_OPTIONS}
                    value={projectStatusFilter}
                    onChange={setProjectStatusFilter}
                    placeholder="Status Project..."
                    searchPlaceholder="Cari status..."
                  />
                </div>
                {!isArchived && canManageProject && (
                  <button
                    type="button"
                    onClick={() => openNewProjectModal()}
                    className="btn btn-primary btn-sm min-h-[42px]"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Project
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
              <table className="table min-w-[820px]">
                <thead>
                  <tr>
                    <th>Nama Project</th>
                    <th>Deliverable / Output</th>
                    <th className="w-44">Status</th>
                    <th>Owner</th>
                    <th>Deadline</th>
                    <th className="!text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProjects.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-neutral-500 dark:text-neutral-400">
                        Belum ada project untuk filter status ini.
                        {!isArchived && canManageProject && (
                          <> Klik <strong>+ Tambah Project</strong> untuk menambahkan inisiatif baru.</>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredProjects.map((proj) => (
                      <tr key={proj.id}>
                        <td className="align-top">
                          <div className="font-semibold text-neutral-900 dark:text-white">{proj.name}</div>
                          {proj.kpi_name && (
                            <div className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/5 dark:text-neutral-300 dark:border-white/10">
                              <Link2 className="w-3 h-3" />
                              {proj.kpi_name}
                            </div>
                          )}
                        </td>
                        <td className="align-top text-neutral-700 dark:text-neutral-300 max-w-[280px]">
                          {proj.deliverable || '—'}
                        </td>
                        <td className="align-top">
                          {isArchived || !canUpdateProjectProgress ? (
                            <span
                              className={cn(
                                'badge',
                                proj.status === 'DONE'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/50'
                                  : proj.status === 'IN_PROGRESS'
                                    ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700/50'
                                    : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700'
                              )}
                            >
                              {PROJECT_STATUS_LABELS[proj.status]}
                            </span>
                          ) : (
                            <SearchableSelect
                              options={PROJECT_STATUS_OPTIONS}
                              value={proj.status}
                              onChange={(val) =>
                                handleInlineProjectStatusChange(proj.id, val as ProjectStatusValue)
                              }
                              disabled={updatingProjectId === proj.id}
                              searchPlaceholder="Ubah status..."
                            />
                          )}
                        </td>
                        <td className="align-top text-sm font-medium text-neutral-800 dark:text-neutral-200">
                          {proj.owner_name || '—'}
                        </td>
                        <td className="align-top font-mono text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                          {proj.deadline || '—'}
                        </td>
                        <td className="align-top text-right whitespace-nowrap">
                          {!isArchived && canManageProject ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditProjectModal(proj)}
                                className="btn btn-ghost btn-sm !p-1.5"
                                title="Edit Project"
                                aria-label={`Edit Project ${proj.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'project', id: proj.id, title: proj.name })}
                                className="btn btn-ghost btn-sm !p-1.5 text-red-600 dark:text-red-400"
                                title="Hapus Project"
                                aria-label={`Hapus Project ${proj.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Metric Projects from Daily Sprint */}
            {data.okr_project.metric_projects.length > 0 && (
              <div className="pt-2 space-y-2.5">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                  Metrik Inisiatif / Project dari Daily Sprint
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.okr_project.metric_projects.map((m) => (
                    <div
                      key={m.kpi_item_id}
                      className="rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#141414] flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-neutral-900 dark:text-white">
                            {m.kpi_name}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {m.auto_source_role ? ROLE_LABELS[m.auto_source_role] || m.auto_source_role : 'Tim'} · {m.days_logged} hari terisi
                          </div>
                        </div>
                        <div className="font-mono text-base font-bold text-neutral-900 dark:text-white">
                          {m.actual !== null ? formatMetricValue(m.actual, m.unitType, m.kpi_name) : '—'}
                        </div>
                      </div>
                      {!isArchived && canManageProject && (
                        <button
                          type="button"
                          onClick={() => openNewProjectModal(m)}
                          className="btn btn-secondary btn-sm w-full justify-center"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Jadikan Project
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT OKR */}
      {okrModalOpen && canManageOkr && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="okr-modal-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h3 id="okr-modal-title" className="text-base font-display font-bold text-neutral-900 dark:text-white">
                {okrForm.id ? 'Edit OKR Kuartalan' : 'Tambah OKR Kuartalan'}
              </h3>
              <button
                type="button"
                onClick={() => setOkrModalOpen(false)}
                aria-label="Tutup modal OKR"
                className="btn btn-ghost btn-sm !p-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={submitOkrForm} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SearchableSelect
                  label="Kuartal *"
                  options={QUARTER_FORM_OPTIONS}
                  value={okrForm.quarter}
                  onChange={(v) => setOkrForm((p) => ({ ...p, quarter: v as QuarterValue }))}
                />
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Tahun *
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={okrForm.year}
                    onChange={(e) => setOkrForm((p) => ({ ...p, year: parseInt(e.target.value, 10) || selectedYear }))}
                    className="input min-h-[42px] bg-white dark:bg-[#141414]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Objective *
                </label>
                <input
                  type="text"
                  value={okrForm.objective}
                  onChange={(e) => setOkrForm((p) => ({ ...p, objective: e.target.value }))}
                  placeholder="Contoh: Naikkan kontribusi channel affiliate & PR"
                  className="input bg-white dark:bg-[#141414]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Key Result *
                </label>
                <input
                  type="text"
                  value={okrForm.key_result}
                  onChange={(e) => setOkrForm((p) => ({ ...p, key_result: e.target.value }))}
                  placeholder="Contoh: Tambah 100 affiliator aktif & Rp 150 jt kontribusi omzet PR"
                  className="input bg-white dark:bg-[#141414]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SearchableSelect
                  label="Tautkan KPI Otomatis (Opsional)"
                  options={kpiSelectOptions}
                  value={okrForm.kpi_item_id}
                  onChange={(kpiId) => {
                    const matched = data?.okr_project?.kpi_options.find((k) => k.id === kpiId);
                    setOkrForm((p) => ({
                      ...p,
                      kpi_item_id: kpiId,
                      unit_type: matched ? matched.unitType : p.unit_type,
                    }));
                  }}
                  placeholder="Manual (tanpa tautan KPI)"
                  searchPlaceholder="Cari metrik KPI..."
                  allowClear
                />

                <SearchableSelect
                  label="Satuan Nilai"
                  options={UNIT_TYPE_OPTIONS}
                  value={okrForm.unit_type}
                  onChange={(v) => setOkrForm((p) => ({ ...p, unit_type: v as UnitTypeValue }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Target
                  </label>
                  <FormattedNumberInput
                    allowDecimal={okrForm.unit_type === 'PERCENT' || okrForm.unit_type === 'DECIMAL'}
                    value={okrForm.target}
                    onValueChange={(canonical) => setOkrForm((p) => ({ ...p, target: canonical }))}
                    placeholder="0"
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Aktual {okrForm.kpi_item_id ? '(Fallback Manual)' : ''}
                  </label>
                  <FormattedNumberInput
                    allowDecimal={okrForm.unit_type === 'PERCENT' || okrForm.unit_type === 'DECIMAL'}
                    value={okrForm.actual}
                    onValueChange={(canonical) => setOkrForm((p) => ({ ...p, actual: canonical }))}
                    placeholder="0"
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Owner Tunggal
                  </label>
                  <input
                    type="text"
                    value={okrForm.owner_name}
                    onChange={(e) => setOkrForm((p) => ({ ...p, owner_name: e.target.value }))}
                    placeholder="Nama PIC tunggal"
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Tenggat
                  </label>
                  <input
                    type="date"
                    value={okrForm.due_date}
                    onChange={(e) => setOkrForm((p) => ({ ...p, due_date: e.target.value }))}
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={okrForm.notes}
                  onChange={(e) => setOkrForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Strategi atau catatan progres..."
                  className="input bg-white dark:bg-[#141414]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setOkrModalOpen(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Batal
                </button>
                <button type="submit" disabled={okrSaving} className="btn btn-primary btn-sm">
                  {okrSaving ? 'Menyimpan...' : okrForm.id ? 'Simpan Perubahan' : 'Simpan OKR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT PROJECT */}
      {projectModalOpen && canManageProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h3 id="project-modal-title" className="text-base font-display font-bold text-neutral-900 dark:text-white">
                {projectForm.id ? 'Edit Project / Inisiatif' : 'Tambah Project / Inisiatif'}
              </h3>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                aria-label="Tutup modal project"
                className="btn btn-ghost btn-sm !p-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={submitProjectForm} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Nama Project *
                </label>
                <input
                  type="text"
                  value={projectForm.name}
                  onChange={(e) => setProjectForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Contoh: Launching Series Ramadhan & Photoshoot Katalog"
                  className="input bg-white dark:bg-[#141414]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Deliverable / Output
                </label>
                <input
                  type="text"
                  value={projectForm.deliverable}
                  onChange={(e) => setProjectForm((p) => ({ ...p, deliverable: e.target.value }))}
                  placeholder="Contoh: 30 foto katalog + 10 video teaser campaign"
                  className="input bg-white dark:bg-[#141414]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SearchableSelect
                  label="Status"
                  options={PROJECT_STATUS_OPTIONS}
                  value={projectForm.status}
                  onChange={(v) => setProjectForm((p) => ({ ...p, status: v as ProjectStatusValue }))}
                />
                <SearchableSelect
                  label="Tautkan KPI (Opsional)"
                  options={kpiSelectOptions}
                  value={projectForm.kpi_item_id}
                  onChange={(kpiId) => setProjectForm((p) => ({ ...p, kpi_item_id: kpiId }))}
                  placeholder="Tidak ditautkan"
                  searchPlaceholder="Cari metrik..."
                  allowClear
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Owner / PIC
                  </label>
                  <input
                    type="text"
                    value={projectForm.owner_name}
                    onChange={(e) => setProjectForm((p) => ({ ...p, owner_name: e.target.value }))}
                    placeholder="Nama penanggung jawab"
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Deadline
                  </label>
                  <input
                    type="date"
                    value={projectForm.deadline}
                    onChange={(e) => setProjectForm((p) => ({ ...p, deadline: e.target.value }))}
                    className="input bg-white dark:bg-[#141414]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={projectForm.notes}
                  onChange={(e) => setProjectForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Catatan tambahan..."
                  className="input bg-white dark:bg-[#141414]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Batal
                </button>
                <button type="submit" disabled={projectSaving} className="btn btn-primary btn-sm">
                  {projectSaving ? 'Menyimpan...' : projectForm.id ? 'Simpan Perubahan' : 'Simpan Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: KONFIRMASI HAPUS */}
      {deleteTarget && canManageOkr && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 id="delete-modal-title" className="text-base font-display font-bold text-neutral-900 dark:text-white">
                  Hapus {deleteTarget.type === 'okr' ? 'OKR' : 'Project'}?
                </h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  Data <strong>{deleteTarget.title}</strong> akan dihapus permanen.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="btn btn-secondary btn-sm"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="btn btn-danger btn-sm"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={cn('toast', toast.type === 'success' ? 'toast-success' : 'toast-error')}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
