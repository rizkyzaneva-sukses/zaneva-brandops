'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useTheme } from '@/components/layout/ThemeProvider';

export default function LoginPage() {
  const router = useRouter();
  const { theme, cycleTheme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun;
  const themeLabel = theme === 'dark' ? 'Gelap' : theme === 'system' ? 'Sistem' : 'Terang';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Login gagal');
      setLoading(false);
    } else {
      router.push('/');
      router.refresh();
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink px-4 py-10 relative">
      {/* Theme switcher */}
      <button
        type="button"
        onClick={cycleTheme}
        title={`Tema: ${themeLabel}`}
        aria-label={`Ganti tema (${themeLabel})`}
        className="fixed top-4 right-4 btn btn-secondary btn-sm !px-3"
      >
        <ThemeIcon className="w-4 h-4" />
        <span className="text-xs">{themeLabel}</span>
      </button>

      <div className="w-full max-w-[420px]">
        {/* Brand Panel */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-2">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#d7af7c] to-[#bd9159] flex items-center justify-center font-display font-extrabold text-[#0b0b0b] text-xl shadow-sm">
              Z
            </div>
            <div className="text-left">
              <div className="font-display font-extrabold text-2xl tracking-tight leading-none text-ink">
                ZANEVA
              </div>
              <div className="text-[11px] font-mono font-semibold text-amberOps tracking-[0.2em] uppercase mt-1">
                BrandOps
              </div>
            </div>
          </div>
          <p className="text-sm text-muted mt-2">
            Brand Operations &amp; KPI Control System
          </p>
        </div>

        {/* Login Card */}
        <div className="card !p-7">
          <div className="mb-6">
            <h1 className="font-display text-lg font-bold text-ink">Masuk ke Akun Anda</h1>
            <p className="text-xs text-muted mt-1">Gunakan email dan password operasional yang terdaftar.</p>
          </div>

          {error && (
            <div className="rounded-lg px-3.5 py-2.5 mb-5 text-sm bg-scanBlock-bg text-scanBlock border border-scanBlock/30">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  className="input !pl-9"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@zaneva.id"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  className="input !pl-9"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button
              className="btn btn-primary w-full !py-2.5 text-sm mt-2"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Memproses...' : 'Masuk'}
            </button>
          </form>
        </div>

        {/* Security Note */}
        <div className="card mt-4 !p-4 flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-amberOps shrink-0 mt-0.5" />
          <div>
            <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-muted mb-0.5">
              Akses Internal
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Gunakan akun yang diberikan oleh Owner. Hubungi admin apabila lupa password atau membutuhkan aktivasi akun.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
