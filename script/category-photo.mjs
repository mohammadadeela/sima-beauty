#!/usr/bin/env node
/**
 * Makes a "Shop by category" picture like the shop's other ones — the product cut out of its
 * white background, standing with a soft shadow on a see-through 720 × 960 canvas (the tile's
 * colour shows behind it) — from one or two of the shop's own product photos.
 *
 *   node script/category-photo.mjs <category-slug> <front photo> [<back photo>] [--apply]
 *
 * Photos are the shop's /uploads/... addresses (or file paths). Without --apply it only writes the
 * picture and prints its address so it can be looked at first; with --apply it is also set as the
 * category's picture (the same as uploading it on the admin Categories page). Nothing else changes.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const [slug, front, back] = args.filter((a) => !a.startsWith("--"));
if (!slug || !front) {
  console.error("usage: node script/category-photo.mjs <category-slug> <front photo> [<back photo>] [--apply]");
  process.exit(1);
}

// the app's own settings (.env next to package.json)
const env = {};
try {
  for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || env.UPLOAD_DIR || "uploads");
const fileOf = (p) => (p.startsWith("/uploads/") ? path.join(UPLOAD_DIR, path.basename(p)) : path.resolve(p));

const W = 720, H = 960;

/** Square-window min / max filters on a 0/1 mask (separable). */
function erode(m, w, h, r) {
  return pass(pass(m, w, h, r, 0, true), w, h, r, 1, true);
}
function dilate(m, w, h, r) {
  return pass(pass(m, w, h, r, 0, false), w, h, r, 1, false);
}
function pass(m, w, h, r, axis, isMin) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = isMin ? 1 : 0;
      for (let k = -r; k <= r; k++) {
        const xx = axis === 0 ? x + k : x, yy = axis === 1 ? y + k : y;
        const inside = xx >= 0 && xx < w && yy >= 0 && yy < h;
        const p = inside ? m[yy * w + xx] : 0;
        if (isMin && !p) { v = 0; break; }
        if (!isMin && p) { v = 1; break; }
      }
      out[y * w + x] = v;
    }
  return out;
}

/** The product cut out of its white background: an RGBA buffer trimmed to the product. */
async function cutOut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  // background = near-white, colourless pixels joined to the edge of the photo
  const pale = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
    pale[i] = lo >= 228 && hi - lo <= 22 ? 1 : 0;
  }
  const bg = new Uint8Array(n);
  const stack = [];
  const push = (i) => { if (pale[i] && !bg[i]) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop();
    const x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  // the product: everything that is not background, without thin specks and lines left from the
  // photo (an opening), and one pixel in from the edge so no white rim stays around it
  let keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) keep[i] = bg[i] ? 0 : 1;
  const r = Math.max(3, Math.round(Math.min(w, h) / 220));
  keep = erode(dilate(erode(keep, w, h, r), w, h, r), w, h, 1);
  // a mask with a slightly softened edge, so the product does not look cut with scissors
  const mask = Buffer.alloc(n);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    mask[i] = 255;
    const x = i % w, y = (i - x) / w;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error(`nothing found in ${file}`);
  const blurred = await sharp(mask, { raw: { width: w, height: h, channels: 1 } }).blur(0.6).raw().toBuffer({ resolveWithObject: true });
  const step = blurred.info.channels;
  const out = Buffer.from(data);
  for (let i = 0; i < n; i++) out[i * 4 + 3] = Math.min(data[i * 4 + 3], blurred.data[i * step]);
  const pad = 2;
  const left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad);
  const width = Math.min(w, x1 + pad + 1) - left, height = Math.min(h, y1 + pad + 1) - top;
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).extract({ left, top, width, height }).png().toBuffer();
}

/** A product scaled to a height, with its soft shadow, ready to place. */
async function piece(file, height) {
  const cut = await sharp(await cutOut(file)).resize({ height, fit: "inside" }).png().toBuffer();
  const meta = await sharp(cut).metadata();
  const alpha = await sharp(cut).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
  const a = (i) => alpha.data[i * alpha.info.channels];
  const pad = 40;
  const sw = meta.width + pad * 2, sh = meta.height + pad * 2;
  const shadow = Buffer.alloc(sw * sh * 4);
  for (let y = 0; y < meta.height; y++)
    for (let x = 0; x < meta.width; x++) {
      const o = ((y + pad) * sw + (x + pad)) * 4;
      shadow[o + 0] = 60; shadow[o + 1] = 18; shadow[o + 2] = 40;
      shadow[o + 3] = Math.round(a(y * meta.width + x) * 0.26);
    }
  const shadowPng = await sharp(shadow, { raw: { width: sw, height: sh, channels: 4 } }).blur(16).png().toBuffer();
  return { cut, width: meta.width, height: meta.height, shadowPng, pad };
}

const layers = [];
const place = (p, cx, bottom) => {
  const left = Math.round(cx - p.width / 2), top = Math.round(bottom - p.height);
  layers.push({ input: p.shadowPng, left: left - p.pad + 10, top: top - p.pad + 16 });
  layers.push({ input: p.cut, left, top });
};

if (back) {
  const b = await piece(fileOf(back), 500);
  const f = await piece(fileOf(front), 580);
  place(b, W / 2 + 92, 640);
  place(f, W / 2 - 70, 672);
} else {
  const f = await piece(fileOf(front), 590);
  place(f, W / 2, 660);
}

// keep everything on the canvas (a wide piece could spill over the sides)
const safe = await Promise.all(
  layers.map(async (l) => {
    const m = await sharp(l.input).metadata();
    const left = Math.max(0, l.left), top = Math.max(0, l.top);
    const cropL = left - l.left, cropT = top - l.top;
    const width = Math.min(m.width - cropL, W - left), height = Math.min(m.height - cropT, H - top);
    const input = cropL || cropT || width < m.width || height < m.height
      ? await sharp(l.input).extract({ left: cropL, top: cropT, width, height }).png().toBuffer()
      : l.input;
    return { input, left, top };
  }),
);

const name = `cat-${slug}-${crypto.randomBytes(4).toString("hex")}.webp`;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(safe)
  .webp({ quality: 92, alphaQuality: 100, effort: 5 })
  .toFile(path.join(UPLOAD_DIR, name));
const url = `/uploads/${name}`;
console.log(`picture: ${url}`);

if (apply) {
  const { default: pg } = await import("pg");
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL || env.DATABASE_URL });
  await db.connect();
  const r = await db.query("UPDATE categories SET image = $1 WHERE slug = $2 AND parent_id IS NULL", [url, slug]);
  await db.end();
  console.log(r.rowCount ? `set on category "${slug}"` : `no main category "${slug}" found — nothing changed`);
}
