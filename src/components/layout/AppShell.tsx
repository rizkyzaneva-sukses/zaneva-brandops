'use client';

import { useState, useEffect, FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Building2,
  CalendarRange,
  CheckSquare,
  FileText,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Settings,
  Sun,
  Target,
  TrendingUp,
  Trophy,
  Tv,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { SessionUser } from '@/lib/session';
import { ROLE_LABELS, canAccess, formatDateID, getBusinessNow } from '@/lib/utils';
import { useTheme } from './ThemeProvider';
import NotificationBell from './NotificationBell';
import QuickRevisionModal from '@/components/revision/QuickRevisionModal';

type NavSection = 'UTAMA' | 'HARIAN' | 'KPI_TARGET' | 'LAPORAN' | 'SISTEM';

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  section: NavSection;
}

const SECTION_LABELS: Record<NavSection, string> = {
  UTAMA: '',
  HARIAN: 'Operasional Harian',
  KPI_TARGET: 'Target & KPI',
  LAPORAN: 'Laporan & Evaluasi',
  SISTEM: 'Sistem',
};

const SECTIONS: readonly NavSection[] = ['UTAMA', 'HARIAN', 'KPI_TARGET', 'LAPORAN', 'SISTEM'];

const NAV_ITEMS: NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['all'], section: 'UTAMA' },
  { path: '/standup', label: 'Daily Sprint', icon: Zap, roles: ['all'], section: 'HARIAN' },
  { path: '/reports', label: 'Laporan Harian', icon: FileText, roles: ['all'], section: 'HARIAN' },
  { path: '/standup-history', label: 'History Sprint', icon: History, roles: ['all'], section: 'HARIAN' },
  { path: '/annual-target', label: 'Target Tahunan', icon: Trophy, roles: ['owner', 'admin', 'brand_manager'], section: 'KPI_TARGET' },
  { path: '/kpi-target', label: 'Target KPI', icon: Target, roles: ['owner', 'admin'], section: 'KPI_TARGET' },
  { path: '/kpi-monitor', label: 'Monitor KPI', icon: TrendingUp, roles: ['owner', 'admin', 'brand_manager'], section: 'KPI_TARGET' },
  { path: '/rekap-kpi', label: 'Rekap KPI Bulanan', icon: Layers, roles: ['all'], section: 'KPI_TARGET' },
  { path: '/action-tracker', label: 'Action Tracker', icon: CheckSquare, roles: ['all'], section: 'KPI_TARGET' },
  { path: '/tv-mode', label: 'TV Mode (Live)', icon: Tv, roles: ['all'], section: 'KPI_TARGET' },
  { path: '/weekly-report', label: 'Weekly Report', icon: CalendarRange, roles: ['all'], section: 'LAPORAN' },
  { path: '/monthly-report', label: 'Monthly Report', icon: BarChart3, roles: ['owner', 'admin', 'brand_manager'], section: 'LAPORAN' },
  { path: '/portfolio', label: 'Portfolio', icon: Building2, roles: ['owner', 'admin'], section: 'LAPORAN' },
  { path: '/individual-report', label: 'Laporan Kinerja', icon: Users, roles: ['owner', 'admin', 'brand_manager'], section: 'LAPORAN' },
  { path: '/request-revisi', label: 'Request Revisi', icon: Wrench, roles: ['all'], section: 'SISTEM' },
  { path: '/guide', label: 'Panduan', icon: BookOpen, roles: ['all'], section: 'SISTEM' },
  { path: '/pengaturan', label: 'Pengaturan', icon: Settings, roles: ['owner', 'admin', 'brand_manager'], section: 'SISTEM' },
  { path: '/pengaturan-notifikasi', label: 'Notifikasi & Jadwal', icon: BellRing, roles: ['owner', 'admin'], section: 'SISTEM' },
];

const SIDEBAR_ROLE_BADGE: Record<string, string> = {
  owner: 'bg-[#d7af7c]/20 text-[#e6c495] border-[#d7af7c]/50',
  admin: 'bg-[#d7af7c]/20 text-[#e6c495] border-[#d7af7c]/50',
  brand_manager: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  admin_marketplace: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  creative: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
  public_relation: 'bg-pink-500/20 text-pink-200 border-pink-400/40',
  rnd: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
};

export default function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, cycleTheme } = useTheme();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [todayText, setTodayText] = useState('');
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  useEffect(() => {
    setTodayText(formatDateID(getBusinessNow()));
  }, []);

  const visibleNav = NAV_ITEMS.filter((item) => canAccess(user.role, item.roles));
  const currentNav = NAV_ITEMS.find((item) =>
    item.path === '/dashboard'
      ? pathname === '/' || pathname === '/dashboard'
      : pathname.startsWith(item.path)
  );
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun;
  const themeLabel = theme === 'dark' ? 'Gelap' : theme === 'system' ? 'Sistem' : 'Terang';

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwError('Konfirmasi password tidak cocok');
      return;
    }

    if (pwForm.new_password.length < 6) {
      setPwError('Password baru minimal 6 karakter');
      return;
    }

    setPwLoading(true);
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: pwForm.current_password, new_password: pwForm.new_password }),
    });

    const data = await res.json();
    setPwLoading(false);

    if (!res.ok) {
      setPwError(data.error || 'Gagal mengubah password');
    } else {
      setPwSuccess('Password berhasil diubah.');
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      setTimeout(() => {
        setShowPasswordModal(false);
        setPwSuccess('');
      }, 1800);
    }
  }

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#0A0A0A] text-white border-r border-white/10">
      {/* Brand Header (JYF Architectural Panel) */}
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-b from-[#d7af7c] to-[#bd9159] flex items-center justify-center font-display font-extrabold text-[#0b0b0b] text-sm shrink-0 shadow-sm">
            Z
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-tight truncate text-white tracking-tight">
              ZANEVA
            </div>
            <div className="text-[11px] text-[#d7af7c] font-mono tracking-wider uppercase">
              BrandOps
            </div>
          </div>
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu"
            className="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={cycleTheme}
            title={`Tema: ${themeLabel} (klik untuk ganti)`}
            aria-label={`Ganti tema (${themeLabel})`}
            className="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors shrink-0"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Brand Context Pill */}
      {user.brand_name && (
        <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span className="text-[11px] text-neutral-400 uppercase tracking-wider font-medium">Brand Aktif</span>
          <span className="text-xs font-mono font-semibold text-[#d7af7c] truncate max-w-[140px]">
            {user.brand_name}
          </span>
        </div>
      )}

      {/* Navigation Sections */}
      <nav aria-label="Menu Utama" className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {SECTIONS.map((sec) => {
          const items = visibleNav.filter((i) => i.section === sec);
          if (items.length === 0) return null;
          return (
            <div key={sec}>
              {SECTION_LABELS[sec] && (
                <div className="px-3 mb-1.5 text-[10px] font-bold tracking-widest text-neutral-400 uppercase">
                  {SECTION_LABELS[sec]}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active =
                    item.path === '/dashboard'
                      ? pathname === '/' || pathname === '/dashboard'
                      : pathname.startsWith(item.path);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.path}
                      href={item.path}
                      onClick={() => setSidebarOpen(false)}
                      className={`min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-white/15 text-white border-l-2 border-[#d7af7c] pl-2.5 font-semibold'
                          : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#d7af7c]' : 'text-neutral-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">{user.full_name}</div>
            <span
              className={`inline-block mt-1 px-2 py-0.5 text-[10px] font-mono font-semibold rounded border uppercase ${
                SIDEBAR_ROLE_BADGE[user.role] || SIDEBAR_ROLE_BADGE.owner
              }`}
            >
              {ROLE_LABELS[user.role] || user.role}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setShowPasswordModal(true);
                setPwError('');
                setPwSuccess('');
                setPwForm({ current_password: '', new_password: '', confirm_password: '' });
              }}
              title="Ganti password"
              aria-label="Ganti password"
              className="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-200 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              aria-label="Keluar"
              className="w-10 h-10 rounded-lg bg-white/10 hover:bg-red-500/40 flex items-center justify-center text-neutral-200 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-dvh no-print">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#0A0A0A] text-white px-3 py-2 flex items-center justify-between border-b border-white/10 shadow-sm no-print">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-white/10 active:bg-white/20 transition-colors"
          aria-label="Buka menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0 px-2 flex-1">
          <div className="w-7 h-7 rounded-md bg-gradient-to-b from-[#d7af7c] to-[#bd9159] flex items-center justify-center font-display font-extrabold text-[#0b0b0b] text-xs shrink-0">
            Z
          </div>
          <span className="font-display font-bold text-sm truncate text-white">ZANEVA BrandOps</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowRevisionModal(true)}
            aria-label="Request Revisi Cepat"
            title="Request Revisi Cepat (Ctrl+V Screenshot)"
            className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-[#d7af7c]/20 text-[#e6c495] border border-[#d7af7c]/40 active:bg-[#d7af7c]/30 transition-colors"
          >
            <Wrench className="w-4 h-4" />
          </button>
          <NotificationBell variant="dark-header" />
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Tema: ${themeLabel}`}
            title={`Tema: ${themeLabel}`}
            className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-white/10 active:bg-white/20 transition-colors"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-[1px] no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`lg:hidden fixed top-0 left-0 bottom-0 z-50 w-72 max-w-[85vw] transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderSidebarContent(true)}
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 min-h-dvh main-content">
        <div className="hidden lg:flex items-center justify-between gap-4 px-8 py-2.5 border-b border-line bg-surface/90 backdrop-blur-sm sticky top-0 z-30 no-print">
          <div className="flex items-center gap-2.5 text-xs min-w-0">
            <span className="font-semibold text-ink truncate">
              {currentNav?.label || 'ZANEVA BrandOps'}
            </span>
            {todayText && (
              <>
                <span className="text-muted">·</span>
                <span className="text-muted font-mono truncate">{todayText}</span>
              </>
            )}
            {user.brand_name && (
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-amberOps-bg text-amberOps border border-amberOps/25 truncate">
                {user.brand_name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowRevisionModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#7A5223]/40 dark:border-[#D7AF7C]/45 bg-[#F7F0E5] dark:bg-[#2A2216] hover:bg-[#EFE2CE] dark:hover:bg-[#3A2E1D] text-[#7A5223] dark:text-[#E6C495] transition-colors cursor-pointer"
              title="Kirim Request Revisi cepat (bisa langsung Ctrl+V screenshot)"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Request Revisi</span>
            </button>
            <Link
              href="/tv-mode"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-line bg-canvas hover:border-[#7A5223] dark:hover:border-[#D7AF7C] text-ink transition-colors"
              title="Buka Smart TV Live Scoreboard"
            >
              <Tv className="w-3.5 h-3.5 text-amberOps" />
              <span>TV Mode</span>
            </Link>
            <NotificationBell variant="surface" />
          </div>
        </div>
        <div className="px-4 py-6 sm:px-6 lg:px-8 max-w-[1320px] mx-auto safe-bottom">
          {children}
        </div>
      </main>

      {/* Quick Request Revisi Modal (Ctrl+V Screenshot dari halaman mana saja) */}
      <QuickRevisionModal
        open={showRevisionModal}
        onClose={() => setShowRevisionModal(false)}
        user={user}
        currentPath={pathname || '/dashboard'}
      />

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 no-print">
          <div className="card w-full max-w-[420px] !p-0 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amberOps" />
                <h2 className="text-base font-display font-bold">Ganti Password</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="btn btn-ghost btn-sm !p-1.5"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="p-5 space-y-4">
              {pwError && (
                <div className="rounded-lg px-3.5 py-2.5 text-sm bg-scanBlock-bg text-scanBlock border border-scanBlock/30">
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div className="rounded-lg px-3.5 py-2.5 text-sm bg-scanPass-bg text-scanPass border border-scanPass/30">
                  {pwSuccess}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
                  Password Lama *
                </label>
                <input
                  className="input"
                  type="password"
                  value={pwForm.current_password}
                  onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
                  placeholder="Masukkan password lama"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
                  Password Baru *
                </label>
                <input
                  className="input"
                  type="password"
                  value={pwForm.new_password}
                  onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
                  placeholder="Minimal 6 karakter"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wider">
                  Konfirmasi Password Baru *
                </label>
                <input
                  className="input"
                  type="password"
                  value={pwForm.confirm_password}
                  onChange={(e) => setPwForm((p) => ({ ...p, confirm_password: e.target.value }))}
                  placeholder="Ulangi password baru"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowPasswordModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={pwLoading}>
                  {pwLoading ? 'Menyimpan...' : 'Simpan Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
