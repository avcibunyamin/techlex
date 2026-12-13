// Pure quick quiz scope picker helpers (no React, no Expo, no store imports).
// Verified by lib/quiz-scope-picker.check.ts.

export type QuickQuizScopeId = 'all' | 'due' | 'pack' | 'bookmarks';

export const QUICK_QUIZ_SCOPE_IDS: readonly QuickQuizScopeId[] = [
  'all',
  'due',
  'pack',
  'bookmarks',
];

export const DEFAULT_MIN_ALL_QUIZ_SIZE = 10;
export const DEFAULT_MIN_SCOPED_QUIZ_SIZE = 4;

export type QuickQuizScopeDisabledReason = 'noActivePack' | 'notEnough' | null;

export interface QuickQuizScopeOption {
  id: QuickQuizScopeId;
  ids: string[];
  readyCount: number;
  minRequired: number;
  disabled: boolean;
  disabledReason: QuickQuizScopeDisabledReason;
}

export interface BuildQuickQuizScopeOptionsInput {
  knownCount: number;
  dueIds: readonly string[];
  packIds: readonly string[];
  bookmarkIds: readonly string[];
  hasActivePack: boolean;
  countReady: (ids: string[]) => number;
  minAll?: number;
  minScoped?: number;
}

export interface QuickQuizScopePayload {
  ids: string[];
  label: string;
}

function sanitizeCount(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function sanitizeMin(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : fallback;
}

/**
 * Deduplicates non-empty term IDs while preserving first-seen order.
 * Never mutates the input array.
 */
export function dedupeTermIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) {
      continue;
    }
    seen.add(id);
    result.push(id);
  }
  return result;
}

/**
 * Builds the 4 launch-screen quiz scope options with sanitized ready counts
 * and disabled states.
 */
export function buildQuickQuizScopeOptions(
  input: BuildQuickQuizScopeOptionsInput
): QuickQuizScopeOption[] {
  const minAll = sanitizeMin(input.minAll, DEFAULT_MIN_ALL_QUIZ_SIZE);
  const minScoped = sanitizeMin(input.minScoped, DEFAULT_MIN_SCOPED_QUIZ_SIZE);

  const allReady = sanitizeCount(input.knownCount);
  const allDisabled = allReady < minAll;

  const dueIds = dedupeTermIds(input.dueIds);
  const dueReady = dueIds.length === 0 ? 0 : sanitizeCount(input.countReady(dueIds));
  const dueDisabled = dueReady < minScoped;

  const packIds = input.hasActivePack ? dedupeTermIds(input.packIds) : [];
  const packReady =
    !input.hasActivePack || packIds.length === 0
      ? 0
      : sanitizeCount(input.countReady(packIds));
  const packDisabledReason: QuickQuizScopeDisabledReason = !input.hasActivePack
    ? 'noActivePack'
    : packReady < minScoped
      ? 'notEnough'
      : null;

  const bookmarkIds = dedupeTermIds(input.bookmarkIds);
  const bookmarkReady =
    bookmarkIds.length === 0 ? 0 : sanitizeCount(input.countReady(bookmarkIds));
  const bookmarkDisabled = bookmarkReady < minScoped;

  return [
    {
      id: 'all',
      ids: [],
      readyCount: allReady,
      minRequired: minAll,
      disabled: allDisabled,
      disabledReason: allDisabled ? 'notEnough' : null,
    },
    {
      id: 'due',
      ids: dueIds,
      readyCount: dueReady,
      minRequired: minScoped,
      disabled: dueDisabled,
      disabledReason: dueDisabled ? 'notEnough' : null,
    },
    {
      id: 'pack',
      ids: packIds,
      readyCount: packReady,
      minRequired: minScoped,
      disabled: packDisabledReason !== null,
      disabledReason: packDisabledReason,
    },
    {
      id: 'bookmarks',
      ids: bookmarkIds,
      readyCount: bookmarkReady,
      minRequired: minScoped,
      disabled: bookmarkDisabled,
      disabledReason: bookmarkDisabled ? 'notEnough' : null,
    },
  ];
}

/**
 * Resolves the active quick scope selection: preserves `selectedId` when enabled,
 * otherwise falls back to the first enabled option, or `'all'` if none are enabled.
 */
export function resolveSelectedQuickScope(
  options: readonly QuickQuizScopeOption[],
  selectedId: QuickQuizScopeId
): QuickQuizScopeId {
  const current = options.find((o) => o.id === selectedId);
  if (current && !current.disabled) {
    return selectedId;
  }
  const firstEnabled = options.find((o) => !o.disabled);
  return firstEnabled ? firstEnabled.id : 'all';
}

/**
 * Converts a chosen quick scope option into a `QuizScope` payload,
 * or `null` for `'all'`, disabled options, or empty IDs.
 */
export function buildQuickQuizScope(
  option: QuickQuizScopeOption,
  label: string
): QuickQuizScopePayload | null {
  if (option.id === 'all' || option.disabled) {
    return null;
  }
  const ids = dedupeTermIds(option.ids);
  if (ids.length === 0) {
    return null;
  }
  return { ids, label };
}
