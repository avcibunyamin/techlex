export interface LoadablePackLike {
  id: string;
  load?: unknown;
}

/** The packs that hold a card due at `now`, each once. The others are not needed for Daily Review, and must not hold it up. */
export function duePackIds(
  progress: Readonly<Record<string, { nextReview: number } | undefined>>,
  packIdOfTerm: (termId: string) => string | undefined,
  now: number
): string[] {
  const ids = new Set<string>();
  for (const [termId, p] of Object.entries(progress)) {
    const packId = p && p.nextReview <= now ? packIdOfTerm(termId) : undefined;
    if (packId) ids.add(packId);
  }
  return [...ids];
}

/**
 * Returns the pack IDs referenced by user progress that still need to be
 * loaded before opening Daily Review: packs with progress, a loader, and no
 * loaded terms yet. Order from `progressPackIds` is preserved without duplicates.
 */
export function dailyReviewMissingPacks(
  progressPackIds: readonly string[],
  packs: readonly LoadablePackLike[],
  isPackLoaded: (packId: string) => boolean
): string[] {
  if (progressPackIds.length === 0 || packs.length === 0) {
    return [];
  }

  const loadableIds = new Set<string>();
  for (const pack of packs) {
    if (pack.id && Boolean(pack.load)) {
      loadableIds.add(pack.id);
    }
  }
  if (loadableIds.size === 0) {
    return [];
  }

  const seen = new Set<string>();
  const missing: string[] = [];
  for (const id of progressPackIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!loadableIds.has(id)) continue;
    if (isPackLoaded(id)) continue;
    missing.push(id);
  }
  return missing;
}

export type DailyReviewLaunchOutcome = 'open' | 'error' | 'ignore';

export interface DailyReviewLaunchOutcomeInput {
  readonly isMounted: boolean;
  readonly isFocused: boolean;
  readonly isCurrentRun: boolean;
  readonly packsLoaded: boolean;
}

/**
 * Loads missing Daily Review packs safely, catching both synchronous throws
 * and asynchronous rejections. Returns `true` without calling `ensurePacks`
 * when no packs are missing.
 */
export async function safeEnsureDailyReviewPacks(
  missingPackIds: readonly string[],
  ensurePacks: (packIds: string[]) => Promise<boolean>
): Promise<boolean> {
  if (missingPackIds.length === 0) {
    return true;
  }

  try {
    return (await ensurePacks([...missingPackIds])) === true;
  } catch {
    return false;
  }
}

/**
 * Resolves what the Learn screen should do after attempting to load missing
 * Daily Review packs. Stale, unfocused, or unmounted results are ignored.
 */
export function resolveDailyReviewLaunchOutcome(
  input: DailyReviewLaunchOutcomeInput
): DailyReviewLaunchOutcome {
  if (!input.isMounted || !input.isFocused || !input.isCurrentRun) {
    return 'ignore';
  }
  return input.packsLoaded ? 'open' : 'error';
}
