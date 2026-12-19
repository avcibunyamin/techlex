import { computeAllPacksProgress, computePackProgress } from './pack-progress';
import { packIdOfTerm } from '../data/packs';
import type { UserProgress } from '../types';

let passed = 0;

function assertEqual<T>(actual: T, expected: T, label: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`FAIL [${label}]: expected ${e}, got ${a}`);
  }
  passed += 1;
}

const now = Date.now();
const PAST = now - 60_000;
const FUTURE = now + 60_000;

function makeProgress(
  termId: string,
  box: UserProgress['box'],
  nextReview: number
): UserProgress {
  return {
    termId,
    box,
    lastSeen: now - 120_000,
    nextReview,
    timesCorrect: box >= 2 ? box - 1 : 0,
    timesSeen: 1,
  };
}

// 1. Loaded vs unloaded parity on partially written pack
const partialTerms = Array.from({ length: 10 }, (_, idx) => ({
  id: `ngsl-${String(idx + 1).padStart(4, '0')}`,
}));
const partialProgress: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 1, PAST),
  'ngsl-0002': makeProgress('ngsl-0002', 2, FUTURE),
  'ngsl-0003': makeProgress('ngsl-0003', 3, PAST),
  'ngsl-0004': makeProgress('ngsl-0004', 4, FUTURE),
  'ngsl-0005': makeProgress('ngsl-0005', 5, PAST),
  'ngsl-0006': makeProgress('ngsl-0006', 3, FUTURE),
};

const loadedPartial = computePackProgress(
  'ngsl-1',
  1000,
  partialTerms,
  partialProgress,
  packIdOfTerm
);
const unloadedPartial = computePackProgress(
  'ngsl-1',
  1000,
  undefined,
  partialProgress,
  packIdOfTerm
);

assertEqual(loadedPartial.packId, 'ngsl-1', 'partial loaded packId');
assertEqual(unloadedPartial.packId, 'ngsl-1', 'partial unloaded packId');
assertEqual(loadedPartial.total, 1000, 'partial loaded total');
assertEqual(unloadedPartial.total, 1000, 'partial unloaded total');
assertEqual(loadedPartial.seen, 6, 'partial loaded seen');
assertEqual(unloadedPartial.seen, 6, 'partial unloaded seen');
assertEqual(loadedPartial.learned, 4, 'partial loaded learned');
assertEqual(unloadedPartial.learned, 4, 'partial unloaded learned');
assertEqual(loadedPartial.due, 3, 'partial loaded due');
assertEqual(unloadedPartial.due, 3, 'partial unloaded due');
assertEqual(
  loadedPartial.boxes,
  { 1: 1, 2: 1, 3: 2, 4: 1, 5: 1 },
  'partial loaded boxes'
);
assertEqual(
  unloadedPartial.boxes,
  { 1: 1, 2: 1, 3: 2, 4: 1, 5: 1 },
  'partial unloaded boxes'
);
assertEqual(loadedPartial.loaded, 10, 'partial loaded count');
assertEqual(unloadedPartial.loaded, 0, 'partial unloaded count');
assertEqual(loadedPartial.new, 4, 'partial loaded new');
assertEqual(unloadedPartial.new, 994, 'partial unloaded new');

// 2. Loaded vs unloaded parity on full pack (total === loaded)
const fullTerms = Array.from({ length: 5 }, (_, idx) => ({
  id: `ngsl-${String(idx + 1).padStart(4, '0')}`,
}));
const fullProgress: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 1, PAST),
  'ngsl-0003': makeProgress('ngsl-0003', 3, PAST),
  'ngsl-0005': makeProgress('ngsl-0005', 4, FUTURE),
};
const loadedFull = computePackProgress('ngsl-1', 5, fullTerms, fullProgress, packIdOfTerm);
const unloadedFull = computePackProgress('ngsl-1', 5, undefined, fullProgress, packIdOfTerm);

assertEqual(
  loadedFull,
  {
    packId: 'ngsl-1',
    learned: 2,
    seen: 3,
    total: 5,
    loaded: 5,
    due: 2,
    new: 2,
    boxes: { 1: 1, 2: 0, 3: 1, 4: 1, 5: 0 },
  },
  'full pack loaded parity'
);
assertEqual(
  unloadedFull,
  {
    packId: 'ngsl-1',
    learned: 2,
    seen: 3,
    total: 5,
    loaded: 0,
    due: 2,
    new: 2,
    boxes: { 1: 1, 2: 0, 3: 1, 4: 1, 5: 0 },
  },
  'full pack unloaded parity'
);

// 3. Other pack records are excluded
const otherPackProgress: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 3, PAST),
  'ngsl-1001': makeProgress('ngsl-1001', 5, PAST),
  'nawl-0001': makeProgress('nawl-0001', 4, PAST),
};
assertEqual(
  computePackProgress(
    'ngsl-1',
    1000,
    [{ id: 'ngsl-0001' }, { id: 'ngsl-0002' }],
    otherPackProgress,
    packIdOfTerm
  ),
  {
    packId: 'ngsl-1',
    learned: 1,
    seen: 1,
    total: 1000,
    loaded: 2,
    due: 1,
    new: 1,
    boxes: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
  },
  'other pack excluded when loaded'
);
assertEqual(
  computePackProgress('ngsl-1', 1000, undefined, otherPackProgress, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 1,
    seen: 1,
    total: 1000,
    loaded: 0,
    due: 1,
    new: 999,
    boxes: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
  },
  'other pack excluded when unloaded'
);

// 4. Unrecognized term IDs (packIdOfTerm === undefined) are skipped
const unknownOnlyProgress: Record<string, UserProgress> = {
  'cyber-001': makeProgress('cyber-001', 5, PAST),
  'ai-ml-01': makeProgress('ai-ml-01', 4, PAST),
  unknown: makeProgress('unknown', 3, PAST),
  'ngsl-0': makeProgress('ngsl-0', 5, PAST),
  'ngsl-999999': makeProgress('ngsl-999999', 5, PAST),
};
const unknownPlusNgsl2Progress: Record<string, UserProgress> = {
  ...unknownOnlyProgress,
  'ngsl-1001': makeProgress('ngsl-1001', 3, FUTURE),
};
assertEqual(
  computePackProgress('ngsl-2', 1000, undefined, unknownPlusNgsl2Progress, packIdOfTerm),
  {
    packId: 'ngsl-2',
    learned: 1,
    seen: 1,
    total: 1000,
    loaded: 0,
    due: 0,
    new: 999,
    boxes: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
  },
  'unrecognized IDs skipped alongside valid pack entry'
);
assertEqual(
  computePackProgress('ngsl-1', 1000, undefined, unknownOnlyProgress, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 0,
    seen: 0,
    total: 1000,
    loaded: 0,
    due: 0,
    new: 1000,
    boxes: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  },
  'unrecognized-only progress yields zero counts'
);

// 5. Invalid box values normalize to box 1
const invalidBoxTerms = Array.from({ length: 8 }, (_, idx) => ({
  id: `ngsl-${String(idx + 1).padStart(4, '0')}`,
}));
const invalidBoxProgress: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 0 as unknown as UserProgress['box'], PAST),
  'ngsl-0002': makeProgress('ngsl-0002', -2 as unknown as UserProgress['box'], FUTURE),
  'ngsl-0003': makeProgress('ngsl-0003', 6 as unknown as UserProgress['box'], PAST),
  'ngsl-0004': makeProgress('ngsl-0004', 2.5 as unknown as UserProgress['box'], FUTURE),
  'ngsl-0005': makeProgress('ngsl-0005', Number.NaN as unknown as UserProgress['box'], PAST),
  'ngsl-0006': makeProgress('ngsl-0006', Number.POSITIVE_INFINITY as unknown as UserProgress['box'], FUTURE),
  'ngsl-0007': makeProgress('ngsl-0007', undefined as unknown as UserProgress['box'], PAST),
  'ngsl-0008': makeProgress('ngsl-0008', 4, FUTURE),
};
assertEqual(
  computePackProgress('ngsl-1', 1000, invalidBoxTerms, invalidBoxProgress, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 1,
    seen: 8,
    total: 1000,
    loaded: 8,
    due: 4,
    new: 0,
    boxes: { 1: 7, 2: 0, 3: 0, 4: 1, 5: 0 },
  },
  'invalid boxes normalize to 1 when loaded'
);
assertEqual(
  computePackProgress('ngsl-1', 1000, undefined, invalidBoxProgress, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 1,
    seen: 8,
    total: 1000,
    loaded: 0,
    due: 4,
    new: 992,
    boxes: { 1: 7, 2: 0, 3: 0, 4: 1, 5: 0 },
  },
  'invalid boxes normalize to 1 when unloaded'
);

// 6. More records than total clamps new to 0
const fourRecords: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 1, PAST),
  'ngsl-0002': makeProgress('ngsl-0002', 2, PAST),
  'ngsl-0003': makeProgress('ngsl-0003', 3, PAST),
  'ngsl-0004': makeProgress('ngsl-0004', 4, FUTURE),
};
assertEqual(
  computePackProgress('ngsl-1', 2, undefined, fourRecords, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 2,
    seen: 4,
    total: 2,
    loaded: 0,
    due: 3,
    new: 0,
    boxes: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 0 },
  },
  'seen > total clamps new to 0'
);
const twoRecords: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 3, PAST),
  'ngsl-0002': makeProgress('ngsl-0002', 1, FUTURE),
};
assertEqual(
  computePackProgress('ngsl-1', 0, undefined, twoRecords, packIdOfTerm).new,
  0,
  'total 0 clamps new to 0'
);
assertEqual(
  computePackProgress('ngsl-1', -5, undefined, twoRecords, packIdOfTerm).new,
  0,
  'negative total clamps new to 0'
);
assertEqual(
  computePackProgress('ngsl-1', Number.NaN, undefined, twoRecords, packIdOfTerm).new,
  0,
  'NaN total clamps new to 0'
);

// 7. computeAllPacksProgress single-pass grouping with mixed loaded + unloaded packs
const mixedPacks = [
  { id: 'ngsl-1', size: 1000 },
  { id: 'ngsl-2', size: 1000 },
  { id: 'nawl', size: 959 },
];
const mixedLoadedMap = {
  'ngsl-1': [{ id: 'ngsl-0001' }, { id: 'ngsl-0002' }],
};
const mixedProgress: Record<string, UserProgress> = {
  'ngsl-0001': makeProgress('ngsl-0001', 3, PAST),
  'ngsl-1001': makeProgress('ngsl-1001', 4, PAST),
  'ngsl-1002': makeProgress('ngsl-1002', 1, FUTURE),
  'nawl-0001': makeProgress('nawl-0001', 5, FUTURE),
  'cyber-001': makeProgress('cyber-001', 5, PAST),
};
let singlePassCalls = 0;
const countedPackIdOfTerm = (termId: string) => {
  singlePassCalls += 1;
  return packIdOfTerm(termId);
};
const allMixed = computeAllPacksProgress(
  mixedPacks,
  mixedLoadedMap,
  mixedProgress,
  countedPackIdOfTerm
);
assertEqual(
  allMixed['ngsl-1'],
  computePackProgress('ngsl-1', 1000, mixedLoadedMap['ngsl-1'], mixedProgress, packIdOfTerm),
  'computeAllPacksProgress loaded ngsl-1 parity'
);
assertEqual(
  allMixed['ngsl-2'],
  computePackProgress('ngsl-2', 1000, undefined, mixedProgress, packIdOfTerm),
  'computeAllPacksProgress unloaded ngsl-2 parity'
);
assertEqual(
  allMixed['nawl'],
  computePackProgress('nawl', 959, undefined, mixedProgress, packIdOfTerm),
  'computeAllPacksProgress unloaded nawl parity'
);
assertEqual(
  allMixed['nawl'],
  {
    packId: 'nawl',
    learned: 1,
    seen: 1,
    total: 959,
    loaded: 0,
    due: 0,
    new: 958,
    boxes: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
  },
  'computeAllPacksProgress unloaded nawl counts'
);
assertEqual(
  singlePassCalls,
  Object.keys(mixedProgress).length,
  'computeAllPacksProgress scans progress once across all unloaded packs'
);

// 8. computeAllPacksProgress skips progress scan when all packs are loaded
let allLoadedCalls = 0;
const loadedAllPacks = [
  { id: 'ngsl-1', size: 1000 },
  { id: 'ngsl-2', size: 1000 },
];
const loadedAllMap = {
  'ngsl-1': [{ id: 'ngsl-0001' }],
  'ngsl-2': [{ id: 'ngsl-1001' }, { id: 'ngsl-1002' }],
};
const allLoadedResult = computeAllPacksProgress(
  loadedAllPacks,
  loadedAllMap,
  mixedProgress,
  (termId: string) => {
    allLoadedCalls += 1;
    return packIdOfTerm(termId);
  }
);
assertEqual(
  allLoadedResult['ngsl-1'],
  computePackProgress('ngsl-1', 1000, loadedAllMap['ngsl-1'], mixedProgress, packIdOfTerm),
  'all-loaded ngsl-1 parity'
);
assertEqual(
  allLoadedResult['ngsl-2'],
  computePackProgress('ngsl-2', 1000, loadedAllMap['ngsl-2'], mixedProgress, packIdOfTerm),
  'all-loaded ngsl-2 parity'
);
assertEqual(allLoadedCalls, 0, 'all-loaded skips packIdOfTerm scan');

// 9. Empty progress on unloaded pack
assertEqual(
  computePackProgress('ngsl-1', 1000, undefined, {}, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 0,
    seen: 0,
    total: 1000,
    loaded: 0,
    due: 0,
    new: 1000,
    boxes: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  },
  'empty progress unloaded pack'
);

// 10. Frozen input immutability
const frozenTerms = Object.freeze([{ id: 'ngsl-0001' }]);
const frozenProgress = Object.freeze({
  'ngsl-0001': Object.freeze(makeProgress('ngsl-0001', 3, PAST)),
  'ngsl-1001': Object.freeze(makeProgress('ngsl-1001', 4, FUTURE)),
});
const frozenPacks = Object.freeze([
  Object.freeze({ id: 'ngsl-1', size: 1000 }),
  Object.freeze({ id: 'ngsl-2', size: 1000 }),
]);
const frozenLoadedMap = Object.freeze({
  'ngsl-1': frozenTerms,
});
assertEqual(
  computePackProgress('ngsl-1', 1000, frozenTerms, frozenProgress, packIdOfTerm),
  {
    packId: 'ngsl-1',
    learned: 1,
    seen: 1,
    total: 1000,
    loaded: 1,
    due: 1,
    new: 0,
    boxes: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
  },
  'frozen single-pack input'
);
assertEqual(
  computeAllPacksProgress(frozenPacks, frozenLoadedMap, frozenProgress, packIdOfTerm)['ngsl-2'],
  {
    packId: 'ngsl-2',
    learned: 1,
    seen: 1,
    total: 1000,
    loaded: 0,
    due: 0,
    new: 999,
    boxes: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
  },
  'frozen all-packs input'
);

console.log(`pack-progress: ${passed} checks passed`);
