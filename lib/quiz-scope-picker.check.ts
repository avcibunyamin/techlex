// Run: npx tsx lib/quiz-scope-picker.check.ts
// Dependency-free checks for lib/quiz-scope-picker.ts; exits with a thrown error on the first failure.

import {
  buildQuickQuizScope,
  buildQuickQuizScopeOptions,
  DEFAULT_MIN_ALL_QUIZ_SIZE,
  DEFAULT_MIN_SCOPED_QUIZ_SIZE,
  dedupeTermIds,
  QUICK_QUIZ_SCOPE_IDS,
  resolveSelectedQuickScope,
} from './quiz-scope-picker';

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

check('empty bookmarks option is disabled with zero ready count and null scope', () => {
  const options = buildQuickQuizScopeOptions({
    knownCount: 15,
    dueIds: ['d1', 'd2', 'd3', 'd4'],
    packIds: ['p1', 'p2', 'p3', 'p4'],
    bookmarkIds: [],
    hasActivePack: true,
    countReady: (ids) => ids.length,
  });

  expectEqual(options.map((o) => o.id).join(','), QUICK_QUIZ_SCOPE_IDS.join(','), 'option order');
  const bookmarks = options.find((o) => o.id === 'bookmarks')!;
  expectEqual(bookmarks.ids.length, 0, 'bookmarks ids length');
  expectEqual(bookmarks.readyCount, 0, 'bookmarks readyCount');
  expectEqual(bookmarks.minRequired, DEFAULT_MIN_SCOPED_QUIZ_SIZE, 'bookmarks minRequired');
  expectEqual(bookmarks.disabled, true, 'bookmarks disabled');
  expectEqual(bookmarks.disabledReason, 'notEnough', 'bookmarks disabledReason');
  expectEqual(buildQuickQuizScope(bookmarks, 'Saved'), null, 'bookmarks null scope');
});

check('below-threshold options are disabled and at-threshold options are enabled', () => {
  const below = buildQuickQuizScopeOptions({
    knownCount: 9,
    dueIds: ['d1', 'd2', 'd3'],
    packIds: ['p1', 'p2', 'p3'],
    bookmarkIds: ['b1', 'b2', 'b3'],
    hasActivePack: true,
    countReady: (ids) => ids.length,
  });

  for (const opt of below) {
    expectEqual(opt.disabled, true, `${opt.id} below disabled`);
    expectEqual(opt.disabledReason, 'notEnough', `${opt.id} below reason`);
    expectEqual(
      opt.minRequired,
      opt.id === 'all' ? DEFAULT_MIN_ALL_QUIZ_SIZE : DEFAULT_MIN_SCOPED_QUIZ_SIZE,
      `${opt.id} minRequired`
    );
  }

  const atThreshold = buildQuickQuizScopeOptions({
    knownCount: 10,
    dueIds: ['d1', 'd2', 'd3', 'd4'],
    packIds: ['p1', 'p2', 'p3', 'p4'],
    bookmarkIds: ['b1', 'b2', 'b3', 'b4'],
    hasActivePack: true,
    countReady: (ids) => ids.length,
  });

  for (const opt of atThreshold) {
    expectEqual(opt.disabled, false, `${opt.id} at threshold disabled`);
    expectEqual(opt.disabledReason, null, `${opt.id} at threshold reason`);
  }
});

check('missing active pack disables pack option with noActivePack reason', () => {
  const options = buildQuickQuizScopeOptions({
    knownCount: 20,
    dueIds: ['d1', 'd2', 'd3', 'd4'],
    packIds: ['p1', 'p2', 'p3', 'p4', 'p5'],
    bookmarkIds: ['b1', 'b2', 'b3', 'b4'],
    hasActivePack: false,
    countReady: (ids) => ids.length,
  });

  const pack = options.find((o) => o.id === 'pack')!;
  expectEqual(pack.ids.length, 0, 'pack ids ignored without active pack');
  expectEqual(pack.readyCount, 0, 'pack readyCount without active pack');
  expectEqual(pack.disabled, true, 'pack disabled');
  expectEqual(pack.disabledReason, 'noActivePack', 'pack disabledReason');
  expectEqual(buildQuickQuizScope(pack, 'Active pack'), null, 'pack null scope');
});

check('all option always returns null scope while enabled scoped options return fresh ids', () => {
  const options = buildQuickQuizScopeOptions({
    knownCount: 25,
    dueIds: ['d1', 'd2', 'd3', 'd4'],
    packIds: ['p1', 'p2', 'p3', 'p4'],
    bookmarkIds: ['b1', 'b2', 'b3', 'b4'],
    hasActivePack: true,
    countReady: (ids) => ids.length,
  });

  const all = options.find((o) => o.id === 'all')!;
  expectEqual(all.disabled, false, 'all enabled');
  expectEqual(buildQuickQuizScope(all, 'All'), null, 'all returns null scope');

  for (const [id, label] of [
    ['due', 'Due for review'],
    ['pack', 'Active pack'],
    ['bookmarks', 'Saved'],
  ] as const) {
    const opt = options.find((o) => o.id === id)!;
    const scope = buildQuickQuizScope(opt, label);
    expectEqual(scope !== null, true, `${id} scope non-null`);
    expectEqual(scope!.label, label, `${id} scope label`);
    expectEqual(scope!.ids.join(','), opt.ids.join(','), `${id} scope ids`);
    expectEqual(scope!.ids === opt.ids, false, `${id} scope ids is fresh copy`);
  }
});

check('duplicate and empty ids are deduplicated without mutating inputs', () => {
  const rawIds = ['t1', 't2', 't1', '', 't3', 't2', 't4'];
  const snapshot = [...rawIds];
  const deduped = dedupeTermIds(rawIds);

  expectEqual(deduped.join(','), 't1,t2,t3,t4', 'dedupeTermIds order');
  expectEqual(rawIds.join(','), snapshot.join(','), 'input array unchanged');

  const receivedCounts: number[] = [];
  const options = buildQuickQuizScopeOptions({
    knownCount: 10,
    dueIds: ['x1', 'x1', 'x2', '', 'x3'],
    packIds: rawIds,
    bookmarkIds: ['b1', 'b1', 'b2', 'b2', 'b3'],
    hasActivePack: true,
    countReady: (ids) => {
      receivedCounts.push(ids.length);
      return ids.length;
    },
  });

  const due = options.find((o) => o.id === 'due')!;
  const pack = options.find((o) => o.id === 'pack')!;
  const bookmarks = options.find((o) => o.id === 'bookmarks')!;

  expectEqual(receivedCounts.join(','), '3,4,3', 'countReady received deduplicated lengths');
  expectEqual(due.readyCount, 3, 'due deduplicated count');
  expectEqual(due.disabled, true, '3 unique due ids cannot pass 4-word threshold');
  expectEqual(pack.ids.join(','), 't1,t2,t3,t4', 'pack deduplicated ids');
  expectEqual(pack.disabled, false, '4 unique pack ids enabled');
  expectEqual(bookmarks.disabled, true, '3 unique bookmark ids disabled');
});

check('resolveSelectedQuickScope preserves enabled selection and falls back cleanly', () => {
  const mixed = buildQuickQuizScopeOptions({
    knownCount: 6,
    dueIds: ['d1', 'd2'],
    packIds: ['p1', 'p2', 'p3', 'p4'],
    bookmarkIds: [],
    hasActivePack: true,
    countReady: (ids) => ids.length,
  });

  expectEqual(resolveSelectedQuickScope(mixed, 'pack'), 'pack', 'preserves enabled pack');
  expectEqual(resolveSelectedQuickScope(mixed, 'all'), 'pack', 'falls back from disabled all to pack');
  expectEqual(resolveSelectedQuickScope(mixed, 'bookmarks'), 'pack', 'falls back from disabled bookmarks to pack');

  const allDisabled = buildQuickQuizScopeOptions({
    knownCount: 2,
    dueIds: ['d1'],
    packIds: [],
    bookmarkIds: [],
    hasActivePack: false,
    countReady: (ids) => ids.length,
  });

  expectEqual(resolveSelectedQuickScope(allDisabled, 'due'), 'all', 'falls back to all when none enabled');
});

console.log(`quiz-scope-picker: ${passed} checks passed`);
