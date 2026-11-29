import { pick, rngFromString } from './physics/rng.ts';
import type { Archetype } from './physics/types.ts';

/** Day 1 of Wreckfield (UTC). Days before this are test days. */
export const GAME_EPOCH_UTC = Date.UTC(2026, 10, 30); // 2026-11-30
const DAY_MS = 86_400_000;

const CALM: readonly Archetype[] = ['gate', 'slingshot', 'maze'];
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export type DayPlan = {
  /** 'YYYY-MM-DD' in UTC */
  dayKey: string;
  /** 1 on GAME_EPOCH_UTC; 0 or less for test days */
  dayNumber: number;
  weekday: string;
  archetype: Archetype;
  /** Graveyard Sunday: debris never fades */
  graveyard: boolean;
  seed: string;
};

/**
 * Weekly cycle: Calm Mon-Tue, Binary Wed-Thu, Calm Fri-Sat, Graveyard Sunday.
 * Deterministic for a subreddit + UTC day.
 */
export function dayPlan(
  subredditId: string,
  nowMs: number,
  salt = ''
): DayPlan {
  const dayKey = new Date(nowMs).toISOString().slice(0, 10);
  const dayStart = Date.parse(`${dayKey}T00:00:00Z`);
  const dayNumber = Math.floor((dayStart - GAME_EPOCH_UTC) / DAY_MS) + 1;
  const wd = new Date(dayStart).getUTCDay();
  const seed = `${subredditId}:${dayKey}${salt}`;
  const archetype: Archetype =
    wd === 3 || wd === 4 ? 'binary' : pick(rngFromString(`${seed}:arch`), CALM);
  return {
    dayKey,
    dayNumber,
    weekday: WEEKDAYS[wd] ?? 'Someday',
    archetype,
    graveyard: wd === 0,
    seed,
  };
}

export function dayLabel(dayNumber: number): string {
  return dayNumber >= 1 ? `Wreckfield #${dayNumber}` : 'Wreckfield (test day)';
}
