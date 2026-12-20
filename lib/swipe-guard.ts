export function canAcceptSwipe(
  currentIndex: number,
  deckLength: number,
  isAnimating: boolean
): boolean {
  if (isAnimating) return false;
  if (!Number.isFinite(currentIndex) || !Number.isFinite(deckLength)) return false;
  if (currentIndex < 0 || currentIndex >= deckLength) return false;
  return true;
}

export function isPanSwipeLocked(
  panLocked: boolean,
  swipeLocked: boolean
): boolean {
  return panLocked || swipeLocked;
}

export function canFlipCard(
  isExiting: boolean,
  swipeLocked: boolean
): boolean {
  return !isExiting && !swipeLocked;
}

export function canUndoSwipe(
  hasHistory: boolean,
  currentIndex: number,
  isAnimating: boolean
): boolean {
  if (!hasHistory || isAnimating) return false;
  if (!Number.isFinite(currentIndex) || currentIndex <= 0) return false;
  return true;
}
