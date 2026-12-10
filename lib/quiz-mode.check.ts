// Run: npx tsx lib/quiz-mode.check.ts
// Dependency-free checks for lib/quiz-mode.ts; exits with a thrown error on the first failure.

import { DEFAULT_QUIZ_MODE, normalizeQuizMode, QUIZ_MODES } from './quiz-mode';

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

console.log(`quiz-mode: ${passed} checks passed`);
