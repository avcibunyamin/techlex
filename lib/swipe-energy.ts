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

export interface EnergyRefillResult {
  energy: number;
  lastRefill: number;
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

/**
 * Resolves energy refill over elapsed time. Preserves partial refill remainder
 * on incomplete refills, sets lastRefill to `now` when reaching max, and
 * returns null when already full, clock moved backward, or inputs are invalid.
 */
export function resolveEnergyRefill(
  energy: number,
  lastRefill: number,
  now: number,
  max: number,
  refillMs: number
): EnergyRefillResult | null {
  if (
    !Number.isFinite(energy) ||
    !Number.isFinite(lastRefill) ||
    !Number.isFinite(now) ||
    !Number.isFinite(max) ||
    !Number.isFinite(refillMs) ||
    max <= 0 ||
    refillMs <= 0
  ) {
    return null;
  }
  if (energy >= max) return null;

  const elapsed = now - lastRefill;
  if (elapsed < 0) return null;

  const refills = Math.floor(elapsed / refillMs);
  if (refills <= 0) return null;

  const nextEnergy = Math.min(Math.max(0, energy) + refills, max);
  const nextLastRefill = nextEnergy >= max ? now : lastRefill + refills * refillMs;
  return { energy: nextEnergy, lastRefill: nextLastRefill };
}

/**
 * Resolves energy and refill anchor when consuming 1 energy.
 * Starts the refill clock (`now`) when dropping from full (`energy >= max`).
 */
export function resolveEnergyAfterConsume(
  energy: number,
  lastRefill: number,
  now: number,
  max: number
): EnergyRefillResult | null {
  if (!Number.isFinite(energy) || energy <= 0) return null;
  const safeNow = Number.isFinite(now) ? now : lastRefill;
  return {
    energy: energy - 1,
    lastRefill: Number.isFinite(max) && energy >= max ? safeNow : lastRefill,
  };
}
