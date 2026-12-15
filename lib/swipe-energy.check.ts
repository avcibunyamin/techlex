import {
  shouldSpendSwipeEnergy,
  shouldRefundSwipeEnergy,
  shouldRefundCancelledSwipe,
  resolveEnergyAfterRefund,
  resolveEnergyRefill,
  resolveEnergyAfterConsume,
} from './swipe-energy';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

const MAX_ENERGY = 30;

// 1. Normal unseen swipe (non-premium) spends energy and undo refunds
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: false,
    isReviewMode: false,
    isPracticeMode: false,
    isPremium: false,
  }),
  true,
  'normal unseen swipe spends energy'
);
assertEqual(
  shouldRefundSwipeEnergy({ energySpent: true, isPremium: false }),
  true,
  'undo refunds when energySpent is true for non-premium'
);
assertEqual(
  resolveEnergyAfterRefund(29, MAX_ENERGY, { energySpent: true, isPremium: false }),
  30,
  'refund increments 29 to 30'
);
assertEqual(
  resolveEnergyAfterRefund(0, MAX_ENERGY, { energySpent: true, isPremium: false }),
  1,
  'refund increments 0 to 1'
);

// 2. Review mode never spends and undo never refunds
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: false,
    isReviewMode: true,
    isPracticeMode: false,
    isPremium: false,
  }),
  false,
  'review mode unseen swipe does not spend energy'
);
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: true,
    isReviewMode: true,
    isPracticeMode: false,
    isPremium: false,
  }),
  false,
  'review mode seen swipe does not spend energy'
);
assertEqual(
  shouldRefundSwipeEnergy({ energySpent: false, isPremium: false }),
  false,
  'review mode undo with energySpent=false does not refund'
);
assertEqual(
  resolveEnergyAfterRefund(20, MAX_ENERGY, { energySpent: false, isPremium: false }),
  20,
  'review mode undo leaves energy at 20'
);

// 3. Practice mode never spends and undo never refunds
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: false,
    isReviewMode: false,
    isPracticeMode: true,
    isPremium: false,
  }),
  false,
  'practice mode unseen swipe does not spend energy'
);
assertEqual(
  resolveEnergyAfterRefund(15, MAX_ENERGY, { energySpent: false, isPremium: false }),
  15,
  'practice mode undo leaves energy at 15'
);

// 4. In-session repeat card in normal mode does not spend or refund
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: true,
    isReviewMode: false,
    isPracticeMode: false,
    isPremium: false,
  }),
  false,
  'in-session repeat card does not spend energy'
);
assertEqual(
  resolveEnergyAfterRefund(22, MAX_ENERGY, { energySpent: false, isPremium: false }),
  22,
  'in-session repeat undo leaves energy at 22'
);

// 5. Premium never spends and never receives refunds
assertEqual(
  shouldSpendSwipeEnergy({
    isSeenInSession: false,
    isReviewMode: false,
    isPracticeMode: false,
    isPremium: true,
  }),
  false,
  'premium swipe does not spend energy'
);
assertEqual(
  shouldRefundSwipeEnergy({ energySpent: false, isPremium: true }),
  false,
  'premium does not refund when energySpent is false'
);
assertEqual(
  shouldRefundSwipeEnergy({ energySpent: true, isPremium: true }),
  false,
  'premium does not refund even if energySpent is true'
);
assertEqual(
  resolveEnergyAfterRefund(999, MAX_ENERGY, { energySpent: true, isPremium: true }),
  999,
  'premium energy 999 stays untouched on refund'
);
assertEqual(
  shouldRefundCancelledSwipe({
    hadPendingTimer: true,
    pendingEnergySpent: true,
    isPremium: true,
  }),
  false,
  'premium never refunds on cancelled button swipe'
);

// 6. Cancelled button swipe refund rules
assertEqual(
  shouldRefundCancelledSwipe({
    hadPendingTimer: true,
    pendingEnergySpent: true,
    isPremium: false,
  }),
  true,
  'cancelled pending button swipe refunds spent energy'
);
assertEqual(
  shouldRefundCancelledSwipe({
    hadPendingTimer: true,
    pendingEnergySpent: false,
    isPremium: false,
  }),
  false,
  'cancelled pending button swipe without spent energy does not refund'
);
assertEqual(
  shouldRefundCancelledSwipe({
    hadPendingTimer: false,
    pendingEnergySpent: true,
    isPremium: false,
  }),
  false,
  'already-committed swipe without pending timer does not refund on cancel'
);

// 7. MAX_ENERGY cap and non-finite / negative guards
assertEqual(
  resolveEnergyAfterRefund(MAX_ENERGY, MAX_ENERGY, { energySpent: true, isPremium: false }),
  MAX_ENERGY,
  'refund does not exceed MAX_ENERGY'
);
assertEqual(
  resolveEnergyAfterRefund(35, MAX_ENERGY, { energySpent: true, isPremium: false }),
  MAX_ENERGY,
  'refund clamps non-premium overflow to MAX_ENERGY'
);
assertEqual(
  resolveEnergyAfterRefund(Number.NaN, MAX_ENERGY, { energySpent: true, isPremium: false }),
  1,
  'refund treats NaN energy as 0 and clamps to 1'
);
assertEqual(
  resolveEnergyAfterRefund(-5, MAX_ENERGY, { energySpent: true, isPremium: false }),
  1,
  'refund treats negative energy as 0 and clamps to 1'
);
assertEqual(
  resolveEnergyAfterRefund(0, 0, { energySpent: true, isPremium: false }),
  0,
  'refund respects zero maxEnergy'
);

// 8. Input immutability across all four helpers
const frozenSpendInput = Object.freeze({
  isSeenInSession: false,
  isReviewMode: false,
  isPracticeMode: false,
  isPremium: false,
});
const frozenRefundInput = Object.freeze({
  energySpent: true,
  isPremium: false,
});
const frozenCancelInput = Object.freeze({
  hadPendingTimer: true,
  pendingEnergySpent: true,
  isPremium: false,
});

if (
  shouldSpendSwipeEnergy(frozenSpendInput) !== true ||
  shouldRefundSwipeEnergy(frozenRefundInput) !== true ||
  shouldRefundCancelledSwipe(frozenCancelInput) !== true ||
  resolveEnergyAfterRefund(10, MAX_ENERGY, frozenRefundInput) !== 11
) {
  throw new Error('frozen input immutability check failed');
}
passed += 1;

// 9. Energy refill clock: waiting hours at full energy then single spend
const MIN_MS = 60 * 1000;
const REFILL_MS = 5 * MIN_MS;
const T0 = 1_700_000_000_000;
const T1 = T0 + 3 * 60 * MIN_MS; // 3 hours idle at 30/30

assertEqual(
  resolveEnergyRefill(MAX_ENERGY, T0, T1, MAX_ENERGY, REFILL_MS),
  null,
  'idle at full energy produces no refill'
);

const afterFirstSpend = resolveEnergyAfterConsume(MAX_ENERGY, T0, T1, MAX_ENERGY);
assertEqual(afterFirstSpend?.energy, 29, 'first spend at full drops energy to 29');
assertEqual(afterFirstSpend?.lastRefill, T1, 'first spend at full starts refill clock at now');

assertEqual(
  resolveEnergyRefill(afterFirstSpend!.energy, afterFirstSpend!.lastRefill, T1, MAX_ENERGY, REFILL_MS),
  null,
  'immediately after first spend does not refill'
);
assertEqual(
  resolveEnergyRefill(
    afterFirstSpend!.energy,
    afterFirstSpend!.lastRefill,
    T1 + 4 * MIN_MS,
    MAX_ENERGY,
    REFILL_MS
  ),
  null,
  '4 minutes after first spend does not refill'
);

const afterSecondSpend = resolveEnergyAfterConsume(
  afterFirstSpend!.energy,
  afterFirstSpend!.lastRefill,
  T1 + 2 * MIN_MS,
  MAX_ENERGY
);
assertEqual(afterSecondSpend?.energy, 28, 'second spend drops energy to 28');
assertEqual(afterSecondSpend?.lastRefill, T1, 'second spend below max preserves refill anchor');

const refillAfterFive = resolveEnergyRefill(
  afterSecondSpend!.energy,
  afterSecondSpend!.lastRefill,
  T1 + 5 * MIN_MS,
  MAX_ENERGY,
  REFILL_MS
);
assertEqual(refillAfterFive?.energy, 29, '5 minutes after first spend refills 28 to 29');
assertEqual(refillAfterFive?.lastRefill, T1 + 5 * MIN_MS, 'refill advances anchor by 5 minutes');

assertEqual(
  resolveEnergyAfterConsume(0, T1, T1 + MIN_MS, MAX_ENERGY),
  null,
  'consuming at zero energy returns null'
);

// 10. Partial refill preserves remainder (9 minutes -> +1 energy, 4 minutes kept)
const partialNine = resolveEnergyRefill(25, T0, T0 + 9 * MIN_MS, MAX_ENERGY, REFILL_MS);
assertEqual(partialNine?.energy, 26, '9 minutes elapsed refills 1 energy (25 -> 26)');
assertEqual(partialNine?.lastRefill, T0 + 5 * MIN_MS, '9 minutes elapsed preserves 4 remaining minutes');

const partialOneMinLater = resolveEnergyRefill(
  partialNine!.energy,
  partialNine!.lastRefill,
  T0 + 10 * MIN_MS,
  MAX_ENERGY,
  REFILL_MS
);
assertEqual(partialOneMinLater?.energy, 27, '1 minute later (10m total) refills second energy (26 -> 27)');
assertEqual(partialOneMinLater?.lastRefill, T0 + 10 * MIN_MS, 'second refill advances anchor to 10m');

const partialFourteen = resolveEnergyRefill(20, T0, T0 + 14 * MIN_MS, MAX_ENERGY, REFILL_MS);
assertEqual(partialFourteen?.energy, 22, '14 minutes elapsed refills 2 energy (20 -> 22)');
assertEqual(partialFourteen?.lastRefill, T0 + 10 * MIN_MS, '14 minutes elapsed preserves 4 remaining minutes');

// 11. Reaching max resets lastRefill to now
const reachMaxNine = resolveEnergyRefill(29, T0, T0 + 9 * MIN_MS, MAX_ENERGY, REFILL_MS);
assertEqual(reachMaxNine?.energy, 30, '29 -> 30 reaches max after 9 minutes');
assertEqual(reachMaxNine?.lastRefill, T0 + 9 * MIN_MS, 'reaching max sets lastRefill to now');

const reachMaxOvershoot = resolveEnergyRefill(25, T0, T0 + 60 * MIN_MS, MAX_ENERGY, REFILL_MS);
assertEqual(reachMaxOvershoot?.energy, 30, 'overshoot clamps energy at max 30');
assertEqual(reachMaxOvershoot?.lastRefill, T0 + 60 * MIN_MS, 'overshoot reaching max sets lastRefill to now');

// 12. Backward clock, already max, sub-interval, and invalid inputs
assertEqual(
  resolveEnergyRefill(20, T0, T0 - MIN_MS, MAX_ENERGY, REFILL_MS),
  null,
  'backward clock (now < lastRefill) returns null'
);
assertEqual(
  resolveEnergyRefill(MAX_ENERGY, T0, T0 + 10 * MIN_MS, MAX_ENERGY, REFILL_MS),
  null,
  'already at max returns null'
);
assertEqual(
  resolveEnergyRefill(999, T0, T0 + 10 * MIN_MS, MAX_ENERGY, REFILL_MS),
  null,
  'above max (premium 999) returns null'
);
assertEqual(
  resolveEnergyRefill(20, T0, T0 + REFILL_MS - 1, MAX_ENERGY, REFILL_MS),
  null,
  'sub-interval (4m59.999s) returns null'
);
assertEqual(
  resolveEnergyRefill(20, T0, T0 + REFILL_MS, MAX_ENERGY, 0),
  null,
  'zero refillMs returns null'
);
assertEqual(
  resolveEnergyRefill(20, T0, T0 + REFILL_MS, 0, REFILL_MS),
  null,
  'zero max returns null'
);
assertEqual(
  resolveEnergyRefill(Number.NaN, T0, T0 + REFILL_MS, MAX_ENERGY, REFILL_MS),
  null,
  'NaN energy returns null'
);

console.log(`swipe-energy: ${passed} checks passed`);
