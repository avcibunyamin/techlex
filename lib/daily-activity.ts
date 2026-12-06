import { getLocalDateString } from './date-utils';

export interface DailyStatEntry {
  date: string;
  swipes: number;
  quizCorrect: number;
  newTerms: number;
}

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
