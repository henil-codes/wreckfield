import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayLabel, dayPlan } from './daily.ts';

test('day 1 is 2026-11-30 and numbering is by UTC day', () => {
  assert.equal(dayPlan('t5_x', Date.UTC(2026, 10, 30, 0, 0, 1)).dayNumber, 1);
  assert.equal(
    dayPlan('t5_x', Date.UTC(2026, 10, 30, 23, 59, 59)).dayNumber,
    1
  );
  assert.equal(dayPlan('t5_x', Date.UTC(2026, 11, 7, 12)).dayNumber, 8);
  assert.ok(dayPlan('t5_x', Date.UTC(2026, 10, 26)).dayNumber < 1);
});

test('weekly cycle: binary midweek, graveyard on Sunday', () => {
  const wed = dayPlan('t5_x', Date.UTC(2026, 11, 2)); // Wednesday
  assert.equal(wed.weekday, 'Wednesday');
  assert.equal(wed.archetype, 'binary');
  const sun = dayPlan('t5_x', Date.UTC(2026, 11, 6));
  assert.equal(sun.weekday, 'Sunday');
  assert.equal(sun.graveyard, true);
  const mon = dayPlan('t5_x', Date.UTC(2026, 10, 30));
  assert.notEqual(mon.archetype, 'binary');
  assert.equal(mon.graveyard, false);
});

test('same subreddit + day gives the same plan; other subreddits differ in seed', () => {
  const a = dayPlan('t5_a', Date.UTC(2026, 11, 1, 3));
  assert.deepEqual(a, dayPlan('t5_a', Date.UTC(2026, 11, 1, 20)));
  assert.notEqual(a.seed, dayPlan('t5_b', Date.UTC(2026, 11, 1)).seed);
});

test('labels', () => {
  assert.equal(dayLabel(23), 'Wreckfield #23');
  assert.equal(dayLabel(0), 'Wreckfield (test day)');
});
