// Usage: node scripts/bot-sim.ts [field=20] [players=200] [archetype]
import {
  ARCHETYPES,
  generateField,
  judgeField,
  simulateDay,
  type Archetype,
} from '../src/shared/physics/index.ts';

const fields = Number(process.argv[2] ?? 20);
const players = Number(process.argv[3] ?? 200);
const only = process.argv[4];
const archetypes: readonly Archetype[] = ARCHETYPES.filter(
  (a) => !only || a === only
);

const pct = (n: number, d: number) =>
  `${((100 * n) / Math.max(d, 1)).toFixed(0)}%`.padStart(4);

const t0 = performance.now();
for (const arch of archetypes) {
  let A = 0,
    L = 0,
    F = 0,
    U = 0,
    P = 0,
    ok = 0;
  console.log(`\n== ${arch} ==`);
  for (let i = 0; i < fields; i++) {
    const seed = `t5_test:2026-11-${String(17 + (i % 14)).padStart(2, '0')}:${i}`;
    const field = generateField(seed, arch);
    const s = simulateDay(field, players, seed);
    const v = judgeField(s);
    A += s.aces;
    L += s.landings;
    F += s.fails;
    U += s.landingsUsingDebris;
    P += s.players;
    if (v.ok) ok++;
    const topAssist = Math.max(0, ...s.assistsByOwner.values());
    console.log(
      `${seed.padEnd(26)} ace ${pct(s.aces, s.players)} land ${pct(s.landings, s.players)} fail ${pct(s.fails, s.players)}` +
        ` | debris-assisted ${pct(s.landingsUsingDebris, s.landings)} | debris ${String(s.finalDebris).padStart(3)}` +
        ` | top assists ${topAssist} | ${v.ok ? 'OK' : v.reason}`
    );
  }
  console.log(
    `TOTAL ${arch}: ace ${pct(A, P)} land ${pct(L, P)} fail ${pct(F, P)} | debris-assisted ${pct(U, L)} | valid ${ok}/${fields}`
  );
}
console.log(`\n${((performance.now() - t0) / 1000).toFixed(1)}s`);
console.log('Targets: ace ~15%, land ~55%, fail ~30%, debris-assisted >= 25%');
