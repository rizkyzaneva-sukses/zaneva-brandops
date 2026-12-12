'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { SessionUser } from '@/lib/session';
import {
  evaluateMetricScore,
  formatDateShort,
  formatMetricValue,
  getCurrentWeek,
  getProgressColor,
  isPrimaryGmvKpi,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

interface Props {
  user: SessionUser;
  todayLabel: string;
  pagiSubmitted: boolean;
  soreSubmitted: boolean;
  dailyCounts: { date: string; count: number }[];
  statusBoardData: { brand_name: string; brand_id: string; statuses: Record<string, { pagi: boolean; sore: boolean; name: string }> }[];
  recentReports: { id: string; title: string; category: string; status: string; report_date: string; submitted_by_name: string | null; brand_name: string }[];
  weekLabel: string;
  brandId: string | null;
}

const CATEGORY_LABELS: Record<string, string> = { creative: 'Creative', public_relation: 'PR', marketplace: 'Marketplace', rnd: 'R&D', general: 'General' };
const STATUS_LABELS: Record<string, string> = { draft: 'Draft', submitted: 'Submitted', reviewed: 'Reviewed' };

export default function DashboardClient({ user, todayLabel, pagiSubmitted, soreSubmitted, dailyCounts, statusBoardData, recentReports, weekLabel, brandId }: Props) {
  const isOwner = ['owner', 'admin'].includes(user.role);
  const isManager = ['owner', 'admin', 'brand_manager'].includes(user.role);

  const chartData = dailyCounts.map(d => ({
    name: formatDateShort(d.date).split(' ')[0],
    Sprint: d.count,
  }));

  return (
    <div>
      {/* Page Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Dashboard</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>{todayLabel}</p>
      </div>

      {/* Sprint Status Card */}
      <div className="card" style={{ marginBottom: 20, background: 'linear-gradient(135deg, rgba(215,175,124,0.10), rgba(215,175,124,0.02))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>Status Sprint Hari Ini</h3>
            <div style={{ display: 'flex', gap: 16 }}>
              <StatusDot label="Sprint Pagi" done={pagiSubmitted} />
              <StatusDot label="Sprint Sore" done={soreSubmitted} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {!pagiSubmitted && (
              <Link href="/standup?tab=pagi" className="btn btn-primary btn-sm">⚡ Isi Sprint Pagi</Link>
            )}
            {!soreSubmitted && (
              <Link href="/standup?tab=sore" className="btn btn-secondary btn-sm">🌆 Isi Sprint Sore</Link>
            )}
            {pagiSubmitted && soreSubmitted && (
              <span style={{ fontSize: 13, color: 'var(--green)', fontWeight: 500 }}>✅ Sprint hari ini selesai!</span>
            )}
          </div>
        </div>
      </div>

      {/* KPI Widget for BM/Owner */}
      {isManager && brandId && (
        <KpiWidget brandId={brandId} weekLabel={weekLabel} />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20, marginBottom: 20 }}>
        {/* Activity Chart */}
        <div className="card">
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Aktivitas Sprint (7 Hari)</h3>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={chartData}>
              <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 12 }}
                cursor={{ fill: 'rgba(215,175,124,0.10)' }}
              />
              <Bar dataKey="Sprint" fill="var(--gold)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Recent Reports */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600 }}>Laporan Harian Terbaru</h3>
            <Link href="/reports" style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'none' }}>Lihat semua →</Link>
          </div>
          {recentReports.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Belum ada laporan harian</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {recentReports.map(r => (
                <div key={r.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{CATEGORY_LABELS[r.category]} · {formatDateShort(r.report_date)}</div>
                  </div>
                  <span className={`badge ${r.status === 'reviewed' ? 'status-achieved' : r.status === 'submitted' ? 'status-on-track' : 'status-behind'}`} style={{ fontSize: 9, flexShrink: 0 }}>
                    {STATUS_LABELS[r.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Standup Status Board (Owner only) */}
      {isOwner && statusBoardData.length > 0 && (
        <div className="card">
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Status Board Tim (Hari Ini)</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {statusBoardData.map(brand => {
              const entries = Object.entries(brand.statuses);
              const pagiCount = entries.filter(([, v]) => v.pagi).length;
              const soreCount = entries.filter(([, v]) => v.sore).length;
              const total = entries.length;
              const belumPagi = entries.filter(([, v]) => !v.pagi).map(([, v]) => v.name.split(' ')[0]);
              const belumSore = entries.filter(([, v]) => !v.sore).map(([, v]) => v.name.split(' ')[0]);

              return (
                <div key={brand.brand_id} style={{ padding: '10px 14px', background: 'var(--bg-surface)', borderRadius: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ width: 110, fontSize: 13, fontWeight: 600, color: 'var(--gold)', flexShrink: 0 }}>{brand.brand_name}</div>
                    <div style={{ display: 'flex', gap: 16, flex: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Sprint Pagi: <span style={{ color: 'var(--green)', fontWeight: 600 }}>{pagiCount}/{total}</span>
                        {belumPagi.length > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 6 }}>
                            ({belumPagi.join(', ')})
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Sprint Sore: <span style={{ color: soreCount === total ? 'var(--green)' : 'var(--amber)', fontWeight: 600 }}>{soreCount}/{total}</span>
                        {belumSore.length > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 6 }}>
                            ({belumSore.join(', ')})
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      {entries.map(([uid, v]) => (
                        <div key={uid} title={`${v.name}: ${v.pagi && v.sore ? 'Lengkap' : v.pagi ? 'Pagi saja' : 'Belum isi'}`} style={{ width: 10, height: 10, borderRadius: '50%', background: v.pagi && v.sore ? 'var(--green)' : v.pagi ? 'var(--amber)' : 'var(--border)' }} />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function StatusDot({ label, done }: { label: string; done: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ width: 10, height: 10, borderRadius: '50%', background: done ? 'var(--green)' : 'var(--border)', flexShrink: 0 }} />
      <span style={{ fontSize: 13, color: done ? 'var(--text-primary)' : 'var(--text-muted)' }}>{label}</span>
      {done && <span style={{ fontSize: 11, color: 'var(--green)' }}>✓</span>}
    </div>
  );
}

interface DashboardKpiItem {
  kpi_item_id?: string;
  kpi_name: string;
  pct: number;
  effective_pct?: number;
  status: string;
  status_label?: string;
  actual_value: number | null;
  target_value: number;
  unit: string;
  unitType?: UnitTypeValue | string | null;
  metricCategory?: MetricCategoryType | string | null;
  scoringDirection?: ScoringDirectionType | string | null;
  higher_is_better?: boolean;
}

function KpiWidget({ brandId, weekLabel }: { brandId: string; weekLabel: string }) {
  const [kpis, setKpis] = useState<DashboardKpiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [frozen, setFrozen] = useState(false);

  useEffect(() => {
    setLoading(true);
    const week = getCurrentWeek();
    fetch(`/api/kpi-monitor?brand_id=${brandId}&week_start=${week.week_start}&week_end=${week.week_end}&week_label=${encodeURIComponent(weekLabel)}`)
      .then(r => r.json())
      .then(d => { setKpis(d.kpis || []); setFrozen(!!d.has_weekly_report); setLoading(false); })
      .catch(() => setLoading(false));
  }, [brandId, weekLabel]);

  if (loading) return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Progress KPI Minggu Ini — {weekLabel}</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Memuat data KPI...</div>
    </div>
  );

  const filteredKpis = kpis
    .filter((k) => {
      if (k.metricCategory) {
        return k.metricCategory === 'KPI_UTAMA';
      }
      return resolveMetricCategory(k.metricCategory, k.kpi_name) === 'KPI_UTAMA';
    })
    .sort((a, b) => {
      const aScored = a.target_value > 0 ? 0 : 1;
      const bScored = b.target_value > 0 ? 0 : 1;
      if (aScored !== bScored) return aScored - bScored;
      const aGmv = isPrimaryGmvKpi({ kpi_name: a.kpi_name, unit: a.unit, unitType: a.unitType }) ? 0 : 1;
      const bGmv = isPrimaryGmvKpi({ kpi_name: b.kpi_name, unit: b.unit, unitType: b.unitType }) ? 0 : 1;
      return aGmv - bGmv;
    });

  if (filteredKpis.length === 0) return null;

  const topKpis = filteredKpis.slice(0, 4);

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <h3 style={{ fontSize: 14, fontWeight: 600 }}>Progress KPI Utama — {weekLabel}</h3>
          {frozen && <div style={{ fontSize: 11, color: 'var(--blue)', marginTop: 2 }}>🔒 Frozen dari Weekly Report</div>}
        </div>
        <Link href="/kpi-monitor" style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'none' }}>Detail →</Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {topKpis.map(kpi => (
          <KpiCard key={kpi.kpi_item_id || kpi.kpi_name} kpi={kpi} />
        ))}
      </div>
    </div>
  );
}

function KpiCard({ kpi }: { kpi: DashboardKpiItem }) {
  const metricCategory = resolveMetricCategory(kpi.metricCategory, kpi.kpi_name);
  const scoringDirection = resolveScoringDirection(kpi.scoringDirection, kpi.higher_is_better, metricCategory);
  const unitType = resolveUnitType(kpi.unit, kpi.unitType, kpi.kpi_name);
  const evalRes = evaluateMetricScore({
    actual: kpi.actual_value,
    target: kpi.target_value,
    metricCategory,
    scoringDirection,
  });

  const isLowerBetter = scoringDirection === 'LOWER_IS_BETTER';
  const isNoTarget = evalRes.kind === 'no_target' || kpi.target_value <= 0;
  const isNoData = evalRes.kind === 'no_data';

  const scoreVal = evalRes.score ?? kpi.effective_pct ?? kpi.pct;
  const barColor =
    isNoTarget || isNoData
      ? '#94A3B8'
      : isLowerBetter
        ? (kpi.actual_value ?? 0) <= kpi.target_value
          ? '#10B981'
          : '#EF4444'
        : getProgressColor(scoreVal);
  const barWidth =
    isNoTarget || isNoData
      ? 0
      : isLowerBetter
        ? 100
        : Math.max(0, Math.min(100, scoreVal));

  const actualFormatted =
    kpi.actual_value !== null && kpi.actual_value !== undefined
      ? formatMetricValue(kpi.actual_value, unitType, kpi.kpi_name)
      : '—';
  const targetFormatted =
    kpi.target_value > 0
      ? formatMetricValue(kpi.target_value, unitType, kpi.kpi_name)
      : null;

  return (
    <div className="p-3.5 rounded-xl bg-subtle border border-line flex flex-col justify-between gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-ink leading-snug">{kpi.kpi_name}</span>
        {isLowerBetter && (
          <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-amberOps-bg text-amberOps border border-amberOps/30">
            ≤ Target
          </span>
        )}
      </div>

      <div>
        <div className="text-base font-mono font-bold tabular-nums text-ink">
          {actualFormatted}
        </div>
        <div className="text-[11px] font-mono text-muted mt-0.5">
          {targetFormatted ? `Target: ${targetFormatted}` : 'Target Belum Diisi'}
        </div>
      </div>

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${barWidth}%`, background: barColor }} />
      </div>

      <div className="flex justify-between items-center gap-2 text-xs">
        {isNoTarget ? (
          <>
            <span className="font-medium text-muted">Target Belum Diisi</span>
            <span className="text-[11px] font-mono text-muted">Netral</span>
          </>
        ) : isNoData ? (
          <>
            <span className="font-medium text-muted">Belum Ada Data</span>
            <span className="text-[11px] font-mono text-muted">—</span>
          </>
        ) : (
          <>
            <span className="font-mono font-bold tabular-nums" style={{ color: barColor }}>
              {evalRes.pct ?? kpi.pct}%
            </span>
            <span className="text-[11px] font-medium" style={{ color: isLowerBetter ? barColor : undefined }}>
              {evalRes.label}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
