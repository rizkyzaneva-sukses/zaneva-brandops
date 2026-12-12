'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from 'recharts';
import {
  DEFAULT_MONTHLY_WEIGHTS,
  distributeAnnualToMonthly,
  formatMetricValue,
  getKpiStatusClass,
  getProgressColor,
  parseNum,
  resolveUnitType,
  type UnitTypeValue,
} from '@/lib/utils';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import SearchableSelect from '@/components/ui/SearchableSelect';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

interface Brand {
  id: string;
  name: string;
}

interface AnnualKpiRow {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  unitType?: UnitTypeValue | null;
  category: string;
  agg_mode: 'sum' | 'avg';
  higher_is_better: boolean;
  has_saved_annual: boolean;
  annual_target: number;
  monthly_weights: number[];
  monthly_targets: number[];
  monthly_actuals: (number | null)[];
  monthly_prev_actuals?: (number | null)[];
  prev_ytd_actual?: number;
  prev_annual_actual?: number;
  yoy_ytd_pct?: number | null;
  ytd_target: number;
  ytd_actual: number;
  ytd_gap: number;
  ytd_pct: number;
  ytd_effective_pct: number;
  ytd_status: string;
  ytd_status_label: string;
  annual_pct: number;
  projected_annual: number;
  notes: string;
}

interface AnnualApiResponse {
  year: number;
  prev_year?: number;
  is_archived?: boolean;
  brand_id: string;
  brand_name: string;
  current_month_index: number;
  elapsed_months: number;
  primary_kpi_id: string | null;
  primary_kpi_name: string;
  primary_kpi_unit_type?: UnitTypeValue | null;
  summary: {
    gmv_annual_target: number;
    gmv_ytd_target: number;
    gmv_ytd_actual: number;
    gmv_ytd_pct: number;
    gmv_annual_pct: number;
    gmv_projected: number;
    gmv_gap: number;
    gmv_prev_ytd_actual?: number;
    gmv_prev_annual_actual?: number;
    gmv_yoy_pct?: number | null;
    has_prev_year_data?: boolean;
    achieved_count: number;
    on_track_count: number;
    at_risk_count: number;
    behind_count: number;
  };
  kpis: AnnualKpiRow[];
}

interface DraftItem {
  kpi_item_id: string;
  annual_target: string;
  monthly_weights: number[];
  monthly_targets: string[];
  notes: string;
}

function fmtKpiMetric(
  value: number,
  kpi?: { unit?: string | null; unitType?: UnitTypeValue | string | null; kpi_name?: string } | null
): string {
  const resolved = resolveUnitType(kpi?.unit || 'currency', kpi?.unitType, kpi?.kpi_name);
  return formatMetricValue(value, resolved, kpi?.kpi_name);
}

export default function AnnualTargetPage() {
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1, currentYear + 2];

  const [user, setUser] = useState<{ role: string; brand_id: string | null } | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [tab, setTab] = useState<'ytd' | 'setup'>('ytd');
  const [data, setData] = useState<AnnualApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [chartKpiId, setChartKpiId] = useState('');

  // Setup draft state
  const [drafts, setDrafts] = useState<Record<string, DraftItem>>({});
  const [expandedKpi, setExpandedKpi] = useState<string | null>(null);
  const [customWeights, setCustomWeights] = useState<string[]>(DEFAULT_MONTHLY_WEIGHTS.map((w) => String(w)));
  const [autoCascade, setAutoCascade] = useState(true);
  const [cascadeMode, setCascadeMode] = useState<'remaining_months' | 'all_year'>('remaining_months');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const isOwner = Boolean(user && ['owner', 'admin'].includes(user.role));
  const canManageTargets = Boolean(user && ['owner', 'admin', 'brand_manager'].includes(user.role));
  const canEdit = Boolean(canManageTargets && !data?.is_archived);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  }

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user);
        if (d.user?.brand_id) setSelectedBrand(d.user.brand_id);
      });
    fetch('/api/brands?status=active')
      .then((r) => r.json())
      .then((list: Brand[]) => {
        if (Array.isArray(list)) {
          setBrands(list);
          setSelectedBrand((prev) => prev || list[0]?.id || '');
        }
      });
  }, []);

  useEffect(() => {
    if (user?.role === 'brand_manager' && user.brand_id && selectedBrand !== user.brand_id) {
      setSelectedBrand(user.brand_id);
    }
  }, [user, selectedBrand]);

  const loadAnnual = useCallback(async () => {
    if (!selectedBrand) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/annual-targets?brand_id=${selectedBrand}&year=${selectedYear}`);
      if (res.ok) {
        const json: AnnualApiResponse = await res.json();
        setData(json);
        setChartKpiId((prev) =>
          json.kpis.some((k) => k.kpi_item_id === prev) ? prev : json.primary_kpi_id || json.kpis[0]?.kpi_item_id || ''
        );

        const nextDrafts: Record<string, DraftItem> = {};
        let loadedWeights: number[] | null = null;
        for (const k of json.kpis) {
          const w = k.monthly_weights.length === 12 ? k.monthly_weights : [...DEFAULT_MONTHLY_WEIGHTS];
          if (!loadedWeights && k.agg_mode === 'sum' && k.has_saved_annual) {
            loadedWeights = w;
          }
          nextDrafts[k.kpi_item_id] = {
            kpi_item_id: k.kpi_item_id,
            annual_target: k.annual_target ? String(k.annual_target) : '',
            monthly_weights: w,
            monthly_targets: k.monthly_targets.map((v) => (v ? String(v) : '')),
            notes: k.notes || '',
          };
        }
        setDrafts(nextDrafts);
        if (loadedWeights) {
          setCustomWeights(loadedWeights.map((n) => String(n)));
        } else {
          setCustomWeights(DEFAULT_MONTHLY_WEIGHTS.map((n) => String(n)));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedBrand, selectedYear]);

  useEffect(() => {
    loadAnnual();
  }, [loadAnnual]);

  const parsedCustomWeights = customWeights.map((w) => Math.max(0, parseNum(w)));
  const totalCustomWeight = Math.round(parsedCustomWeights.reduce((a, b) => a + b, 0) * 100) / 100;
  const s1Weight = Math.round(parsedCustomWeights.slice(0, 6).reduce((a, b) => a + b, 0) * 100) / 100;
  const s2Weight = Math.round(parsedCustomWeights.slice(6, 12).reduce((a, b) => a + b, 0) * 100) / 100;

  function handleAnnualChange(kpi: AnnualKpiRow, stored: string, val: number) {
    setDrafts((prev) => {
      const cur = prev[kpi.kpi_item_id];
      const weights = totalCustomWeight > 0 ? parsedCustomWeights : (cur?.monthly_weights || DEFAULT_MONTHLY_WEIGHTS);
      const monthly = distributeAnnualToMonthly(val, weights, kpi.agg_mode);
      return {
        ...prev,
        [kpi.kpi_item_id]: {
          ...(cur || { kpi_item_id: kpi.kpi_item_id, monthly_weights: weights, notes: '' }),
          annual_target: stored,
          monthly_weights: [...weights],
          monthly_targets: monthly.map((m) => (m ? String(m) : '')),
        },
      };
    });
  }

  function handleCustomWeightChange(mIdx: number, raw: string) {
    if (raw !== '' && !/^[\d.,]*$/.test(raw)) return;
    setCustomWeights((prev) => prev.map((v, i) => (i === mIdx ? raw : v)));
  }

  function normalizeWeightsTo100() {
    const sum = parsedCustomWeights.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
      setCustomWeights(DEFAULT_MONTHLY_WEIGHTS.map((n) => String(n)));
      return;
    }
    const scaled = parsedCustomWeights.map((w) => Math.round((w / sum) * 10000) / 100);
    const diff = Math.round((100 - scaled.reduce((a, b) => a + b, 0)) * 100) / 100;
    scaled[11] = Math.max(0, Math.round((scaled[11] + diff) * 100) / 100);
    setCustomWeights(scaled.map((n) => String(n)));
    showToast('✅ Bobot dinormalisasi tepat menjadi 100%');
  }

  function applyCustomWeightsToAllSum() {
    if (!data) return;
    if (totalCustomWeight <= 0) {
      showToast('❌ Isi bobot % bulan terlebih dahulu');
      return;
    }
    const weightsToApply = [...parsedCustomWeights];
    setDrafts((prev) => {
      const next = { ...prev };
      for (const kpi of data.kpis) {
        if (kpi.agg_mode !== 'sum') continue;
        const cur = next[kpi.kpi_item_id];
        if (!cur) continue;
        const annualVal = parseNum(cur.annual_target);
        const monthly = distributeAnnualToMonthly(annualVal, weightsToApply, 'sum');
        next[kpi.kpi_item_id] = {
          ...cur,
          monthly_weights: [...weightsToApply],
          monthly_targets: monthly.map((m) => (m ? String(m) : '')),
        };
      }
      return next;
    });
    showToast(`✅ Porsi custom (S1 ${s1Weight}% / S2 ${s2Weight}%) diterapkan ke semua KPI SUM`);
  }

  function handleMonthlyChange(kpi: AnnualKpiRow, mIdx: number, stored: string) {
    setDrafts((prev) => {
      const cur = prev[kpi.kpi_item_id];
      if (!cur) return prev;
      const nextMonthly = [...cur.monthly_targets];
      nextMonthly[mIdx] = stored;
      const nums = nextMonthly.map((v) => parseNum(v));
      const newAnnual =
        kpi.agg_mode === 'avg'
          ? (() => {
              const nonZero = nums.filter((n) => n > 0);
              return nonZero.length > 0 ? Math.round((nonZero.reduce((a, b) => a + b, 0) / nonZero.length) * 100) / 100 : 0;
            })()
          : nums.reduce((a, b) => a + b, 0);
      return {
        ...prev,
        [kpi.kpi_item_id]: {
          ...cur,
          monthly_targets: nextMonthly,
          annual_target: newAnnual ? String(newAnnual) : '',
        },
      };
    });
  }

  async function handleSaveAll() {
    if (!selectedBrand || !data) return;
    setSaving(true);
    const items = data.kpis
      .map((kpi) => {
        const d = drafts[kpi.kpi_item_id];
        if (!d) return null;
        return {
          kpi_item_id: kpi.kpi_item_id,
          annual_target: parseNum(d.annual_target),
          monthly_weights: d.monthly_weights,
          monthly_targets: d.monthly_targets.map((v) => parseNum(v)),
          notes: d.notes,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x && (x.annual_target > 0 || x.monthly_targets.some((m) => m > 0)));

    if (items.length === 0) {
      setSaving(false);
      showToast('❌ Isi minimal 1 target tahunan sebelum menyimpan');
      return;
    }

    const res = await fetch('/api/annual-targets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand_id: selectedBrand,
        year: selectedYear,
        items,
        auto_cascade_weeks: autoCascade,
        cascade_mode: cascadeMode,
      }),
    });
    setSaving(false);

    if (res.ok) {
      const out = await res.json();
      showToast(
        autoCascade
          ? `✅ ${out.saved_annual} target tahunan tersimpan & ${out.generated_weekly} target mingguan di-generate!`
          : `✅ ${out.saved_annual} target tahunan tersimpan!`
      );
      await loadAnnual();
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(`❌ ${err.error || 'Gagal menyimpan target tahunan'}`);
    }
  }

  const prevYearLabel = data?.prev_year ?? selectedYear - 1;
  const primaryKpiMeta =
    data?.kpis.find((k) => k.kpi_item_id === data.primary_kpi_id) ||
    (data
      ? {
          unit: 'currency',
          unitType: data.primary_kpi_unit_type || 'CURRENCY',
          kpi_name: data.primary_kpi_name,
        }
      : null);
  const activeChartKpi = data?.kpis.find((k) => k.kpi_item_id === chartKpiId) || data?.kpis[0] || null;
  const hasPrevChartData = Boolean(activeChartKpi?.prev_annual_actual && activeChartKpi.prev_annual_actual > 0);
  const chartSeries = MONTH_LABELS.map((m, idx) => ({
    month: m,
    Target: activeChartKpi ? activeChartKpi.monthly_targets[idx] || 0 : 0,
    Aktual: activeChartKpi ? activeChartKpi.monthly_actuals[idx] ?? 0 : 0,
    PrevAktual: activeChartKpi?.monthly_prev_actuals ? activeChartKpi.monthly_prev_actuals[idx] ?? 0 : 0,
  }));

  const brandSelectOptions = brands.map((b) => ({ value: b.id, label: b.name }));
  const yearSelectOptions = yearOptions.map((y) => ({ value: String(y), label: `Tahun ${y}` }));
  const chartKpiOptions = (data?.kpis || []).map((k) => ({ value: k.kpi_item_id, label: k.kpi_name }));
  const cascadeModeOptions = [
    { value: 'remaining_months', label: `Bulan berjalan s/d Des ${selectedYear} (aman untuk data lama)` },
    { value: 'all_year', label: `Seluruh 48 periode (Jan–Des ${selectedYear})` },
  ];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Target Tahunan &amp; YTD</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Rekam target setahun, pecah otomatis ke 12 bulan &amp; 48 periode minggu, dan kawal pencapaian YTD
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 items-center w-full sm:w-auto">
          {brands.length > 0 && (
            <div className="w-full sm:w-52">
              <SearchableSelect
                options={brandSelectOptions}
                value={selectedBrand}
                onChange={(val) => {
                  if (isOwner) setSelectedBrand(val);
                }}
                disabled={!isOwner}
                placeholder="Pilih brand..."
                searchPlaceholder="Cari brand..."
              />
            </div>
          )}
          <div className="w-full sm:w-40">
            <SearchableSelect
              options={yearSelectOptions}
              value={String(selectedYear)}
              onChange={(val) => setSelectedYear(Number(val || currentYear))}
              placeholder="Pilih tahun..."
              searchPlaceholder="Cari tahun..."
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 24, background: 'var(--bg-surface)', padding: 4, borderRadius: 10, width: 'fit-content', border: '1px solid var(--border)' }}>
        <button
          onClick={() => setTab('ytd')}
          style={{
            padding: '8px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
            background: tab === 'ytd' ? 'var(--gold-fill)' : 'transparent',
            color: tab === 'ytd' ? '#0B0B0B' : 'var(--text-secondary)',
          }}
        >
          📊 Dashboard YTD &amp; Proyeksi
        </button>
        <button
          onClick={() => setTab('setup')}
          style={{
            padding: '8px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
            background: tab === 'setup' ? 'var(--gold-fill)' : 'transparent',
            color: tab === 'setup' ? '#0B0B0B' : 'var(--text-secondary)',
          }}
        >
          🎯 Atur Target Tahunan &amp; Cascade
        </button>
      </div>

      {data?.is_archived && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'rgba(215,175,124,0.12)', border: '1px solid rgba(215,175,124,0.35)', fontSize: 13, color: 'var(--gold)' }}>
          📦 <strong>Tahun {selectedYear} Diarsipkan (Read-Only)</strong> — Data historis terkunci aman &amp; otomatis dipakai sebagai pembanding YoY di Tahun {selectedYear + 1}.
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Memuat data target tahunan...</div>
      ) : !data ? (
        <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>Pilih brand untuk memulai.</div>
      ) : tab === 'ytd' ? (
        <>
          {/* Executive Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 24 }}>
            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Target Setahun ({data.primary_kpi_name})
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--gold)' }}>
                {fmtKpiMetric(data.summary.gmv_annual_target, primaryKpiMeta)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                Tercapai {data.summary.gmv_annual_pct}% dari target 1 tahun
                {data.summary.gmv_prev_annual_actual ? ` · Aktual ${prevYearLabel}: ${fmtKpiMetric(data.summary.gmv_prev_annual_actual, primaryKpiMeta)}` : ''}
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Realisasi YTD ({data.elapsed_months} bln)
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: getProgressColor(data.summary.gmv_ytd_pct) }}>
                {fmtKpiMetric(data.summary.gmv_ytd_actual, primaryKpiMeta)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span>Target YTD: {fmtKpiMetric(data.summary.gmv_ytd_target, primaryKpiMeta)} ({data.summary.gmv_ytd_pct}%)</span>
                {data.summary.gmv_yoy_pct !== null && data.summary.gmv_yoy_pct !== undefined && (
                  <span
                    className={`badge ${data.summary.gmv_yoy_pct >= 0 ? 'status-achieved' : 'status-behind'}`}
                    style={{ fontSize: 10 }}
                  >
                    {data.summary.gmv_yoy_pct >= 0 ? '▲ +' : '▼ '}{data.summary.gmv_yoy_pct}% YoY vs {prevYearLabel}
                  </span>
                )}
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Proyeksi Akhir Tahun (Run-Rate)
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: data.summary.gmv_projected >= data.summary.gmv_annual_target ? '#10B981' : '#F59E0B' }}>
                {fmtKpiMetric(data.summary.gmv_projected, primaryKpiMeta)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                Estimasi bila ritme {data.elapsed_months} bln berlanjut
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Selisih YTD (Surplus / Defisit)
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: data.summary.gmv_gap >= 0 ? '#10B981' : '#EF4444' }}>
                {data.summary.gmv_gap >= 0 ? '+' : ''}{fmtKpiMetric(data.summary.gmv_gap, primaryKpiMeta)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                {data.summary.gmv_gap < 0 ? 'Perlu catch-up di bulan tersisa' : 'Di atas rencana YTD'}
              </div>
            </div>
          </div>

          {/* Monthly Chart */}
          <div className="card" style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600 }}>Target vs Aktual Bulanan — {selectedYear}</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Sumber: Monthly Report submitted → Weekly Report → Live Daily Log</p>
              </div>
              <div className="w-full sm:w-64">
                <SearchableSelect
                  options={chartKpiOptions}
                  value={chartKpiId}
                  onChange={setChartKpiId}
                  placeholder="Pilih KPI..."
                  searchPlaceholder="Cari KPI..."
                />
              </div>
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartSeries} margin={{ top: 8, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(0)}jt` : String(v))} />
                <Tooltip
                  contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--text-primary)' }}
                  formatter={(value: number) => (activeChartKpi ? fmtKpiMetric(value, activeChartKpi) : value)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hasPrevChartData && (
                  <Bar dataKey="PrevAktual" name={`Aktual ${prevYearLabel}`} fill="#64748B" fillOpacity={0.55} radius={[4, 4, 0, 0]} />
                )}
                <Bar dataKey="Target" name={`Target ${selectedYear}`} fill="#D7AF7C" fillOpacity={0.65} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Aktual" name={`Aktual ${selectedYear}`} fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* YTD Table */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>Scorecard Tahunan &amp; YTD — {data.brand_name} ({selectedYear})</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>KPI</th>
                    <th>Target Setahun</th>
                    <th>Target YTD</th>
                    <th>Aktual YTD</th>
                    <th>YoY vs {prevYearLabel}</th>
                    <th>Pencapaian YTD</th>
                    <th>Proyeksi Setahun</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.kpis.map((kpi) => {
                    const color = getProgressColor(kpi.ytd_effective_pct);
                    return (
                      <tr key={kpi.kpi_item_id}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{kpi.kpi_name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {kpi.agg_mode === 'avg' ? 'rata-rata' : 'kumulatif'}
                            {!kpi.higher_is_better ? ' · lower better' : ''}
                          </div>
                        </td>
                        <td style={{ fontWeight: 500 }}>{kpi.annual_target ? fmtKpiMetric(kpi.annual_target, kpi) : '—'}</td>
                        <td>{kpi.ytd_target ? fmtKpiMetric(kpi.ytd_target, kpi) : '—'}</td>
                        <td style={{ fontWeight: 600 }}>{fmtKpiMetric(kpi.ytd_actual, kpi)}</td>
                        <td>
                          {kpi.yoy_ytd_pct !== null && kpi.yoy_ytd_pct !== undefined ? (
                            <div>
                              <span
                                style={{
                                  fontWeight: 700,
                                  fontSize: 12,
                                  color: (kpi.higher_is_better ? kpi.yoy_ytd_pct >= 0 : kpi.yoy_ytd_pct <= 0) ? '#10B981' : '#EF4444',
                                }}
                              >
                                {kpi.yoy_ytd_pct >= 0 ? '▲ +' : '▼ '}{kpi.yoy_ytd_pct}%
                              </span>
                              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                {prevYearLabel}: {fmtKpiMetric(kpi.prev_ytd_actual || 0, kpi)}
                              </div>
                            </div>
                          ) : kpi.prev_annual_actual ? (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {prevYearLabel}: {fmtKpiMetric(kpi.prev_annual_actual, kpi)}
                            </span>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="progress-bar" style={{ width: 70 }}>
                              <div className="progress-fill" style={{ width: `${Math.min(kpi.ytd_effective_pct, 100)}%`, background: color }} />
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 12, color }}>{kpi.ytd_pct}%</span>
                          </div>
                        </td>
                        <td style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                          {fmtKpiMetric(kpi.projected_annual, kpi)}
                        </td>
                        <td>
                          <span className={`badge ${getKpiStatusClass(kpi.ytd_effective_pct)}`} style={{ fontSize: 10 }}>
                            {kpi.ytd_status_label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* SETUP TAB */
        <div>
          {!canEdit && (
            <div style={{ padding: '12px 16px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 10, marginBottom: 16, fontSize: 13, color: 'var(--amber)' }}>
              {data?.is_archived
                ? `Mode Arsip — Tahun ${selectedYear} terkunci Read-Only. Buka kunci arsip di Pengaturan → Sistem jika perlu mengubah target.`
                : 'Mode baca saja — hanya Owner, Admin, atau Brand Manager yang dapat menyimpan perubahan Target Tahunan.'}
            </div>
          )}

          {/* Custom Monthly % Weights & Cascade Bar */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 4 }}>
                  Step 1: Atur Porsi % per Bulan &amp; Auto-Cascade
                </h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Atur sendiri persentase pembagian target bulanan (Jan–Des) sesuai pola historis brand Anda (misal Semester 2 jauh lebih besar dari Semester 1).
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!canEdit}
                  onClick={() => setCustomWeights(DEFAULT_MONTHLY_WEIGHTS.map((n) => String(n)))}
                >
                  Rata 12 Bln
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!canEdit}
                  onClick={() => setCustomWeights(['4', '4', '5', '5', '6', '6', '10', '11', '12', '12', '12', '13'])}
                >
                  Contoh S1 30% / S2 70%
                </button>
              </div>
            </div>

            {/* 12-Month Editable % Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 8, marginBottom: 14 }}>
              {MONTH_LABELS.map((mLabel, mIdx) => (
                <div key={mLabel} style={{ padding: '8px 10px', background: 'var(--bg-surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: mIdx >= 6 ? 'var(--gold)' : 'var(--text-muted)', marginBottom: 4 }}>
                    {mLabel} {mIdx >= 6 ? '(S2)' : '(S1)'}
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input
                      className="input"
                      type="text"
                      inputMode="decimal"
                      disabled={!canEdit}
                      value={customWeights[mIdx]}
                      onChange={(e) => handleCustomWeightChange(mIdx, e.target.value)}
                      style={{ padding: '5px 7px', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>%</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Live Totals + Apply Action */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge role-admin_marketplace">Semester 1: {s1Weight}%</span>
                <span className="badge role-owner">Semester 2: {s2Weight}%</span>
                <span className={`badge ${Math.abs(totalCustomWeight - 100) < 0.05 ? 'status-achieved' : 'status-at-risk'}`}>
                  Total: {totalCustomWeight}%
                </span>
                {Math.abs(totalCustomWeight - 100) >= 0.05 && canEdit && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={normalizeWeightsTo100}>
                    ⚖️ Normalisasi ke 100%
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={applyCustomWeightsToAllSum} disabled={!canEdit}>
                ⚡ Terapkan % ke Semua KPI SUM
              </button>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', padding: '12px 14px', background: 'var(--bg-surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={autoCascade} onChange={(e) => setAutoCascade(e.target.checked)} disabled={!canEdit} />
                <span>Otomatis generate <b>Target Mingguan</b> (4 periode/bulan) saat simpan</span>
              </label>
              {autoCascade && (
                <div className="w-full sm:w-96">
                  <SearchableSelect
                    options={cascadeModeOptions}
                    value={cascadeMode}
                    onChange={(val) => setCascadeMode((val === 'all_year' ? 'all_year' : 'remaining_months'))}
                    disabled={!canEdit}
                    placeholder="Pilih mode cascade..."
                    searchPlaceholder="Cari mode..."
                  />
                </div>
              )}
            </div>
          </div>

          {/* KPI Annual Editor */}
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 14 }}>
              Step 2: Input Target Tahunan — {data.brand_name} ({selectedYear})
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
              Untuk KPI kumulatif (Omzet, Order, Spend), target setahun otomatis dipecah ke 12 bulan sesuai bobot. Untuk KPI rata-rata (ROAS, Rating), target bulanan &amp; mingguan sama dengan target setahun. Klik &quot;Rincian 12 Bln&quot; untuk ubah manual bulan tertentu.
            </p>
            <div style={{ display: 'grid', gap: 12 }}>
              {data.kpis.map((kpi) => {
                const draft = drafts[kpi.kpi_item_id];
                const isExpanded = expandedKpi === kpi.kpi_item_id;
                const resolvedUnitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.kpi_name);
                const allowDecimal = resolvedUnitType === 'PERCENT' || resolvedUnitType === 'DECIMAL' || kpi.agg_mode === 'avg';
                return (
                  <div key={kpi.kpi_item_id} style={{ padding: 14, background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.2fr auto', gap: 12, alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{kpi.kpi_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {resolvedUnitType} · {kpi.agg_mode === 'avg' ? 'Target Rata-rata (AVG)' : 'Target Kumulatif (SUM)'}
                          {!kpi.higher_is_better ? ' · Lower is Better' : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {resolvedUnitType === 'CURRENCY' && <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Rp</span>}
                        <FormattedNumberInput
                          className="input"
                          allowDecimal={allowDecimal}
                          disabled={!canEdit}
                          placeholder={resolvedUnitType === 'CURRENCY' ? '2.400.000.000' : '0'}
                          value={draft?.annual_target || ''}
                          onValueChange={(canonical, num) => handleAnnualChange(kpi, canonical, num)}
                        />
                        {resolvedUnitType === 'PERCENT' && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>%</span>}
                        {resolvedUnitType === 'DECIMAL' && !/rating/i.test(kpi.kpi_name) && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>x</span>}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setExpandedKpi(isExpanded ? null : kpi.kpi_item_id)}
                      >
                        {isExpanded ? '▲ Tutup 12 Bln' : '▼ Rincian 12 Bln'}
                      </button>
                    </div>

                    {isExpanded && draft && (
                      <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                          {MONTH_LABELS.map((mLabel, mIdx) => (
                            <div key={mLabel}>
                              <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                                {mLabel} {selectedYear} {kpi.agg_mode === 'sum' ? `(${draft.monthly_weights[mIdx]}%)` : ''}
                              </label>
                              <FormattedNumberInput
                                className="input"
                                allowDecimal={allowDecimal}
                                disabled={!canEdit}
                                value={draft.monthly_targets[mIdx] || ''}
                                onValueChange={(canonical) => handleMonthlyChange(kpi, mIdx, canonical)}
                                style={{ padding: '6px 10px', fontSize: 12 }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {canEdit && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button className="btn btn-primary" onClick={handleSaveAll} disabled={saving}>
                {saving ? 'Menyimpan & Meng-cascade...' : autoCascade ? '💾 Simpan Target Tahunan & Generate Mingguan' : '💾 Simpan Target Tahunan'}
              </button>
            </div>
          )}
        </div>
      )}

      {toast && <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>}
    </div>
  );
}
