'use client';

import { useState, useEffect, useRef } from 'react';
import {
  DAY_OF_WEEK_OPTIONS,
  ROLE_LABELS,
  ROLE_CLASS,
  parseAutoSumConfig,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type AutoSumFormula,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { DEFAULT_ACTIVE_DAYS, DEFAULT_DAILY_SCHEDULE, parseActiveDays, parseDailySchedule, serializeActiveDays, serializeDailySchedule } from '@/lib/telegramSchedule';
import StandupQuestionsEditor from '@/components/settings/StandupQuestionsEditor';
import NotificationSchedulePanel from '@/components/settings/NotificationSchedulePanel';
import AiCopilotSettingsPanel from '@/components/settings/AiCopilotSettingsPanel';

interface Brand {
  id: string;
  name: string;
  description: string;
  status: string;
  wrm_day?: number;
  wrm_time?: string;
  wrm_reminder_time?: string;
  telegram_chat_id?: string | null;
  telegram_topic_id?: string | null;
}
interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  brand_id: string | null;
  brand_name: string | null;
  telegram_chat_id?: string | null;
  is_active: boolean;
}
interface KpiConfig {
  kpi_item_id: string;
  kpi_name: string;
  is_enabled: boolean;
  kpi_item: {
    unit: string;
    category: string;
    description: string | null;
    auto_source_role?: string | null;
    auto_aggregation?: string | null;
    platform?: string | null;
    order_num: number;
    higher_is_better?: boolean;
    metricCategory?: string | null;
    scoringDirection?: string | null;
    unitType?: string | null;
    aggregateTargetCode?: string | null;
  };
}
interface KpiFormState {
  name: string;
  category: string;
  unit: string;
  description: string;
  auto_source_role: string;
  auto_aggregation: 'sum' | 'avg' | 'count';
  auto_sum_formula: AutoSumFormula;
  auto_sum_kpi_names: string;
  auto_sum_target_code: string;
  higher_is_better: boolean;
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  unitType: UnitTypeValue;
  aggregateTargetCode: string;
}

const DEFAULT_KPI_FORM: KpiFormState = {
  name: '',
  category: 'manual',
  unit: 'currency',
  description: '',
  auto_source_role: '',
  auto_aggregation: 'sum',
  auto_sum_formula: 'omzet',
  auto_sum_kpi_names: '',
  auto_sum_target_code: 'TOTAL_KONTEN_PUBLISH',
  higher_is_better: true,
  metricCategory: 'KPI_UTAMA',
  scoringDirection: 'HIGHER_IS_BETTER',
  unitType: 'CURRENCY',
  aggregateTargetCode: '',
};

const KPI_CATEGORY_OPTIONS = [
  { value: 'manual', label: 'Manual (Input Bebas)' },
  { value: 'auto_daily_log', label: 'Auto dari Daily Log' },
  { value: 'auto_sum', label: 'Auto Sum (Agregasi)' },
];

const AUTO_AGGREGATION_OPTIONS = [
  { value: 'sum', label: 'SUM — Jumlahkan total (Omzet, Order, Konten)' },
  { value: 'avg', label: 'AVG — Rata-rata (ROAS, ACOS, Rating, Persentase)' },
  { value: 'count', label: 'COUNT — Hitung jumlah hari / entri terisi' },
];

const DAY_LABEL_MAP = new Map<string, string>(DAY_OF_WEEK_OPTIONS.map((d) => [d.value, d.label]));

const METRIC_CATEGORY_OPTIONS: { value: MetricCategoryType; label: string; subtitle: string }[] = [
  { value: 'KPI_UTAMA', label: 'KPI Utama', subtitle: 'Masuk scorecard & dihitung dalam overall score' },
  { value: 'DAILY_ACTIVITY', label: 'Daily Activity', subtitle: 'Log aktivitas harian tim (upload konten, live, follow-up)' },
  { value: 'OKR', label: 'OKR', subtitle: 'Objective & Key Result kuartalan' },
  { value: 'PROJECT', label: 'Project', subtitle: 'Deliverable project / inisiatif strategis' },
  { value: 'INFO_ONLY', label: 'Info Referensi', subtitle: 'Ditampilkan sebagai konteks tanpa skor (mis. Spend Iklan)' },
];

const LAYER_FILTER_OPTIONS: { value: 'ALL' | MetricCategoryType; label: string }[] = [
  { value: 'ALL', label: 'Semua Layer' },
  { value: 'KPI_UTAMA', label: 'KPI Utama' },
  { value: 'DAILY_ACTIVITY', label: 'Daily Activity' },
  { value: 'OKR', label: 'OKR' },
  { value: 'PROJECT', label: 'Project' },
  { value: 'INFO_ONLY', label: 'Info Referensi' },
];

const SCORING_DIRECTION_OPTIONS: { value: ScoringDirectionType; label: string }[] = [
  { value: 'HIGHER_IS_BETTER', label: '↑ Semakin tinggi semakin baik (Omzet, ROAS, Order)' },
  { value: 'LOWER_IS_BETTER', label: '↓ Semakin rendah semakin baik (ACOS, Retur, Komplain)' },
  { value: 'NO_SCORE', label: 'ℹ️ Tanpa Skor / Info & Aktivitas' },
];

const UNIT_TYPE_OPTIONS: { value: UnitTypeValue; label: string }[] = [
  { value: 'CURRENCY', label: 'CURRENCY — Rupiah (Rp, tanpa desimal)' },
  { value: 'INTEGER', label: 'INTEGER — Angka Bulat (Order, Upload, Follow-up)' },
  { value: 'PERCENT', label: 'PERCENT — Persentase (%, 1 desimal)' },
  { value: 'DECIMAL', label: 'DECIMAL — Desimal (ROAS x, Rating)' },
];

const AUTO_SUM_FORMULA_OPTIONS: { value: AutoSumFormula; label: string }[] = [
  { value: 'omzet', label: 'Semua Omzet/Omset (currency) — default Total GMV' },
  { value: 'all_currency', label: 'Semua KPI Auto Daily Log bersatuan Currency' },
  { value: 'all_number', label: 'Semua KPI Auto Daily Log bersatuan Number' },
  { value: 'by_role', label: 'Semua KPI Auto Daily Log dari Role tertentu' },
  { value: 'custom', label: 'Pilih KPI spesifik (custom)' },
  { value: 'aggregate_target', label: 'Agregasi KPI berdasarkan Kode Target (mis. TOTAL_KONTEN_PUBLISH)' },
];

function unitFromUnitType(unitType: UnitTypeValue): string {
  if (unitType === 'CURRENCY') return 'currency';
  if (unitType === 'PERCENT') return 'percent';
  return 'number';
}

function getLayerBadgeMeta(cat: MetricCategoryType): { label: string; className: string } {
  if (cat === 'KPI_UTAMA') {
    return { label: 'KPI Utama', className: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' };
  }
  if (cat === 'DAILY_ACTIVITY') {
    return { label: 'Daily Activity', className: 'bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800' };
  }
  if (cat === 'OKR') {
    return { label: 'OKR', className: 'bg-purple-50 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800' };
  }
  if (cat === 'PROJECT') {
    return { label: 'Project', className: 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' };
  }
  return { label: 'Info Referensi', className: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700' };
}

function getDirectionBadgeMeta(dir: ScoringDirectionType): { label: string; className: string } {
  if (dir === 'LOWER_IS_BETTER') {
    return { label: '↓ Lower Better', className: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' };
  }
  if (dir === 'NO_SCORE') {
    return { label: 'No Score', className: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700' };
  }
  return { label: '↑ Higher Better', className: 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' };
}
interface ImportSummary {
  source_file: string;
  imported_user_emails: string[];
  skipped: { type: string; id: string; reason: string; replacement_id?: string }[];
  counts: Record<string, number>;
  default_password_for_imported_users: string;
  imported_users_active: boolean;
}

const ROLES = [
  { value: 'owner', label: 'Owner' },
  { value: 'brand_manager', label: 'Brand Manager' },
  { value: 'creative', label: 'Creative' },
  { value: 'public_relation', label: 'Public Relation' },
  { value: 'admin_marketplace', label: 'Admin Marketplace' },
  { value: 'rnd', label: 'R&D' },
  { value: 'admin', label: 'Admin' },
];

interface TelegramPic { name: string; chat_id: string; }

const WEEKDAY_OPTIONS = [
  { day: 1, label: 'Sen' },
  { day: 2, label: 'Sel' },
  { day: 3, label: 'Rab' },
  { day: 4, label: 'Kam' },
  { day: 5, label: 'Jum' },
  { day: 6, label: 'Sab' },
  { day: 0, label: 'Min' },
];

const DEFAULT_TELEGRAM_FORM = {
  id: '',
  name: '',
  bot_token: '',
  chat_id: '',
  topic_daily: '',
  topic_weekly: '',
  daily_pic_dwi_chat_id: '',
  daily_pic_kania_chat_id: '',
  pic_recipients: [] as TelegramPic[],
  active_days: serializeActiveDays(DEFAULT_ACTIVE_DAYS),
  is_active: true,
  schedule_daily: serializeDailySchedule(DEFAULT_DAILY_SCHEDULE),
  schedule_weekly: '10:30',
};

function updateDailyScheduleValue(value: string, session: 'pagi' | 'sore', time: string) {
  return serializeDailySchedule({ ...parseDailySchedule(value), [session]: time });
}

export default function PengaturanPage() {
  const [activeTab, setActiveTab] = useState('Brand');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [kpiConfigs, setKpiConfigs] = useState<KpiConfig[]>([]);
  const [selectedBrandForKpi, setSelectedBrandForKpi] = useState('');
  const [kpiLayerFilter, setKpiLayerFilter] = useState<'ALL' | MetricCategoryType>('ALL');
  const [toast, setToast] = useState('');
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [showEditBrandModal, setShowEditBrandModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [brandForm, setBrandForm] = useState({ name: '', description: '', status: 'active' });
  const [editBrandForm, setEditBrandForm] = useState({
    id: '',
    name: '',
    description: '',
    wrm_day: '1',
    wrm_time: '09:00',
    wrm_reminder_time: '15:00',
    telegram_chat_id: '',
    telegram_topic_id: '',
  });
  const [userForm, setUserForm] = useState({
    email: '',
    full_name: '',
    role: 'creative',
    brand_id: '',
    password: 'zaneva123',
    telegram_chat_id: '',
  });
  const [editUserForm, setEditUserForm] = useState({
    id: '',
    role: '',
    full_name: '',
    telegram_chat_id: '',
  });
  const [kpiForm, setKpiForm] = useState<KpiFormState>(DEFAULT_KPI_FORM);
  const [editKpiId, setEditKpiId] = useState<string | null>(null);
  const [autoEnableNewKpi, setAutoEnableNewKpi] = useState(true);
  const [autoEnableScope, setAutoEnableScope] = useState<'selected' | 'all'>('selected');
  const hasAutoSelectedBrandRef = useRef(false);
  const [showKpiModal, setShowKpiModal] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [migratingLayers, setMigratingLayers] = useState(false);
  const [layerMigrationResult, setLayerMigrationResult] = useState<Record<string, unknown> | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [showResetPwModal, setShowResetPwModal] = useState(false);
  const [resetPwUser, setResetPwUser] = useState<User | null>(null);
  const [resetPwValue, setResetPwValue] = useState('zaneva123');
  const [resetPwMsg, setResetPwMsg] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteUser, setDeleteUser] = useState<User | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // Year Archive state (Owner)
  const [yearStats, setYearStats] = useState<{
    year: number;
    is_archived: boolean;
    archived_by: string | null;
    archived_at: string | null;
    counts: { standups: number; weekly_reports: number; monthly_reports: number; annual_targets: number; daily_reports: number };
  }[]>([]);
  const [archivingYear, setArchivingYear] = useState<number | null>(null);

  // Telegram state
  const [telegramConfigs, setTelegramConfigs] = useState<{ id: string; name: string; bot_token: string; chat_id: string; topic_daily: string; topic_weekly: string; daily_pic_dwi_chat_id: string | null; daily_pic_kania_chat_id: string | null; pic_recipients?: TelegramPic[]; active_days?: string; is_active: boolean; schedule_daily: string; schedule_weekly: string }[]>([]);
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [telegramForm, setTelegramForm] = useState(DEFAULT_TELEGRAM_FORM);
  const [telegramSending, setTelegramSending] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const loadYearArchiveStats = () => {
    fetch('/api/admin/year-archive?include_stats=1')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.year_stats)) setYearStats(d.year_stats);
      })
      .catch(() => {});
  };

  async function handleToggleArchiveYear(year: number, nextArchived: boolean) {
    const msg = nextArchived
      ? `Arsipkan Tahun ${year} (Read-Only)?\n\nData ${year} TIDAK dihapus — tetap bisa dibuka lewat filter Arsip, dipresentasikan Slide 16:9 / PPTX, dan dipakai untuk pembanding YoY. Namun tidak bisa diedit sampai kunci arsip dibuka.`
      : `Buka kembali kunci arsip Tahun ${year} agar bisa diedit lagi?`;
    if (!confirm(msg)) return;
    setArchivingYear(year);
    const res = await fetch('/api/admin/year-archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, is_archived: nextArchived }),
    });
    const out = await res.json().catch(() => ({}));
    setArchivingYear(null);
    if (res.ok) {
      showToast(`✅ ${out.message || 'Status arsip diperbarui'}`);
      loadYearArchiveStats();
    } else {
      showToast(`❌ ${out.error || 'Gagal memperbarui arsip'}`);
    }
  }

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => setCurrentUser(d.user));
    fetch('/api/brands').then(r => r.json()).then(setBrands);
    fetch('/api/users').then(r => r.json()).then(setUsers);
    fetch('/api/telegram/config').then(r => r.ok ? r.json() : []).then(setTelegramConfigs);
    loadYearArchiveStats();
  }, []);

  useEffect(() => {
    if (!hasAutoSelectedBrandRef.current && !selectedBrandForKpi && brands.length > 0) {
      const firstActive =
        brands.find((b) => b.status === 'active' && b.name.toLowerCase() !== 'holding') ||
        brands.find((b) => b.status === 'active') ||
        brands[0];
      if (firstActive) {
        hasAutoSelectedBrandRef.current = true;
        setSelectedBrandForKpi(firstActive.id);
      }
    }
  }, [brands, selectedBrandForKpi]);

  useEffect(() => {
    if (selectedBrandForKpi) {
      fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
        .then(r => r.json()).then(setKpiConfigs);
    }
  }, [selectedBrandForKpi]);

  async function handleCreateBrand() {
    setSaving(true);
    const res = await fetch('/api/brands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(brandForm),
    });
    setSaving(false);
    if (res.ok) {
      showToast('✅ Brand berhasil ditambahkan');
      setBrandForm({ name: '', description: '', status: 'active' });
      setShowBrandModal(false);
      fetch('/api/brands').then(r => r.json()).then(setBrands);
    }
  }

  function openEditBrandModal(b: Brand) {
    setEditBrandForm({
      id: b.id,
      name: b.name || '',
      description: b.description || '',
      wrm_day: String(typeof b.wrm_day === 'number' ? b.wrm_day : 1),
      wrm_time: b.wrm_time || '09:00',
      wrm_reminder_time: b.wrm_reminder_time || '15:00',
      telegram_chat_id: b.telegram_chat_id || '',
      telegram_topic_id: b.telegram_topic_id || '',
    });
    setShowEditBrandModal(true);
  }

  async function handleUpdateBrand() {
    if (!editBrandForm.id || !editBrandForm.name.trim()) return;
    setSaving(true);
    const res = await fetch(`/api/brands/${editBrandForm.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editBrandForm.name.trim(),
        description: editBrandForm.description.trim() || null,
        wrm_day: Number(editBrandForm.wrm_day || 1),
        wrm_time: editBrandForm.wrm_time || '09:00',
        wrm_reminder_time: editBrandForm.wrm_reminder_time || '15:00',
        telegram_chat_id: editBrandForm.telegram_chat_id.trim() || null,
        telegram_topic_id: editBrandForm.telegram_topic_id.trim() || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      showToast('✅ Pengaturan brand berhasil diperbarui');
      setShowEditBrandModal(false);
      fetch('/api/brands').then(r => r.json()).then(setBrands);
    } else {
      showToast(`❌ ${data.error || 'Gagal memperbarui brand'}`);
    }
  }

  async function handleToggleBrand(id: string, status: string) {
    const newStatus = status === 'active' ? 'inactive' : 'active';
    await fetch(`/api/brands/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    showToast(`Brand ${newStatus === 'active' ? 'diaktifkan' : 'dinonaktifkan'}`);
    fetch('/api/brands').then(r => r.json()).then(setBrands);
  }

  async function handleCreateUser() {
    try {
      setSaving(true);
      const brand = brands.find(b => b.id === userForm.brand_id);
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...userForm, brand_name: brand?.name || null }),
      });

      const data = await res.json().catch(() => ({ error: 'Gagal membuat user' }));

      if (res.ok) {
        showToast('✅ User berhasil ditambahkan');
        setUserForm({ email: '', full_name: '', role: 'creative', brand_id: '', password: 'zaneva123', telegram_chat_id: '' });
        setShowUserModal(false);
        fetch('/api/users').then(r => r.json()).then(setUsers);
      } else {
        showToast(`❌ ${data.error || 'Gagal membuat user'}`);
      }
    } catch (error) {
      console.error('Create user UI error:', error);
      showToast('❌ Gagal membuat user');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleKpi(kpiItemId: string, isEnabled: boolean) {
    await fetch('/api/kpi-monitor/items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand_id: selectedBrandForKpi, kpi_item_id: kpiItemId, is_enabled: !isEnabled }),
    });
    fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
      .then(r => r.json()).then(setKpiConfigs);
    showToast(`KPI ${!isEnabled ? 'diaktifkan' : 'dinonaktifkan'}`);
  }

  async function handleSaveKpi() {
    setSaving(true);
    const isEdit = !!editKpiId;
    const derivedUnit = unitFromUnitType(kpiForm.unitType);
    const payload = {
      ...(isEdit ? { id: editKpiId } : {}),
      name: kpiForm.name,
      category: kpiForm.category,
      unit: derivedUnit,
      description: kpiForm.description,
      auto_source_role: kpiForm.auto_source_role,
      auto_aggregation: kpiForm.auto_aggregation,
      auto_sum_formula: kpiForm.auto_sum_formula,
      auto_sum_kpi_names: kpiForm.auto_sum_kpi_names,
      auto_sum_target_code: kpiForm.auto_sum_target_code.trim().toUpperCase(),
      higher_is_better: kpiForm.scoringDirection !== 'LOWER_IS_BETTER',
      metricCategory: kpiForm.metricCategory,
      scoringDirection: kpiForm.scoringDirection,
      unitType: kpiForm.unitType,
      aggregateTargetCode: kpiForm.aggregateTargetCode.trim().toUpperCase() || null,
    };
    const res = await fetch('/api/kpi-monitor/items', {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      if (!isEdit && autoEnableNewKpi && d?.id) {
        const targetBrandIds =
          autoEnableScope === 'all'
            ? brands.filter((b) => b.status === 'active' && b.name.toLowerCase() !== 'holding').map((b) => b.id)
            : selectedBrandForKpi
              ? [selectedBrandForKpi]
              : [];
        for (const bId of targetBrandIds) {
          await fetch(`/api/kpi-monitor/items?brand_id=${bId}`).catch(() => null);
          await fetch('/api/kpi-monitor/items', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ brand_id: bId, kpi_item_id: d.id, is_enabled: true }),
          }).catch(() => null);
        }
      }
      setSaving(false);
      showToast(`✅ Master KPI berhasil ${isEdit ? 'diperbarui' : 'ditambahkan'}`);
      setKpiForm(DEFAULT_KPI_FORM);
      setEditKpiId(null);
      setShowKpiModal(false);
      // Refresh current brand KPI configs if a brand is selected so it auto-syncs
      if (selectedBrandForKpi) {
        fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
          .then(r => r.json()).then(setKpiConfigs);
      }
    } else {
      setSaving(false);
      showToast(`❌ ${d.error || 'Gagal menyimpan KPI'}`);
    }
  }

  function openEditKpiModal(c: KpiConfig) {
    const parsedSum = parseAutoSumConfig(c.kpi_item.platform, c.kpi_item.auto_source_role);
    const metricCategory = resolveMetricCategory(c.kpi_item.metricCategory, c.kpi_name);
    const higherIsBetter = c.kpi_item.higher_is_better !== false && c.kpi_item.scoringDirection !== 'LOWER_IS_BETTER';
    const scoringDirection = resolveScoringDirection(c.kpi_item.scoringDirection, higherIsBetter, metricCategory);
    const unitType = resolveUnitType(c.kpi_item.unit, c.kpi_item.unitType, c.kpi_name);
    const aggRaw = String(c.kpi_item.auto_aggregation || '');
    const autoAgg: 'sum' | 'avg' | 'count' =
      aggRaw === 'avg' || aggRaw === 'count' || aggRaw === 'sum'
        ? aggRaw
        : unitType === 'DECIMAL' || unitType === 'PERCENT'
          ? 'avg'
          : 'sum';

    setEditKpiId(c.kpi_item_id);
    setKpiForm({
      name: c.kpi_name,
      category: c.kpi_item.category,
      unit: unitFromUnitType(unitType),
      description: c.kpi_item.description || '',
      auto_source_role: c.kpi_item.auto_source_role || '',
      auto_aggregation: autoAgg,
      auto_sum_formula: parsedSum.formula,
      auto_sum_kpi_names: parsedSum.kpi_names || '',
      auto_sum_target_code: parsedSum.target_code || 'TOTAL_KONTEN_PUBLISH',
      higher_is_better: higherIsBetter,
      metricCategory,
      scoringDirection,
      unitType,
      aggregateTargetCode: c.kpi_item.aggregateTargetCode || '',
    });
    setShowKpiModal(true);
  }

  async function handleMigrateKpiLayers() {
    if (
      !confirm(
        'Jalankan Klasifikasi 3-Layer KPI & Gabung Duplikat?\n\nProses ini akan mengelompokkan KPI ke Layer (KPI Utama, Daily Activity, Info Referensi), mengatur UnitType/ScoringDirection, serta menggabungkan duplikat secara aman tanpa menghapus histori standup atau laporan.'
      )
    ) {
      return;
    }
    setMigratingLayers(true);
    setLayerMigrationResult(null);
    try {
      const res = await fetch('/api/admin/migrate-kpi-layers', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setLayerMigrationResult(data);
        showToast(`✅ ${data.message || 'Klasifikasi 3-Layer KPI selesai!'}`);
        if (selectedBrandForKpi) {
          fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
            .then(r => r.json()).then(setKpiConfigs).catch(() => {});
        }
      } else {
        showToast(`❌ ${data.error || 'Gagal menjalankan klasifikasi KPI'}`);
      }
    } catch {
      showToast('❌ Koneksi bermasalah saat menjalankan klasifikasi KPI');
    } finally {
      setMigratingLayers(false);
    }
  }

  async function handleDeleteKpi(kpiItemId: string, kpiName: string) {
    if (!confirm(`Yakin ingin menghapus KPI "${kpiName}"? Data terkait (target, snapshot) juga akan dihapus.`)) return;
    const res = await fetch(`/api/kpi-monitor/items?id=${kpiItemId}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`✅ KPI "${kpiName}" berhasil dihapus`);
      if (selectedBrandForKpi) {
        fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
          .then(r => r.json()).then(setKpiConfigs);
      }
    } else {
      const d = await res.json();
      showToast(`❌ ${d.error || 'Gagal menghapus KPI'}`);
    }
  }

  async function handleMoveKpi(fromIndex: number, toIndex: number) {
    if (toIndex < 0 || toIndex >= kpiConfigs.length) return;
    const newConfigs = [...kpiConfigs];
    const [moved] = newConfigs.splice(fromIndex, 1);
    newConfigs.splice(toIndex, 0, moved);
    setKpiConfigs(newConfigs);

    // Save new order to backend
    const items = newConfigs.map((c, idx) => ({ id: c.kpi_item_id, order_num: idx + 1 }));
    const res = await fetch('/api/kpi-monitor/items/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (res.ok) {
      showToast('✅ Urutan KPI berhasil diperbarui');
    } else {
      showToast('❌ Gagal menyimpan urutan');
      // Revert on failure
      fetch(`/api/kpi-monitor/items?brand_id=${selectedBrandForKpi}`)
        .then(r => r.json()).then(setKpiConfigs);
    }
  }

  function handleDragStart(idx: number) {
    setDragIdx(idx);
  }

  function handleDragOver(e: any, idx: number) {
    e.preventDefault();
    setDragOverIdx(idx);
  }

  function handleDragEnd() {
    if (dragIdx !== null && dragOverIdx !== null && dragIdx !== dragOverIdx) {
      handleMoveKpi(dragIdx, dragOverIdx);
    }
    setDragIdx(null);
    setDragOverIdx(null);
  }

  async function handleResetPassword() {
    if (!resetPwUser) return;
    setSaving(true);
    setResetPwMsg('');
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: resetPwUser.id, new_password: resetPwValue }),
    });
    const data = await res.json();
    setSaving(false);
    if (res.ok) {
      setResetPwMsg(`✅ ${data.message}`);
      setTimeout(() => { setShowResetPwModal(false); setResetPwMsg(''); }, 2000);
    } else {
      setResetPwMsg(`❌ ${data.error || 'Gagal reset password'}`);
    }
  }

  async function handleToggleUserStatus(userId: string, currentStatus: boolean) {
    setTogglingUserId(userId);
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !currentStatus }),
    });
    setTogglingUserId(null);
    if (res.ok) {
      showToast(`✅ User berhasil ${!currentStatus ? 'diaktifkan' : 'dinonaktifkan'}`);
      fetch('/api/users').then(r => r.json()).then(setUsers);
    } else {
      const data = await res.json();
      showToast(`❌ ${data.error || 'Gagal mengubah status'}`);
    }
  }

  function openEditUserModal(user: User) {
    setEditUserForm({
      id: user.id,
      role: user.role,
      full_name: user.full_name,
      telegram_chat_id: user.telegram_chat_id || '',
    });
    setShowEditUserModal(true);
  }

  async function handleEditUser() {
    if (!editUserForm.id) return;
    const isOwnerEditor = currentUser?.role === 'owner';
    if (isOwnerEditor && !editUserForm.full_name.trim()) return;
    setSaving(true);
    const bodyPayload: Record<string, unknown> = {
      telegram_chat_id: editUserForm.telegram_chat_id.trim() || null,
    };
    if (isOwnerEditor) {
      bodyPayload.full_name = editUserForm.full_name.trim();
    }
    const res = await fetch(`/api/users/${editUserForm.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
    const data = await res.json().catch(() => ({ error: 'Gagal memperbarui data user' }));
    setSaving(false);
    if (res.ok) {
      showToast('✅ Data user berhasil diperbarui');
      setUsers(prev => prev.map(u => u.id === data.id ? { ...u, full_name: data.full_name, telegram_chat_id: data.telegram_chat_id } : u));
      if (currentUser?.id === data.id) {
        setCurrentUser(prev => prev ? { ...prev, full_name: data.full_name, telegram_chat_id: data.telegram_chat_id } : prev);
      }
      setShowEditUserModal(false);
      setEditUserForm({ id: '', role: '', full_name: '', telegram_chat_id: '' });
    } else {
      showToast(`❌ ${data.error || 'Gagal memperbarui data user'}`);
    }
  }

  async function handleDeleteUser() {
    if (!deleteUser) return;
    setSaving(true);
    const res = await fetch(`/api/users/${deleteUser.id}`, { method: 'DELETE' });
    const data = await res.json();
    setSaving(false);
    if (res.ok) {
      showToast(`✅ ${data.message}`);
      setShowDeleteModal(false);
      setDeleteUser(null);
      fetch('/api/users').then(r => r.json()).then(setUsers);
    } else {
      showToast(`❌ ${data.error || 'Gagal menghapus user'}`);
    }
  }

  async function handleGenerateDummy() {
    if (!confirm('Apakah Anda yakin ingin membuat data dummy? Data lama TIDAK akan terhapus, tapi ini akan memenuhi database Anda.')) return;
    setSaving(true);
    const res = await fetch('/api/admin/dummy-data', { method: 'POST' });
    setSaving(false);
    if (res.ok) {
      showToast('✅ Dummy data berhasil di-generate!');
    } else {
      showToast('❌ Gagal generate dummy data');
    }
  }

  async function handleResetData() {
    if (!confirm('AWAS! Ini akan MENGHAPUS SEMUA DATA TRANSAKSI (Standup, Report Mingguan, dsb). Master data (Brand, User, KPI) akan aman. Yakin?')) return;
    const confirm2 = prompt('Ketik "HAPUS" untuk melanjutkan');
    if (confirm2 !== 'HAPUS') {
      showToast('Dibatalkan');
      return;
    }
    setSaving(true);
    const res = await fetch('/api/admin/reset-data', { method: 'POST' });
    setSaving(false);
    if (res.ok) {
      showToast('✅ Semua data transaksi berhasil di-reset!');
    } else {
      showToast('❌ Gagal mereset data');
    }
  }

  async function handleImportData() {
    if (!importFile) {
      showToast('❌ Pilih file JSON terlebih dahulu');
      return;
    }

    if (!confirm('Import ini akan sinkronkan master KPI, standup config, target KPI, dan data histori dari file JSON. Lanjutkan?')) return;

    const formData = new FormData();
    formData.append('file', importFile);

    setImporting(true);
    setImportSummary(null);

    const res = await fetch('/api/admin/import-data', {
      method: 'POST',
      body: formData,
    });

    const data = await res.json();
    setImporting(false);

    if (!res.ok) {
      showToast(`❌ ${data.error || 'Import gagal'}`);
      return;
    }

    setImportSummary(data);
    showToast('✅ Data berhasil diimport');
    fetch('/api/brands').then(r => r.json()).then(setBrands);
    fetch('/api/users').then(r => r.json()).then(setUsers);
  }

  // Telegram functions
  async function handleSaveTelegram() {
    setSaving(true);
    const res = await fetch('/api/telegram/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(telegramForm),
    });
    setSaving(false);
    if (res.ok) {
      showToast('✅ Konfigurasi Telegram tersimpan');
      setShowTelegramModal(false);
      setTelegramForm(DEFAULT_TELEGRAM_FORM);
      fetch('/api/telegram/config').then(r => r.ok ? r.json() : []).then(setTelegramConfigs);
    } else {
      showToast('❌ Gagal menyimpan');
    }
  }

  async function handleDeleteTelegram(id: string) {
    if (!confirm('Hapus konfigurasi Telegram ini?')) return;
    await fetch(`/api/telegram/config?id=${id}`, { method: 'DELETE' });
    showToast('Konfigurasi dihapus');
    fetch('/api/telegram/config').then(r => r.ok ? r.json() : []).then(setTelegramConfigs);
  }

  async function handleTestTelegram(id: string) {
    setTelegramSending(id);
    const res = await fetch('/api/telegram/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const data = await res.json();
    setTelegramSending(null);
    const botInfo = data.bot_name ? ` [Bot: ${data.bot_name}]` : '';
    const chatInfo = data.chat_title ? ` [Chat: ${data.chat_title}]` : data.chat_error ? ` [Chat: ${data.chat_error}]` : '';
    if (data.group_ok) {
      const picInfo = data.pic_results?.length
        ? ` | PIC: ${data.pic_results.map((p: { ok: boolean }) => p.ok ? '✅' : '❌').join(' ')}`
        : '';
      showToast(`✅ Terkirim${picInfo}${botInfo}`);
    } else {
      showToast(`❌ ${data.group_error || 'Gagal'}${botInfo}${chatInfo}`);
    }
  }

  async function handleTriggerDaily(session: 'pagi' | 'sore') {
    setSaving(true);
    const res = await fetch(`/api/telegram/daily-summary?session=${session}`, { method: 'POST' });
    const data = await res.json();
    setSaving(false);
    showToast(data.ok ? `✅ Report sprint ${session} terkirim (${data.group_sent} group, ${data.pic_sent} PIC)` : '❌ Gagal mengirim');
  }

  async function handleTriggerWeekly() {
    setSaving(true);
    const res = await fetch('/api/telegram/weekly-report', { method: 'POST' });
    const data = await res.json();
    setSaving(false);
    showToast(data.ok ? `✅ Weekly report terkirim (${data.sent} destinasi)` : `❌ ${data.error || 'Gagal mengirim'}`);
  }

  const isOwnerOrAdmin = Boolean(currentUser && ['owner', 'admin'].includes(currentUser.role));
  const tabs = currentUser?.role === 'owner'
    ? ['Brand', 'Tim', 'KPI Config', 'Pertanyaan Sprint', 'Telegram', 'Notifikasi & Jadwal', 'AI Co-Pilot', 'Sistem (Owner)']
    : currentUser?.role === 'admin'
      ? ['Brand', 'Tim', 'KPI Config', 'Pertanyaan Sprint', 'Telegram', 'Notifikasi & Jadwal', 'AI Co-Pilot']
      : ['Brand', 'Tim', 'KPI Config'];

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Pengaturan</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Konfigurasi brand, tim, KPI, dan jadwal notifikasi</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 mb-6 bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border)] w-full sm:w-fit">
        {tabs.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            style={{ padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, background: activeTab === tab ? 'var(--gold-fill)' : 'transparent', color: activeTab === tab ? '#0B0B0B' : 'var(--text-secondary)', transition: 'background-color 140ms ease, color 140ms ease' }}>
            {tab}
          </button>
        ))}
      </div>

      {/* BRAND TAB */}
      {activeTab === 'Brand' && (
        <div>
          {isOwnerOrAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
              <button className="btn btn-primary" onClick={() => setShowBrandModal(true)}>+ Tambah Brand</button>
            </div>
          )}
          <div className="card">
            <div className="overflow-x-auto">
              <table className="table min-w-[740px]">
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th>Deskripsi</th>
                    <th>Jadwal WRM &amp; H-1</th>
                    <th>Telegram Chat</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {brands.map(b => (
                    <tr key={b.id}>
                      <td style={{ fontWeight: 600, color: 'var(--gold)' }}>{b.name}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{b.description || '—'}</td>
                      <td style={{ fontSize: 12 }}>
                        <div>
                          <span className="font-semibold">
                            {DAY_LABEL_MAP.get(String(b.wrm_day ?? 1)) || 'Senin'}
                          </span>{' '}
                          · {b.wrm_time || '09:00'} WIB
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Reminder H-1: {b.wrm_reminder_time || '15:00'} WIB
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {b.telegram_chat_id ? (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                              {b.telegram_chat_id}
                            </span>
                            {b.telegram_topic_id && (
                              <div className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
                                Topic: {b.telegram_topic_id}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                      </td>
                      <td><span className={`badge ${b.status === 'active' ? 'status-on-track' : 'status-behind'}`}>{b.status}</span></td>
                      <td>
                        {isOwnerOrAdmin ? (
                          <div className="flex items-center gap-1.5">
                            <button className="btn btn-ghost btn-sm" onClick={() => openEditBrandModal(b)}>
                              ✏️ Edit
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => handleToggleBrand(b.id, b.status)}>
                              {b.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {showBrandModal && (
            <Modal title="Tambah Brand" onClose={() => setShowBrandModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Nama Brand *</label>
                  <input className="input" value={brandForm.name} onChange={e => setBrandForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Zaneva" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Deskripsi</label>
                  <input className="input" value={brandForm.description} onChange={e => setBrandForm(p => ({ ...p, description: e.target.value }))} placeholder="Deskripsi singkat brand" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button className="btn btn-secondary" onClick={() => setShowBrandModal(false)}>Batal</button>
                  <button className="btn btn-primary" onClick={handleCreateBrand} disabled={saving || !brandForm.name}>Tambah Brand</button>
                </div>
              </div>
            </Modal>
          )}

          {showEditBrandModal && (
            <Modal title={`Edit Brand: ${editBrandForm.name}`} onClose={() => setShowEditBrandModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Nama Brand *</label>
                  <input className="input" value={editBrandForm.name} onChange={e => setEditBrandForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Zaneva" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Deskripsi</label>
                  <input className="input" value={editBrandForm.description} onChange={e => setEditBrandForm(p => ({ ...p, description: e.target.value }))} placeholder="Deskripsi singkat brand" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <SearchableSelect
                      label="Hari WRM *"
                      options={DAY_OF_WEEK_OPTIONS.map((d) => ({ value: d.value, label: d.label }))}
                      value={editBrandForm.wrm_day}
                      onChange={(val) => setEditBrandForm(p => ({ ...p, wrm_day: val || '1' }))}
                      placeholder="Pilih hari..."
                      searchPlaceholder="Cari hari..."
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Jam WRM (WIB)</label>
                    <input className="input" type="time" value={editBrandForm.wrm_time} onChange={e => setEditBrandForm(p => ({ ...p, wrm_time: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Jam Reminder H-1</label>
                    <input className="input" type="time" value={editBrandForm.wrm_reminder_time} onChange={e => setEditBrandForm(p => ({ ...p, wrm_reminder_time: e.target.value }))} />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Telegram Chat ID Brand</label>
                    <input className="input font-mono" value={editBrandForm.telegram_chat_id} onChange={e => setEditBrandForm(p => ({ ...p, telegram_chat_id: e.target.value }))} placeholder="-1001234567890" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Telegram Topic ID (Opsional)</label>
                    <input className="input font-mono" value={editBrandForm.telegram_topic_id} onChange={e => setEditBrandForm(p => ({ ...p, telegram_topic_id: e.target.value }))} placeholder="Thread / Topic ID" />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button className="btn btn-secondary" onClick={() => setShowEditBrandModal(false)}>Batal</button>
                  <button className="btn btn-primary" onClick={handleUpdateBrand} disabled={saving || !editBrandForm.name.trim()}>
                    {saving ? 'Menyimpan...' : 'Simpan Brand'}
                  </button>
                </div>
              </div>
            </Modal>
          )}
        </div>
      )}

      {/* TIM TAB */}
      {activeTab === 'Tim' && (
        <div>
          {isOwnerOrAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
              <button className="btn btn-primary" onClick={() => setShowUserModal(true)}>+ Tambah Anggota</button>
            </div>
          )}
          <div className="card">
            <div className="overflow-x-auto">
              <table className="table min-w-[760px]">
                <thead><tr><th>Nama</th><th>Email</th><th>Role</th><th>Brand</th><th>Telegram DM</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 500 }}>{u.full_name}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12, fontFamily: 'monospace' }}>{u.email}</td>
                      <td><span className={`badge ${ROLE_CLASS[u.role] || 'role-owner'}`} style={{ fontSize: 9 }}>{ROLE_LABELS[u.role] || u.role}</span></td>
                      <td style={{ color: 'var(--gold)', fontSize: 13 }}>{u.brand_name || '(Semua)'}</td>
                      <td>
                        {u.telegram_chat_id ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                            💬 {u.telegram_chat_id}
                          </span>
                        ) : (
                          <span className="text-xs text-neutral-400">—</span>
                        )}
                      </td>
                      <td>
                        {currentUser?.role === 'owner' && u.id !== currentUser.id ? (
                          <button
                            onClick={() => handleToggleUserStatus(u.id, u.is_active)}
                            disabled={togglingUserId === u.id}
                            title={u.is_active ? 'Klik untuk nonaktifkan' : 'Klik untuk aktifkan'}
                            style={{
                              width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                              background: u.is_active ? 'var(--green)' : 'var(--border)',
                              transition: 'background 0.2s', position: 'relative',
                              opacity: togglingUserId === u.id ? 0.5 : 1,
                            }}
                          >
                            <div style={{ position: 'absolute', top: 3, left: u.is_active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: 'white', transition: 'left 0.2s' }} />
                          </button>
                        ) : (
                          <span className={`badge ${u.is_active ? 'status-on-track' : 'status-behind'}`} style={{ fontSize: 9 }}>{u.is_active ? 'Aktif' : 'Nonaktif'}</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          {isOwnerOrAdmin && (
                            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => { setResetPwUser(u); setResetPwValue('zaneva123'); setResetPwMsg(''); setShowResetPwModal(true); }}>
                              🔑 Reset PW
                            </button>
                          )}
                          {(currentUser?.role === 'owner' || (currentUser?.role === 'admin' && u.role !== 'owner')) && (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11 }}
                              onClick={() => openEditUserModal(u)}
                            >
                              ✏️ Edit
                            </button>
                          )}
                          {currentUser?.role === 'owner' && u.id !== currentUser.id && (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, color: '#EF4444' }}
                              onClick={() => { setDeleteUser(u); setShowDeleteModal(true); }}
                            >
                              🗑 Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {showUserModal && (
            <Modal title="Tambah Anggota Tim" onClose={() => setShowUserModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Nama Lengkap *</label>
                    <input className="input" value={userForm.full_name} onChange={e => setUserForm(p => ({ ...p, full_name: e.target.value }))} placeholder="Nama" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Email *</label>
                    <input className="input" type="email" value={userForm.email} onChange={e => setUserForm(p => ({ ...p, email: e.target.value }))} placeholder="email@zaneva.id" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SearchableSelect
                    label="Role *"
                    options={ROLES.map(r => ({ value: r.value, label: r.label }))}
                    value={userForm.role}
                    onChange={(val) => setUserForm(p => ({ ...p, role: val || 'creative' }))}
                    placeholder="Pilih role..."
                    searchPlaceholder="Cari role..."
                  />
                  <SearchableSelect
                    label="Brand"
                    options={[
                      { value: '', label: '— Semua / Tanpa Brand —' },
                      ...brands.filter(b => b.status === 'active').map(b => ({ value: b.id, label: b.name })),
                    ]}
                    value={userForm.brand_id}
                    onChange={(val) => setUserForm(p => ({ ...p, brand_id: val }))}
                    placeholder="— Pilih brand —"
                    searchPlaceholder="Cari brand..."
                    allowClear={true}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>
                    Telegram Chat ID (Opsional, untuk DM Colekan Pagi &amp; H-1 WRM)
                  </label>
                  <input
                    className="input font-mono"
                    value={userForm.telegram_chat_id}
                    onChange={e => setUserForm(p => ({ ...p, telegram_chat_id: e.target.value }))}
                    placeholder="e.g. 123456789"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Password Default</label>
                  <input className="input" type="text" value={userForm.password} onChange={e => setUserForm(p => ({ ...p, password: e.target.value }))} />
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>User bisa ganti password sendiri setelah login (via tombol 🔑 Ganti Password di sidebar)</p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowUserModal(false)}>Batal</button>
                  <button type="button" className="btn btn-primary" onClick={handleCreateUser} disabled={saving || !userForm.full_name.trim() || !userForm.email.trim()}>
                    {saving ? 'Menyimpan...' : 'Tambah User'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {showEditUserModal && (
            <Modal title="Edit Data User" onClose={() => setShowEditUserModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Nama Lengkap *</label>
                  <input
                    className="input"
                    value={editUserForm.full_name}
                    disabled={currentUser?.role !== 'owner'}
                    onChange={e => setEditUserForm(p => ({ ...p, full_name: e.target.value }))}
                    placeholder="Nama user"
                  />
                  {currentUser?.role !== 'owner' && (
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                      Hanya Owner yang dapat mengubah nama; Admin dapat memperbarui Telegram Chat ID.
                    </p>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>
                    Telegram Chat ID (Opsional, untuk DM Colekan Pagi &amp; H-1 WRM)
                  </label>
                  <input
                    className="input font-mono"
                    value={editUserForm.telegram_chat_id}
                    onChange={e => setEditUserForm(p => ({ ...p, telegram_chat_id: e.target.value }))}
                    placeholder="e.g. 123456789"
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowEditUserModal(false);
                      setEditUserForm({ id: '', role: '', full_name: '', telegram_chat_id: '' });
                    }}
                  >
                    Batal
                  </button>
                  <button className="btn btn-primary" onClick={handleEditUser} disabled={saving || (currentUser?.role === 'owner' && !editUserForm.full_name.trim())}>
                    {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Reset Password Modal */}
          {showResetPwModal && resetPwUser && (
            <Modal title={`Reset Password: ${resetPwUser.full_name}`} onClose={() => setShowResetPwModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Reset password untuk <strong>{resetPwUser.email}</strong>. User akan menggunakan password baru ini untuk login.
                </p>
                {resetPwMsg && (
                  <div style={{ background: resetPwMsg.startsWith('✅') ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${resetPwMsg.startsWith('✅') ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 8, padding: '10px 14px', color: resetPwMsg.startsWith('✅') ? '#86EFAC' : '#FCA5A5', fontSize: 13 }}>
                    {resetPwMsg}
                  </div>
                )}
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Password Baru *</label>
                  <input className="input" type="text" value={resetPwValue} onChange={e => setResetPwValue(e.target.value)} placeholder="Minimal 6 karakter" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button className="btn btn-secondary" onClick={() => setShowResetPwModal(false)}>Batal</button>
                  <button className="btn btn-primary" onClick={handleResetPassword} disabled={saving || resetPwValue.length < 6}>
                    {saving ? 'Menyimpan...' : 'Reset Password'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Delete User Modal */}
          {showDeleteModal && deleteUser && (
            <Modal title="Hapus User" onClose={() => { setShowDeleteModal(false); setDeleteUser(null); }}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '12px 16px' }}>
                  <p style={{ fontSize: 13, color: '#FCA5A5', margin: 0 }}>
                    ⚠️ <strong>Perhatian!</strong> Menghapus user akan menghapus SEMUA data terkait (standup, laporan harian). Aksi ini tidak bisa dibatalkan.
                  </p>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Yakin ingin menghapus user <strong style={{ color: '#EF4444' }}>{deleteUser.full_name}</strong> ({deleteUser.email})?
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button className="btn btn-secondary" onClick={() => { setShowDeleteModal(false); setDeleteUser(null); }}>Batal</button>
                  <button className="btn" style={{ background: '#EF4444', color: 'white', border: 'none' }} onClick={handleDeleteUser} disabled={saving}>
                    {saving ? 'Menghapus...' : '🗑 Hapus Permanen'}
                  </button>
                </div>
              </div>
            </Modal>
          )}
        </div>
      )}

      {/* KPI CONFIG TAB */}
      {activeTab === 'KPI Config' && (() => {
        const visibleKpiConfigs = kpiConfigs.filter((c) => {
          if (kpiLayerFilter === 'ALL') return true;
          return resolveMetricCategory(c.kpi_item.metricCategory, c.kpi_name) === kpiLayerFilter;
        });
        const isNoScoreLayer = ['INFO_ONLY', 'DAILY_ACTIVITY', 'PROJECT'].includes(kpiForm.metricCategory);
        const selectedBrandName = brands.find((b) => b.id === selectedBrandForKpi)?.name || 'Brand Terpilih';

        return (
        <div>
          {!isOwnerOrAdmin && (
            <div className="mb-4 rounded-xl px-4 py-3 text-xs font-medium bg-amber-50 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800">
              ℹ️ <strong>Mode Baca Saja</strong> — Konfigurasi Kamus KPI &amp; aktivasi metrik per brand hanya dapat diubah oleh Owner atau Admin.
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
            <div className="flex flex-wrap items-end gap-3 w-full md:w-auto">
              <div className="w-full sm:w-60">
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Pilih Brand untuk Konfigurasi KPI</label>
                <SearchableSelect
                  options={brands.filter(b => b.status === 'active').map(b => ({ value: b.id, label: b.name }))}
                  value={selectedBrandForKpi}
                  onChange={setSelectedBrandForKpi}
                  placeholder="— Pilih brand —"
                  searchPlaceholder="Cari brand..."
                />
              </div>
              <div className="w-full sm:w-52">
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Filter Layer KPI</label>
                <SearchableSelect
                  options={LAYER_FILTER_OPTIONS}
                  value={kpiLayerFilter}
                  onChange={(val) => setKpiLayerFilter((val as 'ALL' | MetricCategoryType) || 'ALL')}
                  placeholder="Semua Layer"
                  searchPlaceholder="Cari layer..."
                />
              </div>
            </div>
            {isOwnerOrAdmin && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditKpiId(null);
                  setKpiForm(DEFAULT_KPI_FORM);
                  setAutoEnableNewKpi(true);
                  setAutoEnableScope(selectedBrandForKpi ? 'selected' : 'all');
                  setShowKpiModal(true);
                }}
              >
                + Tambah Master KPI
              </button>
            )}
          </div>

          {selectedBrandForKpi && (
            <div className="card">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isOwnerOrAdmin
                    ? 'Toggle KPI yang ingin dimonitor untuk brand ini. Drag atau gunakan tombol ↑↓ untuk mengatur urutan tampilan KPI.'
                    : 'Daftar metrik KPI yang aktif dan dimonitor pada brand ini.'}
                </p>
                <span className="text-xs text-slate-500 dark:text-neutral-400">
                  {visibleKpiConfigs.length} dari {kpiConfigs.length} KPI
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="table" style={{ minWidth: 820 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 60 }}>Urutan</th>
                      <th>KPI &amp; Role</th>
                      <th>Layer</th>
                      <th>Unit &amp; Arah Skor</th>
                      <th>Sumber &amp; Kode Agregasi</th>
                      <th>Aktif</th>
                      {isOwnerOrAdmin && <th>Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleKpiConfigs.length === 0 ? (
                      <tr>
                        <td colSpan={isOwnerOrAdmin ? 7 : 6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                          Tidak ada KPI untuk layer yang dipilih.
                        </td>
                      </tr>
                    ) : visibleKpiConfigs.map((c, visIdx) => {
                      const realIdx = kpiConfigs.findIndex((x) => x.kpi_item_id === c.kpi_item_id);
                      const metricCategory = resolveMetricCategory(c.kpi_item.metricCategory, c.kpi_name);
                      const higherIsBetter = c.kpi_item.higher_is_better !== false && c.kpi_item.scoringDirection !== 'LOWER_IS_BETTER';
                      const scoringDirection = resolveScoringDirection(c.kpi_item.scoringDirection, higherIsBetter, metricCategory);
                      const unitType = resolveUnitType(c.kpi_item.unit, c.kpi_item.unitType, c.kpi_name);
                      const layerBadge = getLayerBadgeMeta(metricCategory);
                      const dirBadge = getDirectionBadgeMeta(scoringDirection);
                      const prevRealIdx = visIdx > 0 ? kpiConfigs.findIndex((x) => x.kpi_item_id === visibleKpiConfigs[visIdx - 1].kpi_item_id) : -1;
                      const nextRealIdx = visIdx < visibleKpiConfigs.length - 1 ? kpiConfigs.findIndex((x) => x.kpi_item_id === visibleKpiConfigs[visIdx + 1].kpi_item_id) : -1;

                      return (
                        <tr
                          key={c.kpi_item_id}
                          draggable={isOwnerOrAdmin}
                          onDragStart={() => isOwnerOrAdmin && handleDragStart(realIdx)}
                          onDragOver={(e) => isOwnerOrAdmin && handleDragOver(e, realIdx)}
                          onDragEnd={() => isOwnerOrAdmin && handleDragEnd()}
                          style={{
                            cursor: isOwnerOrAdmin ? 'grab' : 'default',
                            opacity: dragIdx === realIdx ? 0.5 : 1,
                            background: dragOverIdx === realIdx ? 'rgba(212,175,55,0.1)' : undefined,
                            borderLeft: dragOverIdx === realIdx ? '3px solid var(--gold)' : '3px solid transparent',
                            transition: 'background 0.15s, border-left 0.15s',
                          }}
                        >
                          <td style={{ textAlign: 'center' }}>
                            {isOwnerOrAdmin ? (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                <button
                                  onClick={() => prevRealIdx >= 0 && handleMoveKpi(realIdx, prevRealIdx)}
                                  disabled={visIdx === 0}
                                  style={{ background: 'none', border: 'none', cursor: visIdx === 0 ? 'not-allowed' : 'pointer', color: visIdx === 0 ? 'var(--border)' : 'var(--text-secondary)', fontSize: 14, padding: '2px 6px', borderRadius: 4, lineHeight: 1 }}
                                  title="Pindah ke atas"
                                >▲</button>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, userSelect: 'none' }}>☰</span>
                                <button
                                  onClick={() => nextRealIdx >= 0 && handleMoveKpi(realIdx, nextRealIdx)}
                                  disabled={visIdx === visibleKpiConfigs.length - 1}
                                  style={{ background: 'none', border: 'none', cursor: visIdx === visibleKpiConfigs.length - 1 ? 'not-allowed' : 'pointer', color: visIdx === visibleKpiConfigs.length - 1 ? 'var(--border)' : 'var(--text-secondary)', fontSize: 14, padding: '2px 6px', borderRadius: 4, lineHeight: 1 }}
                                  title="Pindah ke bawah"
                                >▼</button>
                              </div>
                            ) : (
                              <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                                {visIdx + 1}
                              </span>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{c.kpi_name}</div>
                            {c.kpi_item.description && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.kpi_item.description}</div>}
                            {c.kpi_item.auto_source_role && (
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                                PIC: {ROLE_LABELS[c.kpi_item.auto_source_role] || c.kpi_item.auto_source_role}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${layerBadge.className}`}>
                              {layerBadge.label}
                            </span>
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1.5 items-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border bg-slate-100 text-slate-800 border-slate-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700">
                                {unitType}
                              </span>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${dirBadge.className}`}>
                                {dirBadge.label}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                              {c.kpi_item.category.replace(/_/g, ' ')}
                              {c.kpi_item.auto_aggregation ? ` (${c.kpi_item.auto_aggregation.toUpperCase()})` : ''}
                            </div>
                            {c.kpi_item.aggregateTargetCode && (
                              <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border bg-indigo-50 text-indigo-800 border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                                {c.kpi_item.aggregateTargetCode}
                              </span>
                            )}
                          </td>
                          <td>
                            {isOwnerOrAdmin ? (
                              <button
                                onClick={() => handleToggleKpi(c.kpi_item_id, c.is_enabled)}
                                style={{
                                  width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                                  background: c.is_enabled ? 'var(--green)' : 'var(--border)',
                                  transition: 'background 0.2s', position: 'relative',
                                }}
                              >
                                <div style={{ position: 'absolute', top: 3, left: c.is_enabled ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: 'white', transition: 'left 0.2s' }} />
                              </button>
                            ) : (
                              <span className={`badge ${c.is_enabled ? 'status-on-track' : 'status-behind'}`} style={{ fontSize: 9 }}>
                                {c.is_enabled ? 'Aktif' : 'Nonaktif'}
                              </span>
                            )}
                          </td>
                          {isOwnerOrAdmin && (
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <button className="btn btn-ghost btn-sm" onClick={() => openEditKpiModal(c)} style={{ padding: '4px 8px', fontSize: 12 }}>Edit</button>
                                <button className="btn btn-ghost btn-sm" onClick={() => handleDeleteKpi(c.kpi_item_id, c.kpi_name)} style={{ padding: '4px 8px', fontSize: 12, color: '#EF4444' }}>Hapus</button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {showKpiModal && isOwnerOrAdmin && (
            <Modal title={editKpiId ? "Edit Master KPI" : "Tambah Master KPI Baru"} onClose={() => setShowKpiModal(false)}>
              <div style={{ display: 'grid', gap: 14 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>KPI ini ada di Kamus KPI dan bisa diaktifkan/dinonaktifkan untuk setiap brand. {editKpiId && 'Perubahan di sini akan berdampak ke semua brand yang menggunakan KPI ini.'}</p>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Nama KPI *</label>
                  <input className="input" value={kpiForm.name} onChange={e => setKpiForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Omzet Offline" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <SearchableSelect
                      label="Kategori Layer *"
                      options={METRIC_CATEGORY_OPTIONS.map(o => ({ value: o.value, label: o.label, subtitle: o.subtitle }))}
                      value={kpiForm.metricCategory}
                      onChange={(val) => {
                        const nextCat = (val || 'KPI_UTAMA') as MetricCategoryType;
                        setKpiForm(p => ({
                          ...p,
                          metricCategory: nextCat,
                          scoringDirection:
                            nextCat === 'INFO_ONLY' || nextCat === 'DAILY_ACTIVITY' || nextCat === 'PROJECT'
                              ? 'NO_SCORE'
                              : p.scoringDirection === 'NO_SCORE'
                                ? p.higher_is_better ? 'HIGHER_IS_BETTER' : 'LOWER_IS_BETTER'
                                : p.scoringDirection,
                        }));
                      }}
                      placeholder="Pilih layer..."
                      searchPlaceholder="Cari layer..."
                    />
                  </div>
                  <div>
                    <SearchableSelect
                      label="Tipe Satuan (UnitType) *"
                      options={UNIT_TYPE_OPTIONS}
                      value={kpiForm.unitType}
                      onChange={(val) => {
                        const nextUnitType = (val || 'INTEGER') as UnitTypeValue;
                        setKpiForm(p => ({
                          ...p,
                          unitType: nextUnitType,
                          unit: unitFromUnitType(nextUnitType),
                          auto_aggregation:
                            !editKpiId
                              ? nextUnitType === 'DECIMAL' || nextUnitType === 'PERCENT'
                                ? 'avg'
                                : 'sum'
                              : p.auto_aggregation,
                        }));
                      }}
                      placeholder="Pilih tipe satuan..."
                      searchPlaceholder="Cari satuan..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <SearchableSelect
                      label="Sumber Data / Tipe Input *"
                      options={KPI_CATEGORY_OPTIONS}
                      value={kpiForm.category}
                      onChange={(val) => setKpiForm(p => ({ ...p, category: val || 'manual' }))}
                      placeholder="Pilih sumber data..."
                      searchPlaceholder="Cari tipe..."
                    />
                  </div>
                  <div>
                    <SearchableSelect
                      label="Arah Skor (Scoring Direction) *"
                      options={SCORING_DIRECTION_OPTIONS}
                      value={kpiForm.scoringDirection}
                      disabled={isNoScoreLayer}
                      onChange={(val) => {
                        const nextDir = (val || 'HIGHER_IS_BETTER') as ScoringDirectionType;
                        setKpiForm(p => ({
                          ...p,
                          scoringDirection: nextDir,
                          higher_is_better: nextDir !== 'LOWER_IS_BETTER',
                        }));
                      }}
                      placeholder="Pilih arah skor..."
                      searchPlaceholder="Cari arah skor..."
                    />
                    {isNoScoreLayer && (
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                        Otomatis dikunci ke NO_SCORE untuk layer {kpiForm.metricCategory}.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <SearchableSelect
                    label="Agregasi Mingguan / Bulanan (auto_aggregation)"
                    options={AUTO_AGGREGATION_OPTIONS}
                    value={kpiForm.auto_aggregation}
                    onChange={(val) =>
                      setKpiForm(p => ({
                        ...p,
                        auto_aggregation: (val === 'avg' || val === 'count' ? val : 'sum'),
                      }))
                    }
                    placeholder="Pilih metode agregasi..."
                    searchPlaceholder="Cari agregasi..."
                  />
                </div>

                {kpiForm.category === 'auto_sum' && (
                  <div style={{ padding: '10px 12px', background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
                    💡 KPI bertipe <b>Auto Sum</b> akan otomatis menjumlahkan KPI dari Daily Log Sore atau KPI dengan Kode Target Agregasi yang sama.
                  </div>
                )}

                {kpiForm.category === 'auto_sum' && (
                  <div>
                    <SearchableSelect
                      label="Rumus Agregasi"
                      options={AUTO_SUM_FORMULA_OPTIONS}
                      value={kpiForm.auto_sum_formula}
                      onChange={(val) => setKpiForm(p => ({ ...p, auto_sum_formula: (val || 'omzet') as AutoSumFormula }))}
                      placeholder="Pilih rumus agregasi..."
                      searchPlaceholder="Cari rumus..."
                    />
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Tentukan sumber data yang akan dijumlahkan secara otomatis.</p>
                  </div>
                )}

                {kpiForm.category === 'auto_sum' && kpiForm.auto_sum_formula === 'aggregate_target' && (
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Kode Target Sumber Agregasi</label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        className="input flex-1"
                        value={kpiForm.auto_sum_target_code}
                        onChange={e => setKpiForm(p => ({ ...p, auto_sum_target_code: e.target.value.toUpperCase() }))}
                        placeholder="e.g. TOTAL_KONTEN_PUBLISH"
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setKpiForm(p => ({ ...p, auto_sum_target_code: 'TOTAL_KONTEN_PUBLISH' }))}
                      >
                        TOTAL_KONTEN_PUBLISH
                      </button>
                    </div>
                  </div>
                )}

                {kpiForm.category === 'auto_sum' && (kpiForm.auto_sum_formula === 'by_role' || kpiForm.auto_sum_formula === 'custom') && (
                  <div>
                    {kpiForm.auto_sum_formula === 'by_role' && (
                      <SearchableSelect
                        label="Filter berdasarkan Role"
                        options={[{ value: '', label: '— Semua Role —' }, ...ROLES.map(r => ({ value: r.value, label: r.label }))]}
                        value={kpiForm.auto_source_role}
                        onChange={(val) => setKpiForm(p => ({ ...p, auto_source_role: val }))}
                        placeholder="— Pilih Role —"
                        searchPlaceholder="Cari role..."
                        allowClear={true}
                      />
                    )}
                    {kpiForm.auto_sum_formula === 'custom' && (
                      <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Pilih KPI yang dijumlahkan</label>
                        <input className="input" value={kpiForm.auto_sum_kpi_names || ''} onChange={e => setKpiForm(p => ({ ...p, auto_sum_kpi_names: e.target.value }))} placeholder="Nama KPI dipisah koma, e.g. Omzet Shopee, Omzet TikTok" />
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Kode Target Agregasi (AggregateTargetCode)</label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className="input flex-1"
                      value={kpiForm.aggregateTargetCode}
                      onChange={e => setKpiForm(p => ({ ...p, aggregateTargetCode: e.target.value.toUpperCase() }))}
                      placeholder="Opsional, mis. TOTAL_KONTEN_PUBLISH"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setKpiForm(p => ({ ...p, aggregateTargetCode: 'TOTAL_KONTEN_PUBLISH' }))}
                    >
                      + TOTAL_KONTEN_PUBLISH
                    </button>
                    {kpiForm.aggregateTargetCode && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setKpiForm(p => ({ ...p, aggregateTargetCode: '' }))}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    Isi pada metrik Daily Activity (mis. Upload Reels, Upload TikTok) agar otomatis terjumlah ke KPI Total Konten Publish.
                  </p>
                </div>

                <div>
                  <SearchableSelect
                    label="Ditugaskan ke (Role) *"
                    options={[{ value: '', label: '— Tidak Spesifik / Semua —' }, ...ROLES.map(r => ({ value: r.value, label: r.label }))]}
                    value={kpiForm.auto_source_role}
                    onChange={(val) => setKpiForm(p => ({ ...p, auto_source_role: val }))}
                    placeholder="— Pilih Role —"
                    searchPlaceholder="Cari role..."
                    allowClear={true}
                  />
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {kpiForm.category === 'auto_daily_log'
                      ? 'Role ini yang akan melihat kolom inputan KPI ini di form Sprint Sore mereka.'
                      : kpiForm.category === 'auto_sum'
                        ? 'Role yang bertanggung jawab atas KPI agregasi ini.'
                        : 'Role yang bertanggung jawab mengisi KPI ini di Sprint Sore.'}
                  </p>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Deskripsi</label>
                  <input className="input" value={kpiForm.description} onChange={e => setKpiForm(p => ({ ...p, description: e.target.value }))} placeholder="Penjelasan singkat tentang KPI ini" />
                </div>

                {!editKpiId && (
                  <div className="rounded-xl p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoEnableNewKpi}
                        onChange={(e) => setAutoEnableNewKpi(e.target.checked)}
                      />
                      <span>Langsung aktifkan pada brand terpilih / semua brand aktif</span>
                    </label>
                    {autoEnableNewKpi && (
                      <SearchableSelect
                        options={[
                          ...(selectedBrandForKpi
                            ? [{ value: 'selected', label: `Hanya brand terpilih (${selectedBrandName})` }]
                            : []),
                          { value: 'all', label: 'Semua brand aktif' },
                        ]}
                        value={autoEnableScope}
                        onChange={(val) => setAutoEnableScope(val === 'all' ? 'all' : 'selected')}
                        placeholder="Pilih cakupan brand..."
                        searchPlaceholder="Cari opsi..."
                      />
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                  <button className="btn btn-secondary" onClick={() => setShowKpiModal(false)}>Batal</button>
                  <button className="btn btn-primary" onClick={handleSaveKpi} disabled={saving || !kpiForm.name}>
                    {saving ? 'Menyimpan...' : 'Simpan ke Kamus KPI'}
                  </button>
                </div>
              </div>
            </Modal>
          )}
        </div>
        );
      })()}

      {/* PERTANYAAN SPRINT TAB */}
      {activeTab === 'Pertanyaan Sprint' && (
        <StandupQuestionsEditor onToast={showToast} />
      )}

      {/* TELEGRAM TAB */}
      {activeTab === 'Telegram' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 600 }}>Destinasi Telegram</h3>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Kirim notifikasi harian & weekly ke Telegram Group + Topic</p>
            </div>
            <button className="btn btn-primary" onClick={() => { setTelegramForm(DEFAULT_TELEGRAM_FORM); setShowTelegramModal(true); }}>+ Tambah Destinasi</button>
          </div>

          {/* Quick Actions */}
          <div className="card" style={{ marginBottom: 20, padding: 16 }}>
            <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 12 }}>Kirim Manual</h4>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn btn-ghost" onClick={() => handleTriggerDaily('pagi')} disabled={saving}>🌤️ Kirim Sprint Pagi</button>
              <button className="btn btn-ghost" onClick={() => handleTriggerDaily('sore')} disabled={saving}>🌆 Kirim Sprint Sore</button>
              <button className="btn btn-ghost" onClick={handleTriggerWeekly} disabled={saving}>📊 Kirim Weekly Report</button>
            </div>
          </div>

          {/* Config List */}
          <div className="card">
            {telegramConfigs.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 32 }}>Belum ada konfigurasi Telegram. Klik &quot;+ Tambah Destinasi&quot; untuk mulai.</p>
            ) : (
              <table className="table">
                <thead><tr><th>Nama</th><th>Chat ID</th><th>PIC Daily</th><th>Hari Aktif</th><th>Sprint Pagi</th><th>Sprint Sore</th><th>Jadwal Weekly</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {telegramConfigs.map(cfg => {
                    const pics = Array.isArray(cfg.pic_recipients) && cfg.pic_recipients.length > 0
                      ? cfg.pic_recipients
                      : [
                          ...(cfg.daily_pic_dwi_chat_id ? [{ name: 'Kak Dwi', chat_id: cfg.daily_pic_dwi_chat_id }] : []),
                          ...(cfg.daily_pic_kania_chat_id ? [{ name: 'Kak Kania', chat_id: cfg.daily_pic_kania_chat_id }] : []),
                        ];
                    const activeDayLabels = parseActiveDays(cfg.active_days).map(d => WEEKDAY_OPTIONS.find(w => w.day === d)?.label).filter(Boolean).join(', ');
                    return (
                    <tr key={cfg.id}>
                      <td style={{ fontWeight: 600 }}>{cfg.name}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cfg.chat_id}</td>
                      <td style={{ fontSize: 12 }}>{pics.length > 0 ? pics.map(p => p.name).join(', ') : '—'}</td>
                      <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{activeDayLabels}</td>
                      <td>{parseDailySchedule(cfg.schedule_daily).pagi} WIB</td>
                      <td>{parseDailySchedule(cfg.schedule_daily).sore} WIB</td>
                      <td>{cfg.schedule_weekly} WIB</td>
                      <td><span className={`badge ${cfg.is_active ? 'status-on-track' : 'status-behind'}`}>{cfg.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleTestTelegram(cfg.id)} disabled={telegramSending === cfg.id}>{telegramSending === cfg.id ? '...' : '🧪 Test'}</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setTelegramForm({ id: cfg.id, name: cfg.name, bot_token: cfg.bot_token, chat_id: cfg.chat_id, topic_daily: cfg.topic_daily || '', topic_weekly: cfg.topic_weekly || '', daily_pic_dwi_chat_id: cfg.daily_pic_dwi_chat_id || '', daily_pic_kania_chat_id: cfg.daily_pic_kania_chat_id || '', pic_recipients: pics, active_days: cfg.active_days || serializeActiveDays(DEFAULT_ACTIVE_DAYS), is_active: cfg.is_active, schedule_daily: serializeDailySchedule(parseDailySchedule(cfg.schedule_daily)), schedule_weekly: cfg.schedule_weekly }); setShowTelegramModal(true); }}>✏️</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleDeleteTelegram(cfg.id)}>🗑️</button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Telegram Modal */}
          {showTelegramModal && (
            <Modal title={telegramForm.id ? 'Edit Destinasi Telegram' : 'Tambah Destinasi Telegram'} onClose={() => setShowTelegramModal(false)}>
              <div style={{ display: 'grid', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Nama Destinasi</label>
                  <input className="input" placeholder="e.g. Group Zaneva Ops" value={telegramForm.name} onChange={e => setTelegramForm({ ...telegramForm, name: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Bot Token</label>
                  <input className="input" placeholder="123456:ABC-DEF..." value={telegramForm.bot_token} onChange={e => setTelegramForm({ ...telegramForm, bot_token: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Chat ID (Group)</label>
                  <input className="input" placeholder="-1001234567890" value={telegramForm.chat_id} onChange={e => setTelegramForm({ ...telegramForm, chat_id: e.target.value })} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Topic ID (Daily)</label>
                    <input className="input" placeholder="Thread ID untuk daily" value={telegramForm.topic_daily} onChange={e => setTelegramForm({ ...telegramForm, topic_daily: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Topic ID (Weekly)</label>
                    <input className="input" placeholder="Thread ID untuk weekly" value={telegramForm.topic_weekly} onChange={e => setTelegramForm({ ...telegramForm, topic_weekly: e.target.value })} />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Daftar PIC Pengingat Daily (DM personal)</label>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setTelegramForm((p) => ({ ...p, pic_recipients: [...p.pic_recipients, { name: '', chat_id: '' }] }))}
                    >
                      + Tambah PIC
                    </button>
                  </div>
                  {telegramForm.pic_recipients.length === 0 ? (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Belum ada PIC personal. Klik &quot;+ Tambah PIC&quot; untuk menambahkan nama &amp; Chat ID.</p>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {telegramForm.pic_recipients.map((pic, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                          <input
                            className="input"
                            placeholder="Nama PIC (mis. Kak Dwi)"
                            value={pic.name}
                            onChange={(e) => {
                              const next = [...telegramForm.pic_recipients];
                              next[idx] = { ...pic, name: e.target.value };
                              setTelegramForm({ ...telegramForm, pic_recipients: next });
                            }}
                          />
                          <input
                            className="input"
                            placeholder="Chat ID Telegram"
                            value={pic.chat_id}
                            onChange={(e) => {
                              const next = [...telegramForm.pic_recipients];
                              next[idx] = { ...pic, chat_id: e.target.value };
                              setTelegramForm({ ...telegramForm, pic_recipients: next });
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: '#EF4444' }}
                            onClick={() => setTelegramForm((p) => ({ ...p, pic_recipients: p.pic_recipients.filter((_, j) => j !== idx) }))}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Hari Aktif Reminder Daily (skip hari libur)</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {WEEKDAY_OPTIONS.map((w) => {
                      const activeList = parseActiveDays(telegramForm.active_days);
                      const checked = activeList.includes(w.day);
                      return (
                        <button
                          key={w.day}
                          type="button"
                          onClick={() => {
                            const next = checked ? activeList.filter((d) => d !== w.day) : [...activeList, w.day];
                            setTelegramForm({ ...telegramForm, active_days: serializeActiveDays(next) });
                          }}
                          style={{
                            padding: '5px 12px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            border: '1px solid var(--border)',
                            background: checked ? 'var(--gold-fill)' : 'var(--bg-surface)',
                            color: checked ? '#0B0B0B' : 'var(--text-secondary)',
                          }}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Report Sprint Pagi (WIB)</label>
                    <input className="input" type="time" value={parseDailySchedule(telegramForm.schedule_daily).pagi} onChange={e => setTelegramForm({ ...telegramForm, schedule_daily: updateDailyScheduleValue(telegramForm.schedule_daily, 'pagi', e.target.value) })} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Report Sprint Sore (WIB)</label>
                    <input className="input" type="time" value={parseDailySchedule(telegramForm.schedule_daily).sore} onChange={e => setTelegramForm({ ...telegramForm, schedule_daily: updateDailyScheduleValue(telegramForm.schedule_daily, 'sore', e.target.value) })} />
                  </div>
                </div>
                <div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Jadwal Weekly Senin (WIB)</label>
                    <input className="input" type="time" value={telegramForm.schedule_weekly} onChange={e => setTelegramForm({ ...telegramForm, schedule_weekly: e.target.value })} />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={telegramForm.is_active} onChange={e => setTelegramForm({ ...telegramForm, is_active: e.target.checked })} />
                  <label style={{ fontSize: 13 }}>Aktif</label>
                </div>
                <button className="btn btn-primary" onClick={handleSaveTelegram} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan'}</button>
              </div>
            </Modal>
          )}
        </div>
      )}

      {/* NOTIFIKASI & JADWAL TAB */}
      {activeTab === 'Notifikasi & Jadwal' && isOwnerOrAdmin && (
        <NotificationSchedulePanel onToast={showToast} />
      )}

      {/* AI CO-PILOT TAB */}
      {activeTab === 'AI Co-Pilot' && isOwnerOrAdmin && (
        <AiCopilotSettingsPanel onToast={showToast} />
      )}

      {/* SISTEM TAB */}
      {activeTab === 'Sistem (Owner)' && currentUser?.role === 'owner' && (
        <div style={{ display: 'grid', gap: 24 }}>
          <div className="card border border-sky-300/60 bg-sky-50/70 dark:border-sky-800/50 dark:bg-sky-950/20">
            <h3 className="text-base font-bold text-sky-900 dark:text-sky-300 mb-2">
              🧹 Klasifikasi 3-Layer KPI &amp; Gabung Duplikat
            </h3>
            <p className="text-[13px] text-slate-700 dark:text-neutral-300 mb-4 max-w-3xl">
              Klasifikasikan otomatis seluruh metrik di Kamus KPI ke 3 layer (<strong>KPI Utama</strong>, <strong>Daily Activity</strong>, <strong>Info Referensi</strong>),
              sinkronkan <code>UnitType</code> &amp; <code>ScoringDirection</code>, aktifkan agregator <strong>Total Konten Publish</strong>, serta gabungkan duplikat tanpa menghapus histori standup/laporan.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleMigrateKpiLayers}
                disabled={migratingLayers}
              >
                {migratingLayers ? 'Memproses Klasifikasi...' : '🧹 Jalankan Klasifikasi 3-Layer & Gabung Duplikat'}
              </button>
            </div>
            {layerMigrationResult && (
              <div className="mt-4 p-4 rounded-xl border border-sky-200 bg-white dark:border-sky-800/60 dark:bg-neutral-900/80 space-y-3">
                {typeof layerMigrationResult.message === 'string' && layerMigrationResult.message && (
                  <div className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    ✅ {layerMigrationResult.message}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {Object.entries(layerMigrationResult).flatMap(([key, value]) => {
                    if (key === 'ok' || key === 'success' || key === 'message') return [];
                    if (typeof value === 'number' || typeof value === 'string') {
                      return [
                        <span
                          key={key}
                          className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-semibold border bg-slate-100 text-slate-800 border-slate-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700"
                        >
                          {key}: {String(value)}
                        </span>,
                      ];
                    }
                    if (value && typeof value === 'object' && !Array.isArray(value)) {
                      return Object.entries(value as Record<string, unknown>)
                        .filter(([, subVal]) => typeof subVal === 'number' || typeof subVal === 'string')
                        .map(([subKey, subVal]) => (
                          <span
                            key={`${key}.${subKey}`}
                            className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-semibold border bg-slate-100 text-slate-800 border-slate-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700"
                          >
                            {subKey}: {String(subVal)}
                          </span>
                        ));
                    }
                    return [];
                  })}
                </div>

                {Array.isArray(layerMigrationResult.merged_duplicates) && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-neutral-400">
                      Duplikat KPI Digabungkan ({layerMigrationResult.merged_duplicates.length})
                    </div>
                    {layerMigrationResult.merged_duplicates.length === 0 ? (
                      <div className="text-xs text-slate-500 dark:text-neutral-400">
                        Tidak ada duplikat KPI ditemukan.
                      </div>
                    ) : (
                      <div className="grid gap-1.5">
                        {(layerMigrationResult.merged_duplicates as {
                          group?: string;
                          kept_id?: string;
                          deactivated_ids?: string[];
                          standups_migrated?: number;
                        }[]).map((md, idx) => (
                          <div
                            key={`${md.group || 'dup'}-${idx}`}
                            className="rounded-lg px-3 py-2 text-xs bg-slate-50 dark:bg-neutral-800/80 border border-slate-200 dark:border-neutral-700 text-slate-800 dark:text-neutral-200 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-semibold">{md.group || 'Duplikat'}</span>
                            <span className="font-mono text-[11px] text-slate-600 dark:text-neutral-300">
                              Dipertahankan: {md.kept_id || '—'} · Dinonaktifkan: {md.deactivated_ids?.length || 0} · Standup dimigrasi: {md.standups_migrated || 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {Array.isArray(layerMigrationResult.ensured_kpis) && layerMigrationResult.ensured_kpis.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-neutral-400">
                      KPI Wajib Tersinkronisasi ({layerMigrationResult.ensured_kpis.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(layerMigrationResult.ensured_kpis as string[]).map((kpiName) => (
                        <span
                          key={kpiName}
                          className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                        >
                          ✓ {kpiName}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="card" style={{ border: '1px solid rgba(215,175,124,0.35)', background: 'rgba(215,175,124,0.05)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--gold)', marginBottom: 6 }}>📦 Arsip Tahun (Read-Only) &amp; Backup Tahunan</h3>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 740 }}>
                  Setelah tutup buku (misal akhir 2026), arsipkan tahun tersebut agar terkunci <strong>Read-Only</strong> dan tidak bercampur di daftar WRM/MRM/Action Tracker tahun baru (2027).
                  Data tetap utuh 100% di database untuk Presentasi 16:9, Download PPTX, dan pembanding <strong>YoY</strong> di Dashboard YTD.
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={loadYearArchiveStats}>🔄 Refresh</button>
            </div>

            {yearStats.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>Memuat ringkasan data per tahun...</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Tahun</th>
                      <th>Status</th>
                      <th>Ringkasan Data</th>
                      <th>Aksi Arsip &amp; Backup</th>
                    </tr>
                  </thead>
                  <tbody>
                    {yearStats.map((ys) => (
                      <tr key={ys.year}>
                        <td style={{ fontWeight: 700, fontSize: 15 }}>{ys.year}</td>
                        <td>
                          {ys.is_archived ? (
                            <div>
                              <span className="badge" style={{ background: 'rgba(215,175,124,0.18)', color: 'var(--gold)', border: '1px solid rgba(215,175,124,0.4)' }}>
                                📦 Diarsipkan (Read-Only)
                              </span>
                              {ys.archived_by && (
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                                  oleh {ys.archived_by}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="badge status-achieved">✅ Tahun Aktif</span>
                          )}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <span>WRM: <strong>{ys.counts.weekly_reports}</strong></span>
                            <span>·</span>
                            <span>MRM: <strong>{ys.counts.monthly_reports}</strong></span>
                            <span>·</span>
                            <span>Target: <strong>{ys.counts.annual_targets}</strong></span>
                            <span>·</span>
                            <span>Sprint: <strong>{ys.counts.standups}</strong></span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className={ys.is_archived ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                              disabled={archivingYear === ys.year}
                              onClick={() => handleToggleArchiveYear(ys.year, !ys.is_archived)}
                            >
                              {archivingYear === ys.year
                                ? 'Memproses...'
                                : ys.is_archived
                                  ? '🔓 Buka Kunci Arsip'
                                  : `📦 Arsipkan ${ys.year}`}
                            </button>
                            <a
                              href={`/api/admin/year-backup?year=${ys.year}`}
                              download={`ZANEVA_Backup_${ys.year}.json`}
                              className="btn btn-secondary btn-sm"
                              style={{ textDecoration: 'none' }}
                            >
                              ⬇️ Backup JSON {ys.year}
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card" style={{ border: '1px solid rgba(34,197,94,0.25)', background: 'rgba(34,197,94,0.05)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: '#22C55E', marginBottom: 8 }}>Import Data JSON</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Upload file export lama untuk mengimpor brand, user histori, standup, daily report, konfigurasi sprint, dan KPI ke database aplikasi ini.
              User hasil impor akan dibuat dalam keadaan nonaktif supaya akses login tetap terkendali.
            </p>

            <div style={{ display: 'grid', gap: 12 }}>
              <input
                className="input"
                type="file"
                accept=".json,application/json"
                onChange={e => setImportFile(e.target.files?.[0] || null)}
              />
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn" style={{ background: '#22C55E', color: '#04130A', border: 'none' }} onClick={handleImportData} disabled={importing || !importFile}>
                  {importing ? 'Mengimpor...' : 'Import Sekarang'}
                </button>
                {importFile && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{importFile.name}</span>}
              </div>
            </div>

            {importSummary && (
              <div style={{ marginTop: 18, padding: 16, borderRadius: 12, border: '1px solid var(--border)', background: 'rgba(10,14,26,0.35)' }}>
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>File: <span style={{ color: 'var(--gold)' }}>{importSummary.source_file}</span></div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Record aktif setelah import:</div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {Object.entries(importSummary.counts).map(([key, value]) => (
                      <span key={key} className="badge status-on-track" style={{ fontSize: 11 }}>{key}: {value}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    User histori dari file: {importSummary.imported_user_emails.length} akun, status login {importSummary.imported_users_active ? 'aktif' : 'nonaktif'}.
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    Record dilewati: {importSummary.skipped.length}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="card" style={{ border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.05)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: '#F59E0B', marginBottom: 8 }}>🛠 Generate Dummy Data</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Isi database dengan data bohongan (Standup Pagi/Sore, Weekly Report, Target KPI, dan Snapshot KPI harian).
              Gunakan ini untuk melihat bagaimana aplikasi bekerja dengan data penuh. Data asli tidak akan dihapus.
            </p>
            <button className="btn" style={{ background: '#F59E0B', color: 'white', border: 'none' }} onClick={handleGenerateDummy} disabled={saving}>
              {saving ? 'Loading...' : 'Generate Dummy Data'}
            </button>
          </div>

          <div className="card" style={{ border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.03)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: '#F97316', marginBottom: 8 }}>🗑 Hapus User Lama Zaneva</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Hapus permanen akun: <strong>Budi (Marketplace)</strong>, <strong>Ayu (R&D)</strong>, <strong>Dian (Creative)</strong>, <strong>Sari (BM)</strong>, <strong>Rini (PR)</strong> beserta seluruh sprint dan laporan mereka.
            </p>
            <button className="btn" style={{ background: '#F97316', color: 'white', border: 'none' }} onClick={async () => {
              if (!confirm('Hapus permanen 5 user Zaneva lama (Budi, Ayu, Dian, Sari, Rini) dan semua data mereka? Aksi ini tidak bisa dibatalkan.')) return;
              setSaving(true);
              const res = await fetch('/api/admin/remove-users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emails: ['marketplace.zaneva@zaneva.id', 'rnd.zaneva@zaneva.id', 'creative.zaneva@zaneva.id', 'bm.zaneva@zaneva.id', 'pr.zaneva@zaneva.id'] }),
              });
              const data = await res.json();
              setSaving(false);
              showToast(res.ok ? `✅ ${data.message}` : `❌ ${data.error}`);
              if (res.ok) fetch('/api/users').then(r => r.json()).then(setUsers);
            }} disabled={saving}>
              {saving ? 'Menghapus...' : 'Hapus 5 User Zaneva'}
            </button>
          </div>

          <div className="card" style={{ border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.05)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: '#EF4444', marginBottom: 8 }}>⚠️ Hapus Semua Data Transaksi</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Menghapus <strong>SEMUA</strong> data operasional seperti Standup, Laporan Harian/Mingguan/Bulanan, serta data rekapan KPI.
              Master data (Brand, User, Kamus KPI) <strong>tidak akan dihapus</strong>.
              Gunakan ini sebelum benar-benar menggunakan aplikasi secara nyata (setelah selesai coba-coba dummy).
            </p>
            <button className="btn" style={{ background: '#EF4444', color: 'white', border: 'none' }} onClick={handleResetData} disabled={saving}>
              {saving ? 'Loading...' : 'Reset Data Transaksi'}
            </button>
          </div>
        </div>
      )}

      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, width: '100%', maxWidth: 600, maxHeight: '90vh', overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{title}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 20 }}>✕</button>
        </div>
        <div style={{ padding: 24 }}>{children}</div>
      </div>
    </div>
  );
}
