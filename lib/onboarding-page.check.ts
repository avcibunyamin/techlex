import {
  ONBOARDING_CATEGORIES_PAGE,
  ONBOARDING_NAV_COOLDOWN_MS,
  ONBOARDING_NAV_SETTLE_MS,
  ONBOARDING_TOTAL_PAGES,
  evaluatePendingNavScroll,
  isRecentArrivalOnLastPage,
  maxAllowedOnboardingPage,
  offsetForPage,
  pageFromOffset,
  resolveOnboardingScroll,
  resolveOnboardingStep,
} from './onboarding-page';

let passed = 0;

function assertEq<T>(actual: T, expected: T, label: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

// 1. Exact page offsets
assertEq(pageFromOffset(0, 400, 5), 0, 'exact page 0');
assertEq(pageFromOffset(400, 400, 5), 1, 'exact page 1');
assertEq(pageFromOffset(800, 400, 5), 2, 'exact page 2');
assertEq(pageFromOffset(1200, 400, 5), 3, 'exact page 3');
assertEq(pageFromOffset(1600, 400, 5), 4, 'exact page 4');

// 2. Rounding boundaries
assertEq(pageFromOffset(199, 400, 5), 0, 'round down 199/400');
assertEq(pageFromOffset(200, 400, 5), 1, 'round up 200/400');
assertEq(pageFromOffset(599, 400, 5), 1, 'round down 599/400');
assertEq(pageFromOffset(600, 400, 5), 2, 'round up 600/400');

// 3. Fractional width
assertEq(pageFromOffset(0, 390.5, 5), 0, 'fractional width page 0');
assertEq(pageFromOffset(390.5, 390.5, 5), 1, 'fractional width page 1');
assertEq(pageFromOffset(781, 390.5, 5), 2, 'fractional width page 2');
assertEq(pageFromOffset(1562, 390.5, 5), 4, 'fractional width page 4');

// 4. Out-of-bounds clamping (including avoiding -0)
assertEq(pageFromOffset(-50, 400, 5), 0, 'negative offset clamps to 0');
assertEq(pageFromOffset(-0.01, 400, 5), 0, 'tiny negative offset returns +0');
assertEq(pageFromOffset(2000, 400, 5), 4, 'past end clamps to last page');
assertEq(pageFromOffset(99999, 400, 5), 4, 'far past end clamps to last page');

// 5. Invalid/zero widths
assertEq(pageFromOffset(400, 0, 5), 0, 'zero width returns 0');
assertEq(pageFromOffset(400, -400, 5), 0, 'negative width returns 0');
assertEq(pageFromOffset(400, Number.NaN, 5), 0, 'NaN width returns 0');
assertEq(pageFromOffset(400, Number.POSITIVE_INFINITY, 5), 0, 'Infinity width returns 0');
assertEq(pageFromOffset(400, Number.NEGATIVE_INFINITY, 5), 0, '-Infinity width returns 0');

// 6. Invalid offsets
assertEq(pageFromOffset(Number.NaN, 400, 5), 0, 'NaN offset returns 0');
assertEq(pageFromOffset(Number.POSITIVE_INFINITY, 400, 5), 0, 'Infinity offset returns 0');
assertEq(pageFromOffset(Number.NEGATIVE_INFINITY, 400, 5), 0, '-Infinity offset returns 0');

// 7. Edge total values
assertEq(pageFromOffset(400, 400, 0), 0, 'total 0 returns 0');
assertEq(pageFromOffset(400, 400, -5), 0, 'negative total returns 0');
assertEq(pageFromOffset(400, 400, 1), 0, 'total 1 returns 0');
assertEq(pageFromOffset(400, 400, Number.NaN), 0, 'NaN total returns 0');
assertEq(pageFromOffset(400, 400, Number.POSITIVE_INFINITY), 0, 'Infinity total returns 0');
assertEq(pageFromOffset(1600, 400, 3.9), 2, 'fractional total floors to 3 (max page 2)');

// 8. offsetForPage & resize round-trips
assertEq(offsetForPage(0, 375, 5), 0, 'offset page 0 @ 375');
assertEq(offsetForPage(2, 375, 5), 750, 'offset page 2 @ 375');
assertEq(offsetForPage(2, 844, 5), 1688, 'offset page 2 @ 844');
assertEq(offsetForPage(2, 320, 5), 640, 'offset page 2 @ 320');
for (const w of [375, 844, 320]) {
  for (let p = 0; p < 5; p += 1) {
    assertEq(
      pageFromOffset(offsetForPage(p, w, 5), w, 5),
      p,
      `round-trip page ${p} @ ${w}`
    );
  }
}
assertEq(offsetForPage(-2, 400, 5), 0, 'offset clamps negative page to 0');
assertEq(offsetForPage(10, 400, 5), 1600, 'offset clamps overflow page to last');
assertEq(offsetForPage(2, 0, 5), 0, 'offset zero width returns 0');
assertEq(offsetForPage(2, -400, 5), 0, 'offset negative width returns 0');
assertEq(offsetForPage(Number.NaN, 400, 5), 0, 'offset NaN page returns 0');
assertEq(offsetForPage(2, 400, 1), 0, 'offset total 1 returns 0');
assertEq(offsetForPage(2, 400, 0), 0, 'offset total 0 returns 0');

// 9. maxAllowedOnboardingPage
assertEq(
  maxAllowedOnboardingPage(ONBOARDING_TOTAL_PAGES, ONBOARDING_CATEGORIES_PAGE, 0),
  3,
  '0 categories locks at page 3'
);
assertEq(
  maxAllowedOnboardingPage(ONBOARDING_TOTAL_PAGES, ONBOARDING_CATEGORIES_PAGE, -2),
  3,
  'negative category count locks at page 3'
);
assertEq(
  maxAllowedOnboardingPage(ONBOARDING_TOTAL_PAGES, ONBOARDING_CATEGORIES_PAGE, Number.NaN),
  3,
  'NaN category count locks at page 3'
);
assertEq(
  maxAllowedOnboardingPage(ONBOARDING_TOTAL_PAGES, ONBOARDING_CATEGORIES_PAGE, 1),
  4,
  '1 selected category unlocks last page'
);
assertEq(
  maxAllowedOnboardingPage(1, ONBOARDING_CATEGORIES_PAGE, 0),
  0,
  'total 1 returns 0'
);
assertEq(
  maxAllowedOnboardingPage(5, 99, 0),
  4,
  'gate above last page clamps to last page'
);
assertEq(
  maxAllowedOnboardingPage(5, Number.NaN, 0),
  0,
  'NaN gate clamps to 0'
);

// 10. resolveOnboardingScroll (category gate blocks forward swipe, allows backward swipe)
{
  const lockedForward = resolveOnboardingScroll(1400, 320, 5, 3);
  assertEq(lockedForward.page, 3, 'forward swipe past page 3 clamps page to 3');
  assertEq(lockedForward.clampOffsetX, 960, 'forward swipe past page 3 clamps offset to 3*320');

  const partialForward = resolveOnboardingScroll(1000, 320, 5, 3);
  assertEq(partialForward.page, 3, 'partial forward drag past page 3 stays on page 3');
  assertEq(partialForward.clampOffsetX, 960, 'partial forward drag past page 3 clamps back to 3*320');

  const dprTolerance = resolveOnboardingScroll(960.8, 320, 5, 3);
  assertEq(dprTolerance.page, 3, 'within 1px tolerance stays on page 3');
  assertEq(dprTolerance.clampOffsetX, null, 'within 1px tolerance does not re-clamp');

  const backward = resolveOnboardingScroll(640, 320, 5, 3);
  assertEq(backward.page, 2, 'backward swipe to page 2 allowed');
  assertEq(backward.clampOffsetX, null, 'backward swipe has no clampOffsetX');

  const backwardZero = resolveOnboardingScroll(0, 320, 5, 3);
  assertEq(backwardZero.page, 0, 'backward swipe to page 0 allowed');
  assertEq(backwardZero.clampOffsetX, null, 'backward swipe to page 0 has no clampOffsetX');

  const unlockedForward = resolveOnboardingScroll(1280, 320, 5, 4);
  assertEq(unlockedForward.page, 4, 'unlocked forward swipe reaches page 4');
  assertEq(unlockedForward.clampOffsetX, null, 'unlocked forward swipe has no clampOffsetX');

  const invalidWidth = resolveOnboardingScroll(500, 0, 5, 3);
  assertEq(invalidWidth.page, 0, 'zero width resolves to page 0');
  assertEq(invalidWidth.clampOffsetX, null, 'zero width has no clampOffsetX');
}

// 11. resolveOnboardingStep (double-tap protection, direction switch, gate & bounds)
{
  const firstNext = resolveOnboardingStep(0, 1, 5, 3, null, 1000);
  assertEq(firstNext.shouldScroll, true, 'first goNext scrolls');
  assertEq(firstNext.nextPage, 1, 'first goNext moves 0 -> 1');
  assertEq(firstNext.nextPending?.targetPage, 1, 'first goNext sets targetPage 1');
  assertEq(firstNext.nextPending?.direction, 1, 'first goNext sets direction +1');

  const doubleTapNext = resolveOnboardingStep(
    firstNext.nextPage,
    1,
    5,
    3,
    firstNext.nextPending,
    1000 + ONBOARDING_NAV_COOLDOWN_MS - 1
  );
  assertEq(doubleTapNext.shouldScroll, false, 'double-tap goNext inside cooldown ignored');
  assertEq(doubleTapNext.nextPage, 1, 'double-tap goNext keeps page 1');

  const afterCooldownNext = resolveOnboardingStep(
    firstNext.nextPage,
    1,
    5,
    3,
    firstNext.nextPending,
    1000 + ONBOARDING_NAV_COOLDOWN_MS
  );
  assertEq(afterCooldownNext.shouldScroll, true, 'goNext after cooldown scrolls');
  assertEq(afterCooldownNext.nextPage, 2, 'goNext after cooldown moves 1 -> 2');

  const oppositeImmediate = resolveOnboardingStep(
    afterCooldownNext.nextPage,
    -1,
    5,
    3,
    afterCooldownNext.nextPending,
    1000 + ONBOARDING_NAV_COOLDOWN_MS + 10
  );
  assertEq(oppositeImmediate.shouldScroll, true, 'opposite direction allowed immediately');
  assertEq(oppositeImmediate.nextPage, 1, 'goBack moves 2 -> 1');

  const doubleTapBack = resolveOnboardingStep(
    oppositeImmediate.nextPage,
    -1,
    5,
    3,
    oppositeImmediate.nextPending,
    1000 + ONBOARDING_NAV_COOLDOWN_MS + 100
  );
  assertEq(doubleTapBack.shouldScroll, false, 'double-tap goBack inside cooldown ignored');

  const blockedAtGate = resolveOnboardingStep(3, 1, 5, 3, null, 5000);
  assertEq(blockedAtGate.shouldScroll, false, 'goNext blocked past gate page 3');
  assertEq(blockedAtGate.nextPage, 3, 'goNext stays at page 3 when gated');

  const blockedAtStart = resolveOnboardingStep(0, -1, 5, 3, null, 5000);
  assertEq(blockedAtStart.shouldScroll, false, 'goBack blocked at page 0');
  assertEq(blockedAtStart.nextPage, 0, 'goBack stays at page 0');

  const blockedAtEnd = resolveOnboardingStep(4, 1, 5, 4, null, 5000);
  assertEq(blockedAtEnd.shouldScroll, false, 'goNext blocked at last page');
  assertEq(blockedAtEnd.nextPage, 4, 'goNext stays at last page');
}

// 12. evaluatePendingNavScroll (ignores mid-animation, clears on arrival or timeout)
{
  const pending = { targetPage: 2, direction: 1 as const, startedAt: 1000 };
  const noPending = evaluatePendingNavScroll(320, 320, 5, null, 1100);
  assertEq(noPending.ignore, false, 'no pending does not ignore');
  assertEq(noPending.clearPending, false, 'no pending does not clear');

  const midAnim = evaluatePendingNavScroll(480, 320, 5, pending, 1150);
  assertEq(midAnim.ignore, true, 'mid-animation offset ignored');
  assertEq(midAnim.clearPending, false, 'mid-animation does not clear pending');

  const arrived = evaluatePendingNavScroll(638.5, 320, 5, pending, 1200);
  assertEq(arrived.ignore, false, 'arrival within 2px not ignored');
  assertEq(arrived.clearPending, true, 'arrival within 2px clears pending');

  const expired = evaluatePendingNavScroll(480, 320, 5, pending, 1000 + ONBOARDING_NAV_SETTLE_MS);
  assertEq(expired.ignore, false, 'expired pending stops ignoring');
  assertEq(expired.clearPending, true, 'expired pending clears so pager never sticks');

  const backwardsClock = evaluatePendingNavScroll(480, 320, 5, pending, 900);
  assertEq(backwardsClock.clearPending, true, 'clock jump clears pending');
  assertEq(backwardsClock.ignore, false, 'clock jump stops ignoring');
}

// 13. isRecentArrivalOnLastPage (prevents accidental finish on double-tap)
{
  const arrival = { targetPage: 4, direction: 1 as const, startedAt: 2000 };
  assertEq(
    isRecentArrivalOnLastPage(arrival, 5, 2000 + ONBOARDING_NAV_COOLDOWN_MS - 1),
    true,
    'recent arrival on last page blocks immediate finish'
  );
  assertEq(
    isRecentArrivalOnLastPage(arrival, 5, 2000 + ONBOARDING_NAV_COOLDOWN_MS),
    false,
    'arrival on last page allows finish after cooldown'
  );
  assertEq(
    isRecentArrivalOnLastPage({ targetPage: 3, direction: 1, startedAt: 2000 }, 5, 2100),
    false,
    'arrival on non-last page does not block finish'
  );
  assertEq(
    isRecentArrivalOnLastPage({ targetPage: 4, direction: -1, startedAt: 2000 }, 5, 2100),
    false,
    'backward nav does not block finish'
  );
  assertEq(isRecentArrivalOnLastPage(null, 5, 2100), false, 'null nav does not block finish');
}

console.log(`onboarding-page: ${passed} checks passed`);
