import { BufferAttribute, BufferGeometry, Curve, ExtrudeGeometry, Float32BufferAttribute, Shape, TubeGeometry, Vector3 } from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Geometry for real cosmetic packaging.
 *
 * Units: 1 = 10 mm, so every part is modelled at its true manufactured size.
 * Most packaging is turned (a lathe profile), so the core tool is `lathe`,
 * which rounds every corner, keeps texture detail evenly spaced, can cut
 * fine flutes or knurling into a band, and bakes ambient occlusion into the
 * mesh (crevices and the insides of caps are naturally darker).
 */

// ───────────────────────────── profiles ─────────────────────────────

/** One point of a turned profile: radius, height, corner rounding, occlusion. */
export interface PP { r: number; y: number; round?: number; ao?: number }
interface PV { r: number; y: number; ao: number; crease?: "in" | "out" }

/**
 * Round the corners of an outline and subdivide it so the surface stays smooth.
 * A point with `round: 0` keeps a crisp edge.
 */
export function outline(points: PP[], round = 0.02, steps = 7, maxLen = 0.2): PV[] {
  const out: PV[] = [];
  const push = (r: number, y: number, ao: number, crease?: "in" | "out") => {
    const prev = out[out.length - 1];
    if (prev) {
      const d = Math.hypot(r - prev.r, y - prev.y), n = Math.ceil(d / maxLen);
      for (let k = 1; k < n; k++) { const t = k / n; out.push({ r: prev.r + (r - prev.r) * t, y: prev.y + (y - prev.y) * t, ao: prev.ao + (ao - prev.ao) * t }); }
    }
    out.push({ r, y, ao, crease });
  };
  const aoOf = (p: PP) => p.ao ?? 1;
  push(points[0].r, points[0].y, aoOf(points[0]));
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const la = Math.hypot(a.r - b.r, a.y - b.y), lc = Math.hypot(c.r - b.r, c.y - b.y);
    const want = b.round ?? round;
    if (want === 0) { push(b.r, b.y, aoOf(b)); out.push({ r: b.r, y: b.y, ao: aoOf(b), crease: "out" }); out[out.length - 2].crease = "in"; continue; }
    const d = Math.min(want, la / 2, lc / 2);
    if (d <= 1e-6 || !la || !lc) { push(b.r, b.y, aoOf(b)); continue; }
    const p1r = b.r + ((a.r - b.r) / la) * d, p1y = b.y + ((a.y - b.y) / la) * d;
    const p2r = b.r + ((c.r - b.r) / lc) * d, p2y = b.y + ((c.y - b.y) / lc) * d;
    const aoA = aoOf(a) + (aoOf(b) - aoOf(a)) * (1 - d / la), aoC = aoOf(b) + (aoOf(c) - aoOf(b)) * (d / lc);
    push(p1r, p1y, aoA);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push({ r: u * u * p1r + 2 * u * t * b.r + t * t * p2r, y: u * u * p1y + 2 * u * t * b.y + t * t * p2y, ao: aoA + (aoC - aoA) * t });
    }
  }
  const last = points[points.length - 1];
  push(last.r, last.y, aoOf(last));
  return out;
}

// ───────────────────────────── lathe ─────────────────────────────

/** Fine vertical flutes or knurling cut into part of a turned surface. */
export interface Flutes {
  count: number;
  /** groove depth as a fraction of the radius */
  depth: number;
  from: number; to: number;
  /** how quickly the flutes fade in and out at each end of the band */
  fade?: number;
  /** 1 = soft rounded ribs, higher = thin crisp grooves */
  sharp?: number;
}

export interface LatheOptions {
  segments?: number;
  /** default corner rounding */
  round?: number;
  flutes?: Flutes;
  /** texture tile size, in units */
  uvScale?: number;
}

/** Spin a profile around the vertical axis into a smooth, UV-mapped, occlusion-baked mesh. */
export function lathe(points: PP[], o: LatheOptions = {}): BufferGeometry {
  const prof = outline(points, o.round ?? 0.02);
  const seg = o.segments ?? 96, uvScale = o.uvScale ?? 1, fl = o.flutes;
  const n = prof.length, ring = seg + 1;

  // smooth 2D normals along the profile (hard where the profile has a crease)
  const segN = prof.slice(0, -1).map((p, i) => {
    const q = prof[i + 1], dr = q.r - p.r, dy = q.y - p.y, len = Math.hypot(dr, dy) || 1;
    return [dy / len, -dr / len];
  });
  const nrm = prof.map((p, i) => {
    const a = segN[Math.max(i - 1, 0)], b = segN[Math.min(i, segN.length - 1)];
    if (p.crease === "in") return a;
    if (p.crease === "out") return b;
    const x = a[0] + b[0], y = a[1] + b[1], len = Math.hypot(x, y) || 1;
    return [x / len, y / len];
  });
  const arc: number[] = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(prof[i].r - prof[i - 1].r, prof[i].y - prof[i - 1].y));
  const rMax = Math.max(...prof.map((p) => p.r), 0.01);
  const uTiles = Math.max(1, Math.round((2 * Math.PI * rMax) / uvScale));

  const pos = new Float32Array(n * ring * 3), nor = new Float32Array(n * ring * 3), uv = new Float32Array(n * ring * 2);
  const tan = new Float32Array(n * ring * 4), ao = new Float32Array(n * ring);
  const sharp = fl?.sharp ?? 1, fade = fl?.fade ?? 0.08;
  const bandW = (y: number) => {
    if (!fl) return 0;
    const sm = (e0: number, e1: number, x: number) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
    return sm(fl.from, fl.from + fade, y) * (1 - sm(fl.to - fade, fl.to, y));
  };

  for (let i = 0; i < n; i++) {
    const p = prof[i], [nr, ny] = nrm[i], tr = -ny, ty = nr, w = bandW(p.y);
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      let m = 1, mt = 0, g = 0;
      if (fl && w > 0) {
        const k = fl.count, base = (1 - Math.cos(k * th)) / 2;
        g = Math.pow(base, sharp);
        const dg = sharp * Math.pow(Math.max(base, 1e-6), sharp - 1) * (k * Math.sin(k * th)) / 2;
        m = 1 - fl.depth * w * g; mt = -fl.depth * w * dg;
      }
      const R = p.r * m, k3 = (i * ring + j) * 3;
      pos[k3] = R * c; pos[k3 + 1] = p.y; pos[k3 + 2] = R * s;
      // surface normal = dP/ds × dP/dθ
      const ds = [tr * m * c, ty, tr * m * s];
      const dth = [p.r * mt * c - R * s, 0, p.r * mt * s + R * c];
      let nx = ds[1] * dth[2] - ds[2] * dth[1], nyy = ds[2] * dth[0] - ds[0] * dth[2], nz = ds[0] * dth[1] - ds[1] * dth[0];
      let len = Math.hypot(nx, nyy, nz);
      if (len < 1e-7 || p.r < 1e-5) { nx = nr * c; nyy = ny; nz = nr * s; len = Math.hypot(nx, nyy, nz) || 1; }
      nor[k3] = nx / len; nor[k3 + 1] = nyy / len; nor[k3 + 2] = nz / len;
      const k2 = (i * ring + j) * 2;
      uv[k2] = (j / seg) * uTiles; uv[k2 + 1] = arc[i] / uvScale;
      const k4 = (i * ring + j) * 4;
      tan[k4] = -s; tan[k4 + 1] = 0; tan[k4 + 2] = c; tan[k4 + 3] = -1;
      ao[i * ring + j] = p.ao * (1 - 0.45 * w * g);   // flute grooves catch less light
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    if (prof[i].crease === "in" && prof[i + 1].crease === "out") continue; // zero-size crease seam
    for (let j = 0; j < seg; j++) {
      const a = i * ring + j, b = a + ring;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setAttribute("tangent", new BufferAttribute(tan, 4));
  g.setAttribute("ao", new BufferAttribute(ao, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** A simple solid of revolution with every edge rounded. */
export const cylinder = (r: number, y0: number, y1: number, round = 0.03, o: LatheOptions = {}) =>
  lathe([{ r: 0, y: y0 }, { r, y: y0 }, { r, y: y1 }, { r: 0, y: y1 }], { round, ...o });

// ───────────────────────────── lipstick bullet ─────────────────────────────

export interface BulletShape {
  /** bullet radius */
  r: number;
  /** height of the slanted face where it crosses the axis */
  tip: number;
  /** tilt of the slanted face from horizontal, in degrees */
  slant: number;
  /** softness of the edge where the face meets the side */
  soft: number;
  /** radius of the sphere the face is part of (bigger = flatter) */
  dome: number;
}

/**
 * The lipstick itself: a moulded wax cylinder with a slanted, very slightly
 * domed application face and a softly rounded rim. Built from a smooth
 * distance field so its surface and highlights are perfectly continuous.
 * The face leans towards +x (its high point is on the -x side).
 */
export function bullet(b: BulletShape, segments = 120, rings = 84): BufferGeometry {
  const a = (b.slant * Math.PI) / 180;
  const nx = Math.sin(a), ny = Math.cos(a);
  const cxs = -nx * b.dome, cys = b.tip - ny * b.dome;           // centre of the dome sphere
  const smax = (p: number, q: number, k: number) => { const h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * 0.25; };
  const sdf = (x: number, y: number, z: number) => {
    const side = Math.hypot(x, z) - b.r;
    const face = Math.hypot(x - cxs, y - cys, z) - b.dome;
    return smax(side, face, b.soft);
  };
  const grad = (x: number, y: number, z: number): [number, number, number] => {
    const e = 1e-4;
    const gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  // rays from a point on the axis below the lowest point of the face
  const yc = b.tip - b.r * Math.tan(a) - b.soft - 0.15;
  const lower = Math.max(4, Math.ceil(yc / 0.12));
  const ring = segments + 1;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], tan: number[] = [], ao: number[] = [];
  const meridian = new Float32Array(ring);                         // arc length so far along each meridian
  const last: [number, number, number][] = [];
  const uTiles = Math.max(1, Math.round(2 * Math.PI * b.r));
  const emit = (row: number, pts: [number, number, number][]) => {
    for (let j = 0; j <= segments; j++) {
      const [x, y, z] = pts[j];
      if (row > 0) { const [px, py, pz] = last[j]; meridian[j] += Math.hypot(x - px, y - py, z - pz); }
      last[j] = [x, y, z];
      const [gx, gy, gz] = grad(x, y, z);
      pos.push(x, y, z); nor.push(gx, gy, gz);
      uv.push((j / segments) * uTiles, meridian[j]);
      const th = (j / segments) * Math.PI * 2;
      tan.push(-Math.sin(th), 0, Math.cos(th), -1);
      ao.push(Math.min(1, 0.55 + y * 0.6));                       // deeper in the cup it is darker
    }
  };
  let row = 0;
  for (let i = 0; i <= lower; i++, row++) {
    const y = (yc * i) / lower, pts: [number, number, number][] = [];
    for (let j = 0; j <= segments; j++) { const th = (j / segments) * Math.PI * 2; pts.push([b.r * Math.cos(th), y, b.r * Math.sin(th)]); }
    emit(row, pts);
  }
  for (let i = 1; i <= rings; i++, row++) {
    // more rows near the rim, where the surface turns
    const t = i / rings, el = (Math.PI / 2) * (1 - Math.pow(1 - t, 1.35));
    const pts: [number, number, number][] = [];
    for (let j = 0; j <= segments; j++) {
      const th = (j / segments) * Math.PI * 2;
      const dx = Math.cos(el) * Math.cos(th), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(th);
      let lo = 0, hi = 6;
      for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (sdf(dx * m, yc + dy * m, dz * m) < 0) lo = m; else hi = m; }
      const m = (lo + hi) / 2;
      pts.push([dx * m, yc + dy * m, dz * m]);
    }
    emit(row, pts);
  }
  const idx: number[] = [];
  for (let i = 0; i < row - 1; i++)
    for (let j = 0; j < segments; j++) { const p = i * ring + j, q = p + ring; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("tangent", new Float32BufferAttribute(tan, 4));
  g.setAttribute("ao", new Float32BufferAttribute(ao, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// ───────────────────────────── screw thread ─────────────────────────────

class Helix extends Curve<Vector3> {
  constructor(private radius: number, private y0: number, private pitch: number, private turns: number) { super(); }
  getPoint(t: number, target = new Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(this.radius * Math.cos(a), this.y0 + this.pitch * this.turns * t, this.radius * Math.sin(a));
  }
}

/** A moulded screw thread: a rounded ridge wound around a neck, tapering out at both ends. */
export function thread(radius: number, y0: number, pitch: number, turns: number, ridge: number): BufferGeometry {
  const curve = new Helix(radius, y0, pitch, turns);
  const tubular = Math.ceil(turns * 90), radial = 8;
  const g = new TubeGeometry(curve, tubular, ridge, radial, false);
  const p = g.attributes.position as BufferAttribute, c = new Vector3(), v = new Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular, taper = Math.min(1, u / 0.06, (1 - u) / 0.06);
    curve.getPointAt(u, c);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(Math.max(taper, 0.02)).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return withAO(g, 0.82);
}

// ───────────────────────────── flat moulded parts ─────────────────────────────

/** Extrude a flat outline upwards (y) with rounded top and bottom edges. */
export function slab(shape: Shape, height: number, bevel: number, aoBottom = 0.55): BufferGeometry {
  const ex = new ExtrudeGeometry(shape, {
    depth: Math.max(height - 2 * bevel, 0.001), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelOffset: -bevel, bevelSegments: 6, curveSegments: 40,
  });
  ex.rotateX(-Math.PI / 2);
  ex.translate(0, bevel, 0);
  const g = toCreasedNormals(ex, Math.PI / 5);
  ex.dispose();
  const pos = g.attributes.position as BufferAttribute, ao = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) ao[i] = aoBottom + (1 - aoBottom) * Math.min(Math.max(pos.getY(i) / height, 0), 1);
  g.setAttribute("ao", new BufferAttribute(ao, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * A pie-slice outline (for pressed powder). Angles run from +x towards -z once
 * extruded. `inset` pulls the straight sides in by a constant distance, so the
 * gap left for a divider is the same width all along it.
 */
export function sectorShape(r0: number, r1: number, a0: number, a1: number, inset = 0): Shape {
  const s = new Shape();
  const o1 = Math.asin(Math.min(inset / r1, 0.99)), o0 = Math.asin(Math.min(inset / r0, 0.99));
  s.absarc(0, 0, r1, a0 + o1, a1 - o1, false);
  s.absarc(0, 0, r0, a1 - o0, a0 + o0, true);
  s.closePath();
  return s;
}

/** A rounded rectangle outline, centred. */
export function roundRectShape(w: number, h: number, r: number): Shape {
  const s = new Shape(), x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Give a geometry a flat ambient-occlusion value (every lit mesh needs one). */
export function withAO(g: BufferGeometry, value = 1): BufferGeometry {
  if (!g.attributes.ao) g.setAttribute("ao", new BufferAttribute(new Float32Array(g.attributes.position.count).fill(value), 1));
  return g;
}
