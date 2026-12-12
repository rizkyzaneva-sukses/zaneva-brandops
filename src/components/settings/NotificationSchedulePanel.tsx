'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlarmClock,
  Bell,
  Bot,
  CalendarClock,
  Check,
  Copy,
  FileText,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { DAY_OF_WEEK_OPTIONS } from '@/lib/utils';
import { parseActiveDays, serializeActiveDays } from '@/lib/telegramSchedule';
import type { CeoChatRecipient, NotificationScheduleConfigData } from '@/lib/opsAlerts';

interface NotificationSchedulePanelProps {
  onToast?: (msg: string) => void;
}

interface BrandScheduleRow {
  id: string;
  name: string;
  status: string;
  wrm_day: number;
  wrm_time: string;
  wrm_reminder_time: string;
  telegram_chat_id: string | null;
  telegram_topic_id: string | null;
}

const CLIENT_DEFAULT_SCHEDULE: NotificationScheduleConfigData = {
  id: 'default',
  morning_brief_enabled: true,
  morning_brief_time: '09:30',
  morning_brief_days: '1,2,3,4,5,6',
  midweek_pace_enabled: true,
  midweek_pace_day: 4,
  midweek_pace_time: '13:00',
  midweek_pace_threshold: 66.7,
  wrm_h1_reminder_enabled: true,
  weekly_summary_enabled: true,
  weekly_summary_day: 1,
  weekly_summary_time: '08:00',
  ceo_chat_ids: [],
  updated_by: null,
  updated_at: '',
};

const WEEKDAY_SHORT = [
  { day: 1, label: 'Sen' },
  { day: 2, label: 'Sel' },
  { day: 3, label: 'Rab' },
  { day: 4, label: 'Kam' },
  { day: 5, label: 'Jum' },
  { day: 6, label: 'Sab' },
  { day: 0, label: 'Min' },
];

const DAY_SELECT_OPTIONS = DAY_OF_WEEK_OPTIONS.map((d) => ({
  value: d.value,
  label: d.label,
}));

function normalizeSchedulePayload(raw: unknown): NotificationScheduleConfigData {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const data = (
    src.schedule && typeof src.schedule === 'object'
      ? src.schedule
      : src.config && typeof src.config === 'object'
        ? src.config
        : src
  ) as Record<string, unknown>;

  const rawCeo = Array.isArray(data.ceo_chat_ids) ? data.ceo_chat_ids : [];
  const ceoChatIds: CeoChatRecipient[] = rawCeo.map((item) => {
    if (typeof item === 'string') {
      return { name: 'CEO / Owner', chat_id: item };
    }
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      name: String(r.name ?? ''),
      chat_id: String(r.chat_id ?? ''),
    };
  });

  return {
    id: String(data.id || 'default'),
    morning_brief_enabled:
      typeof data.morning_brief_enabled === 'boolean'
        ? data.morning_brief_enabled
        : CLIENT_DEFAULT_SCHEDULE.morning_brief_enabled,
    morning_brief_time:
      typeof data.morning_brief_time === 'string' && data.morning_brief_time
        ? data.morning_brief_time
        : CLIENT_DEFAULT_SCHEDULE.morning_brief_time,
    morning_brief_days:
      typeof data.morning_brief_days === 'string' && data.morning_brief_days
        ? data.morning_brief_days
        : CLIENT_DEFAULT_SCHEDULE.morning_brief_days,
    midweek_pace_enabled:
      typeof data.midweek_pace_enabled === 'boolean'
        ? data.midweek_pace_enabled
        : CLIENT_DEFAULT_SCHEDULE.midweek_pace_enabled,
    midweek_pace_day:
      typeof data.midweek_pace_day === 'number' && Number.isInteger(data.midweek_pace_day)
        ? data.midweek_pace_day
        : CLIENT_DEFAULT_SCHEDULE.midweek_pace_day,
    midweek_pace_time:
      typeof data.midweek_pace_time === 'string' && data.midweek_pace_time
        ? data.midweek_pace_time
        : CLIENT_DEFAULT_SCHEDULE.midweek_pace_time,
    midweek_pace_threshold:
      typeof data.midweek_pace_threshold === 'number' && Number.isFinite(data.midweek_pace_threshold)
        ? data.midweek_pace_threshold
        : CLIENT_DEFAULT_SCHEDULE.midweek_pace_threshold,
    wrm_h1_reminder_enabled:
      typeof data.wrm_h1_reminder_enabled === 'boolean'
        ? data.wrm_h1_reminder_enabled
        : CLIENT_DEFAULT_SCHEDULE.wrm_h1_reminder_enabled,
    weekly_summary_enabled:
      typeof data.weekly_summary_enabled === 'boolean'
        ? data.weekly_summary_enabled
        : CLIENT_DEFAULT_SCHEDULE.weekly_summary_enabled,
    weekly_summary_day:
      typeof data.weekly_summary_day === 'number' && Number.isInteger(data.weekly_summary_day)
        ? data.weekly_summary_day
        : CLIENT_DEFAULT_SCHEDULE.weekly_summary_day,
    weekly_summary_time:
      typeof data.weekly_summary_time === 'string' && data.weekly_summary_time
        ? data.weekly_summary_time
        : CLIENT_DEFAULT_SCHEDULE.weekly_summary_time,
    ceo_chat_ids: ceoChatIds,
    updated_by: typeof data.updated_by === 'string' ? data.updated_by : null,
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : '',
  };
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
        checked
          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
          : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
      }`}
    >
      <span
        className={`w-2.5 h-2.5 rounded-full ${
          checked ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-neutral-400 dark:bg-neutral-500'
        }`}
      />
      {checked ? 'Aktif' : 'Nonaktif'}
    </button>
  );
}

export default function NotificationSchedulePanel({ onToast }: NotificationSchedulePanelProps) {
  const [config, setConfig] = useState<NotificationScheduleConfigData>(CLIENT_DEFAULT_SCHEDULE);
  const [brands, setBrands] = useState<BrandScheduleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingBrandId, setSavingBrandId] = useState<string | null>(null);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [internalToast, setInternalToast] = useState('');
  const [origin, setOrigin] = useState('');
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  const notify = useCallback(
    (msg: string) => {
      if (onToast) {
        onToast(msg);
      } else {
        setInternalToast(msg);
        window.setTimeout(() => setInternalToast(''), 4000);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [schedRes, brandRes] = await Promise.all([
        fetch('/api/notifications/schedule'),
        fetch('/api/brands?status=active'),
      ]);

      if (schedRes.ok) {
        const schedJson = await schedRes.json();
        setConfig(normalizeSchedulePayload(schedJson));
        if (Array.isArray(schedJson?.brands) && schedJson.brands.length > 0) {
          setBrands(
            schedJson.brands.map((b: Partial<BrandScheduleRow>) => ({
              id: String(b.id || ''),
              name: String(b.name || ''),
              status: 'active',
              wrm_day: typeof b.wrm_day === 'number' ? b.wrm_day : 1,
              wrm_time: b.wrm_time || '09:00',
              wrm_reminder_time: b.wrm_reminder_time || '15:00',
              telegram_chat_id: b.telegram_chat_id || '',
              telegram_topic_id: b.telegram_topic_id || '',
            }))
          );
          return;
        }
      }

      if (brandRes.ok) {
        const brandList = await brandRes.json();
        if (Array.isArray(brandList)) {
          const filtered = brandList.filter((b: BrandScheduleRow) => b.name.toLowerCase() !== 'holding');
          const rows = (filtered.length > 0 ? filtered : brandList).map((b: Partial<BrandScheduleRow>) => ({
            id: String(b.id || ''),
            name: String(b.name || ''),
            status: String(b.status || 'active'),
            wrm_day: typeof b.wrm_day === 'number' ? b.wrm_day : 1,
            wrm_time: b.wrm_time || '09:00',
            wrm_reminder_time: b.wrm_reminder_time || '15:00',
            telegram_chat_id: b.telegram_chat_id || '',
            telegram_topic_id: b.telegram_topic_id || '',
          }));
          setBrands(rows);
        }
      }
    } catch {
      notify('❌ Gagal memuat pengaturan jadwal notifikasi');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveSchedule() {
    setSavingSchedule(true);
    try {
      const cleanCeo = config.ceo_chat_ids
        .map((c) => ({
          name: c.name.trim() || 'CEO / Owner',
          chat_id: c.chat_id.trim(),
        }))
        .filter((c) => c.chat_id.length > 0);

      const res = await fetch('/api/notifications/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          midweek_pace_threshold: Number(config.midweek_pace_threshold) || 66.7,
          ceo_chat_ids: cleanCeo,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfig(normalizeSchedulePayload(data));
        notify('✅ Semua pengaturan jadwal notifikasi berhasil disimpan');
      } else {
        notify(`❌ ${data.error || 'Gagal menyimpan pengaturan jadwal'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat menyimpan jadwal');
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleTestMorningNudge() {
    setTestingKey('morning_nudge');
    try {
      const res = await fetch('/api/telegram/daily-summary?mode=morning_nudge', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        const missingCount = data.missing_count ?? 0;
        const dmSent = data.dm_sent ?? data.sent ?? 0;
        notify(`✅ Colekan Morning Brief dikirim (${missingCount} staf belum isi · ${dmSent} DM Telegram terkirim)`);
      } else {
        notify(`❌ ${data.error || 'Gagal mengirim colekan Morning Brief'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat mengirim colekan');
    } finally {
      setTestingKey(null);
    }
  }

  async function handleTestMidweekPace() {
    setTestingKey('midweek_pace');
    try {
      const res = await fetch('/api/telegram/midweek-pace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threshold: Number(config.midweek_pace_threshold) || 66.7 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        const sent = data.telegram?.sent ?? data.sent ?? 0;
        const lag = data.lagging_count ?? 0;
        notify(`✅ Mid-Week Pace Check (${lag} KPI tertinggal) + PDF terkirim ke ${sent} destinasi`);
      } else {
        notify(`❌ ${data.error || 'Gagal mengirim Mid-Week Pace Check'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat mengirim Mid-Week Pace Check');
    } finally {
      setTestingKey(null);
    }
  }

  async function handleSaveBrandSchedule(brand: BrandScheduleRow) {
    setSavingBrandId(brand.id);
    try {
      const res = await fetch(`/api/brands/${brand.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wrm_day: Number(brand.wrm_day),
          wrm_time: brand.wrm_time || '09:00',
          wrm_reminder_time: brand.wrm_reminder_time || '15:00',
          telegram_chat_id: brand.telegram_chat_id?.trim() || null,
          telegram_topic_id: brand.telegram_topic_id?.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(`✅ Jadwal WRM & Telegram ${brand.name} tersimpan`);
      } else {
        notify(`❌ ${data.error || `Gagal menyimpan brand ${brand.name}`}`);
      }
    } catch {
      notify(`❌ Gagal menyimpan pengaturan ${brand.name}`);
    } finally {
      setSavingBrandId(null);
    }
  }

  async function handleTestWrmH1(brand: BrandScheduleRow) {
    setTestingKey(`h1_${brand.id}`);
    try {
      const res = await fetch('/api/telegram/wrm-h1-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_id: brand.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        const bn = Array.isArray(data.brands_notified) ? data.brands_notified[0] : null;
        const info = bn ? ` (${bn.group_sent ?? 0} grup, ${bn.dm_sent ?? 0} DM)` : '';
        notify(`✅ Reminder H-1 WRM untuk ${brand.name} berhasil dikirim${info}`);
      } else {
        notify(`❌ ${data.error || `Gagal kirim reminder H-1 ${brand.name}`}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat test reminder H-1');
    } finally {
      setTestingKey(null);
    }
  }

  async function handleTestWeeklyCeoPdf() {
    setTestingKey('weekly_ceo');
    try {
      const res = await fetch('/api/telegram/weekly-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'executive_pdf' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        notify(`✅ Weekly Executive Summary PDF terkirim (${data.sent ?? 1} destinasi)`);
      } else {
        notify(`❌ ${data.error || 'Gagal mengirim Weekly Executive Summary PDF'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat mengirim Weekly Executive PDF');
    } finally {
      setTestingKey(null);
    }
  }

  function handleCopyAiEndpoint() {
    const endpointUrl = `${origin || ''}/api/v1/ai-summary`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(endpointUrl).then(() => {
        setCopiedEndpoint(true);
        window.setTimeout(() => setCopiedEndpoint(false), 2000);
      });
    }
  }

  if (loading) {
    return (
      <div className="card py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Memuat pengaturan jadwal notifikasi...
      </div>
    );
  }

  const activeMorningDays = parseActiveDays(config.morning_brief_days);
  const aiEndpointUrl = `${origin || ''}/api/v1/ai-summary`;

  return (
    <div className="space-y-6">
      {/* Bagian A: Colekan Morning Brief / Daily Sprint */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Bagian A: Colekan Morning Brief / Daily Sprint
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Pengingat otomatis pagi hari untuk anggota tim yang belum mengisi Daily Sprint Pagi.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={config.morning_brief_enabled}
            onChange={(val) => setConfig((p) => ({ ...p, morning_brief_enabled: val }))}
            label="Aktifkan Colekan Morning Brief"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Jam Colekan (WIB)
            </label>
            <input
              type="time"
              className="input"
              value={config.morning_brief_time}
              onChange={(e) => setConfig((p) => ({ ...p, morning_brief_time: e.target.value }))}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Hari Aktif
            </label>
            <div className="flex flex-wrap gap-2">
              {WEEKDAY_SHORT.map((w) => {
                const isSelected = activeMorningDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    onClick={() => {
                      const nextDays = isSelected
                        ? activeMorningDays.filter((d) => d !== w.day)
                        : [...activeMorningDays, w.day];
                      if (nextDays.length === 0) return;
                      setConfig((p) => ({ ...p, morning_brief_days: serializeActiveDays(nextDays) }));
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#BD9159]'
                        : 'bg-neutral-100 text-neutral-700 border-neutral-300 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-700 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-xl px-3.5 py-2.5 text-xs bg-sky-50 text-sky-900 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800/60">
          ℹ️ <strong>Aturan Anti-Spam:</strong> Hanya kirim DM Telegram &amp; notifikasi in-app ke staf yang{' '}
          <strong>belum submit Sprint Pagi</strong>; tidak spam CEO/Owner maupun staf yang sudah mengisi.
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleTestMorningNudge}
            disabled={testingKey === 'morning_nudge'}
          >
            <Send className="w-3.5 h-3.5" />
            {testingKey === 'morning_nudge' ? 'Mengirim...' : '🧪 Test Kirim Colekan Sekarang'}
          </button>
        </div>
      </section>

      {/* Bagian B: Alarm Hari ke-4 (Mid-Week Pace Check) */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300/70 dark:border-rose-800 flex items-center justify-center shrink-0">
              <AlarmClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Bagian B: Alarm Hari ke-4 (Mid-Week Pace Check)
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Deteksi dini KPI utama yang tertinggal di tengah periode + kirim laporan PDF status Andon ke Telegram.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={config.midweek_pace_enabled}
            onChange={(val) => setConfig((p) => ({ ...p, midweek_pace_enabled: val }))}
            label="Aktifkan Alarm Hari ke-4"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SearchableSelect
            label="Hari Pengecekan"
            options={DAY_SELECT_OPTIONS}
            value={String(config.midweek_pace_day)}
            onChange={(val) => setConfig((p) => ({ ...p, midweek_pace_day: Number(val || 4) }))}
            placeholder="Pilih hari..."
            searchPlaceholder="Cari hari..."
          />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Jam Eksekusi (WIB)
            </label>
            <input
              type="time"
              className="input"
              value={config.midweek_pace_time}
              onChange={(e) => setConfig((p) => ({ ...p, midweek_pace_time: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Ambang Pace (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="1"
              max="100"
              className="input"
              value={config.midweek_pace_threshold}
              onChange={(e) =>
                setConfig((p) => ({ ...p, midweek_pace_threshold: parseFloat(e.target.value) || 0 }))
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <a
            href="/api/telegram/pdf-preview?type=midweek"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            📄 Preview PDF
          </a>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleTestMidweekPace}
            disabled={testingKey === 'midweek_pace'}
          >
            <Send className="w-3.5 h-3.5" />
            {testingKey === 'midweek_pace' ? 'Mengirim...' : '📤 Test Kirim Telegram + PDF'}
          </button>
        </div>
      </section>

      {/* Bagian C: Jadwal WRM & Reminder H-1 per Brand */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 dark:bg-[#2A2216] dark:text-[#D7AF7C] border border-amber-300/70 dark:border-[#D7AF7C]/40 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Bagian C: Jadwal WRM &amp; Reminder H-1 per Brand
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Tentukan jadwal Weekly Review Meeting (WRM), jam pengingat H-1 kolaboratif staf &amp; BM, serta grup Telegram tiap brand.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={config.wrm_h1_reminder_enabled}
            onChange={(val) => setConfig((p) => ({ ...p, wrm_h1_reminder_enabled: val }))}
            label="Aktifkan Reminder Otomatis H-1 WRM"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="table min-w-[920px]">
            <thead>
              <tr>
                <th>Brand</th>
                <th className="min-w-[150px]">Hari WRM</th>
                <th className="min-w-[115px]">Jam WRM</th>
                <th className="min-w-[125px]">Jam Reminder H-1</th>
                <th className="min-w-[165px]">Telegram Chat ID Brand</th>
                <th className="min-w-[110px]">Topic ID (Opsional)</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {brands.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-neutral-500 dark:text-neutral-400">
                    Tidak ada brand aktif.
                  </td>
                </tr>
              ) : (
                brands.map((brand) => (
                  <tr key={brand.id}>
                    <td className="font-semibold text-[#7A5223] dark:text-[#D7AF7C]">{brand.name}</td>
                    <td>
                      <SearchableSelect
                        options={DAY_SELECT_OPTIONS}
                        value={String(brand.wrm_day)}
                        onChange={(val) =>
                          setBrands((prev) =>
                            prev.map((b) => (b.id === brand.id ? { ...b, wrm_day: Number(val || 1) } : b))
                          )
                        }
                        placeholder="Pilih hari..."
                        searchPlaceholder="Cari hari..."
                      />
                    </td>
                    <td>
                      <input
                        type="time"
                        className="input"
                        value={brand.wrm_time}
                        onChange={(e) =>
                          setBrands((prev) =>
                            prev.map((b) => (b.id === brand.id ? { ...b, wrm_time: e.target.value } : b))
                          )
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="time"
                        className="input"
                        value={brand.wrm_reminder_time}
                        onChange={(e) =>
                          setBrands((prev) =>
                            prev.map((b) =>
                              b.id === brand.id ? { ...b, wrm_reminder_time: e.target.value } : b
                            )
                          )
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="input font-mono text-xs"
                        placeholder="-1001234567890"
                        value={brand.telegram_chat_id || ''}
                        onChange={(e) =>
                          setBrands((prev) =>
                            prev.map((b) =>
                              b.id === brand.id ? { ...b, telegram_chat_id: e.target.value } : b
                            )
                          )
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="input font-mono text-xs"
                        placeholder="Opsional"
                        value={brand.telegram_topic_id || ''}
                        onChange={(e) =>
                          setBrands((prev) =>
                            prev.map((b) =>
                              b.id === brand.id ? { ...b, telegram_topic_id: e.target.value } : b
                            )
                          )
                        }
                      />
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleSaveBrandSchedule(brand)}
                          disabled={savingBrandId === brand.id}
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingBrandId === brand.id ? 'Menyimpan...' : 'Simpan Brand'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleTestWrmH1(brand)}
                          disabled={testingKey === `h1_${brand.id}`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          {testingKey === `h1_${brand.id}` ? '...' : 'Test Reminder H-1'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bagian D: Weekly Executive Summary (PDF ke CEO/Owner) */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300/70 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Bagian D: Weekly Executive Summary (PDF ke CEO/Owner)
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Rekap mingguan 4 brand berisi Scorecard, KPI Merah, Action Carry-Over, dan Eskalasi ke Owner.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={config.weekly_summary_enabled}
            onChange={(val) => setConfig((p) => ({ ...p, weekly_summary_enabled: val }))}
            label="Aktifkan Weekly Executive Summary"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SearchableSelect
            label="Hari Kirim"
            options={DAY_SELECT_OPTIONS}
            value={String(config.weekly_summary_day)}
            onChange={(val) => setConfig((p) => ({ ...p, weekly_summary_day: Number(val || 1) }))}
            placeholder="Pilih hari..."
            searchPlaceholder="Cari hari..."
          />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Jam Kirim (WIB)
            </label>
            <input
              type="time"
              className="input"
              value={config.weekly_summary_time}
              onChange={(e) => setConfig((p) => ({ ...p, weekly_summary_time: e.target.value }))}
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
              Daftar Penerima CEO / Owner Chat IDs
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setConfig((p) => ({
                  ...p,
                  ceo_chat_ids: [...p.ceo_chat_ids, { name: '', chat_id: '' }],
                }))
              }
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Penerima CEO
            </button>
          </div>

          {config.ceo_chat_ids.length === 0 ? (
            <div className="rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-xs text-neutral-500 dark:text-neutral-400">
              Belum ada Chat ID CEO/Owner khusus. Jika kosong, pengiriman hanya mengacu ke destinasi Telegram aktif utama.
            </div>
          ) : (
            <div className="space-y-2">
              {config.ceo_chat_ids.map((rec, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                  <input
                    type="text"
                    className="input"
                    placeholder="Nama (mis. CEO / Pak Rizky)"
                    value={rec.name}
                    onChange={(e) => {
                      const next = [...config.ceo_chat_ids];
                      next[idx] = { ...rec, name: e.target.value };
                      setConfig((p) => ({ ...p, ceo_chat_ids: next }));
                    }}
                  />
                  <input
                    type="text"
                    className="input font-mono text-xs"
                    placeholder="Telegram Chat ID (mis. 123456789)"
                    value={rec.chat_id}
                    onChange={(e) => {
                      const next = [...config.ceo_chat_ids];
                      next[idx] = { ...rec, chat_id: e.target.value };
                      setConfig((p) => ({ ...p, ceo_chat_ids: next }));
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                    onClick={() =>
                      setConfig((p) => ({
                        ...p,
                        ceo_chat_ids: p.ceo_chat_ids.filter((_, j) => j !== idx),
                      }))
                    }
                    aria-label="Hapus penerima"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/telegram/pdf-preview?type=weekly"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <FileText className="w-3.5 h-3.5" />
              📄 Preview PDF
            </a>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleTestWeeklyCeoPdf}
              disabled={testingKey === 'weekly_ceo'}
            >
              <Send className="w-3.5 h-3.5" />
              {testingKey === 'weekly_ceo' ? 'Mengirim...' : '📤 Test Kirim PDF CEO'}
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSaveSchedule}
            disabled={savingSchedule}
          >
            <Save className="w-4 h-4" />
            {savingSchedule ? 'Menyimpan...' : '💾 Simpan Semua Pengaturan Jadwal'}
          </button>
        </div>
      </section>

      {/* Bagian E: Info Integrasi Endpoint AI Agent */}
      <section className="card space-y-3 border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-300/70 dark:border-indigo-800 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              Bagian E: Info Integrasi Endpoint AI Agent
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
              Endpoint read-only terstruktur untuk otomasi eksternal (n8n, OpenAI Agent, Clawdbot, atau cron monitoring).
            </p>
          </div>
        </div>

        <div className="rounded-xl p-3.5 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                GET
              </span>
              <code className="text-xs sm:text-sm font-mono text-neutral-900 dark:text-neutral-100 break-all">
                {aiEndpointUrl}
              </code>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyAiEndpoint}
            >
              {copiedEndpoint ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedEndpoint ? 'Tersalin' : 'Salin URL'}
            </button>
          </div>

          <div className="text-xs text-neutral-700 dark:text-neutral-300 space-y-1">
            <div>
              Header wajib:{' '}
              <code className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 font-mono text-[#7A5223] dark:text-[#D7AF7C]">
                x-api-key: &lt;AI_AGENT_API_KEY&gt;
              </code>
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
              curl -H &quot;x-api-key: $AI_AGENT_API_KEY&quot; &quot;{aiEndpointUrl}&quot;
            </div>
          </div>
        </div>
      </section>

      {internalToast && (
        <div className={`toast ${internalToast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>
          {internalToast}
        </div>
      )}
    </div>
  );
}
