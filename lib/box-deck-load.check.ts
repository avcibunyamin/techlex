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
      needsPackLoad: false,
      packLoadSucceeded: true,
      finalTermsCount: 5,
    }) === 'start'
  );

  // 2. No pack load needed + packLoadSucceeded false + terms > 0 -> 'start'
  check(
    'no pack load needed ignores packLoadSucceeded flag',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: false,
      packLoadSucceeded: false,
      finalTermsCount: 3,
    }) === 'start'
  );

  // 3. No pack load needed + terms === 0 -> 'empty'
  check(
    'no pack load needed with zero terms is empty',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: false,
      packLoadSucceeded: true,
      finalTermsCount: 0,
    }) === 'empty'
  );

  // 4. Pack load needed + succeeded + terms > 0 -> 'start'
  check(
    'pack load succeeded with terms starts deck',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 4,
    }) === 'start'
  );

  // 5. Pack load needed + succeeded + terms === 0 -> 'empty'
  check(
    'pack load succeeded with zero terms is empty',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: 0,
    }) === 'empty'
  );

  // 6. Pack load needed + failed + terms === 0 -> 'error'
  check(
    'pack load failed with zero terms is error',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 0,
    }) === 'error'
  );

  // 7. Pack load needed + failed + partial terms > 0 -> 'error'
  check(
    'pack load failed with partial terms is error (no partial deck)',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: true,
      packLoadSucceeded: false,
      finalTermsCount: 2,
    }) === 'error'
  );

  // 8. Defensive non-positive / non-finite finalTermsCount -> 'empty'
  check(
    'negative and NaN finalTermsCount resolve to empty',
    resolveBoxDeckLaunchOutcome({
      needsPackLoad: true,
      packLoadSucceeded: true,
      finalTermsCount: -1,
    }) === 'empty' &&
      resolveBoxDeckLaunchOutcome({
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
    needsPackLoad: true,
    packLoadSucceeded: firstOk,
    finalTermsCount: firstOk ? 5 : 0,
  });
  const secondOk = await safeEnsurePacks(['ngsl-1'], flakyEnsure);
  const secondOutcome = resolveBoxDeckLaunchOutcome({
    needsPackLoad: true,
    packLoadSucceeded: secondOk,
    finalTermsCount: secondOk ? 5 : 0,
  });
  check(
    'retry transitions from error to start once pack loading succeeds',
    firstOutcome === 'error' && secondOutcome === 'start' && attempt === 2
  );

  console.log(`box-deck-load: ${passed} checks passed`);
}

run().then(undefined, (err: unknown) => {
  console.error(err);
  throw err;
});
