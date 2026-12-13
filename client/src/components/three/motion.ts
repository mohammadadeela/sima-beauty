/**
 * The motion language shared by every product on the site.
 *
 * Every animation is a pure function of time (or scroll progress) evaluated
 * inside the one render loop of its scene, so nothing ever fights over a
 * value and scrolling backwards replays a sequence exactly in reverse.
 * Movements accelerate and settle like a hand would move them: no bounce,
 * no overshoot, no endless spinning.
 */

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where t sits between a and b, from 0 to 1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** A CSS-style cubic-bezier easing curve. */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {             // Newton steps
      const err = sx(t) - x, d = dx(t);
      if (Math.abs(err) < 1e-5) return sy(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0, hi = 1; t = x;                // bisection fallback
    for (let i = 0; i < 20; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return sy(t);
  };
}

/** Graceful, product-film easing curves. */
export const ease = {
  /** a hand moving an object: gentle start, long soft landing */
  move: bezier(0.45, 0, 0.15, 1),
  /** something settling into place */
  settle: bezier(0.16, 1, 0.3, 1),
  /** symmetric, for mechanical travel (a screw thread, a twist-up) */
  mech: bezier(0.6, 0, 0.35, 1),
  /** a slow camera glide */
  glide: bezier(0.33, 0, 0.1, 1),
  smooth: (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); },
};

/** Frame-rate independent exponential approach: move `from` toward `to`. */
export const damp = (from: number, to: number, lambda: number, dt: number) => lerp(from, to, 1 - Math.exp(-lambda * dt));

/** A critically damped spring: reaches its target as fast as possible without overshooting. */
export class Spring {
  value: number; velocity = 0;
  constructor(value = 0, public stiffness = 60) { this.value = value; }
  step(target: number, dt: number) {
    const w = Math.sqrt(this.stiffness);
    // exact solution of a critically damped oscillator over dt
    const x0 = this.value - target, v0 = this.velocity;
    const e = Math.exp(-w * dt);
    this.value = target + (x0 + (v0 + w * x0) * dt) * e;
    this.velocity = (v0 - (v0 + w * x0) * w * dt) * e;
    return this.value;
  }
}

/** Mix two RGB triplets (linear light). */
export const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] =>
  [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
