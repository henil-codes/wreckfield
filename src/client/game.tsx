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
import { STAGES_PER_DAY, type StageOutcome } from '../shared/physics';
import { fetchField, markInboxSeen, postLaunch } from './api';
import { Engine, IGNITION_MS } from './game/engine';
import { Results, type ShareContext } from './game/Results';

type Panel = {
  title: string;
  big: string | null;
  /** Short score items, e.g. "Precision +17". */
  chips: string[];
  lines: string[];
};

type Toast = { text: string; ms: number };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const INTRO_KEY = 'wreckfield:introSeen';

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberIntro(): void {
  try {
    localStorage.setItem(INTRO_KEY, '1');
  } catch {
    // private mode: the card just shows again next time
  }
}

function communityLine(s: CommunityStats): string {
  const pilots = s.players === 1 ? '1 pilot' : `${s.players} pilots`;
  return `${s.landings} landed · ${pilots} today`;
}

function donePanel(me: PlayerState, stats: CommunityStats): Panel {
  return me.landed
    ? {
        title: 'You landed today',
        big: me.score === null ? null : String(me.score),
        chips: [],
        lines: ['Come back tomorrow for a new field.', communityLine(stats)],
      }
    : {
        title: 'Out of launches',
        big: null,
        chips: [],
        lines: [
          'Your wrecks stay on the field.',
          'Every landing that uses one earns you an assist.',
          communityLine(stats),
        ],
      };
}

function resultPanel(res: LaunchResponse): Panel | null {
  if (res.outcome === 'landed' && res.score) {
    const s = res.score;
    const chips = [`Landing +${s.landing}`];
    if (s.precision > 0) chips.push(`Precision +${s.precision}`);
    if (s.slingshots > 0) chips.push(`Slingshots +${s.slingshots}`);
    if (s.stageBonus > 0)
      chips.push(
        `${res.stage === 1 ? 'Ace' : 'Launch'} bonus +${s.stageBonus}`
      );
    const lines: string[] = [];
    if (res.assistsTo.length > 0) {
      lines.push(`Assists to ${res.assistsTo.map((o) => `u/${o}`).join(', ')}`);
    }
    if (res.usedOwnWreck) lines.push('Your own wreck helped too');
    lines.push(communityLine(res.stats));
    return {
      title: res.stage === 1 ? 'ACE!' : `Landed on launch ${res.stage}`,
      big: String(s.total),
      chips,
      lines,
    };
  }
  if (res.me.stagesUsed >= STAGES_PER_DAY) return donePanel(res.me, res.stats);
  return null;
}

function missText(res: LaunchResponse, firstEver: boolean): string {
  const tag = res.wreck ? `: “${res.wreck.epitaph}”` : '';
  const head =
    res.outcome === 'crashed'
      ? `💥 Crashed${tag}`
      : res.outcome === 'lost'
        ? `🌀 Lost in space${tag}`
        : `⛽ Out of fuel${tag}`;
  const next =
    res.outcome === 'lost'
      ? 'Next launch starts from the same spot.'
      : 'Next launch starts here.';
  const teach = firstEver
    ? '\nYour wreck stays. If someone lands using it, you get the assist.'
    : '';
  return `${head}. ${next}${teach}`;
}

const ARCHETYPE_NAME: Record<string, string> = {
  gate: 'Gate',
  slingshot: 'Slingshot',
  maze: 'Maze',
  binary: 'Binary',
};

/** One dot per launch: green landed, red missed, ring = next, dim = unused. */
function StageDots({ me }: { me: PlayerState | null }) {
  const used = me?.stagesUsed ?? 0;
  const done = me ? me.landed || used >= STAGES_PER_DAY : false;
  const dots = [];
  for (let i = 0; i < STAGES_PER_DAY; i++) {
    let outcome: StageOutcome | null = null;
    if (me && i < used) {
      outcome =
        me.outcomes[i] ?? (me.landed && i === used - 1 ? 'landed' : 'crashed');
    }
    const cls =
      outcome === 'landed'
        ? 'bg-[#6bffa8] shadow-[0_0_8px_#6bffa8]'
        : outcome
          ? 'bg-[#ff6b7f]'
          : i === used && !done
            ? 'border-2 border-[#5cf2ff] animate-pulse'
            : 'border border-[#3a4270]';
    dots.push(<span key={i} className={`w-2.5 h-2.5 rounded-full ${cls}`} />);
  }
  return (
    <span className="flex items-center gap-1.5" aria-label="launches">
      {dots}
    </span>
  );
}

/** First-open explainer: the one idea that makes Wreckfield different. */
function IntroCard({ onClose }: { onClose: () => void }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#05060daa] px-4">
      <div className="w-[min(92vw,360px)] p-5 rounded-2xl bg-[#0b0f22f2] border border-[#2a3160] text-center shadow-[0_0_40px_#000]">
        <svg viewBox="0 0 240 120" className="w-full h-auto mb-3">
          <circle
            cx="205"
            cy="24"
            r="16"
            fill="none"
            stroke="#5cf2ff55"
            strokeWidth="2"
          />
          <circle cx="205" cy="24" r="9" fill="#5cf2ff66" />
          <circle cx="205" cy="24" r="4" fill="#e8fdff" />
          <circle cx="112" cy="70" r="18" fill="#ffaa3c33" />
          <rect
            x="106"
            y="64"
            width="12"
            height="12"
            fill="#ffd696"
            transform="rotate(45 112 70)"
          />
          <path
            d="M34 108 C 50 80, 70 70, 95 66 C 130 60, 150 92, 205 30"
            fill="none"
            stroke="#5cf2ff"
            strokeWidth="2.5"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <path
            d="M22 116 L34 108 L46 116"
            fill="none"
            stroke="#7d89c9"
            strokeWidth="3"
          />
          <text
            x="112"
            y="104"
            textAnchor="middle"
            fill="#ffdcb4"
            fontSize="11"
            fontWeight="600"
          >
            someone’s wreck
          </text>
        </svg>
        <h2 className="text-lg font-bold mb-2">Land on the beacon</h2>
        <p className="text-sm text-[#c9d1f5] mb-1.5">
          Drag to aim, then LAUNCH. You get <b>3 launches</b> a day.
        </p>
        <p className="text-sm text-[#c9d1f5] mb-1.5">
          Every crash stays on the field, and{' '}
          <b className="text-[#ffdcb4]">wrecks have gravity</b>.
        </p>
        <p className="text-sm text-[#c9d1f5] mb-4">
          Your wreck might be what gets the next pilot home.
        </p>
        <button
          className="px-8 py-2.5 rounded-full font-bold tracking-[0.14em] text-[#05060d] bg-[#5cf2ff] active:scale-95"
          onClick={onClose}
        >
          GOT IT
        </button>
      </div>
    </div>
  );
}

export const App = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const firstEverRef = useRef(false);
  const [data, setData] = useState<FieldResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [me, setMe] = useState<PlayerState | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);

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
        firstEverRef.current = me ? !me.tutorialDone : false;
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
          me: d.username,
        });
        const fresh = !me || (!me.tutorialDone && me.stagesUsed === 0);
        if (fresh && !introSeen()) setIntro(true);
        if (me && (me.landed || me.stagesUsed >= STAGES_PER_DAY)) {
          setPanel(donePanel(me, d.stats));
        } else if (me) {
          engine.setInputEnabled(true);
          if (!me.tutorialDone) {
            setToast({
              text: 'First launch only: the dotted curve shows where gravity takes you.',
              ms: 7000,
            });
          }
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
    setToast(null);
    engine.ignite();
    try {
      const [res] = await Promise.all([postLaunch(v), wait(IGNITION_MS)]);
      await engine.fly(res.path, res.steps);
      setMe(res.me);
      engine.setScene({
        field: data.field,
        debris: res.debris,
        start: res.me.start,
        pastTrails: res.me.pastTrails,
        tutorial: false,
        me: data.username,
      });
      const p = resultPanel(res);
      if (p) {
        setPanel(p);
        setPanelOpen(true);
      } else {
        setToast({ text: missText(res, firstEverRef.current), ms: 6500 });
        engine.setInputEnabled(true);
      }
      firstEverRef.current = false;
    } catch (e: unknown) {
      engine.cancelIgnite();
      engine.setInputEnabled(true);
      showToast(e instanceof Error ? e.message : 'Launch failed');
    } finally {
      setBusy(false);
    }
  }, [data, busy]);

  // Auto-hide the toast and the "while you were away" banner.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 8000);
    return () => clearTimeout(t);
  }, [banner]);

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
  const fieldName = data
    ? (ARCHETYPE_NAME[data.field.archetype] ?? data.field.archetype)
    : '';

  const launchLabel = !data
    ? 'LOADING…'
    : !me
      ? 'LOG IN TO PLAY'
      : busy
        ? 'LAUNCHING…'
        : armed
          ? 'LAUNCH'
          : 'DRAG TO AIM';

  return (
    <div
      className="fixed inset-0 bg-[#05060d] text-[#dfe6ff] select-none"
      onPointerDown={() => setToast(null)}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full touch-none"
      />

      {/* Top bar: one line, never wraps. */}
      <div className="absolute top-0 inset-x-0 h-10 px-4 flex items-center justify-between text-[13px] font-bold tracking-[0.14em] pointer-events-none">
        {error ? (
          <span className="tracking-normal font-semibold text-[#ff9aa8] truncate">
            {error}
          </span>
        ) : (
          <>
            <span className="truncate">
              {fieldName.toUpperCase()}
              {data?.graveyard && (
                <span className="text-[#ffcf6b]"> · GRAVEYARD</span>
              )}
            </span>
            <StageDots me={me} />
          </>
        )}
      </div>

      {toast && !panel && (
        <div className="absolute top-11 left-1/2 -translate-x-1/2 w-[min(92vw,420px)] px-4 py-2 rounded-xl bg-[#0b0f22e6] border border-[#2a3160] text-center text-[13px] leading-snug whitespace-pre-line pointer-events-none">
          {toast.text}
        </div>
      )}

      {banner && (
        <button
          className="absolute top-11 left-1/2 -translate-x-1/2 w-[min(92vw,420px)] px-4 py-2 rounded-xl text-[13px] font-semibold text-[#05060d] bg-[#ffcf6b] shadow-[0_0_24px_#ffcf6b66]"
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
          className={`absolute left-1/2 bottom-5 -translate-x-1/2 min-w-[220px] px-10 py-3.5 whitespace-nowrap rounded-full font-extrabold text-lg tracking-[0.18em] transition-all active:scale-95 ${
            armed && !busy
              ? 'text-[#05060d] bg-[#5cf2ff] shadow-[0_0_24px_#5cf2ff99]'
              : 'text-[#5cf2ffaa] bg-transparent border-2 border-[#5cf2ff55]'
          }`}
          disabled={!armed || busy}
          onClick={() => void launch()}
        >
          {launchLabel}
        </button>
      )}

      {panel && panelOpen && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(92vw,380px)] max-h-[88vh] overflow-y-auto p-5 rounded-2xl bg-[#0b0f22ee] border border-[#2a3160] text-center shadow-[0_0_40px_#000]">
          <h2 className="text-[22px] font-bold">{panel.title}</h2>
          {panel.big && (
            <p className="text-[40px] leading-tight font-extrabold text-[#5cf2ff]">
              {panel.big}
            </p>
          )}
          {panel.chips.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1.5 my-2">
              {panel.chips.map((c) => (
                <span
                  key={c}
                  className="px-2.5 py-1 rounded-full bg-[#141a36] text-[12px] text-[#c9d1f5]"
                >
                  {c}
                </span>
              ))}
            </div>
          )}
          {panel.lines.map((l) => (
            <p key={l} className="my-1 text-[#aab4e8] text-sm">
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

      {intro && (
        <IntroCard
          onClose={() => {
            rememberIntro();
            setIntro(false);
          }}
        />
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
