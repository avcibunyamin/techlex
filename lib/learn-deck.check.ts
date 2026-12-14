import {
  buildLearnDeckKey,
  getStudyDeckId,
  resolveLearnDeckMode,
  shouldRefreshLearnDeck,
} from './learn-deck';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

function assertNotEqual<T>(actual: T, unexpected: T, label: string): void {
  if (actual === unexpected) {
    throw new Error(`${label}: expected value to differ from ${String(unexpected)}`);
  }
  passed += 1;
}

// 1. resolveLearnDeckMode covers all four combinations
assertEqual(
  resolveLearnDeckMode({ hasStudyDeck: false, reviewMode: false }),
  'normal',
  'no studyDeck and reviewMode off -> normal'
);
assertEqual(
  resolveLearnDeckMode({ hasStudyDeck: false, reviewMode: true }),
  'review',
  'no studyDeck and reviewMode on -> review'
);
assertEqual(
  resolveLearnDeckMode({ hasStudyDeck: true, reviewMode: false }),
  'study',
  'studyDeck present and reviewMode off -> study'
);
assertEqual(
  resolveLearnDeckMode({ hasStudyDeck: true, reviewMode: true }),
  'study',
  'studyDeck overrides reviewMode -> study'
);

// 2. getStudyDeckId behavior
assertEqual(getStudyDeckId(null), null, 'null studyDeck returns null id');
assertEqual(getStudyDeckId(undefined), null, 'undefined studyDeck returns null id');

const deckA1 = { label: 'Box 1', terms: [{ id: 't1' }, { id: 't2' }] };
const deckA2 = { label: 'Box 1', terms: [{ id: 't1' }, { id: 't2' }] };
const deckDiffLabel = { label: 'Box 2', terms: [{ id: 't1' }, { id: 't2' }] };
const deckDiffIds = { label: 'Box 1', terms: [{ id: 't1' }, { id: 't3' }] };
const deckDiffOrder = { label: 'Box 1', terms: [{ id: 't2' }, { id: 't1' }] };

const idA1 = getStudyDeckId(deckA1);
const idA2 = getStudyDeckId(deckA2);
assertEqual(idA1, idA2, 'same label and term ids produce equal studyDeckId');
assertNotEqual(
  getStudyDeckId(deckDiffLabel),
  idA1,
  'different label produces different studyDeckId'
);
assertNotEqual(
  getStudyDeckId(deckDiffIds),
  idA1,
  'different term ids produce different studyDeckId'
);
assertNotEqual(
  getStudyDeckId(deckDiffOrder),
  idA1,
  'different term order produces different studyDeckId'
);

// 3. Progress independence: changing simulated progress leaves deck key unchanged
let simulatedProgress: Record<string, { box: number; timesSeen: number }> = {
  'term-1': { box: 1, timesSeen: 1 },
};
const beforeSwipeKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['ai-ml'],
  studyDeckId: null,
  restartCount: 0,
});
simulatedProgress = {
  ...simulatedProgress,
  'term-1': { box: 2, timesSeen: 2 },
  'term-2': { box: 1, timesSeen: 1 },
};
const afterSwipeKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['ai-ml'],
  studyDeckId: null,
  restartCount: 0,
});
assertEqual(
  afterSwipeKey,
  beforeSwipeKey,
  `key stays identical when progress changes (${Object.keys(simulatedProgress).length} entries)`
);
assertEqual(
  shouldRefreshLearnDeck(beforeSwipeKey, afterSwipeKey),
  false,
  'shouldRefreshLearnDeck is false when progress changes'
);

// 4. Mode changes refresh the key
const normalKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 0,
});
const reviewKey = buildLearnDeckKey({
  mode: 'review',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 0,
});
const studyKey = buildLearnDeckKey({
  mode: 'study',
  selectedTags: [],
  studyDeckId: idA1,
  restartCount: 0,
});
assertNotEqual(reviewKey, normalKey, 'normal -> review changes key');
assertNotEqual(studyKey, reviewKey, 'review -> study changes key');
assertEqual(shouldRefreshLearnDeck(normalKey, reviewKey), true, 'mode change triggers refresh');

// 5. Tag changes, order/dedup normalization, and delimiter collision protection
const tagsEmptyKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 0,
});
const tagsAiKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['ai'],
  studyDeckId: null,
  restartCount: 0,
});
const tagsAiWebKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['ai', 'web'],
  studyDeckId: null,
  restartCount: 0,
});
const tagsReorderedDupKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['web', 'ai', 'web'],
  studyDeckId: null,
  restartCount: 0,
});
const tagsCommaKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['a,b'],
  studyDeckId: null,
  restartCount: 0,
});
const tagsTwoKey = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: ['a', 'b'],
  studyDeckId: null,
  restartCount: 0,
});
assertNotEqual(tagsAiKey, tagsEmptyKey, 'adding tag changes key');
assertNotEqual(tagsAiWebKey, tagsAiKey, 'adding second tag changes key');
assertEqual(tagsReorderedDupKey, tagsAiWebKey, 'reordered/duplicate tags normalize to same key');
assertNotEqual(tagsCommaKey, tagsTwoKey, 'no comma delimiter collision between tags');
assertEqual(shouldRefreshLearnDeck(tagsEmptyKey, tagsAiKey), true, 'tag change triggers refresh');

// 6. studyDeckId changes refresh the key
const studyDeckAKey = buildLearnDeckKey({
  mode: 'study',
  selectedTags: [],
  studyDeckId: idA1,
  restartCount: 0,
});
const studyDeckBKey = buildLearnDeckKey({
  mode: 'study',
  selectedTags: [],
  studyDeckId: getStudyDeckId(deckDiffLabel),
  restartCount: 0,
});
const studyDeckNullKey = buildLearnDeckKey({
  mode: 'study',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 0,
});
assertNotEqual(studyDeckBKey, studyDeckAKey, 'changing studyDeckId changes key');
assertNotEqual(studyDeckNullKey, studyDeckAKey, 'clearing studyDeckId changes key');
assertEqual(
  shouldRefreshLearnDeck(studyDeckAKey, studyDeckBKey),
  true,
  'studyDeckId change triggers refresh'
);

// 7. restartCount changes and negative/non-finite normalization
const restart0Key = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 0,
});
const restart1Key = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 1,
});
const restart2Key = buildLearnDeckKey({
  mode: 'normal',
  selectedTags: [],
  studyDeckId: null,
  restartCount: 2,
});
assertNotEqual(restart1Key, restart0Key, 'restartCount 0 -> 1 changes key');
assertNotEqual(restart2Key, restart1Key, 'restartCount 1 -> 2 changes key');
assertEqual(
  shouldRefreshLearnDeck(restart0Key, restart1Key),
  true,
  'restartCount increment triggers refresh'
);
assertEqual(
  buildLearnDeckKey({
    mode: 'normal',
    selectedTags: [],
    studyDeckId: null,
    restartCount: -3,
  }),
  restart0Key,
  'negative restartCount normalizes to 0'
);
assertEqual(
  buildLearnDeckKey({
    mode: 'normal',
    selectedTags: [],
    studyDeckId: null,
    restartCount: Number.NaN,
  }),
  restart0Key,
  'NaN restartCount normalizes to 0'
);
assertEqual(
  buildLearnDeckKey({
    mode: 'normal',
    selectedTags: [],
    studyDeckId: null,
    restartCount: Number.POSITIVE_INFINITY,
  }),
  restart0Key,
  'Infinity restartCount normalizes to 0'
);

// 8. shouldRefreshLearnDeck with null previous key
assertEqual(shouldRefreshLearnDeck(null, restart0Key), true, 'null previousKey triggers refresh');

// 9. Frozen-input immutability checks
const frozenTags = Object.freeze(['z-tag', 'a-tag']);
const frozenKeyInput = Object.freeze({
  mode: 'normal' as const,
  selectedTags: frozenTags,
  studyDeckId: idA1,
  restartCount: 2,
});
const frozenTerms = Object.freeze([Object.freeze({ id: 'x1' }), Object.freeze({ id: 'x2' })]);
const frozenStudyDeck = Object.freeze({ label: 'Frozen', terms: frozenTerms });

const keyFromFrozen = buildLearnDeckKey(frozenKeyInput);
const idFromFrozen = getStudyDeckId(frozenStudyDeck);
assertEqual(frozenTags[0], 'z-tag', 'frozen tags order preserved (no in-place sort)');
assertEqual(frozenTags[1], 'a-tag', 'frozen tags second item preserved');
assertEqual(typeof keyFromFrozen, 'string', 'buildLearnDeckKey handles frozen input');
assertEqual(typeof idFromFrozen, 'string', 'getStudyDeckId handles frozen studyDeck');

console.log(`learn-deck: ${passed} checks passed`);
