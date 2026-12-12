'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import {
  DEFAULT_ZANEVA_KNOWLEDGE_BASE,
  OPENROUTER_MODEL_OPTIONS,
  type AiCopilotConfigPublic,
} from '@/lib/aiCopilotShared';

interface AiCopilotSettingsPanelProps {
  onToast?: (msg: string) => void;
}

interface TestConnectionState {
  ok: boolean;
  model?: string;
  latency_ms?: number;
  reply?: string;
  error?: string;
}

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = OPENROUTER_MODEL_OPTIONS[0]?.value || 'google/gemini-2.5-flash';

function isPresetModelId(modelId: string): boolean {
  return OPENROUTER_MODEL_OPTIONS.some((opt) => opt.value === modelId);
}

export default function AiCopilotSettingsPanel({ onToast }: AiCopilotSettingsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clearingKey, setClearingKey] = useState(false);
  const [testing, setTesting] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [lastPresetModel, setLastPresetModel] = useState(DEFAULT_MODEL);
  const [customModelInput, setCustomModelInput] = useState('');
  const [knowledgeBase, setKnowledgeBase] = useState(DEFAULT_ZANEVA_KNOWLEDGE_BASE);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeySource, setApiKeySource] = useState<'db' | 'env' | 'none'>('none');
  const [apiKeyPreview, setApiKeyPreview] = useState('');
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState('');

  const [testResult, setTestResult] = useState<TestConnectionState | null>(null);
  const [internalToast, setInternalToast] = useState('');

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

  const applyConfigState = useCallback((cfg: Partial<AiCopilotConfigPublic>) => {
    const nextModel = String(cfg.model || '').trim() || DEFAULT_MODEL;
    setEnabled(typeof cfg.enabled === 'boolean' ? cfg.enabled : true);
    setBaseUrl(String(cfg.base_url || '').trim() || DEFAULT_BASE_URL);
    setModel(nextModel);

    if (isPresetModelId(nextModel)) {
      setLastPresetModel(nextModel);
      setCustomModelInput('');
    } else {
      setCustomModelInput(nextModel);
    }

    setKnowledgeBase(
      typeof cfg.knowledge_base === 'string' && cfg.knowledge_base.trim().length > 0
        ? cfg.knowledge_base
        : DEFAULT_ZANEVA_KNOWLEDGE_BASE
    );
    setHasApiKey(Boolean(cfg.has_api_key));
    setApiKeySource(cfg.api_key_source === 'db' || cfg.api_key_source === 'env' ? cfg.api_key_source : 'none');
    setApiKeyPreview(String(cfg.api_key_preview || ''));
    setUpdatedBy(typeof cfg.updated_by === 'string' ? cfg.updated_by : null);
    setUpdatedAt(typeof cfg.updated_at === 'string' ? cfg.updated_at : '');
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai-copilot/config');
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const cfg = (data?.config ?? data) as Partial<AiCopilotConfigPublic>;
        applyConfigState(cfg);
      } else {
        notify(`❌ ${data?.error || 'Gagal memuat pengaturan AI Co-Pilot'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat memuat pengaturan AI Co-Pilot');
    } finally {
      setLoading(false);
    }
  }, [applyConfigState, notify]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const modelOptions: SearchableOption[] = useMemo(() => {
    const presets: SearchableOption[] = OPENROUTER_MODEL_OPTIONS.map((opt) => ({
      value: opt.value,
      label: opt.label,
      subtitle: `${opt.subtitle} · ${opt.value}`,
      badge: opt.badge,
    }));

    const customTrimmed = customModelInput.trim();
    const activeTrimmed = model.trim();
    const extraCustom =
      customTrimmed && !isPresetModelId(customTrimmed)
        ? customTrimmed
        : activeTrimmed && !isPresetModelId(activeTrimmed)
          ? activeTrimmed
          : '';

    if (extraCustom) {
      presets.push({
        value: extraCustom,
        label: `${extraCustom} (Custom Model)`,
        subtitle: 'Model OpenRouter kustom di luar daftar preset',
        badge: 'Custom',
      });
    }

    return presets;
  }, [customModelInput, model]);

  function handleSelectModel(nextValue: string) {
    if (!nextValue) return;
    setModel(nextValue);
    if (isPresetModelId(nextValue)) {
      setLastPresetModel(nextValue);
      setCustomModelInput('');
    } else {
      setCustomModelInput(nextValue);
    }
    setTestResult(null);
  }

  function handleCustomModelChange(rawValue: string) {
    setCustomModelInput(rawValue);
    const trimmed = rawValue.trim();
    if (trimmed) {
      setModel(trimmed);
    } else if (!isPresetModelId(model)) {
      setModel(lastPresetModel || DEFAULT_MODEL);
    }
    setTestResult(null);
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = {
        test_connection: true,
        base_url: baseUrl.trim() || DEFAULT_BASE_URL,
        model: model.trim() || DEFAULT_MODEL,
      };
      if (apiKeyInput.trim()) {
        payload.api_key = apiKeyInput.trim();
      }

      const res = await fetch('/api/ai-copilot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data?.ok) {
        setTestResult({
          ok: true,
          model: data.model || model,
          latency_ms: typeof data.latency_ms === 'number' ? data.latency_ms : 0,
          reply: String(data.reply || 'OK'),
        });
      } else {
        setTestResult({
          ok: false,
          error: String(data?.error || `Gagal terhubung ke AI (HTTP ${res.status})`),
        });
      }
    } catch {
      setTestResult({
        ok: false,
        error: 'Koneksi jaringan gagal saat menghubungi server AI Co-Pilot.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        enabled,
        base_url: baseUrl.trim() || DEFAULT_BASE_URL,
        model: model.trim() || DEFAULT_MODEL,
        knowledge_base: knowledgeBase,
      };
      if (apiKeyInput.trim()) {
        payload.api_key = apiKeyInput.trim();
      }

      const res = await fetch('/api/ai-copilot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        const cfg = (data?.config ?? data) as Partial<AiCopilotConfigPublic>;
        applyConfigState(cfg);
        setApiKeyInput('');
        notify('✅ Pengaturan AI Co-Pilot berhasil disimpan');
      } else {
        notify(`❌ ${data?.error || 'Gagal menyimpan pengaturan AI Co-Pilot'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat menyimpan pengaturan AI Co-Pilot');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearSavedKey() {
    setClearingKey(true);
    try {
      const res = await fetch('/api/ai-copilot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clear_api_key: true,
          enabled,
          base_url: baseUrl.trim() || DEFAULT_BASE_URL,
          model: model.trim() || DEFAULT_MODEL,
          knowledge_base: knowledgeBase,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const cfg = (data?.config ?? data) as Partial<AiCopilotConfigPublic>;
        applyConfigState(cfg);
        setApiKeyInput('');
        setTestResult(null);
        notify('✅ API Key tersimpan di database telah dihapus');
      } else {
        notify(`❌ ${data?.error || 'Gagal menghapus API Key tersimpan'}`);
      }
    } catch {
      notify('❌ Koneksi bermasalah saat menghapus API Key');
    } finally {
      setClearingKey(false);
    }
  }

  function handleResetKnowledgeBase() {
    setKnowledgeBase(DEFAULT_ZANEVA_KNOWLEDGE_BASE);
    notify('ℹ️ Playbook dikembalikan ke default ZANEVA (klik Simpan Pengaturan AI untuk menerapkan)');
  }

  if (loading) {
    return (
      <div className="rounded-2xl p-10 text-center text-sm bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
        Memuat pengaturan AI Co-Pilot...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Global Enable Toggle */}
      <section className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#D7AF7C]/15 dark:text-[#D7AF7C] dark:border-[#D7AF7C]/35 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-neutral-900 dark:text-neutral-100">
                AI Co-Pilot untuk Presentasi WRM &amp; MRM
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
                Asisten analisa &ldquo;Second Opinion&rdquo; berbasis OpenRouter untuk meninjau Scorecard, tren 4 periode, dan Daily Activity saat rapat berlangsung.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Aktifkan AI Co-Pilot di Presentasi WRM & MRM"
            onClick={() => setEnabled((prev) => !prev)}
            className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
              enabled
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-700'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                enabled ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-neutral-400 dark:bg-neutral-500'
              }`}
            />
            <span>{enabled ? 'Aktif di Presentasi WRM & MRM' : 'Nonaktif'}</span>
          </button>
        </div>

        {/* Human-First Principle & Cost Efficiency Callout */}
        <div className="rounded-xl p-4 bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-100 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#7A5223] dark:text-[#D7AF7C]">
            <Info className="w-4 h-4 shrink-0" />
            Prinsip Human-First &amp; Estimasi Hemat Biaya OpenRouter
          </div>
          <ul className="text-xs sm:text-[13px] leading-relaxed space-y-1.5 text-neutral-800 dark:text-neutral-200 list-disc pl-5">
            <li>
              <strong>Human-First Principle:</strong> AI Co-Pilot di deck presentasi WRM &amp; MRM{' '}
              <strong>terkunci otomatis</strong> sampai tim/BM mengisi{' '}
              <strong>Root Cause</strong> (<code>#Analisis</code> / <code>#Dugaan</code> di WRM, atau Analisis Bulanan di MRM) dan minimal{' '}
              <strong>1 Usulan Action Plan</strong> terlebih dahulu. AI bertugas memberi sudut pandang kedua &amp; mendeteksi blind spot, bukan menggantikan analisis tim.
            </li>
            <li>
              <strong>Sangat Hemat Biaya:</strong> Dengan OpenRouter &amp; model{' '}
              <code className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/40 border border-amber-300/60 dark:border-amber-700/50 font-mono text-[11px] text-[#7A5223] dark:text-[#D7AF7C]">
                google/gemini-2.5-flash
              </code>{' '}
              (~$0.10–$0.30 / 1M token ≈ <strong>Rp 5–15 per analisa WRM</strong>), satu bulan rapat seluruh brand tetap sangat ringan biayanya.
            </li>
          </ul>
        </div>
      </section>

      {/* OpenRouter Credentials & Model Selection */}
      <section className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 space-y-5">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-[#7A5223] dark:text-[#D7AF7C]" />
          <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
            Kredensial OpenRouter &amp; Pemilihan Model
          </h3>
        </div>

        {/* OpenRouter API Key */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="openrouter-api-key"
              className="text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
            >
              OpenRouter API Key
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {apiKeySource === 'db' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                  Dari Database ({apiKeyPreview || 'sk-or-•••'})
                </span>
              ) : apiKeySource === 'env' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-600 dark:bg-sky-400" />
                  Dari .env Server{apiKeyPreview ? ` (${apiKeyPreview})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
                  Belum Diatur
                </span>
              )}

              {apiKeySource === 'db' && (
                <button
                  type="button"
                  onClick={handleClearSavedKey}
                  disabled={clearingKey || saving}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-300 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 dark:hover:bg-rose-950/70 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  {clearingKey ? 'Menghapus...' : 'Hapus Key Tersimpan'}
                </button>
              )}
            </div>
          </div>

          <div className="relative flex items-center">
            <input
              id="openrouter-api-key"
              type={showApiKey ? 'text' : 'password'}
              autoComplete="new-password"
              value={apiKeyInput}
              onChange={(e) => {
                setApiKeyInput(e.target.value);
                setTestResult(null);
              }}
              placeholder={
                hasApiKey
                  ? 'Biarkan kosong untuk tetap memakai key yang sudah terpasang, atau tempel key baru...'
                  : 'Tempel OpenRouter API Key (contoh: sk-or-v1-...)'
              }
              className="w-full rounded-lg pl-3.5 pr-11 py-2.5 text-sm font-mono bg-white dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
              title={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
              className="absolute right-2.5 p-1.5 rounded-md text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-neutral-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
            Key disimpan terproteksi di server. Kosongkan kolom ini jika hanya ingin mengubah model atau Knowledge Base tanpa mengganti API key.
          </p>
        </div>

        {/* Model Selection (SearchableSelect + Custom Model Override) & Base URL */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-3">
            <SearchableSelect
              label="Model AI (OpenRouter)"
              options={modelOptions}
              value={model}
              onChange={handleSelectModel}
              placeholder="Pilih model AI..."
              searchPlaceholder="Cari model OpenRouter..."
            />

            <div>
              <label
                htmlFor="custom-model-id"
                className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1"
              >
                Custom Model ID (Opsional / Override)
              </label>
              <div className="relative flex items-center">
                <input
                  id="custom-model-id"
                  type="text"
                  value={customModelInput}
                  onChange={(e) => handleCustomModelChange(e.target.value)}
                  placeholder="Ketik ID model lain di luar preset (mis. openai/gpt-4.1-mini)"
                  className="w-full rounded-lg pl-3 pr-9 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]"
                />
                {customModelInput && (
                  <button
                    type="button"
                    onClick={() => handleCustomModelChange('')}
                    aria-label="Hapus custom model"
                    title="Kembali ke pilihan preset"
                    className="absolute right-2 p-1 rounded text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-1">
                Model aktif saat ini:{' '}
                <code className="font-mono font-semibold text-[#7A5223] dark:text-[#D7AF7C]">{model}</code>
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="openrouter-base-url"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
            >
              Base URL API
            </label>
            <input
              id="openrouter-base-url"
              type="url"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestResult(null);
              }}
              placeholder={DEFAULT_BASE_URL}
              className="w-full min-h-[42px] rounded-lg px-3 py-2 text-sm font-mono bg-white dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]"
            />
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-1.5">
              Default OpenRouter: <code className="font-mono">https://openrouter.ai/api/v1</code>. Mendukung endpoint OpenAI-compatible lainnya.
            </p>
          </div>
        </div>
      </section>

      {/* Knowledge Base / Playbook ZANEVA */}
      <section className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-[#7A5223] dark:text-[#D7AF7C] mt-1 shrink-0" />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
                Knowledge Base / Playbook ZANEVA
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Aturan bisnis, struktur 3-Layer KPI, dan instruksi gaya bahasa eksekutif yang selalu dibaca AI sebelum memberi analisa.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetKnowledgeBase}
            className="btn btn-secondary btn-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset ke Default ZANEVA
          </button>
        </div>

        <textarea
          aria-label="Knowledge Base / Playbook ZANEVA"
          rows={11}
          value={knowledgeBase}
          onChange={(e) => setKnowledgeBase(e.target.value)}
          placeholder="Tulis aturan bisnis, batas KPI sehat, dan panduan diagnosa ZANEVA..."
          className="w-full rounded-xl p-3.5 text-xs sm:text-[13px] leading-relaxed font-mono bg-neutral-50 dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]"
        />
      </section>

      {/* Footer Actions & Inline Test Result */}
      <section className="rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-neutral-600 dark:text-neutral-400">
            {updatedAt ? (
              <span>
                Terakhir diperbarui{' '}
                {updatedBy ? (
                  <>
                    oleh <strong className="text-neutral-800 dark:text-neutral-200">{updatedBy}</strong>{' '}
                  </>
                ) : null}
                pada{' '}
                {new Date(updatedAt).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            ) : (
              <span>Konfigurasi default aktif (belum disimpan ke database).</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="btn btn-secondary"
            >
              <Wifi className="w-4 h-4" />
              {testing ? 'Mengetes Koneksi...' : 'Tes Koneksi AI'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || testing}
              className="btn btn-primary"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan AI'}
            </button>
          </div>
        </div>

        {testResult && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs sm:text-sm flex items-start gap-2.5 border ${
              testResult.ok
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700'
                : 'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-700'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-300" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-300" />
            )}
            <div className="min-w-0 flex-1">
              {testResult.ok ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">
                    ✅ Berhasil ({testResult.latency_ms ?? 0}ms) — &ldquo;{testResult.reply}&rdquo;
                  </span>
                  {testResult.model && (
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 font-mono text-[11px]">
                      {testResult.model}
                    </span>
                  )}
                </div>
              ) : (
                <span className="font-medium">❌ {testResult.error}</span>
              )}
            </div>
          </div>
        )}
      </section>

      {internalToast && (
        <div className={`toast ${internalToast.startsWith('❌') ? 'toast-error' : 'toast-success'}`}>
          {internalToast}
        </div>
      )}
    </div>
  );
}
