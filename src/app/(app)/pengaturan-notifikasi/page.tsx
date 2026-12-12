'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import NotificationSchedulePanel from '@/components/settings/NotificationSchedulePanel';

interface AuthUser {
  id: string;
  role: string;
  full_name: string;
  brand_id: string | null;
}

export default function PengaturanNotifikasiPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => setUser(d?.user || null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="card py-14 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Memuat halaman pengaturan notifikasi...
      </div>
    );
  }

  const canAccess = Boolean(user && ['owner', 'admin'].includes(user.role));

  if (!canAccess) {
    return (
      <div className="max-w-xl mx-auto mt-10 card space-y-4 text-center">
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
          Akses Terbatas
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Hanya <strong>Owner</strong> dan <strong>Admin</strong> yang dapat mengelola jadwal notifikasi otomatis, pengingat Telegram, serta integrasi AI Agent.
        </p>
        <div className="pt-2">
          <Link href="/dashboard" className="btn btn-primary btn-sm">
            ← Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Pengaturan Notifikasi &amp; Jadwal
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            Atur colekan Morning Brief, Alarm Hari ke-4, jadwal WRM &amp; Reminder H-1 per brand, dan Weekly Executive PDF ke CEO.
          </p>
        </div>
        <Link href="/pengaturan" className="btn btn-secondary btn-sm">
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Pengaturan
        </Link>
      </div>

      <NotificationSchedulePanel />
    </div>
  );
}
