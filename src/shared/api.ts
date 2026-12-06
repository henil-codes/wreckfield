import type { ScoreBreakdown } from './physics/scoring.ts';
import type { Debris, Field, StageOutcome, Vec } from './physics/types.ts';

export type PlayerState = {
  stagesUsed: number;
  landed: boolean;
  /** Where the next stage launches from. */
  start: Vec;
  /** Full paths of earlier stages today (rounded). */
  pastTrails: number[][];
  /** Total score if landed, otherwise null. */
  score: number | null;
  /** False until this Reddit user's first launch ever. */
  tutorialDone: boolean;
  /** Outcome of each stage played today, in order. */
  outcomes: StageOutcome[];
};

/**Assists the viewer's wrecks earned (any post) since they lost looked. */
export type Inbox = {
  assists: number;
  /** Most recent pilot who landed using one of the viewer's wrecks. */
  lastBy: string | null;
};

export type CommunityStats = {
  /** Players who launched at least once today. */
  players: number;
  landings: number;
};

export type FieldResponse = {
  type: 'field';
  postId: string;
  subredditName: string;
  username: string | null;
  dayKey: string;
  dayNumber: number;
  weekday: string;
  graveyard: boolean;
  field: Field;
  debris: Debris[];
  /** null when the viewer is logged out. */
  me: PlayerState | null;
  stats: CommunityStats;
  /** Unseen assists; null when logged out or nothing new. */
  inbox: Inbox | null;
};

export type LaunchRequest = { vx: number; vy: number };

export type LaunchResponse = {
  type: 'launch';
  stage: number;
  outcome: StageOutcome;
  /** Flat x,y pairs, rounded to 0.1, one per physics step. */
  path: number[];
  steps: number;
  /** The wreck this stage left behind, if any. */
  wreck: Debris | null;
  score: ScoreBreakdown | null;
  /** Usernames whose debris earned an assist from this landing. */
  assistsTo: string[];
  usedOwnWreck: boolean;
  me: PlayerState;
  debris: Debris[];
  stats: CommunityStats;
};

export type ErrorResponse = { type: 'error'; message: string };

export type LeaderRow = {
  /** 1-based position */
  rank: number;
  username: string;
  /** Today: points. Assists: count */
  value: number;
  /** Today board only: "ACE", "landed on launch 2", "no landing", ... */
  tag?: string;
};

export type Leaderboard = {
  top: LeaderRow[];
  /** The viewer's row, even when outside the top. null if not on the board. */
  me: LeaderRow | null;
  /** Everyone on the board. */
  total: number;
};

export type ResultResponse = {
  type: 'results';
  /** Everyone who launched today, by points. */
  today: Leaderboard;
  assists: Leaderboard;
  /** null when logged out. */
  streak: { current: number; best: number } | null;
  stats: CommunityStats;
};
