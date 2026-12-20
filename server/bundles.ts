import { Router } from "express";
import { z } from "zod";
import type { Bundle, BundleItem } from "@shared/types";
import { one, pool, q, tx } from "./db";
import { uniqueSlug } from "./catalog";

/**
 * Saving bundles: a few products (each in one chosen shade) sold together at
 * one lower price. Value, saving and how many can be sold are always worked out
 * here from the live prices and stock, so the store never shows a stale saving.
 */

const round = (n: number) => Math.round(n * 100) / 100;

const BUNDLE_SELECT = `
  SELECT bu.*,
    COALESCE((SELECT json_agg(json_build_object(
        'shadeId', s.id, 'qty', bi.qty, 'productId', p.id, 'slug', p.slug, 'name', p.name, 'brandName', COALESCE(br.name, ''),
        'shadeName', s.name, 'shadeHex', s.hex, 'hasShades', (SELECT COUNT(*) FROM shades x WHERE x.product_id = p.id) > 1 OR s.hex <> '',
        'image', COALESCE(s.image, p.images->>0, ''), 'art', p.art,
        'price', COALESCE(CASE WHEN p.sale_price < p.price THEN p.sale_price END, p.price), 'stock', s.stock, 'active', p.is_active
      ) ORDER BY bi.sort_order, bi.id)
      FROM bundle_items bi JOIN shades s ON s.id = bi.shade_id JOIN products p ON p.id = s.product_id
      LEFT JOIN brands br ON br.id = p.brand_id WHERE bi.bundle_id = bu.id), '[]') AS items
  FROM bundles bu`;

function finish(b: any): Bundle {
  const items: BundleItem[] = (b.items || []).map((i: any) => ({ ...i, price: Number(i.price), stock: Number(i.stock), qty: Number(i.qty) }));
  const value = round(items.reduce((n, i) => n + i.price * i.qty, 0));
  const price = Number(b.price);
  const available = items.length && items.every((i) => i.active)
    ? Math.max(0, Math.min(...items.map((i) => Math.floor(i.stock / Math.max(1, i.qty))))) : 0;
  return { ...b, price, items, value, saving: Math.max(0, round(value - price)), available };
}

export async function loadBundles(where = "", params: any[] = []): Promise<Bundle[]> {
  const rows = await q<any>(`${BUNDLE_SELECT} ${where} ORDER BY bu.sort_order, bu.id DESC`, params);
  return rows.map(finish);
}

// ── store ──
export const storeBundles = Router();

storeBundles.get("/", async (_req, res) => {
  res.json((await loadBundles("WHERE bu.is_active")).filter((b) => b.items.length >= 2 && b.items.every((i) => i.active)));
});
storeBundles.get("/:slug", async (req, res) => {
  const [b] = await loadBundles("WHERE bu.is_active AND bu.slug = $1", [req.params.slug]);
  if (!b || !b.items.every((i) => i.active)) return res.status(404).json({ message: "This bundle is no longer available." });
  res.json(b);
});

/** Bundles a product is part of (for its product page). */
export async function bundlesWithProduct(productId: number): Promise<Bundle[]> {
  return (await loadBundles(
    "WHERE bu.is_active AND EXISTS (SELECT 1 FROM bundle_items bi JOIN shades s ON s.id = bi.shade_id WHERE bi.bundle_id = bu.id AND s.product_id = $1)",
    [productId],
  )).filter((b) => b.items.every((i) => i.active));
}

// ── admin ──
export const adminBundles = Router();

const bundleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(2000).default(""),
  image: z.string().max(300).nullable().default(null),
  price: z.number().min(0.5).max(100000),
  tag: z.string().trim().max(40).default(""),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
  items: z.array(z.object({ shadeId: z.number().int(), qty: z.number().int().min(1).max(20) })).min(2, "A bundle needs at least two products.").max(12),
});

adminBundles.get("/", async (_req, res) => res.json(await loadBundles()));

async function saveBundle(id: number | null, body: unknown) {
  const b = bundleSchema.parse(body);
  const slug = await uniqueSlug("bundles", b.name, id ?? undefined);
  return tx(async (c) => {
    const values = [b.name, slug, b.description, b.image, b.price, b.tag, b.isActive, b.isFeatured, b.sortOrder];
    let bundleId = id;
    if (bundleId) {
      await c.query("UPDATE bundles SET name=$1, slug=$2, description=$3, image=$4, price=$5, tag=$6, is_active=$7, is_featured=$8, sort_order=$9 WHERE id=$10", [...values, bundleId]);
    } else {
      const { rows } = await c.query("INSERT INTO bundles (name, slug, description, image, price, tag, is_active, is_featured, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id", values);
      bundleId = rows[0].id as number;
    }
    await c.query("DELETE FROM bundle_items WHERE bundle_id = $1", [bundleId]);
    for (const [i, item] of b.items.entries()) {
      await c.query("INSERT INTO bundle_items (bundle_id, shade_id, qty, sort_order) VALUES ($1,$2,$3,$4)", [bundleId, item.shadeId, item.qty, i]);
    }
    return bundleId!;
  });
}

adminBundles.post("/", async (req, res) => {
  const id = await saveBundle(null, req.body);
  res.json((await loadBundles("WHERE bu.id = $1", [id]))[0]);
});
adminBundles.put("/:id", async (req, res) => {
  const id = await saveBundle(Number(req.params.id), req.body);
  res.json((await loadBundles("WHERE bu.id = $1", [id]))[0]);
});
adminBundles.patch("/:id", async (req, res) => {
  const b = z.object({ isActive: z.boolean(), isFeatured: z.boolean() }).partial().parse(req.body);
  if (b.isActive != null) await pool.query("UPDATE bundles SET is_active = $1 WHERE id = $2", [b.isActive, Number(req.params.id)]);
  if (b.isFeatured != null) await pool.query("UPDATE bundles SET is_featured = $1 WHERE id = $2", [b.isFeatured, Number(req.params.id)]);
  res.json({ ok: true });
});
adminBundles.delete("/:id", async (req, res) => {
  await pool.query("DELETE FROM bundles WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

