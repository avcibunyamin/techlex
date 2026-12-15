import { quizPackIdsToLoad, QuizPackLoadDeps, QuizPackProgressEntry } from './quiz-ready';

let passed = 0;

function assertArrayEqual(actual: string[], expected: string[], label: string): void {
  if (
    actual.length !== expected.length ||
    actual.some((item, idx) => item !== expected[idx])
  ) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
  passed += 1;
}

const packByTerm: Record<string, string | undefined> = {
  'ngsl-0001': 'ngsl-1',
  'ngsl-0002': 'ngsl-1',
  'ngsl-1001': 'ngsl-2',
  'nawl-0001': 'nawl-1',
  'bsl-0001': 'bsl-1',
  'tsl-0001': 'tsl-1',
  'api-design': undefined,
  'empty-pack': '',
};

const makeDeps = (loadedPacks: readonly string[]): QuizPackLoadDeps => {
  const loaded = new Set(loadedPacks);
  return {
    packIdOfTerm: (termId) => packByTerm[termId],
    isPackLoaded: (packId) => loaded.has(packId),
  };
};

// 1. Box filter: excludes box 0, 1, negative, NaN, Infinity, non-number, and missing progress; includes 2..5
assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001', 'tsl-0001', 'missing-progress'],
    {
      'ngsl-0001': { box: 0 },
      'ngsl-1001': { box: 1 },
      'nawl-0001': { box: -2 },
      'bsl-0001': { box: Number.NaN },
      'tsl-0001': { box: Number.POSITIVE_INFINITY },
    },
    makeDeps([])
  ),
  [],
  'box < 2, non-finite, and missing entries are excluded'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001'],
    {
      'ngsl-0001': { box: 2 },
      'ngsl-1001': { box: 3 },
      'nawl-0001': { box: 4 },
      'bsl-0001': { box: 5 },
    },
    makeDeps([])
  ),
  ['bsl-1', 'nawl-1', 'ngsl-1', 'ngsl-2'],
  'boxes 2..5 with unloaded packs are included'
);

// 2. Loaded packs: skips loaded packs, keeps only unloaded ones
assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001'],
    {
      'ngsl-0001': { box: 2 },
      'ngsl-1001': { box: 3 },
      'nawl-0001': { box: 4 },
      'bsl-0001': { box: 5 },
    },
    makeDeps(['ngsl-1', 'bsl-1'])
  ),
  ['nawl-1', 'ngsl-2'],
  'already loaded packs are skipped'
);

// 3. IT terms (no packId or empty packId) are skipped even with box >= 2
assertArrayEqual(
  quizPackIdsToLoad(
    ['api-design', 'empty-pack', 'ngsl-0001'],
    {
      'api-design': { box: 4 },
      'empty-pack': { box: 3 },
      'ngsl-0001': { box: 2 },
    },
    makeDeps([])
  ),
  ['ngsl-1'],
  'IT terms without a pack id are skipped'
);

// 4. Unique and lexicographically sorted output
assertArrayEqual(
  quizPackIdsToLoad(
    ['tsl-0001', 'ngsl-0002', 'ngsl-1001', 'ngsl-0001', 'tsl-0001', 'bsl-0001'],
    {
      'tsl-0001': { box: 2 },
      'ngsl-0002': { box: 3 },
      'ngsl-1001': { box: 4 },
      'ngsl-0001': { box: 5 },
      'bsl-0001': { box: 2 },
    },
    makeDeps([])
  ),
  ['bsl-1', 'ngsl-1', 'ngsl-2', 'tsl-1'],
  'duplicate term ids and multiple terms in one pack yield unique sorted pack ids'
);

// 5. Invalid inputs return [] safely and ignore malformed items / prototype keys
const baseProgress: Record<string, QuizPackProgressEntry> = {
  'ngsl-0001': { box: 2 },
};
const baseDeps = makeDeps([]);

assertArrayEqual(
  quizPackIdsToLoad(null as unknown as string[], baseProgress, baseDeps),
  [],
  'null ids returns []'
);
assertArrayEqual(
  quizPackIdsToLoad('ngsl-0001' as unknown as string[], baseProgress, baseDeps),
  [],
  'non-array ids returns []'
);
assertArrayEqual(
  quizPackIdsToLoad(['ngsl-0001'], null as unknown as Record<string, QuizPackProgressEntry>, baseDeps),
  [],
  'null progress returns []'
);
assertArrayEqual(
  quizPackIdsToLoad(['ngsl-0001'], [] as unknown as Record<string, QuizPackProgressEntry>, baseDeps),
  [],
  'array progress returns []'
);
assertArrayEqual(
  quizPackIdsToLoad(['ngsl-0001'], baseProgress, null as unknown as QuizPackLoadDeps),
  [],
  'null deps returns []'
);
assertArrayEqual(
  quizPackIdsToLoad(
    ['', 123 as unknown as string, 'toString', 'constructor', 'ngsl-0001', 'ngsl-1001'],
    {
      'ngsl-0001': { box: '2' as unknown as number },
      'ngsl-1001': null as unknown as QuizPackProgressEntry,
    } as Record<string, QuizPackProgressEntry>,
    {
      packIdOfTerm: (termId) => (termId === 'toString' || termId === 'constructor' ? 'proto-pack' : packByTerm[termId]),
      isPackLoaded: () => false,
    }
  ),
  [],
  'invalid id elements, prototype keys, and malformed progress entries are ignored'
);

// 6. Immutability: frozen inputs do not throw/mutate and returned array is isolated
const frozenIds = Object.freeze(['tsl-0001', 'ngsl-0001', 'nawl-0001']);
const frozenProgress = Object.freeze({
  'tsl-0001': Object.freeze({ box: 2 }),
  'ngsl-0001': Object.freeze({ box: 3 }),
  'nawl-0001': Object.freeze({ box: 4 }),
});
const firstResult = quizPackIdsToLoad(frozenIds, frozenProgress, makeDeps([]));
assertArrayEqual(firstResult, ['nawl-1', 'ngsl-1', 'tsl-1'], 'frozen inputs succeed');
firstResult.push('mutated-pack');
firstResult.sort().reverse();
assertArrayEqual(
  quizPackIdsToLoad(frozenIds, frozenProgress, makeDeps([])),
  ['nawl-1', 'ngsl-1', 'tsl-1'],
  'mutating returned array does not affect subsequent calls'
);

// 7. minBox option: default skips box 1 while minBox: 1 includes box 1 and still excludes unseen/invalid
assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001'],
    {
      'ngsl-0001': { box: 1 },
      'ngsl-1001': { box: 2 },
    },
    makeDeps([])
  ),
  ['ngsl-2'],
  'default minBox skips box 1 and keeps box 2'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001'],
    {
      'ngsl-0001': { box: 1 },
      'ngsl-1001': { box: 2 },
    },
    makeDeps([]),
    { minBox: 1 }
  ),
  ['ngsl-1', 'ngsl-2'],
  'minBox 1 includes box 1 pack alongside box 2'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'missing-progress'],
    {
      'ngsl-0001': { box: 2 },
    },
    makeDeps([])
  ),
  ['ngsl-1'],
  'unseen term is excluded under default minBox'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'missing-progress'],
    {
      'ngsl-0001': { box: 1 },
    },
    makeDeps([]),
    { minBox: 1 }
  ),
  ['ngsl-1'],
  'unseen term is excluded even with minBox 1'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'nawl-0001'],
    {
      'ngsl-0001': { box: 1 },
      'nawl-0001': { box: 1 },
    },
    makeDeps(['ngsl-1']),
    { minBox: 1 }
  ),
  ['nawl-1'],
  'already loaded pack is skipped even with minBox 1'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001', 'tsl-0001', 'ngsl-0002'],
    {
      'ngsl-0001': { box: Number.NaN },
      'ngsl-1001': { box: 0 },
      'nawl-0001': { box: -1 },
      'bsl-0001': { box: Number.POSITIVE_INFINITY },
      'tsl-0001': { box: Number.NEGATIVE_INFINITY },
      'ngsl-0002': { box: '1' as unknown as number },
    },
    makeDeps([]),
    { minBox: 1 }
  ),
  [],
  'invalid entry boxes are skipped even with minBox 1'
);

// 8. Invalid minBox options fall back safely to default 2
assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001'],
    {
      'ngsl-0001': { box: 0 },
      'ngsl-1001': { box: -1 },
      'nawl-0001': { box: 1 },
      'bsl-0001': { box: 2 },
    },
    makeDeps([]),
    { minBox: Number.NaN }
  ),
  ['bsl-1'],
  'NaN minBox falls back to default 2'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001'],
    {
      'ngsl-0001': { box: 0 },
      'ngsl-1001': { box: -1 },
      'nawl-0001': { box: 1 },
      'bsl-0001': { box: 2 },
    },
    makeDeps([]),
    { minBox: 0 }
  ),
  ['bsl-1'],
  'zero minBox falls back to default 2'
);

assertArrayEqual(
  quizPackIdsToLoad(
    ['ngsl-0001', 'ngsl-1001', 'nawl-0001', 'bsl-0001'],
    {
      'ngsl-0001': { box: 0 },
      'ngsl-1001': { box: -1 },
      'nawl-0001': { box: 1 },
      'bsl-0001': { box: 2 },
    },
    makeDeps([]),
    { minBox: -1 }
  ),
  ['bsl-1'],
  'negative minBox falls back to default 2'
);

// 9. Sorted and deduplicated output with minBox: 1 and frozen options
assertArrayEqual(
  quizPackIdsToLoad(
    ['tsl-0001', 'ngsl-0002', 'ngsl-0001', 'nawl-0001', 'tsl-0001', 'bsl-0001'],
    {
      'tsl-0001': { box: 1 },
      'ngsl-0002': { box: 1 },
      'ngsl-0001': { box: 3 },
      'nawl-0001': { box: 1 },
      'bsl-0001': { box: 5 },
    },
    makeDeps([]),
    { minBox: 1 }
  ),
  ['bsl-1', 'nawl-1', 'ngsl-1', 'tsl-1'],
  'duplicate and multi-term pack ids with minBox 1 are sorted and deduplicated'
);

const frozenOptions = Object.freeze({ minBox: 1 });
assertArrayEqual(
  quizPackIdsToLoad(
    frozenIds,
    Object.freeze({
      'tsl-0001': Object.freeze({ box: 1 }),
      'ngsl-0001': Object.freeze({ box: 1 }),
      'nawl-0001': Object.freeze({ box: 2 }),
    }),
    makeDeps([]),
    frozenOptions
  ),
  ['nawl-1', 'ngsl-1', 'tsl-1'],
  'frozen options with frozen inputs succeed'
);

console.log(`quiz-ready: ${passed} checks passed`);
