import { dayLabel } from './daily.ts';
import type { StageOutcome } from './physics';

const ICON: Record<StageOutcome, string> = {
  landed: '🎯',
  crashed: '💥',
  lost: '🌀',
  timeout: '⛽',
};

export type ShareInput = {
  dayNumber: number;
  weekday: string;
  outcomes: readonly StageOutcome[];
  score: number | null;
  /** Assists this player's wreck earned on this post. */
  assists: number;
  subredditName: string;
};

/** Spoiler-free result text for pasting in the comments (no aim angles). */
export function shareText(s: ShareInput): string {
  const icons = s.outcomes.map((o) => ICON[o]).join(' ');
  const landOn = s.outcomes.indexOf('landed') + 1;
  const result =
    landOn === 1
      ? `ACE · ${s.score ?? 0} pts`
      : landOn > 1
        ? `landed on launch ${landOn} · ${s.score ?? 0} pts`
        : 'no landing today';
  const help =
    s.assists === 1
      ? 'My wreck helped 1 pilot land'
      : s.assists > 1
        ? `My wrecks helped ${s.assists} pilots land`
        : landOn > 0
          ? null
          : 'My wrecks are still out there...';

  return [
    `${dayLabel(s.dayNumber)} · ${s.weekday}`,
    `${icons}  ${result}`,
    help,
    `r/${s.subredditName}`,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');
}
