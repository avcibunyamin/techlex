export const MAX_BOOKMARKS = 500;
export const SAVED_WORDS_PREVIEW_LIMIT = 5;

/**
 * Sanitizes raw persisted bookmark data into a deduplicated list of non-empty
 * term IDs (newest first), capped at `max` entries.
 */
export function normalizeBookmarkIds(raw: unknown, max: number = MAX_BOOKMARKS): string[] {
  if (!Array.isArray(raw) || max <= 0) {
    return [];
  }
  const limit = Math.floor(max);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= limit) break;
  }

  return result;
}

/**
 * Toggles `id` in `ids` without mutating the input array:
 * - If `id` is already present, removes it.
 * - If `id` is not present, prepends it to the front (newest first) and drops
 *   the oldest entry if the resulting length exceeds `max`.
 */
export function toggleBookmarkIds(
  ids: readonly string[],
  id: string,
  max: number = MAX_BOOKMARKS
): string[] {
  if (max <= 0) {
    return [];
  }
  const limit = Math.floor(max);
  const cleanId = typeof id === 'string' ? id.trim() : '';
  const current = normalizeBookmarkIds(ids, Infinity);

  if (!cleanId) {
    return current.slice(0, limit);
  }

  if (current.includes(cleanId)) {
    return current.filter((item) => item !== cleanId).slice(0, limit);
  }

  return [cleanId, ...current].slice(0, limit);
}

export interface BookmarkPackLoadOptions {
  getTermById: (termId: string) => unknown | undefined;
  packIdOfTerm: (termId: string) => string | undefined;
  isPackLoaded?: (packId: string) => boolean;
  requestedPackIds?: ReadonlySet<string>;
}

/**
 * Returns deduplicated pack IDs that need to be loaded for bookmarked term IDs
 * not yet in memory, skipping packs already loaded or already requested once.
 */
export function getUnloadedBookmarkPackIds(
  bookmarkedIds: readonly string[],
  options: BookmarkPackLoadOptions
): string[] {
  const { getTermById, packIdOfTerm, isPackLoaded, requestedPackIds } = options;
  const seenPacks = new Set<string>();
  const result: string[] = [];

  for (const rawId of bookmarkedIds) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id) continue;
    if (getTermById(id) !== undefined) continue;

    const packId = packIdOfTerm(id);
    if (!packId || seenPacks.has(packId)) continue;
    if (isPackLoaded?.(packId)) continue;
    if (requestedPackIds?.has(packId)) continue;

    seenPacks.add(packId);
    result.push(packId);
  }

  return result;
}

/**
 * Returns deduplicated pack IDs from `packIds` that should be removed from the
 * requested-packs tracker so they can be retried later:
 * - When `succeeded` is true, returns `[]`.
 * - When `succeeded` is false, returns each non-empty pack ID (preserving
 *   first-seen order, deduplicated) for which `isPackLoaded(packId)` is false.
 */
export function getFailedBookmarkPackIds(
  packIds: readonly string[],
  succeeded: boolean,
  isPackLoaded: (packId: string) => boolean
): string[] {
  if (succeeded) {
    return [];
  }
  const seen = new Set<string>();
  const failed: string[] = [];

  for (const rawId of packIds) {
    if (typeof rawId !== 'string') continue;
    const packId = rawId.trim();
    if (!packId || seen.has(packId)) continue;
    seen.add(packId);
    if (!isPackLoaded(packId)) {
      failed.push(packId);
    }
  }

  return failed;
}

export interface SavedWordsView<T> {
  allTerms: T[];
  visibleTerms: T[];
  totalCount: number;
  hasMore: boolean;
}

/**
 * Resolves bookmarked IDs into loaded term objects, omitting unfound IDs and
 * slicing to `previewLimit` unless `showAll` is true.
 */
export function buildSavedWordsView<T>(
  bookmarkedIds: readonly string[],
  getTermById: (termId: string) => T | undefined,
  showAll: boolean = false,
  previewLimit: number = SAVED_WORDS_PREVIEW_LIMIT
): SavedWordsView<T> {
  const normalizedIds = normalizeBookmarkIds(bookmarkedIds, Infinity);
  const allTerms: T[] = [];

  for (const id of normalizedIds) {
    const term = getTermById(id);
    if (term !== undefined) {
      allTerms.push(term);
    }
  }

  const limit = Math.max(0, Math.floor(previewLimit));
  const hasMore = !showAll && allTerms.length > limit;
  const visibleTerms = showAll ? allTerms : allTerms.slice(0, limit);

  return {
    allTerms,
    visibleTerms,
    totalCount: allTerms.length,
    hasMore,
  };
}

export interface BookmarkStudyDeckOptions<T> {
  getTermById: (termId: string) => T | undefined;
  packIdOfTerm: (termId: string) => string | undefined;
  isPackLoaded?: (packId: string) => boolean;
}

export interface BookmarkStudyDeck<T> {
  terms: T[];
  packIdsToLoad: string[];
  skippedCount: number;
}

/**
 * Selects the flashcard study deck for bookmarked term IDs:
 * - Preserves normalized bookmark order (deduplicated, non-empty).
 * - Resolves terms currently in memory via `getTermById`.
 * - Collects deduplicated unloaded pack IDs that must be loaded via `ensurePacks`.
 * - Skips and counts deleted/unknown IDs that cannot be resolved and have no unloaded pack.
 */
export function selectBookmarkStudyDeck<T>(
  bookmarkedIds: readonly string[],
  options: BookmarkStudyDeckOptions<T>
): BookmarkStudyDeck<T> {
  const { getTermById, packIdOfTerm, isPackLoaded } = options;
  const normalizedIds = normalizeBookmarkIds(bookmarkedIds, Infinity);
  const terms: T[] = [];
  const seenPacks = new Set<string>();
  const packIdsToLoad: string[] = [];
  let skippedCount = 0;

  for (const id of normalizedIds) {
    const term = getTermById(id);
    if (term !== undefined) {
      terms.push(term);
      continue;
    }

    const packId = packIdOfTerm(id);
    if (packId && !isPackLoaded?.(packId)) {
      if (!seenPacks.has(packId)) {
        seenPacks.add(packId);
        packIdsToLoad.push(packId);
      }
      continue;
    }

    skippedCount += 1;
  }

  return {
    terms,
    packIdsToLoad,
    skippedCount,
  };
}

export interface StudyDeckPlan<T> extends BookmarkStudyDeck<T> {
  canStart: boolean;
  needsPackLoad: boolean;
}

/**
 * Shared pure launch plan for flashcard study decks built from any list of term IDs
 * (bookmarks, missed quiz words, etc.). Delegates to `selectBookmarkStudyDeck` so
 * duplicate IDs collapse to one card, missing terms are skipped, and unloaded packs
 * are collected without duplicates.
 */
export function buildStudyDeckPlan<T>(
  termIds: readonly string[],
  options: BookmarkStudyDeckOptions<T>
): StudyDeckPlan<T> {
  const deck = selectBookmarkStudyDeck(termIds, options);
  const needsPackLoad = deck.packIdsToLoad.length > 0;
  return {
    ...deck,
    canStart: deck.terms.length > 0 || needsPackLoad,
    needsPackLoad,
  };
}

export type SavedWordsSectionMode = 'empty' | 'loading' | 'ready';

export interface SavedWordsSectionOptions<T> {
  getTermById: (termId: string) => T | undefined;
  packIdOfTerm: (termId: string) => string | undefined;
  isPackLoaded?: (packId: string) => boolean;
  showAll?: boolean;
  previewLimit?: number;
}

export interface SavedWordsSectionState<T> extends SavedWordsView<T> {
  mode: SavedWordsSectionMode;
  pendingCount: number;
  badgeCount: number;
  hasPendingPacks: boolean;
  showActions: boolean;
  showLoadingRow: boolean;
}

/**
 * Computes the Explore "Saved words" section state from raw bookmark IDs:
 * - Resolves loaded terms into `allTerms`/`visibleTerms` (preserving newest-first order).
 * - Counts unfound IDs whose pack is not yet loaded as `pendingCount`.
 * - Ignores deleted/unknown IDs (no pack or pack already loaded).
 * - Shows `badgeCount = totalCount + pendingCount`, loading row whenever packs are pending,
 *   and empty state (with no action buttons) when only deleted/unknown IDs remain.
 */
export function resolveSavedWordsSection<T>(
  bookmarkedIds: readonly string[],
  options: SavedWordsSectionOptions<T>
): SavedWordsSectionState<T> {
  const {
    getTermById,
    packIdOfTerm,
    isPackLoaded,
    showAll = false,
    previewLimit = SAVED_WORDS_PREVIEW_LIMIT,
  } = options;
  const normalizedIds = normalizeBookmarkIds(bookmarkedIds, Infinity);
  const allTerms: T[] = [];
  let pendingCount = 0;

  for (const id of normalizedIds) {
    const term = getTermById(id);
    if (term !== undefined) {
      allTerms.push(term);
      continue;
    }
    const packId = packIdOfTerm(id);
    if (packId && !isPackLoaded?.(packId)) {
      pendingCount += 1;
    }
  }

  const totalCount = allTerms.length;
  const badgeCount = totalCount + pendingCount;
  const hasPendingPacks = pendingCount > 0;
  const mode: SavedWordsSectionMode =
    totalCount > 0 ? 'ready' : hasPendingPacks ? 'loading' : 'empty';
  const limit = Math.max(0, Math.floor(previewLimit));
  const hasMore = !showAll && totalCount > limit;
  const visibleTerms = showAll ? allTerms : allTerms.slice(0, limit);

  return {
    allTerms,
    visibleTerms,
    totalCount,
    hasMore,
    mode,
    pendingCount,
    badgeCount,
    hasPendingPacks,
    showActions: mode !== 'empty',
    showLoadingRow: hasPendingPacks,
  };
}
