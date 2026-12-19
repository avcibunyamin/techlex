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
