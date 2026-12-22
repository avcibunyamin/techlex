// Run: npx tsx lib/spaced-repetition.check.ts
// Dependency-free checks for lib/spaced-repetition.ts; exits with a thrown error on the first failure.

import type { UserProgress } from '@/types';
import {
  createProgress,
  getBoxDistribution,
  getStats,
  isDueForReview,
  markKnown,
  markUnknown,
  pickQuizCycleTermIds,
  pickQuizTermIds,
  reviewNeededTerms,
  selectPackStudyTerms,
} from './spaced-repetition';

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

check('pickQuizTermIds prioritizes due terms (lowest box, then oldest nextReview) before not-due terms and fills remaining slots from lowest boxes', () => {
  const now = 1_000_000;
  const makeProgress = (termId: string, box: UserProgress['box'], nextReview: number): UserProgress => ({
    termId,
    box,
    lastSeen: now - 20_000,
    nextReview,
    timesCorrect: box - 1,
    timesSeen: box,
  });

  const progress: Record<string, UserProgress> = {
    'due-b4': makeProgress('due-b4', 4, now - 10_000),
    'due-b2-mid': makeProgress('due-b2-mid', 2, now - 1_000),
    'due-b2-now': makeProgress('due-b2-now', 2, now),
    'due-b2-old': makeProgress('due-b2-old', 2, now - 5_000),
    'due-b1': makeProgress('due-b1', 1, now - 100),
    'notdue-b5': makeProgress('notdue-b5', 5, now + 5_000),
    'notdue-b3': makeProgress('notdue-b3', 3, now + 3_000),
    'notdue-b2': makeProgress('notdue-b2', 2, now + 2_000),
    'notdue-b1': makeProgress('notdue-b1', 1, now + 1_000),
  };

  const ids = [
    'notdue-b5',
    'due-b4',
    'notdue-b3',
    'due-b2-mid',
    'notdue-b2',
    'due-b2-now',
    'notdue-b1',
    'due-b2-old',
    'due-b1',
  ];

  const picked7 = pickQuizTermIds(ids, progress, 7, now, () => 0.5);
  expectEqual(
    picked7.join(','),
    'due-b1,due-b2-old,due-b2-mid,due-b2-now,due-b4,notdue-b1,notdue-b2',
    'due priority then lowest not-due boxes'
  );

  const picked3 = pickQuizTermIds(ids, progress, 3, now, () => 0.5);
  expectEqual(picked3.join(','), 'due-b1,due-b2-old,due-b2-mid', 'size cap truncates due list');
});

check('pickQuizTermIds places ids without progress last, deduplicates ids, and handles empty list and size bounds', () => {
  const now = 1_000_000;
  const progress: Record<string, UserProgress> = {
    'notdue-1': {
      termId: 'notdue-1',
      box: 2,
      lastSeen: now - 1_000,
      nextReview: now + 10_000,
      timesCorrect: 1,
      timesSeen: 1,
    },
    'due-1': {
      termId: 'due-1',
      box: 3,
      lastSeen: now - 5_000,
      nextReview: now - 1,
      timesCorrect: 2,
      timesSeen: 2,
    },
  };

  expectEqual(pickQuizTermIds([], progress, 10, now, () => 0.5).length, 0, 'empty ids');
  expectEqual(pickQuizTermIds(['due-1'], progress, 0, now, () => 0.5).length, 0, 'zero size');
  expectEqual(pickQuizTermIds(['due-1'], progress, -2, now, () => 0.5).length, 0, 'negative size');

  const dupIds = ['missing-1', 'notdue-1', 'due-1', 'due-1', 'notdue-1', 'missing-1', 'missing-2'];
  const picked10 = pickQuizTermIds(dupIds, progress, 10, now, () => 0.5);
  expectEqual(picked10.join(','), 'due-1,notdue-1,missing-1,missing-2', 'deduplicated with missing last');

  const picked3 = pickQuizTermIds(dupIds, progress, 3, now, () => 0.5);
  expectEqual(picked3.join(','), 'due-1,notdue-1,missing-1', 'duplicates do not consume size slots');
});

check('pickQuizTermIds is deterministic for a fixed rng, shuffles within same not-due box, and does not mutate inputs', () => {
  const now = 1_000_000;
  const makeProgress = (termId: string, box: UserProgress['box'], nextReview: number): UserProgress => ({
    termId,
    box,
    lastSeen: now - 1_000,
    nextReview,
    timesCorrect: box - 1,
    timesSeen: box,
  });

  const createRng = (seed: number) => {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  };

  const progress: Record<string, UserProgress> = {
    'due-b4': makeProgress('due-b4', 4, now - 500),
    'b2-a': makeProgress('b2-a', 2, now + 5_000),
    'b2-b': makeProgress('b2-b', 2, now + 4_000),
    'b2-c': makeProgress('b2-c', 2, now + 3_000),
    'b2-d': makeProgress('b2-d', 2, now + 2_000),
    'b3-a': makeProgress('b3-a', 3, now + 1_000),
    'b3-b': makeProgress('b3-b', 3, now + 6_000),
    'b3-c': makeProgress('b3-c', 3, now + 7_000),
  };

  const ids = ['b3-c', 'b2-d', 'b2-b', 'b3-a', 'due-b4', 'b2-a', 'b3-b', 'b2-c'];
  const idsBefore = JSON.stringify(ids);
  const progressBefore = JSON.stringify(progress);

  const run1 = pickQuizTermIds(ids, progress, 8, now, createRng(42));
  const run2 = pickQuizTermIds(ids, progress, 8, now, createRng(42));
  expectEqual(run1.join(','), run2.join(','), 'deterministic output for fixed rng');

  const zeroOrder = pickQuizTermIds(ids, progress, 8, now, () => 0);
  const highOrder = pickQuizTermIds(ids, progress, 8, now, () => 0.99);
  expectEqual(zeroOrder[0], 'due-b4', 'zero rng keeps due first');
  expectEqual(highOrder[0], 'due-b4', 'high rng keeps due first');

  const zeroBox2 = zeroOrder.slice(1, 5);
  const highBox2 = highOrder.slice(1, 5);
  if (zeroBox2.join(',') === highBox2.join(',')) {
    throw new Error('expected different rngs to shuffle within box 2');
  }
  expectEqual([...zeroBox2].sort().join(','), 'b2-a,b2-b,b2-c,b2-d', 'zero rng preserves box 2 set');
  expectEqual([...highBox2].sort().join(','), 'b2-a,b2-b,b2-c,b2-d', 'high rng preserves box 2 set');
  expectEqual([...zeroOrder.slice(5, 8)].sort().join(','), 'b3-a,b3-b,b3-c', 'box 3 follows box 2');
  expectEqual([...highOrder.slice(5, 8)].sort().join(','), 'b3-a,b3-b,b3-c', 'box 3 follows box 2');

  expectEqual(JSON.stringify(ids), idsBefore, 'ids input unmutated');
  expectEqual(JSON.stringify(progress), progressBefore, 'progress input unmutated');
});

check('getBoxDistribution returns zeros for empty input, ignores unseen items, and counts boxes 1..5', () => {
  const empty = getBoxDistribution([]);
  expectEqual(empty.length, 5, 'empty distribution length');
  expectEqual(empty.join(','), '0,0,0,0,0', 'empty distribution counts');

  const unseenOnly: UserProgress[] = [
    createProgress('unseen-1'),
    { ...createProgress('unseen-3'), box: 3 },
  ];
  expectEqual(getBoxDistribution(unseenOnly).join(','), '0,0,0,0,0', 'unseen entries ignored');

  const mixed: UserProgress[] = [
    createProgress('unseen-a'),
    { ...createProgress('unseen-b'), box: 5 },
    { ...createProgress('b1-a'), box: 1, timesSeen: 1 },
    { ...createProgress('b1-b'), box: 1, timesSeen: 3 },
    { ...createProgress('b2-a'), box: 2, timesSeen: 2 },
    { ...createProgress('b3-a'), box: 3, timesSeen: 1 },
    { ...createProgress('b3-b'), box: 3, timesSeen: 4 },
    { ...createProgress('b3-c'), box: 3, timesSeen: 2 },
    { ...createProgress('b4-a'), box: 4, timesSeen: 5 },
    { ...createProgress('b5-a'), box: 5, timesSeen: 6 },
    { ...createProgress('b5-b'), box: 5, timesSeen: 4 },
  ];
  expectEqual(getBoxDistribution(mixed).join(','), '2,1,3,1,2', 'seen entries counted across boxes 1..5');
});

check('getBoxDistribution counts corrupted boxes as box 1 and does not mutate input', () => {
  const badBoxes = [0, -3, 6, 99, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const input: UserProgress[] = [
    ...badBoxes.map((badBox, idx) => ({
      ...createProgress(`bad-${idx}`),
      box: badBox as UserProgress['box'],
      timesSeen: 1,
    })),
    {
      ...createProgress('unseen-bad'),
      box: 99 as UserProgress['box'],
      timesSeen: 0,
    },
    {
      ...createProgress('valid-b4'),
      box: 4,
      timesSeen: 2,
    },
  ];
  const boxesBefore = input.map(p => p.box);
  const seenBefore = input.map(p => p.timesSeen);
  const lengthBefore = input.length;

  expectEqual(getBoxDistribution(input).join(','), '8,0,0,1,0', 'corrupted seen boxes normalized to 1');
  expectEqual(input.length, lengthBefore, 'input array length unmutated');
  for (let i = 0; i < input.length; i += 1) {
    if (!Object.is(input[i].box, boxesBefore[i]) || !Object.is(input[i].timesSeen, seenBefore[i])) {
      throw new Error(`input mutated at index ${i}`);
    }
  }
});

check('isDueForReview treats non-finite nextReview as due and works with getStats filter', () => {
  const now = Date.now();
  const make = (id: string, nextReview: number): UserProgress => ({
    ...createProgress(id),
    box: 3,
    timesSeen: 2,
    timesCorrect: 2,
    nextReview,
  });

  expectEqual(isDueForReview(make('nan', Number.NaN)), true, 'NaN nextReview is due');
  expectEqual(isDueForReview(make('pos-inf', Number.POSITIVE_INFINITY)), true, '+Infinity nextReview is due');
  expectEqual(isDueForReview(make('neg-inf', Number.NEGATIVE_INFINITY)), true, '-Infinity nextReview is due');
  expectEqual(isDueForReview(make('past', now - 1000)), true, 'past nextReview is due');
  expectEqual(isDueForReview(make('future', now + 60_000)), false, 'future nextReview is not due');

  const stats = getStats([
    make('nan', Number.NaN),
    make('pos-inf', Number.POSITIVE_INFINITY),
    make('neg-inf', Number.NEGATIVE_INFINITY),
    make('past', now - 1000),
    make('future', now + 60_000),
  ]);
  expectEqual(stats.dueForReview, 4, 'getStats counts non-finite and past nextReview as due');
});

check('pickQuizTermIds treats non-finite nextReview as due and sorts deterministically without NaN', () => {
  const now = 1_000_000;
  const make = (termId: string, box: UserProgress['box'], nextReview: number): UserProgress => ({
    termId,
    box,
    lastSeen: now - 5_000,
    nextReview,
    timesCorrect: 1,
    timesSeen: 1,
  });

  const progress: Record<string, UserProgress> = {
    'notdue-b1': make('notdue-b1', 1, now + 10_000),
    'due-b2-nan': make('due-b2-nan', 2, Number.NaN),
    'due-b2-pinf': make('due-b2-pinf', 2, Number.POSITIVE_INFINITY),
    'due-b2-ninf': make('due-b2-ninf', 2, Number.NEGATIVE_INFINITY),
    'due-b2-finite': make('due-b2-finite', 2, now - 100),
  };

  const ids = ['notdue-b1', 'due-b2-nan', 'due-b2-pinf', 'due-b2-ninf', 'due-b2-finite'];
  const picked = pickQuizTermIds(ids, progress, 5, now, () => 0.5);
  expectEqual(picked[0], 'due-b2-finite', 'finite due term sorts before non-finite due terms in same box');
  expectEqual(picked[4], 'notdue-b1', 'not-due term sorts after all non-finite due terms');
  expectEqual([...picked.slice(1, 4)].sort().join(','), 'due-b2-nan,due-b2-ninf,due-b2-pinf', 'all non-finite nextReview terms included as due');
});

check('markKnown and markUnknown reset non-finite or negative counters to 0 before incrementing', () => {
  const badValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5, -1];
  for (const bad of badValues) {
    const corrupted: UserProgress = {
      ...createProgress('counter-test'),
      box: 2,
      timesCorrect: bad,
      timesSeen: bad,
    };

    const known = markKnown(corrupted);
    expectEqual(known.timesCorrect, 1, `markKnown timesCorrect for ${String(bad)}`);
    expectEqual(known.timesSeen, 1, `markKnown timesSeen for ${String(bad)}`);

    const unknown = markUnknown(corrupted);
    expectEqual(unknown.timesCorrect, 0, `markUnknown timesCorrect for ${String(bad)}`);
    expectEqual(unknown.timesSeen, 1, `markUnknown timesSeen for ${String(bad)}`);
  }

  const valid: UserProgress = {
    ...createProgress('counter-valid'),
    box: 2,
    timesCorrect: 3,
    timesSeen: 7,
  };
  const known = markKnown(valid);
  expectEqual(known.timesCorrect, 4, 'markKnown preserves valid timesCorrect');
  expectEqual(known.timesSeen, 8, 'markKnown preserves valid timesSeen');
  const unknown = markUnknown(valid);
  expectEqual(unknown.timesCorrect, 3, 'markUnknown preserves valid timesCorrect');
  expectEqual(unknown.timesSeen, 8, 'markUnknown increments valid timesSeen');
});

check('reviewNeededTerms uses normalizeBox and hasOwnProperty', () => {
  const progress: Record<string, UserProgress> = {
    'bad-zero': { ...createProgress('bad-zero'), box: 0 as UserProgress['box'], timesSeen: 1 },
    'bad-99': { ...createProgress('bad-99'), box: 99 as UserProgress['box'], timesSeen: 2 },
    'bad-nan': { ...createProgress('bad-nan'), box: Number.NaN as UserProgress['box'], timesSeen: 1 },
    'bad-unseen': { ...createProgress('bad-unseen'), box: 99 as UserProgress['box'], timesSeen: 0 },
    'bad-nan-seen': { ...createProgress('bad-nan-seen'), box: 1, timesSeen: Number.NaN },
    'valid-b2': { ...createProgress('valid-b2'), box: 2, timesSeen: 2 },
  };

  const terms = [
    { id: 'toString' },
    { id: 'constructor' },
    { id: 'bad-zero' },
    { id: 'bad-99' },
    { id: 'bad-nan' },
    { id: 'bad-unseen' },
    { id: 'bad-nan-seen' },
    { id: 'valid-b2' },
  ];

  const result = reviewNeededTerms([terms], progress);
  expectEqual(result.map(t => t.id).join(','), 'bad-zero,bad-99,bad-nan', 'normalized box 1 with finite positive timesSeen');
});

check('selectPackStudyTerms orders due (compareReviewTerms), then new, then not-due when includeAll is true', () => {
  const now = 1_000_000;
  const makeProg = (termId: string, box: UserProgress['box'], nextReview: number): UserProgress => ({
    termId,
    box,
    lastSeen: now - 5_000,
    nextReview,
    timesCorrect: 1,
    timesSeen: 1,
  });

  const terms = [
    { id: 'notdue-b2', rank: 1 },
    { id: 'new-r5', rank: 5 },
    { id: 'due-b3', rank: 2 },
    { id: 'toString', rank: 3 },
    { id: 'due-b1-late', rank: 4 },
    { id: 'notdue-b1', rank: 6 },
    { id: 'due-b1-early', rank: 7 },
    { id: 'due-b2-nan', rank: 8 },
    { id: 'new-r2', rank: 2 },
  ];
  const idsBefore = terms.map(t => t.id).join(',');

  const progress: Record<string, UserProgress> = {
    'notdue-b2': makeProg('notdue-b2', 2, now + 2_000),
    'due-b3': makeProg('due-b3', 3, now - 10_000),
    'due-b1-late': makeProg('due-b1-late', 1, now - 100),
    'notdue-b1': makeProg('notdue-b1', 1, now + 1_000),
    'due-b1-early': makeProg('due-b1-early', 1, now - 5_000),
    'due-b2-nan': makeProg('due-b2-nan', 2, Number.NaN),
  };

  const all = selectPackStudyTerms(terms, progress, true, now);
  expectEqual(
    all.map(t => t.id).join(','),
    'due-b1-early,due-b1-late,due-b2-nan,due-b3,new-r2,toString,new-r5,notdue-b1,notdue-b2',
    'includeAll=true orders due, fresh, then not-due'
  );

  const dueOnly = selectPackStudyTerms(terms, progress, false, now);
  expectEqual(
    dueOnly.map(t => t.id).join(','),
    'due-b1-early,due-b1-late,due-b2-nan,due-b3,new-r2,toString,new-r5',
    'includeAll=false omits not-due terms'
  );

  expectEqual(terms.map(t => t.id).join(','), idsBefore, 'selectPackStudyTerms does not mutate input');
});

check('pickQuizCycleTermIds takes remaining unseen first, refills from seen, restarts cycle, and avoids stuck words', () => {
  const now = 1_000_000;
  const knownIds = Array.from({ length: 12 }, (_, i) => `t${String(i + 1).padStart(2, '0')}`);
  const progress: Record<string, UserProgress> = {};
  for (let i = 0; i < knownIds.length; i += 1) {
    const id = knownIds[i];
    progress[id] = {
      termId: id,
      box: 2,
      lastSeen: now - 5_000,
      nextReview: now + (i + 1) * 1_000,
      timesCorrect: 1,
      timesSeen: 1,
    };
  }

  let seen = new Set<string>(['outside-scope-1']);
  const runCounts = new Map<string, number>();
  for (const id of knownIds) runCounts.set(id, 0);

  // Run 1: unseen=12 >= 10 -> picks 10 unseen, adds to seen
  const r1 = pickQuizCycleTermIds(knownIds, seen, progress, 10, now, () => 0.5);
  expectEqual(r1.pickedIds.length, 10, 'run 1 size');
  expectEqual(r1.nextSeenIds.has('outside-scope-1'), true, 'run 1 preserves outside seenId');
  for (const id of r1.pickedIds) runCounts.set(id, (runCounts.get(id) ?? 0) + 1);
  seen = r1.nextSeenIds;

  // Run 2: unseen=2 < 10 -> takes both remaining unseen + 8 seen, restarts cycle
  const remainingUnseen = knownIds.filter(id => !seen.has(id));
  expectEqual(remainingUnseen.length, 2, '2 unseen remain before run 2');
  const r2 = pickQuizCycleTermIds(knownIds, seen, progress, 10, now, () => 0.5);
  expectEqual(r2.pickedIds.length, 10, 'run 2 size');
  expectEqual(new Set(r2.pickedIds).size, 10, 'run 2 has unique ids');
  for (const id of remainingUnseen) {
    if (!r2.pickedIds.includes(id)) {
      throw new Error(`run 2 missed remaining unseen id ${id}`);
    }
  }
  expectEqual(r2.nextSeenIds.has('outside-scope-1'), true, 'run 2 cycle reset preserves outside seenId');
  expectEqual(r2.nextSeenIds.size, 1 + 8, 'run 2 resets cycle keeping only outside id and 8 refilled seen ids');
  for (const id of r2.pickedIds) runCounts.set(id, (runCounts.get(id) ?? 0) + 1);
  seen = r2.nextSeenIds;

  // Run 3..6: verify consecutive quizzes keep rotating without words getting stuck
  for (let run = 3; run <= 6; run += 1) {
    const res = pickQuizCycleTermIds(knownIds, seen, progress, 10, now, () => 0.5);
    expectEqual(res.pickedIds.length, 10, `run ${run} size`);
    expectEqual(new Set(res.pickedIds).size, 10, `run ${run} unique ids`);
    for (const id of res.pickedIds) runCounts.set(id, (runCounts.get(id) ?? 0) + 1);
    seen = res.nextSeenIds;
  }

  for (const id of knownIds) {
    const count = runCounts.get(id) ?? 0;
    if (count < 4 || count > 6) {
      throw new Error(`term ${id} appeared ${count} times across 6 runs of 10/12 (expected 4..6)`);
    }
  }
  // Specifically: every term must have been seen at least once in runs 1..2
  expectEqual(pickQuizCycleTermIds([], new Set(['a']), progress, 10, now).pickedIds.length, 0, 'empty knownIds');
  expectEqual(pickQuizCycleTermIds(['t01', 't01'], new Set(), progress, 0, now).pickedIds.length, 0, 'zero size');
});

console.log(`spaced-repetition: ${passed} checks passed`);
