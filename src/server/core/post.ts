import { context, reddit, redis } from '@devvit/web/server';
import { dayLabel, dayPlan } from '../../shared/daily';
import { generateValidatedField } from '../../shared/physics';
import { keys } from './keys';
import { saveDay } from './store';

/**
 * Create the daily post for the current UTC day, or return the existing one.
 * `extra` creates an additional post with its own field (for testing).
 */
export async function ensureDailyPost(
  extra = false
): Promise<{ postId: string; created: boolean }> {
  const now = Date.now();
  const plan = dayPlan(context.subredditId, now, extra ? `:test${now}` : '');

  if (!extra) {
    const existing = await redis.get(keys.dayPost(plan.dayKey));
    if (existing) return { postId: existing, created: false };
  }

  // Bot-validated field. ~0.2-0.4 s per attempt, usually 1 attempt.
  const { field } = generateValidatedField(plan.seed, plan.archetype);

  const title = `${dayLabel(plan.dayNumber)} · ${plan.weekday}${plan.graveyard ? ' · Graveyard Sunday' : ''}`;
  const post = await reddit.submitCustomPost({
    title,
    entry: 'default',
    postData: { dayKey: plan.dayKey, dayNumber: plan.dayNumber },
  });

  await saveDay(post.id, { plan, field });
  if (!extra) await redis.set(keys.dayPost(plan.dayKey), post.id);
  return { postId: post.id, created: true };
}
