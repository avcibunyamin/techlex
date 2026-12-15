export interface QuizPackProgressEntry {
  box: number;
}

export interface QuizPackLoadDeps {
  packIdOfTerm: (termId: string) => string | undefined;
  isPackLoaded: (packId: string) => boolean;
}

export interface QuizPackLoadOptions {
  minBox?: number;
}

const DEFAULT_MIN_BOX = 2;

export function quizPackIdsToLoad(
  ids: readonly string[],
  progress: Readonly<Record<string, QuizPackProgressEntry>>,
  deps: QuizPackLoadDeps,
  options?: QuizPackLoadOptions,
): string[] {
  if (
    !Array.isArray(ids) ||
    !progress ||
    typeof progress !== 'object' ||
    Array.isArray(progress) ||
    !deps ||
    typeof deps !== 'object' ||
    typeof deps.packIdOfTerm !== 'function' ||
    typeof deps.isPackLoaded !== 'function'
  ) {
    return [];
  }

  const rawMinBox =
    options && typeof options === 'object' ? options.minBox : undefined;
  const minBox =
    typeof rawMinBox === 'number' && Number.isFinite(rawMinBox) && rawMinBox >= 1
      ? rawMinBox
      : DEFAULT_MIN_BOX;

  const missingPacks = new Set<string>();

  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0) continue;
    if (!Object.prototype.hasOwnProperty.call(progress, id)) continue;

    const entry = progress[id];
    if (!entry || typeof entry !== 'object') continue;

    const { box } = entry;
    if (typeof box !== 'number' || !Number.isFinite(box) || box < minBox) continue;

    const packId = deps.packIdOfTerm(id);
    if (typeof packId !== 'string' || packId.length === 0) continue;
    if (missingPacks.has(packId) || deps.isPackLoaded(packId)) continue;

    missingPacks.add(packId);
  }

  return Array.from(missingPacks).sort();
}
