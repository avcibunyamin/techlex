import type { Language, LeitnerBox, UserProgress } from '../types';
import type { ThemeMode } from './useTheme';

export const VALID_LANGUAGES: readonly Language[] = [
  'tr',
  'en',
  'de',
  'fr',
  'es',
  'ar',
  'ja',
  'ko',
  'ru',
  'pt',
];

export const VALID_THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'];

const VALID_LANGUAGE_SET = new Set<string>(VALID_LANGUAGES);
const VALID_THEME_MODE_SET = new Set<string>(VALID_THEME_MODES);

export interface PersistedSwipeQueueItem {
  id?: string;
  termId: string;
  action: 'right' | 'left';
  timestamp: number;
  userId?: string;
}

export interface PersistedDailyStat {
  date: string;
  swipes: number;
  quizCorrect: number;
  newTerms: number;
}

export interface SanitizedPersistedState {
  progress: Record<string, UserProgress>;
  activePackId: string | null;
  selectedTags: string[];
  language: Language;
  streak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  dailyGoal: unknown;
  dailyGoalUserSet: boolean;
  todayCount: number;
  totalSwipes: number;
  xp: number;
  earnedBadges: string[];
  hasCompletedOnboarding: boolean;
  displayName: string;
  needsCloudHydration: boolean;
  themeMode: ThemeMode;
  speechRate: unknown;
  lastQuizMode: unknown;
  quizSize: unknown;
  bookmarkedIds: unknown;
  subscriptionTier: unknown;
  cancelAtPeriodEnd: unknown;
  currentPeriodEnd: unknown;
  energyLevel: number | undefined;
  lastEnergyRefill: number | undefined;
  swipeQueue: PersistedSwipeQueueItem[];
  dailyStats: PersistedDailyStat[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function sanitizeNonNegNumber(value: unknown): number {
  return isNonNegativeFinite(value) ? (value === 0 ? 0 : value) : 0;
}

function sanitizeBox(value: unknown): LeitnerBox {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
    ? (value as LeitnerBox)
    : 1;
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      result.push(item);
    }
  }
  return result;
}

function sanitizeProgress(value: unknown): Record<string, UserProgress> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, UserProgress> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    if (!isRecord(entry)) {
      continue;
    }
    result[key] = {
      termId: typeof entry.termId === 'string' && entry.termId.length > 0 ? entry.termId : key,
      box: sanitizeBox(entry.box),
      lastSeen: sanitizeNonNegNumber(entry.lastSeen),
      nextReview: sanitizeNonNegNumber(entry.nextReview),
      timesCorrect: sanitizeNonNegNumber(entry.timesCorrect),
      timesSeen: sanitizeNonNegNumber(entry.timesSeen),
    };
  }
  return result;
}

function sanitizeSwipeQueue(value: unknown): PersistedSwipeQueueItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: PersistedSwipeQueueItem[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    if (typeof item.termId !== 'string' || item.termId.trim().length === 0) {
      continue;
    }
    if (item.action !== 'right' && item.action !== 'left') {
      continue;
    }
    if (typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp)) {
      continue;
    }
    const cleaned: PersistedSwipeQueueItem = {
      ...(typeof item.id === 'string' && item.id.length > 0 ? { id: item.id } : {}),
      termId: item.termId,
      action: item.action,
      timestamp: item.timestamp,
      ...(typeof item.userId === 'string' && item.userId.length > 0 ? { userId: item.userId } : {}),
    };
    result.push(cleaned);
  }
  return result;
}

function sanitizeDailyStats(value: unknown): PersistedDailyStat[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: PersistedDailyStat[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    if (typeof item.date !== 'string' || item.date.trim().length === 0) {
      continue;
    }
    if (
      !isNonNegativeFinite(item.swipes) ||
      !isNonNegativeFinite(item.quizCorrect) ||
      !isNonNegativeFinite(item.newTerms)
    ) {
      continue;
    }
    result.push({
      date: item.date,
      swipes: item.swipes === 0 ? 0 : item.swipes,
      quizCorrect: item.quizCorrect === 0 ? 0 : item.quizCorrect,
      newTerms: item.newTerms === 0 ? 0 : item.newTerms,
    });
  }
  return result;
}

/**
 * Validates and sanitizes raw parsed AsyncStorage data so a single corrupt field
 * or entry never discards valid user progress. Returns null if the root value is
 * not a plain object. Payment fields are passed through untouched.
 */
export function sanitizePersisted(raw: unknown): SanitizedPersistedState | null {
  if (!isRecord(raw)) {
    return null;
  }

  return {
    progress: sanitizeProgress(raw.progress),
    activePackId:
      typeof raw.activePackId === 'string' && raw.activePackId.length > 0
        ? raw.activePackId
        : null,
    selectedTags: sanitizeStringArray(raw.selectedTags),
    language:
      typeof raw.language === 'string' && VALID_LANGUAGE_SET.has(raw.language)
        ? (raw.language as Language)
        : 'tr',
    streak: sanitizeNonNegNumber(raw.streak),
    longestStreak: sanitizeNonNegNumber(raw.longestStreak),
    lastActiveDate:
      typeof raw.lastActiveDate === 'string' && raw.lastActiveDate.length > 0
        ? raw.lastActiveDate
        : null,
    dailyGoal: raw.dailyGoal,
    dailyGoalUserSet: raw.dailyGoalUserSet === true,
    todayCount: sanitizeNonNegNumber(raw.todayCount),
    totalSwipes: sanitizeNonNegNumber(raw.totalSwipes),
    xp: sanitizeNonNegNumber(raw.xp),
    earnedBadges: sanitizeStringArray(raw.earnedBadges),
    hasCompletedOnboarding:
      typeof raw.hasCompletedOnboarding === 'boolean' ? raw.hasCompletedOnboarding : false,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    needsCloudHydration:
      typeof raw.needsCloudHydration === 'boolean' ? raw.needsCloudHydration : false,
    themeMode:
      typeof raw.themeMode === 'string' && VALID_THEME_MODE_SET.has(raw.themeMode)
        ? (raw.themeMode as ThemeMode)
        : 'system',
    speechRate: raw.speechRate,
    lastQuizMode: raw.lastQuizMode,
    quizSize: raw.quizSize,
    bookmarkedIds: raw.bookmarkedIds,
    subscriptionTier: raw.subscriptionTier,
    cancelAtPeriodEnd: raw.cancelAtPeriodEnd,
    currentPeriodEnd: raw.currentPeriodEnd,
    energyLevel: isNonNegativeFinite(raw.energyLevel)
      ? raw.energyLevel === 0
        ? 0
        : raw.energyLevel
      : undefined,
    lastEnergyRefill: isNonNegativeFinite(raw.lastEnergyRefill)
      ? raw.lastEnergyRefill === 0
        ? 0
        : raw.lastEnergyRefill
      : undefined,
    swipeQueue: sanitizeSwipeQueue(raw.swipeQueue),
    dailyStats: sanitizeDailyStats(raw.dailyStats),
  };
}
