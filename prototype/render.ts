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
} from '../src/shared/physics';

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

  // Debris
  const fontPx = 11;
  ctx.font = `600 ${fontPx * px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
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
    ctx.fillStyle = `rgba(255, 220, 180, ${0.45 + 0.55 * Math.max(pulse, d.strength * 0.6)})`;
    ctx.fillText(`u/${d.owner}`, d.x, d.y - size - 14 * px);
    ctx.fillStyle = `rgba(200, 190, 230, ${0.35 + 0.5 * Math.max(pulse, d.strength * 0.5)})`;
    ctx.fillText(`"${d.epitaph}"`, d.x, d.y - size - 2 * px);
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
