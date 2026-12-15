import { resolveStreakRefresh, streakAfterLoad } from './date-utils';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

// 1. Same day (difference === 0): no change (null)
assertEqual(
  resolveStreakRefresh(5, '2026-12-15', '2026-12-15'),
  null,
  'same day keeps positive streak unchanged',
);
assertEqual(
  resolveStreakRefresh(1, '2026-12-15', '2026-12-15'),
  null,
  'same day keeps streak=1 unchanged',
);

// 2. Yesterday (difference === 1): no change (null), including month/year/leap boundaries
assertEqual(
  resolveStreakRefresh(5, '2026-12-14', '2026-12-15'),
  null,
  'yesterday keeps streak unchanged',
);
assertEqual(
  resolveStreakRefresh(3, '2026-11-30', '2026-12-01'),
  null,
  'yesterday across month rollover keeps streak unchanged',
);
assertEqual(
  resolveStreakRefresh(7, '2025-12-31', '2026-01-01'),
  null,
  'yesterday across year rollover keeps streak unchanged',
);
assertEqual(
  resolveStreakRefresh(4, '2024-02-28', '2024-02-29'),
  null,
  'yesterday into leap day keeps streak unchanged',
);
assertEqual(
  resolveStreakRefresh(4, '2024-02-29', '2024-03-01'),
  null,
  'yesterday from leap day to March 1 keeps streak unchanged',
);
assertEqual(
  resolveStreakRefresh(4, '2025-02-28', '2025-03-01'),
  null,
  'yesterday across non-leap Feb->Mar keeps streak unchanged',
);

// 3. 2+ days ago (difference >= 2): resets positive streak to 0
assertEqual(
  resolveStreakRefresh(5, '2026-12-13', '2026-12-15'),
  0,
  'exactly 2 days ago resets streak=5 to 0',
);
assertEqual(
  resolveStreakRefresh(1, '2026-12-13', '2026-12-15'),
  0,
  'exactly 2 days ago resets streak=1 to 0',
);
assertEqual(
  resolveStreakRefresh(42, '2026-11-01', '2026-12-15'),
  0,
  'long gap resets streak=42 to 0',
);
assertEqual(
  resolveStreakRefresh(9, '2025-12-30', '2026-01-01'),
  0,
  '2 days ago across year rollover resets streak to 0',
);
assertEqual(
  resolveStreakRefresh(6, '2024-02-28', '2024-03-01'),
  0,
  '2 days ago across leap year resets streak to 0',
);
assertEqual(
  resolveStreakRefresh(6, '2025-02-27', '2025-03-01'),
  0,
  '2 days ago across non-leap year resets streak to 0',
);

// 4. Missing or empty date: no change (null)
assertEqual(
  resolveStreakRefresh(5, null, '2026-12-15'),
  null,
  'missing lastActiveDate (null) keeps positive streak unchanged',
);
assertEqual(
  resolveStreakRefresh(0, null, '2026-12-15'),
  null,
  'missing lastActiveDate (null) with streak=0 returns null',
);
assertEqual(
  resolveStreakRefresh(5, '', '2026-12-15'),
  null,
  'empty lastActiveDate keeps positive streak unchanged',
);

// 5. Future date (clock skew): no change (null)
assertEqual(
  resolveStreakRefresh(5, '2026-12-16', '2026-12-15'),
  null,
  '1-day future clock skew returns null',
);
assertEqual(
  resolveStreakRefresh(12, '2027-06-01', '2026-12-15'),
  null,
  'far future clock skew returns null',
);

// 6. Streak already 0: never writes (always null)
assertEqual(
  resolveStreakRefresh(0, '2026-12-15', '2026-12-15'),
  null,
  'streak already 0 on same day returns null',
);
assertEqual(
  resolveStreakRefresh(0, '2026-12-14', '2026-12-15'),
  null,
  'streak already 0 on yesterday returns null',
);
assertEqual(
  resolveStreakRefresh(0, '2026-12-10', '2026-12-15'),
  null,
  'streak already 0 after 2+ days returns null',
);
assertEqual(
  resolveStreakRefresh(0, '2026-12-16', '2026-12-15'),
  null,
  'streak already 0 with future date returns null',
);

// 7. Defensive invalid inputs: no change (null)
assertEqual(
  resolveStreakRefresh(-2, '2026-12-10', '2026-12-15'),
  null,
  'negative streak returns null',
);
assertEqual(
  resolveStreakRefresh(Number.NaN, '2026-12-10', '2026-12-15'),
  null,
  'NaN streak returns null',
);
assertEqual(
  resolveStreakRefresh(Number.POSITIVE_INFINITY, '2026-12-10', '2026-12-15'),
  null,
  'Infinity streak returns null',
);
assertEqual(
  resolveStreakRefresh(5, 'invalid', '2026-12-15'),
  null,
  'malformed lastActiveDate returns null',
);

// 8. Parity with streakAfterLoad for positive streaks
const parityCases: Array<{ streak: number; lastActiveDate: string | null; today: string }> = [
  { streak: 5, lastActiveDate: '2026-12-15', today: '2026-12-15' },
  { streak: 5, lastActiveDate: '2026-12-14', today: '2026-12-15' },
  { streak: 5, lastActiveDate: '2026-12-13', today: '2026-12-15' },
  { streak: 5, lastActiveDate: null, today: '2026-12-15' },
  { streak: 5, lastActiveDate: '2026-12-16', today: '2026-12-15' },
];

for (const c of parityCases) {
  const refreshed = resolveStreakRefresh(c.streak, c.lastActiveDate, c.today);
  const resolved = refreshed === null ? c.streak : refreshed;
  assertEqual(
    resolved,
    streakAfterLoad(c.streak, c.lastActiveDate, c.today),
    `parity with streakAfterLoad for (${c.streak}, ${String(c.lastActiveDate)}, ${c.today})`,
  );
}

console.log(`streak-refresh: ${passed} checks passed`);
