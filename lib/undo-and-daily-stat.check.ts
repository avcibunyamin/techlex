// Run: npx tsx lib/undo-and-daily-stat.check.ts
// Dependency-free checks for resolveStreakAfterUndo and incrementDailyStat.

import { resolveStreakAfterUndo, streakAfterStudy, type StreakSnapshot } from './date-utils';

// A phone whose clock ran two days ahead for a moment had its streak ended; studying today is a streak of one again.
if (streakAfterStudy(0, '2026-05-10', '2026-05-10') !== 1 || streakAfterStudy(4, '2026-05-10', '2026-05-10') !== 4) throw new Error('studying today leaves a streak of at least one');
import { incrementDailyStat, MAX_DAILY_STATS_DAYS, type DailyStatEntry } from './daily-activity';
import { getLocalDateString } from './date-utils';
import { buildChartStatsMap, getChartDateRange } from './weekly-chart';

let passed = 0;

function expectEqual(actual: unknown, expected: unknown, name: string): void {
  if (actual !== expected) {
    throw new Error(`${name}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function expectSnapshot(actual: StreakSnapshot, expected: StreakSnapshot, name: string): void {
  expectEqual(actual.streak, expected.streak, `${name} (streak)`);
  expectEqual(actual.longestStreak, expected.longestStreak, `${name} (longestStreak)`);
  expectEqual(actual.lastActiveDate, expected.lastActiveDate, `${name} (lastActiveDate)`);
}

check('resolveStreakAfterUndo preserves current state when previous snapshot is omitted', () => {
  const current: StreakSnapshot = { streak: 4, longestStreak: 4, lastActiveDate: '2026-12-22' };
  const result = resolveStreakAfterUndo(current, undefined, '2026-12-22', 0);
  expectSnapshot(result, current, 'undefined previous');
});

check('resolveStreakAfterUndo restores yesterday streak and longestStreak on first swipe undo', () => {
  const today = '2026-12-22';
  const yesterday = '2026-12-21';

  const prevRecord: StreakSnapshot = { streak: 3, longestStreak: 3, lastActiveDate: yesterday };
  const afterRecordSwipe: StreakSnapshot = {
    streak: streakAfterStudy(prevRecord.streak, prevRecord.lastActiveDate, today),
    longestStreak: Math.max(prevRecord.longestStreak, 4),
    lastActiveDate: today,
  };
  expectSnapshot(
    resolveStreakAfterUndo(afterRecordSwipe, prevRecord, today, 0),
    prevRecord,
    'yesterday record streak restored'
  );

  const prevLower: StreakSnapshot = { streak: 3, longestStreak: 10, lastActiveDate: yesterday };
  const afterLowerSwipe: StreakSnapshot = {
    streak: streakAfterStudy(prevLower.streak, prevLower.lastActiveDate, today),
    longestStreak: Math.max(prevLower.longestStreak, 4),
    lastActiveDate: today,
  };
  expectSnapshot(
    resolveStreakAfterUndo(afterLowerSwipe, prevLower, today, 0),
    prevLower,
    'yesterday lower streak restored with higher longestStreak'
  );
});

check('resolveStreakAfterUndo returns streak 0 when previous streak was broken', () => {
  const today = '2026-12-22';
  const oldDate = '2026-12-15';

  // Already refreshed to 0 before swipe
  const prevZeroed: StreakSnapshot = { streak: 0, longestStreak: 7, lastActiveDate: oldDate };
  const afterZeroedSwipe: StreakSnapshot = {
    streak: streakAfterStudy(prevZeroed.streak, prevZeroed.lastActiveDate, today),
    longestStreak: prevZeroed.longestStreak,
    lastActiveDate: today,
  };
  expectSnapshot(
    resolveStreakAfterUndo(afterZeroedSwipe, prevZeroed, today, 0),
    { streak: 0, longestStreak: 7, lastActiveDate: oldDate },
    'already zeroed broken streak'
  );

  // Un-refreshed stale streak > 0 from 7 days ago
  const prevStale: StreakSnapshot = { streak: 5, longestStreak: 7, lastActiveDate: oldDate };
  const afterStaleSwipe: StreakSnapshot = {
    streak: streakAfterStudy(prevStale.streak, prevStale.lastActiveDate, today),
    longestStreak: prevStale.longestStreak,
    lastActiveDate: today,
  };
  expectSnapshot(
    resolveStreakAfterUndo(afterStaleSwipe, prevStale, today, 0),
    { streak: 0, longestStreak: 7, lastActiveDate: oldDate },
    'stale broken streak normalized to 0'
  );
});

check('resolveStreakAfterUndo restores null lastActiveDate for brand-new user', () => {
  const today = '2026-12-22';
  const prev: StreakSnapshot = { streak: 0, longestStreak: 0, lastActiveDate: null };
  const afterFirstSwipe: StreakSnapshot = {
    streak: streakAfterStudy(prev.streak, prev.lastActiveDate, today),
    longestStreak: 1,
    lastActiveDate: today,
  };
  expectSnapshot(
    resolveStreakAfterUndo(afterFirstSwipe, prev, today, 0),
    prev,
    'brand-new user restored'
  );
});

check('resolveStreakAfterUndo keeps today streak on second swipe undo or when todayCount remains > 0', () => {
  const today = '2026-12-22';
  const prevSameDay: StreakSnapshot = { streak: 4, longestStreak: 4, lastActiveDate: today };
  const currentSameDay: StreakSnapshot = { streak: 4, longestStreak: 4, lastActiveDate: today };
  expectSnapshot(
    resolveStreakAfterUndo(currentSameDay, prevSameDay, today, 1),
    currentSameDay,
    'second swipe of the day'
  );

  const prevYesterday: StreakSnapshot = { streak: 3, longestStreak: 3, lastActiveDate: '2026-12-21' };
  const currentWithRemaining: StreakSnapshot = { streak: 4, longestStreak: 4, lastActiveDate: today };
  expectSnapshot(
    resolveStreakAfterUndo(currentWithRemaining, prevYesterday, today, 1),
    currentWithRemaining,
    'remaining today activity prevents rollback'
  );
});

check('incrementDailyStat updates existing entry without mutating frozen inputs', () => {
  const entry1: DailyStatEntry = Object.freeze({ date: '2026-12-21', swipes: 3, quizCorrect: 1, newTerms: 2 });
  const entry2: DailyStatEntry = Object.freeze({ date: '2026-12-22', swipes: 5, quizCorrect: 2, newTerms: 1 });
  const input = Object.freeze([entry1, entry2]);

  const result = incrementDailyStat(input, '2026-12-22', 'swipes', 2);
  expectEqual(result.length, 2, 'length unchanged');
  expectEqual(result[0], entry1, 'untouched entry reused');
  if (result[1] === entry2) {
    throw new Error('updated entry must be a new copy');
  }
  expectEqual(result[1].swipes, 7, 'swipes incremented');
  expectEqual(result[1].quizCorrect, 2, 'quizCorrect preserved');
  expectEqual(result[1].newTerms, 1, 'newTerms preserved');
  expectEqual(entry2.swipes, 5, 'original frozen entry untouched');
});

check('incrementDailyStat appends new day entry without mutating frozen inputs', () => {
  const entry1: DailyStatEntry = Object.freeze({ date: '2026-12-21', swipes: 3, quizCorrect: 1, newTerms: 2 });
  const input = Object.freeze([entry1]);

  const result = incrementDailyStat(input, '2026-12-22', 'quizCorrect', 4);
  expectEqual(result.length, 2, 'appended new entry');
  expectEqual(input.length, 1, 'input length unchanged');
  expectEqual(result[1].date, '2026-12-22', 'new date');
  expectEqual(result[1].swipes, 0, 'new swipes 0');
  expectEqual(result[1].quizCorrect, 4, 'new quizCorrect 4');
  expectEqual(result[1].newTerms, 0, 'new newTerms 0');
});

check('incrementDailyStat caps history at MAX_DAILY_STATS_DAYS keeping most recent entries', () => {
  const existing: DailyStatEntry[] = Array.from({ length: MAX_DAILY_STATS_DAYS }, (_, i) =>
    Object.freeze({
      date: `day-${String(i + 1).padStart(3, '0')}`,
      swipes: i + 1,
      quizCorrect: 0,
      newTerms: 0,
    })
  );
  const frozen = Object.freeze(existing);

  const result = incrementDailyStat(frozen, 'day-new', 'newTerms', 1);
  expectEqual(result.length, MAX_DAILY_STATS_DAYS, 'capped at MAX_DAILY_STATS_DAYS entries');
  expectEqual(result[0].date, 'day-002', 'oldest entry dropped');
  expectEqual(result[result.length - 1].date, 'day-new', 'newest entry kept');
  expectEqual(result[result.length - 1].newTerms, 1, 'newest entry field set');
});

check('every month of the monthly chart keeps its full total for someone who studies every day', () => {
  let stats: DailyStatEntry[] = [];
  const studied: Record<string, number> = {};
  for (let i = 0; i < 760; i += 1) {
    const now = new Date(2026, 0, 1 + i, 12);
    const day = getLocalDateString(now.getTime());
    stats = incrementDailyStat(stats, day, 'swipes', 10);
    studied[day.slice(0, 7)] = (studied[day.slice(0, 7)] ?? 0) + 10;
    const shown = buildChartStatsMap(stats, 'monthly');
    for (const month of getChartDateRange('monthly', now)) {
      expectEqual(shown[month]?.swipes ?? 0, studied[month] ?? 0, `${month} seen on ${day}`);
    }
  }
});

check('incrementDailyStat ignores non-finite amount without introducing NaN', () => {
  const entry: DailyStatEntry = Object.freeze({ date: '2026-12-22', swipes: 5, quizCorrect: 1, newTerms: 0 });
  const input = Object.freeze([entry]);

  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const updated = incrementDailyStat(input, '2026-12-22', 'swipes', bad);
    expectEqual(updated[0].swipes, 5, `existing unchanged for ${String(bad)}`);
    const appended = incrementDailyStat(input, '2026-12-23', 'swipes', bad);
    expectEqual(appended[1].swipes, 0, `new entry uses 0 for ${String(bad)}`);
  }
});

console.log(`undo-and-daily-stat: ${passed} checks passed`);
