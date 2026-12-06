import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import type {
  ErrorResponse,
  FieldResponse,
  LaunchResponse,
  PlayerState,
  ResultResponse,
} from '../../shared/api';
import { epitaphFor } from '../../shared/epitaphs';
import {
  ASSIST_POINTS,
  STAGES_PER_DAY,
  pilotRank,
  placeWreck,
  scoreRun,
  simulateStage,
  usedDebris,
  type Debris,
} from '../../shared/physics';
import { keys } from '../core/keys';
import {
  addStoredDebris,
  launchCount,
  loadDay,
  loadDebris,
  loadPlayer,
  loadStats,
  savePlayer,
  loadStreak,
  saveStreak,
  creditAssist,
  loadInbox,
  markInboxSeen,
} from '../core/store';
import { advanceStreak, liveStreak } from '../../shared/streak';
import { readLeaderboard } from '../core/leaderboard';

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ type: 'error', message });
const round1 = (n: number): number => Math.round(n * 10) / 10;

api.get('/field', async (c) => {
  const { postId, userId, username, subredditName } = context;
  if (!postId) return c.json(fail('Open this from a Wreckfield post.'), 400);

  const day = await loadDay(postId);
  if (!day)
    return c.json(
      fail('This post is from an older version. Open the latest Wreckfield.'),
      404
    );

  const count = await launchCount(postId);
  const [debris, stats, me, inbox] = await Promise.all([
    loadDebris(postId, count, day.plan.graveyard),
    loadStats(postId),
    userId ? loadPlayer(postId, userId, day.field) : Promise.resolve(null),
    username ? loadInbox(username) : Promise.resolve(null),
  ]);

  return c.json<FieldResponse>({
    type: 'field',
    postId,
    subredditName: subredditName ?? 'WreckfieldGame',
    username: username ?? null,
    dayKey: day.plan.dayKey,
    dayNumber: day.plan.dayNumber,
    weekday: day.plan.weekday,
    graveyard: day.plan.graveyard,
    field: day.field,
    debris,
    me,
    stats,
    inbox,
  });
});

api.post('/inbox/seen', async (c) => {
  const { username } = context;
  if (username) await markInboxSeen(username);
  return c.json({ type: 'ok' });
});

api.post('/launch', async (c) => {
  // Identity comes only from the Devvit context, never from the request body.
  const { postId, userId, username } = context;
  if (!postId) return c.json(fail('Open this from a Wreckfield post.'), 400);
  if (!userId || !username) return c.json(fail('Log in to launch.'), 401);

  const body: unknown = await c.req.json().catch(() => null);
  const vx =
    typeof body === 'object' && body !== null && 'vx' in body
      ? body.vx
      : undefined;
  const vy =
    typeof body === 'object' && body !== null && 'vy' in body
      ? body.vy
      : undefined;
  if (typeof vx !== 'number' || typeof vy !== 'number') {
    return c.json(fail('Bad launch vector.'), 400);
  }

  const day = await loadDay(postId);
  if (!day) return c.json(fail('This post has no Wreckfield field.'), 404);
  const { field, plan } = day;

  const before = await loadPlayer(postId, userId, field);
  if (before.landed) return c.json(fail('You already landed today.'), 409);

  // Atomic stage limit: concurrent requests can't both get the same stage.
  const stage = await redis.incrBy(keys.stages(postId, userId), 1);
  if (stage > STAGES_PER_DAY) return c.json(fail('No stages left today.'), 409);

  // Each launch weakens all existing debris (traffic-based fading).
  const count = await redis.incrBy(keys.launches(postId), 1);
  const debris = await loadDebris(postId, count, plan.graveyard);

  // simulateStage clamps the vector itself.
  const result = simulateStage(field, debris, before.start, { x: vx, y: vy });

  const me: PlayerState = {
    ...before,
    stagesUsed: stage,
    tutorialDone: true,
    pastTrails: [...before.pastTrails],
    outcomes: [...before.outcomes, result.outcome],
  };
  let wreck: Debris | null = null;
  let score: LaunchResponse['score'] = null;
  let assistsTo: string[] = [];
  let usedOwnWreck = false;

  const writes: Promise<unknown>[] = [
    redis.hSet(keys.user(userId), { tutorialDone: '1' }),
  ];
  if (stage === 1) {
    writes.push(redis.hIncrBy(keys.stats(postId), 'players', 1));
    writes.push(
      loadStreak(userId).then((s) =>
        saveStreak(userId, advanceStreak(s, plan.dayKey))
      )
    );
  }

  if (result.outcome === 'landed') {
    const others = usedDebris(result, debris, username);
    usedOwnWreck = usedDebris(result, debris, null).length > others.length;
    score = scoreRun({
      landed: true,
      stagesUsed: stage,
      landingSpeed: result.landingSpeed,
      slingshots: others.length,
    });
    assistsTo = others
      .map((id) => debris.find((d) => d.id === id)?.owner)
      .filter((o): o is string => o !== undefined);
    me.landed = true;
    me.score = score.total;
    me.start = field.beacon;
    writes.push(redis.hIncrBy(keys.stats(postId), 'landings', 1));
    if (stage === 1) writes.push(redis.hIncrBy(keys.stats(postId), 'aces', 1));
    for (const id of others) {
      const d = debris.find((x) => x.id === id);
      if (!d) continue;
      writes.push(redis.zIncrBy(keys.lbWrecks(postId), id, 1));
      writes.push(
        redis.hSet(keys.wreckInfo(postId), {
          [id]: JSON.stringify({ owner: d.owner, epitaph: d.epitaph }),
        })
      );
    }

    writes.push(
      redis.zAdd(keys.lbPilot(postId), {
        member: username,
        score: pilotRank(stage, score.precision),
      })
    );
    for (const owner of assistsTo) {
      writes.push(redis.zIncrBy(keys.lbAssists(postId), owner, 1));
      writes.push(redis.zIncrBy(keys.lbPoints(postId), owner, ASSIST_POINTS));
      writes.push(creditAssist(owner, username));
    }
  } else {
    const at = result.wreck ? placeWreck(field, result.wreck) : null;
    if (at) {
      const id = `${userId}:${stage}`;
      const epitaph = epitaphFor(result.outcome, id);
      await addStoredDebris(postId, {
        id,
        x: at.x,
        y: at.y,
        owner: username,
        epitaph,
        born: count,
      });
      wreck = { id, x: at.x, y: at.y, owner: username, epitaph, strength: 1 };
    }
    me.start = result.next;
    me.pastTrails.push(result.path.map(round1));
  }

  writes.push(
    redis.zIncrBy(keys.lbPoints(postId), username, score?.total ?? 0)
  );
  writes.push(redis.hSet(keys.lbTags(postId), { [username]: boardTag(me) }));

  writes.push(savePlayer(postId, userId, me));
  await Promise.all(writes);

  const [debrisAfter, stats] = await Promise.all([
    loadDebris(postId, count, plan.graveyard),
    loadStats(postId),
  ]);

  return c.json<LaunchResponse>({
    type: 'launch',
    stage,
    outcome: result.outcome,
    path: result.path.map(round1),
    steps: result.steps,
    wreck,
    score,
    assistsTo,
    usedOwnWreck,
    me,
    debris: debrisAfter,
    stats,
  });
});

api.get('/results', async (c) => {
  const { postId, userId, username } = context;
  if (!postId) return c.json(fail('Open this from a Wreckfield post.'), 400);

  const me = username ?? null;
  const [board, assists, stats, streak] = await Promise.all([
    readLeaderboard(keys.lbPoints(postId), me, keys.lbTags(postId)),
    readLeaderboard(keys.lbAssists(postId), me),
    loadStats(postId),
    userId ? loadStreak(userId) : Promise.resolve(null),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  return c.json<ResultResponse>({
    type: 'results',
    today: board,
    assists,
    streak: streak
      ? { current: liveStreak(streak, today), best: streak.best }
      : null,
    stats,
  });
});

/** Short status shown next to a player's points on today's board. */
function boardTag(me: PlayerState): string {
  const n = me.stagesUsed;
  if (me.landed) return n === 1 ? 'ACE' : `landed on launch ${n}`;
  if (n >= STAGES_PER_DAY) return 'no landing';
  return n === 1 ? '1 launch used' : `${n} launches used`;
}
