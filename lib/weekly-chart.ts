import { getLocalDateString } from './date-utils';

export type ChartPeriod = 'daily' | 'weekly' | 'monthly';

export interface ChartDailyStat {
  date: string;
  swipes: number;
  quizCorrect: number;
}

export interface ChartBucket {
  swipes: number;
  quizCorrect: number;
}

function toLocalNoon(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
}

export function parseLocalDate(dateStr: string): Date | null {
  const parts = dateStr.split('-');
  if (parts.length !== 3 || !parts.every((part) => /^\d+$/.test(part))) {
    return null;
  }

  const [year, month, day] = parts.map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

export function getLocalWeekStartKey(date: Date): string {
  const normalized = toLocalNoon(date);
  normalized.setDate(normalized.getDate() - normalized.getDay());
  return getLocalDateString(normalized.getTime());
}

export function getWeekStartKeyFromDateString(dateStr: string): string | null {
  const parsed = parseLocalDate(dateStr);
  return parsed ? getLocalWeekStartKey(parsed) : null;
}

export function getChartDateRange(period: ChartPeriod, now: Date = new Date()): string[] {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const count = period === 'daily' ? 7 : period === 'weekly' ? 4 : 6;
  const keys: string[] = [];

  if (period === 'daily') {
    const base = toLocalNoon(safeNow);
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(base.getTime());
      d.setDate(d.getDate() - i);
      keys.push(getLocalDateString(d.getTime()));
    }
  } else if (period === 'weekly') {
    const base = toLocalNoon(safeNow);
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(base.getTime());
      d.setDate(d.getDate() - i * 7);
      keys.push(getLocalWeekStartKey(d));
    }
  } else {
    for (let i = count - 1; i >= 0; i--) {
      const d = toLocalNoon(safeNow);
      d.setDate(1);
      d.setMonth(d.getMonth() - i);
      keys.push(getLocalDateString(d.getTime()).slice(0, 7));
    }
  }

  return keys;
}

export function buildChartStatsMap(
  dailyStats: readonly ChartDailyStat[],
  period: ChartPeriod,
): Record<string, ChartBucket> {
  const map: Record<string, ChartBucket> = {};

  for (const s of dailyStats) {
    let key: string | null;
    if (period === 'monthly') {
      const parsed = parseLocalDate(s.date);
      key = parsed ? getLocalDateString(parsed.getTime()).slice(0, 7) : null;
    } else if (period === 'weekly') {
      key = getWeekStartKeyFromDateString(s.date);
    } else {
      const parsed = parseLocalDate(s.date);
      key = parsed ? getLocalDateString(parsed.getTime()) : null;
    }

    if (!key) continue;
    if (!map[key]) map[key] = { swipes: 0, quizCorrect: 0 };
    map[key].swipes += s.swipes;
    map[key].quizCorrect += s.quizCorrect;
  }

  return map;
}
