'use client';

import { useState, useEffect, useRef, Suspense, type MouseEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  getCurrentWeek,
  getWeekOptions,
  getBusinessDateISO,
  formatMetricValue,
  evaluateMetricScore,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
  type EvaluatedScoreStatus,
} from '@/lib/utils';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';

interface KpiData {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  category: string;
  metricCategory?: MetricCategoryType;
  scoringDirection?: ScoringDirectionType;
  unitType?: UnitTypeValue;
  aggregateTargetCode?: string | null;
  target_value: number;
  actual_value: number | null;
  pct: number;
  effective_pct?: number;
  score_kind?: 'info_only' | 'no_target' | 'no_data' | 'scored';
  score_label?: string;
  higher_is_better?: boolean;
  status: string;
  status_label: string;
  is_from_weekly_report: boolean;
  pace_status?: string;
  pace_label?: string;
  expected_pct?: number;
  required_daily?: number;
}

type LayerFilter = 'KPI_CORE' | 'DAILY_ACTIVITY' | 'OKR_PROJECT' | 'ALL';

const LAYER_FILTER_OPTIONS: { value: LayerFilter; label: string }[] = [
  { value: 'KPI_CORE', label: 'KPI Utama & Info' },
  { value: 'DAILY_ACTIVITY', label: 'Daily Activity' },
  { value: 'OKR_PROJECT', label: 'OKR & Project' },
  { value: 'ALL', label: 'Semua Layer' },
];

function matchesLayerFilter(kpi: KpiData, filter: LayerFilter): boolean {
  if (filter === 'ALL') return true;
  const cat = resolveMetricCategory(kpi.metricCategory, kpi.kpi_name);
  if (filter === 'KPI_CORE') return cat === 'KPI_UTAMA' || cat === 'INFO_ONLY';
  if (filter === 'DAILY_ACTIVITY') return cat === 'DAILY_ACTIVITY';
  if (filter === 'OKR_PROJECT') return cat === 'OKR' || cat === 'PROJECT';
  return true;
}

function evaluateKpiMonitorRow(kpi: KpiData) {
  const metricCategory = resolveMetricCategory(kpi.metricCategory, kpi.kpi_name);
  const higherIsBetter = kpi.higher_is_better !== false && kpi.scoringDirection !== 'LOWER_IS_BETTER';
  const scoringDirection = resolveScoringDirection(kpi.scoringDirection, higherIsBetter, metricCategory);
  const unitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.kpi_name);
  const evaluation = evaluateMetricScore({
    actual: kpi.actual_value,
    target: kpi.target_value,
    metricCategory,
    scoringDirection,
  });
  return { metricCategory, scoringDirection, unitType, evaluation };
}

function progressColorForStatus(status: EvaluatedScoreStatus): string {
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

function layerBadgeLabel(cat: MetricCategoryType): string {
  if (cat === 'INFO_ONLY') return 'Info';
  if (cat === 'DAILY_ACTIVITY') return 'Activity';
  if (cat === 'OKR') return 'OKR';
  if (cat === 'PROJECT') return 'Project';
  return 'KPI Utama';
}

interface Brand { id: string; name: string; }

interface TrendPoint { week_label: string;[kpiName: string]: string | number; }

export default function KpiMonitorPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--text-muted)' }}>Memuat Monitor KPI...</div>}>
      <KpiMonitorContent />
    </Suspense>
  );
}

function KpiMonitorContent() {
  const searchParams = useSearchParams();
  const urlBrandId = searchParams.get('brand_id') || '';
  const [user, setUser] = useState<{ role: string; brand_id: string | null; brand_name: string | null } | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selectedBrand, setSelectedBrand] = useState<string>(urlBrandId);
  const [layerFilter, setLayerFilter] = useState<LayerFilter>('KPI_CORE');
  const [view, setView] = useState<'today' | 'week'>('week');
  const [pageTab, setPageTab] = useState<'monitor' | 'trend'>('monitor');
  const [kpis, setKpis] = useState<KpiData[]>([]);
  const [loading, setLoading] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const lastExportAtRef = useRef<number>(0);
  const [hasWeeklyReport, setHasWeeklyReport] = useState(false);
  const weekOptions = getWeekOptions(6);
  const [selectedWeekLabel, setSelectedWeekLabel] = useState<string>(weekOptions[0]?.week_label || '');
  const week = weekOptions.find(w => w.week_label === selectedWeekLabel) || getCurrentWeek();

  // Trend state
  const [trendData, setTrendData] = useState<TrendPoint[]>([]);
  const [trendKpiNames, setTrendKpiNames] = useState<string[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => {
      setUser(d.user);
      if (d.user?.role === 'brand_manager' && d.user?.brand_id) {
        setSelectedBrand(d.user.brand_id);
      } else if (urlBrandId) {
        setSelectedBrand(urlBrandId);
      } else if (d.user?.brand_id) {
        setSelectedBrand(d.user.brand_id);
      }
    });
    fetch('/api/brands?status=active').then(r => r.json()).then((list: Brand[]) => {
      if (Array.isArray(list)) {
        setBrands(list);
        if (!urlBrandId) {
          setSelectedBrand((prev) => prev || list[0]?.id || '');
        }
      }
    });
  }, [urlBrandId]);

  useEffect(() => {
    if (!selectedBrand) return;
    setLoading(true);
    const dayParam = view === 'today' ? `&day=${getBusinessDateISO()}` : '';
    fetch(`/api/kpi-monitor?brand_id=${selectedBrand}&week_start=${week.week_start}&week_end=${week.week_end}&week_label=${encodeURIComponent(week.week_label)}${dayParam}`)
      .then(r => r.json())
      .then(d => { setKpis(d.kpis || []); setHasWeeklyReport(d.has_weekly_report); setLoading(false); })
      .catch(() => setLoading(false));
  }, [selectedBrand, selectedWeekLabel, view]);

  // Load trend data when switching to trend tab
  useEffect(() => {
    if (pageTab !== 'trend' || !selectedBrand) return;
    setTrendLoading(true);

    // Fetch KPI data for last 8 weeks
    const weeksToFetch = weekOptions.slice(0, 8).reverse(); // oldest first
    Promise.all(
      weeksToFetch.map(w =>
        fetch(`/api/kpi-monitor?brand_id=${selectedBrand}&week_start=${w.week_start}&week_end=${w.week_end}&week_label=${encodeURIComponent(w.week_label)}`)
          .then(r => r.json())
          .then(d => ({ week_label: w.week_label, kpis: (d.kpis || []) as KpiData[] }))
          .catch(() => ({ week_label: w.week_label, kpis: [] as KpiData[] }))
      )
    ).then(results => {
      // Build trend data
      const allKpiNames = new Set<string>();
      const points: TrendPoint[] = results.map(r => {
        const point: TrendPoint = { week_label: r.week_label.replace(/\[.*?\]/, '').trim() };
        r.kpis.forEach((k: KpiData) => {
          if (!matchesLayerFilter(k, layerFilter)) return;
          const { evaluation } = evaluateKpiMonitorRow(k);
          if (evaluation.kind !== 'scored' || evaluation.score === null) return;
          allKpiNames.add(k.kpi_name);
          point[k.kpi_name] = evaluation.score;
        });
        return point;
      });
      setTrendData(points);
      setTrendKpiNames(Array.from(allKpiNames));
      setTrendLoading(false);
    });
  }, [pageTab, selectedBrand, layerFilter]);

  const isOwner = user && ['owner', 'admin'].includes(user.role);
  const filteredKpis = kpis.filter((k) => matchesLayerFilter(k, layerFilter));
  const evaluatedKpis = filteredKpis.map((kpi) => ({ kpi, ...evaluateKpiMonitorRow(kpi) }));
  const scoredRows = evaluatedKpis.filter((row) => row.evaluation.kind === 'scored');

  function csvCell(val: unknown): string {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  }

  function exportCSV(e?: MouseEvent<HTMLButtonElement>) {
    e?.currentTarget?.blur();
    const now = Date.now();
    if (exportingCsv || now - lastExportAtRef.current < 1500) return;
    lastExportAtRef.current = now;
    setExportingCsv(true);

    const rows = [['KPI', 'Layer', 'Target', 'Aktual', 'Pencapaian (%)', 'Score Efektif (%)', 'Status']];
    evaluatedKpis.forEach(({ kpi, metricCategory, unitType, evaluation }) => {
      const targetStr = kpi.target_value > 0 ? formatMetricValue(kpi.target_value, unitType, kpi.kpi_name) : '—';
      const actualStr = kpi.actual_value !== null ? formatMetricValue(kpi.actual_value, unitType, kpi.kpi_name) : '—';
      const pctStr = evaluation.kind === 'scored' && evaluation.pct !== null ? String(evaluation.pct) : '—';
      const scoreStr = evaluation.kind === 'scored' && evaluation.score !== null ? String(evaluation.score) : '—';
      rows.push([
        kpi.kpi_name,
        layerBadgeLabel(metricCategory),
        targetStr,
        actualStr,
        pctStr,
        scoreStr,
        evaluation.label,
      ]);
    });
    const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KPI_${selectedBrand}_${week.week_label.replace(/\s/g, '_')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setTimeout(() => setExportingCsv(false), 1500);
  }

  const TREND_COLORS = ['#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4', '#84CC16'];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Monitor KPI</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>{week.week_label}</p>
        </div>

        <div className="flex flex-wrap gap-2.5 items-center w-full lg:w-auto">
          {/* Brand selector (owner) */}
          {isOwner && brands.length > 0 && (
            <div className="w-full sm:w-48">
              <SearchableSelect
                options={brands.map(b => ({ value: b.id, label: b.name }))}
                value={selectedBrand}
                onChange={setSelectedBrand}
                placeholder="Pilih Brand..."
                searchPlaceholder="Cari brand..."
              />
            </div>
          )}

          {/* Layer filter */}
          <div className="w-full sm:w-48">
            <SearchableSelect
              options={LAYER_FILTER_OPTIONS}
              value={layerFilter}
              onChange={(val) => setLayerFilter((val as LayerFilter) || 'KPI_CORE')}
              placeholder="Filter Layer..."
              searchPlaceholder="Cari layer..."
            />
          </div>

          {pageTab === 'monitor' && (
            <>
              {/* Week selector */}
              <div className="w-full sm:w-64">
                <SearchableSelect
                  options={weekOptions.map(w => ({ value: w.week_label, label: w.week_label }))}
                  value={selectedWeekLabel}
                  onChange={(val) => { if (val) setSelectedWeekLabel(val); }}
                  placeholder="Pilih Minggu..."
                  searchPlaceholder="Cari minggu..."
                />
              </div>

              {/* View toggle */}
              <div style={{ display: 'flex', gap: 4, background: 'var(--bg-surface)', padding: 3, borderRadius: 8, border: '1px solid var(--border)' }}>
                {(['today', 'week'] as const).map(v => (
                  <button key={v} onClick={() => setView(v)} style={{ padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: view === v ? 'var(--gold-fill)' : 'transparent', color: view === v ? '#0B0B0B' : 'var(--text-secondary)' }}>
                    {v === 'today' ? 'Hari Ini' : 'Minggu Ini'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={(e) => exportCSV(e)}
                onKeyDown={(e) => {
                  if (e.repeat) e.preventDefault();
                }}
                disabled={exportingCsv}
              >
                {exportingCsv ? '⏳ Mengunduh...' : '⬇ Export CSV'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Page Tab Toggle */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 24, background: 'var(--bg-surface)', padding: 4, borderRadius: 10, width: 'fit-content', border: '1px solid var(--border)' }}>
        {(['monitor', 'trend'] as const).map(t => (
          <button key={t} onClick={() => setPageTab(t)}
            style={{ padding: '8px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, background: pageTab === t ? 'var(--gold-fill)' : 'transparent', color: pageTab === t ? '#0B0B0B' : 'var(--text-secondary)', transition: 'background-color 140ms ease, color 140ms ease' }}>
            {t === 'monitor' ? '📊 Monitor' : '📈 Trend'}
          </button>
        ))}
      </div>

      {/* MONITOR TAB */}
      {pageTab === 'monitor' && (
        <>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Memuat data KPI...</div>
          ) : !selectedBrand ? (
            <div className="card" style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Pilih brand untuk melihat KPI</div>
          ) : (
            <>
              {hasWeeklyReport && view === 'week' ? (
                <div style={{ padding: '10px 16px', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)', borderRadius: 8, marginBottom: 16, fontSize: 13, color: 'var(--blue)' }}>
                  🔒 <b>Frozen</b> — angka dari Weekly Report submitted. Edit standup tidak mengubah monitor sampai WR diubah/dihapus.
                </div>
              ) : (
                <div style={{ padding: '10px 16px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 8, marginBottom: 16, fontSize: 13, color: 'var(--green)' }}>
                  📡 <b>Live</b> — agregasi real-time dari daily log sprint sore{view === 'today' ? ' (hari ini saja)' : ''}. Target tetap target mingguan.
                </div>
              )}

              {/* Summary Cards (count ONLY score_kind === 'scored' rows) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 24 }}>
                {[
                  { label: 'KPI Achieved', count: scoredRows.filter(r => r.evaluation.status === 'achieved').length, color: '#10B981' },
                  { label: 'On Track', count: scoredRows.filter(r => r.evaluation.status === 'on_track').length, color: '#22C55E' },
                  { label: 'At Risk', count: scoredRows.filter(r => r.evaluation.status === 'at_risk').length, color: '#F59E0B' },
                  { label: 'Behind', count: scoredRows.filter(r => r.evaluation.status === 'behind').length, color: '#EF4444' },
                ].map(s => (
                  <div key={s.label} style={{ padding: '14px 16px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 700, color: s.color }}>{s.count}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{s.label}</div>
                  </div>
                ))}
              </div>

              {/* KPI Table */}
              <div className="card" style={{ marginBottom: 24 }}>
                <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                  <h3 style={{ fontSize: 14, fontWeight: 600 }}>
                    Tabel KPI {view === 'today' ? 'Hari Ini' : 'Mingguan'}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-neutral-400">
                    Menampilkan {evaluatedKpis.length} metrik ({LAYER_FILTER_OPTIONS.find(o => o.value === layerFilter)?.label})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="table" style={{ minWidth: 720 }}>
                    <thead>
                      <tr>
                        <th>KPI</th>
                        <th>Target Minggu</th>
                        <th>Aktual {view === 'today' ? '(Hari Ini)' : '(Kumulatif)'}</th>
                        <th>Pencapaian</th>
                        <th>Pace</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evaluatedKpis.length === 0 ? (
                        <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>Belum ada data KPI untuk layer ini. Pastikan target sudah diset dan sprint sudah disubmit.</td></tr>
                      ) : evaluatedKpis.map(({ kpi, metricCategory, scoringDirection, unitType, evaluation }) => {
                        const barColor = progressColorForStatus(evaluation.status);
                        const paceBehind = kpi.pace_status === 'behind_pace';
                        const isScored = evaluation.kind === 'scored';
                        return (
                          <tr key={kpi.kpi_item_id}>
                            <td>
                              <div style={{ fontWeight: 500 }}>{kpi.kpi_name}</div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                  {layerBadgeLabel(metricCategory)}
                                </span>
                                {scoringDirection === 'LOWER_IS_BETTER' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                                    ↓ Lower Better
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
                              {kpi.target_value > 0
                                ? formatMetricValue(kpi.target_value, unitType, kpi.kpi_name)
                                : <span className="text-xs text-slate-500 dark:text-neutral-400">—</span>}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <span style={{ fontWeight: 500 }}>
                                {kpi.actual_value !== null ? formatMetricValue(kpi.actual_value, unitType, kpi.kpi_name) : '—'}
                              </span>
                              {kpi.is_from_weekly_report && <span style={{ fontSize: 10, color: 'var(--blue)', marginLeft: 4, fontWeight: 600 }}>WR</span>}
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
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div className="progress-bar" style={{ width: 80 }}>
                                    <div className="progress-fill" style={{ width: `${Math.min(evaluation.score ?? 0, 100)}%`, background: barColor }} />
                                  </div>
                                  <span style={{ fontWeight: 600, fontSize: 13 }}>{evaluation.pct}%</span>
                                </div>
                              )}
                            </td>
                            <td>
                              {!isScored || view === 'today' || !kpi.pace_label || kpi.pace_status === 'n_a' ? (
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                              ) : (
                                <div>
                                  <span className={`badge ${paceBehind ? 'status-behind' : kpi.pace_status === 'done' ? 'status-achieved' : 'status-on-track'}`} style={{ fontSize: 10 }}>
                                    {kpi.pace_label}
                                  </span>
                                  {paceBehind && kpi.required_daily != null && kpi.required_daily > 0 && (
                                    <div style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>
                                      Butuh {formatMetricValue(kpi.required_daily, unitType, kpi.kpi_name)}/hari
                                    </div>
                                  )}
                                  {typeof kpi.expected_pct === 'number' && kpi.expected_pct > 0 && (
                                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Ekspektasi kalender ~{kpi.expected_pct}%</div>
                                  )}
                                </div>
                              )}
                            </td>
                            <td>
                              {isScored ? (
                                <span className={`badge ${badgeClassForStatus(evaluation.status)}`}>{evaluation.label}</span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                                  {evaluation.label}
                                </span>
                              )}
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
        </>
      )}

      {/* TREND TAB */}
      {pageTab === 'trend' && (
        <div>
          {!selectedBrand ? (
            <div className="card" style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Pilih brand untuk melihat trend KPI</div>
          ) : trendLoading ? (
            <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Memuat data trend...</div>
          ) : trendData.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Belum ada data trend</div>
          ) : (
            <>
              {/* Trend Chart - Percentage */}
              <div className="card" style={{ marginBottom: 24 }}>
                <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Trend Pencapaian KPI (%)</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>Persentase pencapaian per KPI selama 8 minggu terakhir</p>
                <div style={{ width: '100%', height: 350 }}>
                  <ResponsiveContainer>
                    <LineChart data={trendData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                      <XAxis dataKey="week_label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} domain={[0, 'auto']} />
                      <Tooltip
                        contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                        labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                        formatter={(value: number) => [`${value}%`, '']}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {trendKpiNames.map((name, i) => (
                        <Line
                          key={name}
                          type="monotone"
                          dataKey={name}
                          stroke={TREND_COLORS[i % TREND_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Trend Summary Table */}
              <div className="card">
                <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Ringkasan Trend</h3>
                <div style={{ overflowX: 'auto' }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>KPI</th>
                        {trendData.map(p => <th key={p.week_label} style={{ fontSize: 11 }}>{p.week_label}</th>)}
                        <th>Trend</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trendKpiNames.map(name => {
                        const values = trendData.map(p => (typeof p[name] === 'number' ? p[name] as number : null));
                        const validValues = values.filter((v): v is number => v !== null);
                        const lastTwo = validValues.slice(-2);
                        const trend = lastTwo.length === 2 ? (lastTwo[1] > lastTwo[0] ? '📈' : lastTwo[1] < lastTwo[0] ? '📉' : '➡️') : '—';
                        return (
                          <tr key={name}>
                            <td style={{ fontWeight: 500, fontSize: 13 }}>{name}</td>
                            {values.map((v, i) => (
                              <td key={i} style={{ fontSize: 12, color: v !== null ? (v >= 100 ? '#10B981' : v >= 70 ? '#F59E0B' : '#EF4444') : 'var(--text-muted)' }}>
                                {v !== null ? `${v}%` : '—'}
                              </td>
                            ))}
                            <td style={{ fontSize: 16 }}>{trend}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
