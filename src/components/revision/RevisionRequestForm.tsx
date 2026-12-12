'use client';

import { useCallback, useEffect, useRef, useState, FormEvent, ClipboardEvent, DragEvent } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Send,
  Trash2,
  UserCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import { SessionUser } from '@/lib/session';
import { ROLE_LABELS, cn } from '@/lib/utils';
import {
  APP_PAGE_OPTIONS,
  RevisionPriorityValue,
  RevisionRequestItem,
  RevisionScreenshot,
} from '@/lib/revisionRequests';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

const MAX_SCREENSHOTS = 5;
const COMPRESS_THRESHOLD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  if (file.size <= COMPRESS_THRESHOLD_BYTES) return file;

  return new Promise<File>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxWidth = 1920;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = (file.name || 'screenshot').replace(/\.[^.]+$/, '');
            resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.84
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function extractImageFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const files: File[] = [];
  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  if (files.length === 0 && clipboardData.files) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const f = clipboardData.files[i];
      if (f.type.startsWith('image/')) files.push(f);
    }
  }
  return files;
}

export interface RevisionRequestFormProps {
  user: Pick<SessionUser, 'id' | 'full_name' | 'role' | 'brand_name'>;
  defaultPagePath?: string;
  enableGlobalPaste?: boolean;
  compact?: boolean;
  onCreated?: (item: RevisionRequestItem) => void;
  onCancel?: () => void;
}

export default function RevisionRequestForm({
  user,
  defaultPagePath,
  enableGlobalPaste = true,
  compact = false,
  onCreated,
  onCancel,
}: RevisionRequestFormProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pagePath, setPagePath] = useState(() => {
    if (!defaultPagePath) return '/dashboard';
    const matched = APP_PAGE_OPTIONS.find(
      (opt) => opt.value === defaultPagePath || (opt.value !== '/request-revisi' && defaultPagePath.startsWith(opt.value))
    );
    return matched ? matched.value : defaultPagePath;
  });
  const [priority, setPriority] = useState<RevisionPriorityValue>('normal');
  const [screenshots, setScreenshots] = useState<RevisionScreenshot[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pasteNotice, setPasteNotice] = useState('');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const screenshotsRef = useRef<RevisionScreenshot[]>([]);
  screenshotsRef.current = screenshots;

  useEffect(() => {
    if (defaultPagePath) {
      const matched = APP_PAGE_OPTIONS.find(
        (opt) => opt.value === defaultPagePath || (opt.value !== '/request-revisi' && defaultPagePath.startsWith(opt.value))
      );
      setPagePath(matched ? matched.value : defaultPagePath);
    }
  }, [defaultPagePath]);

  const uploadImageFiles = useCallback(async (rawFiles: File[], sourceLabel?: string) => {
    const imageFiles = rawFiles.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const remaining = MAX_SCREENSHOTS - screenshotsRef.current.length;
    if (remaining <= 0) {
      setError(`Maksimal ${MAX_SCREENSHOTS} screenshot per request.`);
      return;
    }

    const toUpload = imageFiles.slice(0, remaining);
    setError('');
    setUploadingCount((c) => c + toUpload.length);

    let successCount = 0;
    for (const rawFile of toUpload) {
      try {
        const prepared = await compressImageIfNeeded(rawFile);
        const stampedName =
          prepared.name && prepared.name !== 'image.png'
            ? prepared.name
            : `screenshot-${Date.now()}.png`;
        const fd = new FormData();
        fd.append('file', prepared, stampedName);

        const res = await fetch('/api/uploads', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Gagal mengunggah screenshot.');
        } else {
          successCount += 1;
          setScreenshots((prev) => [
            ...prev,
            {
              id: data.id,
              url: data.url,
              filename: data.filename || stampedName,
            },
          ]);
        }
      } catch {
        setError('Koneksi bermasalah saat mengunggah screenshot.');
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }

    if (successCount > 0 && sourceLabel) {
      setPasteNotice(`${successCount} screenshot berhasil ${sourceLabel}`);
      setTimeout(() => setPasteNotice(''), 2800);
    }
  }, []);

  // Global Ctrl+V listener agar operator bisa langsung paste screenshot dari mana saja saat form/modal aktif
  useEffect(() => {
    if (!enableGlobalPaste) return;
    function handleWindowPaste(e: globalThis.ClipboardEvent) {
      // Jika modal Request Revisi sedang terbuka, biarkan form di dalam modal saja yang menangani paste
      const modalOpen = Boolean(document.querySelector('[data-revision-modal="true"]'));
      const insideModal = Boolean(formRef.current?.closest('[data-revision-modal="true"]'));
      if (modalOpen && !insideModal) return;

      const files = extractImageFilesFromClipboard(e.clipboardData);
      if (files.length === 0) return; // Biarkan paste teks berjalan normal
      e.preventDefault();
      void uploadImageFiles(files, 'ditempel lewat Ctrl+V');
    }
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [enableGlobalPaste, uploadImageFiles]);

  function handleLocalPaste(e: ClipboardEvent<HTMLElement>) {
    if (enableGlobalPaste) return; // Sudah ditangani window listener (hindari dobel upload)
    const files = extractImageFilesFromClipboard(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    void uploadImageFiles(files, 'ditempel lewat Ctrl+V');
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    void uploadImageFiles(files, 'diunggah');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (uploadingCount > 0) {
      setError('Tunggu sebentar, screenshot masih diunggah...');
      return;
    }

    if (!title.trim() && !description.trim() && screenshots.length === 0) {
      setError('Tulis keluhan / revisi singkat atau tempel minimal 1 screenshot.');
      titleInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/revision-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          page_path: pagePath,
          priority,
          screenshots,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim request revisi.');
        setSubmitting(false);
        return;
      }

      setTitle('');
      setDescription('');
      setPriority('normal');
      setScreenshots([]);
      setSubmitting(false);
      onCreated?.(data.request as RevisionRequestItem);
    } catch {
      setError('Terjadi kesalahan jaringan. Coba klik kirim lagi.');
      setSubmitting(false);
    }
  }

  const pageSelectOptions = APP_PAGE_OPTIONS.some((o) => o.value === pagePath)
    ? APP_PAGE_OPTIONS
    : [{ value: pagePath, label: pagePath }, ...APP_PAGE_OPTIONS];

  return (
    <>
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        onPaste={handleLocalPaste}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitting && uploadingCount === 0) {
            e.preventDefault();
            void handleSubmit(e as unknown as FormEvent);
          }
        }}
        className={cn('space-y-4', compact ? 'text-sm' : '')}
      >
        {/* Auto-filled Pelapor Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-line bg-canvas/80 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2 min-w-0">
            <UserCheck className="w-4 h-4 text-amberOps shrink-0" />
            <span className="text-xs text-muted">Pelapor (otomatis):</span>
            <span className="text-xs font-bold text-ink truncate">{user.full_name}</span>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold border border-line bg-surface text-muted uppercase">
              {ROLE_LABELS[user.role] || user.role}
            </span>
            {user.brand_name && (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amberOps-bg text-amberOps border border-amberOps/30">
                {user.brand_name}
              </span>
            )}
          </div>
          <span className="text-[11px] font-mono text-muted">
            Tip: <kbd className="px-1.5 py-0.5 rounded border border-line bg-surface text-ink font-semibold">Ctrl+V</kbd> langsung tempel screenshot
          </span>
        </div>

        {error && (
          <div className="rounded-lg px-3.5 py-2.5 text-sm bg-scanBlock-bg text-scanBlock border border-scanBlock/30">
            {error}
          </div>
        )}

        {/* Judul / Keluhan */}
        <div>
          <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
            Apa yang perlu direvisi / diperbaiki? *
          </label>
          <input
            ref={titleInputRef}
            type="text"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Angka omzet di WRM tidak muncul saat klik simpan"
            maxLength={200}
            autoFocus={compact}
          />
        </div>

        {/* Paste Screenshot Dropzone */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
              Screenshot / Foto Masalah ({screenshots.length}/{MAX_SCREENSHOTS})
            </label>
            {pasteNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {pasteNotice}
              </span>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              'rounded-xl border-2 border-dashed px-4 py-4 transition-colors cursor-pointer text-center',
              dragOver
                ? 'border-[#7A5223] dark:border-[#D7AF7C] bg-amberOps-bg/60'
                : 'border-line hover:border-[#7A5223]/70 dark:hover:border-[#D7AF7C]/70 bg-canvas/50 dark:bg-white/[0.02]'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                void uploadImageFiles(files, 'diunggah');
                e.target.value = '';
              }}
            />

            {uploadingCount > 0 ? (
              <div className="flex items-center justify-center gap-2 py-2 text-sm font-medium text-amberOps">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Mengunggah {uploadingCount} screenshot...</span>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 text-xs">
                <div className="w-9 h-9 rounded-lg bg-amberOps-bg border border-amberOps/30 flex items-center justify-center text-amberOps shrink-0">
                  <ClipboardPaste className="w-4 h-4" />
                </div>
                <div className="text-center sm:text-left">
                  <div className="font-semibold text-ink">
                    Screenshot pakai <span className="font-mono text-amberOps">Win+Shift+S</span> /{' '}
                    <span className="font-mono text-amberOps">Ctrl+C</span>, lalu langsung tekan{' '}
                    <span className="font-mono text-amberOps">Ctrl+V</span> di sini
                  </div>
                  <div className="text-muted mt-0.5 flex items-center justify-center sm:justify-start gap-1">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Atau klik / tarik file gambar ke kotak ini (otomatis dikompres)</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {screenshots.length > 0 && (
            <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {screenshots.map((shot) => (
                <div
                  key={shot.id}
                  className="group relative rounded-lg overflow-hidden border border-line bg-canvas aspect-video"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shot.url}
                    alt={shot.filename}
                    className="w-full h-full object-cover cursor-zoom-in"
                    onClick={() => setPreviewUrl(shot.url)}
                  />
                  <button
                    type="button"
                    onClick={() => setPreviewUrl(shot.url)}
                    className="absolute bottom-1.5 left-1.5 w-6 h-6 rounded-md bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Perbesar screenshot"
                    aria-label="Perbesar screenshot"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreenshots((prev) => prev.filter((s) => s.id !== shot.id))}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow"
                    title="Hapus screenshot"
                    aria-label="Hapus screenshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Menu & Prioritas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <SearchableSelect
              label="Menu / Halaman Terkait"
              options={pageSelectOptions}
              value={pagePath}
              onChange={setPagePath}
              placeholder="Pilih halaman..."
              searchPlaceholder="Cari nama menu..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
              Tingkat Prioritas
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: 'normal', label: 'Normal' },
                  { value: 'urgent', label: 'Mendesak' },
                  { value: 'low', label: 'Ringan' },
                ] as const
              ).map((opt) => {
                const active = priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPriority(opt.value)}
                    className={cn(
                      'min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                      active
                        ? opt.value === 'urgent'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-[#7A5223] text-white border-[#7A5223] dark:bg-[#D7AF7C] dark:text-[#0B0B0B] dark:border-[#D7AF7C]'
                        : 'bg-surface text-muted border-line hover:text-ink'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Detail Tambahan */}
        <div>
          <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
            Detail Tambahan (Opsional — bisa Ctrl+V teks juga)
          </label>
          <textarea
            className="input min-h-[72px] resize-y"
            rows={compact ? 2 : 3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Boleh tulis langkah kejadiannya atau ekspektasi yang diinginkan..."
          />
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-muted">
            Shortcut kirim cepat: <kbd className="px-1 py-0.5 rounded border border-line bg-surface font-mono">Ctrl+Enter</kbd>
          </span>
          <div className="flex items-center gap-2">
            {onCancel && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
                Batal
              </button>
            )}
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={submitting || uploadingCount > 0}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Mengirim...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Kirim Request Revisi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Lightbox Preview */}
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
            alt="Preview screenshot"
            className="max-w-[95vw] max-h-[90vh] rounded-xl border border-white/20 shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
