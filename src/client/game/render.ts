import {
  BEACON_CAPTURE_RADIUS,
  NO_WRECK_BEACON,
  NO_WRECK_LAUNCHER,
  WORLD_H,
  WORLD_W,
  rngFromString,
  type Debris,
  type Field,
  type Vec,
} from '../../shared/physics';

export type View = { scale: number; ox: number; oy: number; dpr: number };

export type Scene = {
  field: Field;
  debris: readonly Debris[];
  /** debris id -> 0..1 glow, decays each frame */
  pulses: ReadonlyMap<string, number>;
  /** Curved guide: only on a player's first launch ever (tutorial). */
  ghost: readonly number[] | null;
  /** Full paths of this player's earlier stages today, drawn faintly. */
  pastTrails: readonly (readonly number[])[];
  /** flat x, y pairs, oldest first */
  trail: readonly number[];
  probe: Vec | null;
  aim: { from: Vec; v: Vec; power: number } | null;
  /** 0..1 during the ignition animation, otherwise null */
  ignite: number | null;
  showZones: boolean;
  time: number;
  /** Debris ids whose name + epitaph label is shown. */
  labels: ReadonlySet<string>;
  /** Viewer's username, to mark their own wrecks. */
  me: string | null;
  /** First-timer hints on the field: LAND HERE, gravity, no walls. */
  coach: boolean;
  /** Animated "drag down to aim" hand(until the first touch) */
  hand: boolean;
};

const PLANET_HUES = [265, 200, 330, 25, 160, 45];

export function fitView(cssW: number, cssH: number, dpr: number): View {
  const scale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
  return {
    scale,
    ox: (cssW - WORLD_W * scale) / 2,
    oy: (cssH - WORLD_H * scale) / 2,
    dpr,
  };
}

export function toWorld(view: View, sx: number, sy: number): Vec {
  return { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
}

type Star = { x: number; y: number; r: number; a: number };
let starCache: { seed: string; stars: Star[] } | null = null;

function stars(seed: string): Star[] {
  if (starCache?.seed === seed) return starCache.stars;
  const rng = rngFromString(`${seed}:stars`);
  const out: Star[] = [];
  for (let i = 0; i < 220; i++) {
    out.push({
      x: rng() * WORLD_W,
      y: rng() * WORLD_H,
      r: 0.6 + rng() * 1.8,
      a: 0.2 + rng() * 0.6,
    });
  }
  starCache = { seed, stars: out };
  return out;
}

export function render(
  ctx: CanvasRenderingContext2D,
  view: View,
  s: Scene
): void {
  const { canvas } = ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05060d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const k = view.dpr * view.scale;
  ctx.setTransform(k, 0, 0, k, view.ox * view.dpr, view.oy * view.dpr);
  /** world units per css pixel, for constant-size strokes and text */
  const px = 1 / view.scale;

  // Arena + stars
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  bg.addColorStop(0, '#0a0b22');
  bg.addColorStop(1, '#04050c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (const st of stars(s.field.seed)) {
    ctx.globalAlpha = st.a;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(st.x, st.y, st.r, st.r);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#1b2150';
  ctx.lineWidth = 2 * px;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);

  if (s.showZones) {
    ctx.setLineDash([6 * px, 6 * px]);
    ctx.strokeStyle = '#ff5c8a55';
    circle(ctx, s.field.beacon, NO_WRECK_BEACON);
    ctx.stroke();
    circle(ctx, s.field.launcher, NO_WRECK_LAUNCHER);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Planets
  s.field.planets.forEach((p, i) => {
    const hue = PLANET_HUES[i % PLANET_HUES.length] ?? 200;
    const glow = ctx.createRadialGradient(
      p.x,
      p.y,
      p.r * 0.8,
      p.x,
      p.y,
      p.r * 1.9
    );
    glow.addColorStop(0, `hsla(${hue}, 90%, 60%, 0.25)`);
    glow.addColorStop(1, `hsla(${hue}, 90%, 60%, 0)`);
    ctx.fillStyle = glow;
    circle(ctx, p, p.r * 1.9);
    ctx.fill();
    const body = ctx.createRadialGradient(
      p.x - p.r * 0.35,
      p.y - p.r * 0.35,
      p.r * 0.1,
      p.x,
      p.y,
      p.r
    );
    body.addColorStop(0, `hsl(${hue}, 70%, 62%)`);
    body.addColorStop(1, `hsl(${hue}, 60%, 18%)`);
    ctx.fillStyle = body;
    circle(ctx, p, p.r);
    ctx.fill();

    // Gravity rings, only while first-timer hints are showing.
    ctx.lineWidth = 1.5 * px;
    for (let ring = 0; s.coach && ring < 2; ring++) {
      const t = (s.time * 0.35 + ring / 2 + i * 0.13) % 1;
      ctx.strokeStyle = `hsla(${hue}, 90%, 70%, ${0.28 * t})`;
      circle(ctx, p, p.r * (1.15 + 1.1 * (1 - t)));
      ctx.stroke();
    }
  });

  // Beacon
  const b = s.field.beacon;
  const beat = 0.5 + 0.5 * Math.sin(s.time * 3);
  for (let ring = 0; ring < 3; ring++) {
    const t = (s.time * 0.6 + ring / 3) % 1;
    ctx.strokeStyle = `rgba(92, 242, 255, ${0.5 * (1 - t)})`;
    ctx.lineWidth = 2 * px;
    circle(ctx, b, BEACON_CAPTURE_RADIUS + t * 70);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(92, 242, 255, ${0.35 + 0.25 * beat})`;
  circle(ctx, b, BEACON_CAPTURE_RADIUS);
  ctx.fill();
  ctx.fillStyle = '#e8fdff';
  circle(ctx, b, 8);
  ctx.fill();

  // Launch pad
  const l = s.field.launcher;
  ctx.strokeStyle = '#7d89c9';
  ctx.lineWidth = 3 * px;
  ctx.beginPath();
  ctx.moveTo(l.x - 30, l.y + 18);
  ctx.lineTo(l.x, l.y + 4);
  ctx.lineTo(l.x + 30, l.y + 18);
  ctx.stroke();

  // Debris (labels are drawn last, on top of everything)
  for (const d of s.debris) {
    const pulse = s.pulses.get(d.id) ?? 0;
    const a = 0.35 + 0.65 * d.strength;
    const size = 6 + 5 * d.strength;
    const glowR = size * (2.4 + 2.5 * pulse);
    const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, glowR);
    g.addColorStop(0, `rgba(255, 170, 60, ${0.55 * a + 0.4 * pulse})`);
    g.addColorStop(1, `rgba(255, 170, 60, 0)`);
    ctx.fillStyle = g;
    circle(ctx, d, glowR);
    ctx.fill();
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(0.785 + d.x * 0.01);
    ctx.fillStyle = `rgba(255, 214, 150, ${a})`;
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }

  // Earlier stages today: faint full paths, so a miss teaches you the gravity.
  if (s.pastTrails.length > 0) {
    ctx.strokeStyle = 'rgba(160, 175, 255, 0.22)';
    ctx.lineWidth = 1.5 * px;
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    for (const t of s.pastTrails) {
      if (t.length < 4) continue;
      polyline(ctx, t, 0, t.length);
      ctx.stroke();
    }
  }

  // Ghost guide (tutorial only)
  if (s.ghost && s.ghost.length > 3) {
    ctx.strokeStyle = 'rgba(92, 242, 255, 0.55)';
    ctx.lineWidth = 2.5 * px;
    ctx.setLineDash([2 * px, 8 * px]);
    ctx.lineCap = 'round';
    polyline(ctx, s.ghost, 0, s.ghost.length);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Aim: straight line only (direction + power). No gravity shown.
  if (s.aim) {
    const { from, v, power } = s.aim;
    const n = Math.hypot(v.x, v.y) || 1;
    const ux = v.x / n;
    const uy = v.y / n;
    const color = `hsl(${190 - 150 * power}, 100%, 65%)`;
    // Long faint direction line
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5 * px;
    ctx.setLineDash([10 * px, 8 * px]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(from.x + ux * 420, from.y + uy * 420);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // Solid power arrow
    const len = 50 + 130 * power;
    const tipX = from.x + ux * len;
    const tipY = from.y + uy * len;
    ctx.lineWidth = 4 * px;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    // Arrowhead: perpendicular is (-uy, ux), no trig needed
    const h = 14 * px;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX + ux * h, tipY + uy * h);
    ctx.lineTo(tipX - uy * h * 0.6, tipY + ux * h * 0.6);
    ctx.lineTo(tipX + uy * h * 0.6, tipY - ux * h * 0.6);
    ctx.closePath();
    ctx.fill();
  }

  // Trail: fading neon segments
  const tn = s.trail.length / 2;
  if (tn > 1) {
    ctx.lineCap = 'round';
    for (let i = 1; i < tn; i++) {
      const t = i / tn;
      ctx.strokeStyle = `rgba(92, 242, 255, ${t * 0.9})`;
      ctx.lineWidth = (1 + 4 * t) * px;
      ctx.beginPath();
      ctx.moveTo(s.trail[2 * i - 2] ?? 0, s.trail[2 * i - 1] ?? 0);
      ctx.lineTo(s.trail[2 * i] ?? 0, s.trail[2 * i + 1] ?? 0);
      ctx.stroke();
    }
  }

  // Probe
  if (s.probe) {
    const p = s.probe;
    if (s.ignite !== null) {
      const r = 10 + 40 * s.ignite;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(255, 240, 200, ${1 - s.ignite * 0.5})`);
      g.addColorStop(1, `rgba(255, 120, 40, 0)`);
      ctx.fillStyle = g;
      circle(ctx, p, r);
      ctx.fill();
    }
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 22);
    g.addColorStop(0, `rgba(220, 255, 255, 0.9)`);
    g.addColorStop(1, `rgba(92, 242, 255, 0)`);
    ctx.fillStyle = g;
    circle(ctx, p, 22);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    circle(ctx, p, 5);
    ctx.fill();
  }

  drawLabels(ctx, s, px);
  if (s.coach) drawCoach(ctx, s, px);
}

type Rect = { x: number; y: number; w: number; h: number };

/** Where a pill goes (center x/y and size), kept clear of the edges. */
function pillReact(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  px: number
): Rect {
  ctx.font = `800 ${12 * px}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 20 * px;
  const h = 24 * px;
  // 30px side margin keeps tags clear of the "NO WALLS" edge text.
  const m = 30 * px;
  const x = Math.min(Math.max(cx, w / 2 + m), WORLD_W - w / 2 - m);
  return { x, y: cy, w, h };
}

function overlaps(a: Rect, b: Rect, gap: number): boolean {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap &&
    Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap
  );
}

/** A small rounded tag with centered text. */
function pill(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  color: string,
  px: number
): Rect {
  const r = pillReact(ctx, text, cx, cy, px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(5, 6, 13, 0.85)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 * px;
  roundReact(ctx, r.x - r.w / 2, cy - r.h / 2, r.w, r.h, r.h / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(text, r.x, r.y + 0.5 * px);
  ctx.textBaseline = 'alphabetic';
  return r;
}

/** First-timer hints, drawn on the field itself (people skip intro cards):
 * where to go, what pull you, that edges don't bounce, and how to aim.
 */
function drawCoach(ctx: CanvasRenderingContext2D, s: Scene, px: number): void {
  const b = s.field.beacon;
  const bob = Math.sin(s.time * 4) * 4 * px;

  // 1. goal
  const above = b.y - BEACON_CAPTURE_RADIUS - 34 * px > 16 * px;
  const ty = above
    ? b.y - BEACON_CAPTURE_RADIUS - 22 * px + bob
    : b.y + BEACON_CAPTURE_RADIUS + 22 * px - bob;
  const taken: Rect[] = [pill(ctx, 'LAND HERE', b.x, ty, '#5cf2ff', px)];

  // 2. Gravity, on the biggest planet.
  let big = s.field.planets[0];
  for (const p of s.field.planets) if (big && p.r > big.r) big = p;
  if (big) {
    const below = big.y + big.r + 30 * px;
    const gy = below < WORLD_H - 20 * px ? below : big.y - big.r - 30 * px;
    taken.push(pill(ctx, 'GRAVITY PULLS YOU', big.x, gy, '#d6b8ff', px));
  }

  // 3. the side edges are open space, not walls.
  const blink = 0.45 + 0.25 * Math.sin(s.time * 3);
  ctx.strokeStyle = `rgba(255, 107, 127, ${blink})`;
  ctx.lineWidth = 2 * px;
  ctx.setLineDash([8 * px, 8 * px]);
  ctx.beginPath();
  ctx.moveTo(1 * px, 0);
  ctx.lineTo(1 * px, WORLD_H);
  ctx.moveTo(WORLD_W - 1 * px, 0);
  ctx.lineTo(WORLD_W - 1 * px, WORLD_H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `800 ${11 * px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = `rgba(255, 140, 155, ${blink + 0.2})`;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side < 0 ? 14 * px : WORLD_W - 14 * px, WORLD_H * 0.55);
    ctx.rotate((side * Math.PI) / 2);
    ctx.fillText("NO WALLS · EDGES DON'T BOUNCE", 0, 4 * px);
    ctx.restore();
  }

  // 4. How to aim: a finger pulling down, the arrow pointing up.
  if (!s.hand) return;
  const l = s.field.launcher;
  const cycle = (s.time % 2.4) / 2.4;
  const t = Math.min(Math.max((cycle - 0.15) / 0.55, 0), 1);
  const ease = t * t * (3 - 2 * t);
  const fade = cycle > 0.85 ? (1 - cycle) / 0.15 : Math.min(cycle / 0.15, 1);
  const from = { x: l.x, y: l.y - 430 };
  const finger = { x: from.x, y: from.y + 260 * ease };
  ctx.globalAlpha = fade;
  // Dotted drag line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 2 * px;
  ctx.setLineDash([3 * px, 6 * px]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(finger.x, finger.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Aim arrow growing from the ship, opposite the pull
  if (ease > 0.05) {
    const len = 50 + 170 * ease;
    ctx.strokeStyle = '#ffcf6b';
    ctx.fillStyle = '#ffcf6b';
    ctx.lineWidth = 4 * px;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(l.x, l.y - len);
    ctx.stroke();
    const h = 12 * px;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y - len - h);
    ctx.lineTo(l.x - h * 0.6, l.y - len);
    ctx.lineTo(l.x + h * 0.6, l.y - len);
    ctx.closePath();
    ctx.fill();
  }
  // Fingertip
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  circle(ctx, finger, 13 * px);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 2 * px;
  circle(ctx, finger, (19 + 6 * (1 - ease)) * px);
  ctx.stroke();
  ctx.globalAlpha = 1;
  const side = l.x < WORLD_W / 2 ? 1 : -1;
  const tx = from.x + side * 230;
  const spots = [from.y + 110, l.y - 80, from.y - 50, from.y + 200];
  const free = spots.find((y) => {
    const r = pillReact(ctx, 'DRAG DOWN TO AIM', tx, y, px);
    return !taken.some((o) => overlaps(o, r, 6 * px));
  });
  pill(ctx, 'DRAG DOWN TO AIM', tx, free ?? from.y + 110, '#ffffff', px);
}

const short = (name: string) =>
  name.length > 16 ? `${name.slice(0, 15)}…` : name;

type Box = { cx: number; top: number; w: number; h: number };

/**
 * Name + epitaph cards, in priority order (s.labels is ordered). A label
 * that would overlap one already drawn is skipped, except the first.
 */
function drawLabels(ctx: CanvasRenderingContext2D, s: Scene, px: number): void {
  if (s.labels.size === 0) return;
  ctx.font = `600 ${11 * px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const byId = new Map(s.debris.map((d) => [d.id, d]));
  const taken: Box[] = [];
  for (const id of s.labels) {
    const d = byId.get(id);
    if (!d) continue;
    const mine = s.me !== null && d.owner === s.me;
    const name = mine ? 'your wreck' : `u/${short(d.owner)}`;
    const epitaph = `"${d.epitaph}"`;
    const w =
      Math.max(ctx.measureText(name).width, ctx.measureText(epitaph).width) +
      16 * px;
    const h = 34 * px;
    const gap = (6 + 5 * d.strength) / 2 + 10 * px;
    const spot = placeLabel(s.field.beacon, d, w, h, gap, px, taken);
    if (!spot) continue;
    const { cx, top } = spot;
    taken.push({ cx, top, w, h });
    ctx.fillStyle = 'rgba(5, 6, 13, 0.85)';
    ctx.strokeStyle = mine
      ? 'rgba(93, 242, 255, 0.6)'
      : 'rgba(255, 190, 110, 0.45)';
    ctx.lineWidth = 1 * px;
    roundReact(ctx, cx - w / 2, top, w, h, 8 * px);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = mine ? '#8ff7ff' : '#ffdcb4';
    ctx.fillText(name, cx, top + 11 * px);
    ctx.fillStyle = '#c8bee6';
    ctx.fillText(epitaph, cx, top + 24 * px);
  }
  ctx.textBaseline = 'alphabetic';
}

/**
 * Where to put a label box: above the wreck, else below, else beside it,
 * staying inside the arena, off the beacon and off other labels.
 * Returns null when nothing fits (only the first label is always shown).
 */
function placeLabel(
  beacon: Vec,
  d: Vec,
  w: number,
  h: number,
  gap: number,
  px: number,
  taken: readonly Box[]
): { cx: number; top: number } | null {
  const m = 4 * px;
  const clampX = (x: number) =>
    Math.min(Math.max(x, w / 2 + m), WORLD_W - w / 2 - m);
  const clampY = (y: number) => Math.min(Math.max(y, m), WORLD_H - h - m);
  const options = [
    { cx: clampX(d.x), top: d.y - gap - h },
    { cx: clampX(d.x), top: d.y + gap },
    { cx: d.x + gap + w / 2, top: clampY(d.y - h / 2) },
    { cx: d.x - gap - w / 2, top: clampY(d.y - h / 2) },
  ];
  const overlaps = (o: { cx: number; top: number }) =>
    taken.some(
      (t) =>
        Math.abs(o.cx - t.cx) < (w + t.w) / 2 + m &&
        o.top < t.top + t.h + m &&
        t.top < o.top + h + m
    );
  const fits = (o: { cx: number; top: number }) =>
    o.top >= m &&
    o.top + h <= WORLD_H - m &&
    o.cx - w / 2 >= m &&
    o.cx + w / 2 <= WORLD_W - m &&
    !coversBeacon(beacon, o.cx, o.top, w, h) &&
    !overlaps(o);
  const best = options.find(fits);
  if (best) return best;
  if (taken.length > 0) return null;
  const above = options[0];
  const below = options[1];
  return above && above.top >= m ? above : (below ?? { cx: d.x, top: d.y });
}

/** Does a label box (centered at cx) overlap the beacon's capture area? */
function coversBeacon(
  b: Vec,
  cx: number,
  top: number,
  w: number,
  h: number
): boolean {
  const nx = Math.min(Math.max(b.x, cx - w / 2), cx + w / 2);
  const ny = Math.min(Math.max(b.y, top), top + h);
  return Math.hypot(b.x - nx, b.y - ny) < BEACON_CAPTURE_RADIUS + 24;
}

function roundReact(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, c: Vec, r: number): void {
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
}

function polyline(
  ctx: CanvasRenderingContext2D,
  pts: readonly number[],
  from: number,
  to: number
): void {
  ctx.beginPath();
  ctx.moveTo(pts[from] ?? 0, pts[from + 1] ?? 0);
  for (let i = from + 2; i + 1 < to; i += 2)
    ctx.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
}
