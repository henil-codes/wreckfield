import { useEffect, useState } from 'react';
import { showToast } from '@devvit/web/client';
import type { LeaderRow, Leaderboard, ResultResponse } from '../../shared/api';
import { decodePilotRank } from '../../shared/physics';
import { shareText, type ShareInput } from '../../shared/share.ts';
import { fetchResult } from '../api';

/** Everything shareText needs except the assists count (read from the board) */
export type ShareContext = Omit<ShareInput, 'assists'>;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type Tab = 'pilots' | 'assists';

function pilotText(value: number): string {
  const { stagesUsed, precision } = decodePilotRank(value);
  const how = stagesUsed === 1 ? 'ACE' : `${stagesUsed} launches`;
  return `${how} · precision ${precision}`;
}

function assistText(value: number): string {
  return value === 1 ? '1 assist' : `${value} assists`;
}

function Row({
  row,
  text,
  mine,
}: {
  row: LeaderRow;
  text: string;
  mine: boolean;
}) {
  return (
    <li
      className={`flex items-baseline gap-2 px-2 py-1 rounded-md text-[13px] ${
        mine ? 'bg-[#5cf2ff1f] text-[#5cf2ff]' : 'text-[#c9d1f5]'
      }`}
    >
      <span className="w-6 text-right tabular-nums opacity-70">{row.rank}</span>
      <span className="flex-1 truncate text-left">u/{row.username}</span>
      <span className="tabular-nums whitespace-nowrap opacity-90">{text}</span>
    </li>
  );
}

function Board({
  board,
  format,
  empty,
}: {
  board: Leaderboard;
  format: (value: number) => string;
  empty: string;
}) {
  if (board.top.length === 0) {
    return <p className="py-4 text-sm text-[#8790C0]">{empty}</p>;
  }
  const me = board.me;
  const meInTop =
    me !== null && board.top.some((r) => r.username === me.username);
  return (
    <ol className="flex flex-col gap-0.5">
      {board.top.map((r) => (
        <Row
          key={r.username}
          row={r}
          text={format(r.value)}
          mine={r.username === me?.username}
        />
      ))}
      {me && !meInTop && (
        <>
          <li className="text-center text-[#5a6290] leading-3">⋯</li>
          <Row row={me} text={format(me.value)} mine />
        </>
      )}
    </ol>
  );
}

/** Today's leaderbords and the viewer's streak. Fetches when shown. */
export function Results({ share }: { share: ShareContext | null }) {
  const [data, setData] = useState<ResultResponse | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>('pilots');

  useEffect(() => {
    let alive = true;
    fetchResult()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return (
      <p className="mt-3 text-xs text-[#8790c0]">Leaderboards unavailable</p>
    );
  }
  if (!data) {
    return (
      <p className="mt-3 text-xs text-[#8790c0]">Loading leaderboards...</p>
    );
  }

  const streak = data.streak;
  const tabClass = (t: Tab) =>
    `flex-1 py-1.5 rounded-full text-xs font-bold tracking-[0.12em] ${
      tab === t ? 'bg-[#5cf2ff] text-[#05060d]' : 'text-[#8790c0]'
    }`;

  return (
    <div className="mt-4 text-left">
      {streak && streak.current > 0 && (
        <p className="mb-3 text-center text-sm text-[#ffcf6b]">
          {streak.current === 1
            ? 'Day 1 of your streak'
            : `Day ${streak.current} of your streak`}
          {streak.best > streak.current && ` · best ${streak.best}`}
        </p>
      )}
      <div className="flex gap-1 p-1 mb-2 rounded-full bg-[#141a36]">
        <button className={tabClass('pilots')} onClick={() => setTab('pilots')}>
          PILOTS
        </button>
        <button
          className={tabClass('assists')}
          onClick={() => setTab('assists')}
        >
          ASSISTS
        </button>
      </div>
      {tab === 'pilots' ? (
        <Board
          board={data.pilots}
          format={pilotText}
          empty="Nobody has landed yet. Be the first."
        />
      ) : (
        <Board
          board={data.assists}
          format={assistText}
          empty="No assists yet. Every wreck is a chance to help someone land."
        />
      )}
      <p className="mt-2 text-center text-[11px] text-[#5a6290]">
        {tab === 'pilots'
          ? 'Fewest launches first, then the softest landing'
          : 'Landings that bent around your wrecks'}
      </p>
      {share && share.outcomes.length > 0 && (
        <button
          className="mt-4 w-full py-2.5 rounded-full font-bold tracking-[0.14em] text-sm text-[#05060d] bg-[#ffcf6b] active:scale-95"
          onClick={() => {
            const text = shareText({
              ...share,
              assists: data.assists.me?.value ?? 0,
            });
            void copyText(text).then((ok) =>
              showToast(
                ok
                  ? 'Result copied. Paste it in the comments!'
                  : 'Could not copy on this device'
              )
            );
          }}
        >
          SHARE RESULT
        </button>
      )}
    </div>
  );
}
