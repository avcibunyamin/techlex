import {
  shouldSpendSwipeEnergy,
  shouldRefundSwipeEnergy,
  shouldRefundCancelledSwipe,
  resolveEnergyAfterRefund,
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

console.log(`swipe-energy: ${passed} checks passed`);
