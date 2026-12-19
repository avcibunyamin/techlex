import { pageFromOffset, offsetForPage } from './onboarding-page';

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

console.log(`onboarding-page: ${passed} checks passed`);
