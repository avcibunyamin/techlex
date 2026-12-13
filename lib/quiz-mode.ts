// Pure helpers for normalizing and persisting the locally selected quiz mode and size.
// No React/Expo imports, so it can be checked with `npx tsx lib/quiz-mode.check.ts`.

export type QuizMode = 'definition' | 'cloze' | 'listen';

export const DEFAULT_QUIZ_MODE: QuizMode = 'definition';

export const QUIZ_MODES: readonly QuizMode[] = ['definition', 'cloze', 'listen'];

/**
 * Normalizes a persisted quiz mode value, falling back to DEFAULT_QUIZ_MODE
 * for unknown, empty, or non-string values.
 */
export function normalizeQuizMode(value: unknown): QuizMode {
  if (value === 'definition' || value === 'cloze' || value === 'listen') {
    return value;
  }
  return DEFAULT_QUIZ_MODE;
}

export type QuizSize = 5 | 10 | 20;

export const DEFAULT_QUIZ_SIZE: QuizSize = 10;

export const QUIZ_SIZES: readonly QuizSize[] = [5, 10, 20];

/**
 * Normalizes a persisted quiz size value, falling back to DEFAULT_QUIZ_SIZE
 * for values outside QUIZ_SIZES or non-number values.
 */
export function normalizeQuizSize(value: unknown): QuizSize {
  if (value === 5 || value === 10 || value === 20) {
    return value;
  }
  return DEFAULT_QUIZ_SIZE;
}
