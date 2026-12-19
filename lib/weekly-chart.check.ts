import { getLocalDateString } from './date-utils';
import {
  buildChartStatsMap,
  getChartDateRange,
  getLocalWeekStartKey,
  getWeekStartKeyFromDateString,
  parseLocalDate,
} from './weekly-chart';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

function assertDeepEqual<T>(actual: T, expected: T, label: string): void {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(`${label}: expected ${expectedJson}, got ${actualJson}`);
  }
  passed += 1;
}

// 1. Dec 31 monthly range produces 6 distinct consecutive months without skipping November
const dec31Early = new Date(2026, 11, 31, 0, 30, 0);
const dec31Monthly = getChartDateRange('monthly', dec31Early);
assertDeepEqual(
  dec31Monthly,
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
  'dec31 monthly range',
);
assertEqual(new Set(dec31Monthly).size, 6, 'dec31 monthly distinct count');

// 2. Month-end dates (Mar 31, Jan 31, leap-year Mar 31) never skip February or duplicate months
const mar31Monthly = getChartDateRange('monthly', new Date(2026, 2, 31, 23, 30, 0));
assertDeepEqual(
  mar31Monthly,
  ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'],
  'mar31 monthly range',
);
assertEqual(new Set(mar31Monthly).size, 6, 'mar31 monthly distinct count');

const jan31Monthly = getChartDateRange('monthly', new Date(2026, 0, 31, 12, 0, 0));
assertDeepEqual(
  jan31Monthly,
  ['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01'],
  'jan31 monthly range',
);
assertEqual(new Set(jan31Monthly).size, 6, 'jan31 monthly distinct count');

const leapMar31Monthly = getChartDateRange('monthly', new Date(2024, 2, 31, 12, 0, 0));
assertDeepEqual(
  leapMar31Monthly,
  ['2023-10', '2023-11', '2023-12', '2024-01', '2024-02', '2024-03'],
  'leap mar31 monthly range',
);
assertEqual(new Set(leapMar31Monthly).size, 6, 'leap mar31 monthly distinct count');

// 3. Local 00:30 daily range ends on local today
const dec31Daily = getChartDateRange('daily', dec31Early);
assertDeepEqual(
  dec31Daily,
  ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  'local 00:30 daily range',
);
assertEqual(
  dec31Daily[dec31Daily.length - 1],
  getLocalDateString(dec31Early.getTime()),
  'local 00:30 daily last entry matches getLocalDateString',
);

// 4. Local 23:30 stays on same day; Jan 1 00:15 crosses year boundary cleanly
const dec31Late = new Date(2026, 11, 31, 23, 30, 0);
const dec31LateDaily = getChartDateRange('daily', dec31Late);
assertEqual(dec31LateDaily[dec31LateDaily.length - 1], '2026-12-31', 'local 23:30 daily last entry');

const jan1Early = new Date(2027, 0, 1, 0, 15, 0);
const jan1Daily = getChartDateRange('daily', jan1Early);
assertDeepEqual(
  jan1Daily,
  ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'],
  'jan1 00:15 daily range crosses year boundary',
);

// 5. Weekly range keys and statsMap keys match identically (Sunday week start)
const dec31Weekly = getChartDateRange('weekly', dec31Early);
assertDeepEqual(
  dec31Weekly,
  ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'],
  'dec31 weekly range',
);
for (const dateStr of [
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
  '2026-12-31',
  '2027-01-01',
  '2027-01-02',
]) {
  assertEqual(
    getWeekStartKeyFromDateString(dateStr),
    dec31Weekly[3],
    `week start key for ${dateStr} matches range[3]`,
  );
}
assertEqual(
  getWeekStartKeyFromDateString('2026-12-26'),
  dec31Weekly[2],
  'Saturday 2026-12-26 maps to previous Sunday 2026-12-20',
);

const weeklyStatsMap = buildChartStatsMap(
  [
    { date: '2026-12-26', swipes: 3, quizCorrect: 1 },
    { date: '2026-12-27', swipes: 4, quizCorrect: 2 },
    { date: '2026-12-31', swipes: 5, quizCorrect: 3 },
    { date: '2027-01-02', swipes: 2, quizCorrect: 1 },
    { date: '2026-02-30', swipes: 99, quizCorrect: 99 },
  ],
  'weekly',
);
assertDeepEqual(
  weeklyStatsMap,
  {
    [dec31Weekly[2]]: { swipes: 3, quizCorrect: 1 },
    [dec31Weekly[3]]: { swipes: 11, quizCorrect: 6 },
  },
  'weekly statsMap aggregates onto matching range keys and skips invalid date',
);

// 6. Sunday at local 00:30 maps to itself in both range and week start helpers
const sundayEarly = new Date(2026, 11, 27, 0, 30, 0);
assertEqual(
  getChartDateRange('weekly', sundayEarly)[3],
  '2026-12-27',
  'sunday 00:30 weekly range[3]',
);
assertEqual(getLocalWeekStartKey(sundayEarly), '2026-12-27', 'sunday 00:30 local week start');
assertEqual(
  getWeekStartKeyFromDateString('2026-12-27'),
  '2026-12-27',
  'sunday 2026-12-27 date string week start',
);

// 7. Monthly & daily aggregation and invalid date skipping
const monthlyStatsMap = buildChartStatsMap(
  [
    { date: '2026-12-01', swipes: 10, quizCorrect: 4 },
    { date: '2026-12-31', swipes: 6, quizCorrect: 2 },
    { date: '', swipes: 50, quizCorrect: 50 },
    { date: 'bad', swipes: 50, quizCorrect: 50 },
    { date: '2026-02-30', swipes: 50, quizCorrect: 50 },
  ],
  'monthly',
);
assertDeepEqual(
  monthlyStatsMap,
  { '2026-12': { swipes: 16, quizCorrect: 6 } },
  'monthly statsMap aggregates and skips invalid dates',
);

const dailyStatsMap = buildChartStatsMap(
  [
    { date: '2026-12-31', swipes: 7, quizCorrect: 3 },
    { date: '2026-12-31', swipes: 2, quizCorrect: 1 },
    { date: '2026-02-30', swipes: 10, quizCorrect: 10 },
  ],
  'daily',
);
assertDeepEqual(
  dailyStatsMap,
  { '2026-12-31': { swipes: 9, quizCorrect: 4 } },
  'daily statsMap accumulates duplicates and skips invalid date',
);

// 8. Day rollover via parseLocalDate(today) advances daily range end
const rolloverBefore = getChartDateRange('daily', parseLocalDate('2026-12-30')!);
const rolloverAfter = getChartDateRange('daily', parseLocalDate('2026-12-31')!);
assertEqual(rolloverBefore[rolloverBefore.length - 1], '2026-12-30', 'rollover before');
assertEqual(rolloverAfter[rolloverAfter.length - 1], '2026-12-31', 'rollover after');

// 9. Immutability: helpers do not mutate passed Date instance
const originalDate = new Date(2026, 11, 31, 0, 30, 0);
const originalTime = originalDate.getTime();
getChartDateRange('daily', originalDate);
getChartDateRange('weekly', originalDate);
getChartDateRange('monthly', originalDate);
getLocalWeekStartKey(originalDate);
assertEqual(originalDate.getTime(), originalTime, 'input Date is not mutated');

console.log(`weekly-chart: ${passed} checks passed`);
