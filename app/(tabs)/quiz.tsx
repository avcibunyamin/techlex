import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  StyleSheet, Text, View, Pressable, ScrollView, I18nManager, Platform, ActivityIndicator,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withSpring,
  withDelay,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Target, X, Check, HelpCircle, RefreshCw, Zap, Lock, Volume2, BookOpen, Bookmark, BookmarkCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppStore, QuizQuestion, QuizMode, MIN_SCOPED_QUIZ_SIZE } from '@/lib/store';
import { QUIZ_SIZES } from '@/lib/quiz-mode';
import { buildQuizReview, getQuizResultMessageKey, getQuizScopeKey } from '@/lib/quiz-review';
import { quizPackIdsToLoad } from '@/lib/quiz-ready';
import {
  QuickQuizScopeId,
  buildQuickQuizScopeOptions,
  resolveSelectedQuickScope,
  buildQuickQuizScope,
} from '@/lib/quiz-scope-picker';
import {
  resolveQuizRunScopeIds,
  resolveIdleScopeMode,
  safeEnsureQuizPacks,
  resolveQuizLaunchPackOutcome,
  resolveStudyMissedOutcome,
  shouldAutoPlayListenQuestion,
  shouldResumePendingAdvance,
} from '@/lib/quiz-session';
import { packIdOfTerm } from '@/data/packs';
import { buildStudyDeckPlan } from '@/lib/bookmarks';
import { useTheme } from '@/lib/useTheme';
import { colors, spacing, radius, typography } from '@/constants/theme';
import { haptic } from '@/lib/haptics';
import { mapQuizKey } from '@/lib/shortcuts';
import { useWebKeyboard } from '@/lib/useWebKeyboard';
import { XP_PER_QUIZ } from '@/constants/badges';
import PaywallModal from '@/components/PaywallModal';
import SpeakButton, { SpeechRateToggle, useSpeechAvailability } from '@/components/SpeakButton';
import { speak, stop as stopSpeech } from '@/lib/speech';
import { quizModeAvailability, listenQuestionKind } from '@/lib/speech-logic';

const PRESS_SPRING = { damping: 15, stiffness: 300 };
const QUIZ_MODES: readonly QuizMode[] = ['definition', 'cloze', 'listen'];
const MODE_LABEL_KEYS: Record<QuizMode, string> = {
  definition: 'quiz.modeDefinition',
  cloze: 'quiz.modeCloze',
  listen: 'quiz.modeListen',
};
const MIN_KNOWN_FOR_QUIZ = 10;
const QUICK_SCOPE_REVIEW_LIMIT = 1000;
const QUICK_SCOPE_LABEL_KEYS: Record<QuickQuizScopeId, string> = {
  all: 'quiz.scopeAll',
  due: 'quiz.scopeDue',
  pack: 'quiz.scopePack',
  bookmarks: 'quiz.scopeBookmarks',
};

type QuizState = 'idle' | 'active' | 'results';

export default function QuizScreen() {
  const { colors: t, accent } = useTheme();
  const { t: tr } = useTranslation();
  const router = useRouter();
  const knownCount = useAppStore(s => s.getKnownTermCount());
  const isPremium = useAppStore(s => s.hasActivePremium());
  const language = useAppStore(s => s.language);
  const quizScope = useAppStore(s => s.quizScope);
  // Selector re-runs on progress changes, so the ready count stays current after a quiz.
  const scopedReady = useAppStore(s => (s.quizScope ? s.countScopedQuizReady(s.quizScope.ids) : 0));
  const {
    terms,
    packsLoaded,
    activePackId,
    progress,
    generateQuiz,
    submitQuizResults,
    downgradeQuizTerm,
    promoteQuizTerm,
    setQuizScope,
    ensurePacks,
    getTermById,
    getPackTerms,
    getDailyReviewQueue,
    countScopedQuizReady,
    setReviewMode,
    setStudyDeck,
    bookmarkedIds,
    toggleBookmark,
    lastQuizMode,
    setLastQuizMode,
    quizSize,
    setQuizSize,
  } = useAppStore();
  const isArabic = language === 'ar';
  const shouldMirror = isArabic && !I18nManager.isRTL;
  const rowDir = shouldMirror ? ('row-reverse' as const) : ('row' as const);

  const [quizState, setQuizState] = useState<QuizState>('idle');
  const [mode, setMode] = useState<QuizMode>(lastQuizMode);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [results, setResults] = useState<(boolean | null)[]>([]);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);
  const [showSkipFeedback, setShowSkipFeedback] = useState(false);
  // Set when speech fails during this quiz; remaining listen questions are shown written.
  const [speechFailed, setSpeechFailed] = useState(false);
  const [isStartingQuiz, setIsStartingQuiz] = useState(false);
  const [startError, setStartError] = useState(false);
  const [isStartingMissedStudy, setIsStartingMissedStudy] = useState(false);
  const [studyMissedError, setStudyMissedError] = useState(false);
  const [selectedQuickScope, setSelectedQuickScope] = useState<QuickQuizScopeId>('all');
  const [focusTick, setFocusTick] = useState(0);
  const speechAvailable = useSpeechAvailability();
  const listenAvailability = quizModeAvailability('listen', speechAvailable);
  const textDirStyle = isArabic
    ? ({ writingDirection: 'rtl' as const, textAlign: (shouldMirror ? 'right' : 'left') as 'right' | 'left' })
    : undefined;
  const wordDirStyle = isArabic
    ? ({ writingDirection: 'ltr' as const, textAlign: (shouldMirror ? 'right' : 'left') as 'right' | 'left' })
    : ({ writingDirection: 'ltr' as const });
  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const renderBookmarkButton = (termId: string) => {
    const isBookmarked = bookmarkedSet.has(termId);
    return (
      <Pressable
        onPress={() => toggleBookmark(termId)}
        hitSlop={6}
        style={({ pressed }) => [styles.bookmarkBtn, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityState={{ selected: isBookmarked }}
        {...({ 'aria-pressed': isBookmarked } as object)}
        accessibilityLabel={tr(isBookmarked ? 'term.unbookmark' : 'term.bookmark')}
      >
        {isBookmarked ? (
          <BookmarkCheck size={20} color={accent} strokeWidth={1.8} />
        ) : (
          <Bookmark size={20} color={t.textSecondary} strokeWidth={1.5} />
        )}
      </Pressable>
    );
  };
  const review = useMemo(
    () => buildQuizReview(questions, results, MIN_SCOPED_QUIZ_SIZE),
    [questions, results]
  );
  // Check actual store readiness (loaded terms/progress), not just raw missed count.
  const missedReadyCount = useAppStore(s =>
    review.canRetryMissed ? s.countScopedQuizReady(review.missedIds) : 0
  );
  const canRetryMissed = review.canRetryMissed && missedReadyCount >= MIN_SCOPED_QUIZ_SIZE;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const missedStudyPlan = useMemo(
    () =>
      buildStudyDeckPlan(review.missedIds, {
        getTermById,
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      }),
    [review.missedIds, getTermById, getPackTerms, terms, packsLoaded]
  );
  const canStudyMissed = missedStudyPlan.canStart && !isStartingMissedStudy;

  const scopeKey = useMemo(() => getQuizScopeKey(quizScope), [quizScope]);
  const lastScopeRef = useRef(quizScope);
  const lastScopeKeyRef = useRef(scopeKey);
  const advancingRef = useRef(false);
  const answeredRef = useRef(false);
  const submittedRef = useRef(false);
  const startingQuizRef = useRef(false);
  const startingMissedStudyRef = useRef(false);
  const mountedRef = useRef(true);
  const focusedRef = useRef(true);
  const startQuizRunIdRef = useRef(0);
  const studyMissedRunIdRef = useRef(0);
  const advanceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingAdvanceRef = useRef(false);

  const borderGlow = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const cardKey = useSharedValue(0);

  const falseBtnScale = useSharedValue(1);
  const trueBtnScale = useSharedValue(1);
  const startBtnScale = useSharedValue(1);
  const retryBtnScale = useSharedValue(1);
  const retryMissedBtnScale = useSharedValue(1);
  const studyMissedBtnScale = useSharedValue(1);
  const skipBtnScale = useSharedValue(1);
  const gotItBtnScale = useSharedValue(1);

  const falseBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: falseBtnScale.value }],
  }));
  const trueBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: trueBtnScale.value }],
  }));
  const startBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: startBtnScale.value }],
  }));
  const retryBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: retryBtnScale.value }],
  }));
  const retryMissedBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: retryMissedBtnScale.value }],
  }));
  const studyMissedBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: studyMissedBtnScale.value }],
  }));
  const skipBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: skipBtnScale.value }],
  }));
  const gotItBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: gotItBtnScale.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: borderGlow.value,
  }));

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const resetToIdle = useCallback(() => {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = undefined;
    }
    pendingAdvanceRef.current = false;
    studyMissedRunIdRef.current += 1;
    startQuizRunIdRef.current += 1;
    startingQuizRef.current = false;
    startingMissedStudyRef.current = false;
    stopSpeech();
    advancingRef.current = false;
    answeredRef.current = false;
    submittedRef.current = false;
    setQuizState('idle');
    setIsStartingQuiz(false);
    setIsStartingMissedStudy(false);
    setStartError(false);
    setStudyMissedError(false);
    setAnswered(false);
    setLastCorrect(null);
    setSelectedOption(null);
    setShowCorrection(false);
    setShowSkipFeedback(false);
    setSpeechFailed(false);
  }, []);

  useEffect(() => () => {
    mountedRef.current = false;
    focusedRef.current = false;
    pendingAdvanceRef.current = false;
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = undefined;
    }
    stopSpeech();
  }, []);

  useEffect(() => {
    if (quizState === 'active') {
      advancingRef.current = false;
      answeredRef.current = false;
    }
  }, [quizState, currentQ, questions]);

  // Reset completed results to idle when an external quizScope change arrives.
  // Active quizzes are never overwritten silently; the new scope applies once
  // the user exits the quiz or returns to idle from results.
  useEffect(() => {
    if (scopeKey === lastScopeKeyRef.current && (quizScope === null || quizScope === lastScopeRef.current)) {
      return;
    }
    lastScopeRef.current = quizScope;
    lastScopeKeyRef.current = scopeKey;
    startQuizRunIdRef.current += 1;
    startingQuizRef.current = false;
    setIsStartingQuiz(false);
    setStartError(false);
    setStudyMissedError(false);
    if (quizState === 'results') {
      resetToIdle();
    }
  }, [quizScope, scopeKey, quizState, resetToIdle]);

  const startQuizWithScope = useCallback((
    overrideScope?: { ids: string[]; label: string },
    overrideSize?: number,
  ): boolean => {
    const effectiveMode =
      mode === 'listen' && !listenAvailability.enabled && listenAvailability.reason === 'noVoice'
        ? 'definition'
        : mode;
    const scopeIds = resolveQuizRunScopeIds(overrideScope, quizScope);
    const qs = generateQuiz(effectiveMode, scopeIds, overrideSize);
    if (qs.length === 0) return false;

    studyMissedRunIdRef.current += 1;
    startingMissedStudyRef.current = false;
    setIsStartingMissedStudy(false);
    pendingAdvanceRef.current = false;
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = undefined;
    }
    stopSpeech();
    advancingRef.current = false;
    answeredRef.current = false;
    submittedRef.current = false;
    setQuestions(qs);
    setCurrentQ(0);
    setScore(0);
    setAnswered(false);
    setLastCorrect(null);
    setSelectedOption(null);
    setShowCorrection(false);
    setShowSkipFeedback(false);
    setSpeechFailed(false);
    setResults(new Array(qs.length).fill(null));
    setStartError(false);
    setStudyMissedError(false);
    setQuizState('active');
    borderGlow.value = 0;
    shakeX.value = 0;
    cardKey.value = cardKey.value + 1;
    return true;
  }, [generateQuiz, mode, listenAvailability.enabled, listenAvailability.reason, quizScope, borderGlow, shakeX, cardKey]);

  useEffect(() => {
    if (!activePackId) return;
    if (getPackTerms(activePackId).length > 0) return;
    void ensurePacks([activePackId]);
  }, [activePackId, ensurePacks, getPackTerms]);

  useEffect(() => {
    if (!focusedRef.current || bookmarkedIds.length === 0) return;
    const packIdsToLoad = quizPackIdsToLoad(
      bookmarkedIds,
      useAppStore.getState().progress,
      {
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      },
      { minBox: 1 },
    );
    if (packIdsToLoad.length === 0) return;
    void ensurePacks(packIdsToLoad).catch(() => {});
  }, [focusTick, bookmarkedIds, ensurePacks, getPackTerms]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quickScopeOptions = useMemo(
    () =>
      buildQuickQuizScopeOptions({
        knownCount,
        dueIds: getDailyReviewQueue(QUICK_SCOPE_REVIEW_LIMIT).items.map((item) => item.id),
        packIds: activePackId ? getPackTerms(activePackId).map((item) => item.id) : [],
        bookmarkIds: bookmarkedIds,
        hasActivePack: activePackId !== null,
        countReady: countScopedQuizReady,
        minAll: MIN_KNOWN_FOR_QUIZ,
        minScoped: MIN_SCOPED_QUIZ_SIZE,
      }),
    [
      knownCount,
      progress,
      terms,
      packsLoaded,
      activePackId,
      bookmarkedIds,
      focusTick,
      getDailyReviewQueue,
      getPackTerms,
      countScopedQuizReady,
    ]
  );

  const activeQuickScopeId = useMemo(
    () => resolveSelectedQuickScope(quickScopeOptions, selectedQuickScope),
    [quickScopeOptions, selectedQuickScope]
  );
  useEffect(() => {
    setStartError(false);
  }, [activeQuickScopeId, scopeKey]);
  const activeQuickScopeOption = useMemo(
    () => quickScopeOptions.find((o) => o.id === activeQuickScopeId) ?? quickScopeOptions[0],
    [quickScopeOptions, activeQuickScopeId]
  );
  const hasAnyEnabledScope = useMemo(
    () => quickScopeOptions.some((o) => !o.disabled),
    [quickScopeOptions]
  );

  const launchQuiz = useCallback(async (
    candidateIds: readonly string[],
    options?: {
      overrideScope?: { ids: string[]; label: string };
      overrideSize?: number;
      minBox?: number;
    },
  ) => {
    if (startingQuizRef.current) return;
    setStartError(false);
    setStudyMissedError(false);

    const packIdsToLoad = quizPackIdsToLoad(
      candidateIds,
      useAppStore.getState().progress,
      {
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      },
      options?.minBox === undefined ? undefined : { minBox: options.minBox },
    );

    if (packIdsToLoad.length === 0) {
      const started = startQuizWithScope(options?.overrideScope, options?.overrideSize);
      if (!started) {
        setStartError(true);
      }
      return;
    }

    const runId = startQuizRunIdRef.current + 1;
    startQuizRunIdRef.current = runId;
    startingQuizRef.current = true;
    setIsStartingQuiz(true);
    try {
      const packsLoadedOk = await safeEnsureQuizPacks(ensurePacks, packIdsToLoad);
      const outcome = resolveQuizLaunchPackOutcome({
        isMounted: mountedRef.current,
        isFocused: focusedRef.current,
        isCurrentRun: startQuizRunIdRef.current === runId,
        packsLoaded: packsLoadedOk,
      });
      if (outcome === 'ignore') return;
      if (outcome === 'error') {
        setStartError(true);
        return;
      }
      const started = startQuizWithScope(options?.overrideScope, options?.overrideSize);
      if (!started) {
        setStartError(true);
      }
    } finally {
      if (startQuizRunIdRef.current === runId) {
        startingQuizRef.current = false;
        if (mountedRef.current) {
          setIsStartingQuiz(false);
        }
      }
    }
  }, [ensurePacks, getPackTerms, startQuizWithScope]);

  const startQuiz = useCallback(async () => {
    if (startingQuizRef.current) return;
    if (quizScope) {
      await launchQuiz(quizScope.ids, { minBox: 1 });
      return;
    }
    if (!activeQuickScopeOption || activeQuickScopeOption.disabled) return;
    const nextScope = buildQuickQuizScope(
      activeQuickScopeOption,
      tr(QUICK_SCOPE_LABEL_KEYS[activeQuickScopeOption.id])
    );
    if (nextScope === null) {
      await launchQuiz(Object.keys(useAppStore.getState().progress));
      return;
    }
    await launchQuiz(nextScope.ids, { overrideScope: nextScope, minBox: 1 });
  }, [quizScope, activeQuickScopeOption, tr, launchQuiz]);

  const handleRetryMissed = useCallback(async () => {
    if (!canRetryMissed || startingQuizRef.current) return;
    await launchQuiz(review.missedIds, {
      overrideScope: {
        ids: review.missedIds,
        label: tr('quiz.missedTitle'),
      },
      overrideSize: review.missedIds.length,
      minBox: 1,
    });
  }, [canRetryMissed, review.missedIds, tr, launchQuiz]);

  const handleStudyMissed = useCallback(async () => {
    if (startingMissedStudyRef.current) return;
    const missedIds = review.missedIds;
    if (missedIds.length === 0) return;

    setStudyMissedError(false);

    const initialPlan = buildStudyDeckPlan(missedIds, {
      getTermById,
      packIdOfTerm,
      isPackLoaded: (packId) => getPackTerms(packId).length > 0,
    });
    if (!initialPlan.canStart) return;

    const runId = studyMissedRunIdRef.current + 1;
    studyMissedRunIdRef.current = runId;
    startingMissedStudyRef.current = true;
    setIsStartingMissedStudy(true);
    try {
      stopSpeech();
      const packsLoadedOk = initialPlan.needsPackLoad
        ? await safeEnsureQuizPacks(ensurePacks, initialPlan.packIdsToLoad)
        : true;
      const finalPlan = packsLoadedOk
        ? buildStudyDeckPlan(missedIds, {
            getTermById,
            packIdOfTerm,
            isPackLoaded: (packId) => getPackTerms(packId).length > 0,
          })
        : null;
      const outcome = resolveStudyMissedOutcome({
        isMounted: mountedRef.current,
        isFocused: focusedRef.current,
        isCurrentRun: studyMissedRunIdRef.current === runId,
        packsLoaded: packsLoadedOk,
        resolvedTermCount: finalPlan ? finalPlan.terms.length : 0,
      });
      if (outcome === 'ignore') return;
      if (outcome === 'error' || !finalPlan) {
        setStudyMissedError(true);
        return;
      }

      setReviewMode(false);
      setStudyDeck({ terms: finalPlan.terms, label: tr('quiz.missedTitle') });
      router.navigate('/(tabs)/learn' as unknown as Parameters<typeof router.navigate>[0]);
    } finally {
      if (studyMissedRunIdRef.current === runId) {
        startingMissedStudyRef.current = false;
        if (mountedRef.current) {
          setIsStartingMissedStudy(false);
        }
      }
    }
  }, [ensurePacks, getPackTerms, getTermById, review.missedIds, router, setReviewMode, setStudyDeck, tr]);

  const advanceToNext = useCallback((wasCorrect: boolean) => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    pendingAdvanceRef.current = false;
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = undefined;
    }
    if (currentQ + 1 >= questions.length) {
      if (!submittedRef.current) {
        submittedRef.current = true;
        const finalScore = wasCorrect ? score + 1 : score;
        submitQuizResults(finalScore, questions.length);
      }
      setQuizState('results');
    } else {
      setCurrentQ(i => i + 1);
      setAnswered(false);
      setLastCorrect(null);
      setSelectedOption(null);
      setShowCorrection(false);
      setShowSkipFeedback(false);
      borderGlow.value = 0;
      shakeX.value = 0;
      cardKey.value = cardKey.value + 1;
    }
  }, [currentQ, questions.length, score, submitQuizResults, borderGlow, shakeX, cardKey]);

  // Shared by the true/false and cloze questions: same Leitner promote/downgrade and XP flow.
  const resolveAnswer = useCallback((isUserCorrect: boolean) => {
    if (answered || answeredRef.current || currentQ >= questions.length) return;
    answeredRef.current = true;

    const q = questions[currentQ];

    setAnswered(true);
    setLastCorrect(isUserCorrect);
    setResults(prev => {
      const copy = [...prev];
      copy[currentQ] = isUserCorrect;
      return copy;
    });

    if (isUserCorrect) {
      haptic.success();
      setScore(s => s + 1);
      promoteQuizTerm(q.term.id);
      borderGlow.value = withSequence(
        withTiming(1, { duration: 200 }),
        withDelay(200, withTiming(0, { duration: 300 })),
      );
      pendingAdvanceRef.current = true;
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      advanceTimer.current = setTimeout(() => {
        advanceTimer.current = undefined;
        if (!mountedRef.current) {
          pendingAdvanceRef.current = false;
          return;
        }
        if (!focusedRef.current) {
          return;
        }
        pendingAdvanceRef.current = false;
        advanceToNext(true);
      }, 600);
    } else {
      haptic.warning();
      shakeX.value = withSequence(
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 50 }),
        withTiming(-5, { duration: 50 }),
        withTiming(5, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      );
      setShowCorrection(true);
      downgradeQuizTerm(q.term.id);
    }
  }, [answered, currentQ, questions, downgradeQuizTerm, promoteQuizTerm, advanceToNext, borderGlow, shakeX]);

  const handleAnswer = useCallback((userSaysTrue: boolean) => {
    const q = questions[currentQ];
    if (!q) return;
    resolveAnswer(userSaysTrue === q.isCorrect);
  }, [questions, currentQ, resolveAnswer]);

  // Cloze and listen questions share the 4-option UI.
  const handleChoiceAnswer = useCallback((index: number) => {
    const q = questions[currentQ];
    const choice = q?.cloze ?? q?.listen;
    if (answered || answeredRef.current || !choice) return;
    setSelectedOption(index);
    resolveAnswer(index === choice.correctIndex);
  }, [answered, questions, currentQ, resolveAnswer]);

  const activeQuestion = quizState === 'active' ? questions[currentQ] : undefined;
  const listenKind = activeQuestion?.listen ? listenQuestionKind(speechAvailable, speechFailed) : null;

  const playListenTerm = useCallback(() => {
    if (!focusedRef.current) return;
    const q = questions[currentQ];
    if (!q?.listen) return;
    speak(q.term.term, {
      rate: useAppStore.getState().speechRate,
      onError: () => {
        if (mountedRef.current) {
          setSpeechFailed(true);
        }
      },
    });
  }, [questions, currentQ]);

  // New question: stop the previous audio; a spoken listen question plays its term once.
  useEffect(() => {
    stopSpeech();
    if (shouldAutoPlayListenQuestion({ isFocused: focusedRef.current, quizState, listenKind })) {
      playListenTerm();
    }
  }, [quizState, currentQ, questions, listenKind, playListenTerm]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      setFocusTick((n) => n + 1);
      return () => {
        focusedRef.current = false;
        startQuizRunIdRef.current += 1;
        studyMissedRunIdRef.current += 1;
        startingQuizRef.current = false;
        startingMissedStudyRef.current = false;
        if (mountedRef.current) {
          setIsStartingQuiz(false);
          setIsStartingMissedStudy(false);
        }
        if (advanceTimer.current) {
          clearTimeout(advanceTimer.current);
          advanceTimer.current = undefined;
        }
        stopSpeech();
      };
    }, [])
  );

  // Resume an interrupted post-correct advance when focus returns so the quiz never stalls.
  useEffect(() => {
    if (
      shouldResumePendingAdvance({
        isFocused: focusedRef.current,
        quizState,
        answered,
        lastCorrect,
        pendingAdvance: pendingAdvanceRef.current,
        hasActiveTimer: advanceTimer.current !== undefined,
        isAdvancing: advancingRef.current,
      })
    ) {
      pendingAdvanceRef.current = false;
      // `false`: `score` already includes this correct answer in the rendered state.
      advanceToNext(false);
    }
  }, [focusTick, quizState, answered, lastCorrect, advanceToNext]);

  // Keep local mode synced to the stored preference while idle:
  // fall back to 'definition' when voice is unavailable without overwriting lastQuizMode,
  // and restore 'listen' automatically when voice becomes available again.
  useEffect(() => {
    if (quizState !== 'idle') return;
    if (lastQuizMode === 'listen' && !listenAvailability.enabled && listenAvailability.reason === 'noVoice') {
      setMode('definition');
    } else {
      setMode(lastQuizMode);
    }
  }, [quizState, lastQuizMode, listenAvailability.enabled, listenAvailability.reason]);

  const handleGotIt = useCallback(() => {
    if (advancingRef.current) return;
    setShowSkipFeedback(false);
    advanceToNext(false);
  }, [advanceToNext]);

  const handleSkip = useCallback(() => {
    if (answered || answeredRef.current || currentQ >= questions.length) return;
    answeredRef.current = true;
    setAnswered(true);
    setLastCorrect(null);
    setResults(prev => {
      const copy = [...prev];
      copy[currentQ] = false;
      return copy;
    });
    setShowSkipFeedback(true);
  }, [answered, currentQ, questions]);

  // Web only. Options follow the on-screen order: cloze/listen 1–4; true/false 1 = false, 2 = skip, 3 = true.
  useWebKeyboard((e) => {
    if (quizState !== 'active' || showPaywall) return false;
    const q = questions[currentQ];
    if (!q) return false;
    const choice = q.cloze ?? q.listen;
    const action = mapQuizKey(e, choice ? choice.options.length : 3);
    if (!action) return false;

    if (action.type === 'next') {
      if (showCorrection || showSkipFeedback) {
        handleGotIt();
        return true;
      }
      if (answered && lastCorrect === true) {
        // Skip the short auto-advance delay after a correct answer.
        // `false` on purpose: this handler runs from the latest render, where `score` already
        // includes this answer (setScore ran with setAnswered). Passing `true` would count it twice.
        // The 600 ms timer keeps `true` because it holds the pre-answer closure.
        advanceToNext(false);
        return true;
      }
      return false;
    }

    if (answered || answeredRef.current) return false;
    if (choice) {
      handleChoiceAnswer(action.index);
    } else if (action.index === 0) {
      handleAnswer(false);
    } else if (action.index === 1) {
      handleSkip();
    } else {
      handleAnswer(true);
    }
    return true;
  });

  const getResultMessage = () => tr(getQuizResultMessageKey(score, questions.length));

  // --- IDLE STATE ---
  if (quizState === 'idle') {
    const startControls = (
      <>
        <View
          style={[
            styles.modePicker,
            !quizScope && { marginTop: spacing.md },
            { flexDirection: rowDir, backgroundColor: t.bgSubtle },
          ]}
          accessibilityRole="radiogroup"
        >
          {QUIZ_MODES.map(m => {
            const active = mode === m;
            const { enabled } = quizModeAvailability(m, speechAvailable);
            return (
              <Pressable
                key={m}
                style={[
                  styles.modeOption,
                  active && { backgroundColor: t.bgElevated, borderColor: accent },
                  !enabled && styles.modeOptionDisabled,
                ]}
                onPress={() => {
                  setMode(m);
                  setLastQuizMode(m);
                }}
                disabled={!enabled}
                accessibilityRole="radio"
                aria-checked={active}
                accessibilityHint={!enabled && m === 'listen'
                  ? tr(listenAvailability.reason === 'checking' ? 'quiz.listenChecking' : 'quiz.listenNoVoice')
                  : undefined}
              >
                <Text style={[typography.subhead, { color: active ? accent : t.textSecondary, fontWeight: '600', textAlign: 'center' }]}>
                  {tr(MODE_LABEL_KEYS[m])}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {!listenAvailability.enabled && (
          <Text style={[typography.footnote, styles.modeNote, { color: t.textTertiary }, isArabic && { writingDirection: 'rtl' }]}>
            {tr(listenAvailability.reason === 'checking' ? 'quiz.listenChecking' : 'quiz.listenNoVoice')}
          </Text>
        )}
        {mode === 'listen' && (
          <View style={styles.rateToggleWrap}>
            <SpeechRateToggle isArabic={isArabic} />
          </View>
        )}
        <View style={styles.sizeSection}>
          <Text
            style={[
              typography.footnote,
              styles.sizeLabel,
              { color: t.textSecondary },
              isArabic && { writingDirection: 'rtl' },
            ]}
          >
            {tr('quiz.sizePickerLabel')}
          </Text>
          <View
            style={[
              styles.sizePicker,
              { flexDirection: rowDir, backgroundColor: t.bgSubtle },
            ]}
            accessibilityRole="radiogroup"
            accessibilityLabel={tr('quiz.sizePickerLabel')}
          >
            {QUIZ_SIZES.map((count) => {
              const active = quizSize === count;
              return (
                <Pressable
                  key={count}
                  style={[
                    styles.sizeOption,
                    active && { backgroundColor: t.bgElevated, borderColor: accent },
                  ]}
                  onPress={() => setQuizSize(count)}
                  accessibilityRole="radio"
                  aria-checked={active}
                  accessibilityLabel={tr('quiz.sizeOptionA11y', { count })}
                >
                  <Text
                    style={[
                      typography.subhead,
                      { color: active ? accent : t.textSecondary, fontWeight: '600', textAlign: 'center' },
                    ]}
                  >
                    {count}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <Animated.View style={[styles.startBtnWrap, startBtnStyle]}>
          <Pressable
            disabled={isStartingQuiz}
            style={[
              styles.startBtn,
              { backgroundColor: accent, flexDirection: rowDir },
              isStartingQuiz && styles.modeOptionDisabled,
            ]}
            onPressIn={() => { if (!isStartingQuiz) startBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
            onPressOut={() => { startBtnScale.value = withSpring(1, PRESS_SPRING); }}
            onPress={() => void startQuiz()}
            accessibilityRole="button"
            aria-busy={isStartingQuiz}
          >
            {isStartingQuiz && <ActivityIndicator size="small" color="#fff" />}
            <Text style={[typography.headline, { color: '#fff' }]}>{tr('quiz.start')}</Text>
          </Pressable>
        </Animated.View>
        {startError && (
          <Text
            style={[
              typography.footnote,
              styles.startErrorText,
              { color: t.dangerText },
              isArabic && { writingDirection: 'rtl' },
            ]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {tr('quiz.startFailed')}
          </Text>
        )}
      </>
    );

    const scopeRows = [quickScopeOptions.slice(0, 2), quickScopeOptions.slice(2, 4)];

    return (
      <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
        <View style={[styles.header, { flexDirection: rowDir }]}>
          <Text style={[typography.largeTitle, { color: t.text }, textDirStyle]}>{tr('quiz.title')}</Text>
        </View>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.idleScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {resolveIdleScopeMode(quizScope) === 'external' && quizScope ? (
            <Animated.View entering={FadeIn.duration(300)} style={styles.emptyInner}>
              <Target size={32} color={scopedReady >= MIN_SCOPED_QUIZ_SIZE ? accent : t.textMuted} strokeWidth={1.5} />
              <Text style={[typography.headline, { color: t.text, marginTop: spacing.xl, textAlign: 'center' }]}>
                {tr('quiz.scopeTitle')}
              </Text>
              <Text style={[typography.callout, { color: t.textTertiary, textAlign: 'center', marginTop: spacing.sm }]}>
                {tr('quiz.scopeSub', { label: quizScope.label, count: scopedReady })}
              </Text>
              {scopedReady >= MIN_SCOPED_QUIZ_SIZE ? (
                startControls
              ) : (
                <Text style={[typography.callout, { color: t.textSecondary, textAlign: 'center', marginTop: spacing.lg }]}>
                  {tr('quiz.scopeNotEnough', { min: MIN_SCOPED_QUIZ_SIZE })}
                </Text>
              )}
              <Pressable
                onPress={() => {
                  setSelectedQuickScope('all');
                  setQuizScope(null);
                }}
                hitSlop={8}
                accessibilityRole="button"
                style={{ marginTop: spacing.lg }}
              >
                <Text style={[typography.subhead, { color: accent, fontWeight: '600' }]}>
                  {tr('quiz.scopeClear')}
                </Text>
              </Pressable>
            </Animated.View>
          ) : !hasAnyEnabledScope && knownCount === 0 ? (
            <Animated.View entering={FadeIn.duration(300)} style={styles.emptyInner}>
              <Target size={32} color={t.textMuted} strokeWidth={1} />
              <Text style={[typography.headline, { color: t.text, marginTop: spacing.xl }]}>
                {tr('quiz.empty')}
              </Text>
              <Text style={[typography.callout, { color: t.textTertiary, textAlign: 'center', marginTop: spacing.sm }]}>
                {tr('quiz.emptySub')}
              </Text>
            </Animated.View>
          ) : !hasAnyEnabledScope ? (
            <Animated.View entering={FadeIn.duration(300)} style={styles.emptyInner}>
              <Target size={32} color={t.textMuted} strokeWidth={1} />
              <Text style={[typography.headline, { color: t.text, marginTop: spacing.xl }]}>
                {tr('quiz.notEnoughTitle')}
              </Text>
              <Text style={[typography.callout, { color: t.textTertiary, textAlign: 'center', marginTop: spacing.sm }]}>
                {tr('quiz.notEnoughSub', { current: knownCount })}
              </Text>
              <View style={[styles.progressBar, { backgroundColor: t.bgSubtle }]}>
                <View style={[styles.progressFill, { width: `${(knownCount / MIN_KNOWN_FOR_QUIZ) * 100}%`, backgroundColor: accent }]} />
              </View>
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn.duration(300)} style={styles.emptyInner}>
              <Target size={32} color={accent} strokeWidth={1.5} />
              <Text style={[typography.headline, { color: t.text, marginTop: spacing.xl }, textDirStyle]}>
                {tr('quiz.title')}
              </Text>
              <Text style={[typography.callout, { color: t.textTertiary, textAlign: 'center', marginTop: spacing.sm }, isArabic && { writingDirection: 'rtl' }]}>
                {activeQuickScopeOption.readyCount} {tr('quiz.termsReady')}
              </Text>
              <View
                style={[styles.scopePicker, { backgroundColor: t.bgSubtle }]}
                accessibilityRole="radiogroup"
                accessibilityLabel={tr('quiz.scopePickerLabel')}
              >
                {scopeRows.map((row, rowIndex) => (
                  <View key={rowIndex} style={[styles.scopeRow, { flexDirection: rowDir }]}>
                    {row.map((option) => {
                      const active = activeQuickScopeId === option.id;
                      const optionLabel = tr(QUICK_SCOPE_LABEL_KEYS[option.id]);
                      const disabledHint =
                        option.disabledReason === 'noActivePack'
                          ? tr('quiz.scopeDisabledNoPack')
                          : option.disabledReason === 'notEnough'
                            ? tr('quiz.scopeDisabledNotEnough', { min: option.minRequired })
                            : undefined;
                      return (
                        <Pressable
                          key={option.id}
                          style={[
                            styles.scopeOption,
                            { flexDirection: rowDir },
                            active && { backgroundColor: t.bgElevated, borderColor: accent },
                            option.disabled && styles.modeOptionDisabled,
                          ]}
                          onPress={() => setSelectedQuickScope(option.id)}
                          disabled={option.disabled}
                          accessibilityRole="radio"
                          aria-checked={active}
                          accessibilityLabel={tr('quiz.scopeOptionA11y', {
                            label: optionLabel,
                            count: option.readyCount,
                          })}
                          accessibilityHint={disabledHint}
                        >
                          <Text
                            numberOfLines={2}
                            style={[
                              typography.footnote,
                              styles.scopeOptionLabel,
                              { color: active ? accent : t.textSecondary },
                              textDirStyle,
                            ]}
                          >
                            {optionLabel}
                          </Text>
                          <View
                            style={[
                              styles.scopeCountBadge,
                              { backgroundColor: active ? accent + '18' : t.bgElevated },
                            ]}
                          >
                            <Text
                              style={[
                                typography.footnote,
                                styles.scopeCountText,
                                { color: active ? accent : t.textTertiary },
                              ]}
                            >
                              {option.readyCount}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
              {startControls}
            </Animated.View>
          )}
        </ScrollView>
        <PaywallModal visible={showPaywall} onDismiss={() => setShowPaywall(false)} variant="premium" source="quizHint" />
      </SafeAreaView>
    );
  }

  // --- RESULTS STATE ---
  if (quizState === 'results') {
    const finalScore = score;
    const xpEarned = finalScore * XP_PER_QUIZ;
    const hasMissed = review.missedItems.length > 0;
    const isPrimaryStudyMissed = !canRetryMissed;
    const studyMissedFg = !canStudyMissed
      ? t.textMuted
      : isPrimaryStudyMissed
        ? '#fff'
        : accent;
    const studyMissedStyle = !canStudyMissed
      ? { backgroundColor: t.bgSubtle, borderColor: t.border, borderWidth: 1 }
      : isPrimaryStudyMissed
        ? { backgroundColor: accent }
        : { backgroundColor: colors.accentMuted, borderColor: accent + '50', borderWidth: 1 };

    return (
      <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
        <View style={[styles.header, { flexDirection: rowDir }]}>
          <Text style={[typography.largeTitle, { color: t.text }, textDirStyle]}>{tr('quiz.results')}</Text>
        </View>
        {!hasMissed ? (
          <Animated.View entering={FadeIn.duration(400)} style={styles.centerContent}>
            <View style={styles.resultsInner}>
              <View style={styles.progressDots}>
                {results.map((r, i) => (
                  <View
                    key={i}
                    style={[
                      styles.progressDot,
                      { backgroundColor: r === true ? colors.success : r === false ? colors.danger : t.bgSubtle },
                    ]}
                  />
                ))}
              </View>

              <Text style={[styles.scoreText, { color: t.text }]}>
                {finalScore}/{questions.length}
              </Text>

              <View style={[styles.xpBadge, { backgroundColor: accent + '15' }]}>
                <Zap size={16} color={accent} strokeWidth={2} />
                <Text style={[typography.headline, { color: accent }]}>
                  +{xpEarned} XP
                </Text>
              </View>

              <Text style={[typography.callout, { color: t.textTertiary, marginTop: spacing.xl }, isArabic && { writingDirection: 'rtl' }]}>
                {getResultMessage()}
              </Text>

              <Animated.View style={[styles.retryBtnWrap, retryBtnStyle]}>
                <Pressable
                  style={[styles.startBtn, { backgroundColor: accent, flexDirection: rowDir }]}
                  onPressIn={() => { retryBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                  onPressOut={() => { retryBtnScale.value = withSpring(1, PRESS_SPRING); }}
                  onPress={resetToIdle}
                  accessibilityRole="button"
                >
                  <RefreshCw size={16} color="#fff" strokeWidth={2} />
                  <Text style={[typography.headline, { color: '#fff' }]}>{tr('quiz.retry')}</Text>
                </Pressable>
              </Animated.View>
            </View>
          </Animated.View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.resultsScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={FadeIn.duration(400)} style={styles.resultsWithListInner}>
              <View style={styles.progressDots}>
                {results.map((r, i) => (
                  <View
                    key={i}
                    style={[
                      styles.progressDot,
                      { backgroundColor: r === true ? colors.success : r === false ? colors.danger : t.bgSubtle },
                    ]}
                  />
                ))}
              </View>

              <Text style={[styles.scoreText, { color: t.text }]}>
                {finalScore}/{questions.length}
              </Text>

              <View style={[styles.xpBadge, { backgroundColor: accent + '15' }]}>
                <Zap size={16} color={accent} strokeWidth={2} />
                <Text style={[typography.headline, { color: accent }]}>
                  +{xpEarned} XP
                </Text>
              </View>

              <Text style={[typography.callout, { color: t.textTertiary, marginTop: spacing.xl }, isArabic && { writingDirection: 'rtl' }]}>
                {getResultMessage()}
              </Text>

              <View style={styles.missedSection}>
                <Text style={[typography.subhead, styles.missedSectionTitle, { color: t.textSecondary }, textDirStyle]}>
                  {tr('quiz.missedTitle')} ({review.missedItems.length})
                </Text>
                {review.missedItems.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.missedRow,
                      { flexDirection: rowDir, backgroundColor: t.bgElevated, borderColor: t.border },
                    ]}
                  >
                    <Pressable
                      style={({ pressed }) => [styles.missedRowMain, pressed && { opacity: 0.7 }]}
                      onPress={() => router.push(`/term/${item.id}`)}
                      accessibilityRole="button"
                      accessibilityLabel={tr('packs.openWordDetail', { term: item.term })}
                    >
                      <Text style={[typography.headline, { color: t.text }, wordDirStyle]}>
                        {item.term}
                      </Text>
                      <Text style={[typography.footnote, { color: t.textSecondary, marginTop: spacing.xs }, textDirStyle]}>
                        {item.correctDefinition}
                      </Text>
                    </Pressable>
                    <View style={[styles.missedRowActions, { flexDirection: rowDir }]}>
                      <View style={styles.missedRowSpeak}>
                        <SpeakButton
                          key={`missed-speak-${item.id}`}
                          text={item.term}
                          accessibilityLabel={tr('speech.playTerm', { term: item.term })}
                        />
                      </View>
                      {renderBookmarkButton(item.id)}
                    </View>
                  </View>
                ))}
              </View>

              {canRetryMissed && (
                <Animated.View style={[styles.retryBtnWrap, retryMissedBtnStyle]}>
                  <Pressable
                    disabled={isStartingQuiz}
                    style={[
                      styles.startBtn,
                      { backgroundColor: accent, flexDirection: rowDir },
                      isStartingQuiz && styles.modeOptionDisabled,
                    ]}
                    onPressIn={() => { if (!isStartingQuiz) retryMissedBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                    onPressOut={() => { retryMissedBtnScale.value = withSpring(1, PRESS_SPRING); }}
                    onPress={() => void handleRetryMissed()}
                    accessibilityRole="button"
                    aria-busy={isStartingQuiz}
                  >
                    {isStartingQuiz ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <RefreshCw size={16} color="#fff" strokeWidth={2} />
                    )}
                    <Text style={[typography.headline, { color: '#fff' }, textDirStyle]}>{tr('quiz.retryMissed')}</Text>
                  </Pressable>
                </Animated.View>
              )}
              {startError && (
                <Text
                  style={[
                    typography.footnote,
                    styles.startErrorText,
                    { color: t.dangerText },
                    isArabic && { writingDirection: 'rtl' },
                  ]}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {tr('quiz.startFailed')}
                </Text>
              )}

              <Animated.View style={[canRetryMissed ? styles.secondaryRetryBtnWrap : styles.retryBtnWrap, studyMissedBtnStyle]}>
                <Pressable
                  disabled={!canStudyMissed}
                  style={[styles.startBtn, { flexDirection: rowDir }, studyMissedStyle]}
                  onPressIn={() => { if (canStudyMissed) studyMissedBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                  onPressOut={() => { studyMissedBtnScale.value = withSpring(1, PRESS_SPRING); }}
                  onPress={() => void handleStudyMissed()}
                  accessibilityRole="button"
                  aria-busy={isStartingMissedStudy}
                >
                  {isStartingMissedStudy ? (
                    <ActivityIndicator size="small" color={t.textMuted} />
                  ) : (
                    <BookOpen size={16} color={studyMissedFg} strokeWidth={2} />
                  )}
                  <Text style={[typography.headline, { color: studyMissedFg }, textDirStyle]}>
                    {tr('quiz.studyMissed')}
                  </Text>
                </Pressable>
              </Animated.View>
              {studyMissedError && (
                <Text
                  style={[
                    typography.footnote,
                    styles.startErrorText,
                    { color: t.dangerText },
                    isArabic && { writingDirection: 'rtl' },
                  ]}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {tr('packs.loadError')}
                </Text>
              )}

              <Animated.View style={[styles.secondaryRetryBtnWrap, retryBtnStyle]}>
                <Pressable
                  style={[
                    styles.startBtn,
                    { flexDirection: rowDir, backgroundColor: t.bgElevated, borderColor: t.border, borderWidth: 1 },
                  ]}
                  onPressIn={() => { retryBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                  onPressOut={() => { retryBtnScale.value = withSpring(1, PRESS_SPRING); }}
                  onPress={resetToIdle}
                  accessibilityRole="button"
                >
                  <RefreshCw size={16} color={t.text} strokeWidth={2} />
                  <Text style={[typography.headline, { color: t.text }, textDirStyle]}>
                    {tr('quiz.retry')}
                  </Text>
                </Pressable>
              </Animated.View>
            </Animated.View>
          </ScrollView>
        )}
      </SafeAreaView>
    );
  }

  // --- ACTIVE QUIZ STATE ---
  const q = questions[currentQ];
  if (!q) return null;
  const choice = q.cloze ?? q.listen;
  const skipHeaderText = q.listen || q.cloze
    ? tr('quiz.correctAnswerLabel')
    : q.isCorrect
      ? tr('quiz.skipMatchCorrect')
      : tr('quiz.skipMatchWrong');
  const skipHeaderColor = q.listen || q.cloze
    ? accent
    : q.isCorrect
      ? t.successText
      : t.warningText;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
      <View style={[styles.header, { flexDirection: rowDir }]}>
        <Text style={[typography.largeTitle, { color: t.text }, textDirStyle]}>{tr('quiz.title')}</Text>
        <View style={[styles.activeHeaderRight, { flexDirection: rowDir }]}>
          <Text style={[typography.subhead, { color: t.textTertiary }]}>
            {currentQ + 1}/{questions.length}
          </Text>
          <Pressable
            onPress={resetToIdle}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={tr('common.close')}
          >
            <X size={20} color={t.textSecondary} strokeWidth={1.75} />
          </Pressable>
        </View>
      </View>

      <View style={styles.progressDots}>
        {results.map((r, i) => (
          <View
            key={i}
            style={[
              styles.progressDot,
              {
                backgroundColor:
                  r === true ? colors.success
                  : r === false ? colors.danger
                  : i === currentQ ? accent
                  : t.bgSubtle,
              },
            ]}
          />
        ))}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          key={`q-${currentQ}`}
          entering={FadeIn.duration(250)}
          exiting={FadeOut.duration(150)}
          style={shakeStyle}
        >
          <View style={[styles.quizCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <Animated.View
              style={[
                styles.glowOverlay,
                { borderColor: colors.success },
                glowStyle,
              ]}
              pointerEvents="none"
            />

            {q.listen && listenKind === 'audio' ? (
              <>
                {/* Spelling stays hidden until the answer; only the sound is offered. */}
                <Text style={[typography.subhead, { color: t.textTertiary, textAlign: 'center', marginBottom: spacing.lg }]}>
                  {tr('quiz.listenPrompt')}
                </Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.listenPlay,
                    { borderColor: accent, backgroundColor: accent + '15' },
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={playListenTerm}
                  accessibilityRole="button"
                  accessibilityLabel={tr('quiz.listenReplay')}
                >
                  <Volume2 size={32} color={accent} strokeWidth={2} />
                </Pressable>
                <Text style={[typography.footnote, { color: t.textTertiary, textAlign: 'center', marginTop: spacing.sm }]}>
                  {tr('quiz.listenReplay')}
                </Text>
                <View style={styles.rateToggleWrap}>
                  <SpeechRateToggle isArabic={isArabic} />
                </View>
              </>
            ) : q.listen ? (
              <>
                {/* Written fallback: same options, the definition replaces the sound. */}
                <Text style={[typography.subhead, { color: t.textTertiary, textAlign: 'center', marginBottom: spacing.lg }]}>
                  {tr('quiz.listenWrittenPrompt')}
                </Text>
                <Text style={[styles.quizDefinition, { color: t.text }]}>
                  {q.correctDefinition}
                </Text>
              </>
            ) : q.cloze ? (
              <>
                <Text style={[typography.subhead, { color: t.textTertiary, textAlign: 'center', marginBottom: spacing.lg }]}>
                  {tr('quiz.clozePrompt')}
                </Text>
                {/* The example sentence is English, so it stays LTR in every locale. */}
                <Text style={[styles.clozeSentence, { color: t.text }]}>
                  {q.cloze.masked}
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.quizTerm, { color: t.text }]}>
                  {q.term.term}
                </Text>
                <View style={styles.termSpeak}>
                  <SpeakButton
                    text={q.term.term}
                    accessibilityLabel={tr('speech.playTerm', { term: q.term.term })}
                  />
                </View>

                <View style={[styles.quizDivider, { backgroundColor: t.border }]} />

                <Text style={[styles.quizDefinition, { color: t.textSecondary }]}>
                  {q.displayedDefinition}
                </Text>
              </>
            )}

          </View>
        </Animated.View>

        {choice && !showCorrection && !showSkipFeedback && (
          <View style={styles.clozeOptions}>
            {choice.options.map((option, index) => {
              const isPicked = selectedOption === index;
              const pickedColor = lastCorrect ? colors.success : colors.danger;
              return (
                <Pressable
                  key={option.id}
                  style={({ pressed }) => [
                    styles.clozeOption,
                    { backgroundColor: t.bgElevated, borderColor: t.border },
                    isPicked && { borderColor: pickedColor, backgroundColor: pickedColor + '15' },
                    pressed && !answered && { opacity: 0.7 },
                  ]}
                  onPress={() => handleChoiceAnswer(index)}
                  disabled={answered}
                  accessibilityRole="button"
                >
                  <Text style={[typography.headline, { color: !isPicked ? t.text : lastCorrect ? t.successText : t.dangerText, textAlign: 'center', writingDirection: 'ltr' }]}>
                    {option.term}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              style={({ pressed }) => [styles.clozeSkip, pressed && !answered && { opacity: 0.7 }]}
              onPress={handleSkip}
              disabled={answered}
              accessibilityRole="button"
            >
              <HelpCircle size={18} color={colors.warning} strokeWidth={2} />
              <Text style={[typography.subhead, { color: t.warningText, fontWeight: '600' }]}>{tr('quiz.skip')}</Text>
            </Pressable>
          </View>
        )}

        {showCorrection && (
          <Animated.View
            entering={FadeIn.duration(250)}
            style={[styles.correctionBox, { borderColor: colors.danger, backgroundColor: colors.dangerMuted }]}
          >
            <View style={[styles.correctionHeader, { flexDirection: rowDir }]}>
              <Text style={[typography.subhead, styles.correctionHeaderLabel, { color: t.dangerText }, textDirStyle]}>
                {q.listen || q.cloze ? tr('quiz.correctAnswerLabel') : tr('quiz.correctDefinitionLabel')}
              </Text>
              {renderBookmarkButton(q.term.id)}
            </View>
            {q.listen ? (
              <>
                <View style={[styles.answerRow, { flexDirection: rowDir }]}>
                  <Text style={[typography.headline, styles.answerText, { color: t.text }, wordDirStyle]}>
                    {q.term.term}
                  </Text>
                  <SpeakButton text={q.term.term} accessibilityLabel={tr('speech.playTerm', { term: q.term.term })} />
                </View>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs }, textDirStyle]}>
                  {q.correctDefinition}
                </Text>
              </>
            ) : q.cloze ? (
              <>
                <Text style={[typography.headline, { color: t.text, marginTop: spacing.xs }, wordDirStyle]}>
                  {q.cloze.answerForm}
                </Text>
                <View style={[styles.answerRow, { flexDirection: rowDir }]}>
                  <Text style={[typography.body, styles.answerText, { color: t.textSecondary, fontStyle: 'italic' }, wordDirStyle]}>
                    {q.term.translations.en.example}
                  </Text>
                  <SpeakButton text={q.term.translations.en.example} accessibilityLabel={tr('speech.playExample')} size={14} />
                </View>
              </>
            ) : (
              <Text style={[typography.body, { color: t.text, marginTop: spacing.xs }, textDirStyle]}>
                {q.correctDefinition}
              </Text>
            )}
            {!choice && q.sourceTerm && (
              isPremium ? (
                <Text style={[typography.footnote, { color: t.textTertiary, marginTop: spacing.sm }, textDirStyle]}>
                  {tr('quiz.definitionFrom', { term: q.sourceTerm.term })}
                </Text>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setShowPaywall(true)} style={[styles.unlockBox, { flexDirection: rowDir, backgroundColor: accent + '15', borderColor: accent + '40', marginTop: spacing.md }]}>
                  <Lock size={14} color={accent} strokeWidth={2} />
                  <Text style={[typography.subhead, { color: accent, fontWeight: '600' }, textDirStyle]}>
                    {tr('quiz.unlockSource')}
                  </Text>
                </Pressable>
              )
            )}
            <Animated.View style={[styles.gotItBtnWrap, gotItBtnStyle]}>
              <Pressable
                style={[styles.gotItBtn, { backgroundColor: colors.danger }]}
                onPressIn={() => { gotItBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                onPressOut={() => { gotItBtnScale.value = withSpring(1, PRESS_SPRING); }}
                onPress={handleGotIt}
                accessibilityRole="button"
              >
                <Text style={[typography.headline, { color: '#fff' }]}>{tr('quiz.gotIt')}</Text>
              </Pressable>
            </Animated.View>
          </Animated.View>
        )}

        {showSkipFeedback && (
          <Animated.View
            entering={FadeIn.duration(250)}
            style={[styles.correctionBox, { borderColor: accent, backgroundColor: accent + '10' }]}
          >
            <View style={[styles.correctionHeader, { flexDirection: rowDir }]}>
              <Text style={[typography.subhead, styles.correctionHeaderLabel, { color: skipHeaderColor }, textDirStyle]}>
                {skipHeaderText}
              </Text>
              {renderBookmarkButton(q.term.id)}
            </View>
            {q.listen ? (
              <>
                <View style={[styles.answerRow, { flexDirection: rowDir }]}>
                  <Text style={[typography.headline, styles.answerText, { color: t.text }, wordDirStyle]}>
                    {q.term.term}
                  </Text>
                  <SpeakButton text={q.term.term} accessibilityLabel={tr('speech.playTerm', { term: q.term.term })} />
                </View>
                <Text style={[typography.body, { color: t.text, marginTop: spacing.md }, textDirStyle]}>
                  {tr('quiz.skipRealDefinition')}
                </Text>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs, fontStyle: 'italic' }, textDirStyle]}>
                  {q.correctDefinition}
                </Text>
              </>
            ) : q.cloze ? (
              <>
                <Text style={[typography.headline, { color: t.text, marginTop: spacing.xs }, wordDirStyle]}>
                  {q.cloze.answerForm}
                </Text>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs, fontStyle: 'italic' }, wordDirStyle]}>
                  {q.term.translations.en.example}
                </Text>
                <Text style={[typography.body, { color: t.text, marginTop: spacing.md }, textDirStyle]}>
                  {tr('quiz.skipRealDefinition')}
                </Text>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs, fontStyle: 'italic' }, textDirStyle]}>
                  {q.correctDefinition}
                </Text>
              </>
            ) : q.isCorrect ? (
              <>
                <Text style={[typography.body, { color: t.text, marginTop: spacing.xs }, textDirStyle]}>
                  {tr('quiz.skipRealDefinition')}
                </Text>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs, fontStyle: 'italic' }, textDirStyle]}>
                  {q.correctDefinition}
                </Text>
              </>
            ) : (
              <>
                {q.sourceTerm && (
                  <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs }, textDirStyle]}>
                    {tr('quiz.skipBelongsTo', { term: q.sourceTerm.term })}
                  </Text>
                )}
                <Text style={[typography.body, { color: t.text, marginTop: spacing.md }, textDirStyle]}>
                  {tr('quiz.skipRealDefinition')}
                </Text>
                <Text style={[typography.body, { color: t.textSecondary, marginTop: spacing.xs, fontStyle: 'italic' }, textDirStyle]}>
                  {q.correctDefinition}
                </Text>
              </>
            )}
            <Animated.View style={[styles.gotItBtnWrap, gotItBtnStyle]}>
              <Pressable
                style={[styles.gotItBtn, { backgroundColor: accent }]}
                onPressIn={() => { gotItBtnScale.value = withSpring(0.95, PRESS_SPRING); }}
                onPressOut={() => { gotItBtnScale.value = withSpring(1, PRESS_SPRING); }}
                onPress={handleGotIt}
                accessibilityRole="button"
              >
                <Text style={[typography.headline, { color: '#fff' }]}>{tr('quiz.gotIt')}</Text>
              </Pressable>
            </Animated.View>
          </Animated.View>
        )}
      </ScrollView>

      {/* Answer feedback */}
      {answered && lastCorrect !== null && !showCorrection && (
        <Animated.View entering={FadeIn.duration(150)} style={[styles.feedbackRow, { flexDirection: rowDir }]}>
          <Text style={[typography.subhead, { color: lastCorrect ? t.successText : t.dangerText }, textDirStyle]}>
            {lastCorrect ? tr('quiz.correct') : tr('quiz.wrong')}
          </Text>
          {renderBookmarkButton(q.term.id)}
        </Animated.View>
      )}

      {/* Action buttons — hide when feedback is visible; cloze questions show their options in the scroll view */}
      {!choice && !showCorrection && !showSkipFeedback && (
        <View style={styles.actions}>
          <Animated.View style={falseBtnStyle}>
            <Pressable
              style={[styles.answerBtn, { borderColor: colors.danger + '40' }]}
              onPressIn={() => { falseBtnScale.value = withSpring(0.92, PRESS_SPRING); }}
              onPressOut={() => { falseBtnScale.value = withSpring(1, PRESS_SPRING); }}
              onPress={() => handleAnswer(false)}
              accessibilityRole="button"
              disabled={answered}
            >
              <X size={24} color={colors.danger} strokeWidth={2} />
              <Text style={[styles.answerLabel, { color: t.dangerText }]}>{tr('quiz.false')}</Text>
            </Pressable>
          </Animated.View>

          <Animated.View style={skipBtnStyle}>
            <Pressable
              style={[styles.skipBtn, { borderColor: colors.warning + '40' }]}
              onPressIn={() => { skipBtnScale.value = withSpring(0.92, PRESS_SPRING); }}
              onPressOut={() => { skipBtnScale.value = withSpring(1, PRESS_SPRING); }}
              onPress={handleSkip}
              accessibilityRole="button"
              disabled={answered}
            >
              <HelpCircle size={24} color={colors.warning} strokeWidth={2} />
              <Text style={[styles.answerLabel, { color: t.warningText }]}>{tr('quiz.skip')}</Text>
            </Pressable>
          </Animated.View>

          <Animated.View style={trueBtnStyle}>
            <Pressable
              style={[styles.answerBtn, { borderColor: colors.success + '40' }]}
              onPressIn={() => { trueBtnScale.value = withSpring(0.92, PRESS_SPRING); }}
              onPressOut={() => { trueBtnScale.value = withSpring(1, PRESS_SPRING); }}
              onPress={() => handleAnswer(true)}
              accessibilityRole="button"
              disabled={answered}
            >
              <Check size={24} color={colors.success} strokeWidth={2} />
              <Text style={[styles.answerLabel, { color: t.successText }]}>{tr('quiz.true')}</Text>
            </Pressable>
          </Animated.View>
        </View>
      )}

      {Platform.OS === 'web' && (
        <Text style={[styles.shortcutHint, { color: t.textTertiary }]}>
          {choice
            ? tr('shortcuts.quizChoiceHint', { max: choice.options.length })
            : tr('shortcuts.quizTrueFalseHint', { no: tr('quiz.false'), skip: tr('quiz.skip'), yes: tr('quiz.true') })}
        </Text>
      )}

      <PaywallModal visible={showPaywall} onDismiss={() => setShowPaywall(false)} variant="premium" source="quizHint" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, maxWidth: 800, alignSelf: 'center' as const, width: '100%' as any },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.xl,
    paddingBottom: spacing.md,
  },
  activeHeaderRight: {
    alignItems: 'center',
    gap: spacing.md,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  idleScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  emptyInner: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: spacing['4xl'],
  },
  scopePicker: {
    width: '100%',
    marginTop: spacing['2xl'],
    padding: spacing.xs,
    borderRadius: radius.lg,
    gap: spacing.xs,
  },
  scopeRow: {
    width: '100%',
    gap: spacing.xs,
  },
  scopeOption: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  scopeOptionLabel: {
    flex: 1,
    fontWeight: '600',
  },
  scopeCountBadge: {
    minWidth: 28,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeCountText: {
    fontWeight: '600',
  },
  startBtnWrap: {
    marginTop: spacing['3xl'],
    width: '100%',
  },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
  },
  startErrorText: {
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  modePicker: {
    width: '100%',
    marginTop: spacing['2xl'],
    padding: spacing.xs,
    borderRadius: radius.lg,
    gap: spacing.xs,
  },
  modeOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modeOptionDisabled: {
    opacity: 0.45,
  },
  modeNote: {
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  rateToggleWrap: {
    marginTop: spacing.lg,
    alignItems: 'center',
  },
  sizeSection: {
    width: '100%',
    marginTop: spacing.lg,
  },
  sizeLabel: {
    fontWeight: '600',
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  sizePicker: {
    width: '100%',
    padding: spacing.xs,
    borderRadius: radius.lg,
    gap: spacing.xs,
  },
  sizeOption: {
    flex: 1,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  listenPlay: {
    alignSelf: 'center',
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termSpeak: {
    alignItems: 'center',
    marginTop: -spacing.md,
    marginBottom: spacing.xl,
  },
  answerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  answerText: {
    flex: 1,
    writingDirection: 'ltr',
  },
  progressBar: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    marginTop: spacing.xl,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  quizCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing['2xl'],
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  glowOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.xl,
    borderWidth: 2.5,
  },
  quizTerm: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  quizDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: spacing.xl,
  },
  quizDefinition: {
    ...typography.body,
    lineHeight: 24,
    textAlign: 'center',
  },
  clozeSentence: {
    ...typography.body,
    fontSize: 20,
    lineHeight: 30,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  clozeOptions: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  clozeOption: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clozeSkip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  sourceHint: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 0.5,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  unlockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  correctionBox: {
    marginTop: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  gotItBtnWrap: {
    marginTop: spacing.lg,
  },
  gotItBtn: {
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackRow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing['3xl'],
    paddingVertical: spacing.xl,
    paddingBottom: spacing['2xl'],
  },
  answerBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 1.5,
  },
  skipBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 1.5,
  },
  shortcutHint: {
    ...typography.footnote,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  answerLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  resultsInner: {
    alignItems: 'center',
    paddingHorizontal: spacing['4xl'],
  },
  resultsScrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing['3xl'],
  },
  resultsWithListInner: {
    alignItems: 'center',
    width: '100%',
  },
  missedSection: {
    width: '100%',
    marginTop: spacing['2xl'],
    gap: spacing.sm,
  },
  missedSectionTitle: {
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  missedRow: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
  },
  missedRowMain: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  missedRowSpeak: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookmarkBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  correctionHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  correctionHeaderLabel: {
    flex: 1,
  },
  missedRowActions: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  scoreText: {
    fontSize: 64,
    fontWeight: '700',
    letterSpacing: -2,
    marginTop: spacing.xl,
  },
  xpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 20,
    marginTop: spacing.xl,
  },
  retryBtnWrap: {
    marginTop: spacing['2xl'],
    width: '100%',
  },
  secondaryRetryBtnWrap: {
    marginTop: spacing.md,
    width: '100%',
  },
});
