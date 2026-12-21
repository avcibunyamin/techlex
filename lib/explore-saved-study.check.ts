// Standalone check script for pure Explore saved-study and search pack-load helpers.
// Run with: npx tsx lib/explore-saved-study.check.ts

import {
  resolveSavedStudyLaunchOutcome,
  safeEnsureSavedStudyPacks,
  shouldResetExhaustedSearchPacks,
  shouldStartSearchPackLoad,
  type SavedStudyLaunchOutcome,
} from './explore-saved-study';

let passed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  passed += 1;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`,
    );
  }
  passed += 1;
}

async function main(): Promise<void> {
  // safeEnsureSavedStudyPacks: empty list skips call and returns true
  {
    let called = false;
    const ok = await safeEnsureSavedStudyPacks(async () => {
      called = true;
      return false;
    }, []);
    assertEqual(ok, true, 'empty pack list returns true');
    assertEqual(called, false, 'empty pack list does not call ensurePacks');
  }

  // safeEnsureSavedStudyPacks: success true and shallow-copy immutability
  {
    const input = Object.freeze(['ngsl-1', 'nawl-1']);
    let received: string[] | null = null;
    const ok = await safeEnsureSavedStudyPacks(async (ids) => {
      received = ids;
      ids.push('mutated');
      return true;
    }, input);
    assertEqual(ok, true, 'returns true when ensurePacks resolves true');
    assert(received !== null && received !== input, 'passes a shallow copy to ensurePacks');
    assertEqual(input.length, 2, 'caller array remains unmutated');
  }

  // safeEnsureSavedStudyPacks: returns false on false, async rejection, and sync throw
  {
    const okFalse = await safeEnsureSavedStudyPacks(async () => false, ['ngsl-1']);
    assertEqual(okFalse, false, 'returns false when ensurePacks resolves false');

    const okReject = await safeEnsureSavedStudyPacks(
      async () => {
        throw new Error('network down');
      },
      ['ngsl-1'],
    );
    assertEqual(okReject, false, 'returns false when ensurePacks rejects');

    const okSyncThrow = await safeEnsureSavedStudyPacks(
      () => {
        throw new Error('sync boom');
      },
      ['ngsl-1'],
    );
    assertEqual(okSyncThrow, false, 'returns false when ensurePacks throws synchronously');
  }

  // resolveSavedStudyLaunchOutcome: open when all guards pass
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: true,
      isCurrentRun: true,
      packsLoaded: true,
      resolvedTermCount: 3,
    }),
    'open',
    'opens deck when mounted, focused, current run, packs loaded, and terms resolved',
  );

  // resolveSavedStudyLaunchOutcome: error on partial/failed pack load or non-positive counts
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: true,
      isCurrentRun: true,
      packsLoaded: false,
      resolvedTermCount: 5,
    }),
    'error',
    'never opens partial deck when packsLoaded is false',
  );
  for (const badCount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assertEqual(
      resolveSavedStudyLaunchOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: badCount,
      }),
      'error',
      `returns error for non-positive/invalid resolvedTermCount=${String(badCount)}`,
    );
  }

  // resolveSavedStudyLaunchOutcome: ignore when unmounted, unfocused, or stale run
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: false,
      isFocused: true,
      isCurrentRun: true,
      packsLoaded: true,
      resolvedTermCount: 2,
    }),
    'ignore',
    'ignores unmounted launch (success)',
  );
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: false,
      isCurrentRun: true,
      packsLoaded: true,
      resolvedTermCount: 2,
    }),
    'ignore',
    'ignores unfocused launch (success)',
  );
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: false,
      isCurrentRun: true,
      packsLoaded: false,
      resolvedTermCount: 0,
    }),
    'ignore',
    'ignores unfocused launch (failure)',
  );
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: true,
      isCurrentRun: false,
      packsLoaded: true,
      resolvedTermCount: 4,
    }),
    'ignore',
    'ignores stale run (success)',
  );
  assertEqual(
    resolveSavedStudyLaunchOutcome({
      isMounted: true,
      isFocused: true,
      isCurrentRun: false,
      packsLoaded: false,
      resolvedTermCount: 0,
    }),
    'ignore',
    'ignores stale run (failure)',
  );

  // shouldResetExhaustedSearchPacks
  assertEqual(shouldResetExhaustedSearchPacks('focus'), true, 'resets exhausted packs on focus');
  assertEqual(shouldResetExhaustedSearchPacks('clear'), true, 'resets exhausted packs on clear');
  assertEqual(
    shouldResetExhaustedSearchPacks('queryChange', ''),
    true,
    'resets exhausted packs when query becomes empty',
  );
  assertEqual(
    shouldResetExhaustedSearchPacks('queryChange', '   '),
    true,
    'resets exhausted packs when query becomes whitespace',
  );
  assertEqual(
    shouldResetExhaustedSearchPacks('queryChange', 'a'),
    false,
    'keeps exhausted packs for non-empty single-char query',
  );
  assertEqual(
    shouldResetExhaustedSearchPacks('queryChange', 'api'),
    false,
    'keeps exhausted packs for active query',
  );

  // shouldStartSearchPackLoad
  assertEqual(
    shouldStartSearchPackLoad({ isFocused: true, shouldLoadPacks: true, unloadedPackCount: 1 }),
    true,
    'starts search pack load when focused, active search, and unloaded packs exist',
  );
  assertEqual(
    shouldStartSearchPackLoad({ isFocused: true, shouldLoadPacks: false, unloadedPackCount: 4 }),
    false,
    'does not start search pack load when idle',
  );
  assertEqual(
    shouldStartSearchPackLoad({ isFocused: false, shouldLoadPacks: true, unloadedPackCount: 4 }),
    false,
    'does not start search pack load when unfocused',
  );
  for (const badCount of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
    assertEqual(
      shouldStartSearchPackLoad({
        isFocused: true,
        shouldLoadPacks: true,
        unloadedPackCount: badCount,
      }),
      false,
      `does not start search pack load for unloadedPackCount=${String(badCount)}`,
    );
  }

  // Multi-step async simulation with explicit mutable state object
  {
    const state = {
      isMounted: true,
      isFocused: true,
      runId: 0,
      openedCount: 0,
      error: null as string | null,
      exhausted: new Set<string>(),
    };

    const runSavedStudy = async (
      ensurePacks: (ids: string[]) => Promise<boolean>,
      resolvedTermCount: number,
      blurMidFlight: boolean,
    ): Promise<SavedStudyLaunchOutcome> => {
      state.error = null;
      const currentRun = ++state.runId;
      const packsOk = await safeEnsureSavedStudyPacks(ensurePacks, ['ngsl-1']);
      if (blurMidFlight) {
        state.isFocused = false;
      }
      const outcome = resolveSavedStudyLaunchOutcome({
        isMounted: state.isMounted,
        isFocused: state.isFocused,
        isCurrentRun: state.runId === currentRun,
        packsLoaded: packsOk,
        resolvedTermCount,
      });
      if (outcome === 'open') {
        state.openedCount += 1;
      } else if (outcome === 'error') {
        state.error = 'packs.loadError';
      }
      return outcome;
    };

    // 1. Failed load with partial resolved terms -> error, no deck opened
    const outcome1 = await runSavedStudy(async () => false, 2, false);
    assertEqual(outcome1, 'error', 'sim step 1: failed load produces error');
    assertEqual(state.openedCount, 0, 'sim step 1: does not open partial deck');
    assertEqual(state.error, 'packs.loadError', 'sim step 1: sets inline load error');

    // 2. Retry succeeds while focused -> clears error and opens deck
    const outcome2 = await runSavedStudy(async () => true, 2, false);
    assertEqual(outcome2, 'open', 'sim step 2: retry opens deck');
    assertEqual(state.openedCount, 1, 'sim step 2: opened count increments');
    assertEqual(state.error, null, 'sim step 2: clears previous error');

    // 3. Blur during in-flight load -> ignored (no deck opened, no error)
    const outcome3 = await runSavedStudy(async () => true, 2, true);
    assertEqual(outcome3, 'ignore', 'sim step 3: blurred load is ignored');
    assertEqual(state.openedCount, 1, 'sim step 3: does not navigate when unfocused');
    assertEqual(state.error, null, 'sim step 3: does not set error when ignored');

    // 4. Offline search exhausts packs -> idle does not load -> refocus/clear resets
    state.exhausted.add('ngsl-1');
    assertEqual(
      shouldStartSearchPackLoad({
        isFocused: false,
        shouldLoadPacks: false,
        unloadedPackCount: 0,
      }),
      false,
      'sim step 4a: idle unfocused screen does not load',
    );
    if (shouldResetExhaustedSearchPacks('focus')) {
      state.exhausted.clear();
      state.isFocused = true;
    }
    assertEqual(state.exhausted.size, 0, 'sim step 4b: refocus clears exhausted packs');
    assertEqual(
      shouldStartSearchPackLoad({
        isFocused: state.isFocused,
        shouldLoadPacks: false,
        unloadedPackCount: 1,
      }),
      false,
      'sim step 4c: refocus without active search does not start load loop',
    );
    assertEqual(
      shouldStartSearchPackLoad({
        isFocused: state.isFocused,
        shouldLoadPacks: true,
        unloadedPackCount: 1,
      }),
      true,
      'sim step 4d: active search after refocus restarts load',
    );

    // Clear and retype resets exhausted set too
    state.exhausted.add('nawl-1');
    if (shouldResetExhaustedSearchPacks('clear')) {
      state.exhausted.clear();
    }
    assertEqual(state.exhausted.size, 0, 'sim step 4e: clear resets exhausted packs');
  }

  console.log(`explore-saved-study: ${passed} checks passed`);
}

void main();
