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
