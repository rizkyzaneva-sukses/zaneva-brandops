'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, ExternalLink, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface InAppNotificationItem {
  id: string;
  user_id?: string | null;
  brand_id?: string | null;
  target_role?: string | null;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  is_read: boolean;
  meta?: Record<string, unknown>;
  created_at: string;
}

interface NotificationBellProps {
  variant?: 'dark-header' | 'surface';
}

const POLL_INTERVAL_MS = 60_000;

function getCategoryMeta(type: string): { label: string; badgeClass: string } {
  const norm = String(type || '').trim().toLowerCase();
  if (norm.includes('morning')) {
    return {
      label: 'Morning Brief',
      badgeClass:
        'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-700/50',
    };
  }
  if (norm.includes('midweek') || norm.includes('mid_week') || norm.includes('pace')) {
    return {
      label: 'Mid-Week Pace',
      badgeClass:
        'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/50',
    };
  }
  if (norm.includes('h1') || norm.includes('h-1') || norm.includes('wrm_h1')) {
    return {
      label: 'H-1 WRM',
      badgeClass:
        'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-700/50',
    };
  }
  if (norm.includes('weekly_summary') || norm.includes('summary')) {
    return {
      label: 'Weekly Summary',
      badgeClass:
        'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/50',
    };
  }
  if (norm.includes('kolab') || norm.includes('collab') || norm.includes('contribution')) {
    return {
      label: 'WRM Kolaborasi',
      badgeClass:
        'bg-[#F7F0E5] text-[#7A5223] border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40',
    };
  }
  if (norm.includes('eskalasi') || norm.includes('escalat')) {
    return {
      label: 'Eskalasi',
      badgeClass:
        'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-700/50',
    };
  }
  if (norm.includes('revision')) {
    return {
      label: 'Request Revisi',
      badgeClass:
        'bg-[#F7F0E5] text-[#7A5223] border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40',
    };
  }
  return {
    label: type ? type.replace(/[_-]+/g, ' ') : 'Notifikasi',
    badgeClass:
      'bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700',
  };
}

function formatWibTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return (
    date.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }) + ' WIB'
  );
}

export default function NotificationBell({ variant = 'surface' }: NotificationBellProps) {
  const router = useRouter();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InAppNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch('/api/notifications/in-app?limit=20', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      const rawList: unknown[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.notifications)
          ? json.notifications
          : Array.isArray(json?.items)
            ? json.items
            : [];

      const normalized: InAppNotificationItem[] = rawList.slice(0, 20).map((entry, idx) => {
        const r = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        return {
          id: String(r.id || `notif_${idx}`),
          user_id: typeof r.user_id === 'string' ? r.user_id : null,
          brand_id: typeof r.brand_id === 'string' ? r.brand_id : null,
          target_role: typeof r.target_role === 'string' ? r.target_role : null,
          type: String(r.type || ''),
          title: String(r.title || 'Notifikasi'),
          message: String(r.message || ''),
          link: typeof r.link === 'string' ? r.link : null,
          is_read: Boolean(r.is_read),
          meta: (r.meta && typeof r.meta === 'object' ? r.meta : {}) as Record<string, unknown>,
          created_at: String(r.created_at || new Date().toISOString()),
        };
      });

      const computedUnread =
        typeof json?.unread_count === 'number'
          ? json.unread_count
          : typeof json?.unreadCount === 'number'
            ? json.unreadCount
            : normalized.filter((n) => !n.is_read).length;

      setItems(normalized);
      setUnreadCount(Math.max(0, computedUnread));
    } catch {
      // ignore transient network errors on background poll
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications(false);
    const interval = window.setInterval(() => {
      fetchNotifications(false);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    fetchNotifications(items.length === 0);

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapperRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, fetchNotifications, items.length]);

  async function handleNotificationClick(item: InAppNotificationItem) {
    if (!item.is_read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch('/api/notifications/in-app', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, ids: [item.id] }),
      }).catch(() => {});
    }
    setOpen(false);
    if (item.link) {
      router.push(item.link);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await fetch('/api/notifications/in-app', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mark_all: true, all: true }),
      });
    } finally {
      setMarkingAll(false);
    }
  }

  const buttonClass =
    variant === 'dark-header'
      ? 'relative w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-white/10 active:bg-white/20 text-white transition-colors'
      : 'relative w-9 h-9 rounded-lg border border-line bg-canvas hover:border-[#7A5223] dark:hover:border-[#D7AF7C] flex items-center justify-center text-ink transition-colors';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifikasi${unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifikasi"
        className={buttonClass}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 dark:bg-red-500 text-white text-[10px] font-mono font-bold flex items-center justify-center leading-none shadow-sm border border-white dark:border-[#0A0A0A]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Daftar Notifikasi"
          className="absolute right-0 mt-2 w-[min(92vw,390px)] z-50 rounded-xl bg-white dark:bg-[#111111] text-[#1A1814] dark:text-[#FAFAFA] border border-[#E4E0D8] dark:border-[#2A2A2A] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#E4E0D8] dark:border-[#242424] bg-[#FAFAF8] dark:bg-[#0B0B0B] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-display font-bold text-[#1A1814] dark:text-white">
                Notifikasi
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40">
                  {unreadCount} baru
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll || unreadCount === 0}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A5223] dark:text-[#D7AF7C] hover:underline disabled:opacity-45 disabled:no-underline cursor-pointer disabled:cursor-default"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Tandai semua dibaca</span>
            </button>
          </div>

          {/* Notification List */}
          <div className="max-h-[min(70vh,420px)] overflow-y-auto divide-y divide-[#EDEAE3] dark:divide-[#1F1F1F]">
            {loading && items.length === 0 ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#655E53] dark:text-[#9A9A9A]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memuat notifikasi...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <div className="text-sm font-semibold text-[#1A1814] dark:text-neutral-200">
                  Belum ada notifikasi
                </div>
                <p className="text-xs text-[#655E53] dark:text-[#9A9A9A]">
                  Pengingat Morning Brief, pace mingguan, dan info WRM akan muncul di sini.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const cat = getCategoryMeta(item.type);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={cn(
                      'w-full text-left px-4 py-3 transition-colors flex items-start gap-2.5 hover:bg-[#F4F2EE] dark:hover:bg-white/[0.04]',
                      !item.is_read && 'bg-[#FBF7F0] dark:bg-[#D7AF7C]/[0.06]'
                    )}
                  >
                    {/* Unread indicator dot */}
                    <span
                      className={cn(
                        'mt-1.5 w-2 h-2 rounded-full shrink-0',
                        !item.is_read ? 'bg-[#7A5223] dark:bg-[#D7AF7C]' : 'bg-transparent'
                      )}
                      aria-hidden="true"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold border',
                            cat.badgeClass
                          )}
                        >
                          {cat.label}
                        </span>
                        <span className="text-[10px] font-mono text-[#655E53] dark:text-[#9A9A9A] tabular-nums">
                          {formatWibTimestamp(item.created_at)}
                        </span>
                      </div>

                      <div
                        className={cn(
                          'text-xs sm:text-[13px] leading-snug text-[#1A1814] dark:text-neutral-100',
                          !item.is_read ? 'font-bold' : 'font-medium'
                        )}
                      >
                        {item.title}
                      </div>

                      {item.message && (
                        <p className="text-xs text-[#4D473E] dark:text-[#B8B8B8] line-clamp-2 leading-relaxed">
                          {item.message}
                        </p>
                      )}

                      {item.link && (
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A5223] dark:text-[#D7AF7C] pt-0.5">
                          <span>Buka halaman</span>
                          <ExternalLink className="w-3 h-3" />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
