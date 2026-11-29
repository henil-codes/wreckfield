/** Daily play streak: +1 for each consecutive UTC day with at least one launch. */
export type Streak = {
  current: number;
  best: number;
  /** dayKey ('YYYY-MM-DD') of the last day played, or null if never. */
  lastDay: string | null;
};

export const NO_STREAK = { current: 0, best: 0, lastDay: null };

const DAY_MS = 86_400_000;

function dayIndex(dayKey: string): number {
  return Math.round(Date.parse(`${dayKey}T00:00:00Z`) / DAY_MS);
}

/** Record a launch on `dayKey`. Playing an older post never changes the streak.*/
export function advanceStreak(s: Streak, dayKey: string): Streak {
  if (s.lastDay === null) {
    return { current: 1, best: Math.max(1, s.best), lastDay: dayKey };
  }
  const gap = dayIndex(dayKey) - dayIndex(s.lastDay);
  if (gap <= 0) return s;
  const current = gap === 1 ? s.current + 1 : 1;
  return { current, best: Math.max(s.best, current), lastDay: dayKey };
}

/** The streak as of `todayKey` : 0 once the whole day has been missed. */
export function liveStreak(s: Streak, todayKey: string): number {
  if (s.lastDay === null) return 0;
  return dayIndex(todayKey) - dayIndex(s.lastDay) <= 1 ? s.current : 0;
}
