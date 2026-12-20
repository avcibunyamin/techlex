export type BoxDeckLaunchOutcome = 'start' | 'error' | 'empty';

export interface BoxDeckLaunchInput {
  needsPackLoad: boolean;
  packLoadSucceeded: boolean;
  finalTermsCount: number;
}

/**
 * Pure decision helper for launching a Profile box study deck.
 * If required packs failed to load, returns 'error' even when partial terms
 * are already present in memory so a partial deck is never opened silently.
 */
export function resolveBoxDeckLaunchOutcome(
  input: BoxDeckLaunchInput
): BoxDeckLaunchOutcome {
  if (input.needsPackLoad && !input.packLoadSucceeded) {
    return 'error';
  }
  return Number.isFinite(input.finalTermsCount) && input.finalTermsCount > 0
    ? 'start'
    : 'empty';
}

/**
 * Calls `ensurePacks` without mutating `packIds` and normalizes both `false`
 * resolutions and sync/async throws to `false`.
 */
export async function safeEnsurePacks(
  packIds: readonly string[],
  ensurePacks: (ids: string[]) => Promise<boolean>
): Promise<boolean> {
  if (packIds.length === 0) {
    return true;
  }
  try {
    return (await ensurePacks([...packIds])) === true;
  } catch {
    return false;
  }
}
