import { format, differenceInDays, parseISO, getDaysInMonth } from 'date-fns';
import { id } from 'date-fns/locale';

// ─── DATE UTILS ───────────────────────────────────────────────────────────────

// Period concept:
// Period 1: Day 1-7
// Period 2: Day 8-14
// Period 3: Day 15-21
// Period 4: Day 22-end of month (28/29/30/31)
// Week numbering starts from W1 = Jan 1-7, 2026

const EPOCH_YEAR = 2026;
const EPOCH_MONTH = 0; // January (0-indexed)

function getPeriodForDate(date: Date): { period: number; periodStart: Date; periodEnd: Date; monthDate: Date } {
  const day = date.getDate();
  const year = date.getFullYear();
  const month = date.getMonth();
  const lastDay = getDaysInMonth(date);

  let period: number;
  let startDay: number;
  let endDay: number;

  if (day <= 7) {
    period = 1; startDay = 1; endDay = 7;
  } else if (day <= 14) {
    period = 2; startDay = 8; endDay = 14;
  } else if (day <= 21) {
    period = 3; startDay = 15; endDay = 21;
  } else {
    period = 4; startDay = 22; endDay = lastDay;
  }

  return {
    period,
    periodStart: new Date(year, month, startDay),
    periodEnd: new Date(year, month, endDay),
    monthDate: new Date(year, month, 1),
  };
}

function getWeekNumber(date: Date): number {
  // Calculate week number from epoch (Jan 1, 2026)
  // Each month has exactly 4 periods
  const year = date.getFullYear();
  const month = date.getMonth();
  const { period } = getPeriodForDate(date);

  // Months elapsed since epoch
  const monthsFromEpoch = (year - EPOCH_YEAR) * 12 + (month - EPOCH_MONTH);
  // Week number = monthsFromEpoch * 4 + period
  return monthsFromEpoch * 4 + period;
}

/** Business calendar date in Asia/Jakarta as YYYY-MM-DD */
export function getBusinessDateISO(date: Date = new Date()): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

/** Local Date at noon for a YYYY-MM-DD business day (stable period math). */
export function parseBusinessDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function getBusinessNow(): Date {
  return parseBusinessDate(getBusinessDateISO());
}

export function getCurrentWeek(date: Date = getBusinessNow()) {
  const { period, periodStart, periodEnd, monthDate } = getPeriodForDate(date);
  const weekNum = getWeekNumber(date);
  const monthUpper = format(monthDate, 'MMM yyyy', { locale: id }).toUpperCase();
  const startDay = periodStart.getDate();
  const endDay = periodEnd.getDate();
  const label = `W${weekNum} [${startDay} - ${endDay} ${monthUpper}]`;

  return {
    week_start: format(periodStart, 'yyyy-MM-dd'),
    week_end: format(periodEnd, 'yyyy-MM-dd'),
    week_start_date: periodStart,
    week_end_date: periodEnd,
    week_label: label,
    days_elapsed: differenceInDays(date, periodStart) + 1,
    total_days: differenceInDays(periodEnd, periodStart) + 1,
    period,
  };
}

export function getPreviousWeek(date: Date = getBusinessNow()) {
  const current = getCurrentWeek(date);
  const prevDay = new Date(current.week_start_date.getFullYear(), current.week_start_date.getMonth(), current.week_start_date.getDate() - 1, 12, 0, 0, 0);
  return getCurrentWeek(prevDay);
}

export function getWeekOptions(monthsBack = 6, weeksAhead = 0) {
  const weeks: { week_label: string; week_start: string; week_end: string }[] = [];
  const today = getBusinessNow();
  const currentMonth = today.getMonth();
  const currentYear = today.getFullYear();

  const monthsAhead = weeksAhead > 0 ? Math.ceil(weeksAhead / 4) + 1 : 0;

  // Generate periods from future (if requested) down to monthsBack
  const allCandidates: { week_label: string; week_start: string; week_end: string; startDate: Date }[] = [];

  for (let i = -monthsAhead; i < monthsBack; i++) {
    const targetMonth = currentMonth - i;
    const y = currentYear + Math.floor(targetMonth / 12);
    const adjustedMonth = ((targetMonth % 12) + 12) % 12;
    const monthDate = new Date(y, adjustedMonth, 1);
    const lastDay = getDaysInMonth(monthDate);

    // 4 periods per month, in reverse order (newest first)
    const periods = [
      { p: 4, start: 22, end: lastDay },
      { p: 3, start: 15, end: 21 },
      { p: 2, start: 8, end: 14 },
      { p: 1, start: 1, end: 7 },
    ];

    for (const pd of periods) {
      const periodStart = new Date(y, adjustedMonth, pd.start);
      const periodEnd = new Date(y, adjustedMonth, pd.end);

      const weekNum = getWeekNumber(periodStart);
      const monthUpper = format(monthDate, 'MMM yyyy', { locale: id }).toUpperCase();
      const label = `W${weekNum} [${pd.start} - ${pd.end} ${monthUpper}]`;

      if (!allCandidates.find(w => w.week_label === label)) {
        allCandidates.push({
          week_label: label,
          week_start: format(periodStart, 'yyyy-MM-dd'),
          week_end: format(periodEnd, 'yyyy-MM-dd'),
          startDate: periodStart,
        });
      }
    }
  }

  // Sort newest first
  allCandidates.sort((a, b) => b.startDate.getTime() - a.startDate.getTime());

  const futurePeriods = allCandidates.filter(w => w.startDate > today).reverse().slice(0, weeksAhead).reverse();
  const pastAndCurrent = allCandidates.filter(w => w.startDate <= today);

  for (const w of [...futurePeriods, ...pastAndCurrent]) {
    weeks.push({ week_label: w.week_label, week_start: w.week_start, week_end: w.week_end });
  }

  return weeks;
}

export interface YearPeriod {
  month_index: number; // 0-11
  month_year: string; // YYYY-MM
  month_label: string;
  period: number; // 1-4
  week_label: string;
  week_start: string;
  week_end: string;
}

export function getAllPeriodsForYear(year: number): YearPeriod[] {
  const out: YearPeriod[] = [];
  for (let month = 0; month < 12; month++) {
    const monthDate = new Date(year, month, 1);
    const lastDay = getDaysInMonth(monthDate);
    const monthYear = format(monthDate, 'yyyy-MM');
    const monthLabel = format(monthDate, 'MMMM yyyy', { locale: id });
    const monthUpper = format(monthDate, 'MMM yyyy', { locale: id }).toUpperCase();
    const periods = [
      { p: 1, start: 1, end: 7 },
      { p: 2, start: 8, end: 14 },
      { p: 3, start: 15, end: 21 },
      { p: 4, start: 22, end: lastDay },
    ];
    for (const pd of periods) {
      const periodStart = new Date(year, month, pd.start);
      const periodEnd = new Date(year, month, pd.end);
      const weekNum = getWeekNumber(periodStart);
      out.push({
        month_index: month,
        month_year: monthYear,
        month_label: monthLabel,
        period: pd.p,
        week_label: `W${weekNum} [${pd.start} - ${pd.end} ${monthUpper}]`,
        week_start: format(periodStart, 'yyyy-MM-dd'),
        week_end: format(periodEnd, 'yyyy-MM-dd'),
      });
    }
  }
  return out;
}

export const DEFAULT_MONTHLY_WEIGHTS = [8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.37];

export const SEASONAL_WEIGHT_PRESETS: Record<string, { label: string; weights: number[] }> = {
  even: {
    label: 'Rata 12 Bulan (8,33%/bln)',
    weights: [8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.37],
  },
  fashion_id: {
    label: 'Fashion ID (Peak Ramadhan/Lebaran & Q4)',
    weights: [7, 10, 14, 11, 7, 7, 7, 7, 7, 7, 8, 8],
  },
  growth: {
    label: 'Growth Bertahap (Naik Tiap Kuartal)',
    weights: [6, 6.5, 7, 7.5, 8, 8, 8.5, 8.5, 9, 9.5, 10.5, 11],
  },
};

export function distributeAnnualToMonthly(annualTarget: number, weights: number[], mode: 'sum' | 'avg'): number[] {
  if (mode === 'avg') {
    return Array.from({ length: 12 }, () => annualTarget);
  }
  const cleanWeights = weights.length === 12 ? weights : DEFAULT_MONTHLY_WEIGHTS;
  const weightSum = cleanWeights.reduce((a, b) => a + (Number(b) || 0), 0) || 100;
  const raw = cleanWeights.map((w) => Math.round((annualTarget * (Number(w) || 0)) / weightSum));
  // Keep sum exact on last month when annualTarget is an integer >= 12
  if (annualTarget >= 12 && Math.abs(annualTarget - Math.round(annualTarget)) < 1e-6) {
    const diff = Math.round(annualTarget) - raw.reduce((a, b) => a + b, 0);
    raw[11] = Math.max(0, raw[11] + diff);
  }
  return raw;
}

export function distributeMonthlyToPeriods(monthlyTarget: number, mode: 'sum' | 'avg'): number[] {
  if (mode === 'avg') {
    return [monthlyTarget, monthlyTarget, monthlyTarget, monthlyTarget];
  }
  const base = Math.round(monthlyTarget / 4);
  const diff = Math.round(monthlyTarget) - base * 4;
  return [base, base, base, Math.max(0, base + diff)];
}

export function getMonthOptions(monthsBack = 6) {
  const months: { month_label: string; month_year: string }[] = [];
  const today = getBusinessNow();

  for (let i = 0; i < monthsBack; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    months.push({
      month_label: format(d, 'MMMM yyyy', { locale: id }),
      month_year: format(d, 'yyyy-MM'),
    });
  }

  // Sort chronologically (oldest first = ascending)
  months.sort((a, b) => a.month_year.localeCompare(b.month_year));

  return months;
}

// Get all 4 period week_labels for a given month (for monthly aggregation)
export function getPeriodsForMonth(monthYear: string): { week_label: string; week_start: string; week_end: string }[] {
  const [yearStr, monthStr] = monthYear.split('-');
  const year = parseInt(yearStr);
  const month = parseInt(monthStr) - 1; // 0-indexed
  const monthDate = new Date(year, month, 1);
  const lastDay = getDaysInMonth(monthDate);

  const periods = [
    { start: 1, end: 7 },
    { start: 8, end: 14 },
    { start: 15, end: 21 },
    { start: 22, end: lastDay },
  ];

  return periods.map((pd) => {
    const periodStart = new Date(year, month, pd.start);
    const weekNum = getWeekNumber(periodStart);
    const monthUpper = format(monthDate, 'MMM yyyy', { locale: id }).toUpperCase();
    return {
      week_label: `W${weekNum} [${pd.start} - ${pd.end} ${monthUpper}]`,
      week_start: format(periodStart, 'yyyy-MM-dd'),
      week_end: format(new Date(year, month, pd.end), 'yyyy-MM-dd'),
    };
  });
}

export function formatDateID(date: Date | string) {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'EEEE, d MMMM yyyy', { locale: id });
}

export function formatDateShort(date: Date | string) {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'd MMM yyyy', { locale: id });
}

export function toDateOnly(date: Date | string): string {
  // Business dates are stored as UTC midnight; prefer calendar day from ISO prefix / UTC
  if (typeof date === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(date)) return date.substring(0, 10);
    const d = new Date(date);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function getTodayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

// ─── NUMBER UTILS ─────────────────────────────────────────────────────────────

/** True when daily_log / input has a real numeric value (not blank). */
export function hasNumericValue(val: unknown): boolean {
  if (val === '' || val === null || val === undefined) return false;
  if (typeof val === 'number') return !isNaN(val);
  const raw = String(val).trim();
  if (!raw) return false;
  return !isNaN(parseNum(raw));
}

export function parseNum(val: unknown): number {
  if (val === '' || val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const raw = String(val).trim().replace(/\s/g, '');
  if (!raw) return 0;
  // Indonesian thousand-grouped integer like "3.000", "12.500", "1.000.000" (not starting with 0.)
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(raw)) {
    const n = parseFloat(raw.replace(/\./g, ''));
    return isNaN(n) ? 0 : n;
  }
  // Plain JS number string (e.g. 7.4, 0.125, 1109612, 8.33) — keep as-is
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const n = parseFloat(raw);
    return isNaN(n) ? 0 : n;
  }
  // ID format: 1.000.000 or 7,4 or 1.000.000,5
  const n = parseFloat(raw.replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/** Format an integer digit string with Indonesian thousand dots (3000000 → 3.000.000). */
export function formatIntThousands(digits: string): string {
  const clean = digits.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!clean) return '';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export type MetricCategoryType = 'KPI_UTAMA' | 'DAILY_ACTIVITY' | 'OKR' | 'PROJECT' | 'INFO_ONLY';
export type ScoringDirectionType = 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER' | 'NO_SCORE';
export type UnitTypeValue = 'CURRENCY' | 'INTEGER' | 'PERCENT' | 'DECIMAL';
export type ProjectStatusValue = 'TODO' | 'IN_PROGRESS' | 'DONE';

const VALID_METRIC_CATEGORIES = new Set<string>(['KPI_UTAMA', 'DAILY_ACTIVITY', 'OKR', 'PROJECT', 'INFO_ONLY']);
const VALID_SCORING_DIRECTIONS = new Set<string>(['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'NO_SCORE']);
const VALID_UNIT_TYPES = new Set<string>(['CURRENCY', 'INTEGER', 'PERCENT', 'DECIMAL']);

export function resolveUnitType(unit?: string | null, unitType?: string | null, kpiName?: string): UnitTypeValue {
  if (unitType && VALID_UNIT_TYPES.has(unitType)) {
    return unitType as UnitTypeValue;
  }
  const u = (unit || '').toLowerCase();
  if (u === 'currency') return 'CURRENCY';
  if (u === 'percent') return 'PERCENT';
  const name = (kpiName || '').toLowerCase();
  if (/roas|rating|rasio|ratio/.test(name)) return 'DECIMAL';
  if (/acos|persentase|%|rate\b/.test(name)) return 'PERCENT';
  if (/om[sz]et|gmv|spend|biaya|revenue/.test(name)) return 'CURRENCY';
  return 'INTEGER';
}

export function resolveMetricCategory(metricCategory?: string | null, kpiName?: string): MetricCategoryType {
  if (metricCategory && VALID_METRIC_CATEGORIES.has(metricCategory)) {
    return metricCategory as MetricCategoryType;
  }
  const name = (kpiName || '').toLowerCase();
  if (/spend\s*iklan|iklan\s*spend|spending\s*iklan|biaya\s*marketing/.test(name)) {
    return 'INFO_ONLY';
  }
  return 'KPI_UTAMA';
}

export function resolveScoringDirection(
  scoringDirection?: string | null,
  higherIsBetter?: boolean,
  metricCategory?: MetricCategoryType
): ScoringDirectionType {
  if (metricCategory === 'INFO_ONLY' || metricCategory === 'DAILY_ACTIVITY' || metricCategory === 'PROJECT') {
    return 'NO_SCORE';
  }
  if (scoringDirection && VALID_SCORING_DIRECTIONS.has(scoringDirection)) {
    return scoringDirection as ScoringDirectionType;
  }
  return higherIsBetter === false ? 'LOWER_IS_BETTER' : 'HIGHER_IS_BETTER';
}

export function formatMetricValue(val: unknown, unitType: UnitTypeValue, kpiName?: string): string {
  const num = parseNum(val);
  if (unitType === 'CURRENCY') {
    return 'Rp ' + Math.round(num).toLocaleString('id-ID');
  }
  if (unitType === 'PERCENT') {
    return num.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }
  if (unitType === 'DECIMAL') {
    if (/rating/i.test(kpiName || '')) {
      return num.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    }
    return num.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'x';
  }
  return Math.round(num).toLocaleString('id-ID');
}

export function formatNum(val: unknown, unit: string, unitType?: string | null, kpiName?: string): string {
  const resolved = resolveUnitType(unit, unitType, kpiName);
  return formatMetricValue(val, resolved, kpiName);
}

/** Validate daily sprint numeric inputs against UnitType to block Rupiah/decimals on integer counts. */
export function validateDailyInputValue(
  raw: string,
  unitType: UnitTypeValue,
  kpiName: string
): { valid: boolean; severity?: 'error' | 'warning'; message?: string } {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { valid: true };

  if (unitType === 'INTEGER') {
    if (/rp/i.test(trimmed)) {
      return {
        valid: false,
        severity: 'error',
        message: `${kpiName}: jangan masukkan nominal Rupiah (Rp) pada metrik angka bulat (INTEGER).`,
      };
    }
    if (trimmed.includes(',')) {
      return {
        valid: false,
        severity: 'error',
        message: `${kpiName}: satuan bilangan bulat (INTEGER) tidak boleh memakai koma desimal.`,
      };
    }
    const cleanNoSpaces = trimmed.replace(/\s/g, '');
    if (cleanNoSpaces.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(cleanNoSpaces)) {
      return {
        valid: false,
        severity: 'error',
        message: `${kpiName}: harus angka bulat tanpa angka desimal.`,
      };
    }
    const num = parseNum(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return { valid: false, severity: 'error', message: `${kpiName}: angka tidak boleh negatif.` };
    }
    const isReachOrView = /view|jangkauan|reach|follower|impression|impresi|klik|click/i.test(kpiName);
    if (!isReachOrView) {
      if (/upload|editing|konten|campaign|affiliator|sku|photoshoot|follow-?up/i.test(kpiName) && num >= 10000) {
        return {
          valid: false,
          severity: 'error',
          message: `${kpiName}: angka terlalu besar untuk jumlah harian (${Math.round(num).toLocaleString('id-ID')}). Pastikan bukan nominal Rupiah.`,
        };
      }
      if (/order/i.test(kpiName) && num >= 500000) {
        return {
          valid: false,
          severity: 'error',
          message: `${kpiName}: jumlah order harian terlihat tidak wajar. Pastikan bukan nominal Rupiah (Rp).`,
        };
      }
    }
    return { valid: true };
  }

  if (unitType === 'PERCENT') {
    if (/rp/i.test(trimmed)) {
      return { valid: false, severity: 'error', message: `${kpiName}: masukkan angka persentase (%), bukan Rupiah.` };
    }
    const num = parseNum(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 1000) {
      return {
        valid: false,
        severity: 'error',
        message: `${kpiName}: nilai persentase harus antara 0% sampai 1000%.`,
      };
    }
    return { valid: true };
  }

  const num = parseNum(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, severity: 'error', message: `${kpiName}: angka tidak boleh negatif.` };
  }
  return { valid: true };
}

export function formatCurrency(val: number): string {
  return 'Rp ' + val.toLocaleString('id-ID');
}

/** Display number with ID thousand separators (1000000 → 1.000.000). Empty stays empty. */
export function formatIdInput(val: unknown): string {
  if (val === '' || val === null || val === undefined) return '';
  const num = parseNum(val);
  if (isNaN(num)) return '';
  if (Math.abs(num - Math.round(num)) < 1e-9) {
    return Math.round(num).toLocaleString('id-ID');
  }
  return num.toLocaleString('id-ID', { maximumFractionDigits: 4 });
}

// ─── KPI UTILS ────────────────────────────────────────────────────────────────

export function calcPct(actual: number, target: number): number {
  if (!target || target === 0) return 0;
  return Math.round((actual / target) * 100);
}

// For KPIs where lower is better (e.g. spending), invert the percentage for status calculation
// For lower-is-better: actual <= target = good (100%), actual > target = progressively worse
export function calcEffectivePct(actual: number, target: number, higherIsBetter = true): number {
  if (!target || target === 0) return 0;
  if (higherIsBetter) return calcPct(actual, target);
  // Under/on budget → 100%; over budget → decreasing score
  // Formula: (2*target - actual) / target * 100, capped 0-100
  return Math.min(100, Math.max(0, Math.round(((2 * target - actual) / target) * 100)));
}

export type KpiStatus = 'achieved' | 'on_track' | 'at_risk' | 'behind';

export function getKpiStatus(pct: number): { label: string; status: KpiStatus; color: string } {
  if (pct >= 100) return { label: 'Achieved', status: 'achieved', color: 'emerald' };
  if (pct >= 70) return { label: 'On Track', status: 'on_track', color: 'green' };
  if (pct >= 50) return { label: 'At Risk', status: 'at_risk', color: 'amber' };
  return { label: 'Behind', status: 'behind', color: 'red' };
}

export type EvaluatedScoreKind = 'info_only' | 'no_target' | 'no_data' | 'scored';
export type EvaluatedScoreStatus = 'achieved' | 'on_track' | 'at_risk' | 'behind' | 'info' | 'neutral';

export function evaluateMetricScore(params: {
  actual: number | null | undefined;
  target: number;
  metricCategory: MetricCategoryType;
  scoringDirection: ScoringDirectionType;
}): {
  kind: EvaluatedScoreKind;
  pct: number | null;
  score: number | null;
  status: EvaluatedScoreStatus;
  label: string;
} {
  const { actual, target, metricCategory, scoringDirection } = params;

  if (metricCategory === 'INFO_ONLY' || metricCategory === 'DAILY_ACTIVITY' || metricCategory === 'PROJECT' || scoringDirection === 'NO_SCORE') {
    return {
      kind: 'info_only',
      pct: null,
      score: null,
      status: 'info',
      label: 'Info Referensi',
    };
  }

  if (!target || target <= 0) {
    return {
      kind: 'no_target',
      pct: null,
      score: null,
      status: 'neutral',
      label: 'Target Belum Diisi',
    };
  }

  if (actual === null || actual === undefined || Number.isNaN(actual)) {
    return {
      kind: 'no_data',
      pct: null,
      score: null,
      status: 'neutral',
      label: 'Belum Ada Data',
    };
  }

  if (scoringDirection === 'LOWER_IS_BETTER') {
    const pct = Math.round((actual / target) * 100);
    if (actual <= target) {
      return {
        kind: 'scored',
        pct,
        score: 100,
        status: 'achieved',
        label: 'Aman (≤ Target)',
      };
    }
    const penaltyScore = Math.max(0, Math.round(((2 * target - actual) / target) * 100));
    return {
      kind: 'scored',
      pct,
      score: penaltyScore,
      status: 'behind',
      label: 'Melebihi Target',
    };
  }

  const pct = Math.round((actual / target) * 100);
  const st = getKpiStatus(pct);
  return {
    kind: 'scored',
    pct,
    score: pct,
    status: st.status,
    label: st.label,
  };
}

export function getKpiStatusClass(pct: number): string {
  if (pct >= 100) return 'status-achieved';
  if (pct >= 70) return 'status-on-track';
  if (pct >= 50) return 'status-at-risk';
  return 'status-behind';
}

export function getProgressColor(pct: number): string {
  if (pct >= 100) return '#10B981';
  if (pct >= 70) return '#22C55E';
  if (pct >= 50) return '#F59E0B';
  return '#EF4444';
}

export function aggregateKpi(
  standups: { session: string; user_role: string; standup_date: string | Date; status: string; daily_log: Record<string, unknown> }[],
  kpiItem: { auto_source_role?: string | null; auto_source?: string | null; auto_aggregation: string },
  weekStart: string,
  weekEnd: string
): number | null {
  const sourceKey = kpiItem.auto_source || '';
  const targetRole = kpiItem.auto_source_role || 'brand_manager';
  const filtered = standups.filter((s) => {
    const dateStr = toDateOnly(s.standup_date);
    // owner/admin can fill when target role is absent that day (deduped below)
    const roleMatch = s.user_role === targetRole || ['owner', 'admin'].includes(s.user_role);
    return (
      s.session === 'sore' &&
      roleMatch &&
      dateStr >= weekStart &&
      dateStr <= weekEnd &&
      s.status === 'submitted'
    );
  });

  // Per day: prefer target role; only use owner/admin if no target-role value that day.
  // Prevents BM + owner double-counting the same omzet day.
  type DayBucket = { target: number[]; other: number[] };
  const byDate = new Map<string, DayBucket>();
  for (const s of filtered) {
    const dateStr = toDateOnly(s.standup_date);
    const raw = (s.daily_log as Record<string, unknown>)?.[sourceKey];
    if (!hasNumericValue(raw)) continue;
    const val = parseNum(raw);
    let bucket = byDate.get(dateStr);
    if (!bucket) {
      bucket = { target: [], other: [] };
      byDate.set(dateStr, bucket);
    }
    if (s.user_role === targetRole) bucket.target.push(val);
    else bucket.other.push(val);
  }

  const values: number[] = [];
  for (const bucket of byDate.values()) {
    const src = bucket.target.length > 0 ? bucket.target : bucket.other;
    if (src.length === 0) continue;
    // Same role same day: sum (multiple users rare; avoids losing data)
    values.push(src.reduce((a, b) => a + b, 0));
  }

  if (values.length === 0) return null;

  if (kpiItem.auto_aggregation === 'sum') return values.reduce((a, b) => a + b, 0);
  if (kpiItem.auto_aggregation === 'avg') return values.reduce((a, b) => a + b, 0) / values.length;
  if (kpiItem.auto_aggregation === 'count') return values.length;
  return null;
}

/** Monthly rollup: sum totals (GMV/spend/order); avg ratios (ROAS/rating/aktif). */
export function getMonthlyAggMode(
  unit: string,
  kpiName: string,
  autoAggregation?: string | null,
  unitType?: string | null
): 'sum' | 'avg' {
  if (autoAggregation === 'avg' || autoAggregation === 'sum') return autoAggregation;
  if (unitType === 'DECIMAL' || unitType === 'PERCENT') return 'avg';
  if (unit === 'percent') return 'avg';
  const name = (kpiName || '').toLowerCase();
  if (/roas|rating|score|acos/.test(name)) return 'avg';
  if (/campaign\s*aktif|affiliator\s*aktif/.test(name)) return 'avg';
  if (unit === 'number' && /aktif/.test(name) && !/baru/.test(name)) return 'avg';
  return 'sum';
}

export function rollupMonthlyValues(values: number[], mode: 'sum' | 'avg'): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((a, b) => a + b, 0);
  return mode === 'avg' ? sum / values.length : sum;
}

export type AutoSumFormula = 'omzet' | 'all_currency' | 'all_number' | 'by_role' | 'custom' | 'aggregate_target';

export interface AutoSumConfig {
  formula: AutoSumFormula;
  kpi_names: string;
  auto_source_role?: string | null;
  target_code?: string;
}

/** Parse auto_sum config from kpi_item.platform JSON. Default: omzet (name /^om[sz]et/i). */
export function parseAutoSumConfig(platform: string | null | undefined, autoSourceRole?: string | null): AutoSumConfig {
  let formula: AutoSumFormula = 'omzet';
  let kpi_names = '';
  let target_code = '';
  if (platform) {
    try {
      const parsed = JSON.parse(platform) as { formula?: string; kpi_names?: string; target_code?: string };
      const f = (parsed.formula || '').trim();
      if (
        f === 'all_currency' ||
        f === 'all_number' ||
        f === 'by_role' ||
        f === 'custom' ||
        f === 'omzet' ||
        f === 'aggregate_target'
      ) {
        formula = f;
      } else if (f) {
        formula = 'all_currency';
      }
      kpi_names = parsed.kpi_names || '';
      target_code = (parsed.target_code || '').trim();
    } catch {
      // platform may be a plain marketplace string (shopee/tiktok) — keep default omzet
    }
  }
  return { formula, kpi_names, auto_source_role: autoSourceRole, ...(target_code ? { target_code } : {}) };
}

export interface AutoSumSourceRow {
  kpi_item_id: string;
  kpi_name: string;
  unit: string;
  category: string;
  auto_source_role?: string | null;
  aggregateTargetCode?: string | null;
}

/** Select which KPI rows feed an auto_sum KPI (single source of truth). */
export function selectAutoSumSources<T extends AutoSumSourceRow>(
  sources: T[],
  config: AutoSumConfig
): T[] {
  const formula = config.formula || 'omzet';
  const targetCode = (config.target_code || '').trim().toUpperCase();

  if (formula === 'aggregate_target' || targetCode) {
    const code = targetCode || 'TOTAL_KONTEN_PUBLISH';
    return sources.filter(
      (s) => s.category !== 'auto_sum' && (s.aggregateTargetCode || '').trim().toUpperCase() === code
    );
  }

  const daily = sources.filter((s) => s.category === 'auto_daily_log');

  if (formula === 'all_currency') {
    return daily.filter((s) => s.unit === 'currency');
  }
  if (formula === 'all_number') {
    return daily.filter((s) => s.unit === 'number');
  }
  if (formula === 'by_role') {
    const role = config.auto_source_role || '';
    if (!role) return daily;
    return daily.filter((s) => (s.auto_source_role || '') === role);
  }
  if (formula === 'custom') {
    const names = (config.kpi_names || '')
      .split(',')
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean);
    if (names.length === 0) return daily.filter((s) => s.unit === 'currency' && /^om[sz]et/i.test(s.kpi_name));
    return daily.filter((s) => names.includes(s.kpi_name.toLowerCase()));
  }
  // default + explicit "omzet": currency rows named Omzet/Omset*
  return daily.filter((s) => s.unit === 'currency' && /^om[sz]et/i.test(s.kpi_name));
}

/** Sum actual values for auto_sum from already-computed entry rows. */
export function sumAutoSumActuals(
  sources: { actual?: string | number | null }[]
): number {
  return sources.reduce((sum, row) => sum + parseNum(row.actual), 0);
}

export function calcRequiredDailyPace(target: number, currentActual: number, daysElapsed: number, totalDays: number): number {
  const remaining = target - currentActual;
  const daysLeft = totalDays - daysElapsed;
  if (daysLeft <= 0) return 0;
  return remaining / daysLeft;
}

/** Expected progress % by calendar pace (days elapsed / total days * 100). */
export function calcPaceExpectedPct(daysElapsed: number, totalDays: number): number {
  if (!totalDays || totalDays <= 0) return 0;
  const elapsed = Math.min(Math.max(daysElapsed, 0), totalDays);
  return Math.round((elapsed / totalDays) * 100);
}

/**
 * Pace status for mid-period early warning.
 * higherIsBetter=false: under target is good (spend).
 */
export function getPaceStatus(
  actual: number,
  target: number,
  daysElapsed: number,
  totalDays: number,
  higherIsBetter = true
): {
  expected_pct: number;
  actual_pct: number;
  required_daily: number;
  pace_status: 'ahead' | 'on_pace' | 'behind_pace' | 'done' | 'n_a';
  pace_label: string;
} {
  if (!target || target === 0) {
    return { expected_pct: 0, actual_pct: 0, required_daily: 0, pace_status: 'n_a', pace_label: '—' };
  }
  const expected_pct = calcPaceExpectedPct(daysElapsed, totalDays);
  const actual_pct = calcPct(actual, target);
  const required_daily = calcRequiredDailyPace(target, actual, daysElapsed, totalDays);

  if (higherIsBetter) {
    if (actual_pct >= 100) {
      return { expected_pct, actual_pct, required_daily: 0, pace_status: 'done', pace_label: 'Target tercapai' };
    }
    if (daysElapsed <= 0) {
      return { expected_pct, actual_pct, required_daily, pace_status: 'on_pace', pace_label: 'On pace' };
    }
    // Allow 10pp slack vs calendar pace
    if (actual_pct >= expected_pct - 10) {
      return { expected_pct, actual_pct, required_daily, pace_status: 'on_pace', pace_label: actual_pct >= expected_pct ? 'Ahead / on pace' : 'On pace' };
    }
    if (actual_pct >= expected_pct - 25) {
      return { expected_pct, actual_pct, required_daily, pace_status: 'behind_pace', pace_label: 'Behind pace' };
    }
    return { expected_pct, actual_pct, required_daily, pace_status: 'behind_pace', pace_label: 'Far behind pace' };
  }

  // Lower is better (spend): over target is bad regardless of pace mid-week
  if (actual <= target) {
    return { expected_pct, actual_pct, required_daily: 0, pace_status: 'on_pace', pace_label: 'Dalam budget' };
  }
  return { expected_pct, actual_pct, required_daily: 0, pace_status: 'behind_pace', pace_label: 'Over budget' };
}

export type ActionItemStatus = 'open' | 'done' | 'blocked';
export type ActionItemSource = 'team_proposal' | 'meeting_decision';
export type RootCauseTag = 'Analisis' | 'Dugaan';
export type CarryOverDisposition = 'lanjut' | 'tunda' | 'batalkan' | 'eskalasi_h1';

export const DAY_OF_WEEK_OPTIONS = [
  { value: '1', label: 'Senin' },
  { value: '2', label: 'Selasa' },
  { value: '3', label: 'Rabu' },
  { value: '4', label: 'Kamis' },
  { value: '5', label: 'Jumat' },
  { value: '6', label: 'Sabtu' },
  { value: '0', label: 'Minggu' },
] as const;

export const CARRY_OVER_DISPOSITION_OPTIONS: { value: CarryOverDisposition; label: string }[] = [
  { value: 'lanjut', label: 'Lanjut' },
  { value: 'tunda', label: 'Tunda' },
  { value: 'batalkan', label: 'Batalkan' },
  { value: 'eskalasi_h1', label: 'Eskalasi H+1' },
];

export const STAFF_ROLES = ['creative', 'public_relation', 'admin_marketplace', 'rnd'] as const;

export function isStaffRole(role?: string | null): boolean {
  return Boolean(role && (STAFF_ROLES as readonly string[]).includes(role));
}

export interface RootCauseItem {
  id: string;
  text: string;
  tag: RootCauseTag;
  kpi_name?: string;
  role?: string;
  author_name?: string;
  created_at?: string;
}

export interface DivisionContribution {
  id: string;
  role: string;
  user_id: string;
  user_name: string;
  root_causes: RootCauseItem[];
  updated_at: string;
}

export interface ActionItem {
  id: string;
  title: string;
  owner: string;
  owner_role?: string;
  due_date: string;
  initial_due_date?: string;
  revised_due_date?: string;
  status: ActionItemStatus;
  source?: ActionItemSource;
  approved_by?: string;
  kpi_name?: string;
  root_cause_tag?: RootCauseTag | '';
  proof_url?: string;
  proof_name?: string;
  is_carry_over?: boolean;
  carry_over_action?: CarryOverDisposition | '';
  notes?: string;
}

export function createActionItem(partial?: Partial<ActionItem>): ActionItem {
  const initialDue = String(partial?.initial_due_date || partial?.due_date || '').trim();
  const revisedDue = String(partial?.revised_due_date || '').trim();
  return {
    id: partial?.id || `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: partial?.title || '',
    owner: partial?.owner || '',
    owner_role: partial?.owner_role || '',
    due_date: initialDue || String(partial?.due_date || '').trim(),
    initial_due_date: initialDue,
    revised_due_date: revisedDue,
    status: partial?.status || 'open',
    source: partial?.source === 'meeting_decision' ? 'meeting_decision' : 'team_proposal',
    approved_by: partial?.approved_by || '',
    kpi_name: partial?.kpi_name || '',
    root_cause_tag: partial?.root_cause_tag === 'Dugaan' ? 'Dugaan' : partial?.root_cause_tag === 'Analisis' ? 'Analisis' : '',
    proof_url: partial?.proof_url || '',
    proof_name: partial?.proof_name || '',
    is_carry_over: Boolean(partial?.is_carry_over),
    carry_over_action:
      partial?.carry_over_action && ['lanjut', 'tunda', 'batalkan', 'eskalasi_h1'].includes(partial.carry_over_action)
        ? partial.carry_over_action
        : '',
    notes: partial?.notes || '',
  };
}

export function getEffectiveDueDate(
  item: Pick<ActionItem, 'due_date' | 'initial_due_date' | 'revised_due_date'>
): string {
  return String(item.revised_due_date || item.initial_due_date || item.due_date || '').trim();
}

export function isActionItemCarryOver(
  item: Pick<ActionItem, 'status' | 'due_date' | 'initial_due_date' | 'revised_due_date'>,
  todayIso = getBusinessDateISO()
): boolean {
  if (item.status === 'done') return false;
  const checkDue = String(item.initial_due_date || item.due_date || item.revised_due_date || '').trim();
  const effectiveDue = getEffectiveDueDate(item);
  return Boolean((effectiveDue && effectiveDue < todayIso) || (checkDue && checkDue < todayIso));
}

export function validateActionItemTransition(
  item: ActionItem,
  todayIso = getBusinessDateISO()
): { valid: boolean; error?: string } {
  if (item.status === 'done' && !String(item.proof_url || '').trim()) {
    return {
      valid: false,
      error: `Action "${item.title || 'tanpa judul'}": Status DONE ditolak karena Bukti Selesai (Link / Upload Foto) masih kosong.`,
    };
  }
  const carryOver = item.is_carry_over || isActionItemCarryOver(item, todayIso);
  if (carryOver && !['lanjut', 'tunda', 'batalkan', 'eskalasi_h1'].includes(String(item.carry_over_action || ''))) {
    return {
      valid: false,
      error: `Action "${item.title || 'tanpa judul'}" melewati deadline (Carry-Over): wajib pilih Langkah Lanjutan (Lanjut / Tunda / Batalkan / Eskalasi H+1).`,
    };
  }
  return { valid: true };
}

export function normalizeActionItems(raw: unknown, existingItems?: ActionItem[] | null): ActionItem[] {
  if (!Array.isArray(raw)) return [];
  const existingMap = new Map<string, ActionItem>();
  if (Array.isArray(existingItems)) {
    for (const ex of existingItems) {
      if (ex?.id) existingMap.set(ex.id, ex);
    }
  }
  const todayIso = getBusinessDateISO();
  return raw.map((item, i) => {
    const r = (item || {}) as Record<string, unknown>;
    const id = String(r.id || `act_${i}`);
    const prev = existingMap.get(id);
    const status: ActionItemStatus = r.status === 'done' || r.status === 'blocked' ? r.status : 'open';
    const source: ActionItemSource = r.source === 'meeting_decision' ? 'meeting_decision' : 'team_proposal';
    // Lock initial_due_date once saved so original deadline cannot be silently overwritten
    const lockedInitialDue = String(
      prev?.initial_due_date || prev?.due_date || r.initial_due_date || r.due_date || ''
    ).trim();
    const rawRevised = String(r.revised_due_date || '').trim();
    const rawDue = String(r.due_date || '').trim();
    const revisedDue =
      rawRevised || (prev && lockedInitialDue && rawDue && rawDue !== lockedInitialDue ? rawDue : '');
    const baseItem: ActionItem = {
      id,
      title: String(r.title || ''),
      owner: String(r.owner || ''),
      owner_role: String(r.owner_role || prev?.owner_role || ''),
      due_date: lockedInitialDue || rawDue,
      initial_due_date: lockedInitialDue,
      revised_due_date: revisedDue,
      status,
      source,
      approved_by: String(r.approved_by || prev?.approved_by || ''),
      kpi_name: String(r.kpi_name || ''),
      root_cause_tag:
        r.root_cause_tag === 'Dugaan'
          ? 'Dugaan'
          : r.root_cause_tag === 'Analisis'
            ? 'Analisis'
            : prev?.root_cause_tag || '',
      proof_url: String(r.proof_url ?? prev?.proof_url ?? ''),
      proof_name: String(r.proof_name ?? prev?.proof_name ?? ''),
      carry_over_action: ['lanjut', 'tunda', 'batalkan', 'eskalasi_h1'].includes(String(r.carry_over_action || ''))
        ? (String(r.carry_over_action) as CarryOverDisposition)
        : prev?.carry_over_action || '',
      notes: String(r.notes || ''),
    };
    baseItem.is_carry_over = Boolean(r.is_carry_over) || isActionItemCarryOver(baseItem, todayIso);
    return baseItem;
  });
}

export function normalizeRootCauseItems(raw: unknown): RootCauseItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => {
      const r = (entry || {}) as Record<string, unknown>;
      const text = String(r.text || '').trim();
      const tag: RootCauseTag = r.tag === 'Dugaan' ? 'Dugaan' : 'Analisis';
      return {
        id: String(r.id || `rc_${idx}_${Date.now()}`),
        text,
        tag,
        kpi_name: r.kpi_name ? String(r.kpi_name).trim() : '',
        role: r.role ? String(r.role).trim() : '',
        author_name: r.author_name ? String(r.author_name).trim() : '',
        created_at: r.created_at ? String(r.created_at) : '',
      };
    })
    .filter((it) => it.text.length > 0);
}

export function normalizeDivisionContributions(raw: unknown): DivisionContribution[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => {
      const r = (entry || {}) as Record<string, unknown>;
      return {
        id: String(r.id || `div_${idx}`),
        role: String(r.role || '').trim(),
        user_id: String(r.user_id || '').trim(),
        user_name: String(r.user_name || '').trim(),
        root_causes: normalizeRootCauseItems(r.root_causes),
        updated_at: String(r.updated_at || new Date().toISOString()),
      };
    })
    .filter((c) => Boolean(c.role || c.user_id));
}

export function isPrimaryGmvKpi(kpi: {
  kpi_name?: string | null;
  category?: string | null;
  unit?: string | null;
  unitType?: string | null;
}): boolean {
  const name = String(kpi.kpi_name || '').trim();
  if (/konten\s*publish/i.test(name)) return false;
  if (/^total\s*gmv/i.test(name)) return true;
  if (kpi.category === 'auto_sum' && (kpi.unit === 'currency' || kpi.unitType === 'CURRENCY')) return true;
  return false;
}

export interface ParsedNarrativePoints {
  style: 'bullet' | 'numbered';
  items: string[];
}

/** Parse plain/bulleted/numbered multi-line narrative into clean structured points for UI & PPTX. */
export function parseNarrativePoints(text?: string | null): ParsedNarrativePoints {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return { style: 'bullet', items: [] };

  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return { style: 'bullet', items: [] };

  const numberedCount = lines.filter((l) => /^\d+[\.)]\s+/.test(l)).length;
  const style: 'bullet' | 'numbered' = numberedCount >= Math.ceil(lines.length / 2) ? 'numbered' : 'bullet';

  const items = lines
    .map((l) => l.replace(/^(?:[-*•–—]\s+|\d+[\.)]\s+)/, '').trim())
    .filter(Boolean);

  return { style, items };
}

export function serializeNarrativePoints(items: string[], style: 'bullet' | 'numbered'): string {
  const cleaned = items.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  if (style === 'numbered') {
    return cleaned.map((item, idx) => `${idx + 1}. ${item}`).join('\n');
  }
  return cleaned.map((item) => `- ${item}`).join('\n');
}

// ─── ROLE UTILS ───────────────────────────────────────────────────────────────

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  brand_manager: 'Brand Manager',
  creative: 'Creative',
  public_relation: 'Public Relation',
  admin_marketplace: 'Admin Marketplace',
  rnd: 'R&D',
};

export const ROLE_CLASS: Record<string, string> = {
  creative: 'role-creative',
  public_relation: 'role-public_relation',
  admin_marketplace: 'role-admin_marketplace',
  rnd: 'role-rnd',
  brand_manager: 'role-brand_manager',
  owner: 'role-owner',
  admin: 'role-admin',
};

export const PRIVILEGED_ROLES = ['owner', 'admin'];
export const MANAGER_ROLES = ['owner', 'admin', 'brand_manager'];

export function canAccess(userRole: string, allowedRoles: string[]): boolean {
  if (allowedRoles.includes('all')) return true;
  return allowedRoles.includes(userRole);
}

// ─── MISC ─────────────────────────────────────────────────────────────────────

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
