// Run: npx tsx lib/quiz-mode.check.ts
// Dependency-free checks for lib/quiz-mode.ts; exits with a thrown error on the first failure.

import {
  DEFAULT_QUIZ_MODE,
  DEFAULT_QUIZ_SIZE,
  normalizeQuizMode,
  normalizeQuizSize,
  QUIZ_MODES,
  QUIZ_SIZES,
} from './quiz-mode';

function expectEqual(actual: unknown, expected: unknown, name: string): void {
  if (actual !== expected) {
    throw new Error(`${name}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

check('valid quiz modes are preserved and default is definition', () => {
  expectEqual(DEFAULT_QUIZ_MODE, 'definition', 'default quiz mode');
  expectEqual(QUIZ_MODES.join(','), 'definition,cloze,listen', 'quiz modes');
  expectEqual(normalizeQuizMode('definition'), 'definition', 'definition');
  expectEqual(normalizeQuizMode('cloze'), 'cloze', 'cloze');
  expectEqual(normalizeQuizMode('listen'), 'listen', 'listen');
});

check('undefined and null fall back to definition', () => {
  expectEqual(normalizeQuizMode(undefined), 'definition', 'undefined');
  expectEqual(normalizeQuizMode(null), 'definition', 'null');
});

check('numbers and other non-string values fall back to definition', () => {
  expectEqual(normalizeQuizMode(0), 'definition', 'zero');
  expectEqual(normalizeQuizMode(1), 'definition', 'one');
  expectEqual(normalizeQuizMode(Number.NaN), 'definition', 'NaN');
  expectEqual(normalizeQuizMode(Number.POSITIVE_INFINITY), 'definition', 'Infinity');
  expectEqual(normalizeQuizMode(true), 'definition', 'true');
  expectEqual(normalizeQuizMode(false), 'definition', 'false');
  expectEqual(normalizeQuizMode({}), 'definition', 'object');
  expectEqual(normalizeQuizMode([]), 'definition', 'array');
});

check('empty, whitespace, wrong-case, and unknown strings fall back to definition', () => {
  expectEqual(normalizeQuizMode(''), 'definition', 'empty string');
  expectEqual(normalizeQuizMode('   '), 'definition', 'whitespace string');
  expectEqual(normalizeQuizMode('unknown'), 'definition', 'unknown string');
  expectEqual(normalizeQuizMode('Definition'), 'definition', 'wrong-case Definition');
  expectEqual(normalizeQuizMode('LISTEN'), 'definition', 'wrong-case LISTEN');
  expectEqual(normalizeQuizMode(' cloze '), 'definition', 'padded cloze');
});

check('valid quiz sizes are preserved in order and default is 10', () => {
  expectEqual(DEFAULT_QUIZ_SIZE, 10, 'default quiz size');
  expectEqual(QUIZ_SIZES.join(','), '5,10,20', 'quiz sizes');
  expectEqual(normalizeQuizSize(5), 5, 'size 5');
  expectEqual(normalizeQuizSize(10), 10, 'size 10');
  expectEqual(normalizeQuizSize(20), 20, 'size 20');
});

check('invalid and non-number quiz sizes fall back to 10', () => {
  expectEqual(normalizeQuizSize(7), 10, '7');
  expectEqual(normalizeQuizSize('10'), 10, 'string 10');
  expectEqual(normalizeQuizSize(null), 10, 'null');
  expectEqual(normalizeQuizSize(undefined), 10, 'undefined');
  expectEqual(normalizeQuizSize(Number.NaN), 10, 'NaN');
  expectEqual(normalizeQuizSize(Number.POSITIVE_INFINITY), 10, 'Infinity');
  expectEqual(normalizeQuizSize(0), 10, '0');
  expectEqual(normalizeQuizSize(-5), 10, '-5');
  expectEqual(normalizeQuizSize(true), 10, 'true');
  expectEqual(normalizeQuizSize({}), 10, 'object');
});

console.log(`quiz-mode: ${passed} checks passed`);
