import {
  computeCategoryProgress,
  CATEGORY_MASTERED_MIN_BOX,
  CategoryTermRef,
  CategoryTermProgress,
} from './category-progress';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

// 1. Unseen categories (empty progress or timesSeen === 0, even with box >= 4) are hidden.
{
  const cats = [{ id: 'ai-ml' }, { id: 'cloud' }];
  const terms: CategoryTermRef[] = [
    { id: 't1', tags: ['ai-ml'] },
    { id: 't2', tags: ['cloud'] },
  ];
  assert(
    computeCategoryProgress(cats, terms, {}).length === 0,
    'empty progress should return no categories'
  );
  const zeroSeenProgress: Record<string, CategoryTermProgress> = {
    t1: { box: 5, timesSeen: 0 },
    t2: { box: 1, timesSeen: 0 },
  };
  assert(
    computeCategoryProgress(cats, terms, zeroSeenProgress).length === 0,
    'timesSeen === 0 should keep categories hidden regardless of box'
  );
}

// 2. Seen but not yet mastered (timesSeen > 0, box 1-3): included with seen > 0 and mastered === 0.
{
  const cats = [{ id: 'ai-ml', color: '#00B894' }];
  const terms: CategoryTermRef[] = [
    { id: 't1', tags: ['ai-ml'] },
    { id: 't2', tags: ['ai-ml'] },
    { id: 't3', tags: ['ai-ml'] },
  ];
  const progress: Record<string, CategoryTermProgress> = {
    t1: { box: 1, timesSeen: 1 },
    t2: { box: CATEGORY_MASTERED_MIN_BOX - 1, timesSeen: 2 },
  };
  const res = computeCategoryProgress(cats, terms, progress);
  assert(res.length === 1, 'seen category with box < 4 should appear');
  assert(
    res[0].seen === 2 && res[0].mastered === 0 && res[0].total === 3,
    'counts should be seen=2, mastered=0, total=3'
  );
}

// 3. Partially seen & partially mastered (mix of unseen, box < 4, and box >= 4).
{
  const cats = [{ id: 'frontend' }];
  const terms: CategoryTermRef[] = [
    { id: 'f1', tags: ['frontend'] },
    { id: 'f2', tags: ['frontend'] },
    { id: 'f3', tags: ['frontend'] },
    { id: 'f4', tags: ['frontend'] },
  ];
  const progress: Record<string, CategoryTermProgress> = {
    f1: { box: 2, timesSeen: 3 },
    f2: { box: 4, timesSeen: 4 },
    f3: { box: 5, timesSeen: 6 },
    f4: { box: 4, timesSeen: 0 },
  };
  const res = computeCategoryProgress(cats, terms, progress);
  assert(res.length === 1, 'partial category should appear');
  assert(
    res[0].seen === 3 && res[0].mastered === 2 && res[0].total === 4,
    'partial category should have seen=3, mastered=2, total=4'
  );
}

// 4. Fully mastered category: seen === total and mastered === total.
{
  const cats = [{ id: 'devops' }];
  const terms: CategoryTermRef[] = [
    { id: 'd1', tags: ['devops'] },
    { id: 'd2', tags: ['devops'] },
  ];
  const progress: Record<string, CategoryTermProgress> = {
    d1: { box: 4, timesSeen: 5 },
    d2: { box: 5, timesSeen: 7 },
  };
  const res = computeCategoryProgress(cats, terms, progress);
  assert(res.length === 1, 'fully mastered category should appear');
  assert(
    res[0].seen === 2 && res[0].mastered === 2 && res[0].total === 2,
    'fully mastered category should have seen=2, mastered=2, total=2'
  );
}

// 5. Mixed list preserves category order, copies extra fields, and hides unseen/empty categories.
{
  const cats = [
    { id: 'unseen', color: '#111' },
    { id: 'partial', color: '#222' },
    { id: 'empty', color: '#333' },
    { id: 'full', color: '#444' },
  ];
  const terms: CategoryTermRef[] = [
    { id: 'u1', tags: ['unseen'] },
    { id: 'p1', tags: ['partial'] },
    { id: 'p2', tags: ['partial'] },
    { id: 'm1', tags: ['full'] },
  ];
  const progress: Record<string, CategoryTermProgress> = {
    p1: { box: 1, timesSeen: 1 },
    m1: { box: 5, timesSeen: 3 },
  };
  const res = computeCategoryProgress(cats, terms, progress);
  assert(res.length === 2, 'only partial and full categories should be returned');
  assert(
    res[0].id === 'partial' && res[0].color === '#222' && res[1].id === 'full' && res[1].color === '#444',
    'returned categories should preserve input order and extra fields'
  );
}

// 6. Multi-tag terms count once per matching category; inputs are not mutated.
{
  const cats = [{ id: 'a' }, { id: 'b' }];
  const terms: CategoryTermRef[] = [
    { id: 't1', tags: ['a', 'b', 'a'] },
    { id: 't2', tags: ['b'] },
  ];
  const progress: Record<string, CategoryTermProgress> = {
    t1: { box: 4, timesSeen: 2 },
  };
  const catsSnapshot = JSON.stringify(cats);
  const termsSnapshot = JSON.stringify(terms);
  const progressSnapshot = JSON.stringify(progress);

  const res = computeCategoryProgress(cats, terms, progress);
  assert(res.length === 2, 'both categories should be present');
  assert(res[0].seen === 1 && res[0].mastered === 1 && res[0].total === 1, 'duplicate tag must count once');
  assert(res[1].seen === 1 && res[1].mastered === 1 && res[1].total === 2, 'multi-tag term should count in b');
  assert(
    JSON.stringify(cats) === catsSnapshot &&
      JSON.stringify(terms) === termsSnapshot &&
      JSON.stringify(progress) === progressSnapshot,
    'inputs must not be mutated'
  );
}

console.log('category-progress: 6 checks passed');
