/** Every Redis key in one place. Redis is already scoped per subreddit install. */
export const keys = {
  /** JSON: { plan, field } for a daily post */
  day: (postId: string) => `day:${postId}`,
  /** postId of the daily post for a UTC day */
  dayPost: (dayKey: string) => `daypost:${dayKey}`,
  /** lock while a day's post is being created (scheduler vs menu) */
  dayPostLock: (daykey: string) => `lock:daypost:${daykey}`,
  /** postId of the daily post currently pinned */
  pinned: () => 'pinned',
  /** hash: debrisId -> JSON StoredDebris */
  debris: (postId: string) => `debris:${postId}`,
  /** counter: total launches on the post (drives debris fading) */
  launches: (postId: string) => `launches:${postId}`,
  /** hash: players, landings */
  stats: (postId: string) => `stats:${postId}`,
  /** counter: stages reserved by a user on a post (atomic limit) */
  stages: (postId: string, userId: string) => `stages:${postId}:${userId}`,
  /** hash: player state on a post */
  player: (postId: string, userId: string) => `player:${postId}:${userId}`,
  /** hash: per-user, across days (tutorialDone, ...) */
  user: (userId: string) => `user:${userId}`,
  /** hash: total, seen, lastBy (assists earned by a username's wrecks) */
  inbox: (username: string) => `inbox:${username}`,
  /** sorted set: debrisId -> assists (for "most helpful wreck") */
  lbWrecks: (postId: string) => `lb:${postId}:wrecks`,
  /** hash: debrisId -> JSON { owner, epitaph } for wrecks that assisted */
  wreckInfo: (postId: string) => `wreckinfo:${postId}`,
  /** counter: attempts at the end-of-day summary for a UTC day */
  summary: (dayKey: string) => `summary:${dayKey}`,
  /** sorted set: username -> pilotRank */
  lbPilot: (postId: string) => `lb:${postId}:pilot`,
  /**sorted set: username -> today's points (landing score + assists points) */
  lbPoints: (postId: string) => `lb:${postId}:points`,
  /** hash: username -> short tag for the board ("ACE", "2 launches", ...) */
  lbTags: (postId: string) => `lb:${postId}:tags`,
  /** sorted set: username -> assists */
  lbAssists: (postId: string) => `lb:${postId}:assists`,
};
