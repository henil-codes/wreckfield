import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';
import { summarizeYesterday } from '../core/summary';

export const scheduler = new Hono();

/**
 * Runs Hourly (devvit.json). Creates today's post if it doesn't exist yet, so
 * a failed run at midnight is retried an hour later.
 */
scheduler.post('/daily-post', async (c) => {
  const task = await c.req.json<TaskRequest>().catch(() => null);
  try {
    const { postId, created } = await ensureDailyPost(false);
    if (created) console.log(`[${task?.name ?? 'task'}] created ${postId}`);
  } catch (error) {
    console.error(`[daily-post] failed: ${error}`);
  }
  try {
    await summarizeYesterday();
  } catch (error) {
    console.error(`[summary] failed: ${error}`);
  }
  return c.json<TaskResponse>({}, 200);
});
