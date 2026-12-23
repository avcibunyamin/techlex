import { getLocalDateString } from './date-utils';

export interface DailyStatEntry {
  date: string;
  swipes: number;
  quizCorrect: number;
  newTerms: number;
}

export type DailyStatField = 'swipes' | 'quizCorrect' | 'newTerms';

export interface TodayActivitySummary {
  date: string;
  swipes: number;
  newTerms: number;
  quizCorrect: number;
  hasActivity: boolean;
}

function clampCount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** Resolve today's activity counts from dailyStats without mutating the input array. */
export function getTodayActivity(
  dailyStats: readonly DailyStatEntry[],
  now: number | string = Date.now(),
): TodayActivitySummary {
  const today = typeof now === 'string' ? now : getLocalDateString(now);
  const entry = dailyStats.find((stat) => stat.date === today);
  const swipes = entry ? clampCount(entry.swipes) : 0;
  const newTerms = entry ? clampCount(entry.newTerms) : 0;
  const quizCorrect = entry ? clampCount(entry.quizCorrect) : 0;

  return {
    date: today,
    swipes,
    newTerms,
    quizCorrect,
    hasActivity: swipes > 0 || newTerms > 0 || quizCorrect > 0,
  };
}

/** Return the highest valid streak between the current streak and recorded longestStreak. */
export function resolveLongestStreak(streak: number, longestStreak: number): number {
  return Math.max(clampCount(streak), clampCount(longestStreak));
}

/**
 * Decrement a stat field on `today`'s entry without dropping below 0 or mutating inputs.
 * Leaves the list unchanged when `today` has no entry or `amount <= 0` / non-finite.
 */
export function decrementDailyStat(
  dailyStats: readonly DailyStatEntry[],
  today: string,
  field: DailyStatField,
  amount = 1,
): DailyStatEntry[] {
  const delta = clampCount(amount);
  if (delta <= 0) return [...dailyStats];

  const index = dailyStats.findIndex((stat) => stat.date === today);
  if (index === -1) return [...dailyStats];

  const entry = dailyStats[index];
  const current = clampCount(entry[field]);
  const nextValue = Math.max(0, current - delta);
  if (nextValue === entry[field]) return [...dailyStats];

  return dailyStats.map((stat, i) =>
    i === index ? { ...stat, [field]: nextValue } : stat,
  );
}

/** The monthly chart shows this month and the five before it: at most 184 days. */
export const MAX_DAILY_STATS_DAYS = 184;

/**
 * Increment a stat field on `today`'s entry without mutating the input array or entries.
 * Appends a new entry when `today` is absent and keeps at most `maxDays` most recent entries.
 */
export function incrementDailyStat(
  dailyStats: readonly DailyStatEntry[],
  today: string,
  field: DailyStatField,
  amount = 1,
  maxDays = MAX_DAILY_STATS_DAYS,
): DailyStatEntry[] {
  const delta = Number.isFinite(amount) ? amount : 0;
  const index = dailyStats.findIndex((stat) => stat.date === today);

  let next: DailyStatEntry[];
  if (index === -1) {
    next = [
      ...dailyStats,
      {
        date: today,
        swipes: field === 'swipes' ? delta : 0,
        quizCorrect: field === 'quizCorrect' ? delta : 0,
        newTerms: field === 'newTerms' ? delta : 0,
      },
    ];
  } else {
    next = dailyStats.map((stat, i) =>
      i === index ? { ...stat, [field]: stat[field] + delta } : stat,
    );
  }

  return next.length > maxDays ? next.slice(-maxDays) : next;
}
