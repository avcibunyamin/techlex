import { UserProgress } from '@/types';
import { compareReviewTerms } from './review-order';

const BOX_INTERVALS: Record<number, number> = {
  1: 0,                            // Immediate
  2: 1 * 24 * 60 * 60 * 1000,     // 1 day
  3: 3 * 24 * 60 * 60 * 1000,     // 3 days
  4: 7 * 24 * 60 * 60 * 1000,     // 1 week
  5: 14 * 24 * 60 * 60 * 1000,    // 2 weeks
};

function normalizeBox(box: number): 1 | 2 | 3 | 4 | 5 {
  return Number.isInteger(box) && box >= 1 && box <= 5 ? (box as 1 | 2 | 3 | 4 | 5) : 1;
}

function normalizeCounter(value: number): number {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function isReviewDue(nextReview: number, now: number): boolean {
  return !Number.isFinite(nextReview) || now >= nextReview;
}

function termRankOrOrder(term: { rank?: number; order?: number }): number {
  if (typeof term.rank === 'number' && Number.isFinite(term.rank)) return term.rank;
  if (typeof term.order === 'number' && Number.isFinite(term.order)) return term.order;
  return Number.POSITIVE_INFINITY;
}

function compareTermPosition(
  a: { rank?: number; order?: number },
  b: { rank?: number; order?: number }
): number {
  const posA = termRankOrOrder(a);
  const posB = termRankOrOrder(b);
  if (posA < posB) return -1;
  if (posA > posB) return 1;
  return 0;
}

export function createProgress(termId: string): UserProgress {
  const now = Date.now();
  return {
    termId,
    box: 1,
    lastSeen: now,
    nextReview: now,
    timesCorrect: 0,
    timesSeen: 0,
  };
}

export function markKnown(progress: UserProgress): UserProgress {
  const now = Date.now();
  const currentBox = normalizeBox(progress.box);
  const newBox = Math.min(currentBox + 1, 5) as 1 | 2 | 3 | 4 | 5;
  return {
    ...progress,
    box: newBox,
    lastSeen: now,
    nextReview: now + BOX_INTERVALS[newBox],
    timesCorrect: normalizeCounter(progress.timesCorrect) + 1,
    timesSeen: normalizeCounter(progress.timesSeen) + 1,
  };
}

export function markUnknown(progress: UserProgress): UserProgress {
  const now = Date.now();
  const newBox = normalizeBox(1);
  return {
    ...progress,
    box: newBox,
    lastSeen: now,
    nextReview: now + BOX_INTERVALS[newBox],
    timesCorrect: normalizeCounter(progress.timesCorrect),
    timesSeen: normalizeCounter(progress.timesSeen) + 1,
  };
}

export function isDueForReview(progress: UserProgress): boolean {
  return isReviewDue(progress.nextReview, Date.now());
}

export function sortByPriority(progressList: UserProgress[]): UserProgress[] {
  return [...progressList].sort((a, b) => {
    if (a.box !== b.box) return a.box - b.box;
    return a.nextReview - b.nextReview;
  });
}

export function getStats(progressList: UserProgress[]) {
  const total = progressList.length;
  const mastered = progressList.filter(p => p.box >= 4).length;
  const learning = progressList.filter(
    p => (p.box === 1 && p.timesSeen > 0) || (p.box >= 2 && p.box < 4)
  ).length;
  const newTerms = progressList.filter(p => p.box === 1 && p.timesSeen === 0).length;
  const dueForReview = progressList.filter(isDueForReview).length;

  return { total, mastered, learning, newTerms, dueForReview };
}

export type BoxDistribution = [number, number, number, number, number];

export function getBoxDistribution(progressList: readonly UserProgress[]): BoxDistribution {
  const counts: BoxDistribution = [0, 0, 0, 0, 0];
  for (const item of progressList) {
    if (!item || !(item.timesSeen > 0)) continue;
    const box = normalizeBox(item.box);
    counts[box - 1] += 1;
  }
  return counts;
}

export function boxTermIds(
  progress: Readonly<Record<string, UserProgress>>,
  box: number
): string[] {
  if (!Number.isInteger(box) || box < 1 || box > 5) return [];

  const matches: UserProgress[] = [];
  for (const item of Object.values(progress)) {
    if (!item || !item.termId || !(item.timesSeen > 0)) continue;
    if (normalizeBox(item.box) === box) {
      matches.push(item);
    }
  }

  matches.sort((a, b) => {
    const aNext = Number.isFinite(a.nextReview) ? a.nextReview : Number.POSITIVE_INFINITY;
    const bNext = Number.isFinite(b.nextReview) ? b.nextReview : Number.POSITIVE_INFINITY;
    if (aNext !== bNext) return aNext - bNext;
    if (a.termId < b.termId) return -1;
    if (a.termId > b.termId) return 1;
    return 0;
  });

  return matches.map((item) => item.termId);
}

export function reviewNeededTerms<T extends { id: string }>(
  termLists: readonly (readonly T[])[],
  progress: Readonly<Record<string, UserProgress>>
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const list of termLists) {
    for (const term of list) {
      if (!term?.id || seen.has(term.id)) continue;
      seen.add(term.id);
      const p = Object.prototype.hasOwnProperty.call(progress, term.id)
        ? progress[term.id]
        : undefined;
      if (p && normalizeBox(p.box) === 1 && Number.isFinite(p.timesSeen) && p.timesSeen > 0) {
        result.push(term);
      }
    }
  }

  return result;
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999999999) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function pickQuizTermIds(
  ids: readonly string[],
  progress: Readonly<Record<string, UserProgress>>,
  size: number,
  now: number = Date.now(),
  rng: () => number = Math.random
): string[] {
  const limit = Number.isFinite(size) ? Math.max(0, Math.floor(size)) : 0;
  if (limit === 0 || ids.length === 0) return [];

  const seen = new Set<string>();
  const due: { id: string; box: 1 | 2 | 3 | 4 | 5; nextReview: number }[] = [];
  const notDueByBox: Record<1 | 2 | 3 | 4 | 5, string[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: [],
  };
  const missing: string[] = [];

  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = Object.prototype.hasOwnProperty.call(progress, id) ? progress[id] : undefined;
    if (!p) {
      missing.push(id);
      continue;
    }
    const box = normalizeBox(p.box);
    if (isReviewDue(p.nextReview, now)) {
      due.push({ id, box, nextReview: p.nextReview });
    } else {
      notDueByBox[box].push(id);
    }
  }

  due.sort((a, b) => {
    if (a.box !== b.box) return a.box - b.box;
    const aNext = Number.isFinite(a.nextReview) ? a.nextReview : Number.POSITIVE_INFINITY;
    const bNext = Number.isFinite(b.nextReview) ? b.nextReview : Number.POSITIVE_INFINITY;
    if (aNext < bNext) return -1;
    if (aNext > bNext) return 1;
    return 0;
  });

  const result: string[] = [];
  for (const item of due) {
    if (result.length >= limit) return result;
    result.push(item.id);
  }

  for (const box of [1, 2, 3, 4, 5] as const) {
    const bucket = notDueByBox[box];
    if (bucket.length === 0) continue;
    const shuffled = shuffleWithRng(bucket, rng);
    for (const id of shuffled) {
      if (result.length >= limit) return result;
      result.push(id);
    }
  }

  for (const id of missing) {
    if (result.length >= limit) return result;
    result.push(id);
  }

  return result;
}

export function selectPackStudyTerms<T extends { id: string; rank?: number; order?: number }>(
  packTerms: readonly T[],
  progress: Readonly<Record<string, UserProgress>>,
  includeAll = false,
  now: number = Date.now()
): T[] {
  const due: T[] = [];
  const fresh: T[] = [];
  const notDue: T[] = [];

  for (const term of packTerms) {
    const p = Object.prototype.hasOwnProperty.call(progress, term.id)
      ? progress[term.id]
      : undefined;
    if (!p) {
      fresh.push(term);
    } else if (isReviewDue(p.nextReview, now)) {
      due.push(term);
    } else if (includeAll) {
      notDue.push(term);
    }
  }

  due.sort((a, b) => compareReviewTerms(progress[a.id], progress[b.id]) || compareTermPosition(a, b));
  fresh.sort(compareTermPosition);
  notDue.sort((a, b) => compareReviewTerms(progress[a.id], progress[b.id]) || compareTermPosition(a, b));

  return includeAll ? [...due, ...fresh, ...notDue] : [...due, ...fresh];
}

export interface QuizCyclePickResult {
  pickedIds: string[];
  nextSeenIds: Set<string>;
}

export function pickQuizCycleTermIds(
  knownIds: readonly string[],
  seenIds: ReadonlySet<string>,
  progress: Readonly<Record<string, UserProgress>>,
  size: number,
  now: number = Date.now(),
  rng: () => number = Math.random
): QuizCyclePickResult {
  const uniqueKnown: string[] = [];
  const knownSet = new Set<string>();
  for (const id of knownIds) {
    if (knownSet.has(id)) continue;
    knownSet.add(id);
    uniqueKnown.push(id);
  }

  const limit = Number.isFinite(size) ? Math.max(0, Math.floor(size)) : 0;
  const targetSize = Math.min(limit, uniqueKnown.length);
  if (targetSize === 0) {
    return { pickedIds: [], nextSeenIds: new Set(seenIds) };
  }

  const unseen: string[] = [];
  const seen: string[] = [];
  for (const id of uniqueKnown) {
    if (seenIds.has(id)) {
      seen.push(id);
    } else {
      unseen.push(id);
    }
  }

  if (unseen.length >= targetSize) {
    const pickedIds = pickQuizTermIds(unseen, progress, targetSize, now, rng);
    const nextSeenIds = new Set(seenIds);
    for (const id of pickedIds) {
      nextSeenIds.add(id);
    }
    return { pickedIds, nextSeenIds };
  }

  const fromUnseen = unseen.length > 0
    ? pickQuizTermIds(unseen, progress, unseen.length, now, rng)
    : [];
  const deficit = targetSize - fromUnseen.length;
  const fromSeen = deficit > 0
    ? pickQuizTermIds(seen, progress, deficit, now, rng)
    : [];
  const pickedIds = [...fromUnseen, ...fromSeen];

  const nextSeenIds = new Set<string>();
  for (const id of seenIds) {
    if (!knownSet.has(id)) nextSeenIds.add(id);
  }
  for (const id of fromSeen) {
    nextSeenIds.add(id);
  }

  return { pickedIds, nextSeenIds };
}
