'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  User,
  Wrench,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { SessionUser } from '@/lib/session';
import { ROLE_LABELS, cn } from '@/lib/utils';
import {
  REVISION_PRIORITY_META,
  REVISION_STATUS_LIST,
  REVISION_STATUS_MAP,
  RevisionRequestItem,
  RevisionStatusValue,
  canManageRevisionRequest,
  formatRevisionWibDate,
  getPageLabel,
} from '@/lib/revisionRequests';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import RevisionRequestForm from './RevisionRequestForm';

interface CountsState {
  total: number;
  open: number;
  in_progress: number;
  done: number;
  rejected: number;
}

const STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Semua Status' },
  ...REVISION_STATUS_LIST.map((s) => ({ value: s.value, label: s.label })),
];

const IT_STATUS_OPTIONS = REVISION_STATUS_LIST.map((s) => ({
  value: s.value,
  label: s.label,
}));

export default function RevisionRequestBoard({ user }: { user: SessionUser }) {
  const isItUser = canManageRevisionRequest(user);

  const [requests, setRequests] = useState<RevisionRequestItem[]>([]);
  const [counts, setCounts] = useState<CountsState>({
    total: 0,
    open: 0,
    in_progress: 0,
    done: 0,
    rejected: 0,
  });
  const [canManageIt, setCanManageIt] = useState(isItUser);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [mineOnly, setMineOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(true);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }, []);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (mineOnly) params.set('mine', 'true');
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`/api/revision-requests?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Gagal memuat data');
      const data = await res.json();
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      if (data.counts) setCounts(data.counts);
      if (typeof data.can_manage_it === 'boolean') setCanManageIt(data.can_manage_it);
    } catch {
      showToast('❌ Gagal memuat daftar Request Revisi');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, mineOnly, search, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchRequests();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchRequests]);

  // Refresh otomatis jika user mengirim dari Quick Modal di topbar saat sedang di halaman ini
  useEffect(() => {
    function handleCreated() {
      void fetchRequests();
    }
    window.addEventListener('zaneva:revision-created', handleCreated);
    return () => window.removeEventListener('zaneva:revision-created', handleCreated);
  }, [fetchRequests]);

  async function handleToggleCheck(item: RevisionRequestItem) {
    if (!canManageIt || busyId) return;
    setBusyId(item.id);
    try {
      const nextChecked = !item.is_checked;
      const res = await fetch(`/api/revision-requests/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_checked: nextChecked }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`❌ ${data.error || 'Gagal memperbarui ceklist'}`);
      } else {
        showToast(
          nextChecked
            ? '✅ Ditandai selesai dibenerin (pelapor sudah dinotifikasi)'
            : '↩️ Ceklist dibatalkan, status kembali Menunggu'
        );
        await fetchRequests();
      }
    } catch {
      showToast('❌ Gagal menghubungi server');
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(item: RevisionRequestItem, nextStatus: RevisionStatusValue) {
    if (!canManageIt || busyId || item.status === nextStatus) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/revision-requests/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`❌ ${data.error || 'Gagal mengubah status'}`);
      } else {
        showToast(`✅ Status diubah ke "${REVISION_STATUS_MAP[nextStatus].label}"`);
        await fetchRequests();
      }
    } catch {
      showToast('❌ Gagal menghubungi server');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveNotes(item: RevisionRequestItem) {
    if (!canManageIt || busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/revision-requests/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ it_notes: notesDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`❌ ${data.error || 'Gagal menyimpan catatan IT'}`);
      } else {
        setEditingNotesId(null);
        setNotesDraft('');
        showToast('✅ Catatan Tim IT tersimpan');
        await fetchRequests();
      }
    } catch {
      showToast('❌ Gagal menghubungi server');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: RevisionRequestItem) {
    if (busyId) return;
    const confirmed = window.confirm(`Hapus request revisi "${item.title}"?`);
    if (!confirmed) return;

    setBusyId(item.id);
    try {
      const res = await fetch(`/api/revision-requests/${item.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`❌ ${data.error || 'Gagal menghapus request'}`);
      } else {
        showToast('✅ Request revisi dihapus');
        await fetchRequests();
      }
    } catch {
      showToast('❌ Gagal menghubungi server');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-display font-bold text-ink">Request Revisi</h1>
            {canManageIt && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60">
                <ShieldCheck className="w-3.5 h-3.5" />
                Mode Tim IT (Bisa Ceklist &amp; Ubah Status)
              </span>
            )}
          </div>
          <p className="text-sm text-muted mt-1">
            Laporkan error atau permintaan perbaikan cukup dengan <strong className="text-ink">Ctrl+C</strong> lalu{' '}
            <strong className="text-ink">Ctrl+V</strong> screenshot. Nama pelapor terisi otomatis.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn btn-primary btn-sm"
        >
          {showForm ? (
            <>
              <ChevronUp className="w-4 h-4" />
              <span>Sembunyikan Form</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Buat Request Revisi</span>
            </>
          )}
        </button>
      </div>

      {/* Form Input Cepat (Ctrl+V Ready) */}
      {showForm && (
        <div className="card">
          <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-line">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amberOps" />
              <h2 className="text-sm font-display font-bold text-ink uppercase tracking-wider">
                Form Request Revisi (Siap Ctrl+V Screenshot)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-muted hover:text-ink inline-flex items-center gap-1"
            >
              <span>Tutup</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>

          <RevisionRequestForm
            user={user}
            defaultPagePath="/request-revisi"
            enableGlobalPaste={true}
            onCreated={() => {
              showToast('✅ Request revisi berhasil dikirim ke Tim IT!');
              void fetchRequests();
            }}
          />
        </div>
      )}

      {/* Summary KPI Filter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              key: 'ALL',
              label: 'Total Request',
              value: counts.total,
              accent: 'text-ink',
              ring: 'border-[#7A5223] dark:border-[#D7AF7C]',
            },
            {
              key: 'OPEN',
              label: 'Menunggu IT',
              value: counts.open,
              accent: 'text-amber-700 dark:text-amber-300',
              ring: 'border-amber-500',
            },
            {
              key: 'IN_PROGRESS',
              label: 'Sedang Dikerjakan',
              value: counts.in_progress,
              accent: 'text-sky-700 dark:text-sky-300',
              ring: 'border-sky-500',
            },
            {
              key: 'DONE',
              label: 'Selesai Dibenerin',
              value: counts.done,
              accent: 'text-emerald-700 dark:text-emerald-300',
              ring: 'border-emerald-500',
            },
          ] as const
        ).map((stat) => {
          const active = statusFilter === stat.key;
          return (
            <button
              key={stat.key}
              type="button"
              onClick={() => setStatusFilter(stat.key)}
              className={cn(
                'card !p-4 text-left transition-all cursor-pointer border',
                active ? `${stat.ring} ring-1 ring-current/20` : 'border-line hover:border-muted/60'
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {stat.label}
              </div>
              <div className={cn('text-2xl font-display font-extrabold mt-1 font-mono', stat.accent)}>
                {stat.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="card !p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            className="input !pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, pelapor, halaman, atau catatan IT..."
          />
        </div>

        <div className="w-full sm:w-52">
          <SearchableSelect
            options={STATUS_FILTER_OPTIONS}
            value={statusFilter}
            onChange={setStatusFilter}
            placeholder="Filter status..."
            searchPlaceholder="Cari status..."
          />
        </div>

        <div className="flex items-center rounded-lg border border-line p-0.5 bg-canvas">
          <button
            type="button"
            onClick={() => setMineOnly(false)}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              !mineOnly
                ? 'bg-[#7A5223] text-white dark:bg-[#D7AF7C] dark:text-[#0B0B0B]'
                : 'text-muted hover:text-ink'
            )}
          >
            Semua Tim
          </button>
          <button
            type="button"
            onClick={() => setMineOnly(true)}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              mineOnly
                ? 'bg-[#7A5223] text-white dark:bg-[#D7AF7C] dark:text-[#0B0B0B]'
                : 'text-muted hover:text-ink'
            )}
          >
            Request Saya
          </button>
        </div>

        <button
          type="button"
          onClick={() => void fetchRequests()}
          className="btn btn-secondary btn-sm"
          title="Muat ulang daftar"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Daftar Request Revisi */}
      {loading && requests.length === 0 ? (
        <div className="card py-12 text-center text-muted flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-amberOps" />
          <span className="text-sm">Memuat daftar Request Revisi...</span>
        </div>
      ) : requests.length === 0 ? (
        <div className="card py-12 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-base font-display font-bold text-ink">
            Belum ada request revisi pada filter ini
          </div>
          <p className="text-sm text-muted max-w-md mx-auto">
            Kalau ada bug atau tampilan yang perlu diperbaiki, langsung screenshot lalu tekan{' '}
            <strong className="text-ink">Ctrl+V</strong> di form atas.
          </p>
          {!showForm && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="btn btn-primary btn-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Request Revisi</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((item) => {
            const statusMeta = REVISION_STATUS_MAP[item.status] || REVISION_STATUS_MAP.OPEN;
            const priorityMeta = REVISION_PRIORITY_META[item.priority] || REVISION_PRIORITY_META.normal;
            const isBusy = busyId === item.id;
            const canDelete = canManageIt || (item.requested_by_id === user.id && item.status === 'OPEN');
            const isNotesOpen = editingNotesId === item.id;

            return (
              <div
                key={item.id}
                className={cn(
                  'card !p-4 transition-colors',
                  item.status === 'DONE' && 'opacity-90 border-emerald-500/30 bg-emerald-500/[0.02]'
                )}
              >
                <div className="flex flex-col md:flex-row md:items-start gap-3.5">
                  {/* Left: 1-Click IT Checklist / Status Indicator */}
                  <div className="flex items-center justify-between md:justify-start gap-3 shrink-0">
                    {canManageIt ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleCheck(item)}
                        title={
                          item.is_checked
                            ? 'Klik untuk batal ceklist selesai'
                            : 'Centang jika sudah selesai dibenerin Tim IT'
                        }
                        aria-label={
                          item.is_checked ? 'Batalkan ceklist selesai' : 'Centang selesai dibenerin'
                        }
                        className={cn(
                          'w-9 h-9 rounded-xl border-2 flex items-center justify-center transition-all cursor-pointer shrink-0 disabled:opacity-50',
                          item.is_checked
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                            : 'bg-canvas border-line hover:border-emerald-500 text-transparent hover:text-emerald-500/60'
                        )}
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin text-current" />
                        ) : (
                          <Check className="w-5 h-5 stroke-[2.5]" />
                        )}
                      </button>
                    ) : (
                      <div
                        className={cn(
                          'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0',
                          item.status === 'DONE'
                            ? 'bg-emerald-100 border-emerald-300 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-300'
                            : item.status === 'IN_PROGRESS'
                            ? 'bg-sky-100 border-sky-300 text-sky-700 dark:bg-sky-950/60 dark:border-sky-700 dark:text-sky-300'
                            : item.status === 'REJECTED'
                            ? 'bg-neutral-200 border-neutral-300 text-neutral-600 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300'
                            : 'bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300'
                        )}
                        title={statusMeta.label}
                      >
                        {item.status === 'DONE' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : item.status === 'IN_PROGRESS' ? (
                          <Wrench className="w-4 h-4" />
                        ) : item.status === 'REJECTED' ? (
                          <XCircle className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                      </div>
                    )}

                    {/* Mobile status badge */}
                    <span
                      className={cn(
                        'md:hidden inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                        statusMeta.badgeClass
                      )}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Center: Content */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={cn(
                          'text-base font-display font-bold text-ink break-words',
                          item.status === 'DONE' && 'line-through text-muted'
                        )}
                      >
                        {item.title}
                      </h3>
                      <span
                        className={cn(
                          'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border uppercase',
                          priorityMeta.badgeClass
                        )}
                      >
                        {priorityMeta.label}
                      </span>
                      <span
                        className={cn(
                          'hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border',
                          statusMeta.badgeClass
                        )}
                      >
                        {statusMeta.label}
                      </span>
                      {item.page_path && (
                        <Link
                          href={item.page_path.startsWith('/') ? item.page_path : '/dashboard'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border border-line bg-canvas text-muted hover:text-ink transition-colors"
                          title={`Buka halaman ${item.page_path}`}
                        >
                          <span>{getPageLabel(item.page_path)}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </Link>
                      )}
                    </div>

                    {/* Auto Pelapor Metadata */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <User className="w-3.5 h-3.5 text-amberOps" />
                        <span>{item.requested_by_name}</span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono border border-line bg-canvas uppercase">
                        {ROLE_LABELS[item.requested_by_role] || item.requested_by_role}
                      </span>
                      {item.brand_name && (
                        <span className="text-[11px] font-mono font-semibold text-amberOps">
                          {item.brand_name}
                        </span>
                      )}
                      <span>·</span>
                      <span className="font-mono text-[11px]">
                        {formatRevisionWibDate(item.created_at)}
                      </span>
                    </div>

                    {item.description && (
                      <p className="text-sm text-ink/90 whitespace-pre-wrap leading-relaxed bg-canvas/70 dark:bg-white/[0.02] border border-line/70 rounded-lg px-3 py-2">
                        {item.description}
                      </p>
                    )}

                    {/* Screenshots */}
                    {item.screenshots.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.screenshots.map((shot) => (
                          <button
                            key={shot.id}
                            type="button"
                            onClick={() => setPreviewUrl(shot.url)}
                            className="group relative w-32 h-20 rounded-lg overflow-hidden border border-line bg-canvas hover:border-[#7A5223] dark:hover:border-[#D7AF7C] transition-colors cursor-zoom-in"
                            title="Klik untuk perbesar screenshot"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={shot.url}
                              alt={shot.filename}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                              <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Resolution Info & IT Notes */}
                    {(item.resolved_by_name || item.it_notes) && (
                      <div className="rounded-lg px-3 py-2 border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 text-xs space-y-1">
                        {item.resolved_by_name && (
                          <div className="font-semibold text-emerald-900 dark:text-emerald-300 flex flex-wrap items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {item.status === 'REJECTED' ? 'Ditutup' : 'Dibenerin'} oleh{' '}
                              <strong>{item.resolved_by_name}</strong>
                            </span>
                            {item.resolved_at && (
                              <span className="font-mono text-[11px] opacity-80">
                                · {formatRevisionWibDate(item.resolved_at)}
                              </span>
                            )}
                          </div>
                        )}
                        {item.it_notes && (
                          <div className="text-ink whitespace-pre-wrap">
                            <span className="font-semibold text-muted">Catatan Tim IT: </span>
                            {item.it_notes}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Catatan IT Editor */}
                    {canManageIt && isNotesOpen && (
                      <div className="pt-1 space-y-2">
                        <textarea
                          className="input text-xs min-h-[64px]"
                          rows={2}
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          placeholder="Tulis catatan perbaikan untuk operator (misal: Sudah dibenerin, silakan refresh halaman)..."
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveNotes(item)}
                            className="btn btn-primary btn-sm text-xs"
                          >
                            {isBusy ? 'Menyimpan...' : 'Simpan Catatan IT'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNotesId(null);
                              setNotesDraft('');
                            }}
                            className="btn btn-secondary btn-sm text-xs"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: IT Status Dropdown & Actions */}
                  <div className="flex flex-wrap md:flex-col items-center md:items-end gap-2 shrink-0 md:w-48">
                    {canManageIt && (
                      <div className="w-full min-w-[165px]">
                        <SearchableSelect
                          options={IT_STATUS_OPTIONS}
                          value={item.status}
                          onChange={(val) => void handleStatusChange(item, val as RevisionStatusValue)}
                          disabled={isBusy}
                          placeholder="Ubah status..."
                          searchPlaceholder="Cari status..."
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {canManageIt && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isNotesOpen) {
                              setEditingNotesId(null);
                              setNotesDraft('');
                            } else {
                              setEditingNotesId(item.id);
                              setNotesDraft(item.it_notes || '');
                            }
                          }}
                          className="btn btn-secondary btn-sm text-xs"
                          title="Tambah atau edit catatan perbaikan dari Tim IT"
                        >
                          <MessageSquareText className="w-3.5 h-3.5" />
                          <span>{item.it_notes ? 'Edit Catatan' : 'Catatan IT'}</span>
                          {isNotesOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(item)}
                          className="btn btn-ghost btn-sm !p-2 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                          title="Hapus request"
                          aria-label="Hapus request"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Screenshot Preview */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
            aria-label="Tutup preview"
          >
            <X className="w-5 h-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Screenshot Request Revisi"
            className="max-w-[95vw] max-h-[90vh] rounded-xl border border-white/20 shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>
          {toast}
        </div>
      )}
    </div>
  );
}
