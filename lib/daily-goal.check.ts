// Run: npx tsx lib/daily-goal.check.ts
// Dependency-free checks for lib/daily-goal.ts; exits with a thrown error on the first failure.

import {
  DAILY_GOAL_OPTIONS,
  DEFAULT_DAILY_GOAL,
  dailyGoalProgress,
  effectiveTodayCount,
  resolvePersistedDailyGoal,
} from './daily-goal';

function expectEqual(actual: unknown, expected: unknown, name: string): void {
  if (actual !== expected) {
    throw new Error(`${name}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

check('DAILY_GOAL_OPTIONS exposes 10, 20, 30, 50 in ascending order', () => {
  expectEqual(DAILY_GOAL_OPTIONS.join(','), '10,20,30,50', 'goal options');
  expectEqual(DEFAULT_DAILY_GOAL, 30, 'default daily goal');
});

check('missing or invalid stored goal falls back to 30', () => {
  expectEqual(resolvePersistedDailyGoal(undefined), 30, 'undefined');
  expectEqual(resolvePersistedDailyGoal(null), 30, 'null');
  expectEqual(resolvePersistedDailyGoal(0), 30, 'zero');
  expectEqual(resolvePersistedDailyGoal(-10), 30, 'negative');
  expectEqual(resolvePersistedDailyGoal(Number.NaN), 30, 'NaN');
});

check('legacy stored goal of 10 without dailyGoalUserSet migrates to 30', () => {
  expectEqual(resolvePersistedDailyGoal(10), 30, 'implicit legacy 10');
  expectEqual(resolvePersistedDailyGoal(10, false), 30, 'false flag legacy 10');
  expectEqual(resolvePersistedDailyGoal(10, undefined), 30, 'undefined flag legacy 10');
});

check('user-selected goal of 10 is preserved when dailyGoalUserSet is true', () => {
  expectEqual(resolvePersistedDailyGoal(10, true), 10, 'explicit user-set 10');
});

check('non-10 goals are preserved regardless of dailyGoalUserSet flag', () => {
  expectEqual(resolvePersistedDailyGoal(20, false), 20, '20 without flag');
  expectEqual(resolvePersistedDailyGoal(30, false), 30, '30 without flag');
  expectEqual(resolvePersistedDailyGoal(50, false), 50, '50 without flag');
  expectEqual(resolvePersistedDailyGoal(20, true), 20, '20 with flag');
  expectEqual(resolvePersistedDailyGoal(50, true), 50, '50 with flag');
});

check('dailyGoalProgress returns 0 ratio and incomplete for 0/30', () => {
  const res = dailyGoalProgress(0, 30);
  expectEqual(res.ratio, 0, '0/30 ratio');
  expectEqual(res.complete, false, '0/30 complete');
});

check('dailyGoalProgress returns 0.5 ratio and incomplete for 15/30', () => {
  const res = dailyGoalProgress(15, 30);
  expectEqual(res.ratio, 0.5, '15/30 ratio');
  expectEqual(res.complete, false, '15/30 complete');
});

check('dailyGoalProgress returns 1 ratio and complete for 30/30', () => {
  const res = dailyGoalProgress(30, 30);
  expectEqual(res.ratio, 1, '30/30 ratio');
  expectEqual(res.complete, true, '30/30 complete');
});

check('dailyGoalProgress caps ratio at 1 when exceeding goal (45/30)', () => {
  const res = dailyGoalProgress(45, 30);
  expectEqual(res.ratio, 1, '45/30 ratio');
  expectEqual(res.complete, true, '45/30 complete');
});

check('dailyGoalProgress returns 0 ratio and false for zero or invalid goal', () => {
  for (const [label, done, goal] of [
    ['0/0', 0, 0],
    ['10/0', 10, 0],
    ['10/NaN', 10, Number.NaN],
    ['10/Inf', 10, Number.POSITIVE_INFINITY],
  ] as const) {
    const res = dailyGoalProgress(done, goal);
    expectEqual(res.ratio, 0, `${label} ratio`);
    expectEqual(res.complete, false, `${label} complete`);
  }
});

check('dailyGoalProgress handles negative and fractional inputs safely', () => {
  const negDone = dailyGoalProgress(-5, 30);
  expectEqual(negDone.ratio, 0, '-5/30 ratio');
  expectEqual(negDone.complete, false, '-5/30 complete');

  const negGoal = dailyGoalProgress(10, -30);
  expectEqual(negGoal.ratio, 0, '10/-30 ratio');
  expectEqual(negGoal.complete, false, '10/-30 complete');

  const bothNeg = dailyGoalProgress(-5, -10);
  expectEqual(bothNeg.ratio, 0, '-5/-10 ratio');
  expectEqual(bothNeg.complete, false, '-5/-10 complete');

  const fracHalf = dailyGoalProgress(15.7, 30);
  expectEqual(fracHalf.ratio, 0.5, '15.7/30 ratio');
  expectEqual(fracHalf.complete, false, '15.7/30 complete');

  const fracAlmost = dailyGoalProgress(29.9, 30);
  expectEqual(fracAlmost.ratio, 29 / 30, '29.9/30 ratio');
  expectEqual(fracAlmost.complete, false, '29.9/30 complete');

  const fracDone = dailyGoalProgress(30.8, 30);
  expectEqual(fracDone.ratio, 1, '30.8/30 ratio');
  expectEqual(fracDone.complete, true, '30.8/30 complete');

  const fracGoalZero = dailyGoalProgress(10, 0.5);
  expectEqual(fracGoalZero.ratio, 0, '10/0.5 ratio');
  expectEqual(fracGoalZero.complete, false, '10/0.5 complete');

  const nanDone = dailyGoalProgress(Number.NaN, 30);
  expectEqual(nanDone.ratio, 0, 'NaN/30 ratio');
  expectEqual(nanDone.complete, false, 'NaN/30 complete');
});

check('effectiveTodayCount preserves valid counts on the same day', () => {
  expectEqual(effectiveTodayCount(12, '2026-05-10', '2026-05-10'), 12, 'same day positive');
  expectEqual(effectiveTodayCount(0, '2026-05-10', '2026-05-10'), 0, 'same day zero');
  expectEqual(effectiveTodayCount(7.9, '2026-05-10', '2026-05-10'), 7, 'same day fractional');
  expectEqual(effectiveTodayCount(-4, '2026-05-10', '2026-05-10'), 0, 'same day negative');
  expectEqual(effectiveTodayCount(Number.NaN, '2026-05-10', '2026-05-10'), 0, 'same day NaN');
  expectEqual(effectiveTodayCount(Number.POSITIVE_INFINITY, '2026-05-10', '2026-05-10'), 0, 'same day Infinity');
});

check('effectiveTodayCount resets to 0 on day change or missing lastActiveDate', () => {
  expectEqual(effectiveTodayCount(18, '2026-05-09', '2026-05-10'), 0, 'yesterday -> today');
  expectEqual(effectiveTodayCount(25, '2026-12-31', '2027-01-01'), 0, 'year rollover');
  expectEqual(effectiveTodayCount(15, null, '2026-05-10'), 0, 'null lastActiveDate');
  expectEqual(effectiveTodayCount(15, undefined, '2026-05-10'), 0, 'undefined lastActiveDate');
  expectEqual(effectiveTodayCount(15, '', '2026-05-10'), 0, 'empty lastActiveDate');
});

console.log(`daily-goal: ${passed} checks passed`);
