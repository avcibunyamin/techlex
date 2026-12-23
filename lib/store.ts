import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Term, UserProgress, Language, Pack, PackProgress, LeitnerBox, getTermLanguage } from '@/types';
import {
  createProgress,
  markKnown,
  markUnknown,
  isDueForReview,
  reviewNeededTerms,
  selectPackStudyTerms,
  pickQuizCycleTermIds,
} from './spaced-repetition';
import { pushPreferences, pullProgress, pushBatchSwipes } from './sync';
import { getSupabase, isSupabaseConfigured } from './supabase';
import { ThemeMode } from './useTheme';
import { BADGES, BadgeCheckStats, XP_PER_SWIPE, XP_PER_QUIZ, getLeague, getLevel } from '@/constants/badges';
import {
  getLocalDateString,
  resolveStreakAfterUndo,
  resolveStreakRefresh,
  streakAfterLoad,
  streakAfterStudy,
  type StreakSnapshot,
} from './date-utils';
import { PACKS, findPackById, packIdOfTerm } from '@/data/packs';
import { buildReviewQueue, DEFAULT_REVIEW_LIMIT, ReviewQueueResult } from './review-queue';
import { buildClozeQuestion, buildChoiceOptions, ClozeQuestion, ChoiceOptions } from './cloze-quiz';
import { normalizeSpeechRate, DEFAULT_SPEECH_RATE, SpeechRate } from './speech-logic';
import { DEFAULT_QUIZ_MODE, DEFAULT_QUIZ_SIZE, normalizeQuizMode, normalizeQuizSize, QuizMode, QuizSize } from './quiz-mode';
import { balancedTruthFlags, fisherYatesShuffle, pickDefinitionDonor } from './quiz-balance';
import { DEFAULT_DAILY_GOAL, effectiveTodayCount, resolvePersistedDailyGoal } from './daily-goal';
import { decrementDailyStat, incrementDailyStat } from './daily-activity';
import { normalizeBookmarkIds, toggleBookmarkIds } from './bookmarks';
import { resolveEnergyAfterConsume, resolveEnergyAfterRefund, resolveEnergyRefill } from './swipe-energy';
import { compareReviewTerms } from './review-order';
import { computeAllPacksProgress, computePackProgress } from './pack-progress';
import { sanitizePersisted } from './persisted-state';
import type { ShareSummaryInput } from './share-summary';

import cybersecurityTerms from '@/data/terms/cybersecurity.json';
import softwareDevTerms from '@/data/terms/software-dev.json';
import aiMlTerms from '@/data/terms/ai-ml.json';
import networkingTerms from '@/data/terms/networking.json';
import designUxTerms from '@/data/terms/design-ux.json';

const ALL_TERMS: Term[] = [
  ...cybersecurityTerms,
  ...softwareDevTerms,
  ...aiMlTerms,
  ...networkingTerms,
  ...designUxTerms,
] as Term[];

function filterWrittenPackTerms(rawTerms: Term[]): Term[] {
  return rawTerms.filter(
    (t) =>
      Boolean(
        t.translations?.tr?.definition?.trim() &&
          t.translations?.en?.definition?.trim()
      )
  );
}

const PACK_TERMS_MAP: Record<string, Term[]> = {};

const TERM_BY_ID_MAP: Map<string, Term> = new Map(
  ALL_TERMS.map((t): [string, Term] => [t.id, t])
);

const _packLoadPromises = new Map<string, Promise<boolean>>();

function packIdsForProgress(progress: Record<string, UserProgress>): string[] {
  const ids = new Set<string>();
  for (const termId of Object.keys(progress)) {
    const packId = packIdOfTerm(termId);
    if (packId) ids.add(packId);
  }
  return Array.from(ids);
}

type SubscriptionTier = 'free' | 'individual' | 'duo' | 'family';

function findLoadedTerm(termId: string): Term | undefined {
  const itTerm = TERM_BY_ID_MAP.get(termId);
  if (itTerm) return itTerm;
  const packId = packIdOfTerm(termId);
  return packId ? PACK_TERMS_MAP[packId]?.find(t => t.id === termId) : undefined;
}

export type { QuizMode, QuizSize };

/** Words picked on another screen (e.g. a filtered pack list) to quiz on. Not persisted. */
export interface QuizScope {
  ids: string[];
  label: string;
}

const QUIZ_SIZE = 10;
/** A scoped quiz may be shorter than QUIZ_SIZE, but needs at least this many seen words. */
export const MIN_SCOPED_QUIZ_SIZE = 4;

// Scoped quiz pool: loaded words the user has already seen (any box, so box-1 "struggling"
// words qualify). Unseen words are skipped because they have nothing to recall yet.
// Uses per-pack id sets instead of findLoadedTerm so a 1000-word scope stays linear
// (the quiz screen re-runs this in a store selector).
function scopedQuizIds(ids: string[], progress: Record<string, UserProgress>): string[] {
  const loadedByPack = new Map<string, Set<string>>();
  const isLoaded = (id: string): boolean => {
    if (TERM_BY_ID_MAP.has(id)) return true;
    const packId = packIdOfTerm(id);
    if (!packId) return false;
    let loaded = loadedByPack.get(packId);
    if (!loaded) {
      loaded = new Set((PACK_TERMS_MAP[packId] ?? []).map(t => t.id));
      loadedByPack.set(packId, loaded);
    }
    return loaded.has(id);
  };
  return Array.from(new Set(ids)).filter(id => progress[id] !== undefined && isLoaded(id));
}

export interface QuizQuestion {
  term: Term;
  displayedDefinition: string;
  isCorrect: boolean;
  sourceTerm?: Term;
  correctDefinition: string;
  /** Set only for cloze questions; otherwise the card is a true/false definition question. */
  cloze?: ClozeQuestion;
  /** Set only for listen questions: the term is spoken and one of these 4 terms is picked. */
  listen?: ChoiceOptions;
}

export interface SwipeQueueItem {
  id: string;
  termId: string;
  action: 'right' | 'left';
  timestamp: number;
  userId?: string;
}

export interface DailyStat {
  date: string;
  swipes: number;
  quizCorrect: number;
  newTerms: number;
}

export interface StudyDeck {
  terms: Term[];
  label: string;
}

interface AppState {
  terms: Term[];
  packs: Pack[];
  packsLoaded: number;
  activePackId: string | null;
  progress: Record<string, UserProgress>;
  selectedTags: string[];
  language: Language;
  streak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  dailyGoal: number;
  /** True once the user explicitly chooses a daily goal, allowing 10 to persist across restarts. */
  dailyGoalUserSet: boolean;
  todayCount: number;
  totalSwipes: number;
  xp: number;
  earnedBadges: string[];
  isLoaded: boolean;
  hasCompletedOnboarding: boolean;
  displayName: string;
  themeMode: ThemeMode;
  /** Local-only pronunciation speed; persisted in AsyncStorage, never synced. */
  speechRate: SpeechRate;
  /** Local-only last selected quiz mode; persisted in AsyncStorage, never synced. */
  lastQuizMode: QuizMode;
  /** Local-only preferred quiz question count; persisted in AsyncStorage, never synced. */
  quizSize: QuizSize;
  /** Local-only saved term IDs (newest first); persisted in AsyncStorage, never synced. */
  bookmarkedIds: string[];
  subscriptionTier: SubscriptionTier;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: number | null;
  energyLevel: number;
  lastEnergyRefill: number;
  swipeQueue: SwipeQueueItem[];
  serverTimeOffset: number;
  dailyStats: DailyStat[];
  reviewMode: boolean;
  quizSeenIds: Set<string>;
  quizScope: QuizScope | null;
  studyDeck: StudyDeck | null;
  isSyncConflict: boolean;
  isCheckingSync: boolean;
  isResettingPassword: boolean;
  needsCloudHydration: boolean;
  pendingCloudData: { progress: Record<string, UserProgress>; profile: any } | null;

  loadData: () => Promise<void>;
  saveData: () => Promise<void>;
  scheduleSave: () => void;
  flushSave: () => Promise<void>;
  setSelectedTags: (tags: string[]) => void;
  toggleTag: (tag: string) => void;
  setLanguage: (lang: Language) => void;
  setDailyGoal: (goal: number) => void;
  completeOnboarding: () => void;
  setDisplayName: (name: string) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setSpeechRate: (rate: SpeechRate) => void;
  setLastQuizMode: (mode: QuizMode) => void;
  setQuizSize: (size: QuizSize) => void;
  toggleBookmark: (termId: string) => void;
  swipeRight: (termId: string) => void;
  swipeLeft: (termId: string) => void;
  consumeEnergy: () => boolean;
  refundEnergy: () => void;
  refillEnergy: () => void;
  refreshStreak: () => void;
  flushSwipeQueue: () => Promise<void>;
  syncToCloud: (userId: string) => Promise<void>;
  loadFromCloud: (userId: string) => Promise<boolean>;
  getFilteredTerms: () => Term[];
  getTermsForReview: () => Term[];
  setActivePackId: (packId: string | null) => void;
  ensurePacks: (packIds: string[]) => Promise<boolean>;
  getTermById: (termId: string) => Term | undefined;
  getPackTerms: (packId: string) => Term[];
  getPackProgress: (packId: string) => PackProgress;
  getAllPacksProgress: () => Record<string, PackProgress>;
  getPackStudyTerms: (packId: string, includeAll?: boolean) => Term[];
  getPackReviewNeededTerms: (packId: string) => Term[];
  getDailyReviewQueue: (limit?: number) => ReviewQueueResult<Term>;
  getLevel: () => { level: number; currentXp: number; nextLevelXp: number };
  getLeague: () => { id: string; minXp: number; color: string };
  hasActivePremium: () => boolean;
  setCancelAtPeriodEnd: (cancel: boolean, periodEnd?: number) => void;
  checkAndAwardBadges: () => string[];
  undoSwipe: (termId: string, direction: 'right' | 'left', previousProgress: UserProgress | null, energySpent: boolean, previousStreak?: StreakSnapshot) => void;
  getReviewNeededTerms: () => Term[];
  getKnownTermCount: () => number;
  getShareSummaryInput: () => ShareSummaryInput;
  downgradeQuizTerm: (termId: string) => void;
  promoteQuizTerm: (termId: string) => void;
  generateQuiz: (mode?: QuizMode, scopeIds?: string[], size?: number) => QuizQuestion[];
  setQuizScope: (scope: QuizScope | null) => void;
  setStudyDeck: (deck: StudyDeck | null) => void;
  countScopedQuizReady: (ids: string[]) => number;
  submitQuizResults: (correctCount: number, totalCount: number) => void;
  recordDailyStat: (field: 'swipes' | 'quizCorrect' | 'newTerms', amount: number) => void;
  fetchServerTime: () => Promise<void>;
  getServerNow: () => number;
  setReviewMode: (on: boolean) => void;
  checkSyncConflict: (userId: string) => Promise<boolean>;
  resolveSyncConflict: (useCloud: boolean) => Promise<void>;
  dismissSyncConflict: () => void;
  hasLocalProgress: () => boolean;
  resetUserData: () => void;
}

const STORAGE_KEY = '@pratik_kelime_data';
export const MAX_ENERGY = 30;
const ENERGY_REFILL_MS = 5 * 60 * 1000;
const BATCH_FLUSH_SIZE = 10;

let _saveTimer: ReturnType<typeof setTimeout> | undefined;
let _saveInFlight: Promise<void> | null = null;
let _saveDirty = false;
let _flushPromise: Promise<void> | null = null;

function getTodayString(): string {
  return getLocalDateString();
}

function createSwipeEventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export const useAppStore = create<AppState>((set, get) => ({
  terms: ALL_TERMS,
  packs: PACKS,
  packsLoaded: 0,
  activePackId: 'ngsl-1',
  progress: {},
  selectedTags: [],
  language: 'tr',
  streak: 0,
  longestStreak: 0,
  lastActiveDate: null,
  dailyGoal: DEFAULT_DAILY_GOAL,
  dailyGoalUserSet: false,
  todayCount: 0,
  totalSwipes: 0,
  xp: 0,
  earnedBadges: [],
  isLoaded: false,
  hasCompletedOnboarding: false,
  displayName: '',
  themeMode: 'system',
  speechRate: DEFAULT_SPEECH_RATE,
  lastQuizMode: DEFAULT_QUIZ_MODE,
  quizSize: DEFAULT_QUIZ_SIZE,
  bookmarkedIds: [],
  subscriptionTier: 'free',
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
  energyLevel: MAX_ENERGY,
  lastEnergyRefill: Date.now(),
  swipeQueue: [],
  serverTimeOffset: 0,
  dailyStats: [],
  reviewMode: false,
  quizSeenIds: new Set<string>(),
  quizScope: null,
  studyDeck: null,
  isSyncConflict: false,
  isCheckingSync: false,
  isResettingPassword: false,
  needsCloudHydration: false,
  pendingCloudData: null,

  setReviewMode: (on: boolean) => set({ reviewMode: on }),

  scheduleSave: () => {
    if (_saveTimer !== undefined) {
      clearTimeout(_saveTimer);
    }
    _saveTimer = setTimeout(() => {
      _saveTimer = undefined;
      void useAppStore.getState().saveData();
    }, 500);
  },

  flushSave: () => {
    if (_saveTimer === undefined) {
      return Promise.resolve();
    }
    return get().saveData();
  },

  loadData: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = sanitizePersisted(JSON.parse(raw));
        if (!data) {
          set({ isLoaded: true });
          return;
        }
        const today = getTodayString();
        let streak = data.streak;
        const todayCount = effectiveTodayCount(data.todayCount, data.lastActiveDate, today);

        if (data.lastActiveDate) {
          streak = streakAfterLoad(streak, data.lastActiveDate, today);
        }

        const now = Date.now();
        let energy = data.energyLevel ?? MAX_ENERGY;
        const lastRefill = data.lastEnergyRefill ?? now;
        const tier = (data.subscriptionTier ?? 'free') as SubscriptionTier;
        let newLastRefill = lastRefill;
        if (tier === 'free') {
          const refilled = resolveEnergyRefill(energy, lastRefill, now, MAX_ENERGY, ENERGY_REFILL_MS);
          if (refilled) {
            energy = refilled.energy;
            newLastRefill = refilled.lastRefill;
          }
        } else {
          energy = 999;
        }

        const progress = data.progress;

        const newLongest = Math.max(data.longestStreak, streak);
        const dailyGoalUserSet = data.dailyGoalUserSet;
        set({
          progress,
          activePackId:
            data.activePackId && findPackById(data.activePackId)
              ? data.activePackId
              : 'ngsl-1',
          selectedTags: data.selectedTags,
          language: data.language,
          streak,
          longestStreak: newLongest,
          lastActiveDate: data.lastActiveDate,
          dailyGoal: resolvePersistedDailyGoal(data.dailyGoal, dailyGoalUserSet),
          dailyGoalUserSet,
          todayCount,
          totalSwipes: data.totalSwipes,
          xp: data.xp,
          earnedBadges: data.earnedBadges,
          isLoaded: true,
          hasCompletedOnboarding: data.hasCompletedOnboarding,
          displayName: data.displayName,
          needsCloudHydration: data.needsCloudHydration,
          themeMode: data.themeMode,
          speechRate: normalizeSpeechRate(data.speechRate),
          lastQuizMode: normalizeQuizMode(data.lastQuizMode),
          quizSize: normalizeQuizSize(data.quizSize),
          bookmarkedIds: normalizeBookmarkIds(data.bookmarkedIds),
          subscriptionTier: tier,
          cancelAtPeriodEnd: (data.cancelAtPeriodEnd || false) as boolean,
          currentPeriodEnd: (data.currentPeriodEnd || null) as number | null,
          energyLevel: energy,
          lastEnergyRefill: newLastRefill,
          swipeQueue: data.swipeQueue.map((item): SwipeQueueItem => ({
            ...item,
            id: item.id || createSwipeEventId(),
          })),
          dailyStats: data.dailyStats,
        });
        if (data.lastActiveDate !== today) {
          get().saveData();
        }
        const packIds = packIdsForProgress(progress);
        if (packIds.length > 0) {
          await get().ensurePacks(packIds);
        }
      } else {
        set({ isLoaded: true });
      }
    } catch {
      set({ isLoaded: true });
    }
  },

  saveData: () => {
    if (_saveTimer !== undefined) {
      clearTimeout(_saveTimer);
      _saveTimer = undefined;
    }
    _saveDirty = true;
    if (!_saveInFlight) {
      const run = (async () => {
        try {
          while (_saveDirty) {
            _saveDirty = false;
            const s = get();
            try {
              await AsyncStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                  progress: s.progress,
                  activePackId: s.activePackId,
                  selectedTags: s.selectedTags,
                  language: s.language,
                  streak: s.streak,
                  longestStreak: s.longestStreak,
                  lastActiveDate: s.lastActiveDate,
                  dailyGoal: s.dailyGoal,
                  dailyGoalUserSet: s.dailyGoalUserSet,
                  todayCount: s.todayCount,
                  totalSwipes: s.totalSwipes,
                  xp: s.xp,
                  earnedBadges: s.earnedBadges,
                  hasCompletedOnboarding: s.hasCompletedOnboarding,
                  displayName: s.displayName,
                  needsCloudHydration: s.needsCloudHydration,
                  themeMode: s.themeMode,
                  speechRate: s.speechRate,
                  lastQuizMode: s.lastQuizMode,
                  quizSize: s.quizSize,
                  bookmarkedIds: s.bookmarkedIds,
                  subscriptionTier: s.subscriptionTier,
                  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
                  currentPeriodEnd: s.currentPeriodEnd,
                  energyLevel: s.energyLevel,
                  lastEnergyRefill: s.lastEnergyRefill,
                  swipeQueue: s.swipeQueue,
                  dailyStats: s.dailyStats,
                })
              );
            } catch {}
          }
        } finally {
          _saveInFlight = null;
        }
      })();
      _saveInFlight = run;
      return run;
    }
    return _saveInFlight;
  },

  setSelectedTags: (tags) => {
    set({ selectedTags: tags });
    get().saveData();
  },

  toggleTag: (tag) => {
    const { selectedTags } = get();
    const newTags = selectedTags.includes(tag)
      ? selectedTags.filter((t) => t !== tag)
      : [...selectedTags, tag];
    set({ selectedTags: newTags });
    get().saveData();
  },

  setLanguage: (lang) => {
    set({ language: lang });
    import('@/lib/i18n').then(mod => mod.default.changeLanguage(lang));
    get().saveData();
  },

  setDailyGoal: (goal) => {
    set({ dailyGoal: goal, dailyGoalUserSet: true });
    get().saveData();
  },

  completeOnboarding: () => {
    set({ hasCompletedOnboarding: true });
    get().saveData();
  },

  setDisplayName: (name) => {
    set({ displayName: name });
    get().saveData();
  },

  setThemeMode: (mode) => {
    set({ themeMode: mode });
    get().saveData();
  },

  setSpeechRate: (rate) => {
    set({ speechRate: rate });
    get().saveData();
  },

  setLastQuizMode: (mode) => {
    set({ lastQuizMode: normalizeQuizMode(mode) });
    get().saveData();
  },

  setQuizSize: (size) => {
    set({ quizSize: normalizeQuizSize(size) });
    get().saveData();
  },

  toggleBookmark: (termId) => {
    const { bookmarkedIds } = get();
    set({ bookmarkedIds: toggleBookmarkIds(bookmarkedIds, termId) });
    get().saveData();
  },

  swipeRight: (termId) => {
    const { progress, swipeQueue } = get();
    const isNew = !progress[termId];
    const existing = progress[termId] || createProgress(termId);
    const updated = markKnown(existing);
    const today = getTodayString();
    const state = get();
    const baseTodayCount = effectiveTodayCount(state.todayCount, state.lastActiveDate, today);
    const newStreak = streakAfterStudy(state.streak, state.lastActiveDate, today);
    const newLongest = Math.max(state.longestStreak, newStreak);

    const newQueue = [...swipeQueue, { id: createSwipeEventId(), termId, action: 'right' as const, timestamp: Date.now() }];

    set({
      progress: { ...progress, [termId]: updated },
      todayCount: baseTodayCount + 1,
      totalSwipes: state.totalSwipes + 1,
      xp: state.xp + XP_PER_SWIPE,
      streak: newStreak,
      longestStreak: newLongest,
      lastActiveDate: today,
      swipeQueue: newQueue,
    });
    get().scheduleSave();
    get().checkAndAwardBadges();
    get().recordDailyStat('swipes', 1);
    if (isNew) get().recordDailyStat('newTerms', 1);

    if (newQueue.length >= BATCH_FLUSH_SIZE) {
      get().flushSwipeQueue();
    }
  },

  swipeLeft: (termId) => {
    const { progress, swipeQueue } = get();
    const isNew = !progress[termId];
    const existing = progress[termId] || createProgress(termId);
    const updated = markUnknown(existing);
    const today = getTodayString();
    const state = get();
    const baseTodayCount = effectiveTodayCount(state.todayCount, state.lastActiveDate, today);
    const newStreak = streakAfterStudy(state.streak, state.lastActiveDate, today);
    const newLongest = Math.max(state.longestStreak, newStreak);

    const newQueue = [...swipeQueue, { id: createSwipeEventId(), termId, action: 'left' as const, timestamp: Date.now() }];

    set({
      progress: { ...progress, [termId]: updated },
      todayCount: baseTodayCount + 1,
      totalSwipes: state.totalSwipes + 1,
      xp: state.xp + XP_PER_SWIPE,
      streak: newStreak,
      longestStreak: newLongest,
      lastActiveDate: today,
      swipeQueue: newQueue,
    });
    get().scheduleSave();
    get().checkAndAwardBadges();
    get().recordDailyStat('swipes', 1);
    if (isNew) get().recordDailyStat('newTerms', 1);

    if (newQueue.length >= BATCH_FLUSH_SIZE) {
      get().flushSwipeQueue();
    }
  },

  consumeEnergy: () => {
    // Energy also comes back while a deck stays open: count it before refusing a card.
    get().refillEnergy();
    const s = get();
    if (get().hasActivePremium()) return true;
    const next = resolveEnergyAfterConsume(
      s.energyLevel,
      s.lastEnergyRefill,
      get().getServerNow(),
      MAX_ENERGY
    );
    if (!next) return false;
    set(
      next.lastRefill !== s.lastEnergyRefill
        ? { energyLevel: next.energy, lastEnergyRefill: next.lastRefill }
        : { energyLevel: next.energy }
    );
    get().scheduleSave();
    return true;
  },

  refundEnergy: () => {
    const s = get();
    const nextEnergy = resolveEnergyAfterRefund(s.energyLevel, MAX_ENERGY, {
      energySpent: true,
      isPremium: get().hasActivePremium(),
    });
    if (nextEnergy === s.energyLevel) return;
    set({ energyLevel: nextEnergy });
    get().scheduleSave();
  },

  refillEnergy: () => {
    const s = get();
    if (get().hasActivePremium()) {
      if (s.energyLevel !== 999) {
        set({ energyLevel: 999 });
      }
      return;
    }
    const refilled = resolveEnergyRefill(
      s.energyLevel,
      s.lastEnergyRefill,
      get().getServerNow(),
      MAX_ENERGY,
      ENERGY_REFILL_MS
    );
    if (!refilled) return;
    set({
      energyLevel: refilled.energy,
      lastEnergyRefill: refilled.lastRefill,
    });
    get().saveData();
  },

  refreshStreak: () => {
    const s = get();
    const nextStreak = resolveStreakRefresh(s.streak, s.lastActiveDate, getTodayString());
    if (nextStreak === null) return;
    set({ streak: nextStreak });
    get().scheduleSave();
  },

  flushSwipeQueue: async () => {
    if (_flushPromise) return _flushPromise;
    if (get().swipeQueue.length === 0) return;

    _flushPromise = (async () => {
      const queue = [...get().swipeQueue];
      set({ swipeQueue: get().swipeQueue.slice(queue.length) });

      try {
        const result = await pushBatchSwipes(queue);
        const unsent = queue.slice(result.sentCount);
        if (unsent.length > 0) {
          set(s => ({ swipeQueue: [...unsent, ...s.swipeQueue] }));
        }
        if (result.energy !== undefined && result.error !== 'user_changed') {
          set({ energyLevel: result.energy });
        }
      } catch {
        set(s => ({ swipeQueue: [...queue, ...s.swipeQueue] }));
      } finally {
        await get().saveData();
      }
    })();

    try {
      await _flushPromise;
    } finally {
      _flushPromise = null;
    }
  },

  syncToCloud: async (userId) => {
    const s = get();
    try {
      await pushPreferences({
        dailyGoal: s.dailyGoal,
        selectedTags: s.selectedTags,
        language: s.language,
        hasCompletedOnboarding: s.hasCompletedOnboarding,
      });
    } catch {}
    await get().flushSwipeQueue();
  },

  loadFromCloud: async (userId) => {
    try {
      const { progress, profile } = await pullProgress(userId);
      if (profile) {
        const today = getTodayString();
        let streak = profile.streak;
        let todayCount = profile.todayCount;
        if (profile.lastActiveDate) {
          streak = streakAfterLoad(streak, profile.lastActiveDate, today);
          if (profile.lastActiveDate !== today) todayCount = 0;
        }
        const local = get();
        const nextProgress = Object.keys(progress).length > 0 ? progress : local.progress;
        set({
          progress: nextProgress,
          selectedTags: profile.selectedTags.length > 0 ? profile.selectedTags : local.selectedTags,
          language: profile.language as Language,
          streak,
          longestStreak: profile.longestStreak,
          lastActiveDate: profile.lastActiveDate,
          dailyGoal: resolvePersistedDailyGoal(profile.dailyGoal, local.dailyGoalUserSet),
          todayCount,
          totalSwipes: profile.totalSwipes,
          xp: profile.xp,
          subscriptionTier: profile.subscriptionTier,
          cancelAtPeriodEnd: profile.cancelAtPeriodEnd,
          currentPeriodEnd: profile.currentPeriodEnd,
          energyLevel: profile.energyLevel,
          lastEnergyRefill: profile.lastEnergyRefill,
          hasCompletedOnboarding: profile.hasCompletedOnboarding || local.hasCompletedOnboarding,
        });
        await get().saveData();
        const packIds = packIdsForProgress(nextProgress);
        if (packIds.length > 0) {
          await get().ensurePacks(packIds);
        }
      }
      return true;
    } catch {
      return false;
    }
  },

  getFilteredTerms: () => {
    const { terms, selectedTags } = get();
    if (selectedTags.length === 0) return terms;
    return terms.filter((term) =>
      selectedTags.some((tag) => term.tags.includes(tag))
    );
  },

  getTermsForReview: () => {
    const { progress } = get();
    const filteredTerms = get().getFilteredTerms();
    const now = Date.now();
    const due = filteredTerms.filter((term) => {
      const p = progress[term.id];
      if (!p) return true;
      return now >= p.nextReview;
    });
    due.sort((a, b) => compareReviewTerms(progress[a.id], progress[b.id]));
    return due;
  },

  setActivePackId: (packId) => {
    set({ activePackId: packId });
    get().scheduleSave();
  },

  ensurePacks: async (packIds) => {
    const uniqueIds = Array.from(new Set(packIds));
    if (uniqueIds.length === 0) return true;

    const results = await Promise.all(
      uniqueIds.map((packId) => {
        if (Object.prototype.hasOwnProperty.call(PACK_TERMS_MAP, packId)) {
          return Promise.resolve(true);
        }
        const existing = _packLoadPromises.get(packId);
        if (existing) {
          return existing;
        }
        const pack = findPackById(packId);
        if (!pack || !pack.load) {
          return Promise.resolve(true);
        }
        const loader = pack.load;
        const promise = Promise.resolve()
          .then(() => loader())
          .then((mod) => {
            const raw =
              mod && typeof mod === 'object' && 'default' in mod
                ? (mod as { default: unknown }).default
                : mod;
            if (!Array.isArray(raw)) {
              throw new Error(`Invalid pack data for ${packId}`);
            }
            const filtered = filterWrittenPackTerms(raw as Term[]);
            PACK_TERMS_MAP[packId] = filtered;
            for (const term of filtered) {
              TERM_BY_ID_MAP.set(term.id, term);
            }
            set((s) => ({ packsLoaded: s.packsLoaded + 1 }));
            return true;
          })
          .catch((err) => {
            _packLoadPromises.delete(packId);
            console.warn(`Failed to load pack ${packId}:`, err);
            return false;
          });
        _packLoadPromises.set(packId, promise);
        return promise;
      })
    );

    return results.every(Boolean);
  },

  getTermById: (termId) => {
    return TERM_BY_ID_MAP.get(termId);
  },

  getPackTerms: (packId) => {
    return PACK_TERMS_MAP[packId] ?? [];
  },

  getPackProgress: (packId) => {
    const { progress } = get();
    const pack = findPackById(packId);
    const packTerms = PACK_TERMS_MAP[packId];
    const total = pack ? pack.size : (packTerms ? packTerms.length : 0);
    return computePackProgress(packId, total, packTerms, progress, packIdOfTerm);
  },

  getAllPacksProgress: () => {
    const { packs, progress } = get();
    return computeAllPacksProgress(packs, PACK_TERMS_MAP, progress, packIdOfTerm);
  },

  getPackStudyTerms: (packId, includeAll = false) => {
    const { progress } = get();
    const packTerms = PACK_TERMS_MAP[packId] ?? [];
    return selectPackStudyTerms(packTerms, progress, includeAll);
  },

  getPackReviewNeededTerms: (packId) => {
    const { progress } = get();
    const packTerms = PACK_TERMS_MAP[packId] ?? [];
    return packTerms.filter((t) => {
      const p = progress[t.id];
      return Boolean(p && p.box === 1 && p.timesSeen > 0);
    });
  },

  // Due cards across IT terms and every loaded pack. Uses the device clock like
  // isDueForReview so the count matches the per-pack "due" numbers.
  getDailyReviewQueue: (limit = DEFAULT_REVIEW_LIMIT) => {
    const { progress, terms } = get();
    return buildReviewQueue([terms, ...Object.values(PACK_TERMS_MAP)], progress, Date.now(), limit);
  },

  getReviewNeededTerms: () => {
    const { progress, terms } = get();
    return reviewNeededTerms([terms, ...Object.values(PACK_TERMS_MAP)], progress);
  },

  getLevel: () => {
    return getLevel(get().xp);
  },

  getLeague: () => {
    return getLeague(get().xp);
  },

  checkAndAwardBadges: () => {
    const s = get();
    const tagCounts: Record<string, number> = {};
    for (const [termId, prog] of Object.entries(s.progress)) {
      const term = TERM_BY_ID_MAP.get(termId);
      if (term) {
        for (const tag of term.tags) {
          tagCounts[tag] = (tagCounts[tag] || 0) + prog.timesSeen;
        }
      }
    }

    const stats: BadgeCheckStats = {
      totalSwipes: s.totalSwipes,
      streak: s.streak,
      longestStreak: s.longestStreak,
      xp: s.xp,
      tagCounts,
      studyHour: new Date().getHours(),
    };

    const newBadges: string[] = [];
    for (const badge of BADGES) {
      if (!s.earnedBadges.includes(badge.id) && badge.condition(stats)) {
        newBadges.push(badge.id);
      }
    }

    if (newBadges.length > 0) {
      const xpBonus = newBadges.reduce((sum, id) => {
        const b = BADGES.find(b => b.id === id);
        return sum + (b?.xpReward ?? 0);
      }, 0);
      set({
        earnedBadges: [...s.earnedBadges, ...newBadges],
        xp: s.xp + xpBonus,
      });
      get().scheduleSave();
    }

    return newBadges;
  },

  hasActivePremium: () => {
    const s = get();
    if (s.subscriptionTier === 'free') return false;
    if (!s.cancelAtPeriodEnd) return true;
    if (s.currentPeriodEnd && s.currentPeriodEnd > Date.now()) return true;
    return false;
  },

  setCancelAtPeriodEnd: (cancel, periodEnd) => {
    set({
      cancelAtPeriodEnd: cancel,
      ...(periodEnd !== undefined ? { currentPeriodEnd: periodEnd } : {}),
    });
    get().saveData();
  },

  undoSwipe: (termId, direction, previousProgress, energySpent, previousStreak) => {
    const s = get();
    const newProgress = { ...s.progress };
    if (previousProgress) {
      newProgress[termId] = previousProgress;
    } else {
      delete newProgress[termId];
    }

    const today = getTodayString();
    // The swipe may be from before midnight: take it back from the day it was counted on.
    const swipeDay = getLocalDateString(s.progress[termId]?.lastSeen);
    const isToday = swipeDay === today;
    const newEnergy = resolveEnergyAfterRefund(s.energyLevel, MAX_ENERGY, {
      energySpent,
      isPremium: get().hasActivePremium(),
    });
    const nextTodayCount = Math.max(0, effectiveTodayCount(s.todayCount, s.lastActiveDate, today) - (isToday ? 1 : 0));
    const nextStreakState = resolveStreakAfterUndo(
      { streak: s.streak, longestStreak: s.longestStreak, lastActiveDate: s.lastActiveDate },
      isToday ? previousStreak : undefined,
      today,
      nextTodayCount,
    );

    let nextDailyStats = decrementDailyStat(s.dailyStats, swipeDay, 'swipes', 1);
    if (!previousProgress) {
      nextDailyStats = decrementDailyStat(nextDailyStats, swipeDay, 'newTerms', 1);
    }

    set({
      progress: newProgress,
      todayCount: nextTodayCount,
      totalSwipes: Math.max(0, s.totalSwipes - 1),
      xp: Math.max(0, s.xp - XP_PER_SWIPE),
      streak: nextStreakState.streak,
      longestStreak: nextStreakState.longestStreak,
      lastActiveDate: nextStreakState.lastActiveDate,
      energyLevel: newEnergy,
      dailyStats: nextDailyStats,
      swipeQueue: s.swipeQueue.length > 0 && s.swipeQueue[s.swipeQueue.length - 1].termId === termId
        ? s.swipeQueue.slice(0, -1)
        : s.swipeQueue,
    });
    get().scheduleSave();
  },

  getKnownTermCount: () => {
    const { progress } = get();
    return Object.values(progress).filter(p => p.box >= 2).length;
  },

  // "Learned" uses the pack rule (box >= 3) across IT terms and every pack word.
  getShareSummaryInput: () => {
    const { progress, language, streak, lastActiveDate, xp, earnedBadges, packs } = get();
    const titleLang = getTermLanguage(language);
    const packsProgress = get().getAllPacksProgress();
    return {
      language,
      learnedCount: Object.values(progress).filter(p => p.box >= 3).length,
      streak,
      lastActiveDate,
      today: getTodayString(),
      xp,
      badgeCount: earnedBadges.length,
      packs: packs.map(pack => ({
        id: pack.id,
        title: pack.title[titleLang],
        learned: packsProgress[pack.id]?.learned ?? 0,
        total: packsProgress[pack.id]?.total ?? pack.size,
      })),
    };
  },

  downgradeQuizTerm: (termId: string) => {
    const { progress } = get();
    const existing = progress[termId];
    if (!existing) return;
    const updated = markUnknown(existing);
    set({ progress: { ...progress, [termId]: updated } });
    get().scheduleSave();
  },

  promoteQuizTerm: (termId: string) => {
    const { progress } = get();
    const existing = progress[termId];
    if (!existing || !isDueForReview(existing)) return;
    const updated = markKnown(existing);
    set({ progress: { ...progress, [termId]: updated } });
    get().scheduleSave();
  },

  setQuizScope: (scope) => {
    set({ quizScope: scope && scope.ids.length > 0 ? scope : null });
  },

  setStudyDeck: (deck) => {
    set({ studyDeck: deck && deck.terms.length > 0 ? deck : null });
  },

  countScopedQuizReady: (ids) => {
    return scopedQuizIds(ids, get().progress).length;
  },

  generateQuiz: (mode = 'definition', scopeIds, size) => {
    const { progress, terms, language, quizSeenIds, quizSize } = get();
    const tl = language === 'tr' ? 'tr' : 'en';

    // Unscoped: IT terms plus terms of packs already loaded into memory, box 2+.
    const knownIds = scopeIds
      ? scopedQuizIds(scopeIds, progress)
      : Object.keys(progress).filter(
          id => progress[id].box >= 2 && findLoadedTerm(id) !== undefined
        );
    if (knownIds.length < (scopeIds ? MIN_SCOPED_QUIZ_SIZE : QUIZ_SIZE)) return [];

    const requestedSize = size === undefined ? quizSize : Math.floor(size);
    if (!Number.isFinite(requestedSize) || requestedSize <= 0) return [];
    const targetSize = Math.min(requestedSize, knownIds.length);

    const { pickedIds, nextSeenIds } = pickQuizCycleTermIds(
      knownIds,
      quizSeenIds,
      progress,
      targetSize,
      Date.now(),
      Math.random
    );
    const selectedTerms = pickedIds
      .map(id => findLoadedTerm(id))
      .filter((t): t is Term => Boolean(t));

    set({ quizSeenIds: nextSeenIds });

    const allTermsPool = [...terms, ...Object.values(PACK_TERMS_MAP).flat()];
    const baseSeed = Math.floor(Math.random() * 0x7fffffff);
    const questions: QuizQuestion[] = [];
    const definitionTerms: Term[] = [];

    selectedTerms.forEach((term, index) => {
      const correctDef = term.translations[tl].definition;

      if (mode === 'cloze' || mode === 'listen') {
        // Distractors come from the term's own pack; IT terms share the IT term list as their pack.
        const packId = packIdOfTerm(term.id);
        const packTerms = (packId && PACK_TERMS_MAP[packId]) || terms;
        const base = { term, displayedDefinition: correctDef, isCorrect: true, correctDefinition: correctDef };
        // No match in the example (or too few distractors): fall back to the definition question below.
        if (mode === 'cloze') {
          const cloze = buildClozeQuestion(term, packTerms, baseSeed + index);
          if (cloze) {
            questions.push({ ...base, cloze });
            return;
          }
        } else {
          const listen = buildChoiceOptions(term, packTerms, baseSeed + index);
          if (listen) {
            questions.push({ ...base, listen });
            return;
          }
        }
      }

      definitionTerms.push(term);
    });

    const truthFlags = balancedTruthFlags(definitionTerms.length, Math.random);
    definitionTerms.forEach((term, index) => {
      const correctDef = term.translations[tl].definition;
      if (truthFlags[index]) {
        questions.push({
          term,
          displayedDefinition: correctDef,
          isCorrect: true,
          correctDefinition: correctDef,
        });
        return;
      }

      const donor = pickDefinitionDonor(term, allTermsPool, tl, Math.random);
      if (!donor) {
        questions.push({
          term,
          displayedDefinition: correctDef,
          isCorrect: true,
          correctDefinition: correctDef,
        });
        return;
      }

      questions.push({
        term,
        displayedDefinition: donor.translations[tl].definition,
        isCorrect: false,
        sourceTerm: donor,
        correctDefinition: correctDef,
      });
    });

    return fisherYatesShuffle(questions, Math.random);
  },

  submitQuizResults: (correctCount, totalCount) => {
    const today = getTodayString();
    const s = get();
    const baseTodayCount = effectiveTodayCount(s.todayCount, s.lastActiveDate, today);
    const newStreak = streakAfterStudy(s.streak, s.lastActiveDate, today);
    const newLongest = Math.max(s.longestStreak, newStreak);

    set({
      xp: s.xp + correctCount * XP_PER_QUIZ,
      todayCount: baseTodayCount + correctCount,
      totalSwipes: s.totalSwipes + totalCount,
      streak: newStreak,
      longestStreak: newLongest,
      lastActiveDate: today,
    });
    get().scheduleSave();
    get().checkAndAwardBadges();
    if (correctCount > 0) get().recordDailyStat('quizCorrect', correctCount);
  },

  recordDailyStat: (field, amount) => {
    const today = getTodayString();
    const cutoff = incrementDailyStat(get().dailyStats, today, field, amount);
    set({ dailyStats: cutoff });
    get().scheduleSave();
  },

  fetchServerTime: async () => {
    if (!isSupabaseConfigured) return;
    try {
      const before = Date.now();
      const { data } = await getSupabase().rpc('get_server_time');
      const after = Date.now();
      if (data) {
        const serverMs = new Date(data).getTime();
        const localMs = (before + after) / 2;
        set({ serverTimeOffset: serverMs - localMs });
      }
    } catch {}
  },

  getServerNow: () => {
    return Date.now() + get().serverTimeOffset;
  },

  hasLocalProgress: () => {
    const { progress, totalSwipes, streak } = get();
    return Object.keys(progress).length > 0 || totalSwipes > 0 || streak > 0;
  },

  resetUserData: () => {
    set({
      progress: {},
      activePackId: 'ngsl-1',
      selectedTags: [],
      displayName: '',
      totalSwipes: 0,
      streak: 0,
      xp: 0,
      energyLevel: 30,
      lastEnergyRefill: 0,
      swipeQueue: [],
      dailyStats: [],
      reviewMode: false,
      quizSeenIds: new Set<string>(),
      quizScope: null,
      studyDeck: null,
      isSyncConflict: false,
      isCheckingSync: false,
      isResettingPassword: false,
      needsCloudHydration: true,
      pendingCloudData: null,
      todayCount: 0,
      longestStreak: 0,
      lastActiveDate: null,
      earnedBadges: [],
      bookmarkedIds: [],
      subscriptionTier: 'free' as SubscriptionTier,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      hasCompletedOnboarding: false,
    });
    void get().saveData();
  },

  checkSyncConflict: async (userId: string) => {
    if (!isSupabaseConfigured) { set({ isCheckingSync: false }); return false; }

    set({ isCheckingSync: true });

    const localHasData = get().hasLocalProgress();
    if (!localHasData) { set({ isCheckingSync: false }); return false; }

    try {
      const cloudData = await pullProgress(userId);
      if (!cloudData.profile) { set({ isCheckingSync: false }); return false; }

      const cloudHasProgress = Object.keys(cloudData.progress).length > 0
        || (cloudData.profile.totalSwipes ?? 0) > 0
        || (cloudData.profile.streak ?? 0) > 0;

      if (!cloudHasProgress) { set({ isCheckingSync: false }); return false; }

      const localTotal = get().totalSwipes;
      const cloudTotal = cloudData.profile.totalSwipes ?? 0;
      if (localTotal === cloudTotal && Object.keys(get().progress).length === Object.keys(cloudData.progress).length) {
        set({ isCheckingSync: false });
        return false;
      }

      set({ isSyncConflict: true, isCheckingSync: false, pendingCloudData: cloudData });
      return true;
    } catch {
      set({ isCheckingSync: false });
      return false;
    }
  },

  resolveSyncConflict: async (useCloud: boolean) => {
    const { pendingCloudData } = get();
    if (useCloud && pendingCloudData?.profile) {
      const profile = pendingCloudData.profile;
      const today = getTodayString();
      let streak = profile.streak;
      let todayCount = profile.todayCount;
      if (profile.lastActiveDate) {
        streak = streakAfterLoad(streak, profile.lastActiveDate, today);
        if (profile.lastActiveDate !== today) todayCount = 0;
      }

      set({
        progress: pendingCloudData.progress,
        selectedTags: profile.selectedTags?.length > 0 ? profile.selectedTags : get().selectedTags,
        language: profile.language as Language,
        streak,
        longestStreak: profile.longestStreak ?? 0,
        lastActiveDate: profile.lastActiveDate ?? null,
        dailyGoal: resolvePersistedDailyGoal(profile.dailyGoal, get().dailyGoalUserSet),
        todayCount,
        totalSwipes: profile.totalSwipes ?? 0,
        xp: profile.xp ?? 0,
        subscriptionTier: profile.subscriptionTier ?? 'free',
        cancelAtPeriodEnd: profile.cancelAtPeriodEnd ?? false,
        currentPeriodEnd: profile.currentPeriodEnd ?? null,
        energyLevel: profile.energyLevel ?? MAX_ENERGY,
        lastEnergyRefill: profile.lastEnergyRefill ?? Date.now(),
        hasCompletedOnboarding: profile.hasCompletedOnboarding || get().hasCompletedOnboarding,
        isSyncConflict: false,
        isCheckingSync: false,
        pendingCloudData: null,
      });
      await get().saveData();
      const packIds = packIdsForProgress(pendingCloudData.progress);
      if (packIds.length > 0) {
        await get().ensurePacks(packIds);
      }
    } else {
      set({ isSyncConflict: false, isCheckingSync: false, pendingCloudData: null });
    }
  },

  dismissSyncConflict: () => {
    set({ isSyncConflict: false, isCheckingSync: false, pendingCloudData: null });
  },
}));

// Web: another tab of the app saved. Take its state over, or this tab's next save would put an older one back.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && event.newValue && _saveTimer === undefined) {
      void useAppStore.getState().loadData();
    }
  });
}
