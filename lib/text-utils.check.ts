import {
  clampLevelProgress,
  shouldMirrorForwardChevron,
  toLocaleUpper,
} from './text-utils';

let passed = 0;

function assert(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(`Assertion failed: ${message}`);
  }
  passed += 1;
}

// shouldMirrorForwardChevron: all 4 (rowDirection, isNativeRTL) combinations
assert(
  shouldMirrorForwardChevron('row', false) === false,
  'row + LTR native should not mirror'
);
assert(
  shouldMirrorForwardChevron('row-reverse', false) === true,
  'row-reverse + LTR native should mirror'
);
assert(
  shouldMirrorForwardChevron('row', true) === true,
  'row + RTL native should mirror'
);
assert(
  shouldMirrorForwardChevron('row-reverse', true) === false,
  'row-reverse + RTL native should not mirror'
);

// clampLevelProgress: normal ratios and boundaries
assert(clampLevelProgress(50, 100) === 0.5, '50/100 should be 0.5');
assert(clampLevelProgress(25, 100) === 0.25, '25/100 should be 0.25');
assert(Object.is(clampLevelProgress(0, 100), 0), '0/100 should be +0');
assert(Object.is(clampLevelProgress(-0, 100), 0), '-0/100 should be +0');
assert(clampLevelProgress(100, 100) === 1, '100/100 should be 1');

// clampLevelProgress: clamping out-of-range values
assert(Object.is(clampLevelProgress(-20, 100), 0), '-20/100 should clamp to 0');
assert(clampLevelProgress(150, 100) === 1, '150/100 should clamp to 1');

// clampLevelProgress: zero and negative denominator
assert(Object.is(clampLevelProgress(50, 0), 0), '50/0 should return 0');
assert(Object.is(clampLevelProgress(0, 0), 0), '0/0 should return 0');
assert(Object.is(clampLevelProgress(50, -10), 0), '50/-10 should return 0');

// clampLevelProgress: non-finite inputs
assert(Object.is(clampLevelProgress(NaN, 100), 0), 'NaN/100 should return 0');
assert(Object.is(clampLevelProgress(50, NaN), 0), '50/NaN should return 0');
assert(Object.is(clampLevelProgress(Infinity, 100), 0), 'Infinity/100 should return 0');
assert(Object.is(clampLevelProgress(50, Infinity), 0), '50/Infinity should return 0');
assert(Object.is(clampLevelProgress(-Infinity, 100), 0), '-Infinity/100 should return 0');
assert(Object.is(clampLevelProgress(50, -Infinity), 0), '50/-Infinity should return 0');

// clampLevelProgress: runtime non-number inputs
assert(
  Object.is(clampLevelProgress(undefined as unknown as number, 100), 0),
  'undefined/100 should return 0'
);
assert(
  Object.is(clampLevelProgress(50, null as unknown as number), 0),
  '50/null should return 0'
);
assert(
  Object.is(clampLevelProgress('50' as unknown as number, 100), 0),
  "'50'/100 should return 0"
);

// toLocaleUpper sanity checks
assert(toLocaleUpper('istanbul', 'tr') === 'İSTANBUL', 'Turkish dotted I uppercasing');
assert(
  toLocaleUpper('Siber Güvenlik (Cybersecurity)', 'tr') === 'SİBER GÜVENLİK (CYBERSECURITY)',
  'the English term in parentheses keeps the English capital I'
);
assert(toLocaleUpper('i', 'en') === 'I', 'English uppercasing');

console.log(`text-utils: ${passed} checks passed`);
