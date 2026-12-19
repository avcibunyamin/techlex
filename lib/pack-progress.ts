import type { LeitnerBox, Pack, PackProgress, Term, UserProgress } from '../types';
import { isDueForReview } from './spaced-repetition';

function normalizeLeitnerBox(box: unknown): LeitnerBox {
  if (typeof box === 'number' && Number.isInteger(box) && box >= 1 && box <= 5) {
    return box as LeitnerBox;
  }
  return 1;
}

function normalizeTotal(total: number): number {
  return Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
}

function emptyBoxes(): Record<LeitnerBox, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

function recordProgressEntry(
  p: UserProgress,
  boxes: Record<LeitnerBox, number>,
  counts: { seen: number; learned: number; due: number }
): void {
  counts.seen += 1;
  const box = normalizeLeitnerBox(p.box);
  boxes[box] += 1;
  if (box >= 3) {
    counts.learned += 1;
  }
  if (isDueForReview(p)) {
    counts.due += 1;
  }
}

function computeLoadedPackProgress(
  packId: string,
  total: number,
  packTerms: readonly Pick<Term, 'id'>[],
  progress: Readonly<Record<string, UserProgress>>
): PackProgress {
  const boxes = emptyBoxes();
  const counts = { seen: 0, learned: 0, due: 0 };
  let newCount = 0;

  for (const term of packTerms) {
    const p = Object.prototype.hasOwnProperty.call(progress, term.id)
      ? progress[term.id]
      : undefined;
    if (p) {
      recordProgressEntry(p, boxes, counts);
    } else {
      newCount += 1;
    }
  }

  return {
    packId,
    learned: counts.learned,
    seen: counts.seen,
    total: normalizeTotal(total),
    loaded: packTerms.length,
    due: counts.due,
    new: newCount,
    boxes,
  };
}

function computeUnloadedPackProgress(
  packId: string,
  total: number,
  entries: readonly UserProgress[]
): PackProgress {
  const boxes = emptyBoxes();
  const counts = { seen: 0, learned: 0, due: 0 };

  for (const p of entries) {
    recordProgressEntry(p, boxes, counts);
  }

  const safeTotal = normalizeTotal(total);
  return {
    packId,
    learned: counts.learned,
    seen: counts.seen,
    total: safeTotal,
    loaded: 0,
    due: counts.due,
    new: Math.max(0, safeTotal - counts.seen),
    boxes,
  };
}

export function computePackProgress(
  packId: string,
  total: number,
  packTerms: readonly Pick<Term, 'id'>[] | undefined,
  progress: Readonly<Record<string, UserProgress>>,
  packIdOfTerm: (termId: string) => string | undefined
): PackProgress {
  if (packTerms !== undefined) {
    return computeLoadedPackProgress(packId, total, packTerms, progress);
  }

  const entries: UserProgress[] = [];
  for (const [termId, p] of Object.entries(progress)) {
    if (!p) continue;
    if (packIdOfTerm(termId) === packId) {
      entries.push(p);
    }
  }
  return computeUnloadedPackProgress(packId, total, entries);
}

export function computeAllPacksProgress(
  packs: readonly Pick<Pack, 'id' | 'size'>[],
  loadedPackTerms: Readonly<Record<string, readonly Pick<Term, 'id'>[] | undefined>>,
  progress: Readonly<Record<string, UserProgress>>,
  packIdOfTerm: (termId: string) => string | undefined
): Record<string, PackProgress> {
  const hasUnloaded = packs.some(
    (pack) =>
      !Object.prototype.hasOwnProperty.call(loadedPackTerms, pack.id) ||
      loadedPackTerms[pack.id] === undefined
  );

  let grouped: Map<string, UserProgress[]> | undefined;
  if (hasUnloaded) {
    grouped = new Map<string, UserProgress[]>();
    for (const [termId, p] of Object.entries(progress)) {
      if (!p) continue;
      const pid = packIdOfTerm(termId);
      if (!pid) continue;
      const bucket = grouped.get(pid);
      if (bucket) {
        bucket.push(p);
      } else {
        grouped.set(pid, [p]);
      }
    }
  }

  const result: Record<string, PackProgress> = {};
  for (const pack of packs) {
    const packTerms = Object.prototype.hasOwnProperty.call(loadedPackTerms, pack.id)
      ? loadedPackTerms[pack.id]
      : undefined;
    if (packTerms !== undefined) {
      result[pack.id] = computeLoadedPackProgress(pack.id, pack.size, packTerms, progress);
    } else {
      result[pack.id] = computeUnloadedPackProgress(
        pack.id,
        pack.size,
        grouped?.get(pack.id) ?? []
      );
    }
  }
  return result;
}
