export function getLocalDateString(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function dateToDayNumber(dateString: string): number {
  const [year, month, day] = dateString.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function getDayDifference(fromDate: string, toDate: string): number {
  return dateToDayNumber(toDate) - dateToDayNumber(fromDate);
}

export function streakAfterStudy(
  currentStreak: number,
  lastStudyDate: string | null,
  studyDate: string,
): number {
  if (!lastStudyDate) return 1;

  const difference = getDayDifference(lastStudyDate, studyDate);
  if (difference <= 0) return Math.max(1, currentStreak);
  if (difference === 1) return currentStreak + 1;
  return 1;
}

export function streakAfterLoad(
  currentStreak: number,
  lastStudyDate: string | null,
  today: string,
): number {
  if (!lastStudyDate) return currentStreak;
  return getDayDifference(lastStudyDate, today) > 1 ? 0 : currentStreak;
}

export function resolveStreakRefresh(
  currentStreak: number,
  lastActiveDate: string | null,
  today: string,
): number | null {
  if (!Number.isFinite(currentStreak) || currentStreak <= 0) return null;
  const nextStreak = streakAfterLoad(currentStreak, lastActiveDate, today);
  return nextStreak === currentStreak ? null : nextStreak;
}

export interface StreakSnapshot {
  streak: number;
  longestStreak: number;
  lastActiveDate: string | null;
}

export function resolveStreakAfterUndo(
  current: StreakSnapshot,
  previous: StreakSnapshot | undefined,
  today: string,
  remainingTodayCount: number,
): StreakSnapshot {
  if (!previous) return current;
  if (
    current.lastActiveDate === today &&
    previous.lastActiveDate !== today &&
    remainingTodayCount <= 0
  ) {
    return {
      streak: streakAfterLoad(previous.streak, previous.lastActiveDate, today),
      longestStreak: previous.longestStreak,
      lastActiveDate: previous.lastActiveDate,
    };
  }
  return current;
}
