export interface LoadablePackLike {
  id: string;
  load?: unknown;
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
