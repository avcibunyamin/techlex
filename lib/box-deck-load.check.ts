import {
  resolveBoxDeckLaunchOutcome,
  safeEnsurePacks,
} from './box-deck-load';

let passed = 0;

function check(label: string, condition: boolean): void {
  if (!condition) {
    throw new Error(`FAIL: ${label}`);
  }
  passed += 1;
}

async function run(): Promise<void> {
  // 1. No pack load needed + terms > 0 -> 'start'
  check(
    'no pack load needed with terms starts deck',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: false,
      packLoadSucceeded: true,
      finalTermsCount: 5,
    }) === 'start'
  );

  // 2. No pack load needed + packLoadSucceeded false + terms > 0 -> 'start'
  check(
    'no pack load needed ignores packLoadSucceeded flag',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: false,
      packLoadSucceeded: false,
      finalTermsCount: 3,
    }) === 'start'
  );

  // 3. No pack load needed + terms === 0 -> 'empty'
  check(
    'no pack load needed with zero terms is empty',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: false,
      packLoadSucceeded: true,
      finalTermsCount: 0,
    }) === 'empty'
  );

  // 4. Pack load needed + succeeded + terms > 0 -> 'start'
  check(
    'pack load succeeded with terms starts deck',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 4,
    }) === 'start'
  );

  // 5. Pack load needed + succeeded + terms === 0 -> 'empty'
  check(
    'pack load succeeded with zero terms is empty',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 0,
    }) === 'empty'
  );

  // 6. Pack load needed + failed + terms === 0 -> 'error'
  check(
    'pack load failed with zero terms is error',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 0,
    }) === 'error'
  );

  // 7. Pack load needed + failed + partial terms > 0 -> 'error'
  check(
    'pack load failed with partial terms is error (no partial deck)',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 2,
    }) === 'error'
  );

  // 8. Defensive non-positive / non-finite finalTermsCount -> 'empty'
  check(
    'negative and NaN finalTermsCount resolve to empty',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: -1,
    }) === 'empty' &&
      resolveBoxDeckLaunchOutcome({
        isFocused: true,
        isCurrentRun: true,
        needsPackLoad: false,
        packLoadSucceeded: true,
        finalTermsCount: Number.NaN,
      }) === 'empty'
  );

  // 9. safeEnsurePacks([], fn) returns true without calling fn
  let emptyCalled = false;
  const emptyResult = await safeEnsurePacks([], async () => {
    emptyCalled = true;
    return false;
  });
  check(
    'safeEnsurePacks skips call for empty packIds and returns true',
    emptyResult === true && emptyCalled === false
  );

  // 10. safeEnsurePacks resolving true returns true and does not mutate caller array
  const callerIds = ['ngsl-1', 'nawl-1'];
  let receivedIds: string[] = [];
  const okResult = await safeEnsurePacks(callerIds, async (ids) => {
    receivedIds = ids;
    ids.push('mutated');
    return true;
  });
  check(
    'safeEnsurePacks resolves true without mutating caller array',
    okResult === true &&
      callerIds.length === 2 &&
      callerIds[0] === 'ngsl-1' &&
      callerIds[1] === 'nawl-1' &&
      receivedIds.length === 3
  );

  // 11. safeEnsurePacks resolving false returns false
  const falseResult = await safeEnsurePacks(['ngsl-1'], async () => false);
  check(
    'safeEnsurePacks returns false when ensurePacks resolves false',
    falseResult === false
  );

  // 12. safeEnsurePacks rejecting asynchronously catches and returns false
  const rejectResult = await safeEnsurePacks(['ngsl-1'], async () => {
    throw new Error('network failed');
  });
  check(
    'safeEnsurePacks catches async rejection and returns false',
    rejectResult === false
  );

  // 13. safeEnsurePacks throwing synchronously catches and returns false
  const syncThrowResult = await safeEnsurePacks(['ngsl-1'], () => {
    throw new Error('sync failure');
  });
  check(
    'safeEnsurePacks catches sync throw and returns false',
    syncThrowResult === false
  );

  // 14. Retry flow: first attempt fails ('error'), second succeeds with terms ('start')
  let attempt = 0;
  const flakyEnsure = async (): Promise<boolean> => {
    attempt += 1;
    if (attempt === 1) throw new Error('offline');
    return true;
  };
  const firstOk = await safeEnsurePacks(['ngsl-1'], flakyEnsure);
  const firstOutcome = resolveBoxDeckLaunchOutcome({
    isFocused: true,
    isCurrentRun: true,
    needsPackLoad: true,
    packLoadSucceeded: firstOk,
    finalTermsCount: firstOk ? 5 : 0,
  });
  const secondOk = await safeEnsurePacks(['ngsl-1'], flakyEnsure);
  const secondOutcome = resolveBoxDeckLaunchOutcome({
    isFocused: true,
    isCurrentRun: true,
    needsPackLoad: true,
    packLoadSucceeded: secondOk,
    finalTermsCount: secondOk ? 5 : 0,
  });
  check(
    'retry transitions from error to start once pack loading succeeds',
    firstOutcome === 'error' && secondOutcome === 'start' && attempt === 2
  );

  // 15. Unfocused with valid terms and successful load -> 'ignore'
  check(
    'unfocused valid load resolves to ignore',
    resolveBoxDeckLaunchOutcome({
      isFocused: false,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 5,
    }) === 'ignore'
  );

  // 16. Unfocused with failed pack load -> 'ignore' (precedes 'error')
  check(
    'unfocused failed load resolves to ignore before error',
    resolveBoxDeckLaunchOutcome({
      isFocused: false,
      isCurrentRun: true,
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 0,
    }) === 'ignore'
  );

  // 17. Unfocused with zero terms -> 'ignore' (precedes 'empty')
  check(
    'unfocused zero terms resolves to ignore before empty',
    resolveBoxDeckLaunchOutcome({
      isFocused: false,
      isCurrentRun: true,
      needsPackLoad: false,
      packLoadSucceeded: true,
      finalTermsCount: 0,
    }) === 'ignore'
  );

  // 18. Superseded run with valid terms -> 'ignore'
  check(
    'stale run with valid terms resolves to ignore',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: false,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 5,
    }) === 'ignore'
  );

  // 19. Superseded run with failed pack load -> 'ignore' (precedes 'error')
  check(
    'stale run with failed load resolves to ignore before error',
    resolveBoxDeckLaunchOutcome({
      isFocused: true,
      isCurrentRun: false,
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 0,
    }) === 'ignore'
  );

  // 20. Both unfocused and stale -> 'ignore'
  check(
    'unfocused and stale run resolves to ignore',
    resolveBoxDeckLaunchOutcome({
      isFocused: false,
      isCurrentRun: false,
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 5,
    }) === 'ignore'
  );

  // 21. Blur + refocus + Run 2 simulation: Run 1 late finish must NOT release Run 2 lock
  const sim = {
    focused: true,
    currentRunId: 0,
    locked: false,
    startingBox: null as number | null,
    navigatedToLearn: 0,
    errorShown: false,
  };
  const run1Id = ++sim.currentRunId; // 1
  sim.locked = true;
  sim.startingBox = 1;

  // Profile blurs -> invalidates Run 1 and immediately releases lock
  sim.focused = false;
  sim.currentRunId += 1; // 2
  sim.locked = false;
  sim.startingBox = null;

  // Profile refocuses and starts Run 2
  sim.focused = true;
  const run2Id = ++sim.currentRunId; // 3
  sim.locked = true;
  sim.startingBox = 2;

  // Run 1 finishes late
  const run1Outcome = resolveBoxDeckLaunchOutcome({
    isFocused: sim.focused,
    isCurrentRun: sim.currentRunId === run1Id,
    needsPackLoad: true,
    packLoadSucceeded: true,
    finalTermsCount: 4,
  });
  if (run1Outcome === 'error') sim.errorShown = true;
  if (run1Outcome === 'start') sim.navigatedToLearn += 1;
  if (sim.currentRunId === run1Id) {
    sim.locked = false;
    sim.startingBox = null;
  }
  check(
    'late Run 1 is ignored and does not release Run 2 lock',
    run1Id === 1 &&
      run2Id === 3 &&
      run1Outcome === 'ignore' &&
      sim.navigatedToLearn === 0 &&
      sim.errorShown === false &&
      sim.locked === true &&
      sim.startingBox === 2
  );

  // 22. Run 2 finishes -> starts deck and releases lock
  const run2Outcome = resolveBoxDeckLaunchOutcome({
    isFocused: sim.focused,
    isCurrentRun: sim.currentRunId === run2Id,
    needsPackLoad: true,
    packLoadSucceeded: true,
    finalTermsCount: 6,
  });
  if (run2Outcome === 'error') sim.errorShown = true;
  if (run2Outcome === 'start') sim.navigatedToLearn += 1;
  if (sim.currentRunId === run2Id) {
    sim.locked = false;
    sim.startingBox = null;
  }
  check(
    'current Run 2 starts deck and releases lock',
    run2Outcome === 'start' &&
      sim.navigatedToLearn === 1 &&
      sim.errorShown === false &&
      sim.locked === false &&
      sim.startingBox === null
  );

  // 23. Blur-without-refocus failure simulation: failure after blur is ignored
  const blurSim = {
    focused: true,
    currentRunId: 0,
    locked: false,
    startingBox: null as number | null,
    errorShown: false,
  };
  const blurRunId = ++blurSim.currentRunId;
  blurSim.locked = true;
  blurSim.startingBox = 3;
  blurSim.focused = false;
  blurSim.currentRunId += 1;
  blurSim.locked = false;
  blurSim.startingBox = null;

  const blurOutcome = resolveBoxDeckLaunchOutcome({
    isFocused: blurSim.focused,
    isCurrentRun: blurSim.currentRunId === blurRunId,
    needsPackLoad: true,
    packLoadSucceeded: false,
    finalTermsCount: 0,
  });
  if (blurOutcome === 'error') blurSim.errorShown = true;
  check(
    'failed load after blur is ignored without setting error or relocking',
    blurOutcome === 'ignore' &&
      blurSim.errorShown === false &&
      blurSim.locked === false &&
      blurSim.startingBox === null
  );

  console.log(`box-deck-load: ${passed} checks passed`);
}

run().then(undefined, (err: unknown) => {
  console.error(err);
  throw err;
});
