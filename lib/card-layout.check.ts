import {
  FALLBACK_WINDOW_WIDTH,
  MAX_CARD_WIDTH,
  MIN_CARD_HEIGHT,
  computeSwipeCardHeight,
  computeSwipeCardMetrics,
} from './card-layout';

let passed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  passed += 1;
}

function assertClose(actual: number, expected: number, message: string): void {
  assert(Math.abs(actual - expected) < 1e-6, `${message} (got ${actual}, expected ${expected})`);
}

// 1. computeSwipeCardHeight — no measurement yet
{
  const r1 = computeSwipeCardHeight({ frontHeight: 0, backHeight: 0 });
  assert(r1.cardHeight === MIN_CARD_HEIGHT, 'unmeasured height defaults to 400');
  assert(r1.backOverflows === false, 'unmeasured height does not overflow');

  const r2 = computeSwipeCardHeight({ frontHeight: 0, backHeight: 0, maxHeight: 0 });
  assert(r2.cardHeight === MIN_CARD_HEIGHT, 'zero maxHeight ignored when unmeasured');
  assert(r2.backOverflows === false, 'zero maxHeight does not overflow when unmeasured');

  const r3 = computeSwipeCardHeight({ frontHeight: 0, backHeight: 0, maxHeight: 600 });
  assert(r3.cardHeight === MIN_CARD_HEIGHT, 'unmeasured faces with deck >= 400 stay 400');
  assert(r3.backOverflows === false, 'unmeasured faces with deck >= 400 do not overflow');
}

// 2. Short content both faces < 400
{
  const r = computeSwipeCardHeight({ frontHeight: 220, backHeight: 310, maxHeight: 600 });
  assert(r.cardHeight === 400, 'short content keeps minimum 400');
  assert(r.backOverflows === false, 'short content does not overflow');
}

// 3. Back taller than front and > 400, fits within deck
{
  const r = computeSwipeCardHeight({ frontHeight: 240, backHeight: 480, maxHeight: 600 });
  assert(r.cardHeight === 480, 'back taller than front expands card to back height');
  assert(r.backOverflows === false, 'back fitting within deck does not overflow');
}

// 4. Front taller than back and > 400, fits within deck
{
  const r = computeSwipeCardHeight({ frontHeight: 470, backHeight: 320, maxHeight: 600 });
  assert(r.cardHeight === 470, 'front taller than back expands card to front height');
  assert(r.backOverflows === false, 'shorter back does not overflow');
}

// 5. Back taller than deck cap
{
  const r = computeSwipeCardHeight({ frontHeight: 240, backHeight: 580, maxHeight: 500 });
  assert(r.cardHeight === 500, 'back exceeding deck cap is clamped to maxHeight');
  assert(r.backOverflows === true, 'back exceeding deck cap reports overflow');
}

// 6. Back exactly equals deck cap
{
  const r = computeSwipeCardHeight({ frontHeight: 240, backHeight: 500, maxHeight: 500 });
  assert(r.cardHeight === 500, 'back equal to deck cap stays at maxHeight');
  assert(r.backOverflows === false, 'back equal to deck cap does not overflow');
}

// 7. Back taller than 400 when deck maxHeight not measured yet
{
  const r = computeSwipeCardHeight({ frontHeight: 240, backHeight: 620, maxHeight: 0 });
  assert(r.cardHeight === 620, 'back height used directly when maxHeight is 0');
  assert(r.backOverflows === false, 'no overflow reported when maxHeight is 0');
}

// 8. Deck height < 400
{
  const r1 = computeSwipeCardHeight({ frontHeight: 0, backHeight: 0, maxHeight: 320 });
  assert(r1.cardHeight === 320, 'deck height < 400 caps unmeasured card height');
  assert(r1.backOverflows === false, 'deck height < 400 unmeasured does not overflow');

  const r2 = computeSwipeCardHeight({ frontHeight: 200, backHeight: 290, maxHeight: 320 });
  assert(r2.cardHeight === 320, 'deck height < 400 caps short content to deck height');
  assert(r2.backOverflows === false, 'back fitting inside small deck does not overflow');

  const r3 = computeSwipeCardHeight({ frontHeight: 200, backHeight: 360, maxHeight: 320 });
  assert(r3.cardHeight === 320, 'deck height < 400 caps taller back to deck height');
  assert(r3.backOverflows === true, 'back < 400 exceeding small deck reports overflow');

  const r4 = computeSwipeCardHeight({ frontHeight: 360, backHeight: 280, maxHeight: 320 });
  assert(r4.cardHeight === 320, 'deck height < 400 caps taller front to deck height');
  assert(r4.backOverflows === false, 'front overflow alone does not set backOverflows');
}

// 9. Non-finite / negative values treated as 0
{
  const r1 = computeSwipeCardHeight({
    frontHeight: Number.NaN,
    backHeight: -50,
    minHeight: Number.POSITIVE_INFINITY,
    maxHeight: Number.NaN,
  });
  assert(r1.cardHeight === 0, 'non-finite minHeight sanitized to 0');
  assert(r1.backOverflows === false, 'negative backHeight sanitized to 0');

  const r2 = computeSwipeCardHeight({
    frontHeight: -10,
    backHeight: Number.POSITIVE_INFINITY,
    maxHeight: -100,
  });
  assert(r2.cardHeight === 400, 'invalid maxHeight ignored and minHeight 400 kept');
  assert(r2.backOverflows === false, 'non-finite backHeight does not trigger overflow');
}

// 10. Custom minHeight respected
{
  const r = computeSwipeCardHeight({
    frontHeight: 150,
    backHeight: 200,
    minHeight: 300,
    maxHeight: 500,
  });
  assert(r.cardHeight === 300, 'custom minHeight respected');
  assert(r.backOverflows === false, 'back below custom minHeight does not overflow');
}

// 11. computeSwipeCardMetrics — mobile portrait (390)
{
  const m = computeSwipeCardMetrics(390);
  assert(m.screenWidth === 390, 'mobile screenWidth preserved');
  assert(m.cardWidth === 342, 'mobile cardWidth subtracts 48px margin');
  assertClose(m.swipeXThreshold, 390 * 0.28, 'mobile swipeXThreshold is 28% of width');
  assert(m.swipeExitX === 585, 'mobile swipeExitX is 1.5x width');
}

// 12. computeSwipeCardMetrics — wide web/tablet (1200)
{
  const m = computeSwipeCardMetrics(1200);
  assert(m.screenWidth === 1200, 'wide screenWidth preserved');
  assert(m.cardWidth === MAX_CARD_WIDTH, 'wide cardWidth capped at MAX_CARD_WIDTH');
  assertClose(m.swipeXThreshold, 336, 'wide swipeXThreshold scales with window width');
  assert(m.swipeExitX === 1800, 'wide swipeExitX scales with window width');
}

// 13. computeSwipeCardMetrics — narrow viewport (300 and 32)
{
  const m1 = computeSwipeCardMetrics(300);
  assert(m1.cardWidth === 252, 'narrow 300px viewport cardWidth is 252');
  const m2 = computeSwipeCardMetrics(32);
  assert(m2.cardWidth === 0, 'ultra-narrow 32px viewport clamps cardWidth to 0');
  assert(m2.swipeXThreshold >= 1, 'ultra-narrow viewport keeps swipeXThreshold >= 1');
}

// 14. computeSwipeCardMetrics — invalid widths fall back cleanly
{
  for (const bad of [0, -200, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const m = computeSwipeCardMetrics(bad);
    assert(m.screenWidth === FALLBACK_WINDOW_WIDTH, `invalid width ${String(bad)} falls back to ${FALLBACK_WINDOW_WIDTH}`);
    assert(m.swipeXThreshold > 0, `invalid width ${String(bad)} keeps swipeXThreshold > 0`);
    assert(m.cardWidth === FALLBACK_WINDOW_WIDTH - 48, `invalid width ${String(bad)} computes fallback cardWidth`);
  }
}

console.log(`card-layout: ${passed} checks passed`);
