import { z } from "zod";
import { ART_KINDS } from "@shared/types";
import { q, tx } from "./db";
import { uniqueSlug } from "./catalog";

const media = z.string().max(300).regex(/^\/uploads\/[A-Za-z0-9._-]+$|^https?:\/\//, "Not a valid file address.");

export const productSchema = z.object({
  name: z.string().trim().min(2).max(140),
  brandId: z.number().int().nullable(),
  categoryId: z.number().int().nullable(),
  categoryIds: z.array(z.number().int()).max(40).optional(),
  description: z.string().max(4000).default(""),
  howToUse: z.string().max(4000).default(""),
  ingredients: z.string().max(6000).default(""),
  price: z.number().min(0).max(100000),
  salePrice: z.number().min(0).max(100000).nullable(),
  images: z.array(z.string().max(300)).max(12).default([]),
  videos: z.array(media).max(6).default([]),
  art: z.enum(ART_KINDS as [string, ...string[]]),
  finish: z.string().trim().max(40).default(""),
  isActive: z.boolean(), isFeatured: z.boolean(), isNew: z.boolean(), isDeal: z.boolean(),
  isLimited: z.boolean().default(false),
  isSet: z.boolean().default(false),
  setItems: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  setValue: z.number().min(0).max(100000).nullable().default(null),
  shades: z.array(z.object({
    id: z.number().int().optional(),
    name: z.string().trim().max(60).default(""),
    hex: z.string().trim().regex(/^(#[0-9a-fA-F]{6})?$/).default(""),
    family: z.string().trim().max(20).default(""),
    stock: z.number().int().min(0).max(100000),
    image: z.string().max(300).nullable().default(null),
  })).min(1).max(80),
});

/** Create (id null) or update a product with its shades, in one transaction. */
export async function saveProduct(id: number | null, body: unknown): Promise<number> {
  const p = productSchema.parse(body);
  // Several categories and subcategories; the main one (breadcrumb, related products)
  // comes from the first one picked: itself, or the category above it.
  const ids = [...new Set(p.categoryIds ?? (p.categoryId ? [p.categoryId] : []))];
  const cats = ids.length ? await q<{ id: number; parentId: number | null }>("SELECT id, parent_id FROM categories WHERE id = ANY($1::int[])", [ids]) : [];
  const picked = ids.map((x) => cats.find((c) => c.id === x)).filter(Boolean) as { id: number; parentId: number | null }[];
  p.categoryId = picked[0] ? picked[0].parentId ?? picked[0].id : null;
  const slug = await uniqueSlug("products", p.name, id ?? undefined);
  return tx(async (c) => {
    const values = [p.name, slug, p.brandId, p.categoryId, p.description, p.howToUse, p.ingredients, p.price,
      p.salePrice && p.salePrice < p.price ? p.salePrice : null, JSON.stringify(p.images), p.art, p.finish,
      p.isActive, p.isFeatured, p.isNew, p.isDeal, p.isLimited, JSON.stringify(p.videos),
      p.isSet, JSON.stringify(p.isSet ? p.setItems : []), p.isSet && p.setValue ? p.setValue : null];
    let productId = id;
    if (productId) {
      await c.query(
        `UPDATE products SET name=$1, slug=$2, brand_id=$3, category_id=$4, description=$5, how_to_use=$6, ingredients=$7,
           price=$8, sale_price=$9, images=$10::jsonb, art=$11, finish=$12, is_active=$13, is_featured=$14, is_new=$15, is_deal=$16,
           is_limited=$17, videos=$18::jsonb, is_set=$19, set_items=$20::jsonb, set_value=$21, updated_at=now()
         WHERE id=$22`, [...values, productId]);
    } else {
      const { rows } = await c.query(
        `INSERT INTO products (name, slug, brand_id, category_id, description, how_to_use, ingredients, price, sale_price,
           images, art, finish, is_active, is_featured, is_new, is_deal, is_limited, videos, is_set, set_items, set_value)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20::jsonb,$21) RETURNING id`, values);
      productId = rows[0].id as number;
    }
    await c.query("DELETE FROM product_categories WHERE product_id = $1", [productId]);
    for (const cat of picked) await c.query("INSERT INTO product_categories (product_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [productId, cat.id]);
    // Keep existing shade rows (orders point at them); add new ones; remove deleted ones.
    const keep = p.shades.filter((s) => s.id).map((s) => s.id);
    await c.query("DELETE FROM shades WHERE product_id = $1 AND NOT (id = ANY($2::int[]))", [productId, keep]);
    for (const [i, s] of p.shades.entries()) {
      const sv = [s.name, s.hex, s.family, s.stock, s.image, i];
      if (s.id) await c.query("UPDATE shades SET name=$1, hex=$2, family=$3, stock=$4, image=$5, sort_order=$6 WHERE id=$7 AND product_id=$8", [...sv, s.id, productId]);
      else await c.query("INSERT INTO shades (name, hex, family, stock, image, sort_order, product_id) VALUES ($1,$2,$3,$4,$5,$6,$7)", [...sv, productId]);
    }
    return productId!;
  });
}

/**
 * Once, at start-up: products already on the store whose name says they are a set
 * (Set, Kit, Duo, Trio, Gift, Vault...) become value sets. The admin can switch
 * any of them off; it never runs again after that.
 */
export async function detectSets(): Promise<void> {
  const done = await q("SELECT 1 FROM settings WHERE key = '_setsDetected'");
  if (done.length) return;
  await q(`UPDATE products SET is_set = TRUE WHERE NOT is_set AND name ~* '\\m(set|sets|kit|duo|duos|trio|quad|vault|gift|coffret)\\M'`);
  await q(`INSERT INTO settings (key, value) VALUES ('_setsDetected', '"v1"'::jsonb) ON CONFLICT (key) DO NOTHING`);
}
