import {
  dailyReviewMissingPacks,
  duePackIds,
  LoadablePackLike,
  resolveDailyReviewLaunchOutcome,
  safeEnsureDailyReviewPacks,
} from './daily-review-load';

let passed = 0;

function check(label: string, condition: boolean): void {
  if (!condition) {
    throw new Error(`Check failed: ${label}`);
  }
  passed += 1;
}

check(
  'only packs with a card due now are asked for, each once',
  duePackIds(
    { 'a-1': { nextReview: 5 }, 'a-2': { nextReview: 10 }, 'b-1': { nextReview: 11 }, 'c-1': { nextReview: Number.NaN }, x: { nextReview: 1 } },
    (id) => (id.includes('-') ? id[0] : undefined),
    10
  ).join() === 'a'
);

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

async function main(): Promise<void> {
  // 9. safeEnsureDailyReviewPacks: empty list skips callback and returns true.
  {
    let calls = 0;
    const ok = await safeEnsureDailyReviewPacks([], async () => {
      calls += 1;
      return false;
    });
    check('empty missing list returns true', ok === true);
    check('empty missing list does not call ensurePacks', calls === 0);
  }

  // 10. safeEnsureDailyReviewPacks: resolved true, resolved false, rejection, sync throw.
  {
    check(
      'resolved true returns true',
      (await safeEnsureDailyReviewPacks(['ngsl-1'], async () => true)) === true
    );
    check(
      'resolved false returns false',
      (await safeEnsureDailyReviewPacks(['ngsl-1'], async () => false)) === false
    );
    check(
      'async rejection returns false',
      (await safeEnsureDailyReviewPacks(['ngsl-1'], async () => {
        throw new Error('network failed');
      })) === false
    );
    check(
      'sync throw returns false',
      (await safeEnsureDailyReviewPacks(['ngsl-1'], () => {
        throw new Error('sync failed');
      })) === false
    );
  }

  // 11. safeEnsureDailyReviewPacks: does not mutate caller array.
  {
    const input = ['ngsl-1', 'nawl-1'];
    const snapshot = [...input];
    const ok = await safeEnsureDailyReviewPacks(input, async (ids) => {
      ids.push('mutated');
      return true;
    });
    check('caller array stays intact when callback mutates argument', ok && sameList(input, snapshot));
  }

  // 12. resolveDailyReviewLaunchOutcome: open, error, and ignore states.
  {
    check(
      'mounted + focused + current + loaded => open',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
      }) === 'open'
    );
    check(
      'mounted + focused + current + failed => error',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: false,
      }) === 'error'
    );
    check(
      'unmounted + loaded => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: false,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
      }) === 'ignore'
    );
    check(
      'unmounted + failed => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: false,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: false,
      }) === 'ignore'
    );
    check(
      'unfocused + loaded => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: false,
        isCurrentRun: true,
        packsLoaded: true,
      }) === 'ignore'
    );
    check(
      'unfocused + failed => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: false,
        isCurrentRun: true,
        packsLoaded: false,
      }) === 'ignore'
    );
    check(
      'stale run + loaded => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: false,
        packsLoaded: true,
      }) === 'ignore'
    );
    check(
      'stale run + failed => ignore',
      resolveDailyReviewLaunchOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: false,
        packsLoaded: false,
      }) === 'ignore'
    );
  }

  // 13. Async simulation: duplicate tap ignored, failure shows error, retry opens, blur ignores.
  {
    interface SimState {
      mounted: boolean;
      focused: boolean;
      loading: boolean;
      runId: number;
      phase: 'choose' | 'daily';
      error: boolean;
      ensureCalls: number;
    }

    const state: SimState = {
      mounted: true,
      focused: true,
      loading: false,
      runId: 0,
      phase: 'choose',
      error: false,
      ensureCalls: 0,
    };

    let resolvePending: ((value: boolean) => void) | null = null;

    const triggerStart = async (
      ensureImpl: (ids: string[]) => Promise<boolean>
    ): Promise<void> => {
      if (state.loading) return;
      state.loading = true;
      const myRun = (state.runId += 1);
      state.error = false;
      try {
        const ok = await safeEnsureDailyReviewPacks(['ngsl-1'], ensureImpl);
        const outcome = resolveDailyReviewLaunchOutcome({
          isMounted: state.mounted,
          isFocused: state.focused,
          isCurrentRun: state.runId === myRun,
          packsLoaded: ok,
        });
        if (outcome === 'ignore') return;
        if (outcome === 'error') {
          state.phase = 'choose';
          state.error = true;
          return;
        }
        state.phase = 'daily';
        state.error = false;
      } finally {
        if (state.runId === myRun) {
          state.loading = false;
        }
      }
    };

    // Duplicate tap ignored while first load is in flight; failure sets error.
    const first = triggerStart(() => {
      state.ensureCalls += 1;
      return new Promise<boolean>((resolve) => {
        resolvePending = resolve;
      });
    });
    const second = triggerStart(async () => {
      state.ensureCalls += 1;
      return true;
    });
    check('second tap ignored while loading', state.ensureCalls === 1);
    const finishFirst = resolvePending as ((value: boolean) => void) | null;
    if (finishFirst) finishFirst(false);
    await first;
    await second;
    check('failure keeps choose phase and sets error', state.phase === 'choose' && state.error);
    check('loading flag cleared after failure', state.loading === false);

    // Retry succeeds and clears error.
    await triggerStart(async () => {
      state.ensureCalls += 1;
      return true;
    });
    check('retry opens daily phase and clears error', state.phase === 'daily' && !state.error);
    check('retry invoked ensurePacks again', state.ensureCalls === 2);

    // Blur while loading ignores result.
    state.phase = 'choose';
    state.error = false;
    resolvePending = null;
    const third = triggerStart(() => {
      state.ensureCalls += 1;
      return new Promise<boolean>((resolve) => {
        resolvePending = resolve;
      });
    });
    state.focused = false;
    state.runId += 1;
    state.loading = false;
    const finishThird = resolvePending as ((value: boolean) => void) | null;
    if (finishThird) finishThird(true);
    await third;
    check('blur while loading ignores resolved open', state.phase === 'choose' && !state.error);
  }

  console.log(`daily-review-load: ${passed} checks passed`);
}

void main();
