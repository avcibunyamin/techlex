export type LearnDeckMode = 'normal' | 'review' | 'study';

export interface LearnDeckModeInput {
  readonly hasStudyDeck: boolean;
  readonly reviewMode: boolean;
}

export interface StudyDeckIdentityInput {
  readonly label: string;
  readonly terms: readonly { readonly id: string }[];
}

export interface LearnDeckKeyInput {
  readonly mode: LearnDeckMode;
  readonly selectedTags: readonly string[];
  readonly studyDeckId: string | null;
  readonly restartCount: number;
}

/** Resolve active Learn deck mode; an explicit study deck overrides reviewMode. */
export function resolveLearnDeckMode(input: LearnDeckModeInput): LearnDeckMode {
  if (input.hasStudyDeck) return 'study';
  if (input.reviewMode) return 'review';
  return 'normal';
}

/** Build a stable identity string for a StudyDeck based on its label and ordered term IDs. */
export function getStudyDeckId(
  studyDeck: StudyDeckIdentityInput | null | undefined
): string | null {
  if (!studyDeck) return null;
  return JSON.stringify([studyDeck.label, studyDeck.terms.map((t) => t.id)]);
}

/** Build a collision-free deck snapshot key that excludes progress so swipes do not reset the deck. */
export function buildLearnDeckKey(input: LearnDeckKeyInput): string {
  const normalizedTags = Array.from(new Set(input.selectedTags)).sort();
  const normalizedStudyDeckId = input.studyDeckId ?? null;
  const normalizedRestartCount =
    typeof input.restartCount === 'number' && Number.isFinite(input.restartCount)
      ? Math.max(0, Math.floor(input.restartCount))
      : 0;
  return JSON.stringify([
    input.mode,
    normalizedTags,
    normalizedStudyDeckId,
    normalizedRestartCount,
  ]);
}

/** Return true when the Learn deck snapshot should be refreshed for the new deck key. */
export function shouldRefreshLearnDeck(
  previousKey: string | null,
  nextKey: string
): boolean {
  return previousKey === null || previousKey !== nextKey;
}
