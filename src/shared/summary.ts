import { dayLabel } from './daily.ts';
import { decodePilotRank } from './physics/scoring.ts';

export type DaySummary = {
  dayNumber: number;
  weekday: string;
  players: number;
  landings: number;
  aces: number;
  /** value is a pilotRank */
  topPilot: { username: string; value: number } | null;
  topAssister: { username: string; assists: number } | null;
  topWreck: { owner: string; epitaph: string; assists: number } | null;
  /** Today's post, to send readers onward. */
  next: { label: string; url: string } | null;
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Markdown for the end-of-day comment on a daily post. */
export function summaryText(s: DaySummary): string {
  const lines: string[] = [
    `**${dayLabel(s.dayNumber)} · ${s.weekday}: final results**`,
    '',
    [
      plural(s.players, 'pilot launched', 'pilots launched'),
      `${s.landings} landed`,
      plural(s.aces, 'ace', 'aces'),
    ].join(' · '),
    '',
  ];

  const facts: string[] = [];
  if (s.topPilot) {
    const { stagesUsed, precision } = decodePilotRank(s.topPilot.value);
    const how = stagesUsed === 1 ? 'ACE' : `${stagesUsed} launches`;
    facts.push(
      `- 🏆 Top pilot: u/${s.topPilot.username} (${how}, precision ${precision})`
    );
  }
  if (s.topWreck) {
    facts.push(
      `- 🛰️ Most helpful wreck: u/${s.topWreck.owner}'s "${s.topWreck.epitaph}" (${plural(s.topWreck.assists, 'assist', 'assists')})`
    );
  }
  if (s.topAssister) {
    facts.push(
      `- 🤝 Top assister: u/${s.topAssister.username} (${plural(s.topAssister.assists, 'assist', 'assists')})`
    );
  }
  if (s.landings === 0) {
    facts.push('Nobody reached the beacon. The wrecks stay as a monument.');
  }
  lines.push(...facts);

  if (s.next) {
    lines.push('', `Today's field is up: [${s.next.label}](${s.next.url})`);
  }
  return lines.join('\n');
}
