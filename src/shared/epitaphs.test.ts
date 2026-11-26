import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EPITAPHS_BY_OUTCOME, epitaphFor, isEpitaph } from './epitaphs.ts';

test('epitaph matches the way the probe died', () => {
  for (const outcome of ['crashed', 'lost', 'timeout'] as const) {
    for (let i = 0; i < 50; i++) {
      const e = epitaphFor(outcome, `debris-${i}`);
      assert.ok(
        EPITAPHS_BY_OUTCOME[outcome].some((x) => x === e),
        `${outcome}: ${e}`
      );
    }
  }
});

test('epitaph is deterministic per debris id', () => {
  assert.equal(epitaphFor('crashed', 'abc'), epitaphFor('crashed', 'abc'));
});

test('random picks actually vary', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) seen.add(epitaphFor('lost', `id-${i}`));
  assert.ok(seen.size > 3);
});

test('only listed epitaphs are valid', () => {
  assert.ok(isEpitaph('see you never'));
  assert.ok(!isEpitaph('anything a player typed'));
});
