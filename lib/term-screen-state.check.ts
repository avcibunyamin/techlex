import { resolveTermScreenState, TermScreenState } from './term-screen-state';

let passed = 0;

function check(name: string, actual: TermScreenState, expected: TermScreenState): void {
  if (actual !== expected) {
    throw new Error(`FAIL: ${name} — expected "${expected}", got "${actual}"`);
  }
  passed += 1;
}

// 1–4: Ready states
check(
  'ready: pack term loaded with null outcome',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: true,
    targetPackId: 'ngsl-1',
    loadOutcome: null,
  }),
  'ready'
);

check(
  'ready: built-in IT term without targetPackId',
  resolveTermScreenState({
    termId: 'docker',
    hasTerm: true,
    targetPackId: undefined,
    loadOutcome: null,
  }),
  'ready'
);

check(
  'ready: term present even if stale error outcome exists',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: true,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'ready'
);

check(
  'ready: term present with loaded outcome',
  resolveTermScreenState({
    termId: 'tsl-0001',
    hasTerm: true,
    targetPackId: 'tsl-1',
    loadOutcome: { termId: 'tsl-0001', status: 'loaded' },
  }),
  'ready'
);

// 5–9: Loading & retry lifecycle
check(
  'loading: initial load with null outcome',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: null,
  }),
  'loading'
);

check(
  'error: ensurePacks returned false for current termId',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'error'
);

check(
  'retry: clearing loadOutcome returns to loading',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: null,
  }),
  'loading'
);

check(
  'retry: subsequent success resolves to ready',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: true,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0001', status: 'loaded' },
  }),
  'ready'
);

check(
  'retry: subsequent failure returns to error',
  resolveTermScreenState({
    termId: 'ngsl-0001',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'error'
);

// 10–14: Unknown pack & notFound states
check(
  'notFound: unknown term id without targetPackId',
  resolveTermScreenState({
    termId: 'unknown-term',
    hasTerm: false,
    targetPackId: undefined,
    loadOutcome: null,
  }),
  'notFound'
);

check(
  'notFound: out-of-range pack term id without targetPackId',
  resolveTermScreenState({
    termId: 'ngsl-9999',
    hasTerm: false,
    targetPackId: undefined,
    loadOutcome: null,
  }),
  'notFound'
);

check(
  'notFound: empty termId without targetPackId',
  resolveTermScreenState({
    termId: '',
    hasTerm: false,
    targetPackId: undefined,
    loadOutcome: null,
  }),
  'notFound'
);

check(
  'notFound: empty termId even if targetPackId provided',
  resolveTermScreenState({
    termId: '',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: null,
  }),
  'notFound'
);

check(
  'notFound: pack loaded successfully but term missing',
  resolveTermScreenState({
    termId: 'ngsl-0500',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0500', status: 'loaded' },
  }),
  'notFound'
);

// 15–18: termId change isolation (no stale outcome carryover)
check(
  'isolation: error for ngsl-0001 does not carry over to ngsl-0002',
  resolveTermScreenState({
    termId: 'ngsl-0002',
    hasTerm: false,
    targetPackId: 'ngsl-1',
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'loading'
);

check(
  'isolation: error for ngsl-0001 does not mask unknown term notFound',
  resolveTermScreenState({
    termId: 'bad-id',
    hasTerm: false,
    targetPackId: undefined,
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'notFound'
);

check(
  'isolation: error for ngsl-0001 does not affect ready built-in term',
  resolveTermScreenState({
    termId: 'docker',
    hasTerm: true,
    targetPackId: undefined,
    loadOutcome: { termId: 'ngsl-0001', status: 'error' },
  }),
  'ready'
);

check(
  'isolation: loaded-missing outcome for tsl-0999 does not affect tsl-0001',
  resolveTermScreenState({
    termId: 'tsl-0001',
    hasTerm: false,
    targetPackId: 'tsl-1',
    loadOutcome: { termId: 'tsl-0999', status: 'loaded' },
  }),
  'loading'
);

console.log(`term-screen-state: ${passed} checks passed`);
