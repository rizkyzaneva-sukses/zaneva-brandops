export type RevisionStatusValue = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'REJECTED';
export type RevisionPriorityValue = 'low' | 'normal' | 'urgent';

export interface RevisionScreenshot {
  id: string;
  url: string;
  filename: string;
}

export interface RevisionRequestItem {
  id: string;
  title: string;
  description: string;
  page_path: string | null;
  priority: RevisionPriorityValue;
  status: RevisionStatusValue;
  screenshots: RevisionScreenshot[];
  requested_by_id: string;
  requested_by_name: string;
  requested_by_role: string;
  brand_id: string | null;
  brand_name: string | null;
  is_checked: boolean;
  it_notes: string | null;
  resolved_by_id: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RevisionStatusMeta {
  value: RevisionStatusValue;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const REVISION_STATUS_LIST: RevisionStatusMeta[] = [
  {
    value: 'OPEN',
    label: 'Menunggu',
    shortLabel: 'Menunggu',
    badgeClass:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-600/50',
  },
  {
    value: 'IN_PROGRESS',
    label: 'Dikerjakan IT',
    shortLabel: 'Dikerjakan',
    badgeClass:
      'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-600/50',
  },
  {
    value: 'DONE',
    label: 'Selesai Dibenerin',
    shortLabel: 'Selesai',
    badgeClass:
      'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-600/50',
  },
  {
    value: 'REJECTED',
    label: 'Ditolak / Batal',
    shortLabel: 'Ditolak',
    badgeClass:
      'bg-neutral-200 text-neutral-800 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600/60',
  },
];

export const REVISION_STATUS_MAP: Record<RevisionStatusValue, RevisionStatusMeta> =
  REVISION_STATUS_LIST.reduce(
    (acc, item) => {
      acc[item.value] = item;
      return acc;
    },
    {} as Record<RevisionStatusValue, RevisionStatusMeta>
  );

export const REVISION_PRIORITY_META: Record<
  RevisionPriorityValue,
  { label: string; badgeClass: string }
> = {
  urgent: {
    label: 'Mendesak',
    badgeClass:
      'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-600/50',
  },
  normal: {
    label: 'Normal',
    badgeClass:
      'bg-[#F7F0E5] text-[#7A5223] border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40',
  },
  low: {
    label: 'Saran Ringan',
    badgeClass:
      'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
  },
};

export const APP_PAGE_OPTIONS: { value: string; label: string }[] = [
  { value: '/dashboard', label: 'Dashboard' },
  { value: '/standup', label: 'Daily Sprint' },
  { value: '/reports', label: 'Laporan Harian' },
  { value: '/standup-history', label: 'History Sprint' },
  { value: '/annual-target', label: 'Target Tahunan' },
  { value: '/kpi-target', label: 'Target KPI' },
  { value: '/kpi-monitor', label: 'Monitor KPI' },
  { value: '/rekap-kpi', label: 'Rekap KPI Bulanan' },
  { value: '/action-tracker', label: 'Action Tracker' },
  { value: '/tv-mode', label: 'TV Mode (Live)' },
  { value: '/weekly-report', label: 'Weekly Report (WRM)' },
  { value: '/monthly-report', label: 'Monthly Report (MRM)' },
  { value: '/portfolio', label: 'Portfolio' },
  { value: '/individual-report', label: 'Laporan Kinerja' },
  { value: '/guide', label: 'Panduan' },
  { value: '/pengaturan', label: 'Pengaturan' },
  { value: '/pengaturan-notifikasi', label: 'Notifikasi & Jadwal' },
  { value: '/request-revisi', label: 'Halaman Lainnya / Umum' },
];

export function getPageLabel(path: string | null | undefined): string {
  if (!path) return 'Umum';
  const exact = APP_PAGE_OPTIONS.find((opt) => opt.value === path);
  if (exact) return exact.label;
  const prefix = APP_PAGE_OPTIONS.find((opt) => path.startsWith(opt.value) && opt.value !== '/request-revisi');
  if (prefix) return prefix.label;
  return path;
}

/**
 * Tim IT yang berhak ceklist selesai, ubah status, dan isi catatan perbaikan:
 * Owner (Rizky), Admin, serta akun bernama Alawi.
 */
export function canManageRevisionRequest(user: {
  role?: string | null;
  full_name?: string | null;
  email?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  if (role === 'owner' || role === 'admin') return true;
  const name = String(user.full_name || '').toLowerCase();
  const email = String(user.email || '').toLowerCase();
  return name.includes('alawi') || email.includes('alawi');
}

export function normalizeRevisionScreenshots(raw: unknown): RevisionScreenshot[] {
  if (!Array.isArray(raw)) return [];
  const result: RevisionScreenshot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!url || (!url.startsWith('/api/uploads/') && !url.startsWith('http://') && !url.startsWith('https://'))) {
      continue;
    }
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : url;
    const filename =
      typeof obj.filename === 'string' && obj.filename.trim()
        ? obj.filename.trim()
        : 'screenshot.png';
    result.push({ id, url, filename });
    if (result.length >= 6) break;
  }
  return result;
}

export function normalizeRevisionPriority(raw: unknown): RevisionPriorityValue {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'urgent' || val === 'low' || val === 'normal') return val;
  return 'normal';
}

export function normalizeRevisionStatus(raw: unknown): RevisionStatusValue | null {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'OPEN' || val === 'IN_PROGRESS' || val === 'DONE' || val === 'REJECTED') {
    return val;
  }
  return null;
}

export function formatRevisionWibDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    d.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }) + ' WIB'
  );
}
