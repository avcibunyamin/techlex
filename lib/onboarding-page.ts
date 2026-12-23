export const ONBOARDING_TOTAL_PAGES = 5;
export const ONBOARDING_CATEGORIES_PAGE = 3;
export const ONBOARDING_NAV_COOLDOWN_MS = 350;
export const ONBOARDING_NAV_SETTLE_MS = 600;

export interface OnboardingPendingNav {
  targetPage: number;
  direction: 1 | -1;
  startedAt: number;
}

export interface OnboardingScrollResolution {
  page: number;
  clampOffsetX: number | null;
}

export interface OnboardingStepResult {
  shouldScroll: boolean;
  nextPage: number;
  nextPending: OnboardingPendingNav | null;
}

export interface OnboardingPendingCheck {
  ignore: boolean;
  clearPending: boolean;
}

export function pageFromOffset(offsetX: number, width: number, total: number): number {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(offsetX)) {
    return 0;
  }
  const raw = Math.round(offsetX / width);
  if (raw <= 0) return 0;
  if (raw >= safeTotal - 1) return safeTotal - 1;
  return raw;
}

export function offsetForPage(page: number, width: number, total: number): number {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(page)) {
    return 0;
  }
  const clampedPage = Math.min(safeTotal - 1, Math.max(0, Math.floor(page)));
  return clampedPage * width;
}

export function maxAllowedOnboardingPage(
  total: number,
  categoriesPage: number,
  selectedCategoryCount: number
): number {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1) return 0;
  const lastPage = safeTotal - 1;
  const safeCount = Number.isFinite(selectedCategoryCount) ? selectedCategoryCount : 0;
  if (safeCount > 0) return lastPage;
  const safeGate = Number.isFinite(categoriesPage) ? Math.floor(categoriesPage) : 0;
  return Math.min(lastPage, Math.max(0, safeGate));
}

export function resolveOnboardingScroll(
  offsetX: number,
  width: number,
  total: number,
  maxAllowedPage: number
): OnboardingScrollResolution {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(offsetX)) {
    return { page: 0, clampOffsetX: null };
  }
  const lastPage = safeTotal - 1;
  const safeMax = Number.isFinite(maxAllowedPage)
    ? Math.min(lastPage, Math.max(0, Math.floor(maxAllowedPage)))
    : 0;
  const rawPage = pageFromOffset(offsetX, width, safeTotal);
  const clampedPage = Math.min(rawPage, safeMax);
  const maxOffsetX = offsetForPage(safeMax, width, safeTotal);
  const clampOffsetX = safeMax < lastPage && offsetX > maxOffsetX + 1 ? maxOffsetX : null;
  return { page: clampedPage, clampOffsetX };
}

export function resolveOnboardingStep(
  currentPage: number,
  direction: 1 | -1,
  total: number,
  maxAllowedPage: number,
  lastNav: OnboardingPendingNav | null,
  now: number,
  cooldownMs: number = ONBOARDING_NAV_COOLDOWN_MS
): OnboardingStepResult {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1) {
    return { shouldScroll: false, nextPage: 0, nextPending: null };
  }
  const lastPage = safeTotal - 1;
  const safeMax = Number.isFinite(maxAllowedPage)
    ? Math.min(lastPage, Math.max(0, Math.floor(maxAllowedPage)))
    : 0;
  const safeCurrent = Number.isFinite(currentPage)
    ? Math.min(safeMax, Math.max(0, Math.floor(currentPage)))
    : 0;
  const safeCooldown =
    Number.isFinite(cooldownMs) && cooldownMs >= 0
      ? cooldownMs
      : ONBOARDING_NAV_COOLDOWN_MS;
  if (
    lastNav &&
    lastNav.direction === direction &&
    Number.isFinite(now) &&
    Number.isFinite(lastNav.startedAt)
  ) {
    const elapsed = now - lastNav.startedAt;
    if (elapsed >= 0 && elapsed < safeCooldown) {
      return { shouldScroll: false, nextPage: safeCurrent, nextPending: lastNav };
    }
  }
  const nextPage = Math.min(safeMax, Math.max(0, safeCurrent + direction));
  if (nextPage === safeCurrent) {
    return { shouldScroll: false, nextPage: safeCurrent, nextPending: lastNav };
  }
  return {
    shouldScroll: true,
    nextPage,
    nextPending: {
      targetPage: nextPage,
      direction,
      startedAt: Number.isFinite(now) ? now : 0,
    },
  };
}

export function evaluatePendingNavScroll(
  offsetX: number,
  width: number,
  total: number,
  pendingNav: OnboardingPendingNav | null,
  now: number,
  settleMs: number = ONBOARDING_NAV_SETTLE_MS
): OnboardingPendingCheck {
  if (!pendingNav) {
    return { ignore: false, clearPending: false };
  }
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(offsetX)) {
    return { ignore: false, clearPending: true };
  }
  const safeSettle =
    Number.isFinite(settleMs) && settleMs >= 0
      ? settleMs
      : ONBOARDING_NAV_SETTLE_MS;
  const elapsed =
    Number.isFinite(now) && Number.isFinite(pendingNav.startedAt)
      ? now - pendingNav.startedAt
      : Number.NaN;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= safeSettle) {
    return { ignore: false, clearPending: true };
  }
  const targetOffset = offsetForPage(pendingNav.targetPage, width, safeTotal);
  if (Math.abs(offsetX - targetOffset) <= 2) {
    return { ignore: false, clearPending: true };
  }
  return { ignore: true, clearPending: false };
}

export function isRecentArrivalOnLastPage(
  lastNav: OnboardingPendingNav | null,
  total: number,
  now: number,
  cooldownMs: number = ONBOARDING_NAV_COOLDOWN_MS
): boolean {
  if (!lastNav || lastNav.direction !== 1) return false;
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || lastNav.targetPage !== safeTotal - 1) return false;
  const safeCooldown =
    Number.isFinite(cooldownMs) && cooldownMs >= 0
      ? cooldownMs
      : ONBOARDING_NAV_COOLDOWN_MS;
  if (!Number.isFinite(now) || !Number.isFinite(lastNav.startedAt)) return false;
  const elapsed = now - lastNav.startedAt;
  return elapsed >= 0 && elapsed < safeCooldown;
}
