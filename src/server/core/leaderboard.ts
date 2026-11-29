import { redis } from '@devvit/web/server';
import type { Leaderboard, LeaderRow } from '../../shared/api';

/** Highest score first. The viewer's row is included even outside the top. */
export async function readLeaderboard(
  key: string,
  username: string | null,
  size = 10
): Promise<Leaderboard> {
  const [entries, total, myScore, myAscRank] = await Promise.all([
    redis.zRange(key, 0, size - 1, { by: 'rank', reverse: true }),
    redis.zCard(key),
    username ? redis.zScore(key, username) : Promise.resolve(undefined),
    username ? redis.zRank(key, username) : Promise.resolve(undefined),
  ]);

  const top: LeaderRow[] = entries.map((e, i) => ({
    rank: i + 1,
    username: e.member,
    value: e.score,
  }));

  const me =
    username && myScore !== undefined && myAscRank !== undefined
      ? { rank: total - myAscRank, username, value: myScore }
      : null;

  return { top, me, total };
}
