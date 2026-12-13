// Run: npx tsx lib/daily-activity.check.ts
import { decrementDailyStat, getTodayActivity, resolveLongestStreak, type DailyStatEntry } from './daily-activity';

let passed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${name}: expected ${e}, got ${a}`);
  }
  passed += 1;
}

check('no records -> clean zero state', getTodayActivity([], '2026-05-10'), {
  date: '2026-05-10',
  swipes: 0,
  newTerms: 0,
  quizCorrect: 0,
  hasActivity: false,
});

check(
  "today's record present among multiple dates",
  getTodayActivity(
    [
      { date: '2026-05-08', swipes: 5, newTerms: 2, quizCorrect: 1 },
      { date: '2026-05-10', swipes: 14, newTerms: 6, quizCorrect: 4 },
      { date: '2026-05-09', swipes: 9, newTerms: 3, quizCorrect: 2 },
    ],
    '2026-05-10',
  ),
  {
    date: '2026-05-10',
    swipes: 14,
    newTerms: 6,
    quizCorrect: 4,
    hasActivity: true,
  },
);

check(
  "today's record with all zeros -> hasActivity false",
  getTodayActivity([{ date: '2026-05-10', swipes: 0, newTerms: 0, quizCorrect: 0 }], '2026-05-10'),
  {
    date: '2026-05-10',
    swipes: 0,
    newTerms: 0,
    quizCorrect: 0,
    hasActivity: false,
  },
);

check(
  "yesterday's record only -> does not leak into today",
  getTodayActivity([{ date: '2026-05-09', swipes: 20, newTerms: 8, quizCorrect: 7 }], '2026-05-10'),
  {
    date: '2026-05-10',
    swipes: 0,
    newTerms: 0,
    quizCorrect: 0,
    hasActivity: false,
  },
);

const boundaryStats: DailyStatEntry[] = [
  { date: '2026-05-10', swipes: 11, newTerms: 5, quizCorrect: 3 },
  { date: '2026-12-31', swipes: 7, newTerms: 2, quizCorrect: 4 },
];
const beforeMidnight = new Date(2026, 4, 10, 23, 59, 59, 999).getTime();
const atMidnight = new Date(2026, 4, 11, 0, 0, 0, 0).getTime();
const yearEnd = new Date(2026, 11, 31, 23, 59, 59, 999).getTime();
const newYearStart = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();

check(
  'day boundary: 23:59:59.999 vs 00:00:00.000 and year rollover',
  [
    getTodayActivity(boundaryStats, beforeMidnight),
    getTodayActivity(boundaryStats, atMidnight),
    getTodayActivity([...boundaryStats, { date: '2026-05-11', swipes: 1, newTerms: 1, quizCorrect: 0 }], atMidnight),
    getTodayActivity(boundaryStats, yearEnd),
    getTodayActivity(boundaryStats, newYearStart),
  ],
  [
    { date: '2026-05-10', swipes: 11, newTerms: 5, quizCorrect: 3, hasActivity: true },
    { date: '2026-05-11', swipes: 0, newTerms: 0, quizCorrect: 0, hasActivity: false },
    { date: '2026-05-11', swipes: 1, newTerms: 1, quizCorrect: 0, hasActivity: true },
    { date: '2026-12-31', swipes: 7, newTerms: 2, quizCorrect: 4, hasActivity: true },
    { date: '2027-01-01', swipes: 0, newTerms: 0, quizCorrect: 0, hasActivity: false },
  ],
);

const invalidStats: DailyStatEntry[] = [
  { date: '2026-05-10', swipes: -3, newTerms: Number.NaN, quizCorrect: 4.9 },
];
const invalidSnapshot = JSON.stringify(invalidStats);
check(
  'negative/NaN/fractional counts clamp safely without mutation',
  [getTodayActivity(invalidStats, '2026-05-10'), JSON.stringify(invalidStats)],
  [
    {
      date: '2026-05-10',
      swipes: 0,
      newTerms: 0,
      quizCorrect: 4,
      hasActivity: true,
    },
    invalidSnapshot,
  ],
);

check('resolveLongestStreak picks max and clamps invalid inputs', [
  resolveLongestStreak(0, 0),
  resolveLongestStreak(7, 4),
  resolveLongestStreak(3, 12),
  resolveLongestStreak(-2, Number.NaN),
], [0, 7, 12, 0]);

const decInput: DailyStatEntry[] = [
  { date: '2026-05-09', swipes: 9, newTerms: 3, quizCorrect: 2 },
  { date: '2026-05-10', swipes: 5, newTerms: 2, quizCorrect: 4 },
];
const decSnapshot = JSON.stringify(decInput);
const afterSwipeDec = decrementDailyStat(decInput, '2026-05-10', 'swipes', 1);
const afterBothDec = decrementDailyStat(afterSwipeDec, '2026-05-10', 'newTerms', 1);
check(
  'decrementDailyStat reduces today fields without mutating input or other days',
  [afterBothDec, JSON.stringify(decInput)],
  [
    [
      { date: '2026-05-09', swipes: 9, newTerms: 3, quizCorrect: 2 },
      { date: '2026-05-10', swipes: 4, newTerms: 1, quizCorrect: 4 },
    ],
    decSnapshot,
  ],
);

check(
  'decrementDailyStat clamps at 0 and ignores non-positive amounts',
  [
    decrementDailyStat([{ date: '2026-05-10', swipes: 0, newTerms: 1, quizCorrect: 0 }], '2026-05-10', 'swipes', 1),
    decrementDailyStat([{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }], '2026-05-10', 'swipes', 5),
    decrementDailyStat([{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }], '2026-05-10', 'swipes', 0),
    decrementDailyStat([{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }], '2026-05-10', 'swipes', -2),
    decrementDailyStat([{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }], '2026-05-10', 'swipes', Number.NaN),
  ],
  [
    [{ date: '2026-05-10', swipes: 0, newTerms: 1, quizCorrect: 0 }],
    [{ date: '2026-05-10', swipes: 0, newTerms: 1, quizCorrect: 0 }],
    [{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }],
    [{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }],
    [{ date: '2026-05-10', swipes: 2, newTerms: 1, quizCorrect: 0 }],
  ],
);

check(
  'decrementDailyStat leaves empty list and other-day records untouched',
  [
    decrementDailyStat([], '2026-05-10', 'swipes', 1),
    decrementDailyStat([{ date: '2026-05-09', swipes: 8, newTerms: 3, quizCorrect: 1 }], '2026-05-10', 'swipes', 1),
  ],
  [
    [],
    [{ date: '2026-05-09', swipes: 8, newTerms: 3, quizCorrect: 1 }],
  ],
);

console.log(`daily-activity: ${passed} checks passed`);
