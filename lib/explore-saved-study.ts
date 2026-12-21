// Pure Explore saved-study and search pack-load decision helpers
// (no React, no Expo, no store imports).
// Verified by lib/explore-saved-study.check.ts.

export type SavedStudyLaunchOutcome = 'open' | 'error' | 'ignore';

export interface SavedStudyLaunchOutcomeInput {
  isMounted: boolean;
  isFocused: boolean;
  isCurrentRun: boolean;
  packsLoaded: boolean;
  resolvedTermCount: number;
}

export interface SearchPackLoadGuardInput {
  isFocused: boolean;
  shouldLoadPacks: boolean;
  unloadedPackCount: number;
}

/**
 * Ensures packs for saved-word study are loaded, treating false, rejections,
 * and synchronous throws as failure.
 */
export async function safeEnsureSavedStudyPacks(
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
 * Decides whether launching "Study saved words" opens the deck, shows an inline
 * load error (never opening a partial deck), or is ignored as stale/unfocused.
 */
export function resolveSavedStudyLaunchOutcome(
  input: SavedStudyLaunchOutcomeInput,
): SavedStudyLaunchOutcome {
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
  return count > 0 ? 'open' : 'error';
}

/**
 * Decides when exhausted search pack IDs should be cleared so previously failed
 * packs can be retried.
 */
export function shouldResetExhaustedSearchPacks(
  reason: 'focus' | 'clear' | 'queryChange',
  queryInput: string = '',
): boolean {
  if (reason === 'focus' || reason === 'clear') {
    return true;
  }
  return queryInput.trim().length === 0;
}

/**
 * Guards batch pack loading for global search so it runs only while focused,
 * with an active search query, and with unloaded packs remaining.
 */
export function shouldStartSearchPackLoad(
  input: SearchPackLoadGuardInput,
): boolean {
  const count =
    typeof input.unloadedPackCount === 'number' && Number.isFinite(input.unloadedPackCount)
      ? Math.floor(input.unloadedPackCount)
      : 0;
  return input.isFocused && input.shouldLoadPacks && count > 0;
}
