// Run: npx tsx lib/box-deck.check.ts
// Dependency-free checks for boxTermIds in lib/spaced-repetition.ts.

import type { UserProgress } from '../types';
import { boxTermIds, getBoxDistribution } from './spaced-repetition';

let passed = 0;

function assertArrayEqual(actual: readonly string[], expected: readonly string[], label: string): void {
  if (
    actual.length !== expected.length ||
    actual.some((item, index) => item !== expected[index])
  ) {
    throw new Error(
      `${label}: expected [${expected.join(', ')}], got [${actual.join(', ')}]`
    );
  }
  passed += 1;
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

function makeProgress(
  termId: string,
  box: number,
  nextReview: number,
  timesSeen = 1
): UserProgress {
  return {
    termId,
    box: box as UserProgress['box'],
    lastSeen: 1_000,
    nextReview,
    timesCorrect: timesSeen > 0 && box > 1 ? 1 : 0,
    timesSeen,
  };
}

// 1. Empty progress returns [] for boxes 1..5
const emptyProgress: Record<string, UserProgress> = {};
for (const box of [1, 2, 3, 4, 5]) {
  assertArrayEqual(boxTermIds(emptyProgress, box), [], `empty progress box ${box}`);
}

// 2. Invalid boxes return [] even with populated progress
const sampleProgress: Record<string, UserProgress> = {
  'term-b1': makeProgress('term-b1', 1, 100, 1),
  'term-b2': makeProgress('term-b2', 2, 200, 2),
  'term-b3': makeProgress('term-b3', 3, 300, 3),
  'term-b4': makeProgress('term-b4', 4, 400, 4),
  'term-b5': makeProgress('term-b5', 5, 500, 5),
};
const invalidBoxes = [
  0,
  -1,
  6,
  1.5,
  2.9,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];
for (const badBox of invalidBoxes) {
  assertArrayEqual(
    boxTermIds(sampleProgress, badBox),
    [],
    `invalid box ${String(badBox)}`
  );
}

// 3. Box filtering across 1..5 excludes unseen entries (timesSeen: 0)
const filteredProgress: Record<string, UserProgress> = {
  'unseen-b1': makeProgress('unseen-b1', 1, 10, 0),
  'unseen-b3': makeProgress('unseen-b3', 3, 10, 0),
  'seen-b1': makeProgress('seen-b1', 1, 50, 1),
  'seen-b2': makeProgress('seen-b2', 2, 60, 1),
  'seen-b3': makeProgress('seen-b3', 3, 70, 2),
  'seen-b4': makeProgress('seen-b4', 4, 80, 3),
  'seen-b5': makeProgress('seen-b5', 5, 90, 4),
};
assertArrayEqual(boxTermIds(filteredProgress, 1), ['seen-b1'], 'box 1 excludes unseen');
assertArrayEqual(boxTermIds(filteredProgress, 2), ['seen-b2'], 'box 2 match');
assertArrayEqual(boxTermIds(filteredProgress, 3), ['seen-b3'], 'box 3 excludes unseen');
assertArrayEqual(boxTermIds(filteredProgress, 4), ['seen-b4'], 'box 4 match');
assertArrayEqual(boxTermIds(filteredProgress, 5), ['seen-b5'], 'box 5 match');

// 4. Sorting by nextReview ascending regardless of insertion order
const nextReviewProgress: Record<string, UserProgress> = {
  't-late': makeProgress('t-late', 2, 5_000, 2),
  't-early': makeProgress('t-early', 2, 1_000, 2),
  't-mid': makeProgress('t-mid', 2, 3_000, 2),
  't-other-box': makeProgress('t-other-box', 3, 500, 3),
};
assertArrayEqual(
  boxTermIds(nextReviewProgress, 2),
  ['t-early', 't-mid', 't-late'],
  'sort by nextReview ascending'
);

// 5. Equal nextReview tie-breaking by termId ascending regardless of insertion order
const tieBreakProgress: Record<string, UserProgress> = {
  'ngsl-0010': makeProgress('ngsl-0010', 4, 2_000, 3),
  'ngsl-0002': makeProgress('ngsl-0002', 4, 2_000, 3),
  'api': makeProgress('api', 4, 2_000, 3),
  'ngsl-0001': makeProgress('ngsl-0001', 4, 2_000, 3),
  'earlier': makeProgress('earlier', 4, 1_500, 3),
};
assertArrayEqual(
  boxTermIds(tieBreakProgress, 4),
  ['earlier', 'api', 'ngsl-0001', 'ngsl-0002', 'ngsl-0010'],
  'tie-break equal nextReview by termId ascending'
);

// 6. Non-finite nextReview placed after finite timestamps and tie-broken by termId
const nonFiniteProgress: Record<string, UserProgress> = {
  'nf-z': makeProgress('nf-z', 3, Number.NaN, 2),
  'finite-2': makeProgress('finite-2', 3, 9_000, 2),
  'nf-a': makeProgress('nf-a', 3, Number.POSITIVE_INFINITY, 2),
  'finite-1': makeProgress('finite-1', 3, 1_000, 2),
};
assertArrayEqual(
  boxTermIds(nonFiniteProgress, 3),
  ['finite-1', 'finite-2', 'nf-a', 'nf-z'],
  'non-finite nextReview ordered after finite and tie-broken by termId'
);

// 7. Corrupted box values normalize into box 1 and match getBoxDistribution counts across 1..5
const corruptedProgress: Record<string, UserProgress> = {
  'bad-zero': makeProgress('bad-zero', 0, 200, 1),
  'bad-neg': makeProgress('bad-neg', -2, 100, 1),
  'bad-high': makeProgress('bad-high', 99, 300, 1),
  'bad-nan': makeProgress('bad-nan', Number.NaN, 400, 1),
  'bad-dec': makeProgress('bad-dec', 2.5, 50, 1),
  'valid-b2': makeProgress('valid-b2', 2, 100, 2),
  'valid-b5': makeProgress('valid-b5', 5, 100, 5),
  'unseen-bad': makeProgress('unseen-bad', 99, 10, 0),
};
assertArrayEqual(
  boxTermIds(corruptedProgress, 1),
  ['bad-dec', 'bad-neg', 'bad-zero', 'bad-high', 'bad-nan'],
  'corrupted boxes normalize to box 1'
);
const dist = getBoxDistribution(Object.values(corruptedProgress));
for (const box of [1, 2, 3, 4, 5]) {
  assertEqual(
    boxTermIds(corruptedProgress, box).length,
    dist[box - 1],
    `getBoxDistribution parity for box ${box}`
  );
}

// 8. Deep-frozen input immutability & returned array isolation
const frozenProgress = Object.freeze({
  b: Object.freeze(makeProgress('b', 2, 200, 1)),
  a: Object.freeze(makeProgress('a', 2, 100, 1)),
  c: Object.freeze(makeProgress('c', 1, 50, 1)),
});
const firstResult = boxTermIds(frozenProgress, 2);
firstResult.push('mutated-entry');
const secondResult = boxTermIds(frozenProgress, 2);
if (
  secondResult.length !== 2 ||
  secondResult[0] !== 'a' ||
  secondResult[1] !== 'b' ||
  frozenProgress.a.box !== 2 ||
  frozenProgress.b.nextReview !== 200 ||
  Object.keys(frozenProgress).length !== 3
) {
  throw new Error('immutability check failed');
}
passed += 1;

console.log(`box-deck: ${passed} checks passed`);
