import { Router } from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { z } from "zod";
import { ART_KINDS, ORDER_STATUSES, type DashboardStats } from "@shared/types";
import { one, q, tx } from "../db";
import { requireAdmin } from "../auth";
import { getSettings, saveSettings } from "../settings";
import { listProducts, PRODUCT_SELECT, uniqueSlug } from "../catalog";
import { announceProduct } from "../discover";
import { saveImage, UPLOAD_DIR } from "../uploads";
import { saveProduct } from "../products";
import { acceptVideo, videoStatus } from "../video";
import { bulk } from "../bulk";
import { setItemsFromPhotos } from "../ai";
import { adminBundles } from "../bundles";
import { loadOrders } from "./store";
import { visitorsPeople, visitorsReport } from "../visitors";

export const admin = Router();
admin.use(requireAdmin);

export { UPLOAD_DIR };

// ───────────────────────────── Dashboard ─────────────────────────────

admin.get("/stats", async (_req, res) => {
  const settings = await getSettings();
  const sum = async (since: string) =>
    (await one<{ orders: number; revenue: number }>(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue FROM orders
       WHERE status <> 'cancelled' AND created_at >= ${since}`))!;
  const [today, week, month, counts, daily, topProducts, lowStock, recentOrders] = await Promise.all([
    sum("date_trunc('day', now())"), sum("now() - interval '7 days'"), sum("now() - interval '30 days'"),
    one<any>(`SELECT
      (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending,
      (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
      (SELECT COUNT(*) FROM products WHERE is_active) AS products,
      (SELECT COUNT(*) FROM messages WHERE NOT is_read) AS unread_messages,
      (SELECT COUNT(*) FROM reviews WHERE NOT is_approved) AS pending_reviews`),
    q(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
         COALESCE(SUM(o.total), 0) AS revenue, COUNT(o.id) AS orders
       FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d
       LEFT JOIN orders o ON date_trunc('day', o.created_at) = d AND o.status <> 'cancelled'
       GROUP BY d ORDER BY d`),
    q(`SELECT i.name, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id AND o.status <> 'cancelled'
       WHERE o.created_at >= now() - interval '30 days'
       GROUP BY i.name ORDER BY qty DESC LIMIT 5`),
    q(`SELECT p.id AS product_id, p.name, s.name AS shade_name, s.stock
       FROM shades s JOIN products p ON p.id = s.product_id AND p.is_active
       WHERE s.stock <= $1 ORDER BY s.stock, p.name LIMIT 12`, [settings.lowStockAt]),
    loadOrders("", [], 6),
  ]);
  const stats: DashboardStats = { today, week, month, ...counts, daily, topProducts, lowStock, recentOrders };
  res.json(stats);
});

// Real shoppers and where they came from.
admin.get("/visitors", async (req, res) => {
  res.json(await visitorsReport(String(req.query.range || "7")));
});
// Every visitor, one by one, and where each entered from.
admin.get("/visitors/people", async (req, res) => {
  res.json(await visitorsPeople(String(req.query.range || "7"), String(req.query.source || ""), Number(req.query.offset) || 0));
});

// ───────────────────────────── Uploads ─────────────────────────────

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 10 } });

// Every photo is resized and converted to WebP so the store stays fast.
admin.post("/upload", upload.array("files", 10), async (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) return res.status(400).json({ message: "Choose at least one image." });
  const urls: string[] = [];
  for (const file of files) {
    if (!file.mimetype.startsWith("image/")) return res.status(400).json({ message: "Only image files can be uploaded." });
    try { urls.push(await saveImage(file.buffer)); } catch {
      return res.status(400).json({ message: `"${file.originalname}" could not be read as an image.` });
    }
  }
  res.json({ urls });
});

// Product videos: up to 120 MB each, sound kept in the file, always muted on the store.
const TMP_DIR = path.join(UPLOAD_DIR, ".incoming");
fs.mkdirSync(TMP_DIR, { recursive: true });
const videoUpload = multer({ dest: TMP_DIR, limits: { fileSize: 120 * 1024 * 1024, files: 1 } });
admin.post("/upload-video", videoUpload.single("file"), (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ message: "Choose a video." });
  if (!/^video\//.test(file.mimetype) && !/\.(mp4|mov|m4v|webm|3gp)$/i.test(file.originalname)) {
    fs.rm(file.path, { force: true }, () => {});
    return res.status(400).json({ message: "Only video files can be uploaded here." });
  }
  const url = acceptVideo(file.path, file.originalname);
  res.json({ url, status: videoStatus(url) });
});
admin.get("/video-status", (req, res) => {
  res.json({ status: videoStatus(String(req.query.url || "")) });
});

admin.use("/bulk", bulk);
// A set's "what's inside" list, read from its photos by the AI (the admin checks and saves it).
admin.post("/set-items", async (req, res) => {
  const { images } = z.object({ images: z.array(z.string().max(300)).min(1).max(12) }).parse(req.body);
  try { res.json({ items: await setItemsFromPhotos(images) }); }
  catch (err: any) { res.status(400).json({ message: err?.message || "The AI could not read this set." }); }
});
admin.use("/bundles", adminBundles);

// ───────────────────────────── Products ─────────────────────────────

admin.get("/products", async (_req, res) => {
  res.json(await listProducts({ includeInactive: true, sort: "new", limit: 500 }));
});

admin.post("/products", async (req, res) => {
  const id = await saveProduct(null, req.body);
  const saved = await one(`${PRODUCT_SELECT} WHERE p.id = $1`, [id]);
  if (saved?.isActive) announceProduct(saved.slug);
  res.json(saved);
});
admin.put("/products/:id", async (req, res) => {
  const id = await saveProduct(Number(req.params.id), req.body);
  const saved = await one(`${PRODUCT_SELECT} WHERE p.id = $1`, [id]);
  if (saved?.isActive) announceProduct(saved.slug);
  res.json(saved);
});
// Quick switches from the product list (show/hide, bestseller, new, deal, limited).
admin.patch("/products/:id", async (req, res) => {
  const body = z.object({ isActive: z.boolean(), isFeatured: z.boolean(), isNew: z.boolean(), isDeal: z.boolean(), isLimited: z.boolean(), isSet: z.boolean() }).partial().parse(req.body);
  const map: Record<string, string> = { isActive: "is_active", isFeatured: "is_featured", isNew: "is_new", isDeal: "is_deal", isLimited: "is_limited", isSet: "is_set" };
  for (const [k, v] of Object.entries(body)) await q(`UPDATE products SET ${map[k]} = $1, updated_at = now() WHERE id = $2`, [v, Number(req.params.id)]);
  res.json({ ok: true });
});
admin.delete("/products/:id", async (req, res) => {
  await q("DELETE FROM products WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ───────────────────────── Categories & brands ─────────────────────────

const categorySchema = z.object({
  name: z.string().trim().min(2).max(60), image: z.string().max(300).nullable().default(null),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), art: z.enum(ART_KINDS as [string, ...string[]]),
  sortOrder: z.number().int().default(0), isActive: z.boolean().default(true),
  parentId: z.number().int().nullable().default(null),
});
admin.get("/categories", async (_req, res) => {
  res.json(await q(`SELECT c.*, (SELECT COUNT(DISTINCT pc.product_id) FROM product_categories pc JOIN categories cc ON cc.id = pc.category_id
      WHERE cc.id = c.id OR cc.parent_id = c.id) AS product_count FROM categories c ORDER BY c.sort_order, c.id`));
});
/** A subcategory sits one level under a main category, never under another subcategory or itself. */
async function checkParent(parentId: number | null, id?: number) {
  if (parentId == null) return;
  const parent = await one<{ parentId: number | null }>("SELECT parent_id FROM categories WHERE id = $1", [parentId]);
  if (!parent || parent.parentId != null || parentId === id) throw Object.assign(new Error("Pick a main category as the parent."), { status: 400 });
  if (id && (await one("SELECT 1 FROM categories WHERE parent_id = $1", [id]))) throw Object.assign(new Error("This category has subcategories, so it can't go under another one."), { status: 400 });
}
admin.post("/categories", async (req, res) => {
  const c = categorySchema.parse(req.body);
  await checkParent(c.parentId);
  res.json(await one("INSERT INTO categories (name, slug, image, color, art, sort_order, is_active, parent_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [c.name, await uniqueSlug("categories", c.name), c.image, c.color, c.art, c.sortOrder, c.isActive, c.parentId]));
});
admin.put("/categories/:id", async (req, res) => {
  const c = categorySchema.parse(req.body);
  const id = Number(req.params.id);
  await checkParent(c.parentId, id);
  res.json(await one("UPDATE categories SET name=$1, slug=$2, image=$3, color=$4, art=$5, sort_order=$6, is_active=$7, parent_id=$8 WHERE id=$9 RETURNING *",
    [c.name, await uniqueSlug("categories", c.name, id), c.image, c.color, c.art, c.sortOrder, c.isActive, c.parentId, id]));
});
admin.delete("/categories/:id", async (req, res) => {
  await q("DELETE FROM categories WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

const brandSchema = z.object({
  name: z.string().trim().min(1).max(60), logo: z.string().max(300).nullable().default(null),
  description: z.string().max(600).default(""), isFeatured: z.boolean().default(true),
  sortOrder: z.number().int().default(0), isActive: z.boolean().default(true),
});
admin.get("/brands", async (_req, res) => {
  res.json(await q(`SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id) AS product_count FROM brands b ORDER BY b.sort_order, b.name`));
});
admin.post("/brands", async (req, res) => {
  const b = brandSchema.parse(req.body);
  res.json(await one("INSERT INTO brands (name, slug, logo, description, is_featured, sort_order, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
    [b.name, await uniqueSlug("brands", b.name), b.logo, b.description, b.isFeatured, b.sortOrder, b.isActive]));
});
admin.put("/brands/:id", async (req, res) => {
  const b = brandSchema.parse(req.body);
  const id = Number(req.params.id);
  res.json(await one("UPDATE brands SET name=$1, slug=$2, logo=$3, description=$4, is_featured=$5, sort_order=$6, is_active=$7 WHERE id=$8 RETURNING *",
    [b.name, await uniqueSlug("brands", b.name, id), b.logo, b.description, b.isFeatured, b.sortOrder, b.isActive, id]));
});
// Quick switches from the brand list: on the home page, on the store. Or all at once.
admin.patch("/brands/:id", async (req, res) => {
  const b = z.object({ isFeatured: z.boolean(), isActive: z.boolean() }).partial().parse(req.body);
  if (b.isFeatured != null) await q("UPDATE brands SET is_featured = $1 WHERE id = $2", [b.isFeatured, Number(req.params.id)]);
  if (b.isActive != null) await q("UPDATE brands SET is_active = $1 WHERE id = $2", [b.isActive, Number(req.params.id)]);
  res.json({ ok: true });
});
admin.post("/brands/featured", async (req, res) => {
  const { on } = z.object({ on: z.boolean() }).parse(req.body);
  await q("UPDATE brands SET is_featured = $1", [on]);
  res.json({ ok: true });
});
admin.delete("/brands/:id", async (req, res) => {
  await q("DELETE FROM brands WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ───────────────────────────── Orders ─────────────────────────────

admin.get("/orders", async (req, res) => {
  const where: string[] = [];
  const params: any[] = [];
  const status = String(req.query.status || "");
  if ((ORDER_STATUSES as readonly string[]).includes(status)) { params.push(status); where.push(`o.status = $${params.length}`); }
  const search = String(req.query.q || "").trim();
  if (search) {
    params.push(`%${search}%`);
    where.push(`(o.order_number ILIKE $${params.length} OR o.customer_name ILIKE $${params.length} OR o.phone ILIKE $${params.length})`);
  }
  res.json(await loadOrders(where.length ? "WHERE " + where.join(" AND ") : "", params, 300));
});

/**
 * Puts an order's pieces back on the shelf (sign +1) or takes them again (sign -1).
 * Quantities are added up per shade and per product first: the same shade can sit in
 * two lines of one order (on its own and inside a bundle), and every line must count.
 * The order's discount code gets its use back too.
 */
async function moveStock(c: { query: (text: string, params?: any[]) => Promise<any> }, orderId: number, sign: 1 | -1) {
  await c.query(
    `UPDATE shades s SET stock = GREATEST(s.stock + $1::int * i.qty, 0)
     FROM (SELECT shade_id, SUM(qty)::int AS qty FROM order_items WHERE order_id = $2 AND shade_id IS NOT NULL GROUP BY shade_id) i
     WHERE i.shade_id = s.id`, [sign, orderId]);
  await c.query(
    `UPDATE products p SET sold_count = GREATEST(p.sold_count - $1::int * i.qty, 0)
     FROM (SELECT product_id, SUM(qty)::int AS qty FROM order_items WHERE order_id = $2 AND product_id IS NOT NULL GROUP BY product_id) i
     WHERE i.product_id = p.id`, [sign, orderId]);
  await c.query(
    `UPDATE discount_codes d SET used_count = GREATEST(d.used_count - $1::int, 0)
     FROM orders o WHERE o.id = $2 AND o.discount_code <> '' AND d.code = o.discount_code`, [sign, orderId]);
}

admin.patch("/orders/:id", async (req, res) => {
  const body = z.object({ status: z.enum(ORDER_STATUSES).optional(), adminNote: z.string().max(1000).optional() }).parse(req.body);
  const id = Number(req.params.id);
  await tx(async (c) => {
    const { rows } = await c.query("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw Object.assign(new Error("Order not found."), { status: 404 });
    const before: string = rows[0].status;
    if (body.status && body.status !== before) {
      // Cancelling puts the pieces back on the shelf; un-cancelling takes them again.
      if (body.status === "cancelled") await moveStock(c, id, 1);
      else if (before === "cancelled") await moveStock(c, id, -1);
      await c.query("UPDATE orders SET status = $1 WHERE id = $2", [body.status, id]);
    }
    if (body.adminNote != null) await c.query("UPDATE orders SET admin_note = $1 WHERE id = $2", [body.adminNote, id]);
  });
  res.json((await loadOrders("WHERE o.id = $1", [id], 1))[0]);
});

// Deleting an order removes it for good. One that was still on its way (new, confirmed
// or shipped) was never sold, so its pieces go back on the shelf first. A cancelled
// order already gave them back, and a delivered one really was sold: stock stays.
admin.delete("/orders/:id", async (req, res) => {
  const id = Number(req.params.id);
  await tx(async (c) => {
    const { rows } = await c.query("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw Object.assign(new Error("Order not found."), { status: 404 });
    if (rows[0].status !== "cancelled" && rows[0].status !== "delivered") await moveStock(c, id, 1);
    await c.query("DELETE FROM orders WHERE id = $1", [id]); // its items go with it
  });
  res.json({ ok: true });
});

// ───────────────────────── Discount codes ─────────────────────────

const codeSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/),
  type: z.enum(["percent", "fixed"]), value: z.number().min(0.01).max(100000),
  minSubtotal: z.number().min(0).default(0), maxUses: z.number().int().min(1).nullable().default(null),
  expiresAt: z.string().nullable().default(null), isActive: z.boolean().default(true),
}).refine((c) => c.type !== "percent" || c.value <= 100, { message: "A percentage can't be more than 100." });

admin.get("/codes", async (_req, res) => res.json(await q("SELECT * FROM discount_codes ORDER BY id DESC")));
admin.post("/codes", async (req, res) => {
  const c = codeSchema.parse(req.body);
  if (await one("SELECT id FROM discount_codes WHERE code = $1", [c.code])) return res.status(409).json({ message: "This code already exists." });
  res.json(await one("INSERT INTO discount_codes (code, type, value, min_subtotal, max_uses, expires_at, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
    [c.code, c.type, c.value, c.minSubtotal, c.maxUses, c.expiresAt || null, c.isActive]));
});
admin.put("/codes/:id", async (req, res) => {
  const c = codeSchema.parse(req.body);
  const id = Number(req.params.id);
  if (await one("SELECT id FROM discount_codes WHERE code = $1 AND id <> $2", [c.code, id])) return res.status(409).json({ message: "This code already exists." });
  res.json(await one("UPDATE discount_codes SET code=$1, type=$2, value=$3, min_subtotal=$4, max_uses=$5, expires_at=$6, is_active=$7 WHERE id=$8 RETURNING *",
    [c.code, c.type, c.value, c.minSubtotal, c.maxUses, c.expiresAt || null, c.isActive, id]));
});
admin.delete("/codes/:id", async (req, res) => {
  await q("DELETE FROM discount_codes WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ───────────────────────────── Reviews ─────────────────────────────

admin.get("/reviews", async (_req, res) => {
  res.json(await q(`SELECT r.*, p.name AS product_name FROM reviews r JOIN products p ON p.id = r.product_id ORDER BY r.is_approved, r.created_at DESC LIMIT 300`));
});
admin.patch("/reviews/:id", async (req, res) => {
  await q("UPDATE reviews SET is_approved = $1 WHERE id = $2", [!!req.body?.isApproved, Number(req.params.id)]);
  res.json({ ok: true });
});
admin.delete("/reviews/:id", async (req, res) => {
  await q("DELETE FROM reviews WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ───────────────────── Customers, subscribers, messages ─────────────────────

admin.get("/customers", async (_req, res) => {
  res.json(await q(`SELECT u.id, u.name, u.email, u.phone, u.role, u.is_blocked, u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status <> 'cancelled') AS order_count,
      COALESCE((SELECT SUM(o.total) FROM orders o WHERE o.user_id = u.id AND o.status <> 'cancelled'), 0) AS total_spent
    FROM users u ORDER BY u.created_at DESC LIMIT 500`));
});
admin.patch("/customers/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id) return res.status(400).json({ message: "You can't block your own account." });
  const blocked = !!req.body?.isBlocked;
  await q("UPDATE users SET is_blocked = $1 WHERE id = $2", [blocked, id]);
  if (blocked) await q(`DELETE FROM "session" WHERE (sess ->> 'userId')::int = $1`, [id]);
  res.json({ ok: true });
});
admin.get("/subscribers", async (_req, res) => res.json(await q("SELECT * FROM subscribers ORDER BY created_at DESC LIMIT 2000")));
admin.delete("/subscribers/:id", async (req, res) => {
  await q("DELETE FROM subscribers WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});
admin.get("/messages", async (_req, res) => res.json(await q("SELECT * FROM messages ORDER BY created_at DESC LIMIT 300")));
admin.patch("/messages/:id", async (req, res) => {
  await q("UPDATE messages SET is_read = $1 WHERE id = $2", [!!req.body?.isRead, Number(req.params.id)]);
  res.json({ ok: true });
});
admin.delete("/messages/:id", async (req, res) => {
  await q("DELETE FROM messages WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ───────────────────────────── Settings ─────────────────────────────

admin.put("/settings", async (req, res) => {
  res.json(await saveSettings(req.body ?? {}));
});
