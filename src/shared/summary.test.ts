import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pilotRank } from './physics/scoring.ts';
import { summaryText } from './summary.ts';

const base = {
  dayNumber: 1,
  weekday: 'Monday',
  players: 23,
  landings: 9,
  aces: 2,
  topPilot: { username: 'ace_pilot', value: pilotRank(1, 41) },
  topAssister: { username: 'wrecker', assists: 6 },
  topWreck: { owner: 'wrecker', epitaph: 'Gravity won this round', assists: 4 },
  next: { label: 'Wreckfield #2', url: 'https://reddit.com/x' },
};

test('full summary', () => {
  const t = summaryText(base);
  assert.match(t, /^\*\*Wreckfield #1 · Monday: final results\*\*/);
  assert.match(t, /23 pilots launched · 9 landed · 2 aces/);
  assert.match(t, /Top pilot: u\/ace_pilot \(ACE, precision 41\)/);
  assert.match(t, /u\/wrecker's "Gravity won this round" \(4 assists\)/);
  assert.match(t, /Top assister: u\/wrecker \(6 assists\)/);
  assert.match(t, /\[Wreckfield #2\]\(https:\/\/reddit.com\/x\)$/);
});

test('quiet day with no landings', () => {
  const t = summaryText({
    ...base,
    players: 1,
    landings: 0,
    aces: 0,
    topPilot: null,
    topAssister: null,
    topWreck: null,
    next: null,
  });
  assert.match(t, /1 pilot launched · 0 landed · 0 aces/);
  assert.match(t, /monument/);
  assert.doesNotMatch(t, /Top pilot/);
});
