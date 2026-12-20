export const MIN_CARD_HEIGHT = 400;
export const MAX_CARD_WIDTH = 600;
export const CARD_HORIZONTAL_MARGIN = 48;
export const SWIPE_X_THRESHOLD_RATIO = 0.28;
export const SWIPE_EXIT_MULTIPLIER = 1.5;
export const FALLBACK_WINDOW_WIDTH = 375;

function sanitizeNonNegative(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export interface SwipeCardMetrics {
  screenWidth: number;
  cardWidth: number;
  swipeXThreshold: number;
  swipeExitX: number;
}

export function computeSwipeCardMetrics(windowWidth: number): SwipeCardMetrics {
  const screenWidth =
    typeof windowWidth === 'number' &&
    Number.isFinite(windowWidth) &&
    windowWidth > 0
      ? windowWidth
      : FALLBACK_WINDOW_WIDTH;
  const cardWidth = Math.min(
    Math.max(0, screenWidth - CARD_HORIZONTAL_MARGIN),
    MAX_CARD_WIDTH
  );
  const swipeXThreshold = Math.max(1, screenWidth * SWIPE_X_THRESHOLD_RATIO);
  const swipeExitX = screenWidth * SWIPE_EXIT_MULTIPLIER;
  return { screenWidth, cardWidth, swipeXThreshold, swipeExitX };
}

export interface CardHeightInput {
  frontHeight: number;
  backHeight: number;
  minHeight?: number;
  maxHeight?: number;
}

export interface CardHeightResult {
  cardHeight: number;
  backOverflows: boolean;
}

export function computeSwipeCardHeight(input: CardHeightInput): CardHeightResult {
  const front = sanitizeNonNegative(input.frontHeight);
  const back = sanitizeNonNegative(input.backHeight);
  const min =
    input.minHeight === undefined
      ? MIN_CARD_HEIGHT
      : sanitizeNonNegative(input.minHeight);
  const max = sanitizeNonNegative(input.maxHeight);
  const naturalHeight = Math.max(min, front, back);
  const cardHeight = max > 0 ? Math.min(naturalHeight, max) : naturalHeight;
  const backOverflows = back > cardHeight;
  return { cardHeight, backOverflows };
}
