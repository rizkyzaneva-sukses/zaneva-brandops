'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Check,
  ExternalLink,
  FileText,
  Lock,
  Paperclip,
  Upload,
  X,
} from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import {
  CARRY_OVER_DISPOSITION_OPTIONS,
  ROLE_LABELS,
  isActionItemCarryOver,
  type ActionItemSource,
  type ActionItemStatus,
  type CarryOverDisposition,
  type RootCauseTag,
} from '@/lib/utils';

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
  is_carry_over?: boolean;
  is_archived_year?: boolean;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start: string;
  report_status: string;
  title: string;
  owner: string;
  owner_role?: string;
  due_date: string;
  initial_due_date?: string;
  revised_due_date?: string;
  effective_due_date?: string;
  status: ActionItemStatus;
  source?: ActionItemSource;
  approved_by?: string;
  kpi_name: string;
  root_cause_tag?: RootCauseTag | '';
  proof_url?: string;
  proof_name?: string;
  carry_over_action?: CarryOverDisposition | '';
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

const STATUS_SELECT_OPTIONS = [
  { value: 'open', label: 'open' },
  { value: 'done', label: 'done' },
  { value: 'blocked', label: 'blocked' },
];

const SOURCE_FILTER_OPTIONS = [
  { value: '', label: 'Semua Sumber' },
  { value: 'team_proposal', label: 'Usulan Tim' },
  { value: 'meeting_decision', label: 'Keputusan Meeting' },
];

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Semua Status' },
  { value: 'open', label: 'Open' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];

const CARRY_OVER_SELECT_OPTIONS = CARRY_OVER_DISPOSITION_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
}));

function looksLikeImageUrl(url: string, name?: string): boolean {
  const target = `${url} ${name || ''}`.toLowerCase();
  if (/^data:image\//.test(url)) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/.test(target);
}

export default function ActionTrackerPage() {
  const currentYear = new Date().getFullYear();
  const [user, setUser] = useState<{ role: string; brand_id: string | null; full_name?: string } | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [filterYear, setFilterYear] = useState<string>(String(currentYear));
  const [includeCarryover, setIncludeCarryover] = useState(true);
  const [archivedYears, setArchivedYears] = useState<number[]>([]);
  const [filterBrand, setFilterBrand] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ActionRow[]>([]);
  const [summary, setSummary] = useState<Summary>({ total: 0, open: 0, blocked: 0, overdue: 0, done: 0, carryover: 0 });
  const [loading, setLoading] = useState(true);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  // Proof Modal state (Wajib Upload / Lampirkan Bukti Selesai)
  const [proofModalItem, setProofModalItem] = useState<ActionRow | null>(null);
  const [proofModalTargetDone, setProofModalTargetDone] = useState(true);
  const [proofUrlInput, setProofUrlInput] = useState('');
  const [proofNameInput, setProofNameInput] = useState('');
  const [proofMimeType, setProofMimeType] = useState('');
  const [proofNotesInput, setProofNotesInput] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [savingProof, setSavingProof] = useState(false);

  // Revise Due Date Modal state
  const [reviseModalItem, setReviseModalItem] = useState<ActionRow | null>(null);
  const [revisedDateInput, setRevisedDateInput] = useState('');
  const [savingRevisedDate, setSavingRevisedDate] = useState(false);

  const isOwner = Boolean(user && ['owner', 'admin'].includes(user.role));
  const canApprove = Boolean(user && ['owner', 'admin', 'brand_manager'].includes(user.role));
  const yearOptions = Array.from(new Set([currentYear + 1, currentYear, currentYear - 1, ...archivedYears])).sort(
    (a, b) => b - a
  );

  const showToast = useCallback((msg: string, ms = 3500) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), ms);
  }, []);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => setUser(d.user || null))
      .catch(() => {});
    fetch('/api/brands?status=active')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setBrands(d);
      })
      .catch(() => {});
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
    try {
      const res = await fetch(`/api/action-items?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
        setSummary(data.summary || { total: 0, open: 0, blocked: 0, overdue: 0, done: 0, carryover: 0 });
        if (Array.isArray(data.archived_years)) {
          setArchivedYears(data.archived_years);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(`❌ ${err.error || 'Gagal memuat action items'}`);
      }
    } catch {
      showToast('❌ Gagal memuat action items');
    } finally {
      setLoading(false);
    }
  }, [filterBrand, filterStatus, filterYear, includeCarryover, showToast]);

  useEffect(() => {
    loadActions();
  }, [loadActions]);

  async function patchActionItem(item: ActionRow, payload: Record<string, unknown>, successMsg: string) {
    const key = `${item.report_id}:${item.id}`;
    setUpdatingKey(key);
    try {
      const res = await fetch('/api/action-items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report_id: item.report_id,
          report_type: item.report_type || 'weekly',
          action_id: item.id,
          ...payload,
        }),
      });
      if (res.ok) {
        showToast(successMsg);
        await loadActions();
        return true;
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(`❌ ${err.error || 'Gagal memperbarui action item'}`, 4500);
        return false;
      }
    } catch {
      showToast('❌ Koneksi bermasalah saat memperbarui action item');
      return false;
    } finally {
      setUpdatingKey(null);
    }
  }

  function openProofModal(item: ActionRow, targetDone: boolean) {
    setProofModalItem(item);
    setProofModalTargetDone(targetDone);
    setProofUrlInput(item.proof_url || '');
    setProofNameInput(item.proof_name || '');
    setProofMimeType('');
    setProofNotesInput(item.notes || '');
  }

  async function handleStatusChange(item: ActionRow, nextStatus: ActionItemStatus) {
    if (item.is_archived_year) return;
    if (nextStatus === 'done' && !String(item.proof_url || '').trim()) {
      openProofModal(item, true);
      return;
    }
    const payload: Record<string, unknown> = { status: nextStatus };
    if (item.proof_url) payload.proof_url = item.proof_url;
    if (item.carry_over_action) payload.carry_over_action = item.carry_over_action;
    await patchActionItem(item, payload, `✅ Status action diubah ke "${nextStatus}"`);
  }

  async function handleCarryOverActionChange(item: ActionRow, nextCarry: CarryOverDisposition) {
    if (item.is_archived_year) return;
    await patchActionItem(
      item,
      { status: item.status, carry_over_action: nextCarry },
      '✅ Langkah Lanjutan Carry-Over tersimpan'
    );
  }

  async function handleToggleApprove(item: ActionRow) {
    if (!canApprove || item.is_archived_year) return;
    const nextApprove = !item.approved_by;
    await patchActionItem(
      item,
      { approve: nextApprove },
      nextApprove ? '✅ Usulan action item disahkan' : '↩️ Pengesahan dibatalkan'
    );
  }

  async function handleUploadProofFile(file: File) {
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        setProofUrlInput(String(data.url));
        setProofNameInput(String(data.filename || file.name || 'bukti'));
        setProofMimeType(String(data.mime_type || file.type || ''));
        showToast(`✅ File "${data.filename || file.name}" berhasil diunggah`);
      } else {
        showToast(`❌ ${data.error || 'Gagal mengunggah file bukti'}`, 4500);
      }
    } catch {
      showToast('❌ Koneksi bermasalah saat mengunggah bukti');
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleConfirmProofModal() {
    if (!proofModalItem) return;
    const trimmedUrl = proofUrlInput.trim();
    if (!trimmedUrl) {
      showToast('❌ Wajib lampirkan Link URL atau upload foto/PDF bukti terlebih dahulu');
      return;
    }
    setSavingProof(true);
    const nextStatus = proofModalTargetDone ? 'done' : proofModalItem.status;
    const ok = await patchActionItem(
      proofModalItem,
      {
        status: nextStatus,
        proof_url: trimmedUrl,
        proof_name: proofNameInput.trim(),
        notes: proofNotesInput,
      },
      proofModalTargetDone ? '✅ Bukti terlampir & status action menjadi DONE' : '✅ Bukti action item diperbarui'
    );
    setSavingProof(false);
    if (ok) {
      setProofModalItem(null);
    }
  }

  async function handleSaveRevisedDue() {
    if (!reviseModalItem) return;
    setSavingRevisedDate(true);
    const ok = await patchActionItem(
      reviseModalItem,
      {
        status: reviseModalItem.status,
        revised_due_date: revisedDateInput.trim(),
        ...(reviseModalItem.carry_over_action ? { carry_over_action: reviseModalItem.carry_over_action } : {}),
      },
      revisedDateInput.trim() ? '✅ Deadline revisi berhasil disimpan' : '✅ Deadline revisi dikosongkan'
    );
    setSavingRevisedDate(false);
    if (ok) {
      setReviseModalItem(null);
    }
  }

  const visibleItems = items.filter((it) => {
    if (filterSource && (it.source || 'team_proposal') !== filterSource) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      it.title.toLowerCase().includes(q) ||
      it.owner.toLowerCase().includes(q) ||
      it.brand_name.toLowerCase().includes(q) ||
      it.week_label.toLowerCase().includes(q) ||
      (it.kpi_name || '').toLowerCase().includes(q)
    );
  });

  const yearSelectOptions = [
    ...yearOptions.map((y) => ({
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
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">Action Items Tracker</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Kawal seluruh komitmen perbaikan (Usulan Tim &amp; Keputusan Meeting) lintas brand dengan pengawasan Anti-Bocor
          </p>
        </div>
        <Link href="/weekly-report" className="btn btn-secondary btn-sm">
          📅 Buka Weekly Report →
        </Link>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5">
        {[
          { label: 'Open', value: summary.open, color: '#F59E0B' },
          { label: 'Blocked', value: summary.blocked, color: '#EF4444' },
          { label: 'Overdue (Lewat Due)', value: summary.overdue, color: '#F97316' },
          { label: 'Carry-Over', value: summary.carryover || 0, color: '#D97706' },
          { label: 'Done', value: summary.done, color: '#10B981' },
        ].map((s) => (
          <div
            key={s.label}
            className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] text-center"
          >
            <div className="text-2xl font-bold tabular-nums" style={{ color: s.color }}>
              {s.value}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters (100% SearchableSelect) */}
      <div className="flex flex-wrap gap-2.5 mb-5 items-center">
        <div className="w-full sm:w-44">
          <SearchableSelect
            options={yearSelectOptions}
            value={filterYear}
            onChange={(val) => setFilterYear(val || String(currentYear))}
            placeholder="Pilih tahun..."
            searchPlaceholder="Cari tahun..."
          />
        </div>
        {isOwner && brands.length > 0 && (
          <div className="w-full sm:w-48">
            <SearchableSelect
              options={brandFilterOptions}
              value={filterBrand}
              onChange={setFilterBrand}
              placeholder="Semua Brand"
              searchPlaceholder="Cari brand..."
              allowClear={true}
            />
          </div>
        )}
        <div className="w-full sm:w-44">
          <SearchableSelect
            options={STATUS_FILTER_OPTIONS}
            value={filterStatus}
            onChange={setFilterStatus}
            placeholder="Semua Status"
            searchPlaceholder="Cari status..."
            allowClear={true}
          />
        </div>
        <div className="w-full sm:w-48">
          <SearchableSelect
            options={SOURCE_FILTER_OPTIONS}
            value={filterSource}
            onChange={setFilterSource}
            placeholder="Semua Sumber"
            searchPlaceholder="Cari sumber..."
            allowClear={true}
          />
        </div>
        <input
          className="input w-full sm:w-56"
          placeholder="Cari judul action / PIC / KPI..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {filterYear !== 'all' && (
          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer px-3 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border)]">
            <input
              type="checkbox"
              checked={includeCarryover}
              onChange={(e) => setIncludeCarryover(e.target.checked)}
            />
            <span>Tampilkan Carry-Over belum selesai ({summary.carryover || 0})</span>
          </label>
        )}
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div className="text-center py-12 text-neutral-500 dark:text-neutral-400">Memuat action items...</div>
        ) : visibleItems.length === 0 ? (
          <div className="text-center py-12 text-neutral-500 dark:text-neutral-400">
            Tidak ada action item sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[980px]">
              <thead>
                <tr>
                  <th>Action Item &amp; Bukti</th>
                  <th>Brand &amp; Periode</th>
                  <th>PIC</th>
                  <th>Deadline (Anti-Bocor)</th>
                  <th className="min-w-[180px]">Carry-Over &amp; Tindak Lanjut</th>
                  <th className="min-w-[140px]">Status (1-Klik)</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((it) => {
                  const key = `${it.report_id}:${it.id}`;
                  const isBusy = updatingKey === key;
                  const initialDue = it.initial_due_date || it.due_date || '';
                  const isCarryOver = Boolean(it.is_carry_over || it.is_carryover || isActionItemCarryOver(it));
                  const hasProof = Boolean(String(it.proof_url || '').trim());
                  const archived = Boolean(it.is_archived_year);

                  return (
                    <tr key={key}>
                      <td>
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">{it.title}</div>
                        <div className="flex gap-1.5 flex-wrap mt-1.5 items-center">
                          <span
                            className={`badge ${
                              it.source === 'meeting_decision' ? 'role-owner' : 'role-admin_marketplace'
                            }`}
                            style={{ fontSize: 9 }}
                          >
                            {it.source === 'meeting_decision' ? 'Keputusan Meeting' : 'Usulan Tim'}
                          </span>
                          <span className="badge role-brand_manager" style={{ fontSize: 9 }}>
                            {it.report_type === 'monthly' ? 'MRM' : 'WRM'}
                          </span>
                          {it.root_cause_tag && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                it.root_cause_tag === 'Analisis'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                  : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                              }`}
                            >
                              #{it.root_cause_tag}
                            </span>
                          )}
                          {isCarryOver && (
                            <span className="badge status-at-risk" style={{ fontSize: 9 }}>
                              ↩️ Carry-Over {it.report_year || ''}
                            </span>
                          )}
                          {archived && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40">
                              📦 Arsip
                            </span>
                          )}
                          {it.approved_by && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                              <Check className="w-3 h-3" />
                              Disahkan ({it.approved_by})
                            </span>
                          )}
                          {it.kpi_name && (
                            <span className="text-[11px] font-medium text-[#7A5223] dark:text-[#D7AF7C]">
                              KPI: {it.kpi_name}
                            </span>
                          )}
                        </div>

                        {it.notes && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">{it.notes}</div>
                        )}

                        {/* Proof + Approval Actions */}
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {hasProof && (
                            <a
                              href={it.proof_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800"
                            >
                              <Paperclip className="w-3 h-3" />
                              📎 Lihat Bukti
                            </a>
                          )}
                          {!archived && (
                            <button
                              type="button"
                              onClick={() => openProofModal(it, false)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-300 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700"
                            >
                              <Upload className="w-3 h-3" />
                              {hasProof ? 'Ganti Bukti' : 'Lampirkan Bukti'}
                            </button>
                          )}
                          {canApprove && it.source !== 'meeting_decision' && !archived && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleApprove(it)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                it.approved_by
                                  ? 'bg-neutral-100 text-neutral-700 border-neutral-300 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                              }`}
                            >
                              {it.approved_by ? 'Batal Sahkan' : '✓ Sahkan'}
                            </button>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="font-semibold text-[#7A5223] dark:text-[#D7AF7C] text-[13px]">
                          {it.brand_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{it.week_label}</div>
                      </td>

                      <td>
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">{it.owner || '—'}</div>
                        {it.owner_role && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {ROLE_LABELS[it.owner_role] || it.owner_role}
                          </div>
                        )}
                      </td>

                      <td>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[13px] font-mono ${
                                it.is_overdue
                                  ? 'text-red-700 dark:text-red-400 font-semibold'
                                  : 'text-neutral-700 dark:text-neutral-300'
                              }`}
                            >
                              {initialDue || '—'}
                            </span>
                            {initialDue && (
                              <span
                                title="Deadline awal terkunci permanen (Anti-Bocor)"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                Awal
                              </span>
                            )}
                          </div>
                          {it.revised_due_date && (
                            <div className="text-[11px] font-mono text-amber-800 dark:text-amber-300">
                              Revisi: {it.revised_due_date}
                            </div>
                          )}
                          {it.is_overdue && (
                            <div>
                              <span className="badge status-behind" style={{ fontSize: 9 }}>
                                OVERDUE
                              </span>
                            </div>
                          )}
                          {!archived && it.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviseModalItem(it);
                                setRevisedDateInput(it.revised_due_date || '');
                              }}
                              className="text-[11px] font-semibold text-[#7A5223] dark:text-[#D7AF7C] hover:underline"
                            >
                              ✏️ {it.revised_due_date ? 'Ubah Revisi Due' : 'Revisi Due'}
                            </button>
                          )}
                        </div>
                      </td>

                      <td>
                        {isCarryOver ? (
                          <div className="space-y-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                              ⚠️ Wajib Langkah Lanjutan
                            </span>
                            <SearchableSelect
                              options={CARRY_OVER_SELECT_OPTIONS}
                              value={it.carry_over_action || ''}
                              disabled={archived || isBusy}
                              onChange={(val) =>
                                val && handleCarryOverActionChange(it, val as CarryOverDisposition)
                              }
                              placeholder="Pilih langkah..."
                              searchPlaceholder="Cari langkah..."
                            />
                          </div>
                        ) : it.carry_over_action ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                            {CARRY_OVER_DISPOSITION_OPTIONS.find((o) => o.value === it.carry_over_action)?.label ||
                              it.carry_over_action}
                          </span>
                        ) : (
                          <span className="text-xs text-neutral-400">—</span>
                        )}
                      </td>

                      <td>
                        <SearchableSelect
                          options={STATUS_SELECT_OPTIONS}
                          value={it.status}
                          disabled={archived || isBusy}
                          onChange={(val) => {
                            if (val && val !== it.status) {
                              handleStatusChange(it, val as ActionItemStatus);
                            }
                          }}
                          placeholder="Status..."
                          searchPlaceholder="Cari status..."
                        />
                        {!hasProof && it.status !== 'done' && !archived && (
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1">
                            Done wajib lampirkan bukti
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Wajib Upload / Lampirkan Bukti Selesai */}
      {proofModalItem && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {proofModalTargetDone
                    ? 'Wajib Upload / Lampirkan Bukti Selesai'
                    : 'Lampirkan / Perbarui Bukti Action'}
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {proofModalItem.brand_name} · {proofModalItem.week_label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModalItem(null)}
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="rounded-xl p-3 bg-[var(--bg-surface)] border border-[var(--border)]">
                <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {proofModalItem.title}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  PIC: {proofModalItem.owner || '—'} · Deadline Awal:{' '}
                  {proofModalItem.initial_due_date || proofModalItem.due_date || '—'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Link Bukti (Google Drive / Notion / Screenshot / URL) *
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="https://drive.google.com/... atau upload file di bawah"
                  value={proofUrlInput}
                  onChange={(e) => setProofUrlInput(e.target.value)}
                />
              </div>

              <div className="rounded-xl p-3.5 border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Atau Upload Foto / PDF Bukti (Maks. 2 MB)
                  </div>
                  <label className="btn btn-secondary btn-sm cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingProof ? 'Mengunggah...' : 'Pilih Foto / PDF'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,.pdf,application/pdf"
                      className="hidden"
                      disabled={uploadingProof}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadProofFile(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {proofUrlInput.trim() && (
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                    {(proofMimeType.startsWith('image/') ||
                      looksLikeImageUrl(proofUrlInput.trim(), proofNameInput)) ? (
                      <div className="rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black/40 p-2">
                        <img
                          src={proofUrlInput.trim()}
                          alt={proofNameInput || 'Preview bukti'}
                          className="max-h-48 w-full object-contain rounded"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <FileText className="w-4 h-4 shrink-0 text-[#7A5223] dark:text-[#D7AF7C]" />
                          <span className="truncate">{proofNameInput || proofUrlInput.trim()}</span>
                        </span>
                      </div>
                    )}
                    <a
                      href={proofUrlInput.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A5223] dark:text-[#D7AF7C] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka Bukti di Tab Baru
                    </a>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Catatan Penyelesaian (Opsional)
                </label>
                <textarea
                  className="input"
                  rows={2}
                  placeholder="Catatan hasil eksekusi..."
                  value={proofNotesInput}
                  onChange={(e) => setProofNotesInput(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setProofModalItem(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={savingProof || uploadingProof || !proofUrlInput.trim()}
                  onClick={handleConfirmProofModal}
                >
                  {savingProof
                    ? 'Menyimpan...'
                    : proofModalTargetDone
                      ? '✅ Simpan Bukti & Tandai Done'
                      : '💾 Simpan Bukti'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Revisi Deadline */}
      {reviseModalItem && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Revisi Deadline Action Item
              </h2>
              <button
                type="button"
                onClick={() => setReviseModalItem(null)}
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {reviseModalItem.title}
              </div>
              <div className="rounded-lg p-3 bg-[var(--bg-surface)] border border-[var(--border)] text-xs flex items-center justify-between">
                <span className="text-neutral-600 dark:text-neutral-400">Deadline Awal (Terkunci):</span>
                <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-[#7A5223] dark:text-[#D7AF7C]" />
                  {reviseModalItem.initial_due_date || reviseModalItem.due_date || '—'}
                </span>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Deadline Revisi Baru
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    className="input flex-1"
                    value={revisedDateInput}
                    onChange={(e) => setRevisedDateInput(e.target.value)}
                  />
                  {revisedDateInput && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setRevisedDateInput('')}
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                  Deadline awal tetap tersimpan sebagai jejak audit Anti-Bocor.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setReviseModalItem(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={savingRevisedDate}
                  onClick={handleSaveRevisedDue}
                >
                  {savingRevisedDate ? 'Menyimpan...' : 'Simpan Revisi Deadline'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>{toast}</div>
      )}
    </div>
  );
}
