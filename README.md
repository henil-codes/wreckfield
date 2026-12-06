# Wreckfield

**A daily space puzzle on Reddit where your crashes help strangers land.**

One field a day. Three launches. Land on the beacon. Every ship that crashes stays on the field as debris, and debris has gravity, so your wreck bends the path of everyone who flies after you. Miss today, and you might be the reason a stranger lands.

▶️ **Play:** [r/WreckfieldGame](https://www.reddit.com/r/WreckfieldGame/) · Built for Reddit's Game of the Day hackathon (Devvit Web).

<!-- · 🎬 **Video:** [link]
[screenshot or GIF here] -->

## How to play

1. Drag to aim, then hit **LAUNCH**. You only see a straight aim line; gravity is yours to judge. First-time players get on-field hints (where to land, which planet pulls, and that the edges don't bounce).
2. You get **3 launches a day**. Each launch starts where the last one ended.
3. Crash, and your ship becomes **debris** with a random epitaph. It stays on the field for everyone.
4. Land using someone else's debris, and **they get the assist**.
5. Score points for landing, a soft touchdown and slingshots. Every pilot appears on today's board, and your wrecks earn **+15 for every assist**.

## Why it's built for Reddit

- **The field is shared.** Everyone on a subreddit flies the same field on the same day, so the field you see is shaped by every player before you.
- **Failure is a contribution.** A crash isn't wasted; it becomes a gravity well that might carry someone else home. The Assists leaderboard ranks the players whose wrecks helped the most.
- **Results belong in the comments.** SHARE RESULT copies a spoiler-free summary (💥 🌀 🎯) to paste on the post.
- **Every day ends with a story.** At midnight UTC the app pins a results comment on yesterday's post (top pilot, most helpful wreck, top assister) and links the new field.
- **"While you were away."** When you come back, the game tells you how many pilots your wrecks helped land.

## Daily content

A new post is created and pinned automatically every day at 00:00 UTC. Fields are generated from a seed and **checked by a population of simulated players** before publishing, to rule out trivial or impossible fields. The week has a rhythm:

| Day              | Field                                    |
| ---------------- | ---------------------------------------- |
| Mon–Tue, Fri–Sat | Calm: gates, slingshots, mazes           |
| Wed–Thu          | Binary: a tight pair of planets          |
| Sunday           | **Graveyard Sunday**: debris never fades |

Debris fades with traffic (each launch weakens it), so busy days keep the field readable while quiet days keep their history.

## How it works

- **Deterministic physics** shared by client and server: fixed 1/120 s timestep, semi-implicit Euler, only + − × ÷ and square roots, so a launch plays out identically everywhere.
- **Server-authoritative:** the client sends only a launch vector; the server simulates the flight, enforces the 3-launch limit atomically, scores it, and places the wreck. Identity comes from Reddit, never from the request.
- **Redis** for debris, players, leaderboards, streaks and stats; Devvit **scheduler** for daily posts and summaries.
- Stack: Devvit Web, Hono, React 19, Tailwind 4, Vite, TypeScript (strict).

```
src/shared/physics   simulation, field generator, scoring, bot players
src/shared           daily plan, epitaphs, share text, summary text
src/server           API routes, Redis store, scheduler, daily post
src/client           splash (feed preview) and game (canvas + React UI)
prototype/           standalone browser prototype (npm run proto)
```

## Run it yourself

Requires Node 24+ and a Reddit account connected to [developers.reddit.com](https://developers.reddit.com/).

```bash
npm ci
npm run login        # connect the Devvit CLI to your Reddit account
npm run dev          # playtest on your dev subreddit (set in devvit.json)
npm run test:unit    # physics, scoring, daily plan, share and summary tests
npm run deploy       # type-check, lint and upload a new version
npm run proto        # standalone prototype in the browser
```

## Credits

Made by [u/SureSandwich1616](https://www.reddit.com/user/SureSandwich1616/). Built on the Devvit React starter template (BSD-3-Clause, see LICENSE).