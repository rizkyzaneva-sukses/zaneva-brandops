'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Sun,
  TrendingUp,
  Tv,
} from 'lucide-react';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import { useTheme } from '@/components/layout/ThemeProvider';
import {
  cn,
  evaluateMetricScore,
  formatMetricValue,
  isPrimaryGmvKpi,
  parseNum,
  resolveMetricCategory,
  resolveScoringDirection,
  resolveUnitType,
  type MetricCategoryType,
  type ScoringDirectionType,
  type UnitTypeValue,
} from '@/lib/utils';

type AndonLevel = 'GREEN' | 'YELLOW' | 'RED';

interface NormalizedTvKpi {
  kpi_item_id: string;
  kpi_name: string;
  unitType: UnitTypeValue;
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
  target_value: number;
  actual_value: number | null;
  pct: number | null;
  score: number | null;
  score_kind: 'info_only' | 'no_target' | 'no_data' | 'scored';
  status_label: string;
  andon: AndonLevel | 'NEUTRAL';
}

interface NormalizedTvBrand {
  brand_id: string;
  brand_name: string;
  andon: AndonLevel;
  overall_score: number | null;
  gmv_actual: number;
  gmv_target: number;
  gmv_pct: number;
  gmv_actual_fmt: string;
  gmv_target_fmt: string;
  open_actions: number;
  carry_over_count: number;
  red_kpi_count: number;
  weekly_status: string;
  kpis: NormalizedTvKpi[];
}

interface NormalizedTvData {
  week_label: string;
  generated_at_wib: string;
  group: {
    total_gmv_actual: number;
    total_gmv_target: number;
    gmv_pct: number;
    overall_score: number | null;
    open_actions: number;
    carry_over_actions: number;
    green_count: number;
    yellow_count: number;
    red_count: number;
  };
  brands: NormalizedTvBrand[];
}

const SLIDE_DURATION_MS = 25_000;
const REFRESH_INTERVAL_MS = 60_000;
const BRAND_ORDER = ['ZANEVA', 'BE.SYARI', 'OBERBE', 'MUSWIM'];

function normalizeAndon(raw: unknown, fallbackScore?: number | null): AndonLevel {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'GREEN' || s === 'HIJAU' || s === 'ON_TRACK' || s === 'ACHIEVED') return 'GREEN';
  if (s === 'YELLOW' || s === 'KUNING' || s === 'AT_RISK' || s === 'WASPADA') return 'YELLOW';
  if (s === 'RED' || s === 'MERAH' || s === 'BEHIND' || s === 'PERLU_AKSI') return 'RED';
  if (fallbackScore !== null && fallbackScore !== undefined) {
    if (fallbackScore >= 80) return 'GREEN';
    if (fallbackScore >= 60) return 'YELLOW';
    return 'RED';
  }
  return 'YELLOW';
}

function getAndonStyle(andon: AndonLevel) {
  switch (andon) {
    case 'GREEN':
      return {
        shortLabel: 'HIJAU',
        signalLabel: 'ON TRACK - HIJAU',
        dot: 'bg-emerald-600 dark:bg-emerald-400',
        bar: 'bg-emerald-600 dark:bg-emerald-400',
        badge:
          'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-700/60',
        accentText: 'text-emerald-700 dark:text-emerald-400',
        border: 'border-emerald-300/80 dark:border-emerald-800/70',
      };
    case 'YELLOW':
      return {
        shortLabel: 'KUNING',
        signalLabel: 'WASPADA - KUNING',
        dot: 'bg-amber-500 dark:bg-amber-400',
        bar: 'bg-amber-500 dark:bg-amber-400',
        badge:
          'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:border-amber-700/60',
        accentText: 'text-amber-700 dark:text-amber-400',
        border: 'border-amber-300/80 dark:border-amber-800/70',
      };
    case 'RED':
      return {
        shortLabel: 'MERAH',
        signalLabel: 'PERLU AKSI - MERAH',
        dot: 'bg-red-600 dark:bg-red-400',
        bar: 'bg-red-600 dark:bg-red-400',
        badge:
          'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/75 dark:text-red-300 dark:border-red-700/60',
        accentText: 'text-red-700 dark:text-red-400',
        border: 'border-red-300/80 dark:border-red-800/70',
      };
  }
}

function formatWibClock(date: Date): string {
  const datePart = date.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart} WIB`;
}

function normalizeTvPayload(raw: unknown): NormalizedTvData {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawBrandsCandidate =
    (Array.isArray(root.brands) ? root.brands : null) ||
    (Array.isArray(root.brand_slides) ? root.brand_slides : null) ||
    (Array.isArray(root.brand_summaries) ? root.brand_summaries : null) ||
    [];

  const brands: NormalizedTvBrand[] = rawBrandsCandidate.map((entry, bIdx) => {
    const b = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const rawKpis =
      (Array.isArray(b.kpis) ? b.kpis : null) ||
      (Array.isArray(b.top_kpis) ? b.top_kpis : null) ||
      (Array.isArray(b.kpi_utama) ? b.kpi_utama : null) ||
      [];

    const normalizedKpis: NormalizedTvKpi[] = rawKpis
      .map((kEntry, kIdx) => {
        const k = (kEntry && typeof kEntry === 'object' ? kEntry : {}) as Record<string, unknown>;
        const kpiName = String(k.kpi_name || k.name || `KPI ${kIdx + 1}`);
        const metricCategory = resolveMetricCategory(
          typeof k.metricCategory === 'string' ? k.metricCategory : null,
          kpiName
        );
        const higherIsBetter = k.higher_is_better !== false && k.scoringDirection !== 'LOWER_IS_BETTER';
        const scoringDirection = resolveScoringDirection(
          typeof k.scoringDirection === 'string' ? k.scoringDirection : null,
          higherIsBetter,
          metricCategory
        );
        const unitType = resolveUnitType(
          typeof k.unit === 'string' ? k.unit : null,
          typeof k.unitType === 'string' ? k.unitType : null,
          kpiName
        );
        const targetVal = parseNum(k.target_value ?? k.target);
        const rawActual = k.actual_value ?? k.actual;
        const actualVal =
          rawActual === null || rawActual === undefined || rawActual === '' ? null : parseNum(rawActual);

        const ev = evaluateMetricScore({
          actual: actualVal,
          target: targetVal,
          metricCategory,
          scoringDirection,
        });

        let kpiAndon: AndonLevel | 'NEUTRAL' = 'NEUTRAL';
        if (ev.kind === 'scored') {
          if (k.andon) {
            kpiAndon = normalizeAndon(k.andon, ev.score);
          } else if (scoringDirection === 'LOWER_IS_BETTER') {
            kpiAndon = (actualVal ?? 0) <= targetVal ? 'GREEN' : (ev.score ?? 0) >= 60 ? 'YELLOW' : 'RED';
          } else {
            const sc = ev.score ?? 0;
            kpiAndon = sc >= 80 ? 'GREEN' : sc >= 60 ? 'YELLOW' : 'RED';
          }
        }

        return {
          kpi_item_id: String(k.kpi_item_id || k.id || `${bIdx}_${kIdx}`),
          kpi_name: kpiName,
          unitType,
          metricCategory,
          scoringDirection,
          target_value: targetVal,
          actual_value: actualVal,
          pct: ev.pct,
          score: ev.score,
          score_kind: ev.kind,
          status_label: typeof k.status_label === 'string' && k.status_label ? k.status_label : ev.label,
          andon: kpiAndon,
        };
      })
      .filter((k) => k.metricCategory === 'KPI_UTAMA')
      .sort((a, b) => {
        const aGmv = isPrimaryGmvKpi({ kpi_name: a.kpi_name, unitType: a.unitType }) ? 0 : 1;
        const bGmv = isPrimaryGmvKpi({ kpi_name: b.kpi_name, unitType: b.unitType }) ? 0 : 1;
        if (aGmv !== bGmv) return aGmv - bGmv;
        const aScored = a.target_value > 0 ? 0 : 1;
        const bScored = b.target_value > 0 ? 0 : 1;
        return aScored - bScored;
      })
      .slice(0, 6);

    const gmvKpi =
      normalizedKpis.find((k) => isPrimaryGmvKpi({ kpi_name: k.kpi_name, unitType: k.unitType })) ||
      normalizedKpis.find((k) => k.unitType === 'CURRENCY') ||
      null;

    const gmvActual = parseNum(b.gmv_actual ?? gmvKpi?.actual_value ?? 0);
    const gmvTarget = parseNum(b.gmv_target ?? gmvKpi?.target_value ?? 0);
    const gmvPct =
      b.gmv_pct !== undefined && b.gmv_pct !== null
        ? Math.round(parseNum(b.gmv_pct))
        : gmvTarget > 0
          ? Math.round((gmvActual / gmvTarget) * 100)
          : 0;

    const scoredKpis = normalizedKpis.filter((k) => k.score_kind === 'scored' && k.score !== null);
    const computedScore =
      scoredKpis.length > 0
        ? Math.round(scoredKpis.reduce((sum, k) => sum + (k.score ?? 0), 0) / scoredKpis.length)
        : null;
    const overallScore =
      b.overall_score !== undefined && b.overall_score !== null ? Math.round(parseNum(b.overall_score)) : computedScore;

    const redCount =
      b.red_kpi_count !== undefined && b.red_kpi_count !== null
        ? Math.round(parseNum(b.red_kpi_count))
        : normalizedKpis.filter((k) => k.andon === 'RED').length;

    const andon = normalizeAndon(b.andon, overallScore);

    return {
      brand_id: String(b.brand_id || b.id || `brand_${bIdx}`),
      brand_name: String(b.brand_name || b.name || `Brand ${bIdx + 1}`),
      andon,
      overall_score: overallScore,
      gmv_actual: gmvActual,
      gmv_target: gmvTarget,
      gmv_pct: gmvPct,
      gmv_actual_fmt:
        typeof b.gmv_actual_fmt === 'string' && b.gmv_actual_fmt
          ? b.gmv_actual_fmt
          : formatMetricValue(gmvActual, 'CURRENCY'),
      gmv_target_fmt:
        typeof b.gmv_target_fmt === 'string' && b.gmv_target_fmt
          ? b.gmv_target_fmt
          : gmvTarget > 0
            ? formatMetricValue(gmvTarget, 'CURRENCY')
            : 'Target Belum Diisi',
      open_actions: Math.round(parseNum(b.open_actions ?? b.open_action_count ?? 0)),
      carry_over_count: Math.round(parseNum(b.carry_over_count ?? b.carry_over_actions ?? 0)),
      red_kpi_count: redCount,
      weekly_status: String(b.weekly_status || 'live'),
      kpis: normalizedKpis,
    };
  });

  brands.sort((a, b) => {
    const ai = BRAND_ORDER.indexOf(a.brand_name.toUpperCase());
    const bi = BRAND_ORDER.indexOf(b.brand_name.toUpperCase());
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.brand_name.localeCompare(b.brand_name);
  });

  const rawGroup = ((root.group_summary ?? root.summary ?? root.group ?? {}) as Record<string, unknown>);
  const sumGmvActual = brands.reduce((s, b) => s + b.gmv_actual, 0);
  const sumGmvTarget = brands.reduce((s, b) => s + b.gmv_target, 0);
  const totalGmvActual =
    rawGroup.total_gmv_actual !== undefined || rawGroup.gmv_actual !== undefined
      ? parseNum(rawGroup.total_gmv_actual ?? rawGroup.gmv_actual)
      : sumGmvActual;
  const totalGmvTarget =
    rawGroup.total_gmv_target !== undefined || rawGroup.gmv_target !== undefined
      ? parseNum(rawGroup.total_gmv_target ?? rawGroup.gmv_target)
      : sumGmvTarget;
  const groupGmvPct =
    rawGroup.gmv_pct !== undefined
      ? Math.round(parseNum(rawGroup.gmv_pct))
      : totalGmvTarget > 0
        ? Math.round((totalGmvActual / totalGmvTarget) * 100)
        : 0;

  const brandScores = brands.map((b) => b.overall_score).filter((s): s is number => s !== null);
  const avgBrandScore =
    brandScores.length > 0 ? Math.round(brandScores.reduce((s, v) => s + v, 0) / brandScores.length) : null;
  const groupScore =
    rawGroup.overall_score !== undefined && rawGroup.overall_score !== null
      ? Math.round(parseNum(rawGroup.overall_score))
      : avgBrandScore;

  const openActions =
    rawGroup.open_actions !== undefined || rawGroup.open_action_count !== undefined
      ? Math.round(parseNum(rawGroup.open_actions ?? rawGroup.open_action_count))
      : brands.reduce((s, b) => s + b.open_actions, 0);
  const carryOverActions =
    rawGroup.carry_over_actions !== undefined || rawGroup.carry_over_count !== undefined
      ? Math.round(parseNum(rawGroup.carry_over_actions ?? rawGroup.carry_over_count))
      : brands.reduce((s, b) => s + b.carry_over_count, 0);

  return {
    week_label: String(root.week_label || 'Minggu Berjalan'),
    generated_at_wib: String(root.generated_at_wib || formatWibClock(new Date())),
    group: {
      total_gmv_actual: totalGmvActual,
      total_gmv_target: totalGmvTarget,
      gmv_pct: groupGmvPct,
      overall_score: groupScore,
      open_actions: openActions,
      carry_over_actions: carryOverActions,
      green_count: brands.filter((b) => b.andon === 'GREEN').length,
      yellow_count: brands.filter((b) => b.andon === 'YELLOW').length,
      red_count: brands.filter((b) => b.andon === 'RED').length,
    },
    brands,
  };
}

export default function TvModeBoard() {
  const { theme, cycleTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);

  const [data, setData] = useState<NormalizedTvData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [countdownMs, setCountdownMs] = useState(SLIDE_DURATION_MS);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wibClock, setWibClock] = useState<string>('');

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun;
  const themeLabel = theme === 'dark' ? 'Gelap' : theme === 'system' ? 'Sistem' : 'Terang';

  const loadData = useCallback(async (isInitial = false) => {
    if (!isInitial) setRefreshing(true);
    try {
      const res = await fetch('/api/tv-mode', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(String(json.error || 'Gagal memuat data TV Mode.'));
      } else {
        setData(normalizeTvPayload(json));
        setErrorMsg('');
      }
    } catch {
      setErrorMsg('Koneksi terputus saat mengambil data TV Mode.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
    const interval = window.setInterval(() => {
      loadData(false);
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [loadData]);

  useEffect(() => {
    setWibClock(formatWibClock(new Date()));
    const timer = window.setInterval(() => {
      setWibClock(formatWibClock(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const slides = useMemo(() => {
    const list: ({ id: string; type: 'group'; label: string } | { id: string; type: 'brand'; label: string; brand: NormalizedTvBrand })[] = [
      { id: 'GROUP', type: 'group', label: 'Ringkasan Grup' },
    ];
    for (const b of data?.brands || []) {
      list.push({ id: b.brand_id, type: 'brand', label: b.brand_name, brand: b });
    }
    return list;
  }, [data]);

  const brandFilterOptions = useMemo<SearchableOption[]>(() => {
    const opts: SearchableOption[] = [
      {
        value: 'ALL',
        label: 'Semua Slide (Carousel)',
        subtitle: `Putar otomatis ${slides.length} slide / 25 detik`,
        badge: `${slides.length}`,
      },
    ];
    for (const b of data?.brands || []) {
      opts.push({
        value: b.brand_id,
        label: `Fokus: ${b.brand_name}`,
        subtitle: `Skor ${b.overall_score !== null ? `${b.overall_score}%` : '—'} · ${b.gmv_actual_fmt}`,
        badge: getAndonStyle(b.andon).shortLabel,
      });
    }
    return opts;
  }, [data, slides.length]);

  const isSingleBrandFocus = brandFilter !== 'ALL';
  const activeSlideIndex = useMemo(() => {
    if (isSingleBrandFocus) {
      const idx = slides.findIndex((s) => s.type === 'brand' && s.brand.brand_id === brandFilter);
      return idx >= 0 ? idx : 0;
    }
    return Math.min(slideIdx, Math.max(0, slides.length - 1));
  }, [isSingleBrandFocus, brandFilter, slides, slideIdx]);

  const activeSlide = slides[activeSlideIndex] || slides[0];

  const goNextSlide = useCallback(() => {
    if (slides.length <= 1) return;
    if (isSingleBrandFocus) {
      setBrandFilter('ALL');
      setSlideIdx((activeSlideIndex + 1) % slides.length);
    } else {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }
    setCountdownMs(SLIDE_DURATION_MS);
  }, [slides.length, isSingleBrandFocus, activeSlideIndex]);

  const goPrevSlide = useCallback(() => {
    if (slides.length <= 1) return;
    if (isSingleBrandFocus) {
      setBrandFilter('ALL');
      setSlideIdx((activeSlideIndex - 1 + slides.length) % slides.length);
    } else {
      setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length);
    }
    setCountdownMs(SLIDE_DURATION_MS);
  }, [slides.length, isSingleBrandFocus, activeSlideIndex]);

  const toggleFullscreen = useCallback(() => {
    const target = document.documentElement || containerRef.current;
    if (!target) return;
    if (!document.fullscreenElement) {
      target.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Auto-slide 25s timer with smooth 100ms progress bar tick
  useEffect(() => {
    if (paused || isSingleBrandFocus || slides.length <= 1 || loading) return;
    const tick = window.setInterval(() => {
      setCountdownMs((prev) => {
        if (prev <= 100) {
          setSlideIdx((idx) => (idx + 1) % slides.length);
          return SLIDE_DURATION_MS;
        }
        return prev - 100;
      });
    }, 100);
    return () => window.clearInterval(tick);
  }, [paused, isSingleBrandFocus, slides.length, loading]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevSlide();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNextSlide, goPrevSlide, toggleFullscreen]);

  const progressPct = isSingleBrandFocus
    ? 100
    : Math.max(0, Math.min(100, ((SLIDE_DURATION_MS - countdownMs) / SLIDE_DURATION_MS) * 100));
  const secondsLeft = Math.ceil(countdownMs / 1000);

  return (
    <div
      ref={containerRef}
      className="min-h-dvh flex flex-col bg-[#FAFAF8] dark:bg-[#050505] text-[#1A1814] dark:text-[#FAFAFA]"
    >
      {/* Top Bar Controls */}
      <header className="px-4 sm:px-6 py-3 bg-white dark:bg-[#0B0B0B] border-b border-[#E4E0D8] dark:border-[#242424] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C] transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </Link>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-b from-[#D7AF7C] to-[#BD9159] flex items-center justify-center text-[#0B0B0B] shrink-0 shadow-sm">
              <Tv className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-extrabold text-base sm:text-lg tracking-tight text-[#1A1814] dark:text-white truncate">
                  ZANEVA TV Mode
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/50">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" />
                  Live
                </span>
                {data?.week_label && (
                  <span className="hidden md:inline-flex px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/35">
                    {data.week_label}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[#5C5549] dark:text-[#A3A3A3]">
                <Clock className="w-3 h-3 shrink-0" />
                <span className="tabular-nums truncate">{wibClock || 'Memuat waktu WIB...'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <SearchableSelect
              options={brandFilterOptions}
              value={brandFilter}
              onChange={(val) => {
                setBrandFilter(val || 'ALL');
                setCountdownMs(SLIDE_DURATION_MS);
              }}
              placeholder="Pilih slide..."
              searchPlaceholder="Cari brand..."
            />
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrevSlide}
              title="Slide sebelumnya (←)"
              aria-label="Slide sebelumnya"
              className="h-[42px] px-3 rounded-lg border border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C] inline-flex items-center gap-1 text-xs font-semibold transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isSingleBrandFocus) {
                  setBrandFilter('ALL');
                  setPaused(false);
                  setCountdownMs(SLIDE_DURATION_MS);
                } else {
                  setPaused((p) => !p);
                }
              }}
              title={paused || isSingleBrandFocus ? 'Lanjutkan auto-slide (Spasi)' : 'Jeda auto-slide (Spasi)'}
              className={cn(
                'h-[42px] px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors',
                paused || isSingleBrandFocus
                  ? 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/60'
                  : 'border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C]'
              )}
            >
              {paused || isSingleBrandFocus ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{isSingleBrandFocus ? 'Auto' : paused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={goNextSlide}
              title="Slide berikutnya (→)"
              aria-label="Slide berikutnya"
              className="h-[42px] px-3 rounded-lg border border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C] inline-flex items-center gap-1 text-xs font-semibold transition-colors"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadData(false)}
            title="Refresh data sekarang"
            aria-label="Refresh data"
            className="h-[42px] w-[42px] rounded-lg border border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C] inline-flex items-center justify-center transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            title={`Tema: ${themeLabel} (klik untuk ganti)`}
            aria-label={`Ganti tema (${themeLabel})`}
            className="h-[42px] px-3 rounded-lg border border-[#E4E0D8] dark:border-[#2A2A2A] bg-[#F4F2EE] dark:bg-[#151515] text-[#1A1814] dark:text-[#FAFAFA] hover:border-[#7A5223] dark:hover:border-[#D7AF7C] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <ThemeIcon className="w-4 h-4" />
            <span className="hidden md:inline">{themeLabel}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Layar Penuh (F)"
            aria-label="Layar penuh"
            className="h-[42px] px-3 rounded-lg bg-gradient-to-b from-[#D7AF7C] to-[#BD9159] text-[#0B0B0B] font-semibold text-xs inline-flex items-center gap-1.5 shadow-sm hover:brightness-105 transition-all"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Keluar' : 'Fullscreen'}</span>
          </button>
        </div>
      </header>

      {/* Smooth 25-Second Auto-Slide Countdown Bar */}
      <div className="h-1.5 w-full bg-[#E4E0D8] dark:bg-[#1D1D1D] overflow-hidden shrink-0">
        <div
          className={cn(
            'h-full transition-[width] duration-100 ease-linear',
            paused || isSingleBrandFocus
              ? 'bg-amber-500/70 dark:bg-amber-400/70'
              : 'bg-gradient-to-r from-[#7A5223] via-[#BD9159] to-[#D7AF7C]'
          )}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Stage */}
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 flex flex-col justify-between gap-5 max-w-[1680px] w-full mx-auto">
        {loading && !data ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 gap-4">
            <RefreshCw className="w-10 h-10 animate-spin text-[#7A5223] dark:text-[#D7AF7C]" />
            <div className="text-lg font-display font-bold">Memuat Live Scoreboard ZANEVA...</div>
          </div>
        ) : !data && errorMsg ? (
          <div className="flex-1 flex items-center justify-center py-16">
            <div className="max-w-md w-full rounded-2xl p-6 bg-white dark:bg-[#0D0D0D] border border-red-300 dark:border-red-800 text-center space-y-4">
              <AlertTriangle className="w-10 h-10 text-red-600 dark:text-red-400 mx-auto" />
              <div className="text-lg font-display font-bold">Gagal Memuat TV Mode</div>
              <p className="text-sm text-[#5C5549] dark:text-[#A3A3A3]">{errorMsg}</p>
              <button type="button" onClick={() => loadData(true)} className="btn btn-primary">
                Coba Lagi
              </button>
            </div>
          </div>
        ) : data && activeSlide?.type === 'group' ? (
          /* SLIDE 1: RINGKASAN GRUP 4 BRAND */
          <div className="space-y-6 flex-1 flex flex-col justify-center">
            {errorMsg && (
              <div className="rounded-xl px-4 py-2 text-xs font-mono bg-amber-100 text-amber-950 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/50">
                Sync tertunda: {errorMsg} (menampilkan snapshot terakhir)
              </div>
            )}

            {/* Top Hero Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Total GMV 4 Brand */}
              <div className="lg:col-span-6 rounded-2xl p-6 bg-white dark:bg-[#0D0D0D] border border-[#E4E0D8] dark:border-[#2A2A2A] shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono font-bold uppercase tracking-[0.18em] text-[#7A5223] dark:text-[#D7AF7C]">
                      RINGKASAN GRUP · 4 BRAND AKTIF
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-display font-extrabold mt-1">
                      Total GMV Grup vs Target
                    </h1>
                  </div>
                  <span
                    className={cn(
                      'px-3.5 py-1.5 rounded-xl font-mono text-2xl sm:text-3xl font-extrabold tabular-nums border',
                      data.group.gmv_pct >= 85
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/60'
                        : data.group.gmv_pct >= 65
                          ? 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/60'
                          : 'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-700/60'
                    )}
                  >
                    {data.group.total_gmv_target > 0 ? `${data.group.gmv_pct}%` : '—'}
                  </span>
                </div>

                <div>
                  <div className="text-3xl sm:text-4xl xl:text-5xl font-mono font-extrabold tabular-nums text-[#7A5223] dark:text-[#D7AF7C] tracking-tight">
                    {formatMetricValue(data.group.total_gmv_actual, 'CURRENCY')}
                  </div>
                  <div className="text-sm sm:text-base font-mono text-[#5C5549] dark:text-[#A3A3A3] mt-1.5">
                    Target Grup:{' '}
                    <strong className="text-[#1A1814] dark:text-white">
                      {data.group.total_gmv_target > 0
                        ? formatMetricValue(data.group.total_gmv_target, 'CURRENCY')
                        : 'Target Belum Diisi'}
                    </strong>
                  </div>
                </div>

                <div className="h-4 w-full rounded-full bg-[#E4E0D8] dark:bg-[#222222] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7A5223] via-[#BD9159] to-[#D7AF7C] transition-all duration-500"
                    style={{ width: `${Math.max(0, Math.min(100, data.group.gmv_pct))}%` }}
                  />
                </div>
              </div>

              {/* Overall Score */}
              <div className="lg:col-span-3 rounded-2xl p-6 bg-white dark:bg-[#0D0D0D] border border-[#E4E0D8] dark:border-[#2A2A2A] shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                    Overall Score Grup
                  </span>
                  <TrendingUp className="w-5 h-5 text-[#7A5223] dark:text-[#D7AF7C]" />
                </div>

                <div
                  className={cn(
                    'text-5xl xl:text-6xl font-mono font-extrabold tabular-nums',
                    data.group.overall_score === null
                      ? 'text-[#5C5549] dark:text-[#A3A3A3]'
                      : data.group.overall_score >= 80
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : data.group.overall_score >= 60
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                  )}
                >
                  {data.group.overall_score !== null ? `${data.group.overall_score}%` : '—'}
                </div>

                <div className="flex flex-wrap gap-2 text-xs font-mono font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/50">
                    {data.group.green_count} Hijau
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/50">
                    {data.group.yellow_count} Kuning
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-red-100 text-red-900 border border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-700/50">
                    {data.group.red_count} Merah
                  </span>
                </div>
              </div>

              {/* Action Plan Open + Carry-Over */}
              <div className="lg:col-span-3 rounded-2xl p-6 bg-white dark:bg-[#0D0D0D] border border-[#E4E0D8] dark:border-[#2A2A2A] shadow-sm flex flex-col justify-between gap-4">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                  Action Plan Terbuka
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="text-5xl xl:text-6xl font-mono font-extrabold tabular-nums text-[#1A1814] dark:text-white">
                    {data.group.open_actions}
                  </span>
                  <span className="text-sm font-semibold text-[#5C5549] dark:text-[#A3A3A3]">Open</span>
                </div>

                <div className="space-y-2">
                  <div
                    className={cn(
                      'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-mono font-bold',
                      data.group.carry_over_actions > 0
                        ? 'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/75 dark:text-red-300 dark:border-red-700/60'
                        : 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-700/60'
                    )}
                  >
                    <span
                      className={cn(
                        'w-2.5 h-2.5 rounded-full',
                        data.group.carry_over_actions > 0
                          ? 'bg-red-600 dark:bg-red-400'
                          : 'bg-emerald-600 dark:bg-emerald-400'
                      )}
                    />
                    <span>{data.group.carry_over_actions} Carry-Over</span>
                  </div>
                  <div className="text-[11px] font-mono text-[#5C5549] dark:text-[#A3A3A3]">
                    Sync: {data.generated_at_wib}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Large Brand Andon Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
              {data.brands.map((brand, idx) => {
                const st = getAndonStyle(brand.andon);
                return (
                  <button
                    key={brand.brand_id}
                    type="button"
                    onClick={() => {
                      setBrandFilter('ALL');
                      setSlideIdx(idx + 1);
                      setCountdownMs(SLIDE_DURATION_MS);
                    }}
                    className={cn(
                      'text-left rounded-2xl bg-white dark:bg-[#0D0D0D] border shadow-sm overflow-hidden transition-transform hover:-translate-y-0.5 flex flex-col justify-between',
                      st.border
                    )}
                  >
                    <div className={cn('h-2 w-full', st.bar)} />
                    <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-2xl xl:text-3xl font-display font-extrabold tracking-tight text-[#1A1814] dark:text-white">
                          {brand.brand_name}
                        </h2>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-bold border shrink-0',
                            st.badge
                          )}
                        >
                          <span className={cn('w-2.5 h-2.5 rounded-full', st.dot)} />
                          {st.shortLabel}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-3 py-1">
                        <div>
                          <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                            Overall Score
                          </div>
                          <div className={cn('text-4xl xl:text-5xl font-mono font-extrabold tabular-nums mt-0.5', st.accentText)}>
                            {brand.overall_score !== null ? `${brand.overall_score}%` : '—'}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                            KPI Merah
                          </div>
                          <div
                            className={cn(
                              'text-2xl font-mono font-extrabold tabular-nums mt-0.5',
                              brand.red_kpi_count > 0
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            )}
                          >
                            {brand.red_kpi_count}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl p-3.5 bg-[#F4F2EE] dark:bg-[#151515] space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-[#5C5549] dark:text-[#A3A3A3] uppercase">GMV</span>
                          <span className="font-bold text-[#1A1814] dark:text-white">
                            {brand.gmv_target > 0 ? `${brand.gmv_pct}%` : 'Tanpa Target'}
                          </span>
                        </div>
                        <div className="text-xl font-mono font-extrabold tabular-nums text-[#7A5223] dark:text-[#D7AF7C]">
                          {brand.gmv_actual_fmt}
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#E4E0D8] dark:bg-[#2A2A2A] overflow-hidden">
                          <div
                            className={cn('h-full rounded-full transition-all', st.bar)}
                            style={{ width: `${Math.max(0, Math.min(100, brand.gmv_pct))}%` }}
                          />
                        </div>
                        <div className="text-[11px] font-mono text-[#5C5549] dark:text-[#A3A3A3] truncate">
                          Target: {brand.gmv_target_fmt}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-[#E4E0D8] dark:border-[#242424]">
                        <span className="text-[#5C5549] dark:text-[#A3A3A3]">
                          Open: <strong className="text-[#1A1814] dark:text-white">{brand.open_actions}</strong>
                        </span>
                        <span
                          className={cn(
                            'font-bold',
                            brand.carry_over_count > 0
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-[#5C5549] dark:text-[#A3A3A3]'
                          )}
                        >
                          Carry-Over: {brand.carry_over_count}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : data && activeSlide?.type === 'brand' ? (
          /* BRAND SLIDE */
          (() => {
            const brand = activeSlide.brand;
            const st = getAndonStyle(brand.andon);
            return (
              <div className="space-y-6 flex-1 flex flex-col justify-center">
                {/* Brand Banner */}
                <div
                  className={cn(
                    'rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0D0D0D] border shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-5',
                    st.border
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-[#7A5223] dark:text-[#D7AF7C]">
                      BRAND SCOREBOARD · {data.week_label}
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <h1 className="text-4xl sm:text-5xl xl:text-6xl font-display font-extrabold tracking-tight text-[#1A1814] dark:text-white">
                        {brand.brand_name}
                      </h1>
                      <span
                        className={cn(
                          'inline-flex items-center gap-2.5 px-4 py-2 rounded-xl text-sm sm:text-base font-mono font-extrabold border shadow-sm',
                          st.badge
                        )}
                      >
                        <span className={cn('w-3.5 h-3.5 rounded-full', st.dot)} />
                        {st.signalLabel}
                      </span>
                    </div>
                  </div>

                  {/* GMV + Score + Actions Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 xl:min-w-[600px]">
                    <div className="rounded-xl p-4 bg-[#F4F2EE] dark:bg-[#151515] border border-[#E4E0D8] dark:border-[#242424]">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                        Total GMV
                      </div>
                      <div className="text-2xl font-mono font-extrabold tabular-nums text-[#7A5223] dark:text-[#D7AF7C] mt-1">
                        {brand.gmv_actual_fmt}
                      </div>
                      <div className="text-xs font-mono text-[#5C5549] dark:text-[#A3A3A3] mt-1">
                        {brand.gmv_target > 0 ? `${brand.gmv_pct}% · Tgt ${brand.gmv_target_fmt}` : 'Target Belum Diisi'}
                      </div>
                    </div>

                    <div className="rounded-xl p-4 bg-[#F4F2EE] dark:bg-[#151515] border border-[#E4E0D8] dark:border-[#242424]">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                        Overall Score
                      </div>
                      <div className={cn('text-3xl font-mono font-extrabold tabular-nums mt-1', st.accentText)}>
                        {brand.overall_score !== null ? `${brand.overall_score}%` : '—'}
                      </div>
                      <div className="text-xs font-mono text-[#5C5549] dark:text-[#A3A3A3] mt-1">
                        {brand.red_kpi_count} KPI Merah
                      </div>
                    </div>

                    <div className="rounded-xl p-4 bg-[#F4F2EE] dark:bg-[#151515] border border-[#E4E0D8] dark:border-[#242424]">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C5549] dark:text-[#A3A3A3]">
                        Action Tracker
                      </div>
                      <div className="text-3xl font-mono font-extrabold tabular-nums text-[#1A1814] dark:text-white mt-1">
                        {brand.open_actions} <span className="text-sm font-semibold">Open</span>
                      </div>
                      <div
                        className={cn(
                          'text-xs font-mono font-bold mt-1',
                          brand.carry_over_count > 0
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-[#5C5549] dark:text-[#A3A3A3]'
                        )}
                      >
                        {brand.carry_over_count} Carry-Over
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3x2 Grid of up to 6 KPI Utama */}
                {brand.kpis.length === 0 ? (
                  <div className="rounded-2xl p-12 text-center bg-white dark:bg-[#0D0D0D] border border-[#E4E0D8] dark:border-[#2A2A2A] text-[#5C5549] dark:text-[#A3A3A3]">
                    Belum ada KPI Utama yang dikonfigurasi untuk brand {brand.brand_name}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {brand.kpis.map((kpi) => {
                      const isNeutral = kpi.andon === 'NEUTRAL';
                      const kpiSt = !isNeutral ? getAndonStyle(kpi.andon as AndonLevel) : null;
                      const isLowerBetter = kpi.scoringDirection === 'LOWER_IS_BETTER';
                      const barPct =
                        kpi.score_kind === 'scored'
                          ? isLowerBetter
                            ? 100
                            : Math.max(0, Math.min(100, kpi.score ?? 0))
                          : 0;

                      return (
                        <div
                          key={kpi.kpi_item_id}
                          className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0D0D0D] border border-[#E4E0D8] dark:border-[#2A2A2A] shadow-sm flex flex-col justify-between gap-4"
                        >
                          {/* KPI Title & Andon Dot */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-lg xl:text-xl font-display font-bold text-[#1A1814] dark:text-white leading-snug">
                                  {kpi.kpi_name}
                                </h3>
                                {isLowerBetter && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40">
                                    ≤ Target
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={cn(
                                  'w-4 h-4 rounded-full',
                                  kpiSt ? kpiSt.dot : 'bg-neutral-400 dark:bg-neutral-600'
                                )}
                                title={kpi.status_label}
                              />
                              <span
                                className={cn(
                                  'px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold border',
                                  kpiSt
                                    ? kpiSt.badge
                                    : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
                                )}
                              >
                                {kpi.status_label}
                              </span>
                            </div>
                          </div>

                          {/* Giant Tabular Actual */}
                          <div className="text-3xl sm:text-4xl xl:text-[42px] leading-tight font-mono font-extrabold tabular-nums text-[#1A1814] dark:text-white">
                            {kpi.actual_value !== null
                              ? formatMetricValue(kpi.actual_value, kpi.unitType, kpi.kpi_name)
                              : '—'}
                          </div>

                          {/* Progress Bar & Target */}
                          {kpi.target_value <= 0 ? (
                            <div className="pt-2 border-t border-[#E4E0D8] dark:border-[#242424] flex items-center justify-between text-xs font-mono text-[#5C5549] dark:text-[#A3A3A3]">
                              <span>Target Belum Diisi</span>
                              <span>Tanpa Skor</span>
                            </div>
                          ) : (
                            <div className="space-y-2 pt-1">
                              <div className="h-3.5 w-full rounded-full bg-[#E4E0D8] dark:bg-[#222222] overflow-hidden">
                                <div
                                  className={cn(
                                    'h-full rounded-full transition-all duration-500',
                                    kpiSt ? kpiSt.bar : 'bg-neutral-400'
                                  )}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2 text-sm font-mono">
                                <span
                                  className={cn(
                                    'text-lg font-extrabold tabular-nums',
                                    kpiSt ? kpiSt.accentText : 'text-[#5C5549] dark:text-[#A3A3A3]'
                                  )}
                                >
                                  {kpi.pct !== null ? `${kpi.pct}%` : '—'}
                                </span>
                                <span className="text-xs sm:text-sm text-[#5C5549] dark:text-[#A3A3A3] truncate">
                                  Target:{' '}
                                  <strong className="text-[#1A1814] dark:text-white">
                                    {formatMetricValue(kpi.target_value, kpi.unitType, kpi.kpi_name)}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()
        ) : null}

        {/* Bottom Slide Indicator Strip */}
        {slides.length > 0 && (
          <footer className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E0D8] dark:border-[#242424]">
            <div className="flex flex-wrap items-center gap-1.5">
              {slides.map((s, idx) => {
                const isActive = idx === activeSlideIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setBrandFilter('ALL');
                      setSlideIdx(idx);
                      setCountdownMs(SLIDE_DURATION_MS);
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors',
                      isActive
                        ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#BD9159]'
                        : 'bg-white dark:bg-[#0D0D0D] text-[#5C5549] dark:text-[#A3A3A3] border-[#E4E0D8] dark:border-[#2A2A2A] hover:border-[#7A5223] dark:hover:border-[#D7AF7C]'
                    )}
                  >
                    {idx + 1}. {s.label}
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-mono text-[#5C5549] dark:text-[#A3A3A3] flex items-center gap-3">
              <span>
                Slide {activeSlideIndex + 1} / {slides.length}
              </span>
              {!isSingleBrandFocus && (
                <span>{paused ? 'Auto-slide dijeda' : `Slide berikutnya: ${secondsLeft}d`}</span>
              )}
              <span className="hidden md:inline">Auto-refresh: 60d</span>
            </div>
          </footer>
        )}
      </main>
    </div>
  );
}
