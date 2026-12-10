'use client';

import { useState, useEffect } from 'react';
import { Download, Presentation } from 'lucide-react';
import BulletPointsInput from '@/components/reports/BulletPointsInput';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import ReportDeckModal, { type LiveMeetingActionInput } from '@/components/reports/ReportDeckModal';
import { exportMonthlyPptx } from '@/lib/exportPptx';
import {
  getMonthOptions,
  getPeriodsForMonth,
  formatNum,
  parseNum,
  calcPct,
  calcEffectivePct,
  getKpiStatusClass,
  getMonthlyAggMode,
  rollupMonthlyValues,
  createActionItem,
  normalizeActionItems,
  type ActionItem,
  type ActionItemSource,
  type ActionItemStatus,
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
}
interface Brand { id: string; name: string; }

export default function MonthlyReportPage() {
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
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [reviewModalReport, setReviewModalReport] = useState<MonthlyReport | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'reviewed' | 'needs_revision'>('reviewed');
  const [reviewNotes, setReviewNotes] = useState('');
  const [presentingReport, setPresentingReport] = useState<MonthlyReport | null>(null);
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

    // Load master KPI meta for aggregation mode / higher_is_better
    const itemsRes = await fetch(`/api/kpi-monitor/items?brand_id=${selectedBrand}&enabled_only=true`);
    const configs = await itemsRes.json();
    const metaByName: Record<string, { unit: string; auto_aggregation?: string; higher_is_better?: boolean }> = {};
    (Array.isArray(configs) ? configs : []).forEach((c: { kpi_name: string; kpi_item?: { unit?: string; auto_aggregation?: string; higher_is_better?: boolean } }) => {
      metaByName[c.kpi_name] = {
        unit: c.kpi_item?.unit || 'number',
        auto_aggregation: c.kpi_item?.auto_aggregation,
        higher_is_better: c.kpi_item?.higher_is_better !== false,
      };
    });

    const kpiMap: Record<string, { actuals: number[]; targets: number[]; unit: string; higher_is_better: boolean; auto_aggregation?: string }> = {};
    monthReports.forEach((r: { kpis: { kpi_name: string; unit: string; actual: string; target: string }[] }) => {
      (r.kpis || []).forEach((kpi) => {
        const meta = metaByName[kpi.kpi_name];
        if (!kpiMap[kpi.kpi_name]) {
          kpiMap[kpi.kpi_name] = {
            actuals: [],
            targets: [],
            unit: meta?.unit || kpi.unit || 'number',
            higher_is_better: meta?.higher_is_better !== false,
            auto_aggregation: meta?.auto_aggregation,
          };
        }
        if (hasWeekValue(kpi.actual)) kpiMap[kpi.kpi_name].actuals.push(parseNum(kpi.actual));
        if (hasWeekValue(kpi.target)) kpiMap[kpi.kpi_name].targets.push(parseNum(kpi.target));
      });
    });

    const entries: ScorecardEntry[] = Object.entries(kpiMap).map(([name, data]) => {
      const mode = getMonthlyAggMode(data.unit, name, data.auto_aggregation);
      const totalActual = rollupMonthlyValues(data.actuals, mode);
      const totalTarget = rollupMonthlyValues(data.targets, mode);
      const pct = calcPct(totalActual, totalTarget);
      const score = calcEffectivePct(totalActual, totalTarget, data.higher_is_better);
      return {
        kpi_name: name,
        unit: data.unit,
        actual_monthly: totalActual,
        target_monthly: totalTarget,
        pct,
        score,
        higher_is_better: data.higher_is_better,
        agg_mode: mode,
        weeks_included: Math.max(data.actuals.length, data.targets.length),
      };
    });

    setScorecard(entries);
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
        action_items: actionItems,
        status,
      }),
    });

    setSaving(false);
    if (res.ok) {
      setToast(status === 'submitted' ? '✅ Monthly Report disubmit!' : '💾 Draft tersimpan');
      setTimeout(() => setToast(''), 3000);
      loadMonthlyReports();
      if (status === 'submitted') setView('list');
    } else {
      const d = await res.json().catch(() => ({}));
      setToast(`❌ ${d.error || 'Gagal menyimpan'}`);
      setTimeout(() => setToast(''), 4000);
    }
  }

  function openEdit(r: MonthlyReport) {
    setSelectedBrand(r.brand_id);
    setSelectedMonth(r.month_year);
    setScorecard(r.scorecard || []);
    setWeeksIncluded(0);
    setNarasi({ keberhasilan: r.keberhasilan || '', kegagalan: r.kegagalan || '', insight_kompetitor: r.insight_kompetitor || '', rencana_strategis: r.rencana_strategis || '' });
    setActionItems(normalizeActionItems(r.action_items));
    setEditingReport(r);
    setView('form');
  }

  function updateActual(i: number, num: number) {
    const entry = scorecard[i];
    const higher = entry.higher_is_better !== false;
    const pct = calcPct(num, entry.target_monthly);
    const score = calcEffectivePct(num, entry.target_monthly, higher);
    const n = [...scorecard];
    n[i] = { ...entry, actual_monthly: num, pct, score };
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

  if (view === 'form') {
    const overallScore = scorecard.length > 0 ? Math.round(scorecard.reduce((a, b) => a + b.score, 0) / scorecard.length) : 0;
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

        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Step 1: Pilih Brand & Bulan</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Brand</label>
              <select className="input" value={selectedBrand} onChange={e => setSelectedBrand(e.target.value)}>
                {brandOptions.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Bulan</label>
              <select className="input" value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)}>
                <option value="">Pilih bulan...</option>
                {monthOptions.map(m => <option key={m.month_year} value={m.month_year}>{m.month_label}</option>)}
              </select>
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
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ tableLayout: 'fixed', width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: '22%' }}>KPI</th>
                    <th style={{ width: '18%' }}>Target Bulanan</th>
                    <th style={{ width: '22%' }}>Aktual Bulanan</th>
                    <th style={{ width: '24%' }}>Pencapaian</th>
                    <th style={{ width: '14%' }}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {scorecard.map((entry, i) => {
                    const scoreColor = entry.score >= 100 ? '#10B981' : entry.score >= 70 ? '#22C55E' : entry.score >= 50 ? '#F59E0B' : '#EF4444';
                    return (
                      <tr key={entry.kpi_name}>
                        <td style={{ fontWeight: 500, wordBreak: 'break-word' }}>
                          {entry.kpi_name}
                          {entry.agg_mode && (
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{entry.agg_mode === 'avg' ? 'avg minggu' : 'sum minggu'}</div>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatNum(entry.target_monthly, entry.unit)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            {entry.unit === 'currency' && (
                              <span style={{ fontSize: 13, color: 'var(--text-muted)', flexShrink: 0 }}>Rp</span>
                            )}
                            <FormattedNumberInput
                              className="input"
                              allowDecimal={entry.unit !== 'currency'}
                              value={entry.actual_monthly}
                              style={{ width: '100%', minWidth: 0 }}
                              onValueChange={(_, num) => updateActual(i, num)}
                            />
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ width: 48, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden', flexShrink: 0 }}>
                              <div style={{ height: '100%', width: `${Math.min(entry.score, 100)}%`, background: scoreColor, borderRadius: 3 }} />
                            </div>
                            <span className={`badge ${getKpiStatusClass(entry.score)}`} style={{ fontSize: 9 }}>{entry.pct}%</span>
                          </div>
                        </td>
                        <td style={{ fontWeight: 700, color: scoreColor }}>{entry.score}</td>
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
          ) : actionItems.map((item, i) => (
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
              <select className="input" value={item.source || 'team_proposal'} onChange={(e) => {
                const n = [...actionItems]; n[i] = { ...item, source: e.target.value as ActionItemSource }; setActionItems(n);
              }}>
                <option value="team_proposal">Usulan Tim</option>
                <option value="meeting_decision">Keputusan Meeting</option>
              </select>
              <select className="input" value={item.status} onChange={(e) => {
                const n = [...actionItems]; n[i] = { ...item, status: e.target.value as ActionItemStatus }; setActionItems(n);
              }}>
                <option value="open">open</option>
                <option value="done">done</option>
                <option value="blocked">blocked</option>
              </select>
              <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#EF4444' }} onClick={() => setActionItems((p) => p.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>

        <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button className="btn btn-secondary" onClick={() => handleSave('draft')} disabled={saving}>💾 Simpan Draft</button>
          <button className="btn btn-primary" onClick={() => handleSave('submitted')} disabled={saving}>✅ Submit Monthly Report</button>
        </div>
        {toast && <div className="toast toast-success">{toast}</div>}
        {presentingReport && (
          <ReportDeckModal
            mode="monthly"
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

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Monthly Report</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Filter per tahun agar daftar MRM rapi &amp; arsip tahun sebelumnya tetap aman dibuka kapan saja
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="input"
            style={{ width: 'auto' }}
            value={selectedYearFilter}
            onChange={(e) => setSelectedYearFilter(e.target.value)}
          >
            {yearFilterOptions.map((y) => (
              <option key={y} value={String(y)}>
                Tahun {y}{archivedYears.includes(y) ? ' (Arsip)' : ''}
              </option>
            ))}
            <option value="all">Semua Tahun</option>
          </select>
          {user && ['owner', 'admin'].includes(user.role) && brands.length > 0 && (
            <select
              className="input"
              style={{ width: 'auto' }}
              value={listBrandFilter}
              onChange={(e) => setListBrandFilter(e.target.value)}
            >
              <option value="">Semua Brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <button className="btn btn-primary" onClick={() => { setScorecard([]); setWeeksIncluded(0); setNarasi({ keberhasilan: '', kegagalan: '', insight_kompetitor: '', rencana_strategis: '' }); setActionItems([]); setEditingReport(null); setView('form'); }}>+ Buat Monthly Report</button>
        </div>
      </div>

      {viewingArchivedYear && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'rgba(215,175,124,0.12)', border: '1px solid rgba(215,175,124,0.35)', fontSize: 13, color: 'var(--gold)' }}>
          📦 <strong>Mode Arsip Tahun {selectedYearFilter} (Read-Only)</strong> — Data terkunci aman. Kamu tetap bisa membuka <strong>Presentasi 16:9</strong> atau <strong>Download PPTX</strong>.
        </div>
      )}

      <div className="card">
        <table className="table">
          <thead>
            <tr><th>Bulan</th><th>Brand</th><th>Rata-rata Score</th><th>Status</th><th>Aksi</th></tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>Belum ada monthly report untuk filter ini</td></tr>
            ) : reports.map(r => {
              const avgScore = r.scorecard?.length > 0 ? Math.round(r.scorecard.reduce((a: number, b: { score: number }) => a + b.score, 0) / r.scorecard.length) : 0;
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
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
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
      {toast && <div className="toast toast-success">{toast}</div>}
    </div>
  );
}
