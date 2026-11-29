import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareText } from './share.ts';

const base = {
  dayNumber: 1,
  weekday: 'Monday',
  subredditName: 'WreckfieldGame',
};

test('ace', () => {
  assert.equal(
    shareText({ ...base, outcomes: ['landed'], score: 210, assists: 0 }),
    'Wreckfield #1 · Monday\n🎯  ACE · 210 pts\nr/WreckfieldGame'
  );
});

test('landed on launch 3 with assists', () => {
  const t = shareText({
    ...base,
    outcomes: ['crashed', 'lost', 'landed'],
    score: 142,
    assists: 2,
  });
  assert.match(t, /💥 🌀 🎯 {2}landed on launch 3 · 142 pts/);
  assert.match(t, /My wrecks helped 2 pilots land/);
});

test('no landing still has a reason to share', () => {
  const t = shareText({
    ...base,
    outcomes: ['crashed', 'crashed', 'timeout'],
    score: null,
    assists: 0,
  });
  assert.match(t, /no landing today/);
  assert.match(t, /still out there/);
});
