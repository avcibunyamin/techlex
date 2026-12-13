import {
  balancedTruthFlags,
  fisherYatesShuffle,
  normalizeDefinition,
  pickDefinitionDonor,
  type QuizDonorTerm,
} from './quiz-balance';

let passed = 0;

function assert(condition: boolean, label: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${label}`);
  }
  passed += 1;
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
  passed += 1;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function freezeDonorTerm<T extends QuizDonorTerm>(term: T): T {
  if (term.tags) Object.freeze(term.tags);
  if (term.translations) {
    if (term.translations.tr) Object.freeze(term.translations.tr);
    if (term.translations.en) Object.freeze(term.translations.en);
    Object.freeze(term.translations);
  }
  return Object.freeze(term);
}

// 1. balancedTruthFlags bounds for n = 0..20 and edge inputs
for (const seed of [1, 7, 42, 999]) {
  const rng = makeRng(seed);
  for (let n = 0; n <= 20; n += 1) {
    const flags = balancedTruthFlags(n, rng);
    if (flags.length !== n) {
      throw new Error(`n=${n} seed=${seed}: expected length ${n}, got ${flags.length}`);
    }
    const trueCount = flags.filter(Boolean).length;
    const minTrue = Math.floor(n / 2);
    const maxTrue = Math.ceil(n / 2);
    if (trueCount < minTrue || trueCount > maxTrue) {
      throw new Error(
        `n=${n} seed=${seed}: trueCount ${trueCount} outside [${minTrue}, ${maxTrue}]`
      );
    }
    if (n % 2 === 0 && trueCount !== n / 2) {
      throw new Error(`even n=${n} seed=${seed}: expected ${n / 2} trues, got ${trueCount}`);
    }
  }
}
assert(
  balancedTruthFlags(-3, makeRng(1)).length === 0 &&
    balancedTruthFlags(Number.NaN, makeRng(1)).length === 0,
  'balancedTruthFlags handles negative and NaN lengths as empty'
);

// 2. Odd n hits both ceil(n/2) and floor(n/2) depending on rng
for (const n of [1, 3, 5, 7]) {
  const highTrue = balancedTruthFlags(n, () => 0.2).filter(Boolean).length;
  const lowTrue = balancedTruthFlags(n, () => 0.8).filter(Boolean).length;
  assertEqual(highTrue, Math.ceil(n / 2), `odd n=${n} low rng picks ceil`);
  assertEqual(lowTrue, Math.floor(n / 2), `odd n=${n} high rng picks floor`);
}

// 3. balancedTruthFlags deterministic repeatability and shuffling across seeds
const flagsRunA = balancedTruthFlags(12, makeRng(12345));
const flagsRunB = balancedTruthFlags(12, makeRng(12345));
assertEqual(
  JSON.stringify(flagsRunA),
  JSON.stringify(flagsRunB),
  'balancedTruthFlags is deterministic with same rng seed'
);
const flagsOtherSeed = balancedTruthFlags(12, makeRng(67890));
assert(
  JSON.stringify(flagsRunA) !== JSON.stringify(flagsOtherSeed),
  'balancedTruthFlags varies order across different seeds'
);

// 4. pickDefinitionDonor excludes same-definition (trim/whitespace/case, incl. tr-TR) and missing-lang defs
assertEqual(
  normalizeDefinition('  İstanbul   IŞIK  ', 'tr'),
  'istanbul ışık',
  'normalizeDefinition folds tr-TR casing and whitespace'
);

const targetEn = freezeDonorTerm({
  id: 'term-1',
  tags: ['network'],
  translations: {
    tr: { definition: '  İstanbul   ağ geçidi ' },
    en: { definition: '  Network   Gateway  ' },
  },
});

const sameDefEn = freezeDonorTerm({
  id: 'term-same-en',
  tags: ['network'],
  translations: {
    tr: { definition: 'Farklı türkçe tanım' },
    en: { definition: 'network gateway' },
  },
});

const sameDefTr = freezeDonorTerm({
  id: 'term-same-tr',
  tags: ['network'],
  translations: {
    tr: { definition: 'istanbul ağ geçidi' },
    en: { definition: 'Different English definition' },
  },
});

const missingEnDef = freezeDonorTerm({
  id: 'term-missing-en',
  tags: ['network'],
  translations: {
    tr: { definition: 'Yalnız Türkçe tanım var' },
    en: { definition: '   ' },
  },
});

const validFallbackEn = freezeDonorTerm({
  id: 'term-valid-en',
  tags: ['security'],
  translations: {
    tr: { definition: 'Güvenlik duvarı kuralı' },
    en: { definition: 'Firewall rule' },
  },
});

const pickedEn = pickDefinitionDonor(
  targetEn,
  Object.freeze([targetEn, sameDefEn, missingEnDef, validFallbackEn]),
  'en',
  makeRng(5)
);
assertEqual(
  pickedEn?.id,
  'term-valid-en',
  'pickDefinitionDonor skips self, duplicate normalized def, and blank def in en'
);

const pickedTr = pickDefinitionDonor(
  targetEn,
  Object.freeze([targetEn, sameDefTr, missingEnDef]),
  'tr',
  makeRng(5)
);
assertEqual(
  pickedTr?.id,
  'term-missing-en',
  'pickDefinitionDonor skips tr-TR duplicate def and uses valid tr candidate'
);

// 5. pickDefinitionDonor returns undefined when no eligible candidate exists
assertEqual(
  pickDefinitionDonor(targetEn, Object.freeze([]), 'en', makeRng(1)),
  undefined,
  'empty pool returns undefined'
);
assertEqual(
  pickDefinitionDonor(
    targetEn,
    Object.freeze([targetEn, sameDefEn, missingEnDef]),
    'en',
    makeRng(1)
  ),
  undefined,
  'only self, duplicate-def, and missing-def candidates return undefined'
);

// 6. pickDefinitionDonor prioritizes shared tags and falls back when shared-tag candidates are invalid
const sharedValid = freezeDonorTerm({
  id: 'shared-valid',
  tags: ['network', 'cloud'],
  translations: {
    tr: { definition: 'Yönlendirici tablosu' },
    en: { definition: 'Routing table' },
  },
});
const unsharedValid = freezeDonorTerm({
  id: 'unshared-valid',
  tags: ['ux'],
  translations: {
    tr: { definition: 'Renk kontrastı' },
    en: { definition: 'Color contrast' },
  },
});

for (const seed of [1, 2, 3, 4, 5]) {
  const picked = pickDefinitionDonor(
    targetEn,
    Object.freeze([unsharedValid, sharedValid, sameDefEn]),
    'en',
    makeRng(seed)
  );
  assertEqual(
    picked?.id,
    'shared-valid',
    `shared-tag eligible candidate prioritized (seed=${seed})`
  );
}

const fallbackOnly = pickDefinitionDonor(
  targetEn,
  Object.freeze([sameDefEn, missingEnDef, unsharedValid]),
  'en',
  makeRng(10)
);
assertEqual(
  fallbackOnly?.id,
  'unshared-valid',
  'falls back to non-shared candidate when shared-tag candidates are invalid'
);

// 7. pickDefinitionDonor deterministic repeatability across multiple eligible candidates
const sharedA = freezeDonorTerm({
  id: 'shared-a',
  tags: ['network'],
  translations: { en: { definition: 'Packet sniffer' }, tr: { definition: 'Paket dinleyici' } },
});
const sharedB = freezeDonorTerm({
  id: 'shared-b',
  tags: ['network'],
  translations: { en: { definition: 'Subnet mask' }, tr: { definition: 'Alt ağ maskesi' } },
});
const sharedC = freezeDonorTerm({
  id: 'shared-c',
  tags: ['network'],
  translations: { en: { definition: 'Load balancer' }, tr: { definition: 'Yük dengeleyici' } },
});
const multiPool = Object.freeze([sharedA, sharedB, sharedC]);

const seq1 = [1, 2, 3, 4].map(
  (k) => pickDefinitionDonor(targetEn, multiPool, 'en', makeRng(100 + k))?.id
);
const seq2 = [1, 2, 3, 4].map(
  (k) => pickDefinitionDonor(targetEn, multiPool, 'en', makeRng(100 + k))?.id
);
assertEqual(
  JSON.stringify(seq1),
  JSON.stringify(seq2),
  'pickDefinitionDonor is deterministic with deterministic rng'
);

// 8. fisherYatesShuffle preserves elements, determinism, and immutability
const frozenNumbers = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
const shuffledA = fisherYatesShuffle(frozenNumbers, makeRng(77));
const shuffledB = fisherYatesShuffle(frozenNumbers, makeRng(77));
assertEqual(
  JSON.stringify(shuffledA),
  JSON.stringify(shuffledB),
  'fisherYatesShuffle is deterministic with same seed'
);
assertEqual(
  JSON.stringify([...shuffledA].sort((a, b) => a - b)),
  JSON.stringify(frozenNumbers),
  'fisherYatesShuffle preserves exact multiset of elements'
);
assertEqual(
  JSON.stringify(frozenNumbers),
  '[1,2,3,4,5,6,7,8]',
  'fisherYatesShuffle does not mutate frozen input array'
);

// 9. Input immutability for pickDefinitionDonor with deep-frozen objects
const beforeTargetJson = JSON.stringify(targetEn);
const frozenPool = Object.freeze([targetEn, sharedA, sharedB, unsharedValid]);
const beforePoolJson = JSON.stringify(frozenPool);
const immutPickEn = pickDefinitionDonor(targetEn, frozenPool, 'en', makeRng(9));
const immutPickTr = pickDefinitionDonor(targetEn, frozenPool, 'tr', makeRng(9));
assert(
  immutPickEn !== undefined &&
    immutPickTr !== undefined &&
    JSON.stringify(targetEn) === beforeTargetJson &&
    JSON.stringify(frozenPool) === beforePoolJson,
  'pickDefinitionDonor leaves deep-frozen inputs unchanged in en and tr'
);

console.log(`quiz-balance: ${passed} checks passed`);
