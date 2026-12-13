// Pure helpers for balancing True/False definition quiz items and picking safe distractors.
// No React/Expo imports, so it can be checked with `npx tsx lib/quiz-balance.check.ts`.

import type { TermLanguage } from '../types';

export interface QuizDonorTerm {
  readonly id: string;
  readonly tags?: readonly string[];
  readonly translations?: {
    readonly tr?: { readonly definition?: string } | null;
    readonly en?: { readonly definition?: string } | null;
  } | null;
}

function nextUnit(rng: () => number): number {
  const raw = rng();
  if (!Number.isFinite(raw) || raw < 0) return 0;
  if (raw >= 1) return 0.9999999999999999;
  return raw;
}

/**
 * Returns a shuffled shallow copy of `items` using Fisher-Yates without mutating the input.
 */
export function fisherYatesShuffle<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextUnit(rng) * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Normalizes a definition string for duplicate/missing comparison:
 * trims edges, collapses internal whitespace, and folds case for the target language.
 */
export function normalizeDefinition(definition: unknown, lang?: TermLanguage): string {
  if (typeof definition !== 'string') return '';
  const collapsed = definition.trim().replace(/\s+/g, ' ');
  if (!collapsed) return '';
  return lang === 'tr' ? collapsed.toLocaleLowerCase('tr-TR') : collapsed.toLowerCase();
}

/**
 * Generates `n` balanced True/False flags with `floor(n/2)` or `ceil(n/2)` true entries
 * (decided via `rng` when `n` is odd), shuffled using Fisher-Yates.
 */
export function balancedTruthFlags(
  n: number,
  rng: () => number = Math.random
): boolean[] {
  const count = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  if (count === 0) return [];

  const base = Math.floor(count / 2);
  const trueCount = count % 2 === 1 ? base + (nextUnit(rng) < 0.5 ? 1 : 0) : base;

  const flags: boolean[] = [];
  for (let i = 0; i < count; i += 1) {
    flags.push(i < trueCount);
  }
  return fisherYatesShuffle(flags, rng);
}

/**
 * Picks a distractor term from `pool` for a false definition question.
 * Prioritizes candidates sharing at least one tag with `term`, falls back to any eligible candidate,
 * and excludes self, missing/blank definitions in `lang`, and duplicate normalized definitions.
 */
export function pickDefinitionDonor<T extends QuizDonorTerm>(
  term: T,
  pool: readonly T[],
  lang: TermLanguage,
  rng: () => number = Math.random
): T | undefined {
  const targetDef = normalizeDefinition(term.translations?.[lang]?.definition, lang);
  const eligible: T[] = [];

  for (const candidate of pool) {
    if (!candidate || candidate.id === term.id) continue;
    const candidateDef = normalizeDefinition(candidate.translations?.[lang]?.definition, lang);
    if (!candidateDef || candidateDef === targetDef) continue;
    eligible.push(candidate);
  }

  if (eligible.length === 0) return undefined;

  const termTags = term.tags && term.tags.length > 0 ? new Set(term.tags) : null;
  const shared = termTags
    ? eligible.filter(
        (candidate) =>
          Array.isArray(candidate.tags) && candidate.tags.some((tag) => termTags.has(tag))
      )
    : [];

  const candidates = shared.length > 0 ? shared : eligible;
  return candidates[Math.floor(nextUnit(rng) * candidates.length)];
}
