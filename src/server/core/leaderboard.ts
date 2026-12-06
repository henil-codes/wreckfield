import { redis } from '@devvit/web/server';
import type { Leaderboard, LeaderRow } from '../../shared/api';

/** 
 * Highest score first. The viewer's row is included even outside the top. 
 * with tagsKey(a hash username -> text), each row also gets its tag.
 * */
export async function readLeaderboard(
  key: string,
  username: string | null,
  tagsKey: string | null = null,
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

  const me: LeaderRow | null  =
    username && myScore !== undefined && myAscRank !== undefined
      ? { rank: total - myAscRank, username, value: myScore }
      : null;

  if (tagsKey){
    const rows = me ? [...top, me] : top;
    if (rows.length > 0) {
      const tags = await redis.hMGet(
        tagsKey,
        rows?.map((r) => r.username)
      )
      rows?.forEach((r, i) => {
        const t = tags[i]
        if (t) r.tag = t;
      })
    }
  }

  return { top, me, total };
}
