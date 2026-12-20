import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { ArtKind, BulkData, BulkItem, BulkState } from "@shared/types";
import { one, pool, q } from "./db";
import { uniqueSlug } from "./catalog";
import { saveImage } from "./uploads";
import { saveProduct } from "./products";
import { AiStop, aiKey, fillFromPhotos } from "./ai";

/**
 * Bulk upload: drop many photos, put the photos of one product together, let the
 * AI fill each listing, check it, publish. Everything lives in bulk_items on the
 * server, and the AI runs here too, so closing the page or the phone never stops
 * or loses anything. A product the AI already filled is never sent again unless
 * the admin asks for it (each answer costs money).
 */
export const bulk = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 10 } });

// ── the AI queue (one product at a time, in the background) ──
let queue: number[] = [];
let running = false;
let aiStopped = "";
const durations: number[] = [];

export async function resetBulkQueue() {
  // a restart in the middle of a run: those products wait for the next press
  await pool.query("UPDATE bulk_items SET status = 'new' WHERE status IN ('queued', 'working')");
}

async function pump() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const id = queue.shift()!;
      const item = await one<BulkItem>("UPDATE bulk_items SET status = 'working', error = '' WHERE id = $1 AND status = 'queued' RETURNING *", [id]);
      if (!item) continue;
      const started = Date.now();
      try {
        const [brands, categories] = await Promise.all([
          q<{ name: string }>("SELECT name FROM brands WHERE is_active ORDER BY name"),
          q<{ id: number; name: string; parentId: number | null }>("SELECT id, name, parent_id FROM categories WHERE is_active ORDER BY sort_order, id"),
        ]);
        const pathOf = (c: { name: string; parentId: number | null }) => {
          const parent = c.parentId ? categories.find((x) => x.id === c.parentId) : null;
          return parent ? `${parent.name} > ${c.name}` : c.name;
        };
        const { categoryNames = [], ...ai } = await fillFromPhotos(item.images, brands.map((b) => b.name), categories.map(pathOf));
        const norm = (v: string) => v.toLowerCase().replace(/\s*>\s*/g, ">").trim();
        const categoryIds = [...new Set(categoryNames.map((n) =>
          (categories.find((c) => norm(pathOf(c)) === norm(n)) || categories.find((c) => norm(c.name) === norm(n.split(">").pop() || "")))?.id,
        ).filter((x): x is number => !!x))];
        // whatever the admin already typed (price, stock, categories...) stays; the AI fills the rest
        const data = { ...ai, categoryIds, ...pickTyped(item.data) };
        await pool.query("UPDATE bulk_items SET status = 'filled', data = $2::jsonb, error = '' WHERE id = $1", [id, JSON.stringify(data)]);
        durations.push((Date.now() - started) / 1000);
        if (durations.length > 20) durations.shift();
      } catch (err: any) {
        if (err instanceof AiStop) {
          aiStopped = err.message;
          await pool.query("UPDATE bulk_items SET status = 'new' WHERE id = ANY($1::int[]) OR status IN ('queued', 'working')", [[id, ...queue]]);
          queue = [];
          break;
        }
        await pool.query("UPDATE bulk_items SET status = 'error', error = $2 WHERE id = $1", [id, String(err?.message || "The AI could not fill this one.").slice(0, 300)]);
      }
    }
  } finally {
    running = false;
  }
}

/** Fields the admin set by hand before the AI ran; they win over the AI. */
function pickTyped(data: Partial<BulkData>): Partial<BulkData> {
  const out: Partial<BulkData> = {};
  if (data.price != null) out.price = data.price;
  if (data.salePrice != null) out.salePrice = data.salePrice;
  if (data.stock != null) out.stock = data.stock;
  if (data.categoryIds?.length) out.categoryIds = data.categoryIds;
  return out;
}

async function state(): Promise<BulkState> {
  const items = await q<BulkItem>("SELECT * FROM bulk_items ORDER BY id");
  const secondsEach = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 9;
  return { items, aiReady: !!aiKey(), aiStopped, secondsEach: Math.round(secondsEach * 10) / 10 };
}

bulk.get("/", async (_req, res) => res.json(await state()));

// Photos in: each one starts as its own product; the admin puts them together after.
bulk.post("/photos", upload.array("files", 10), async (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) return res.status(400).json({ message: "Choose at least one image." });
  for (const file of files) {
    if (!file.mimetype.startsWith("image/")) return res.status(400).json({ message: "Only image files can be uploaded." });
    let url: string;
    try { url = await saveImage(file.buffer); } catch { return res.status(400).json({ message: `"${file.originalname}" could not be read as an image.` }); }
    await pool.query("INSERT INTO bulk_items (images) VALUES ($1::jsonb)", [JSON.stringify([url])]);
  }
  res.json(await state());
});

const ids = z.object({ ids: z.array(z.number().int()).min(1).max(500) });

// Several photos are one product.
bulk.post("/merge", async (req, res) => {
  const { ids: list } = ids.parse(req.body);
  const rows = await q<BulkItem>("SELECT * FROM bulk_items WHERE id = ANY($1::int[])", [list]);
  if (rows.length < 2) return res.status(400).json({ message: "Pick at least two photos." });
  const ordered = list.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as BulkItem[];
  const keep = ordered.find((r) => r.status === "filled") || ordered[0];
  const images = [...new Set(ordered.flatMap((r) => r.images))].slice(0, 12);
  await pool.query("UPDATE bulk_items SET images = $2::jsonb WHERE id = $1", [keep.id, JSON.stringify(images)]);
  await pool.query("DELETE FROM bulk_items WHERE id = ANY($1::int[]) AND id <> $2 AND status NOT IN ('queued', 'working')", [list, keep.id]);
  res.json(await state());
});

// One product back into single photos.
bulk.post("/:id/split", async (req, res) => {
  const item = await one<BulkItem>("SELECT * FROM bulk_items WHERE id = $1", [Number(req.params.id)]);
  if (!item || item.images.length < 2) return res.json(await state());
  await pool.query("UPDATE bulk_items SET images = $2::jsonb WHERE id = $1", [item.id, JSON.stringify(item.images.slice(0, 1))]);
  for (const url of item.images.slice(1)) await pool.query("INSERT INTO bulk_items (images) VALUES ($1::jsonb)", [JSON.stringify([url])]);
  res.json(await state());
});

const dataSchema = z.object({
  name: z.string().max(140), brand: z.string().max(60), category: z.string().max(60), categoryIds: z.array(z.number().int()).max(40),
  description: z.string().max(4000), howToUse: z.string().max(4000), ingredients: z.string().max(6000), finish: z.string().max(40),
  price: z.number().min(0).max(100000).nullable(), salePrice: z.number().min(0).max(100000).nullable(), stock: z.number().int().min(0).max(100000),
  shades: z.array(z.object({ name: z.string().max(60), hex: z.string().max(7), family: z.string().max(20), stock: z.number().int().min(0).max(100000) })).max(80),
  isNew: z.boolean(), isLimited: z.boolean(), isFeatured: z.boolean(),
  isSet: z.boolean(), setItems: z.array(z.string().max(160)).max(30),
}).partial();

// Saved as the admin types, so nothing is lost on a phone.
bulk.patch("/:id", async (req, res) => {
  const body = z.object({ data: dataSchema.optional(), images: z.array(z.string().max(300)).min(1).max(12).optional() }).parse(req.body);
  const id = Number(req.params.id);
  if (body.data) await pool.query("UPDATE bulk_items SET data = data || $2::jsonb WHERE id = $1", [id, JSON.stringify(body.data)]);
  if (body.images) await pool.query("UPDATE bulk_items SET images = $2::jsonb WHERE id = $1", [id, JSON.stringify(body.images)]);
  res.json({ ok: true });
});

// The same change for many products at once (price, stock, New, Limited...).
bulk.post("/apply", async (req, res) => {
  const body = ids.extend({ data: dataSchema }).parse(req.body);
  await pool.query("UPDATE bulk_items SET data = data || $2::jsonb WHERE id = ANY($1::int[])", [body.ids, JSON.stringify(body.data)]);
  res.json(await state());
});

bulk.post("/remove", async (req, res) => {
  const { ids: list } = ids.parse(req.body);
  queue = queue.filter((id) => !list.includes(id));
  await pool.query("DELETE FROM bulk_items WHERE id = ANY($1::int[]) AND status <> 'working'", [list]);
  res.json(await state());
});

// Start the AI. Products it already filled are skipped unless `redo` is set.
bulk.post("/ai", async (req, res) => {
  const body = ids.extend({ redo: z.boolean().default(false) }).parse(req.body);
  if (!aiKey()) return res.status(400).json({ message: "No AI key on the server yet (GEMINI_API_KEY)." });
  aiStopped = "";
  const statuses = body.redo ? ["new", "error", "filled"] : ["new", "error"];
  const rows = await q<{ id: number }>(
    "UPDATE bulk_items SET status = 'queued', error = '' WHERE id = ANY($1::int[]) AND status = ANY($2::text[]) RETURNING id", [body.ids, statuses]);
  for (const r of rows.sort((a, b) => a.id - b.id)) if (!queue.includes(r.id)) queue.push(r.id);
  pump();
  res.json(await state());
});

bulk.post("/ai/stop", async (_req, res) => {
  const waiting = queue;
  queue = [];
  if (waiting.length) await pool.query("UPDATE bulk_items SET status = 'new' WHERE id = ANY($1::int[]) AND status = 'queued'", [waiting]);
  res.json(await state());
});

// Publish: each ready product becomes a real product on the store.
bulk.post("/publish", async (req, res) => {
  const { ids: list } = ids.parse(req.body);
  const rows = await q<BulkItem>("SELECT * FROM bulk_items WHERE id = ANY($1::int[]) AND status NOT IN ('queued', 'working') ORDER BY id", [list]);
  const categories = await q<{ id: number; name: string; art: ArtKind; parentId: number | null }>("SELECT id, name, art, parent_id FROM categories");
  let published = 0;
  const failed: { id: number; message: string }[] = [];
  for (const item of rows) {
    const d = item.data;
    if (!d.name || d.name.trim().length < 2) { failed.push({ id: item.id, message: "Give it a name." }); continue; }
    if (!(Number(d.price) > 0)) { failed.push({ id: item.id, message: "Set a price." }); continue; }
    try {
      const brandId = await brandFor(d.brand || "");
      const byName = categories.find((c) => c.name.toLowerCase() === (d.category || "").trim().toLowerCase());
      const categoryIds = (d.categoryIds || []).filter((id) => categories.some((c) => c.id === id));
      if (!categoryIds.length && byName) categoryIds.push(byName.id);
      const first = categories.find((c) => c.id === categoryIds[0]);
      const cat = first?.parentId ? categories.find((c) => c.id === first.parentId) : first;
      const shades = (d.shades || []).filter((s) => s.name.trim());
      await saveProduct(null, {
        name: d.name.trim(), brandId, categoryId: cat?.id ?? null, categoryIds,
        description: d.description || "", howToUse: d.howToUse || "", ingredients: d.ingredients || "",
        price: Number(d.price), salePrice: d.salePrice && d.salePrice < Number(d.price) ? d.salePrice : null,
        images: item.images, videos: [], art: cat?.art || "lipstick", finish: d.finish || "",
        isActive: true, isFeatured: !!d.isFeatured, isNew: d.isNew !== false, isDeal: false, isLimited: !!d.isLimited,
        isSet: !!d.isSet, setItems: (d.setItems || []).map((x) => x.trim()).filter(Boolean), setValue: null,
        shades: shades.length
          ? shades.map((s) => ({ name: s.name.trim(), hex: /^#[0-9a-fA-F]{6}$/.test(s.hex) ? s.hex.toUpperCase() : "", family: s.family || "", stock: Math.max(0, Math.round(s.stock || 0)) }))
          : [{ name: "", hex: "", family: "", stock: Math.max(0, Math.round(d.stock ?? 5)) }],
      });
      await pool.query("DELETE FROM bulk_items WHERE id = $1", [item.id]);
      published++;
    } catch (err: any) {
      failed.push({ id: item.id, message: String(err?.message || "Could not be published.").slice(0, 200) });
    }
  }
  res.json({ ...(await state()), published, failed });
});

/** The brand by name; a brand the store does not have yet is added. */
async function brandFor(name: string): Promise<number | null> {
  const clean = name.trim();
  if (!clean) return null;
  const found = await one<{ id: number }>("SELECT id FROM brands WHERE lower(name) = lower($1)", [clean]);
  if (found) return found.id;
  const top = await one<{ max: number }>("SELECT COALESCE(MAX(sort_order), 0)::int AS max FROM brands");
  const made = await one<{ id: number }>("INSERT INTO brands (name, slug, sort_order) VALUES ($1, $2, $3) RETURNING id",
    [clean, await uniqueSlug("brands", clean), (top?.max ?? 0) + 1]);
  return made!.id;
}
