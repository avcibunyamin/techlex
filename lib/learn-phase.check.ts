import {
  LearnPhase,
  LearnModeToggleState,
  LearnRefocusResult,
  isNewShuffleToken,
  resolveLearnFocusPhase,
  resolveLearnModeToggle,
  resolveLearnRefocus,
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

function assertRefocus(
  actual: LearnRefocusResult,
  expected: LearnRefocusResult,
  label: string
): void {
  if (
    actual.phase !== expected.phase ||
    actual.shouldRestart !== expected.shouldRestart
  ) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
  passed += 1;
}

// Fixture deck objects; pairs share identical content but distinct references.
const savedDeck1 = Object.freeze({
  label: 'Saved',
  terms: Object.freeze([{ id: 'ngsl-0001' }, { id: 'ngsl-0002' }]),
});
const savedDeck1Clone = Object.freeze({
  label: 'Saved',
  terms: Object.freeze([{ id: 'ngsl-0001' }, { id: 'ngsl-0002' }]),
});
const boxDeck = Object.freeze({
  label: 'Box 2',
  terms: Object.freeze([{ id: 'ngsl-0003' }]),
});
const quizMissedDeck1 = Object.freeze({
  label: 'Missed',
  terms: Object.freeze([{ id: 'ngsl-0010' }, { id: 'ngsl-0011' }]),
});
const quizMissedDeck2 = Object.freeze({
  label: 'Missed',
  terms: Object.freeze([{ id: 'ngsl-0010' }, { id: 'ngsl-0011' }]),
});

// resolveLearnRefocus: no change preserves phase without restart.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'choose', shouldRestart: false },
  'choose unchanged stays choose without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: false },
  'normal deck unchanged stays deck without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: true,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: false },
  'review deck unchanged stays deck without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: false },
  'same study deck object on deck stays deck without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'choose', shouldRestart: false },
  'same study deck object on choose stays choose without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'daily', shouldRestart: false },
  'same study deck object on daily stays daily without restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'daily', shouldRestart: false },
  'daily unchanged stays daily without restart'
);

// resolveLearnRefocus: same-content new deck object triggers deck + restart.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1Clone,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'same-content new study deck object from deck restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1Clone,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'same-content new study deck object from choose opens deck and restarts'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1Clone,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'same-content new study deck object from daily opens deck and restarts'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: quizMissedDeck1,
    nextStudyDeck: quizMissedDeck2,
    previousReviewMode: true,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'same-content new missed deck object with reviewMode on restarts deck'
);

// resolveLearnRefocus: new or replaced studyDeck opens deck and restarts.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: null,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'new studyDeck from choose opens deck with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'new studyDeck from daily opens deck with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: boxDeck,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'replaced studyDeck restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'new studyDeck from normal deck restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: savedDeck1,
    previousReviewMode: true,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'new studyDeck with simultaneous reviewMode change opens deck with restart'
);

// resolveLearnRefocus: cleared studyDeck resolves by next reviewMode and restarts.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
  }),
  { phase: 'choose', shouldRestart: true },
  'cleared studyDeck with reviewMode off returns choose with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'cleared studyDeck with reviewMode on stays deck with restart'
);

// resolveLearnRefocus: reviewMode change (same studyDeck) resolves phase and restarts.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'reviewMode enabled from choose opens deck with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'reviewMode enabled from daily opens deck with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'reviewMode enabled from normal deck restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: true,
    nextReviewMode: false,
  }),
  { phase: 'choose', shouldRestart: true },
  'reviewMode disabled with no studyDeck returns choose with restart'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1,
    previousReviewMode: false,
    nextReviewMode: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'reviewMode enabled with studyDeck stays deck and restarts'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: savedDeck1,
    previousReviewMode: true,
    nextReviewMode: false,
  }),
  { phase: 'deck', shouldRestart: true },
  'reviewMode disabled with studyDeck stays deck and restarts'
);

// Input immutability check for resolveLearnRefocus
{
  const frozenRefocusInput = Object.freeze({
    currentPhase: 'daily' as const,
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
  });
  const result = resolveLearnRefocus(frozenRefocusInput);
  if (
    result.phase !== 'daily' ||
    result.shouldRestart !== false ||
    frozenRefocusInput.currentPhase !== 'daily' ||
    frozenRefocusInput.previousStudyDeck !== null ||
    frozenRefocusInput.nextStudyDeck !== null ||
    frozenRefocusInput.previousReviewMode !== false ||
    frozenRefocusInput.nextReviewMode !== false
  ) {
    throw new Error('resolveLearnRefocus immutability check failed');
  }
  passed += 1;
}

// Multi-step blur/refocus simulation using an explicit state object.
{
  const sim: {
    phase: LearnPhase;
    studyDeck: object | null;
    reviewMode: boolean;
    restartCount: number;
    blurStudyDeck: object | null;
    blurReviewMode: boolean;
  } = {
    phase: 'deck',
    studyDeck: null,
    reviewMode: false,
    restartCount: 0,
    blurStudyDeck: null,
    blurReviewMode: false,
  };

  const blur = (): void => {
    sim.blurStudyDeck = sim.studyDeck;
    sim.blurReviewMode = sim.reviewMode;
  };

  const refocus = (label: string, expected: LearnRefocusResult, expectedRestarts: number): void => {
    const result = resolveLearnRefocus({
      currentPhase: sim.phase,
      previousStudyDeck: sim.blurStudyDeck,
      nextStudyDeck: sim.studyDeck,
      previousReviewMode: sim.blurReviewMode,
      nextReviewMode: sim.reviewMode,
    });
    sim.phase = result.phase;
    if (result.shouldRestart) {
      sim.restartCount += 1;
    }
    assertRefocus(result, expected, label);
    assertEqual(sim.restartCount, expectedRestarts, `${label} restartCount`);
  };

  // 1. normal deck -> /term/[id] -> return
  blur();
  refocus('sim normal deck return', { phase: 'deck', shouldRestart: false }, 0);

  // 2. daily review -> /term/[id] -> return
  sim.phase = 'daily';
  blur();
  refocus('sim daily return', { phase: 'daily', shouldRestart: false }, 0);

  // 3. study deck -> /term/[id] -> return (same object reference)
  sim.phase = 'deck';
  sim.studyDeck = savedDeck1;
  blur();
  refocus('sim study deck same object return', { phase: 'deck', shouldRestart: false }, 0);

  // 4. study deck -> Explore "Kaydettiklerimle çalış" again (same content, new object)
  blur();
  sim.studyDeck = savedDeck1Clone;
  refocus('sim same-content new study deck', { phase: 'deck', shouldRestart: true }, 1);

  // 5. daily review -> Quiz "Yanlışları çalış" sets new studyDeck -> return
  sim.phase = 'daily';
  sim.studyDeck = null;
  sim.reviewMode = false;
  blur();
  sim.studyDeck = quizMissedDeck1;
  refocus('sim daily -> external studyDeck', { phase: 'deck', shouldRestart: true }, 2);

  // 6. review deck -> external screen clears reviewMode -> return
  sim.phase = 'deck';
  sim.studyDeck = null;
  sim.reviewMode = true;
  blur();
  sim.reviewMode = false;
  refocus('sim review -> external clear reviewMode', { phase: 'choose', shouldRestart: true }, 3);
}

// isNewShuffleToken: ignores empty/whitespace tokens and detects new distinct tokens.
assertEqual(isNewShuffleToken(null, null), false, 'null token is not new');
assertEqual(isNewShuffleToken(undefined, null), false, 'undefined token is not new');
assertEqual(isNewShuffleToken('', null), false, 'empty token is not new');
assertEqual(isNewShuffleToken('   ', null), false, 'whitespace token is not new');
assertEqual(isNewShuffleToken('100-1', null), true, 'non-empty token vs null is new');
assertEqual(isNewShuffleToken('100-1', '100-1'), false, 'same token is already consumed');
assertEqual(isNewShuffleToken('  100-1  ', '100-1'), false, 'whitespace-equal token is already consumed');
assertEqual(isNewShuffleToken('100-2', '100-1'), true, 'distinct token is new');

// resolveLearnFocusPhase: forceDeck overrides default choose state.
assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: false, reviewMode: false, forceDeck: true }),
  'deck',
  'forceDeck true opens deck even with no study deck and reviewMode off'
);
assertEqual(
  resolveLearnFocusPhase({ hasStudyDeck: false, reviewMode: false, forceDeck: false }),
  'choose',
  'forceDeck false keeps choose when no study deck and reviewMode off'
);

// resolveLearnRefocus: forceDeck true always opens/restarts the category deck from all 5 states.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'choose',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'shuffle forceDeck from choose opens and restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'shuffle forceDeck from normal deck restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'shuffle forceDeck from daily opens and restarts deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: true,
    nextReviewMode: false,
    forceDeck: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'shuffle forceDeck from review deck opens and restarts category deck'
);
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'deck',
    previousStudyDeck: savedDeck1,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: true,
  }),
  { phase: 'deck', shouldRestart: true },
  'shuffle forceDeck from saved studyDeck opens and restarts category deck'
);

// resolveLearnRefocus: forceDeck false preserves existing phase without restart.
assertRefocus(
  resolveLearnRefocus({
    currentPhase: 'daily',
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: false,
  }),
  { phase: 'daily', shouldRestart: false },
  'forceDeck false preserves daily without restart'
);

// Input immutability check with forceDeck: true
{
  const frozenForceInput = Object.freeze({
    currentPhase: 'choose' as const,
    previousStudyDeck: null,
    nextStudyDeck: null,
    previousReviewMode: false,
    nextReviewMode: false,
    forceDeck: true,
  });
  const result = resolveLearnRefocus(frozenForceInput);
  if (
    result.phase !== 'deck' ||
    !result.shouldRestart ||
    frozenForceInput.currentPhase !== 'choose' ||
    frozenForceInput.forceDeck !== true
  ) {
    throw new Error('resolveLearnRefocus forceDeck immutability check failed');
  }
  passed += 1;
}

console.log(`learn-phase: ${passed} checks passed`);
