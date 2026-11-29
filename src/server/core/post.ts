import { context, reddit, redis } from '@devvit/web/server';
import { dayLabel, dayPlan } from '../../shared/daily';
import { generateValidatedField } from '../../shared/physics';
import { keys } from './keys';
import { saveDay } from './store';

/** Seconds a creator holds the per-day lock (field-generation + submit). */
const LOCK_SECONDS = 120;
const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

/**
 * Pin the new daily post and unpin the previous one. Best effort: a failure
 * here must never break post creation
 */
async function pinDaily(postId: `t3_${string}`): Promise<void> {
  try {
    const prev = await redis.get(keys.pinned());
    if (prev && prev !== postId && isPostId(prev)) {
      const old = await reddit.getPostById(prev);
      await old.unsticky();
    }
    const post = await reddit.getPostById(postId);
    await post.sticky(1);
    await redis.set(keys.pinned(), postId);
  } catch (error) {
    console.error(`Could not pin ${postId}: ${error}`);
  }
}

/**
 * Create the daily post for the current UTC day, or return the existing one.
 * `extra` creates an additional post with its own field (for testing).
 */
export async function ensureDailyPost(
  extra = false
): Promise<{ postId: string | null; created: boolean }> {
  const now = Date.now();
  const plan = dayPlan(context.subredditId, now, extra ? `:test${now}` : '');

  if (!extra) {
    const existing = await redis.get(keys.dayPost(plan.dayKey));
    if (existing) return { postId: existing, created: false };
  }

  /**
   * incrBy is atomic: only the caller that gets 1 creates the post.
   * Every caller refreses the expiry, so a crashed creator can't block the day.
   */
  const lockKey = keys.dayPostLock(plan.dayKey);
  const holders = await redis.incrBy(lockKey, 1);
  await redis.expire(lockKey, LOCK_SECONDS);
  if (holders !== 1) return { postId: null, created: false };

  // Bot-validated field. ~0.2-0.4 s per attempt, usually 1 attempt.
  const { field } = generateValidatedField(plan.seed, plan.archetype);

  const title = `${dayLabel(plan.dayNumber)} · ${plan.weekday}${plan.graveyard ? ' · Graveyard Sunday' : ''}`;
  const post = await reddit.submitCustomPost({
    title,
    entry: 'default',
    postData: { dayKey: plan.dayKey, dayNumber: plan.dayNumber },
  });

  await saveDay(post.id, { plan, field });
  if (!extra) {
    await redis.set(keys.dayPost(plan.dayKey), post.id);
    await pinDaily(post.id);
  }
  return { postId: post.id, created: true };
}
