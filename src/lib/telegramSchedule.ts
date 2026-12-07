export type DailySprintSession = 'pagi' | 'sore';

export type DailySchedule = Record<DailySprintSession, string>;

export const DEFAULT_DAILY_SCHEDULE: DailySchedule = {
  pagi: '09:25',
  sore: '18:00',
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIME_MATCH_PATTERN = /\b(?:[01]\d|2[0-3]):[0-5]\d\b/g;

function normalizeTime(value: unknown, fallback: string) {
  return typeof value === 'string' && TIME_PATTERN.test(value) ? value : fallback;
}

export function parseDailySchedule(value?: string | null): DailySchedule {
  const raw = (value || '').trim();
  if (!raw) return { ...DEFAULT_DAILY_SCHEDULE };

  try {
    const parsed = JSON.parse(raw) as Partial<DailySchedule>;
    if (parsed && typeof parsed === 'object') {
      return {
        pagi: normalizeTime(parsed.pagi, DEFAULT_DAILY_SCHEDULE.pagi),
        sore: normalizeTime(parsed.sore, DEFAULT_DAILY_SCHEDULE.sore),
      };
    }
  } catch {
    // Older values are plain strings, not JSON.
  }

  const times = raw.match(TIME_MATCH_PATTERN) || [];
  if (times.length >= 2) {
    return { pagi: times[0]!, sore: times[1]! };
  }

  if (times.length === 1) {
    return { pagi: times[0]!, sore: DEFAULT_DAILY_SCHEDULE.sore };
  }

  return { ...DEFAULT_DAILY_SCHEDULE };
}

export function serializeDailySchedule(schedule: Partial<DailySchedule>) {
  const pagi = normalizeTime(schedule.pagi, DEFAULT_DAILY_SCHEDULE.pagi);
  const sore = normalizeTime(schedule.sore, DEFAULT_DAILY_SCHEDULE.sore);
  return `${pagi},${sore}`;
}

export function formatDailySchedule(value?: string | null) {
  const schedule = parseDailySchedule(value);
  return `Pagi ${schedule.pagi} dan Sore ${schedule.sore}`;
}

export const DEFAULT_ACTIVE_DAYS = [1, 2, 3, 4, 5, 6]; // Mon-Sat (0=Sun, 6=Sat)

export function parseActiveDays(value?: string | null): number[] {
  const raw = (value || '').trim();
  if (!raw) return [...DEFAULT_ACTIVE_DAYS];
  const parsed = raw
    .split(',')
    .map((v) => parseInt(v.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return parsed.length > 0 ? Array.from(new Set(parsed)).sort((a, b) => a - b) : [...DEFAULT_ACTIVE_DAYS];
}

export function serializeActiveDays(days: number[]): string {
  const clean = Array.from(new Set(days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b);
  return clean.length > 0 ? clean.join(',') : DEFAULT_ACTIVE_DAYS.join(',');
}

export function isActiveWeekday(weekday: number, activeDaysStr?: string | null): boolean {
  return parseActiveDays(activeDaysStr).includes(weekday);
}
