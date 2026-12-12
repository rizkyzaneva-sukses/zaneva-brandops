'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ExternalLink, Wrench, X } from 'lucide-react';
import { SessionUser } from '@/lib/session';
import RevisionRequestForm from './RevisionRequestForm';

interface QuickRevisionModalProps {
  open: boolean;
  onClose: () => void;
  user: SessionUser;
  currentPath: string;
}

export default function QuickRevisionModal({
  open,
  onClose,
  user,
  currentPath,
}: QuickRevisionModalProps) {
  const [submittedTitle, setSubmittedTitle] = useState<string | null>(null);

  if (!open) return null;

  function handleClose() {
    setSubmittedTitle(null);
    onClose();
  }

  return (
    <div
      data-revision-modal="true"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
      onClick={handleClose}
    >
      <div
        className="card w-full max-w-[640px] max-h-[92dvh] overflow-y-auto !p-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line sticky top-0 bg-surface z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amberOps-bg border border-amberOps/30 flex items-center justify-center text-amberOps shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-ink truncate">
                Request Revisi Cepat
              </h2>
              <p className="text-xs text-muted truncate">
                Langsung tekan Ctrl+V untuk tempel screenshot — nama pelapor terisi otomatis
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href="/request-revisi"
              onClick={handleClose}
              className="btn btn-ghost btn-sm text-xs"
              title="Buka daftar semua Request Revisi"
            >
              <span>Lihat Daftar</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleClose}
              className="btn btn-ghost btn-sm !p-1.5"
              aria-label="Tutup modal Request Revisi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5">
          {submittedTitle ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-display font-bold text-ink">
                  Request Revisi Terkirim ke Tim IT!
                </h3>
                <p className="text-sm text-muted mt-1 max-w-md mx-auto">
                  &ldquo;{submittedTitle}&rdquo; sudah masuk antrean dan notifikasi dikirim ke Tim IT (Rizky &amp; Alawi).
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSubmittedTitle(null)}
                >
                  + Kirim Request Lain
                </button>
                <Link
                  href="/request-revisi"
                  onClick={handleClose}
                  className="btn btn-primary btn-sm"
                >
                  Lihat Status di Request Revisi
                </Link>
              </div>
            </div>
          ) : (
            <RevisionRequestForm
              user={user}
              defaultPagePath={currentPath}
              enableGlobalPaste={true}
              compact={true}
              onCreated={(item) => {
                setSubmittedTitle(item.title);
                window.dispatchEvent(new CustomEvent('zaneva:revision-created', { detail: item }));
              }}
              onCancel={handleClose}
            />
          )}
        </div>
      </div>
    </div>
  );
}
