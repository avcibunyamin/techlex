// Pure quiz session decision helpers (no React, no Expo, no store imports).
// Verified by lib/quiz-session.check.ts.

export interface QuizScopeLike {
  ids: readonly string[];
  label: string;
}

export type QuizSessionState = 'idle' | 'active' | 'results';

export type QuizLaunchPackOutcome = 'start' | 'error' | 'ignore';

export type StudyMissedOutcome = 'navigate' | 'error' | 'ignore';

export interface QuizLaunchPackOutcomeInput {
  isMounted: boolean;
  isFocused: boolean;
  isCurrentRun: boolean;
  packsLoaded: boolean;
}

export interface StudyMissedOutcomeInput {
  isMounted: boolean;
  isFocused: boolean;
  isCurrentRun: boolean;
  packsLoaded: boolean;
  resolvedTermCount: number;
}

export interface ShouldAutoPlayListenInput {
  isFocused: boolean;
  quizState: QuizSessionState;
  listenKind: 'audio' | 'written' | null;
}

export interface ShouldResumePendingAdvanceInput {
  isFocused: boolean;
  quizState: QuizSessionState;
  answered: boolean;
  lastCorrect: boolean | null;
  pendingAdvance: boolean;
  hasActiveTimer: boolean;
  isAdvancing: boolean;
}

/**
 * Resolves the term IDs for a single quiz run without mutating external scope.
 */
export function resolveQuizRunScopeIds(
  overrideScope: QuizScopeLike | undefined,
  externalScope: QuizScopeLike | null,
): string[] | undefined {
  if (overrideScope !== undefined) {
    return [...overrideScope.ids];
  }
  if (externalScope !== null) {
    return [...externalScope.ids];
  }
  return undefined;
}

/**
 * Determines which idle UI to render: external scope card or 4-way quick picker.
 */
export function resolveIdleScopeMode(
  externalScope: QuizScopeLike | null,
): 'external' | 'quickPicker' {
  return externalScope !== null ? 'external' : 'quickPicker';
}

/**
 * Ensures packs are loaded, treating false, rejections, and sync throws as failure.
 */
export async function safeEnsureQuizPacks(
  ensurePacks: (packIds: string[]) => Promise<boolean>,
  packIds: readonly string[],
): Promise<boolean> {
  if (packIds.length === 0) {
    return true;
  }
  try {
    const ok = await ensurePacks([...packIds]);
    return ok === true;
  } catch {
    return false;
  }
}

/**
 * Decides whether a quiz launch continues, shows an error, or is ignored as stale.
 */
export function resolveQuizLaunchPackOutcome(
  input: QuizLaunchPackOutcomeInput,
): QuizLaunchPackOutcome {
  if (!input.isMounted || !input.isFocused || !input.isCurrentRun) {
    return 'ignore';
  }
  return input.packsLoaded ? 'start' : 'error';
}

/**
 * Decides whether "Study missed" navigates to Learn, shows loadError, or is ignored.
 */
export function resolveStudyMissedOutcome(
  input: StudyMissedOutcomeInput,
): StudyMissedOutcome {
  if (!input.isMounted || !input.isFocused || !input.isCurrentRun) {
    return 'ignore';
  }
  if (!input.packsLoaded) {
    return 'error';
  }
  const count =
    typeof input.resolvedTermCount === 'number' && Number.isFinite(input.resolvedTermCount)
      ? Math.floor(input.resolvedTermCount)
      : 0;
  return count > 0 ? 'navigate' : 'error';
}

/**
 * Allows automatic listen-question audio only while the Quiz tab is focused and active.
 */
export function shouldAutoPlayListenQuestion(
  input: ShouldAutoPlayListenInput,
): boolean {
  return input.isFocused && input.quizState === 'active' && input.listenKind === 'audio';
}

/**
 * Resumes a post-correct advance when focus returns after its timer was cancelled on blur.
 */
export function shouldResumePendingAdvance(
  input: ShouldResumePendingAdvanceInput,
): boolean {
  return (
    input.isFocused &&
    input.quizState === 'active' &&
    input.answered &&
    input.lastCorrect === true &&
    input.pendingAdvance &&
    !input.hasActiveTimer &&
    !input.isAdvancing
  );
}
