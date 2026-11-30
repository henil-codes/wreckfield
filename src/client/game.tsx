import './index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type {
  CommunityStats,
  FieldResponse,
  LaunchResponse,
  PlayerState,
} from '../shared/api';
import { dayLabel } from '../shared/daily';
import { STAGES_PER_DAY } from '../shared/physics';
import { fetchField, markInboxSeen, postLaunch } from './api';
import { Engine, IGNITION_MS } from './game/engine';
import { Results, type ShareContext } from './game/Results';

type Panel = { title: string; big: string | null; lines: string[] };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const AIM_HINT = 'Drag anywhere to aim, then LAUNCH';

function communityLine(s: CommunityStats): string {
  const pilots = s.players === 1 ? '1 pilot': `${s.players} pilots`
  return `${s.landings} landed · ${s.players} pilots today`;
}

function donePanel(me: PlayerState, stats: CommunityStats): Panel {
  return me.landed
    ? {
        title: 'You landed today',
        big: me.score === null ? null : String(me.score),
        lines: ['Come back tomorrow for a new field.', communityLine(stats)],
      }
    : {
        title: 'Your probe is spent',
        big: null,
        lines: [
          "Your debris is now part of today's field.",
          'Every landing that uses it earns you an assist.',
          communityLine(stats),
        ],
      };
}

function resultPanel(res: LaunchResponse): Panel | null {
  if (res.outcome === 'landed' && res.score) {
    const s = res.score;
    const lines = [
      `landing ${s.landing} · precision ${s.precision} · slingshots ${s.slingshots} · stage bonus ${s.stageBonus}`,
    ];
    if (res.assistsTo.length > 0) {
      lines.push(
        `Assists earned by ${res.assistsTo.map((o) => `u/${o}`).join(', ')}`
      );
    }
    if (res.usedOwnWreck)
      lines.push('Your own wreck helped too (no points for yourself)');
    lines.push(communityLine(res.stats));
    return {
      title: res.stage === 1 ? 'ACE' : `Landed on stage ${res.stage}`,
      big: String(s.total),
      lines,
    };
  }
  if (res.me.stagesUsed >= STAGES_PER_DAY) return donePanel(res.me, res.stats);
  return null;
}

function missNote(res: LaunchResponse): string {
  const why =
    res.outcome === 'crashed'
      ? 'Crashed'
      : res.outcome === 'lost'
        ? 'Lost in space'
        : 'Out of fuel';
  const tag = res.wreck ? ` “${res.wreck.epitaph}”` : '';
  const next = res.me.stagesUsed + 1;
  return res.outcome === 'lost'
    ? `${why}${tag}. Stage ${next} restarts where the last one began`
    : `${why}${tag}. Stage ${next} launches from here`;
}

export const App = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [data, setData] = useState<FieldResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(AIM_HINT);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [me, setMe] = useState<PlayerState | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Create the canvas engine once, then load today's field.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new Engine(canvas, setArmed);
    engineRef.current = engine;
    let alive = true;

    fetchField()
      .then((d) => {
        if (!alive) return;
        setData(d);
        const me = d.me;
        setMe(me);
        if (d.inbox) {
          const n = d.inbox.assists;
          const by = d.inbox.lastBy ? ` (latest: u/${d.inbox.lastBy})` : '';
          setBanner(
            `While you were away, your wrecks helped ${n} ${n === 1 ? 'pilot' : 'pilots'} land${by}`
          );
          void markInboxSeen().catch(() => undefined);
        }
        engine.setScene({
          field: d.field,
          debris: d.debris,
          start: me ? me.start : d.field.launcher,
          pastTrails: me ? me.pastTrails : [],
          tutorial: me ? !me.tutorialDone : false,
        });
        if (!me) {
          setNote('Log in to Reddit to launch');
        } else if (me.landed || me.stagesUsed >= STAGES_PER_DAY) {
          setPanel(donePanel(me, d.stats));
        } else {
          engine.setInputEnabled(true);
          if (!me.tutorialDone)
            setNote(
              'First launch: the dotted curve shows gravity. Only this once!'
            );
        }
      })
      .catch((e: unknown) => {
        if (alive)
          setError(e instanceof Error ? e.message : 'Could not load the field');
      });

    return () => {
      alive = false;
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const launch = useCallback(async () => {
    const engine = engineRef.current;
    const v = engine?.currentLaunch();
    if (!engine || !v || !data || busy) return;
    setBusy(true);
    setArmed(false);
    engine.ignite();
    try {
      const [res] = await Promise.all([postLaunch(v), wait(IGNITION_MS)]);
      setNote(`Stage ${res.stage} away`);
      await engine.fly(res.path, res.steps);
      setMe(res.me);
      engine.setScene({
        field: data.field,
        debris: res.debris,
        start: res.me.start,
        pastTrails: res.me.pastTrails,
        tutorial: false,
      });
      const p = resultPanel(res);
      if (p) {
        setPanel(p);
      } else {
        setNote(missNote(res));
        engine.setInputEnabled(true);
      }
    } catch (e: unknown) {
      engine.cancelIgnite();
      engine.setInputEnabled(true);
      showToast(e instanceof Error ? e.message : 'Launch failed');
    } finally {
      setBusy(false);
    }
  }, [data, busy]);

  // Hide the "while you were away" banner after a few seconds.
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 8000);
    return () => clearTimeout(t);
  }, [banner]);
  const stage = me ? Math.min(me.stagesUsed + 1, STAGES_PER_DAY) : 1;
  const share: ShareContext | null =
    data && me
      ? {
          dayNumber: data.dayNumber,
          weekday: data.weekday,
          outcomes: me.outcomes,
          score: me.score,
          subredditName: data.subredditName,
        }
      : null;
  const header = data
    ? `${dayLabel(data.dayNumber)} · ${data.field.archetype.toUpperCase()}${data.graveyard ? ' · GRAVEYARD SUNDAY' : ''}`
    : 'Wreckfield';

  return (
    <div className="fixed inset-0 bg-[#05060d] text-[#dfe6ff] select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full touch-none"
      />

      <div className="absolute top-2 inset-x-0 px-3 text-center text-[13px] font-semibold tracking-wide pointer-events-none [text-shadow:0_0_8px_#000]">
        {error ?? `${header} · stage ${stage}/${STAGES_PER_DAY} — ${note}`}
      </div>

      {banner && (
        <button
          className="absolute top-9 left-1/2 -translate-x-1/2 w-[min(92vw, 420px)] px-4 rounded-xl text-[13px] font-semibold text-[#05060d] shadow-[0_0_24px_#ffcf6b66]"
          onClick={() => setBanner(null)}
        >
          ★ {banner}
        </button>
      )}

      {panel && !panelOpen && (
        <button
          className="absolute left-1/2 bottom-5 -translate-x-1/2 px-8 py-3 rounded-full font-bold tracking-[0.14em] border border-[#5cf2ff] text-[#5cf2ff] bg-[#05060dcc]"
          onClick={() => setPanelOpen(true)}
        >
          RESULTS
        </button>
      )}

      {!panel && (
        <button
          className="absolute left-1/2 bottom-5 -translate-x-1/2 px-11 py-3.5 rounded-full font-extrabold text-lg tracking-[0.18em] text-[#05060d] bg-[#5cf2ff] shadow-[0_0_24px_#5cf2ff99] disabled:opacity-25 disabled:shadow-none transition-opacity active:scale-95"
          disabled={!armed || busy}
          onClick={() => void launch()}
        >
          LAUNCH
        </button>
      )}

      {panel && panelOpen && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(92vw,380px)] max-h-[88vh] overflow-y-auto p-5 rounded-2xl bg-[#0b0f22ee] border border-[#2a3160] text-center shadow-[0_0_40px_#000]">
          <h2 className="text-[22px] font-bold mb-2">{panel.title}</h2>
          {panel.big && (
            <p className="text-[34px] font-extrabold text-[#5cf2ff]">
              {panel.big}
            </p>
          )}
          {panel.lines.map((l) => (
            <p key={l} className="my-1.5 text-[#aab4e8] text-sm">
              {l}
            </p>
          ))}
          <Results share={share} />
          <button
            className="mt-3 px-4 py-2 rounded-full border border-[#5cf2ff] text-[#5cf2ff] text-sm"
            onClick={() => setPanelOpen(false)}
          >
            View the field
          </button>
        </div>
      )}
    </div>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
