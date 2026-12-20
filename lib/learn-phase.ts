export type LearnPhase = 'choose' | 'deck' | 'daily';

export type LearnFocusPhaseInput = {
  readonly hasStudyDeck: boolean;
  readonly reviewMode: boolean;
};

/** Resolve initial/focus phase for the Learn tab: open deck when a study deck or review mode is active. */
export function resolveLearnFocusPhase(
  input: LearnFocusPhaseInput
): Extract<LearnPhase, 'choose' | 'deck'> {
  return input.hasStudyDeck || input.reviewMode ? 'deck' : 'choose';
}

export type LearnModeToggleTarget = 'new' | 'review';

export type LearnModeToggleLabelKey = 'learn.newTerms' | 'learn.reviewMode';

export type LearnModeToggleInput = {
  readonly reviewMode: boolean;
  readonly reviewCount: number;
};

export type LearnModeToggleState = {
  readonly canToggle: boolean;
  readonly nextMode: LearnModeToggleTarget;
  readonly labelKey: LearnModeToggleLabelKey;
};

/**
 * Resolve deck header mode toggle state: returning to new terms is always
 * enabled, while switching into review mode requires at least one due card.
 */
export function resolveLearnModeToggle(
  input: LearnModeToggleInput
): LearnModeToggleState {
  if (input.reviewMode) {
    return {
      canToggle: true,
      nextMode: 'new',
      labelKey: 'learn.newTerms',
    };
  }

  const safeReviewCount =
    typeof input.reviewCount === 'number' &&
    Number.isFinite(input.reviewCount) &&
    input.reviewCount > 0
      ? Math.floor(input.reviewCount)
      : 0;

  return {
    canToggle: safeReviewCount > 0,
    nextMode: 'review',
    labelKey: 'learn.reviewMode',
  };
}
