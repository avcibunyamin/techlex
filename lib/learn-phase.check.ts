import {
  resolveLearnFocusPhase,
  resolveLearnModeToggle,
  LearnModeToggleState,
} from './learn-phase';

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

function assertToggle(
  actual: LearnModeToggleState,
  expected: LearnModeToggleState,
  label: string
): void {
  if (
    actual.canToggle !== expected.canToggle ||
    actual.nextMode !== expected.nextMode ||
    actual.labelKey !== expected.labelKey
  ) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
  passed += 1;
}

// resolveLearnModeToggle: new -> review requires positive finite reviewCount.
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: 0 }),
  { canToggle: false, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with 0 due disables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: 1 }),
  { canToggle: true, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with 1 due enables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: 7 }),
  { canToggle: true, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with 7 due enables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: -1 }),
  { canToggle: false, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with -1 due disables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: Number.NaN }),
  { canToggle: false, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with NaN due disables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: Number.POSITIVE_INFINITY }),
  { canToggle: false, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with Infinity due disables toggle'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: false, reviewCount: 0.5 }),
  { canToggle: false, nextMode: 'review', labelKey: 'learn.reviewMode' },
  'new mode with 0.5 due floors to 0 and disables toggle'
);

// resolveLearnModeToggle: review -> new is always enabled regardless of reviewCount.
assertToggle(
  resolveLearnModeToggle({ reviewMode: true, reviewCount: 0 }),
  { canToggle: true, nextMode: 'new', labelKey: 'learn.newTerms' },
  'review mode with 0 due still allows returning to new'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: true, reviewCount: 4 }),
  { canToggle: true, nextMode: 'new', labelKey: 'learn.newTerms' },
  'review mode with 4 due allows returning to new'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: true, reviewCount: -1 }),
  { canToggle: true, nextMode: 'new', labelKey: 'learn.newTerms' },
  'review mode with -1 due still allows returning to new'
);
assertToggle(
  resolveLearnModeToggle({ reviewMode: true, reviewCount: Number.NaN }),
  { canToggle: true, nextMode: 'new', labelKey: 'learn.newTerms' },
  'review mode with NaN due still allows returning to new'
);

// Input immutability check for resolveLearnModeToggle
{
  const frozenToggleInput = Object.freeze({ reviewMode: false, reviewCount: 3 });
  const result = resolveLearnModeToggle(frozenToggleInput);
  if (
    !result.canToggle ||
    result.nextMode !== 'review' ||
    result.labelKey !== 'learn.reviewMode' ||
    frozenToggleInput.reviewMode !== false ||
    frozenToggleInput.reviewCount !== 3
  ) {
    throw new Error('resolveLearnModeToggle immutability check failed');
  }
  passed += 1;
}

console.log(`learn-phase: ${passed} checks passed`);
