import { context, reddit, redis } from '@devvit/web/server';
import { dayLabel } from '../../shared/daily';
import { summaryText, type DaySummary } from '../../shared/summary';
import { keys } from './keys';
import { loadDay } from './store';

const DAY_MS = 86_400_000;
/** Tries per day before giving up (the scheduler runs hourly). */
const MAX_ATTEMPTS = 3;

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');
const dayKeyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function top(key: string) {
  const [first] = await redis.zRange(key, 0, 0, { by: 'rank', reverse: true });
  return first ?? null;
}

async function topWreck(postId: string): Promise<DaySummary['topWreck']> {
  const first = await top(keys.lbWrecks(postId));
  if (!first) return null;
  const raw = await redis.hGet(keys.wreckInfo(postId), first.member);
  try {
    const info: unknown = raw ? JSON.parse(raw) : null;
    if (
      typeof info === 'object' &&
      info !== null &&
      'owner' in info &&
      'epitaph' in info &&
      typeof info.owner === 'string' &&
      typeof info.epitaph === 'string'
    ) {
      return { owner: info.owner, epitaph: info.epitaph, assists: first.score };
    }
  } catch {
    // fall through
  }
  return null;
}

/**
 * Post a results comment on yesterday's daily post, once. Called hourly by
 * the scheduler; retries up to MAX_ATTEMPTS times if Reddit errors.
 */
export async function summarizeYesterday(): Promise<void> {
  const now = Date.now();
  const yesterday = dayKeyOf(now - DAY_MS);
  const postId = await redis.get(keys.dayPost(yesterday));
  if (!postId || !isPostId(postId)) return;

  const doneKey = keys.summary(yesterday);
  const attempt = await redis.incrBy(doneKey, 1);
  if (attempt > MAX_ATTEMPTS) return;
  await redis.expire(doneKey, (3 * DAY_MS) / 1000);

  const day = await loadDay(postId);
  if (!day) return;

  const [stats, pilot, assister, wreck, todayId] = await Promise.all([
    redis.hGetAll(keys.stats(postId)),
    top(keys.lbPilot(postId)),
    top(keys.lbAssists(postId)),
    topWreck(postId),
    redis.get(keys.dayPost(dayKeyOf(now))),
  ]);

  const players = Number(stats.players ?? 0) || 0;
  if (players === 0) {
    await redis.set(doneKey, String(MAX_ATTEMPTS + 1));
    return; // nobody played: don't post an empty summary
  }

  const todayDay = todayId ? await loadDay(todayId) : null;
  const text = summaryText({
    dayNumber: day.plan.dayNumber,
    weekday: day.plan.weekday,
    players,
    landings: Number(stats.landings ?? 0) || 0,
    aces: Number(stats.aces ?? 0) || 0,
    topPilot: pilot ? { username: pilot.member, value: pilot.score } : null,
    topAssister: assister
      ? { username: assister.member, assists: assister.score }
      : null,
    topWreck: wreck,
    next:
      todayId && todayDay
        ? {
            label: dayLabel(todayDay.plan.dayNumber),
            url: `https://reddit.com/r/${context.subredditName}/comments/${todayId.replace(/^t3_/, '')}`,
          }
        : null,
  });

  const comment = await reddit.submitComment({
    id: postId,
    text,
    runAs: 'APP',
  });
  await redis.set(doneKey, String(MAX_ATTEMPTS + 1));
  try {
    await comment.distinguish(true); // pin it as the top comment
  } catch (error) {
    console.error(`[summary] could not pin comment: ${error}`);
  }
  console.log(`[summary] posted on ${postId}`);
}
