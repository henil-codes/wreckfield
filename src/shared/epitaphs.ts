import { pick, rngFromString } from './physics/rng.ts';
import type { StageOutcome } from './physics/types.ts';

/**
 * Fixed lists: no free text, ever. Each miss gets a random epitaph that
 * matches how the probe died. The pick is seeded by the debris id, so the
 * server and client always agree on it.
 */
export const EPITAPHS_BY_OUTCOME = {
  crashed: [
    'the planet moved',
    'I saw it too late',
    'meant to land here',
    'gravity is a lie',
    'skill issue',
    'hold my fuel',
    'parking is free here',
  ],
  lost: [
    'see you never',
    'taking the scenic route',
    'tell my mom',
    'to infinity, sadly',
    'wrong way, champ',
    'for science',
    'I regret nothing',
  ],
  timeout: [
    'just vibing',
    'parked',
    'waiting for a tow',
    'stay a while',
    'out of gas, not hope',
    'use me',
    'worth it',
  ],
} as const;

export type WreckOutcome = Exclude<StageOutcome, 'landed'>;

/** Every allowed epitaph, for validating anything that comes from a client. */
export const EPITAPHS: readonly string[] = [
  ...EPITAPHS_BY_OUTCOME.crashed,
  ...EPITAPHS_BY_OUTCOME.lost,
  ...EPITAPHS_BY_OUTCOME.timeout,
];

/** Deterministic: the same outcome + seed (use the debris id) always gives the same epitaph. */
export function epitaphFor(outcome: WreckOutcome, seed: string): string {
  return pick(rngFromString(`epitaph:${seed}`), EPITAPHS_BY_OUTCOME[outcome]);
}

export function isEpitaph(text: string): boolean {
  return EPITAPHS.includes(text);
}
