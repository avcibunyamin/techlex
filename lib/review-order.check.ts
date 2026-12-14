import { compareReviewTerms, ReviewOrderProgress } from './review-order';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

function assertCondition(condition: boolean, label: string): void {
  if (!condition) {
    throw new Error(`${label}: assertion failed`);
  }
  passed += 1;
}

// 1. Two new terms return 0 (4 checks)
assertEqual(compareReviewTerms(undefined, undefined), 0, 'undefined vs undefined returns 0');
assertEqual(compareReviewTerms(null, null), 0, 'null vs null returns 0');
assertEqual(compareReviewTerms(undefined, null), 0, 'undefined vs null returns 0');
assertEqual(compareReviewTerms(null, undefined), 0, 'null vs undefined returns 0');

// 2. New term comes before seen term (4 checks)
const box1Early: ReviewOrderProgress = Object.freeze({ box: 1, nextReview: 1000 });
assertEqual(Math.sign(compareReviewTerms(undefined, box1Early)), -1, 'undefined comes before seen');
assertEqual(Math.sign(compareReviewTerms(box1Early, undefined)), 1, 'seen comes after undefined');
assertEqual(Math.sign(compareReviewTerms(null, box1Early)), -1, 'null comes before seen');
assertEqual(Math.sign(compareReviewTerms(box1Early, null)), 1, 'seen comes after null');

// 3. Box ascending order (lower box wins even with later nextReview) (3 checks)
const box1Late: ReviewOrderProgress = Object.freeze({ box: 1, nextReview: 9000 });
const box2Early: ReviewOrderProgress = Object.freeze({ box: 2, nextReview: 1000 });
const box3Early: ReviewOrderProgress = Object.freeze({ box: 3, nextReview: 500 });
const box5Early: ReviewOrderProgress = Object.freeze({ box: 5, nextReview: 100 });
assertEqual(Math.sign(compareReviewTerms(box1Late, box2Early)), -1, 'box 1 precedes box 2 even with later nextReview');
assertEqual(Math.sign(compareReviewTerms(box2Early, box3Early)), -1, 'box 2 precedes box 3');
assertEqual(Math.sign(compareReviewTerms(box3Early, box5Early)), -1, 'box 3 precedes box 5');

// 4. Same box ordered by nextReview ascending (3 checks)
const box2Mid: ReviewOrderProgress = Object.freeze({ box: 2, nextReview: 2000 });
const box2MidDup: ReviewOrderProgress = Object.freeze({ box: 2, nextReview: 2000 });
assertEqual(Math.sign(compareReviewTerms(box2Early, box2Mid)), -1, 'earlier nextReview precedes later in same box');
assertEqual(Math.sign(compareReviewTerms(box2Mid, box2Early)), 1, 'later nextReview follows earlier in same box');
assertEqual(compareReviewTerms(box2Mid, box2MidDup), 0, 'equal box and equal nextReview return 0');

// 5. Non-finite box / nextReview values sort after finite values and never yield NaN (6 checks)
const boxNaN: ReviewOrderProgress = Object.freeze({ box: Number.NaN, nextReview: 100 });
const boxInf: ReviewOrderProgress = Object.freeze({ box: Number.POSITIVE_INFINITY, nextReview: 100 });
const box2NaNReview: ReviewOrderProgress = Object.freeze({ box: 2, nextReview: Number.NaN });
const box2NegInfReview: ReviewOrderProgress = Object.freeze({ box: 2, nextReview: Number.NEGATIVE_INFINITY });

assertEqual(Math.sign(compareReviewTerms(box5Early, boxNaN)), -1, 'finite box precedes NaN box');
assertEqual(Math.sign(compareReviewTerms(box5Early, boxInf)), -1, 'finite box precedes Infinity box');
assertEqual(compareReviewTerms(boxNaN, boxInf), 0, 'two non-finite boxes compare equal');
assertEqual(Math.sign(compareReviewTerms(box2Mid, box2NaNReview)), -1, 'finite nextReview precedes NaN nextReview');
assertEqual(Math.sign(compareReviewTerms(box2Mid, box2NegInfReview)), -1, 'finite nextReview precedes -Infinity nextReview');
assertCondition(
  Number.isFinite(compareReviewTerms(boxNaN, box2NaNReview)) &&
    Number.isFinite(compareReviewTerms(box2NaNReview, box2NegInfReview)),
  'non-finite comparisons always return finite numbers'
);

// 6. Reflexivity, pairwise antisymmetry, and transitivity across representative samples (3 checks)
const samples: ReadonlyArray<ReviewOrderProgress | null | undefined> = [
  undefined,
  null,
  box1Early,
  box1Late,
  box2Early,
  box2Mid,
  box2MidDup,
  box2NaNReview,
  box2NegInfReview,
  box3Early,
  box5Early,
  boxNaN,
  boxInf,
];

let reflexiveOk = true;
for (let i = 0; i < samples.length; i += 1) {
  if (compareReviewTerms(samples[i], samples[i]) !== 0) {
    reflexiveOk = false;
    break;
  }
}
assertCondition(reflexiveOk, 'reflexivity holds for every sample');

let antisymmetricOk = true;
for (let i = 0; i < samples.length && antisymmetricOk; i += 1) {
  for (let j = 0; j < samples.length; j += 1) {
    const ab = compareReviewTerms(samples[i], samples[j]);
    const ba = compareReviewTerms(samples[j], samples[i]);
    if (Number.isNaN(ab) || Number.isNaN(ba) || Math.sign(ab) !== -Math.sign(ba)) {
      antisymmetricOk = false;
      break;
    }
  }
}
assertCondition(antisymmetricOk, 'pairwise antisymmetry holds for every sample pair');

let transitiveOk = true;
for (let i = 0; i < samples.length && transitiveOk; i += 1) {
  for (let j = 0; j < samples.length && transitiveOk; j += 1) {
    const ab = Math.sign(compareReviewTerms(samples[i], samples[j]));
    if (ab > 0) continue;
    for (let k = 0; k < samples.length; k += 1) {
      const bc = Math.sign(compareReviewTerms(samples[j], samples[k]));
      if (bc > 0) continue;
      const ac = Math.sign(compareReviewTerms(samples[i], samples[k]));
      if (ab < 0 || bc < 0) {
        if (ac >= 0) {
          transitiveOk = false;
          break;
        }
      } else if (ac !== 0) {
        transitiveOk = false;
        break;
      }
    }
  }
}
assertCondition(transitiveOk, 'strict weak ordering transitivity holds for every sample triple');

// 7. Stability & pack-order preservation after Array.prototype.sort (3 checks)
const mixedPack: Array<{ id: string }> = [];
const progressMap: Record<string, ReviewOrderProgress> = {};
const seenFixtures: Array<{ id: string; progress: ReviewOrderProgress }> = [
  { id: 's-b3-late', progress: Object.freeze({ box: 3, nextReview: 5000 }) },
  { id: 's-b1-late', progress: Object.freeze({ box: 1, nextReview: 4000 }) },
  { id: 's-b2-late', progress: Object.freeze({ box: 2, nextReview: 3000 }) },
  { id: 's-b1-early', progress: Object.freeze({ box: 1, nextReview: 1000 }) },
  { id: 's-b2-early', progress: Object.freeze({ box: 2, nextReview: 1500 }) },
  { id: 's-b3-early', progress: Object.freeze({ box: 3, nextReview: 1200 }) },
];

const expectedNewIds: string[] = [];
for (let i = 1; i <= 20; i += 1) {
  const newId = `n${String(i).padStart(2, '0')}`;
  expectedNewIds.push(newId);
  mixedPack.push({ id: newId });
  if (i % 3 === 0) {
    const fixture = seenFixtures[(i / 3 - 1) % seenFixtures.length];
    progressMap[fixture.id] = fixture.progress;
    mixedPack.push({ id: fixture.id });
  }
}

const sortedPack = [...mixedPack].sort((a, b) =>
  compareReviewTerms(progressMap[a.id], progressMap[b.id])
);

const expectedOrder = [
  ...expectedNewIds,
  's-b1-early',
  's-b1-late',
  's-b2-early',
  's-b2-late',
  's-b3-early',
  's-b3-late',
];

assertEqual(
  sortedPack.map((t) => t.id).join(','),
  expectedOrder.join(','),
  'sorted pack places all new terms in pack order then seen terms by box and nextReview'
);
assertEqual(
  sortedPack.slice(0, expectedNewIds.length).map((t) => t.id).join(','),
  expectedNewIds.join(','),
  'new terms preserve exact original pack order after sort'
);
assertEqual(
  Object.isFrozen(progressMap['s-b1-early']) && progressMap['s-b1-early'].box === 1 && progressMap['s-b1-early'].nextReview === 1000,
  true,
  'frozen progress inputs remain untouched'
);

console.log(`review-order: ${passed} checks passed`);
