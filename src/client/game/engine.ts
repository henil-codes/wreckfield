import {
  BEACON_CAPTURE_RADIUS,
  DEBRIS_PULSE_RADIUS,
  DT,
  MAX_STEPS,
  TUTORIAL_GUIDE_FRACTION,
  launchFromDrag,
  launchPower,
  simulateStage,
  type Debris,
  type Field,
  type Vec,
} from '../../shared/physics';
import { fitView, render, toWorld, type View } from './render';

export const IGNITION_MS = 400;
const TRAIL_STEPS = 90;
/** CSS pixels reserved for the HUD (top) and LAUNCH button (bottom). */
const TOP_INSET = 44;
const BOTTOM_INSET = 88;

export type Scene = {
  field: Field;
  debris: Debris[];
  start: Vec;
  pastTrails: number[][];
  /** Show the curved guide (first launch ever only). */
  tutorial: boolean;
  /** Viewer's username(their wrecks are always labelled). */
  me: string | null;
  /** First-timer hints on the field (until the first launch ever). */
  coach: boolean;
};

/** A press that moves less than this (CSS px) is a tap, not a drag. */
const TAP_SLOP = 8;
/** How close (CSS px) a tap must be to a wreck to select it. */
const TAP_RADIUS = 30;

type Flight = { path: number[]; steps: number; t: number; done: () => void };

/**
 * Imperative canvas game: drawing loop, drag-aim input and flight playback.
 * React owns the HUD, buttons and panels; this owns the canvas.
 */
export class Engine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onArmed: (armed: boolean) => void;
  private view: View = fitView(1, 1, 1);
  private scene: Scene | null = null;
  private inputEnabled = false;
  private dragFrom: Vec | null = null;
  private downAt: { x: number; y: number } | null = null;
  private focusId: string | null = null;
  /** Hides the "drag down" hand once the player touches the field. */
  private touched = false;
  private launch: Vec | null = null;
  private ghost: number[] | null = null;
  private probe: Vec | null = null;
  private igniteStart: number | null = null;
  private flight: Flight | null = null;
  private trail: number[] = [];
  private readonly pulses = new Map<string, number>();
  private raf = 0;
  private last = performance.now();
  private clock = 0;

  constructor(canvas: HTMLCanvasElement, onArmed: (armed: boolean) => void) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unsupported');
    this.canvas = canvas;
    this.ctx = ctx;
    this.onArmed = onArmed;
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    window.addEventListener('resize', this.resize);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('resize', this.resize);
  }

  setScene(scene: Scene): void {
    this.scene = scene;
    this.probe = scene.start;
    this.trail = [];
    this.clearAim();
  }

  setInputEnabled(on: boolean): void {
    this.inputEnabled = on;
    if (!on) this.clearAim();
  }

  currentLaunch(): Vec | null {
    return this.launch;
  }

  /** Start the 400 ms ignition flare (hides the server round trip). */
  ignite(): void {
    this.inputEnabled = false;
    this.ghost = null;
    this.igniteStart = this.clock;
  }

  cancelIgnite(): void {
    this.igniteStart = null;
  }

  /** Play back a server-simulated path. Resolves when the probe stops. */
  fly(path: number[], steps: number): Promise<void> {
    this.igniteStart = null;
    this.launch = null;
    return new Promise((resolve) => {
      this.flight = { path, steps, t: 0, done: resolve };
    });
  }

  private clearAim(): void {
    this.dragFrom = null;
    this.launch = null;
    this.ghost = null;
    this.onArmed(false);
  }

  private eventWorld(e: PointerEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return toWorld(this.view, e.clientX - r.left, e.clientY - r.top);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.scene) return;
    this.downAt = { x: e.clientX, y: e.clientY };
    this.touched = true;
    if (!this.inputEnabled) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.dragFrom = this.eventWorld(e);
  };

  private readonly onMove = (e: PointerEvent): void => {
    const scene = this.scene;
    if (!this.dragFrom || !this.inputEnabled || !scene) return;
    const cur = this.eventWorld(e);
    const pull = { x: this.dragFrom.x - cur.x, y: this.dragFrom.y - cur.y };
    if (Math.hypot(pull.x, pull.y) < 10) {
      this.launch = null;
      this.ghost = null;
      this.onArmed(false);
      return;
    }
    this.launch = launchFromDrag(pull);
    this.ghost = scene.tutorial
      ? simulateStage(
          scene.field,
          scene.debris,
          scene.start,
          this.launch,
          Math.floor(MAX_STEPS * TUTORIAL_GUIDE_FRACTION)
        ).path
      : null;
    this.onArmed(true);
  };

  private readonly onUp = (e: PointerEvent): void => {
    this.dragFrom = null;
    const down = this.downAt;
    this.downAt = null;
    const scene = this.scene;
    if (!down || !scene) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP) return;
    // A tap: show(or hide) the label of the nearest wreck.
    const p = this.eventWorld(e);
    let best: Debris | null = null;
    let bestD = TAP_RADIUS / this.view.scale;
    for (const d of scene.debris) {
      const dd = Math.hypot(d.x - p.x, d.y - p.y);
      if (dd < bestD) {
        bestD = dd;
        best = d;
      }
    }
    this.focusId = best && best.id !== this.focusId ? best.id : null;
  };

  /**
   * Labelled wrecks, most important first (render skips any that would
   * overlap): the tapped one, any bending you right now, the newest, yours.
   */
  private labelIds(scene: Scene): Set<string> {
    const ids = new Set<string>();
    if (this.focusId) ids.add(this.focusId);
    for (const [id, p] of this.pulses) if (p > 0.15) ids.add(id);
    const newest = scene.debris[0];
    if (newest) ids.add(newest.id);
    for (const d of scene.debris) {
      if (scene.me !== null && d.owner === scene.me) ids.add(d.id);
    }
    return ids;
  }

  private readonly resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const v = fitView(w, Math.max(h - TOP_INSET - BOTTOM_INSET, 1), dpr);
    this.view = { ...v, oy: v.oy + TOP_INSET };
  };

  private readonly frame = (now: number): void => {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.clock += dt;

    for (const [id, p] of this.pulses) {
      const next = p - dt * 1.8;
      if (next <= 0) this.pulses.delete(id);
      else this.pulses.set(id, next);
    }

    const scene = this.scene;
    const f = this.flight;
    if (f && scene) {
      const pos = pointAt(f.path, f.t);
      // Slow motion near the beacon.
      const db = Math.hypot(
        pos.x - scene.field.beacon.x,
        pos.y - scene.field.beacon.y
      );
      const near = Math.min(Math.max((db - BEACON_CAPTURE_RADIUS) / 260, 0), 1);
      f.t += (dt / DT) * (0.25 + 0.75 * near);
      this.probe = pos;
      // Debris pulses when it's bending you.
      for (const d of scene.debris) {
        const dd = Math.hypot(d.x - pos.x, d.y - pos.y);
        if (dd < DEBRIS_PULSE_RADIUS) {
          const v = 1 - dd / DEBRIS_PULSE_RADIUS;
          if (v > (this.pulses.get(d.id) ?? 0)) this.pulses.set(d.id, v);
        }
      }
      const i = Math.floor(f.t);
      this.trail = f.path.slice(
        Math.max(0, i - TRAIL_STEPS) * 2,
        Math.min(i, f.steps) * 2 + 2
      );
      if (f.t >= f.steps) {
        this.flight = null;
        f.done();
      }
    }

    if (scene) {
      const ignite =
        this.igniteStart === null
          ? null
          : Math.min(((this.clock - this.igniteStart) * 1000) / IGNITION_MS, 1);
      render(this.ctx, this.view, {
        field: scene.field,
        debris: scene.debris,
        pulses: this.pulses,
        ghost: this.ghost,
        pastTrails: scene.pastTrails,
        trail: this.trail,
        probe: this.probe,
        aim:
          this.launch && !this.flight && this.igniteStart === null
            ? {
                from: scene.start,
                v: this.launch,
                power: launchPower(this.launch),
              }
            : null,
        ignite,
        showZones: false,
        time: this.clock,
        labels: this.labelIds(scene),
        me: scene.me,
        coach: scene.coach && !this.flight && this.igniteStart === null,
        hand: scene.coach && !this.touched && !this.flight,
      });
    }
    this.raf = requestAnimationFrame(this.frame);
  };
}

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
