import { resolveLearnFocusPhase } from './learn-phase';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: false, reviewMode: false }),
  'choose',
  'no study deck and reviewMode off returns choose'
);

assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: false, reviewMode: true }),
  'deck',
  'no study deck and reviewMode on returns deck'
);

assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: true, reviewMode: false }),
  'deck',
  'study deck present and reviewMode off returns deck'
);

assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: true, reviewMode: true }),
  'deck',
  'study deck present and reviewMode on returns deck'
);

// Input immutability check across all four combinations
const frozenInputs = [
  Object.freeze({ hasStudyDeck: false, reviewMode: false }),
  Object.freeze({ hasStudyDeck: false, reviewMode: true }),
  Object.freeze({ hasStudyDeck: true, reviewMode: false }),
  Object.freeze({ hasStudyDeck: true, reviewMode: true }),
] as const;

const expectedPhases = ['choose', 'deck', 'deck', 'deck'] as const;

for (let i = 0; i < frozenInputs.length; i += 1) {
  const input = frozenInputs[i];
  const beforeStudyDeck = input.hasStudyDeck;
  const beforeReviewMode = input.reviewMode;
  const result = resolveLearnFocusPhase(input);
  if (
    result !== expectedPhases[i] ||
    input.hasStudyDeck !== beforeStudyDeck ||
    input.reviewMode !== beforeReviewMode
  ) {
    throw new Error(`immutability check failed at index ${i}`);
  }
}
passed += 1;

console.log(`learn-phase: ${passed} checks passed`);
