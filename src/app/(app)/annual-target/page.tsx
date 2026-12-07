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
  formatIdInput,
  formatNum,
  getKpiStatusClass,
  getProgressColor,
  parseNum,
  SEASONAL_WEIGHT_PRESETS,
} from '@/lib/utils';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

interface Brand {
  id: string;
  name: string;
}

interface AnnualKpiRow {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  category: string;
  agg_mode: 'sum' | 'avg';
  higher_is_better: boolean;
  has_saved_annual: boolean;
  annual_target: number;
  monthly_weights: number[];
  monthly_targets: number[];
  monthly_actuals: (number | null)[];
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
  brand_id: string;
  brand_name: string;
  current_month_index: number;
  elapsed_months: number;
  primary_kpi_id: string | null;
  primary_kpi_name: string;
  summary: {
    gmv_annual_target: number;
    gmv_ytd_target: number;
    gmv_ytd_actual: number;
    gmv_ytd_pct: number;
    gmv_annual_pct: number;
    gmv_projected: number;
    gmv_gap: number;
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
  const [presetKey, setPresetKey] = useState('fashion_id');
  const [autoCascade, setAutoCascade] = useState(true);
  const [cascadeMode, setCascadeMode] = useState<'remaining_months' | 'all_year'>('remaining_months');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const isOwner = user && ['owner', 'admin'].includes(user.role);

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
        for (const k of json.kpis) {
          nextDrafts[k.kpi_item_id] = {
            kpi_item_id: k.kpi_item_id,
            annual_target: k.annual_target ? String(k.annual_target) : '',
            monthly_weights: k.monthly_weights.length === 12 ? k.monthly_weights : [...DEFAULT_MONTHLY_WEIGHTS],
            monthly_targets: k.monthly_targets.map((v) => (v ? String(v) : '')),
            notes: k.notes || '',
          };
        }
        setDrafts(nextDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedBrand, selectedYear]);

  useEffect(() => {
    loadAnnual();
  }, [loadAnnual]);

  function handleAnnualChange(kpi: AnnualKpiRow, raw: string) {
    if (raw !== '' && !/^[\d.,\s]*$/.test(raw)) return;
    const val = parseNum(raw);
    const stored = raw.trim() === '' ? '' : String(val);
    setDrafts((prev) => {
      const cur = prev[kpi.kpi_item_id];
      const weights = cur?.monthly_weights || DEFAULT_MONTHLY_WEIGHTS;
      const monthly = distributeAnnualToMonthly(val, weights, kpi.agg_mode);
      return {
        ...prev,
        [kpi.kpi_item_id]: {
          ...(cur || { kpi_item_id: kpi.kpi_item_id, monthly_weights: weights, notes: '' }),
          annual_target: stored,
          monthly_targets: monthly.map((m) => (m ? String(m) : '')),
        },
      };
    });
  }

  function handleMonthlyChange(kpi: AnnualKpiRow, mIdx: number, raw: string) {
    if (raw !== '' && !/^[\d.,\s]*$/.test(raw)) return;
    const val = parseNum(raw);
    const stored = raw.trim() === '' ? '' : String(val);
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

  function applyPresetToAllSum() {
    const preset = SEASONAL_WEIGHT_PRESETS[presetKey];
    if (!preset || !data) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const kpi of data.kpis) {
        if (kpi.agg_mode !== 'sum') continue;
        const cur = next[kpi.kpi_item_id];
        if (!cur) continue;
        const annualVal = parseNum(cur.annual_target);
        const monthly = distributeAnnualToMonthly(annualVal, preset.weights, 'sum');
        next[kpi.kpi_item_id] = {
          ...cur,
          monthly_weights: [...preset.weights],
          monthly_targets: monthly.map((m) => (m ? String(m) : '')),
        };
      }
      return next;
    });
    showToast(`✅ Bobot "${preset.label}" diterapkan ke semua KPI SUM`);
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

  const activeChartKpi = data?.kpis.find((k) => k.kpi_item_id === chartKpiId) || data?.kpis[0] || null;
  const chartSeries = MONTH_LABELS.map((m, idx) => ({
    month: m,
    Target: activeChartKpi ? activeChartKpi.monthly_targets[idx] || 0 : 0,
    Aktual: activeChartKpi ? activeChartKpi.monthly_actuals[idx] ?? 0 : 0,
  }));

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
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {isOwner && brands.length > 0 && (
            <select className="input" style={{ width: 'auto' }} value={selectedBrand} onChange={(e) => setSelectedBrand(e.target.value)}>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <select className="input" style={{ width: 'auto' }} value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
            {yearOptions.map((y) => (
              <option key={y} value={y}>Tahun {y}</option>
            ))}
          </select>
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
                {formatNum(data.summary.gmv_annual_target, 'currency')}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                Tercapai {data.summary.gmv_annual_pct}% dari target 1 tahun
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Realisasi YTD ({data.elapsed_months} bln)
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: getProgressColor(data.summary.gmv_ytd_pct) }}>
                {formatNum(data.summary.gmv_ytd_actual, 'currency')}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                Target YTD: {formatNum(data.summary.gmv_ytd_target, 'currency')} ({data.summary.gmv_ytd_pct}%)
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                Proyeksi Akhir Tahun (Run-Rate)
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: data.summary.gmv_projected >= data.summary.gmv_annual_target ? '#10B981' : '#F59E0B' }}>
                {formatNum(data.summary.gmv_projected, 'currency')}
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
                {data.summary.gmv_gap >= 0 ? '+' : ''}{formatNum(data.summary.gmv_gap, 'currency')}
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
              <select className="input" style={{ width: 'auto' }} value={chartKpiId} onChange={(e) => setChartKpiId(e.target.value)}>
                {data.kpis.map((k) => (
                  <option key={k.kpi_item_id} value={k.kpi_item_id}>{k.kpi_name}</option>
                ))}
              </select>
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartSeries} margin={{ top: 8, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(0)}jt` : String(v))} />
                <Tooltip
                  contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                  formatter={(value: number) => activeChartKpi ? formatNum(value, activeChartKpi.unit) : value}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Target" fill="#D7AF7C" fillOpacity={0.55} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Aktual" fill="#10B981" radius={[4, 4, 0, 0]} />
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
                        <td style={{ fontWeight: 500 }}>{kpi.annual_target ? formatNum(kpi.annual_target, kpi.unit) : '—'}</td>
                        <td>{kpi.ytd_target ? formatNum(kpi.ytd_target, kpi.unit) : '—'}</td>
                        <td style={{ fontWeight: 600 }}>{formatNum(kpi.ytd_actual, kpi.unit)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="progress-bar" style={{ width: 70 }}>
                              <div className="progress-fill" style={{ width: `${Math.min(kpi.ytd_effective_pct, 100)}%`, background: color }} />
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 12, color }}>{kpi.ytd_pct}%</span>
                          </div>
                        </td>
                        <td style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                          {formatNum(kpi.projected_annual, kpi.unit)}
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
          {!isOwner && (
            <div style={{ padding: '12px 16px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 10, marginBottom: 16, fontSize: 13, color: 'var(--amber)' }}>
              Mode baca saja — hanya Owner/Admin yang dapat menyimpan perubahan Target Tahunan.
            </div>
          )}

          {/* Preset & Cascade Bar */}
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 14 }}>
              Step 1: Bobot Musiman &amp; Auto-Cascade ke Target Mingguan
            </h3>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
              <select className="input" style={{ width: 'auto', minWidth: 280 }} value={presetKey} onChange={(e) => setPresetKey(e.target.value)} disabled={!isOwner}>
                {Object.entries(SEASONAL_WEIGHT_PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <button className="btn btn-secondary btn-sm" onClick={applyPresetToAllSum} disabled={!isOwner}>
                ⚡ Terapkan Bobot ke Semua KPI SUM
              </button>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', padding: '12px 14px', background: 'var(--bg-surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={autoCascade} onChange={(e) => setAutoCascade(e.target.checked)} disabled={!isOwner} />
                <span>Otomatis generate <b>Target Mingguan</b> (4 periode/bulan) saat simpan</span>
              </label>
              {autoCascade && (
                <select className="input" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} value={cascadeMode} onChange={(e) => setCascadeMode(e.target.value as 'remaining_months' | 'all_year')} disabled={!isOwner}>
                  <option value="remaining_months">Bulan berjalan s/d Des {selectedYear} (aman untuk data lama)</option>
                  <option value="all_year">Seluruh 48 periode (Jan–Des {selectedYear})</option>
                </select>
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
                return (
                  <div key={kpi.kpi_item_id} style={{ padding: 14, background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.2fr auto', gap: 12, alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{kpi.kpi_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {kpi.unit} · {kpi.agg_mode === 'avg' ? 'Target Rata-rata (AVG)' : 'Target Kumulatif (SUM)'}
                          {!kpi.higher_is_better ? ' · Lower is Better' : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {kpi.unit === 'currency' && <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Rp</span>}
                        <input
                          className="input"
                          type="text"
                          inputMode="decimal"
                          disabled={!isOwner}
                          placeholder={kpi.unit === 'currency' ? '2.400.000.000' : '0'}
                          value={formatIdInput(draft?.annual_target || '')}
                          onChange={(e) => handleAnnualChange(kpi, e.target.value)}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        />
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
                              <input
                                className="input"
                                type="text"
                                inputMode="decimal"
                                disabled={!isOwner}
                                value={formatIdInput(draft.monthly_targets[mIdx] || '')}
                                onChange={(e) => handleMonthlyChange(kpi, mIdx, e.target.value)}
                                style={{ padding: '6px 10px', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}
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

          {isOwner && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button className="btn btn-primary" onClick={handleSaveAll} disabled={saving}>
                {saving ? 'Menyimpan & Meng-cascade...' : autoCascade ? '💾 Simpan Target Tahunan & Generate Mingguan' : '💾 Simpan Target Tahunan'}
              </button>
            </div>
          )}
        </div>
      )}

      {toast && <div className="toast toast-success">{toast}</div>}
    </div>
  );
}
