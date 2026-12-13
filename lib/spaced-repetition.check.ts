// Run: npx tsx lib/spaced-repetition.check.ts
// Dependency-free checks for lib/spaced-repetition.ts; exits with a thrown error on the first failure.

import type { UserProgress } from '@/types';
import { createProgress, getStats, markKnown, markUnknown, reviewNeededTerms } from './spaced-repetition';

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

check('markKnown and markUnknown normalize out-of-range, decimal, or NaN box to 1 and keep nextReview finite', () => {
  const base = createProgress('ngsl-0001');
  const badBoxes = [0, -3, 6, 99, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

  for (const badBox of badBoxes) {
    const corrupted: UserProgress = { ...base, box: badBox as UserProgress['box'] };
    const known = markKnown(corrupted);
    expectEqual(known.box, 2, `markKnown box for ${String(badBox)}`);
    if (!Number.isFinite(known.nextReview) || known.nextReview <= known.lastSeen) {
      throw new Error(`markKnown nextReview invalid for box=${String(badBox)}: ${String(known.nextReview)}`);
    }

    const unknown = markUnknown(corrupted);
    expectEqual(unknown.box, 1, `markUnknown box for ${String(badBox)}`);
    if (!Number.isFinite(unknown.nextReview) || unknown.nextReview !== unknown.lastSeen) {
      throw new Error(`markUnknown nextReview invalid for box=${String(badBox)}: ${String(unknown.nextReview)}`);
    }
  }
});

check('valid boxes 1..5 advance up to 5 on markKnown and reset to 1 on markUnknown', () => {
  let p = createProgress('ngsl-0002');
  expectEqual(p.box, 1, 'initial box');
  for (const expectedBox of [2, 3, 4, 5, 5] as const) {
    p = markKnown(p);
    expectEqual(p.box, expectedBox, `advance to ${expectedBox}`);
    if (!Number.isFinite(p.nextReview)) throw new Error('nextReview must be finite');
  }
  p = markUnknown(p);
  expectEqual(p.box, 1, 'reset to box 1');
  if (!Number.isFinite(p.nextReview)) throw new Error('nextReview after reset must be finite');
});

check('getStats counts seen box 1 in learning and unseen box 1 in newTerms', () => {
  const unseenStats = getStats([createProgress('term-unseen')]);
  expectEqual(unseenStats.total, 1, 'unseen total');
  expectEqual(unseenStats.mastered, 0, 'unseen mastered');
  expectEqual(unseenStats.learning, 0, 'unseen learning');
  expectEqual(unseenStats.newTerms, 1, 'unseen newTerms');
  expectEqual(unseenStats.mastered + unseenStats.learning + unseenStats.newTerms, unseenStats.total, 'unseen partition sum');

  const seenBox1 = markUnknown(createProgress('term-seen-1'));
  const demotedBox1 = markUnknown(markKnown(createProgress('term-demoted')));
  const seenStats = getStats([seenBox1, demotedBox1]);
  expectEqual(seenStats.total, 2, 'seen box 1 total');
  expectEqual(seenStats.mastered, 0, 'seen box 1 mastered');
  expectEqual(seenStats.learning, 2, 'seen box 1 learning');
  expectEqual(seenStats.newTerms, 0, 'seen box 1 newTerms');
  expectEqual(seenStats.mastered + seenStats.learning + seenStats.newTerms, seenStats.total, 'seen box 1 partition sum');

  const leftSwipedBatch = Array.from({ length: 20 }, (_, i) =>
    markUnknown(createProgress(`term-left-${i}`))
  );
  const batchStats = getStats(leftSwipedBatch);
  expectEqual(batchStats.total, 20, 'batch total');
  expectEqual(batchStats.learning, 20, 'batch learning');
  expectEqual(batchStats.mastered, 0, 'batch mastered');
  expectEqual(batchStats.newTerms, 0, 'batch newTerms');
  expectEqual(batchStats.dueForReview, 20, 'batch dueForReview');
});

check('getStats partitions boxes 1..5 into newTerms, learning, and mastered with total equality', () => {
  const emptyStats = getStats([]);
  expectEqual(emptyStats.total, 0, 'empty total');
  expectEqual(emptyStats.mastered, 0, 'empty mastered');
  expectEqual(emptyStats.learning, 0, 'empty learning');
  expectEqual(emptyStats.newTerms, 0, 'empty newTerms');
  expectEqual(emptyStats.dueForReview, 0, 'empty dueForReview');

  const box1Unseen = createProgress('box1-unseen');
  const box1Seen = markUnknown(createProgress('box1-seen'));
  const box2 = markKnown(createProgress('box2'));
  const box3 = markKnown(markKnown(createProgress('box3')));
  const box4 = markKnown(markKnown(markKnown(createProgress('box4'))));
  const box5 = markKnown(markKnown(markKnown(markKnown(createProgress('box5')))));

  const mixedStats = getStats([box1Unseen, box1Seen, box2, box3, box4, box5]);
  expectEqual(mixedStats.total, 6, 'mixed total');
  expectEqual(mixedStats.newTerms, 1, 'mixed newTerms');
  expectEqual(mixedStats.learning, 3, 'mixed learning');
  expectEqual(mixedStats.mastered, 2, 'mixed mastered');
  expectEqual(mixedStats.dueForReview, 2, 'mixed dueForReview');
  expectEqual(
    mixedStats.mastered + mixedStats.learning + mixedStats.newTerms,
    mixedStats.total,
    'mixed partition sum'
  );
});

check('reviewNeededTerms filters seen box 1 across lists, deduplicates by id, and preserves first-seen order', () => {
  type TestItem = { id: string; source: 'it' | 'pack' };
  const itList: TestItem[] = [
    { id: 'it-unseen', source: 'it' },
    { id: 'it-seen', source: 'it' },
    { id: 'shared-1', source: 'it' },
    { id: 'it-box2', source: 'it' },
  ];
  const packList: TestItem[] = [
    { id: 'pack-seen', source: 'pack' },
    { id: 'shared-1', source: 'pack' },
    { id: 'pack-demoted', source: 'pack' },
    { id: 'pack-box3', source: 'pack' },
    { id: 'pack-no-progress', source: 'pack' },
  ];

  const progress: Record<string, UserProgress> = {
    'it-unseen': createProgress('it-unseen'),
    'it-seen': markUnknown(createProgress('it-seen')),
    'shared-1': markUnknown(createProgress('shared-1')),
    'it-box2': markKnown(createProgress('it-box2')),
    'pack-seen': markUnknown(createProgress('pack-seen')),
    'pack-demoted': markUnknown(markKnown(createProgress('pack-demoted'))),
    'pack-box3': markKnown(markKnown(createProgress('pack-box3'))),
  };

  const result = reviewNeededTerms([itList, packList], progress);
  expectEqual(
    result.map(item => item.id).join(','),
    'it-seen,shared-1,pack-seen,pack-demoted',
    'reviewNeededTerms order and dedup'
  );
  expectEqual(result[1].source, 'it', 'first-seen duplicate is kept');
  expectEqual(itList.length, 4, 'itList unmutated');
  expectEqual(packList.length, 5, 'packList unmutated');
});

check('reviewNeededTerms handles empty inputs and excludes unseen box 1 and boxes 2..5', () => {
  const progress: Record<string, UserProgress> = {
    unseen: createProgress('unseen'),
    box2: markKnown(createProgress('box2')),
    box3: markKnown(markKnown(createProgress('box3'))),
    box4: markKnown(markKnown(markKnown(createProgress('box4')))),
    box5: markKnown(markKnown(markKnown(markKnown(createProgress('box5'))))),
  };

  expectEqual(reviewNeededTerms([], progress).length, 0, 'empty termLists');
  expectEqual(reviewNeededTerms([[], []], progress).length, 0, 'nested empty lists');
  expectEqual(reviewNeededTerms([[{ id: 'a' }]], {}).length, 0, 'empty progress');
  expectEqual(
    reviewNeededTerms(
      [[{ id: 'unseen' }, { id: 'box2' }, { id: 'box3' }, { id: 'box4' }, { id: 'box5' }]],
      progress
    ).length,
    0,
    'excludes unseen box 1 and boxes 2..5'
  );
});

console.log(`spaced-repetition: ${passed} checks passed`);
