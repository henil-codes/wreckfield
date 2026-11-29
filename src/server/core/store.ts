import { redis } from '@devvit/web/server';
import type { CommunityStats, PlayerState, Inbox } from '../../shared/api';
import type { DayPlan } from '../../shared/daily';
import {
  ARCHETYPES,
  MAX_DEBRIS,
  isActiveStrength,
  strengthAt,
  type Debris,
  type Field,
  type Planet,
  type StageOutcome,
  type Vec,
} from '../../shared/physics';
import { keys } from './keys';
import { Streak } from '../../shared/streak';

/** Debris as stored: strength is derived from `born` (launch number) on read. */
export type StoredDebris = Omit<Debris, 'strength'> & { born: number };

export type DayRecord = { plan: DayPlan; field: Field };

// ---------- tiny runtime validators (no casts) ----------
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function parseJson(s: string | undefined): unknown {
  if (s === undefined) return undefined;
  try {
    const v: unknown = JSON.parse(s);
    return v;
  } catch {
    return undefined;
  }
}

function toVec(v: unknown): Vec | null {
  return isObj(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null;
}

function toPlanet(v: unknown): Planet | null {
  return isObj(v) && isNum(v.x) && isNum(v.y) && isNum(v.r) && isNum(v.mu)
    ? { x: v.x, y: v.y, r: v.r, mu: v.mu }
    : null;
}

function toField(v: unknown): Field | null {
  if (
    !isObj(v) ||
    !isStr(v.seed) ||
    !isStr(v.archetype) ||
    !Array.isArray(v.planets)
  )
    return null;
  const archetype = ARCHETYPES.find((a) => a === v.archetype);
  const launcher = toVec(v.launcher);
  const beacon = toVec(v.beacon);
  const planets = v.planets.map(toPlanet);
  if (!archetype || !launcher || !beacon) return null;
  const ok: Planet[] = [];
  for (const p of planets) {
    if (!p) return null;
    ok.push(p);
  }
  return { seed: v.seed, archetype, launcher, beacon, planets: ok };
}

function toPlan(v: unknown): DayPlan | null {
  if (!isObj(v)) return null;
  const { dayKey, dayNumber, weekday, archetype, graveyard, seed } = v;
  const arch = ARCHETYPES.find((a) => a === archetype);
  if (!isStr(dayKey) || !isNum(dayNumber) || !isStr(weekday) || !arch)
    return null;
  if (typeof graveyard !== 'boolean' || !isStr(seed)) return null;
  return { dayKey, dayNumber, weekday, archetype: arch, graveyard, seed };
}

function toStoredDebris(v: unknown): StoredDebris | null {
  if (!isObj(v)) return null;
  const { id, x, y, owner, epitaph, born } = v;
  if (
    !isStr(id) ||
    !isNum(x) ||
    !isNum(y) ||
    !isStr(owner) ||
    !isStr(epitaph) ||
    !isNum(born)
  ) {
    return null;
  }
  return { id, x, y, owner, epitaph, born };
}

function toTrails(v: unknown): number[][] {
  if (!Array.isArray(v)) return [];
  const out: number[][] = [];
  for (const t of v) {
    if (Array.isArray(t) && t.every(isNum)) out.push(t.filter(isNum));
  }
  return out;
}

const STAGE_OUTCOMES: readonly StageOutcome[] = [
  'landed',
  'crashed',
  'lost',
  'timeout',
];

function toOutcomes(v: unknown): StageOutcome[] {
  if (!Array.isArray(v)) return [];
  const out: StageOutcome[] = [];
  for (const o of v) {
    const known = STAGE_OUTCOMES.find((k) => k === o);
    if (known) out.push(known);
  }
  return out;
}

// ---------- day ----------
export async function saveDay(
  postId: string,
  record: DayRecord
): Promise<void> {
  await redis.set(keys.day(postId), JSON.stringify(record));
}

export async function loadDay(postId: string): Promise<DayRecord | null> {
  const v = parseJson(await redis.get(keys.day(postId)));
  if (!isObj(v)) return null;
  const plan = toPlan(v.plan);
  const field = toField(v.field);
  return plan && field ? { plan, field } : null;
}

// ---------- debris ----------
export async function launchCount(postId: string): Promise<number> {
  const raw = await redis.get(keys.launches(postId));
  const n = raw === undefined ? 0 : Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Active debris with strengths for the given launch count, newest first,
 * capped at MAX_DEBRIS. Faded pieces are deleted from Redis.
 */
export async function loadDebris(
  postId: string,
  count: number,
  frozen: boolean
): Promise<Debris[]> {
  const all = await redis.hGetAll(keys.debris(postId));
  const active: (Debris & { born: number })[] = [];
  const faded: string[] = [];
  for (const [id, raw] of Object.entries(all)) {
    const d = toStoredDebris(parseJson(raw));
    if (!d) {
      faded.push(id);
      continue;
    }
    const strength = strengthAt(d.born, count, frozen);
    if (isActiveStrength(strength)) active.push({ ...d, strength });
    else faded.push(id);
  }
  if (faded.length > 0) await redis.hDel(keys.debris(postId), faded);
  active.sort((a, b) => b.born - a.born);
  return active
    .slice(0, MAX_DEBRIS)
    .map(({ id, x, y, owner, epitaph, strength }) => ({
      id,
      x,
      y,
      owner,
      epitaph,
      strength,
    }));
}

export async function addStoredDebris(
  postId: string,
  d: StoredDebris
): Promise<void> {
  await redis.hSet(keys.debris(postId), { [d.id]: JSON.stringify(d) });
}

// ---------- player ----------
export async function loadPlayer(
  postId: string,
  userId: string,
  field: Field
): Promise<PlayerState> {
  const [h, u] = await Promise.all([
    redis.hGetAll(keys.player(postId, userId)),
    redis.hGet(keys.user(userId), 'tutorialDone'),
  ]);
  const x = Number(h.startX);
  const y = Number(h.startY);
  const score = h.score === undefined ? null : Number(h.score);
  return {
    stagesUsed: Number(h.stagesUsed ?? 0) || 0,
    landed: h.landed === '1',
    outcomes: toOutcomes(parseJson(h.outcomes)),
    start:
      Number.isFinite(x) && Number.isFinite(y) && h.startX !== undefined
        ? { x, y }
        : field.launcher,
    pastTrails: toTrails(parseJson(h.trails)),
    score: score !== null && Number.isFinite(score) ? score : null,
    tutorialDone: u === '1',
  };
}

export async function savePlayer(
  postId: string,
  userId: string,
  p: PlayerState
): Promise<void> {
  const fields: Record<string, string> = {
    stagesUsed: String(p.stagesUsed),
    landed: p.landed ? '1' : '0',
    startX: String(p.start.x),
    startY: String(p.start.y),
    trails: JSON.stringify(p.pastTrails),
    outcomes: JSON.stringify(p.outcomes),
  };
  if (p.score !== null) fields.score = String(p.score);
  await redis.hSet(keys.player(postId, userId), fields);
}

export async function resetPlayer(
  postId: string,
  userId: string
): Promise<void> {
  await redis.del(keys.player(postId, userId), keys.stages(postId, userId));
}

// ---------- stats ----------
export async function loadStats(postId: string): Promise<CommunityStats> {
  const h = await redis.hGetAll(keys.stats(postId));
  return {
    players: Number(h.players ?? 0) || 0,
    landings: Number(h.landings ?? 0) || 0,
  };
}

// ---------- Streak ----------
export async function loadStreak(userId: string): Promise<Streak> {
  const h = await redis.hGetAll(keys.user(userId));
  return {
    current: Number(h.streak ?? 0) || 0,
    best: Number(h.bestStreak ?? 0) || 0,
    lastDay: h.lastDay ?? null,
  };
}

export async function saveStreak(userId: string, s: Streak): Promise<void> {
  if (s.lastDay === null) return;
  await redis.hSet(keys.user(userId), {
    streak: String(s.current),
    breakStreak: String(s.best),
    lastDay: s.lastDay,
  });
}

// ---------- inbox ("your wrecks helped N pilots while you were away") ----------
export async function creditAssist(owner: string, by: string): Promise<void> {
  await redis.hIncrBy(keys.inbox(owner), 'total', 1);
  await redis.hSet(keys.inbox(owner), { lastBy: by });
}

/** Unseen assists, or null if there are none. Does not mark them seen. */
export async function loadInbox(username: string): Promise<Inbox | null> {
  const h = await redis.hGetAll(keys.inbox(username));
  const unseen = (Number(h.total ?? 0) || 0) - (Number(h.seen ?? 0) || 0);
  return unseen > 0 ? { assists: unseen, lastBy: h.lastBy ?? null } : null;
}

export async function markInboxSeen(username: string): Promise<void> {
  const total = await redis.hGet(keys.inbox(username), 'total');
  if (total !== undefined) {
    await redis.hSet(keys.inbox(username), { seen: total });
  }
}
