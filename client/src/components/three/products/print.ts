import { CanvasTexture, Color, CylinderGeometry, Mesh, MeshPhysicalMaterial, NoColorSpace, PlaneGeometry } from "three";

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
  /** lift the wordmark off the middle, in units (for a label with lines under it) */
  logoAt?: number;
  /** lines of spaced capitals across the label: centre height from the middle, cap height */
  lines?: { text: string; at: number; height: number; spacing?: number }[];
}

// The site logo (mascara "i", lips "m", BEAUTY under it), printed as one-colour foil.
const LOGO_W = 720, LOGO_H = 361, NAME_H = 287; // the name block is the top 287 px
let logo: HTMLImageElement | null = null;
export const logoReady: Promise<void> = new Promise((resolve) => {
  if (typeof Image === "undefined") return resolve();
  const img = new Image();
  img.onload = () => { logo = img; resolve(); };
  img.onerror = () => resolve();
  img.src = "/brand/logo.webp";
});
let silhouette: HTMLCanvasElement | null = null;

/** Draw the logo centred at (0, 0), `width` pixels wide, in white (it is used as an alpha map). */
function drawLockup(ctx: CanvasRenderingContext2D, width: number) {
  if (!logo) return;
  if (!silhouette) {
    silhouette = document.createElement("canvas");
    silhouette.width = LOGO_W;
    silhouette.height = LOGO_H;
    const s = silhouette.getContext("2d")!;
    s.drawImage(logo, 0, 0, LOGO_W, LOGO_H);
    s.globalCompositeOperation = "source-in";
    s.fillStyle = "#fff";
    s.fillRect(0, 0, LOGO_W, LOGO_H);
  }
  const height = (width * LOGO_H) / LOGO_W;
  ctx.drawImage(silhouette, -width / 2, -height / 2, width, height);
}

/** Capitals with wide letter spacing, centred on x, baseline at y. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, spacing: number) {
  ctx.font = `700 ${size}px Figtree, Montserrat, "Segoe UI", Arial, sans-serif`;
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
    ctx.translate((o.shift ?? 0) * PX, -(o.logoAt ?? 0) * PX);
    drawLockup(ctx, o.size * PX);
    ctx.restore();
    if (o.lines) {
      ctx.fillStyle = "#fff";
      for (const l of o.lines) spaced(ctx, l.text, 0, -l.at * PX + (l.height * PX) / 2, (l.height * PX) / 0.72, l.spacing ?? 0.42);
    }
    if (o.caption) {
      ctx.fillStyle = "#fff";
      // on the same centre line as the name (BEAUTY hangs below it); cap height is about 0.72 of the font size
      const mid = ((NAME_H - LOGO_H) / 2) * (o.size / LOGO_W) * PX;
      spaced(ctx, o.caption.text, o.caption.at * PX, mid + (o.caption.height * PX) / 2, (o.caption.height * PX) / 0.72, 0.42);
    }
    tex.needsUpdate = true;
  };
  paint();
  // repaint once the logo picture and the site font have loaded
  logoReady.then(paint).catch(() => {});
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
  mesh.userData.print = tex;
  return mesh;
}

export interface FlatPrintOptions {
  /** size of the printed area on the flat face, in units */
  width: number;
  height: number;
  /** wordmark width, in units; its centre sits `logoAt` above the middle of the area */
  size: number;
  logoAt?: number;
  /** lines of spaced capitals under the wordmark: text, centre height from the middle, cap height */
  lines?: { text: string; at: number; height: number; spacing?: number }[];
  /** thin rules across the label, at these heights from the middle */
  rules?: { at: number; width: number }[];
  ink: "foil" | string;
}

/**
 * The same printing on a flat face (a perfume flacon, a foundation bottle): a
 * plane laid a hair above the face, facing +z, centred on (0, 0). The caller
 * moves it onto the face.
 */
export function printFlat(o: FlatPrintOptions): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(o.width * PX);
  canvas.height = Math.round(o.height * PX);
  const ctx = canvas.getContext("2d")!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = NoColorSpace;
  tex.anisotropy = 8;
  const paint = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.save();
    ctx.translate(0, -(o.logoAt ?? 0) * PX);
    drawLockup(ctx, o.size * PX);
    ctx.restore();
    ctx.fillStyle = "#fff";
    for (const l of o.lines || []) spaced(ctx, l.text, 0, -l.at * PX + (l.height * PX) / 2, (l.height * PX) / 0.72, l.spacing ?? 0.42);
    for (const r of o.rules || []) ctx.fillRect((-r.width / 2) * PX, -r.at * PX, r.width * PX, Math.max(2, 0.012 * PX));
    tex.needsUpdate = true;
  };
  paint();
  logoReady.then(paint).catch(() => {});
  document.fonts?.ready.then(paint).catch(() => {});

  const foil = o.ink === "foil";
  const mat = new MeshPhysicalMaterial({
    color: foil ? new Color().setRGB(0.93, 0.77, 0.52) : new Color(o.ink),
    metalness: foil ? 1 : 0, roughness: foil ? 0.28 : 0.36,
    emissive: foil ? new Color().setRGB(0.93, 0.77, 0.52).multiplyScalar(0.06) : new Color(0, 0, 0),
    clearcoat: foil ? 0 : 1, clearcoatRoughness: 0.04,
    alphaMap: tex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(new PlaneGeometry(o.width, o.height), mat);
  mesh.renderOrder = 1;
  mesh.userData.repaint = paint;
  mesh.userData.print = tex;
  return mesh;
}
