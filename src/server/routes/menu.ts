import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';
import { resetPlayer } from '../core/store';

export const menu = new Hono();

const postUrl = (postId: string) =>
  `https://reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

// Moderator: create today's post (or jump to it if it already exists).
menu.post('/post-create', async (c) => {
  try {
    const { postId, created } = await ensureDailyPost(false);
    if (!postId) {
      return c.json<UiResponse>({
        showToast: "Today's post is being created. Try again in a minute.",
      });
    }
    return c.json<UiResponse>({
      showToast: created
        ? "Created today's Wreckfield"
        : "Today's Wreckfield already exists",
      navigateTo: postUrl(postId),
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

// Moderator (testing): an extra post with its own field, any time.
menu.post('/post-create-test', async (c) => {
  try {
    const { postId } = await ensureDailyPost(true);
    if (!postId) throw new Error('no post id');
    return c.json<UiResponse>({
      showToast: 'Created a test field',
      navigateTo: postUrl(postId),
    });
  } catch (error) {
    console.error(`Error creating test post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create test post' }, 400);
  }
});

// Moderator (testing): give yourself 3 fresh stages on this post. Your debris stays.
menu.post('/reset-me', async (c) => {
  const { postId, userId } = context;
  if (!postId || !userId)
    return c.json<UiResponse>(
      { showToast: 'Open this on a Wreckfield post' },
      400
    );
  await resetPlayer(postId, userId);
  return c.json<UiResponse>({
    showToast: 'Your stages on this post were reset. Reopen the game.',
  });
});
