import { dailyReviewMissingPacks, LoadablePackLike } from './daily-review-load';

let passed = 0;

function check(label: string, condition: boolean): void {
  if (!condition) {
    throw new Error(`Check failed: ${label}`);
  }
  passed += 1;
}

function sameList(actual: readonly string[], expected: readonly string[]): boolean {
  if (actual.length !== expected.length) return false;
  for (let i = 0; i < actual.length; i += 1) {
    if (actual[i] !== expected[i]) return false;
  }
  return true;
}

const dummyLoader = async () => ({ default: [] });

// 1. Loaded pack is excluded; unloaded loadable pack with progress is included.
{
  const packs: LoadablePackLike[] = [
    { id: 'ngsl-1', load: dummyLoader },
    { id: 'nawl-1', load: dummyLoader },
  ];
  const loaded = new Set(['ngsl-1']);
  const result = dailyReviewMissingPacks(['ngsl-1', 'nawl-1'], packs, (id) => loaded.has(id));
  check('excludes loaded pack and includes unloaded loadable pack', sameList(result, ['nawl-1']));
}

// 2. Pack without a loader is excluded even when in progress and unloaded.
{
  const packs: LoadablePackLike[] = [
    { id: 'planned-1' },
    { id: 'planned-2', load: undefined },
    { id: 'ready-1', load: dummyLoader },
  ];
  const result = dailyReviewMissingPacks(
    ['planned-1', 'planned-2', 'ready-1'],
    packs,
    () => false
  );
  check('excludes packs without load', sameList(result, ['ready-1']));
}

// 3. Pack without progress is excluded even when loadable and unloaded.
{
  const packs: LoadablePackLike[] = [
    { id: 'ngsl-1', load: dummyLoader },
    { id: 'bsl-1', load: dummyLoader },
  ];
  const result = dailyReviewMissingPacks(['ngsl-1'], packs, () => false);
  check('excludes packs without progress', sameList(result, ['ngsl-1']));
}

// 4. Unknown pack ID in progressPackIds (absent from packs) is excluded.
{
  const packs: LoadablePackLike[] = [{ id: 'ngsl-1', load: dummyLoader }];
  const result = dailyReviewMissingPacks(['unknown-1', 'ngsl-1'], packs, () => false);
  check('excludes unknown pack IDs', sameList(result, ['ngsl-1']));
}

// 5. Empty lists and no-op scenarios all return [].
{
  const packs: LoadablePackLike[] = [{ id: 'ngsl-1', load: dummyLoader }];
  check('empty progressPackIds returns []', sameList(dailyReviewMissingPacks([], packs, () => false), []));
  check('empty packs returns []', sameList(dailyReviewMissingPacks(['ngsl-1'], [], () => false), []));
  check('both empty returns []', sameList(dailyReviewMissingPacks([], [], () => false), []));
  check(
    'all loaded returns []',
    sameList(dailyReviewMissingPacks(['ngsl-1'], packs, () => true), [])
  );
  check(
    'no loadable packs returns []',
    sameList(dailyReviewMissingPacks(['planned-1'], [{ id: 'planned-1' }], () => false), [])
  );
}

// 6. Order from progressPackIds is preserved regardless of packs order.
{
  const packs: LoadablePackLike[] = [
    { id: 'a', load: dummyLoader },
    { id: 'b', load: dummyLoader },
    { id: 'c', load: dummyLoader },
  ];
  const result = dailyReviewMissingPacks(['c', 'a', 'b'], packs, () => false);
  check('preserves progressPackIds order', sameList(result, ['c', 'a', 'b']));
}

// 7. Duplicate IDs appear only once in first-seen order; isPackLoaded called once per eligible ID.
{
  const packs: LoadablePackLike[] = [
    { id: 'a', load: dummyLoader },
    { id: 'b', load: dummyLoader },
    { id: 'c', load: dummyLoader },
    { id: 'd' },
  ];
  const calls: string[] = [];
  const result = dailyReviewMissingPacks(
    ['b', 'a', 'b', 'd', 'c', 'a', 'b', 'd'],
    packs,
    (id) => {
      calls.push(id);
      return false;
    }
  );
  check('deduplicates preserving first-seen order', sameList(result, ['b', 'a', 'c']));
  check('calls isPackLoaded once per unique eligible pack', sameList(calls, ['b', 'a', 'c']));
}

// 8. Combined case with empty string and input immutability.
{
  const progressIds = ['', 'loaded', 'missing-1', 'no-load', 'unknown', 'missing-2', 'missing-1', ''];
  const progressSnapshot = [...progressIds];
  const packs: LoadablePackLike[] = [
    { id: '', load: dummyLoader },
    { id: 'loaded', load: dummyLoader },
    { id: 'missing-1', load: dummyLoader },
    { id: 'no-load' },
    { id: 'no-progress', load: dummyLoader },
    { id: 'missing-2', load: dummyLoader },
  ];
  const packsSnapshot = [...packs];
  const loaded = new Set(['loaded']);
  const result = dailyReviewMissingPacks(progressIds, packs, (id) => loaded.has(id));
  check('mixed case filters correctly', sameList(result, ['missing-1', 'missing-2']));
  check('does not mutate progressPackIds', sameList(progressIds, progressSnapshot));
  check(
    'does not mutate packs',
    packs.length === packsSnapshot.length && packs.every((p, i) => p === packsSnapshot[i])
  );
}

console.log(`daily-review-load: ${passed} checks passed`);
