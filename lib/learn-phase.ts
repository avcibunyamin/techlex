export type LearnPhase = 'choose' | 'deck' | 'daily';

export type LearnFocusPhaseInput = {
  readonly hasStudyDeck: boolean;
  readonly reviewMode: boolean;
  readonly forceDeck?: boolean;
};

/** Returns true when a non-empty shuffle route token differs from the last consumed token. */
export function isNewShuffleToken(
  token: string | null | undefined,
  lastConsumedToken: string | null | undefined
): boolean {
  const normalized = typeof token === 'string' ? token.trim() : '';
  if (!normalized) return false;
  const last = typeof lastConsumedToken === 'string' ? lastConsumedToken.trim() : '';
  return normalized !== last;
}

/** Resolve initial/focus phase for the Learn tab: open deck when forced by shuffle, a study deck, or review mode. */
export function resolveLearnFocusPhase(
  input: LearnFocusPhaseInput
): Extract<LearnPhase, 'choose' | 'deck'> {
  return input.forceDeck || input.hasStudyDeck || input.reviewMode ? 'deck' : 'choose';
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

export type LearnRefocusInput = {
  readonly currentPhase: LearnPhase;
  readonly previousStudyDeck: object | null;
  readonly nextStudyDeck: object | null;
  readonly previousReviewMode: boolean;
  readonly nextReviewMode: boolean;
  readonly forceDeck?: boolean;
};

export type LearnRefocusResult = {
  readonly phase: LearnPhase;
  readonly shouldRestart: boolean;
};

function normalizeStudyDeckRef(deck: object | null | undefined): object | null {
  return typeof deck === 'object' && deck !== null ? deck : null;
}

/**
 * Resolve phase and deck restart when the Learn tab regains focus.
 * Preserves currentPhase ('choose', 'deck', or 'daily') without restarting
 * when neither studyDeck object reference nor reviewMode changed while unfocused.
 */
export function resolveLearnRefocus(
  input: LearnRefocusInput
): LearnRefocusResult {
  if (input.forceDeck) {
    return {
      phase: 'deck',
      shouldRestart: true,
    };
  }

  const prevStudyDeck = normalizeStudyDeckRef(input.previousStudyDeck);
  const nextStudyDeck = normalizeStudyDeckRef(input.nextStudyDeck);
  const studyDeckChanged = prevStudyDeck !== nextStudyDeck;
  const reviewModeChanged = input.previousReviewMode !== input.nextReviewMode;

  if (!studyDeckChanged && !reviewModeChanged) {
    return {
      phase: input.currentPhase,
      shouldRestart: false,
    };
  }

  return {
    phase: resolveLearnFocusPhase({
      hasStudyDeck: nextStudyDeck !== null,
      reviewMode: input.nextReviewMode,
    }),
    shouldRestart: true,
  };
}
