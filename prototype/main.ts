import {
  ARCHETYPES,
  BEACON_CAPTURE_RADIUS,
  DEBRIS_PULSE_RADIUS,
  DEFAULT_POPULATION,
  DT,
  MAX_STEPS,
  STAGES_PER_DAY,
  TUTORIAL_GUIDE_FRACTION,
  addDebris,
  decayDebris,
  generateField,
  launchFromDrag,
  launchPower,
  mulberry32,
  placeWreck,
  playBotRun,
  scoreRun,
  simulateStage,
  usedDebris,
  type Archetype,
  type Debris,
  type Field,
  type StageResult,
  type Vec,
} from '../src/shared/physics';
import { epitaphFor } from '../src/shared/epitaphs.ts';
import { fitView, render, toWorld, type View } from './render.ts';

const ME = 'you';
const IGNITION_MS = 400;
const TRAIL_STEPS = 90;
const TUTORIAL_KEY = 'wreckfield:tutorialDone';
const AIM_HINT = 'Drag anywhere to aim, release, then LAUNCH';

function el<T extends HTMLElement>(
  id: string,
  ctor: { new (): T; prototype: T }
): T {
  const e = document.getElementById(id);
  if (!(e instanceof ctor)) throw new Error(`#${id} missing or wrong type`);
  return e;
}

const canvas = el('field', HTMLCanvasElement);
const hud = el('hud', HTMLDivElement);
const panel = el('panel', HTMLDivElement);
const launchBtn = el('launch', HTMLButtonElement);
const seedInput = el('seed', HTMLInputElement);
const archSelect = el('arch', HTMLSelectElement);
const sundayBox = el('sunday', HTMLInputElement);
const zonesBox = el('zones', HTMLInputElement);
const maybeCtx = canvas.getContext('2d');
if (!maybeCtx) throw new Error('2D canvas unsupported');
const ctx = maybeCtx;

// ---------------Tutorial flag-----------------
// Prototype only: in the real game the server remembers this per Reddit user.
function tutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return false;
  }
}
function setTutorialDone(done: boolean): void {
  try {
    if (done) localStorage.setItem(TUTORIAL_KEY, '1');
    else localStorage.removeItem(TUTORIAL_KEY);
  } catch {
    // Storage blocked: the tutorial just shows again next time.
  }
}

type Phase = 'aim' | 'ignite' | 'fly' | 'over';

type State = {
  field: Field;
  debris: Debris[];
  pulses: Map<string, number>;
  phase: Phase;
  stage: number;
  start: Vec;
  dragFrom: Vec | null;
  launch: Vec | null;
  /** Curved guide, only while `tutorial` is true. */
  ghost: number[] | null;
  /** True until the player's first launch ever. */
  tutorial: boolean;
  /** Full paths of earlier stages today. */
  pastTrails: number[][];
  flight: { result: StageResult; t: number } | null;
  igniteT: number;
  probe: Vec;
  note: string;
  botCount: number;
};

function isArchetype(v: string): v is Archetype {
  return ARCHETYPES.some((a) => a === v);
}

const params = new URLSearchParams(location.search);
const initialSeed =
  params.get('seed') ?? `proto:${new Date().toISOString().slice(0, 10)}`;
const initialArch = params.get('arch') ?? 'slingshot';
seedInput.value = initialSeed;
archSelect.value = isArchetype(initialArch) ? initialArch : 'slingshot';

const firstField = generateField(
  seedInput.value,
  isArchetype(archSelect.value) ? archSelect.value : 'slingshot'
);
const S: State = {
  field: firstField,
  debris: [],
  pulses: new Map(),
  phase: 'aim',
  stage: 1,
  start: firstField.launcher,
  dragFrom: null,
  launch: null,
  ghost: null,
  tutorial: !tutorialDone(),
  pastTrails: [],
  flight: null,
  igniteT: 0,
  probe: firstField.launcher,
  note: AIM_HINT,
  botCount: 0,
};

function newField(): void {
  const arch = isArchetype(archSelect.value) ? archSelect.value : 'slingshot';
  S.field = generateField(seedInput.value || 'proto', arch);
  S.debris = [];
  resetDay();
}

function resetDay(): void {
  S.phase = 'aim';
  S.stage = 1;
  S.start = S.field.launcher;
  S.probe = S.field.launcher;
  S.pastTrails = [];
  S.flight = null;
  S.ghost = null;
  S.launch = null;
  S.note = AIM_HINT;
  panel.hidden = true;
  launchBtn.disabled = true;
}

// ------------Input---------------
let view: View = fitView(1, 1, 1);

function eventWorld(e: PointerEvent): Vec {
  const r = canvas.getBoundingClientRect();
  return toWorld(view, e.clientX - r.left, e.clientY - r.top);
}

canvas.addEventListener('pointerdown', (e) => {
  if (S.phase !== 'aim') return;
  canvas.setPointerCapture(e.pointerId);
  S.dragFrom = eventWorld(e);
});

canvas.addEventListener('pointermove', (e) => {
  if (!S.dragFrom || S.phase !== 'aim') return;
  const cur = eventWorld(e);
  const pull = { x: S.dragFrom.x - cur.x, y: S.dragFrom.y - cur.y };
  if (Math.hypot(pull.x, pull.y) < 10) {
    S.launch = null;
    S.ghost = null;
    launchBtn.disabled = true;
    return;
  }
  S.launch = launchFromDrag(pull);
  // Only the very first launch ever gets to see gravity.
  S.ghost = S.tutorial
    ? simulateStage(
        S.field,
        S.debris,
        S.start,
        S.launch,
        Math.floor(MAX_STEPS * TUTORIAL_GUIDE_FRACTION)
      ).path
    : null;
  launchBtn.disabled = false;
});

const endDrag = (): void => {
  S.dragFrom = null;
};

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

launchBtn.addEventListener('click', () => {
  if (S.phase !== 'aim' || !S.launch) return;
  // In the real game this is the POST /api/launch round trip, hidden by ignition.
  S.debris = decayDebris(S.debris, sundayBox.checked);
  const result = simulateStage(S.field, S.debris, S.start, S.launch);
  S.flight = { result, t: 0 };
  if (S.tutorial) {
    S.tutorial = false;
    setTutorialDone(true);
  }
  S.phase = 'ignite';
  S.igniteT = 0;
  S.ghost = null;
  launchBtn.disabled = true;
  S.note = `Stage ${S.stage} away`;
});

el('newField', HTMLButtonElement).addEventListener('click', newField);
el('resetDay', HTMLButtonElement).addEventListener('click', resetDay);
el('clear', HTMLButtonElement).addEventListener('click', () => {
  S.debris = [];
});
el('tutorial', HTMLButtonElement).addEventListener('click', () => {
  setTutorialDone(false);
  S.tutorial = true;
  resetDay();
});
el('bots', HTMLButtonElement).addEventListener('click', () => {
  const rng = mulberry32(Date.now());
  for (let i = 0; i < 20; i++) {
    const profile = DEFAULT_POPULATION[i % DEFAULT_POPULATION.length];
    if (!profile) continue;
    S.botCount++;
    const run = playBotRun(
      S.field,
      S.debris,
      rng,
      profile,
      `bot_${S.botCount}`,
      sundayBox.checked
    );
    S.debris = run.debris;
  }
});
archSelect.addEventListener('change', newField);

//------------Stage resolution----------------
function endStage(result: StageResult): void {
  S.flight = null;
  if (result.outcome === 'landed') {
    const others = usedDebris(result, S.debris, ME);
    const usedOwnWreck =
      usedDebris(result, S.debris, null).length > others.length;
    const score = scoreRun({
      landed: true,
      stagesUsed: S.stage,
      landingSpeed: result.landingSpeed,
      slingshots: others.length,
    });
    const owners = others
      .map((id) => S.debris.find((d) => d.id === id)?.owner)
      .filter((o): o is string => o !== undefined);
    const lines: string[] = [];
    if (owners.length > 0) {
      lines.push(`Assists earned by ${owners.map((o) => `u/${o}`).join(', ')}`);
    }
    if (usedOwnWreck)
      lines.push('Your own wreck helped too (no points for yourself)');
    S.phase = 'over';
    S.probe = S.field.beacon;
    showPanel(
      S.stage === 1 ? 'ACE' : `Landed on stage ${S.stage}`,
      `<p class="big">${score.total}</p>
        <p>landing ${score.landing} · precision ${score.precision} · slingshots ${score.slingshots} · stage bonus ${score.stageBonus}</p>
        ${lines.map((l) => `<p>${l}</p>`).join('')}`
    );
    return;
  }

  S.pastTrails.push(result.path);

  const wreck = result.wreck ? placeWreck(S.field, result.wreck) : null;
  let epitaph = '';
  if (wreck) {
    const id = `${ME}:${Date.now()}:${S.stage}`;
    epitaph = epitaphFor(result.outcome, id);
    S.debris = addDebris(S.debris, {
      id,
      x: wreck.x,
      y: wreck.y,
      owner: ME,
      epitaph,
      strength: 1,
    });
  }

  const why =
    result.outcome === 'crashed'
      ? 'Crashed'
      : result.outcome === 'lost'
        ? 'Lost in space'
        : 'Out of fuel';
  const tag = epitaph ? ` “${epitaph}”` : '';

  if (S.stage >= STAGES_PER_DAY) {
    S.phase = 'over';
    showPanel(
      'Your probe is spent',
      `<p>Your debris is now part of today's field.</p>
       <p>Every landing that uses it earns you an assist.</p>`
    );
    return;
  }
  S.stage++;
  S.start = result.next;
  S.probe = result.next;
  S.phase = 'aim';
  S.note =
    result.outcome === 'lost'
      ? `${why}${tag}. Stage ${S.stage} restarts from where the last one began`
      : `${why}${tag}. Stage ${S.stage} launches from here`;
}

function showPanel(title: string, html: string): void {
  panel.innerHTML = `<h2>${title}</h2>${html}<button id="again">Reset my day</button>`;
  panel.hidden = false;
  el('again', HTMLButtonElement).addEventListener('click', resetDay);
}

// ---------------Loop-----------------
function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Leave room for the HUD on top and the LAUNCH button at the bottom
  const top = 44;
  const bottom = 84;
  const v = fitView(w, h - top - bottom, dpr);
  view = { ...v, oy: v.oy + top };
}

window.addEventListener('resize', resize);
resize();

function pointAt(path: readonly number[], t: number): Vec {
  const n = path.length / 2 - 1;
  const i = Math.min(Math.floor(t), n);
  const j = Math.min(i + 1, n);
  const f = Math.min(t - i, 1);
  const x0 = path[2 * i] ?? 0;
  const y0 = path[2 * i + 1] ?? 0;
  return {
    x: x0 + ((path[2 * j] ?? x0) - x0) * f,
    y: y0 + ((path[2 * j + 1] ?? y0) - y0) * f,
  };
}

let last = performance.now();
let clock = 0;

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock += dt;

  for (const [id, p] of S.pulses) {
    const next = p - dt * 1.8;
    if (next <= 0) S.pulses.delete(id);
    else S.pulses.set(id, next);
  }

  let trail: number[] = [];
  if (S.phase === 'ignite') {
    S.igniteT += (dt * 1000) / IGNITION_MS;
    if (S.igniteT >= 1) S.phase = 'fly';
  } else if (S.phase === 'fly' && S.flight) {
    const { result } = S.flight;
    const pos = pointAt(result.path, S.flight.t);
    // Slow motion near the beacon.
    const db = Math.hypot(pos.x - S.field.beacon.x, pos.y - S.field.beacon.y);
    const near = Math.min(Math.max((db - BEACON_CAPTURE_RADIUS) / 260, 0), 1);
    const timeScale = 0.25 + 0.75 * near;
    S.flight.t += (dt / DT) * timeScale;
    S.probe = pos;
    // Debris pulses when it's bending you.
    for (const d of S.debris) {
      const dd = Math.hypot(d.x - pos.x, d.y - pos.y);
      if (dd < DEBRIS_PULSE_RADIUS) {
        const v = 1 - dd / DEBRIS_PULSE_RADIUS;
        if (v > (S.pulses.get(d.id) ?? 0)) S.pulses.set(d.id, v);
      }
    }
    const i = Math.floor(S.flight.t);
    trail = result.path.slice(
      Math.max(0, i - TRAIL_STEPS) * 2,
      Math.min(i, result.steps) * 2 + 2
    );
    if (S.flight.t >= result.steps) endStage(result);
  }

  const note =
    S.tutorial && S.phase === 'aim'
      ? 'First launch: the dotted curve shows gravity. Only this once!'
      : S.note;
  const debrisNote = `${S.debris.length} debris${sundayBox.checked ? ' · Graveyard Sunday' : ''}`;
  hud.textContent = `${S.field.archetype.toUpperCase()} · stage ${S.stage}/${STAGES_PER_DAY} · ${debrisNote} — ${note}`;

  const aim =
    S.phase === 'aim' && S.launch
      ? { from: S.start, v: S.launch, power: launchPower(S.launch) }
      : null;

  render(ctx, view, {
    field: S.field,
    debris: S.debris,
    pulses: S.pulses,
    ghost: S.phase === 'aim' ? S.ghost : null,
    pastTrails: S.pastTrails,
    trail,
    probe: S.probe,
    aim,
    ignite: S.phase === 'ignite' ? S.igniteT : null,
    showZones: zonesBox.checked,
    time: clock,
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
