// Run: npx tsx lib/quiz-session.check.ts
// Dependency-free checks for lib/quiz-session.ts; exits with a thrown error on the first failure.

import {
  resolveIdleScopeMode,
  resolveQuizLaunchPackOutcome,
  resolveQuizRunScopeIds,
  resolveStudyMissedOutcome,
  safeEnsureQuizPacks,
  shouldAutoPlayListenQuestion,
  shouldResumePendingAdvance,
  type QuizScopeLike,
  type QuizSessionState,
} from './quiz-session';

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

async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

async function main(): Promise<void> {
  check('resolveQuizRunScopeIds prefers override without mutating inputs', () => {
    const external: QuizScopeLike = { ids: ['ext-1', 'ext-2'], label: 'External' };
    const override: QuizScopeLike = { ids: ['ovr-1', 'ovr-2', 'ovr-3'], label: 'Quick' };

    const fromOverrideNoExt = resolveQuizRunScopeIds(override, null);
    expectEqual(fromOverrideNoExt?.join(','), 'ovr-1,ovr-2,ovr-3', 'override beats null external');
    expectEqual(fromOverrideNoExt === override.ids, false, 'returns fresh copy for override');

    const fromOverrideWithExt = resolveQuizRunScopeIds(override, external);
    expectEqual(fromOverrideWithExt?.join(','), 'ovr-1,ovr-2,ovr-3', 'override beats non-null external');
    if (fromOverrideWithExt) {
      fromOverrideWithExt.push('mutated');
    }
    expectEqual(override.ids.join(','), 'ovr-1,ovr-2,ovr-3', 'override input unchanged');
    expectEqual(external.ids.join(','), 'ext-1,ext-2', 'external input unchanged');

    const fromExternal = resolveQuizRunScopeIds(undefined, external);
    expectEqual(fromExternal?.join(','), 'ext-1,ext-2', 'fallback to external');
    expectEqual(fromExternal === external.ids, false, 'returns fresh copy for external');

    expectEqual(resolveQuizRunScopeIds(undefined, null), undefined, 'undefined when both absent');
  });

  check('resolveIdleScopeMode keeps external scope untouched after quick and retry runs', () => {
    expectEqual(resolveIdleScopeMode(null), 'quickPicker', 'null scope uses quickPicker');

    const external: QuizScopeLike = { ids: ['e1', 'e2', 'e3', 'e4'], label: 'Category' };
    expectEqual(resolveIdleScopeMode(external), 'external', 'external scope uses external mode');

    // Quick scope run while external is null still returns to quickPicker.
    let currentExternal: QuizScopeLike | null = null;
    const quickRunIds = resolveQuizRunScopeIds({ ids: ['q1', 'q2', 'q3', 'q4'], label: 'Due' }, currentExternal);
    expectEqual(quickRunIds?.join(','), 'q1,q2,q3,q4', 'quick run uses quick ids');
    expectEqual(resolveIdleScopeMode(currentExternal), 'quickPicker', 'returns to quickPicker after quick run');

    // Retry-missed run while external is set still returns to external card.
    currentExternal = external;
    const retryIds = resolveQuizRunScopeIds({ ids: ['m1', 'm2', 'm3', 'm4'], label: 'Missed' }, currentExternal);
    expectEqual(retryIds?.join(','), 'm1,m2,m3,m4', 'retry run uses missed ids');
    expectEqual(resolveIdleScopeMode(currentExternal), 'external', 'returns to external after retry run');
    expectEqual(currentExternal.ids.join(','), 'e1,e2,e3,e4', 'external scope untouched');
  });

  await checkAsync('safeEnsureQuizPacks handles empty, true, false, reject, and sync throw', async () => {
    let calls = 0;
    const emptyOk = await safeEnsureQuizPacks(async () => {
      calls += 1;
      return false;
    }, []);
    expectEqual(emptyOk, true, 'empty pack list short-circuits true');
    expectEqual(calls, 0, 'empty pack list makes zero calls');

    const inputIds = ['ngsl-1', 'nawl-1'];
    let received: string[] = [];
    const okTrue = await safeEnsureQuizPacks(async (ids) => {
      received = ids;
      ids.push('mutated');
      return true;
    }, inputIds);
    expectEqual(okTrue, true, 'true result');
    expectEqual(inputIds.join(','), 'ngsl-1,nawl-1', 'input array not mutated');
    expectEqual(received[0], 'ngsl-1', 'loader received copy');

    const okFalse = await safeEnsureQuizPacks(async () => false, ['ngsl-1']);
    expectEqual(okFalse, false, 'false result');

    const okReject = await safeEnsureQuizPacks(async () => {
      throw new Error('network error');
    }, ['ngsl-1']);
    expectEqual(okReject, false, 'async rejection returns false');

    const okSyncThrow = await safeEnsureQuizPacks(() => {
      throw new Error('sync failure');
    }, ['ngsl-1']);
    expectEqual(okSyncThrow, false, 'sync throw returns false');
  });

  check('resolveQuizLaunchPackOutcome handles start, error, stale guards, and retry', () => {
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: true, isFocused: true, isCurrentRun: true, packsLoaded: true }),
      'start',
      'valid loaded run starts'
    );
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: true, isFocused: true, isCurrentRun: true, packsLoaded: false }),
      'error',
      'failed pack load returns error'
    );
    // Retry succeeds after failure.
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: true, isFocused: true, isCurrentRun: true, packsLoaded: true }),
      'start',
      'subsequent retry can start'
    );
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: false, isFocused: true, isCurrentRun: true, packsLoaded: true }),
      'ignore',
      'unmounted ignored'
    );
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: true, isFocused: false, isCurrentRun: true, packsLoaded: false }),
      'ignore',
      'unfocused ignored even on error'
    );
    expectEqual(
      resolveQuizLaunchPackOutcome({ isMounted: true, isFocused: true, isCurrentRun: false, packsLoaded: true }),
      'ignore',
      'superseded run ignored'
    );
  });

  check('resolveStudyMissedOutcome guards focus, partial packs, and invalid counts', () => {
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: 3,
      }),
      'navigate',
      'valid loaded plan navigates'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: false,
        resolvedTermCount: 3,
      }),
      'error',
      'packsLoaded false returns error even with partial terms'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: 0,
      }),
      'error',
      'zero terms returns error'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: -2,
      }),
      'error',
      'negative count returns error'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: Number.NaN,
      }),
      'error',
      'NaN count returns error'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: false,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: 3,
      }),
      'ignore',
      'unfocused ignores navigation'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: false,
        isFocused: true,
        isCurrentRun: true,
        packsLoaded: true,
        resolvedTermCount: 3,
      }),
      'ignore',
      'unmounted ignores navigation'
    );
    expectEqual(
      resolveStudyMissedOutcome({
        isMounted: true,
        isFocused: true,
        isCurrentRun: false,
        packsLoaded: true,
        resolvedTermCount: 3,
      }),
      'ignore',
      'superseded run ignores navigation'
    );
  });

  check('shouldAutoPlayListenQuestion allows audio only while focused and active', () => {
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: true, quizState: 'active', listenKind: 'audio' }),
      true,
      'focused active audio plays'
    );
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: false, quizState: 'active', listenKind: 'audio' }),
      false,
      'unfocused blocks audio'
    );
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: true, quizState: 'idle', listenKind: 'audio' }),
      false,
      'idle blocks audio'
    );
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: true, quizState: 'results', listenKind: 'audio' }),
      false,
      'results blocks audio'
    );
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: true, quizState: 'active', listenKind: 'written' }),
      false,
      'written fallback blocks audio'
    );
    expectEqual(
      shouldAutoPlayListenQuestion({ isFocused: true, quizState: 'active', listenKind: null }),
      false,
      'non-listen question blocks audio'
    );
  });

  check('shouldResumePendingAdvance matches only interrupted post-correct advance on refocus', () => {
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      true,
      'resumes when refocused after cancelled timer'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: false,
        quizState: 'active',
        answered: true,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume while unfocused'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: true,
        isAdvancing: false,
      }),
      false,
      'does not resume while timer still active'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: true,
      }),
      false,
      'does not resume while advancing'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: true,
        pendingAdvance: false,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume when not pending'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: false,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume on wrong answer'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: true,
        lastCorrect: null,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume on skipped answer'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'active',
        answered: false,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume when unanswered'
    );
    expectEqual(
      shouldResumePendingAdvance({
        isFocused: true,
        quizState: 'results',
        answered: true,
        lastCorrect: true,
        pendingAdvance: true,
        hasActiveTimer: false,
        isAdvancing: false,
      }),
      false,
      'does not resume outside active state'
    );
  });

  check('blur/focus simulation cancels timer, blocks background audio, and resumes on return', () => {
    interface SimState {
      isFocused: boolean;
      quizState: QuizSessionState;
      currentQ: number;
      answered: boolean;
      lastCorrect: boolean | null;
      pendingAdvance: boolean;
      hasActiveTimer: boolean;
      isAdvancing: boolean;
      audioPlays: number;
    }

    const state: SimState = {
      isFocused: true,
      quizState: 'active',
      currentQ: 0,
      answered: false,
      lastCorrect: null,
      pendingAdvance: false,
      hasActiveTimer: false,
      isAdvancing: false,
      audioPlays: 0,
    };

    const answerCorrect = (): void => {
      state.answered = true;
      state.lastCorrect = true;
      state.pendingAdvance = true;
      state.hasActiveTimer = true;
    };

    const blur = (): void => {
      state.isFocused = false;
      state.hasActiveTimer = false;
    };

    const advance = (): void => {
      state.isAdvancing = true;
      state.pendingAdvance = false;
      state.currentQ += 1;
      state.answered = false;
      state.lastCorrect = null;
      state.hasActiveTimer = false;
      state.isAdvancing = false;
      if (
        shouldAutoPlayListenQuestion({
          isFocused: state.isFocused,
          quizState: state.quizState,
          listenKind: 'audio',
        })
      ) {
        state.audioPlays += 1;
      }
    };

    const focus = (): void => {
      state.isFocused = true;
      if (
        shouldResumePendingAdvance({
          isFocused: state.isFocused,
          quizState: state.quizState,
          answered: state.answered,
          lastCorrect: state.lastCorrect,
          pendingAdvance: state.pendingAdvance,
          hasActiveTimer: state.hasActiveTimer,
          isAdvancing: state.isAdvancing,
        })
      ) {
        advance();
      }
    };

    answerCorrect();
    expectEqual(state.pendingAdvance, true, 'correct answer marks pendingAdvance');
    expectEqual(state.hasActiveTimer, true, 'correct answer starts timer');

    blur();
    expectEqual(state.hasActiveTimer, false, 'blur cancels timer');
    expectEqual(state.pendingAdvance, true, 'blur preserves pendingAdvance');
    expectEqual(state.currentQ, 0, 'does not advance while blurred');
    expectEqual(
      shouldAutoPlayListenQuestion({
        isFocused: state.isFocused,
        quizState: state.quizState,
        listenKind: 'audio',
      }),
      false,
      'audio blocked while blurred'
    );
    expectEqual(state.audioPlays, 0, 'no background audio play on blur');

    focus();
    expectEqual(state.currentQ, 1, 'refocus advances to next question');
    expectEqual(state.pendingAdvance, false, 'refocus clears pendingAdvance');
    expectEqual(state.audioPlays, 1, 'next listen question plays once on refocus');

    blur();
    expectEqual(
      shouldAutoPlayListenQuestion({
        isFocused: state.isFocused,
        quizState: state.quizState,
        listenKind: 'audio',
      }),
      false,
      'audio blocked again on next blur'
    );
  });

  console.log(`quiz-session: ${passed} checks passed`);
}

void main();
