import { CanvasTexture, Color, CylinderGeometry, Mesh, MeshPhysicalMaterial, NoColorSpace } from "three";
import { WORDMARK_DOT, WORDMARK_RING, WORDMARK_SIZE, WORDMARK_STROKE, WORDMARK_STROKES, LIPS_PATHS } from "@/components/brand/wordmark";

/**
 * Brand printing for the hero products: the Sima wordmark and BEAUTY, laid on
 * the surface like hot-stamped foil or printed ink. It is a paper-thin shell
 * just above the lacquer, so it catches the studio light like the real thing.
 */

const PX = 420; // texture pixels per unit (10 mm)

export interface PrintOptions {
  /** radius of the surface it sits on */
  radius: number;
  /** where the label sits along the axis */
  y0: number;
  y1: number;
  /** middle of the label: the angle round the axis, as in `rotation.y` (0 faces +z) */
  center: number;
  /** how far round the label's area reaches, in radians */
  arc: number;
  /** "around": reads across the axis (upright product); "along": reads along it, base to top */
  run: "around" | "along";
  /** wordmark size: its width in units */
  size: number;
  /** move the wordmark along the reading direction, in units */
  shift?: number;
  /** a small line of capitals, e.g. the product name, placed along the reading direction */
  caption?: { text: string; at: number; height: number };
  /** "foil" is champagne gold; otherwise a printed ink colour */
  ink: "foil" | string;
}

const TAG = WORDMARK_SIZE.height * 0.22, GAP = WORDMARK_SIZE.height * 0.24;
const TOTAL = WORDMARK_SIZE.height + GAP + TAG;

/** Draw the wordmark and BEAUTY centred at (0, 0), `width` pixels wide, in white. */
function drawLockup(ctx: CanvasRenderingContext2D, width: number) {
  const s = width / WORDMARK_SIZE.width, tag = TAG, gap = GAP, total = TOTAL;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-WORDMARK_SIZE.width / 2, -total / 2);
  ctx.strokeStyle = ctx.fillStyle = "#fff";
  ctx.lineWidth = WORDMARK_STROKE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of WORDMARK_STROKES) ctx.stroke(new Path2D(d));
  ctx.beginPath(); ctx.arc(WORDMARK_RING.cx, WORDMARK_RING.cy, WORDMARK_RING.r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(WORDMARK_DOT.cx, WORDMARK_DOT.cy, WORDMARK_DOT.r, 0, Math.PI * 2); ctx.fill();
  for (const d of LIPS_PATHS) ctx.fill(new Path2D(d));

  // BEAUTY, widely spaced under the name, like the site logo
  spaced(ctx, "BEAUTY", WORDMARK_SIZE.width / 2, WORDMARK_SIZE.height + gap + tag * 0.86, tag, 0.55);
  ctx.restore();
}

/** Capitals with wide letter spacing, centred on x, baseline at y. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, spacing: number) {
  ctx.font = `700 ${size}px Figtree, "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = "alphabetic";
  const letters = text.split(""), gap = size * spacing;
  const widths = letters.map((l) => ctx.measureText(l).width);
  let at = x - (widths.reduce((a, b) => a + b, 0) + gap * (letters.length - 1)) / 2;
  letters.forEach((l, i) => { ctx.fillText(l, at, y); at += widths[i] + gap; });
}

export function printLabel(o: PrintOptions): Mesh {
  const length = o.y1 - o.y0, around = o.radius * o.arc;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(around * PX);
  canvas.height = Math.round(length * PX);
  const ctx = canvas.getContext("2d")!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = NoColorSpace;
  tex.anisotropy = 8;

  const paint = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    // along the axis: the name reads from the base towards the top, letters leaning back
    if (o.run === "along") ctx.rotate(-Math.PI / 2);
    ctx.save();
    ctx.translate((o.shift ?? 0) * PX, 0);
    drawLockup(ctx, o.size * PX);
    ctx.restore();
    if (o.caption) {
      ctx.fillStyle = "#fff";
      // on the same centre line as the name (BEAUTY hangs below it); cap height is about 0.72 of the font size
      const mid = ((WORDMARK_SIZE.height - TOTAL) / 2) * (o.size / WORDMARK_SIZE.width) * PX;
      spaced(ctx, o.caption.text, o.caption.at * PX, mid + (o.caption.height * PX) / 2, (o.caption.height * PX) / 0.72, 0.42);
    }
    tex.needsUpdate = true;
  };
  paint();
  // BEAUTY uses the site font: repaint once it has loaded
  document.fonts?.ready.then(paint).catch(() => {});

  const foil = o.ink === "foil";
  const mat = new MeshPhysicalMaterial({
    color: foil ? new Color().setRGB(0.93, 0.77, 0.52) : new Color(o.ink),
    metalness: foil ? 1 : 0,
    roughness: foil ? 0.3 : 0.36,
    emissive: foil ? new Color().setRGB(0.93, 0.77, 0.52).multiplyScalar(0.05) : new Color(0, 0, 0),
    clearcoat: foil ? 0 : 1, clearcoatRoughness: 0.04,
    alphaMap: tex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const geo = new CylinderGeometry(o.radius, o.radius, length, 96, 1, true, o.center - o.arc / 2, o.arc);
  geo.translate(0, (o.y0 + o.y1) / 2, 0);
  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 1;
  mesh.userData.repaint = paint;
  return mesh;
}
