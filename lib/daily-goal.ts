// Pure helpers for daily goal options and legacy default migration.
// No React/Expo imports, so it can be checked with `npx tsx lib/daily-goal.check.ts`.

export const DAILY_GOAL_OPTIONS = [10, 20, 30, 50] as const;
export type DailyGoalOption = (typeof DAILY_GOAL_OPTIONS)[number];

export const DEFAULT_DAILY_GOAL = 30;
export const LEGACY_DEFAULT_DAILY_GOAL = 10;

/**
 * Resolves a stored or cloud daily goal while preserving the legacy 10 -> 30 migration
 * for existing users who have never explicitly changed their daily goal (`dailyGoalUserSet !== true`).
 * Once the user explicitly chooses a goal (including 10), `dailyGoalUserSet` is true and 10 is kept.
 */
export function resolvePersistedDailyGoal(
  rawGoal: unknown,
  dailyGoalUserSet?: unknown
): number {
  const goal =
    typeof rawGoal === 'number' && Number.isFinite(rawGoal) && rawGoal > 0
      ? Math.floor(rawGoal)
      : 0;
  if (!goal) return DEFAULT_DAILY_GOAL;
  if (goal === LEGACY_DEFAULT_DAILY_GOAL && dailyGoalUserSet !== true) {
    return DEFAULT_DAILY_GOAL;
  }
  return goal;
}

export interface DailyGoalProgress {
  ratio: number;
  complete: boolean;
}

/**
 * Computes clamped daily goal completion ratio (0..1) and completion flag safely.
 */
export function dailyGoalProgress(
  todayCount: number,
  dailyGoal: number
): DailyGoalProgress {
  const goal =
    typeof dailyGoal === 'number' && Number.isFinite(dailyGoal) && dailyGoal > 0
      ? Math.floor(dailyGoal)
      : 0;
  if (goal <= 0) {
    return { ratio: 0, complete: false };
  }
  const done =
    typeof todayCount === 'number' && Number.isFinite(todayCount) && todayCount > 0
      ? Math.floor(todayCount)
      : 0;
  return {
    ratio: Math.min(done / goal, 1),
    complete: done >= goal,
  };
}

/**
 * Returns today's effective count, resetting to 0 when `lastActiveDate` is missing or not `today`.
 */
export function effectiveTodayCount(
  todayCount: number,
  lastActiveDate: string | null | undefined,
  today: string
): number {
  if (!lastActiveDate || lastActiveDate !== today) {
    return 0;
  }
  return typeof todayCount === 'number' && Number.isFinite(todayCount) && todayCount > 0
    ? Math.floor(todayCount)
    : 0;
}
