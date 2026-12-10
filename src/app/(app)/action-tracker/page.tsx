'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import type { ActionItemSource, ActionItemStatus } from '@/lib/utils';

interface Brand {
  id: string;
  name: string;
}

interface ActionRow {
  id: string;
  report_id: string;
  report_type?: 'weekly' | 'monthly';
  report_year?: number;
  is_carryover?: boolean;
  is_archived_year?: boolean;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start: string;
  report_status: string;
  title: string;
  owner: string;
  due_date: string;
  status: ActionItemStatus;
  source?: ActionItemSource;
  kpi_name: string;
  notes: string;
  is_overdue: boolean;
}

interface Summary {
  total: number;
  open: number;
  blocked: number;
  overdue: number;
  done: number;
  carryover?: number;
}

export default function ActionTrackerPage() {
  const currentYear = new Date().getFullYear();
  const [user, setUser] = useState<{ role: string; brand_id: string | null } | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [filterYear, setFilterYear] = useState<string>(String(currentYear));
  const [includeCarryover, setIncludeCarryover] = useState(true);
  const [archivedYears, setArchivedYears] = useState<number[]>([]);
  const [filterBrand, setFilterBrand] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ActionRow[]>([]);
  const [summary, setSummary] = useState<Summary>({ total: 0, open: 0, blocked: 0, overdue: 0, done: 0, carryover: 0 });
  const [loading, setLoading] = useState(true);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const isOwner = user && ['owner', 'admin'].includes(user.role);
  const yearOptions = Array.from(new Set([currentYear + 1, currentYear, currentYear - 1, ...archivedYears])).sort((a, b) => b - a);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  useEffect(() => {
    fetch('/api/auth/me').then((r) => r.json()).then((d) => setUser(d.user));
    fetch('/api/brands?status=active').then((r) => r.json()).then((d) => {
      if (Array.isArray(d)) setBrands(d);
    });
  }, []);

  const loadActions = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterBrand) params.set('brand_id', filterBrand);
    if (filterStatus) params.set('status', filterStatus);
    if (filterYear && filterYear !== 'all') {
      params.set('year', filterYear);
      params.set('include_carryover', includeCarryover ? '1' : '0');
    }
    const res = await fetch(`/api/action-items?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setItems(data.items || []);
      setSummary(data.summary || { total: 0, open: 0, blocked: 0, overdue: 0, done: 0, carryover: 0 });
      if (Array.isArray(data.archived_years)) {
        setArchivedYears(data.archived_years);
      }
    }
    setLoading(false);
  }, [filterBrand, filterStatus, filterYear, includeCarryover]);

  useEffect(() => {
    loadActions();
  }, [loadActions]);

  async function handleStatusChange(item: ActionRow, nextStatus: ActionItemStatus) {
    const key = `${item.report_id}:${item.id}`;
    setUpdatingKey(key);
    const res = await fetch('/api/action-items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        report_id: item.report_id,
        report_type: item.report_type || 'weekly',
        action_id: item.id,
        status: nextStatus,
      }),
    });
    setUpdatingKey(null);
    if (res.ok) {
      showToast(`✅ Status action diubah ke "${nextStatus}"`);
      loadActions();
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(`❌ ${err.error || 'Gagal memperbarui status'}`);
    }
  }

  const visibleItems = items.filter((it) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      it.title.toLowerCase().includes(q) ||
      it.owner.toLowerCase().includes(q) ||
      it.brand_name.toLowerCase().includes(q) ||
      it.week_label.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Action Items Tracker</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Kawal seluruh komitmen perbaikan (Usulan Tim &amp; Keputusan Meeting) lintas brand dari WRM &amp; MRM
          </p>
        </div>
        <Link href="/weekly-report" className="btn btn-secondary btn-sm">📅 Buka Weekly Report →</Link>
      </div>

      {/* Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 20 }}>
        {[
          { label: 'Open', value: summary.open, color: '#F59E0B' },
          { label: 'Blocked', value: summary.blocked, color: '#EF4444' },
          { label: 'Overdue (Lewat Due)', value: summary.overdue, color: '#F97316' },
          { label: 'Done', value: summary.done, color: '#10B981' },
        ].map((s) => (
          <div key={s.label} style={{ padding: '14px 16px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, textAlign: 'center' }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ width: 'auto' }} value={filterYear} onChange={(e) => setFilterYear(e.target.value)}>
          {yearOptions.map((y) => (
            <option key={y} value={String(y)}>
              Tahun {y}{archivedYears.includes(y) ? ' (Arsip)' : ''}
            </option>
          ))}
          <option value="all">Semua Tahun</option>
        </select>
        {isOwner && brands.length > 0 && (
          <select className="input" style={{ width: 'auto' }} value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}>
            <option value="">Semua Brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
        <select className="input" style={{ width: 'auto' }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">Semua Status</option>
          <option value="open">Open</option>
          <option value="blocked">Blocked</option>
          <option value="done">Done</option>
        </select>
        <input
          className="input"
          style={{ width: 220 }}
          placeholder="Cari judul action / PIC..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {filterYear !== 'all' && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer', padding: '6px 10px', borderRadius: 8, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <input
              type="checkbox"
              checked={includeCarryover}
              onChange={(e) => setIncludeCarryover(e.target.checked)}
            />
            <span>
              Tampilkan Carry-Over belum selesai ({summary.carryover || 0})
            </span>
          </label>
        )}
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>Memuat action items...</div>
        ) : visibleItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>Tidak ada action item sesuai filter.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Action Item</th>
                  <th>Brand &amp; Minggu</th>
                  <th>PIC</th>
                  <th>Deadline</th>
                  <th>Status (1-Klik)</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((it) => {
                  const key = `${it.report_id}:${it.id}`;
                  return (
                    <tr key={key}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{it.title}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                          <span className={`badge ${it.source === 'meeting_decision' ? 'role-owner' : 'role-admin_marketplace'}`} style={{ fontSize: 9 }}>
                            {it.source === 'meeting_decision' ? 'Keputusan Meeting' : 'Usulan Tim'}
                          </span>
                          <span className="badge role-brand_manager" style={{ fontSize: 9 }}>
                            {it.report_type === 'monthly' ? 'MRM' : 'WRM'}
                          </span>
                          {it.is_carryover && (
                            <span className="badge status-at-risk" style={{ fontSize: 9 }}>
                              ↩️ Carry-Over {it.report_year}
                            </span>
                          )}
                          {it.kpi_name && <span style={{ fontSize: 11, color: 'var(--gold)' }}>KPI: {it.kpi_name}</span>}
                        </div>
                        {it.notes && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{it.notes}</div>}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--gold)', fontSize: 13 }}>{it.brand_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{it.week_label}</div>
                      </td>
                      <td style={{ fontWeight: 500 }}>{it.owner || '—'}</td>
                      <td>
                        <div style={{ fontSize: 13, color: it.is_overdue ? 'var(--red)' : 'var(--text-secondary)', fontWeight: it.is_overdue ? 600 : 400 }}>
                          {it.due_date || '—'}
                        </div>
                        {it.is_overdue && <span className="badge status-behind" style={{ fontSize: 9, marginTop: 3 }}>OVERDUE</span>}
                      </td>
                      <td>
                        <select
                          className="input"
                          style={{
                            width: 120,
                            padding: '5px 8px',
                            fontSize: 12,
                            fontWeight: 600,
                            borderColor: it.status === 'done' ? '#10B981' : it.status === 'blocked' ? '#EF4444' : '#F59E0B',
                          }}
                          value={it.status}
                          disabled={updatingKey === key}
                          onChange={(e) => handleStatusChange(it, e.target.value as ActionItemStatus)}
                        >
                          <option value="open">open</option>
                          <option value="done">done</option>
                          <option value="blocked">blocked</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {toast && <div className="toast toast-success">{toast}</div>}
    </div>
  );
}
