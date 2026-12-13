import { Vector3, type PerspectiveCamera } from "three";

const UP = new Vector3(0, 1, 0);

/** A camera position described like a photographer would: what it looks at, from which side, how high, how far. */
export interface View { target: Vector3; az: number; el: number; dist: number }

/** Direction from the target towards the camera. */
export const viewDir = (az: number, el: number, out = new Vector3()) => out.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));

/**
 * Frame a set of points: returns the view that fits them in the picture with
 * the given share of the height and width, centred, accounting for perspective.
 */
export function frame(points: Vector3[], az: number, el: number, fov: number, aspect: number, fillY: number, fillX: number): View {
  const back = viewDir(az, el);
  const right = new Vector3().crossVectors(UP, back).normalize(), up = new Vector3().crossVectors(back, right);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of points) { const x = p.dot(right), y = p.dot(up); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const mid = points.reduce((s, p) => s.add(p), new Vector3()).multiplyScalar(1 / points.length);
  const target = right.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2).addScaledVector(back, mid.dot(back));
  const t = Math.tan(fov / 2);
  let dist = 0;
  for (const p of points) {
    const q = p.clone().sub(target), depth = q.dot(back);
    dist = Math.max(dist, Math.abs(q.dot(right)) / (t * aspect * fillX) + depth, Math.abs(q.dot(up)) / (t * fillY) + depth);
  }
  return { target, az, el, dist };
}

export function mixView(a: View, b: View, t: number, out: View): View {
  out.target.copy(a.target).lerp(b.target, t);
  out.az = a.az + (b.az - a.az) * t; out.el = a.el + (b.el - a.el) * t; out.dist = a.dist + (b.dist - a.dist) * t;
  return out;
}

export function place(camera: PerspectiveCamera, v: View) {
  camera.position.copy(viewDir(v.az, v.el)).multiplyScalar(v.dist).add(v.target);
  camera.lookAt(v.target);
}

/** Sample points around a cylinder (for framing). */
export function ringPoints(base: Vector3, axis: Vector3, r: number, from: number, to: number, n = 8): Vector3[] {
  const a = axis.clone().normalize();
  const u = Math.abs(a.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const s = new Vector3().crossVectors(a, u).normalize(), w = new Vector3().crossVectors(a, s);
  const pts: Vector3[] = [];
  for (const h of [from, to]) for (let k = 0; k < n; k++) {
    const ang = (k / n) * Math.PI * 2;
    pts.push(base.clone().addScaledVector(a, h).addScaledVector(s, Math.cos(ang) * r).addScaledVector(w, Math.sin(ang) * r));
  }
  return pts;
}
