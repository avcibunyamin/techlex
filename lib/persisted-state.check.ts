import { VALID_LANGUAGES, VALID_THEME_MODES, sanitizePersisted } from './persisted-state';
import type { SanitizedPersistedState } from './persisted-state';

let passed = 0;

function assert(condition: boolean, label: string): void {
  if (!condition) {
    throw new Error(`FAIL [${label}]`);
  }
  passed += 1;
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`FAIL [${label}]: expected ${e}, got ${a}`);
  }
  passed += 1;
}

// 1. Non-object roots return null
for (const [label, value] of [
  ['null', null],
  ['undefined', undefined],
  ['string', 'text'],
  ['number', 123],
  ['boolean', true],
  ['array', []],
] as const) {
  assertEqual(sanitizePersisted(value), null, `root ${label} -> null`);
}

// 2. Empty object returns clean defaults
assertEqual(
  sanitizePersisted({}),
  {
    progress: {},
    activePackId: null,
    selectedTags: [],
    language: 'tr',
    streak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    dailyGoal: undefined,
    dailyGoalUserSet: false,
    todayCount: 0,
    totalSwipes: 0,
    xp: 0,
    earnedBadges: [],
    hasCompletedOnboarding: false,
    displayName: '',
    needsCloudHydration: false,
    themeMode: 'system',
    speechRate: undefined,
    lastQuizMode: undefined,
    quizSize: undefined,
    bookmarkedIds: undefined,
    subscriptionTier: undefined,
    cancelAtPeriodEnd: undefined,
    currentPeriodEnd: undefined,
    energyLevel: undefined,
    lastEnergyRefill: undefined,
    swipeQueue: [],
    dailyStats: [],
  },
  'empty object defaults'
);

// 3. Full valid persisted record is preserved identically (including payment fields)
{
  const valid: SanitizedPersistedState = {
    progress: {
      'ngsl-0001': {
        termId: 'ngsl-0001',
        box: 3,
        lastSeen: 1700000000000,
        nextReview: 1700259200000,
        timesCorrect: 4,
        timesSeen: 5,
      },
    },
    activePackId: 'ngsl-1',
    selectedTags: ['ai-ml', 'networking'],
    language: 'en',
    streak: 7,
    longestStreak: 12,
    lastActiveDate: '2026-12-22',
    dailyGoal: 20,
    dailyGoalUserSet: true,
    todayCount: 9,
    totalSwipes: 140,
    xp: 1250,
    earnedBadges: ['first-swipe', 'week-streak'],
    hasCompletedOnboarding: true,
    displayName: 'Ada',
    needsCloudHydration: false,
    themeMode: 'dark',
    speechRate: 'slow',
    lastQuizMode: 'cloze',
    quizSize: 10,
    bookmarkedIds: ['ngsl-0001'],
    subscriptionTier: 'family',
    cancelAtPeriodEnd: true,
    currentPeriodEnd: 1800000000000,
    energyLevel: 18,
    lastEnergyRefill: 1700000001000,
    swipeQueue: [
      { id: 'evt-1', termId: 'ngsl-0001', action: 'right', timestamp: 1700000000000, userId: 'u-1' },
      { termId: 'ngsl-0002', action: 'left', timestamp: 1700000002000 },
    ],
    dailyStats: [{ date: '2026-12-22', swipes: 9, quizCorrect: 4, newTerms: 3 }],
  };
  assertEqual(sanitizePersisted(valid), valid, 'valid record preserved identically');
}

// 4. Payment fields pass through verbatim even for non-standard values
{
  const res = sanitizePersisted({
    subscriptionTier: 'custom-tier',
    cancelAtPeriodEnd: 'yes',
    currentPeriodEnd: 0,
  });
  assert(res !== null, 'payment passthrough root not null');
  assertEqual(res?.subscriptionTier, 'custom-tier', 'subscriptionTier passthrough');
  assertEqual(res?.cancelAtPeriodEnd, 'yes', 'cancelAtPeriodEnd passthrough');
  assertEqual(res?.currentPeriodEnd, 0, 'currentPeriodEnd passthrough');
}

// 5. progress skips null, number, array, string, boolean and keeps neighboring valid entries
{
  const res = sanitizePersisted({
    progress: {
      badNull: null,
      badNum: 42,
      badArr: [1, 2],
      badStr: 'oops',
      badBool: true,
      good1: {
        termId: 'good1',
        box: 2,
        lastSeen: 100,
        nextReview: 200,
        timesCorrect: 1,
        timesSeen: 2,
      },
      good2: {
        termId: 'good2',
        box: 5,
        lastSeen: 300,
        nextReview: 400,
        timesCorrect: 8,
        timesSeen: 9,
      },
    },
  });
  assertEqual(
    res?.progress,
    {
      good1: {
        termId: 'good1',
        box: 2,
        lastSeen: 100,
        nextReview: 200,
        timesCorrect: 1,
        timesSeen: 2,
      },
      good2: {
        termId: 'good2',
        box: 5,
        lastSeen: 300,
        nextReview: 400,
        timesCorrect: 8,
        timesSeen: 9,
      },
    },
    'invalid progress entries skipped, valid neighbors preserved'
  );

  assertEqual(sanitizePersisted({ progress: null })?.progress, {}, 'progress null -> {}');
  assertEqual(sanitizePersisted({ progress: [] })?.progress, {}, 'progress array -> {}');
  assertEqual(sanitizePersisted({ progress: 99 })?.progress, {}, 'progress number -> {}');
}

// 6. progress strips legacy starred and defaults non-finite/negative/out-of-range numbers
{
  const res = sanitizePersisted({
    progress: {
      legacy: {
        box: Number.NaN,
        lastSeen: Number.POSITIVE_INFINITY,
        nextReview: Number.NEGATIVE_INFINITY,
        timesCorrect: -5,
        timesSeen: 'not-a-number',
        starred: true,
      },
      badBoxHigh: {
        termId: 'badBoxHigh',
        box: 6,
        lastSeen: 10,
        nextReview: 20,
        timesCorrect: 0,
        timesSeen: 1,
      },
      badBoxFloat: {
        termId: 'badBoxFloat',
        box: 2.5,
        lastSeen: 10,
        nextReview: 20,
        timesCorrect: 0,
        timesSeen: 1,
      },
    },
  });
  assert(res !== null && !('starred' in res.progress.legacy), 'legacy starred stripped');
  assertEqual(
    res?.progress.legacy,
    {
      termId: 'legacy',
      box: 1,
      lastSeen: 0,
      nextReview: 0,
      timesCorrect: 0,
      timesSeen: 0,
    },
    'non-finite/negative progress fields default and termId falls back to key'
  );
  assertEqual(res?.progress.badBoxHigh.box, 1, 'box 6 defaults to 1');
  assertEqual(res?.progress.badBoxFloat.box, 1, 'float box defaults to 1');
}

// 7. Corrupt array fields become [] and invalid elements inside arrays are skipped
{
  for (const [label, bad] of [
    ['null', null],
    ['object', {}],
    ['string', 'x'],
    ['number', 42],
  ] as const) {
    const res = sanitizePersisted({
      selectedTags: bad,
      earnedBadges: bad,
      swipeQueue: bad,
      dailyStats: bad,
    });
    assertEqual(res?.selectedTags, [], `selectedTags ${label} -> []`);
    assertEqual(res?.earnedBadges, [], `earnedBadges ${label} -> []`);
    assertEqual(res?.swipeQueue, [], `swipeQueue ${label} -> []`);
    assertEqual(res?.dailyStats, [], `dailyStats ${label} -> []`);
  }

  const mixed = sanitizePersisted({
    selectedTags: ['ai-ml', '', '   ', null, 7, 'security'],
    earnedBadges: ['b1', false, {}, '', 'b2'],
    swipeQueue: [
      null,
      { termId: '', action: 'right', timestamp: 10 },
      { termId: 't1', action: 'up', timestamp: 10 },
      { termId: 't1', action: 'left', timestamp: Number.NaN },
      { id: 'ok-1', termId: 't2', action: 'right', timestamp: 500 },
    ],
    dailyStats: [
      null,
      { date: '', swipes: 1, quizCorrect: 0, newTerms: 0 },
      { date: '2026-12-21', swipes: -1, quizCorrect: 0, newTerms: 0 },
      { date: '2026-12-21', swipes: Number.NaN, quizCorrect: 0, newTerms: 0 },
      { date: '2026-12-22', swipes: 3, quizCorrect: 2, newTerms: 1 },
    ],
  });
  assertEqual(mixed?.selectedTags, ['ai-ml', 'security'], 'selectedTags filters invalid items');
  assertEqual(mixed?.earnedBadges, ['b1', 'b2'], 'earnedBadges filters invalid items');
  assertEqual(
    mixed?.swipeQueue,
    [{ id: 'ok-1', termId: 't2', action: 'right', timestamp: 500 }],
    'swipeQueue filters invalid items'
  );
  assertEqual(
    mixed?.dailyStats,
    [{ date: '2026-12-22', swipes: 3, quizCorrect: 2, newTerms: 1 }],
    'dailyStats filters invalid items'
  );
}

// 8. NaN, Infinity, -Infinity, negative, and non-number counters default to 0 (energy -> undefined)
{
  const badNums = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -99, '5', null];
  for (const bad of badNums) {
    const res = sanitizePersisted({
      streak: bad,
      longestStreak: bad,
      xp: bad,
      totalSwipes: bad,
      todayCount: bad,
      energyLevel: bad,
      lastEnergyRefill: bad,
    });
    assertEqual(
      {
        streak: res?.streak,
        longestStreak: res?.longestStreak,
        xp: res?.xp,
        totalSwipes: res?.totalSwipes,
        todayCount: res?.todayCount,
      },
      { streak: 0, longestStreak: 0, xp: 0, totalSwipes: 0, todayCount: 0 },
      `counters default to 0 for ${String(bad)}`
    );
    assertEqual(res?.energyLevel, undefined, `energyLevel undefined for ${String(bad)}`);
    assertEqual(res?.lastEnergyRefill, undefined, `lastEnergyRefill undefined for ${String(bad)}`);
  }

  const zeros = sanitizePersisted({
    streak: -0,
    longestStreak: 0,
    xp: 0,
    totalSwipes: 0,
    todayCount: 0,
    energyLevel: 0,
    lastEnergyRefill: 0,
  });
  assertEqual(
    {
      streak: zeros?.streak,
      energyLevel: zeros?.energyLevel,
      lastEnergyRefill: zeros?.lastEnergyRefill,
    },
    { streak: 0, energyLevel: 0, lastEnergyRefill: 0 },
    'zero values preserved (and -0 normalized to 0)'
  );
}

// 9. Unknown language defaults to 'tr'; all 10 valid languages accepted
for (const bad of ['xx', '', 123, null]) {
  assertEqual(sanitizePersisted({ language: bad })?.language, 'tr', `unknown language ${String(bad)} -> tr`);
}
for (const lang of VALID_LANGUAGES) {
  assertEqual(sanitizePersisted({ language: lang })?.language, lang, `valid language ${lang}`);
}

// 10. Unknown themeMode defaults to 'system'; all 3 valid modes accepted
for (const bad of ['amoled', '', 1, null]) {
  assertEqual(sanitizePersisted({ themeMode: bad })?.themeMode, 'system', `unknown theme ${String(bad)} -> system`);
}
for (const mode of VALID_THEME_MODES) {
  assertEqual(sanitizePersisted({ themeMode: mode })?.themeMode, mode, `valid theme ${mode}`);
}

console.log(`persisted-state: ${passed} checks passed`);
