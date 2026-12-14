export interface SwipeEnergyInput {
  isSeenInSession: boolean;
  isReviewMode: boolean;
  isPracticeMode: boolean;
  isPremium: boolean;
}

export interface SwipeEnergyRefundInput {
  energySpent: boolean;
  isPremium: boolean;
}

export interface CancelledSwipeRefundInput {
  hadPendingTimer: boolean;
  pendingEnergySpent: boolean;
  isPremium: boolean;
}

/**
 * Returns true when committing a card swipe should deduct 1 energy.
 * Review mode, practice mode, in-session repeats, and premium users are free.
 */
export function shouldSpendSwipeEnergy(input: SwipeEnergyInput): boolean {
  return !input.isSeenInSession && !input.isReviewMode && !input.isPracticeMode && !input.isPremium;
}

/**
 * Returns true when an undone swipe should refund 1 energy.
 */
export function shouldRefundSwipeEnergy(input: SwipeEnergyRefundInput): boolean {
  return input.energySpent && !input.isPremium;
}

/**
 * Returns true when cancelling an in-flight button swipe should refund 1 energy.
 */
export function shouldRefundCancelledSwipe(input: CancelledSwipeRefundInput): boolean {
  return (
    input.hadPendingTimer &&
    shouldRefundSwipeEnergy({
      energySpent: input.pendingEnergySpent,
      isPremium: input.isPremium,
    })
  );
}

/**
 * Computes the next energy level after an undo or cancelled-swipe refund,
 * clamping non-premium energy to [0, maxEnergy] and leaving premium untouched.
 */
export function resolveEnergyAfterRefund(
  currentEnergy: number,
  maxEnergy: number,
  input: SwipeEnergyRefundInput
): number {
  if (!shouldRefundSwipeEnergy(input)) {
    return currentEnergy;
  }
  const safeCurrent = Number.isFinite(currentEnergy) ? Math.max(0, currentEnergy) : 0;
  const safeMax = Number.isFinite(maxEnergy) ? Math.max(0, maxEnergy) : 0;
  return Math.min(safeCurrent + 1, safeMax);
}
