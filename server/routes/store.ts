import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Order, Review } from "@shared/types";
import { one, q, tx } from "../db";
import { getSettings } from "../settings";
import { listProducts, PRODUCT_SELECT } from "../catalog";
import { buildQuote } from "../pricing";
import { rankBagSuggestions } from "../bagSuggest";
import { bundlesWithProduct, loadBundles } from "../bundles";
import { sendOrderEmail } from "../mail";
import { visitHit } from "../visitors";

export const store = Router();

const writeLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { message: "Too many requests. Please try again in a few minutes." } });

// A store page was opened: counted for the admin's Visitors page (see ../visitors.ts).
store.post("/visit", visitHit);

// Everything the layout needs, in one request.
store.get("/bootstrap", async (_req, res) => {
  const [settings, categories, brands, counts] = await Promise.all([
    getSettings(),
    q(`SELECT c.*, (SELECT COUNT(DISTINCT pc.product_id) FROM product_categories pc
         JOIN products p ON p.id = pc.product_id AND p.is_active JOIN categories cc ON cc.id = pc.category_id
         WHERE cc.id = c.id OR cc.parent_id = c.id) AS product_count
       FROM categories c WHERE c.is_active AND (c.parent_id IS NULL OR EXISTS (SELECT 1 FROM categories pa WHERE pa.id = c.parent_id AND pa.is_active))
       ORDER BY c.sort_order, c.id`),
    q(`SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.is_active) AS product_count
       FROM brands b WHERE b.is_active ORDER BY b.sort_order, b.name`),
    one<{ limited: number; sets: number; bundles: number; families: string[] }>(`SELECT (SELECT COUNT(*)::int FROM products WHERE is_active AND is_limited) AS limited,
      (SELECT COUNT(*)::int FROM products WHERE is_active AND is_set) AS sets,
      (SELECT COUNT(*)::int FROM bundles WHERE is_active) AS bundles,
      COALESCE((SELECT json_agg(DISTINCT s.family) FROM shades s JOIN products p ON p.id = s.product_id AND p.is_active WHERE s.family <> ''), '[]') AS families`),
  ]);
  res.json({ settings, categories, brands, limitedCount: counts?.limited ?? 0, setCount: counts?.sets ?? 0, bundleCount: counts?.bundles ?? 0, shadeFamilies: counts?.families ?? [] });
});

store.get("/products", async (req, res) => {
  const s = (k: string) => (typeof req.query[k] === "string" ? (req.query[k] as string) : undefined);
  const n = (k: string) => (s(k) && !isNaN(Number(s(k))) ? Number(s(k)) : undefined);
  const ids = s("ids")?.split(",").map(Number).filter(Number.isInteger).slice(0, 60);
  const products = await listProducts({
    category: s("category"), brand: s("brand"), search: s("q"), family: s("family"),
    sale: s("sale") === "1", isNew: s("new") === "1", featured: s("featured") === "1", deal: s("deal") === "1", limited: s("limited") === "1", sets: s("set") === "1",
    min: n("min"), max: n("max"), ids, sort: s("sort"), limit: n("limit"),
  });
  res.json(products);
});

store.get("/products/:slug", async (req, res) => {
  const product = await one<any>(`${PRODUCT_SELECT} WHERE p.slug = $1 AND p.is_active`, [req.params.slug]);
  if (!product) return res.status(404).json({ message: "Product not found." });
  const [reviews, related, bundles] = await Promise.all([
    q<Review>("SELECT id, product_id, name, rating, comment, created_at FROM reviews WHERE product_id = $1 AND is_approved ORDER BY created_at DESC LIMIT 50", [product.id]),
    q(`${PRODUCT_SELECT} WHERE p.is_active AND p.id <> $1 AND (p.category_id = $2 OR p.brand_id = $3)
       ORDER BY (p.category_id IS DISTINCT FROM $2), p.sold_count DESC LIMIT 8`, [product.id, product.categoryId, product.brandId]),
    bundlesWithProduct(product.id),
  ]);
  res.json({ product, reviews, related, bundles });
});

store.post("/products/:id/reviews", writeLimit, async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(60),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(800).default(""),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ message: "Please add your name and a rating." });
  const product = await one("SELECT id FROM products WHERE id = $1 AND is_active", [Number(req.params.id)]);
  if (!product) return res.status(404).json({ message: "Product not found." });
  await q("INSERT INTO reviews (product_id, user_id, name, rating, comment) VALUES ($1,$2,$3,$4,$5)",
    [product.id, req.user?.id ?? null, body.data.name, body.data.rating, body.data.comment]);
  res.json({ message: "Thank you. Your review will appear once it is approved." });
});

const lineSchema = z.object({ shadeId: z.number().int(), qty: z.number().int().min(1).max(20) });
const bundleLineSchema = z.object({ bundleId: z.number().int(), qty: z.number().int().min(1).max(10) });

// Generous for normal shopping, but stops anyone guessing discount codes by the thousand.
const quoteLimit = rateLimit({ windowMs: 5 * 60 * 1000, limit: 150, standardHeaders: true, legacyHeaders: false,
  message: { message: "Too many requests. Please try again in a few minutes." } });

store.post("/quote", quoteLimit, async (req, res) => {
  const body = z.object({
    lines: z.array(lineSchema).max(60), bundles: z.array(bundleLineSchema).max(20).default([]), code: z.string().max(40).optional(), zoneId: z.string().max(40).optional(),
    offer: z.enum(["delivery", "gift", "bundle"]).nullish(),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ message: "Invalid bag." });
  res.json(await buildQuote(body.data, await getSettings()));
});

// "Goes well with your bag": picked for this bag and this shopper (see server/bagSuggest.ts).
// The catalogue and the categories are read at most once a minute.
let catalogCache: { at: number; products: Awaited<ReturnType<typeof listProducts>>; parent: Map<number, { slug: string; parentId: number | null }> } | null = null;
async function catalogForSuggestions() {
  if (catalogCache && Date.now() - catalogCache.at < 60_000) return catalogCache;
  const [products, cats] = await Promise.all([
    listProducts({ limit: 500 }),
    q<{ id: number; slug: string; parentId: number | null }>("SELECT id, slug, parent_id FROM categories"),
  ]);
  catalogCache = { at: Date.now(), products, parent: new Map(cats.map((c) => [c.id, { slug: c.slug, parentId: c.parentId }])) };
  return catalogCache;
}

store.post("/bag/suggestions", quoteLimit, async (req, res) => {
  const ids = z.array(z.number().int()).max(60).default([]);
  const body = z.object({
    lines: z.array(lineSchema).max(60), bundles: z.array(bundleLineSchema).max(20).default([]),
    code: z.string().max(40).optional(), zoneId: z.string().max(40).optional(), offer: z.enum(["delivery", "gift", "bundle"]).nullish(),
    wishlist: ids, viewed: ids, seen: z.record(z.string(), z.number()).default({}), seed: z.string().max(80).default(""),
    limit: z.number().int().min(1).max(8).default(6),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ message: "Invalid bag." });
  const b = body.data;
  const settings = await getSettings();
  const [quote, cat] = await Promise.all([buildQuote(b, settings), catalogForSuggestions()]);
  const bagIds = [...new Set(quote.lines.map((l) => l.productId))];
  const together: Record<number, number> = {};
  if (bagIds.length) {
    const rows = await q<{ productId: number; n: number }>(
      `SELECT o2.product_id, COUNT(DISTINCT o2.order_id)::int AS n FROM order_items o1
       JOIN order_items o2 ON o2.order_id = o1.order_id AND o2.product_id <> o1.product_id
       JOIN orders o ON o.id = o1.order_id AND o.status <> 'cancelled'
       WHERE o1.product_id = ANY($1::int[]) AND o2.product_id IS NOT NULL GROUP BY o2.product_id`, [bagIds]);
    for (const r of rows) together[r.productId] = r.n;
  }
  const kindOf = (p: { categoryId: number | null }) => {
    let c = p.categoryId != null ? cat.parent.get(p.categoryId) : undefined;
    for (let i = 0; c && c.parentId != null && i < 4; i++) c = cat.parent.get(c.parentId);
    return c?.slug || "other";
  };
  // the delivery reason only while the delivery offer is the one still to reach
  const delivery = quote.offers.find((o) => o.id === "delivery");
  const remaining = delivery && !delivery.unlocked ? delivery.remaining : 0;
  const seen: Record<number, number> = {};
  for (const [k, v] of Object.entries(b.seen)) if (Number.isInteger(Number(k))) seen[Number(k)] = Math.min(10, Math.max(0, Number(v) || 0));
  const day = new Date().toISOString().slice(0, 10);
  res.json(rankBagSuggestions({
    products: cat.products, kindOf, bagProductIds: bagIds, spend: quote.subtotal, deliveryRemaining: remaining,
    wishlist: b.wishlist, viewed: b.viewed, together, seen, seed: `${b.seed}:${day}`, limit: b.limit,
  }));
});

const orderSchema = z.object({
  lines: z.array(lineSchema).max(60),
  bundles: z.array(bundleLineSchema).max(20).default([]),
  code: z.string().max(40).optional(),
  zoneId: z.string().min(1).max(40),
  offer: z.enum(["delivery", "gift", "bundle"]).nullish(),
  customerName: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{6,18}$/),
  email: z.union([z.string().trim().email().max(120), z.literal("")]).default(""),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(3).max(300),
  notes: z.string().trim().max(500).default(""),
  expectedTotal: z.number().optional(),
});

store.post("/orders", writeLimit, async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const labels: Record<string, string> = {
      customerName: "Please enter your full name.", phone: "Please enter a valid phone number.",
      email: "Please enter a valid email, or leave it empty.", city: "Please enter your city.",
      address: "Please enter your delivery address.", zoneId: "Please choose a delivery area.", lines: "Your bag is empty.",
    };
    return res.status(400).json({ message: labels[field] || "Please check your details.", field });
  }
  const data = parsed.data;
  if (!data.lines.length && !data.bundles.length) return res.status(400).json({ message: "Your bag is empty.", field: "lines" });
  const settings = await getSettings();
  if (!req.user && !settings.guestCheckout) return res.status(401).json({ message: "Please sign in to place an order." });
  const zone = settings.zones.find((z) => z.id === data.zoneId);
  if (!zone) return res.status(400).json({ message: "Please choose a delivery area.", field: "zoneId" });

  try {
    const order = await tx(async (client) => {
      // Lock the shade rows so two customers can't buy the last piece at once.
      const quote = await buildQuote(data, settings, client, true);
      const asked = data.lines.reduce((n, l) => n + l.qty, 0) + data.bundles.reduce((n, b) => n + b.qty, 0);
      if ((!quote.lines.length && !quote.bundles.length) || quote.removed > 0 || quote.itemCount < asked) {
        throw Object.assign(new Error("Some items in your bag just sold out. We updated your bag."), { status: 409 });
      }
      if (data.expectedTotal != null && Math.abs(data.expectedTotal - quote.total) > 0.01) {
        throw Object.assign(new Error("Prices changed while you were checking out. Please review your order."), { status: 409 });
      }
      const { rows } = await client.query(
        `INSERT INTO orders (order_number, user_id, customer_name, phone, email, city, address, notes, zone_name,
           subtotal, bundle_discount, code_discount, discount_code, shipping, shipping_discount, total, gift)
         VALUES ('tmp-' || gen_random_uuid(), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
        [req.user?.id ?? null, data.customerName, data.phone, data.email, data.city, data.address, data.notes, zone.name,
         quote.subtotal, quote.bundleDiscount, quote.codeDiscount, quote.discountCode, quote.shipping, quote.shippingDiscount, quote.total, quote.gift],
      );
      const id: number = rows[0].id;
      const orderNumber = `SB-${10000 + id}`;
      await client.query("UPDATE orders SET order_number = $1 WHERE id = $2", [orderNumber, id]);
      for (const l of quote.lines) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, shade_id, name, brand_name, shade_name, shade_hex, image, art, price, qty)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [id, l.productId, l.shadeId, l.name, l.brandName, l.hasShades ? l.shadeName : "", l.shadeHex, l.image, l.art, l.price, l.qty],
        );
        await client.query("UPDATE shades SET stock = stock - $1 WHERE id = $2", [l.qty, l.shadeId]);
        await client.query("UPDATE products SET sold_count = sold_count + $1 WHERE id = $2", [l.qty, l.productId]);
      }
      // A bundle goes in as its pieces, each marked with the bundle's name; the bundle
      // price is shared over them in proportion to their own prices.
      if (quote.bundles.length) {
        const full = await loadBundles("WHERE bu.id = ANY($1::int[])", [quote.bundles.map((b) => b.bundleId)]);
        for (const qb of quote.bundles) {
          const b = full.find((x) => x.id === qb.bundleId);
          if (!b) continue;
          const value = b.items.reduce((n, i) => n + i.price * i.qty, 0) || 1;
          for (const i of b.items) {
            const unit = Math.round((b.price * (i.price / value)) * 100) / 100;
            await client.query(
              `INSERT INTO order_items (order_id, product_id, shade_id, name, brand_name, shade_name, shade_hex, image, art, price, qty, bundle_name)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
              [id, i.productId, i.shadeId, i.name, i.brandName, i.hasShades ? i.shadeName : "", i.shadeHex, i.image, i.art, unit, i.qty * qb.qty, b.name],
            );
            await client.query("UPDATE shades SET stock = stock - $1 WHERE id = $2", [i.qty * qb.qty, i.shadeId]);
            await client.query("UPDATE products SET sold_count = sold_count + $1 WHERE id = $2", [i.qty * qb.qty, i.productId]);
          }
          await client.query("UPDATE bundles SET sold_count = sold_count + $1 WHERE id = $2", [qb.qty, b.id]);
        }
      }
      if (quote.discountCode) {
        await client.query("UPDATE discount_codes SET used_count = used_count + 1 WHERE code = $1", [quote.discountCode]);
      }
      return { orderNumber, total: quote.total };
    });
    res.json(order);
    // The shop gets an email about the new order. It goes out after the customer has her
    // answer, so a slow or broken mailbox can never hold up or fail a checkout.
    void loadOrders("WHERE o.order_number = $1", [order.orderNumber], 1)
      .then(([saved]) => (saved ? sendOrderEmail(saved) : undefined))
      .catch((err) => console.error("[mail]", err?.message || err));
  } catch (err: any) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    throw err;
  }
});

export async function loadOrders(where: string, params: any[], limit = 100): Promise<Order[]> {
  return q<Order>(
    `SELECT o.*, COALESCE((SELECT json_agg(i ORDER BY i.id) FROM order_items i WHERE i.order_id = o.id), '[]') AS items
     FROM orders o ${where} ORDER BY o.created_at DESC LIMIT ${limit}`,
    params,
  );
}

const digits = (s: string) => s.replace(/\D/g, "");

// Guests track an order with its number plus the phone used at checkout.
store.get("/orders/track", writeLimit, async (req, res) => {
  const number = String(req.query.number || "").trim().toUpperCase();
  const phone = digits(String(req.query.phone || ""));
  if (!number || phone.length < 7) return res.status(400).json({ message: "Enter your order number and phone number." });
  const [order] = await loadOrders("WHERE UPPER(o.order_number) = $1", [number.startsWith("SB-") ? number : `SB-${number}`], 1);
  if (!order || digits(order.phone).slice(-7) !== phone.slice(-7)) {
    return res.status(404).json({ message: "We couldn't find an order with those details." });
  }
  const { adminNote, userId, ...safe } = order;
  res.json(safe);
});

store.post("/subscribe", writeLimit, async (req, res) => {
  const contact = String(req.body?.contact || "").trim().slice(0, 120);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  const isPhone = /^[+\d][\d\s-]{6,18}$/.test(contact);
  if (!isEmail && !isPhone) return res.status(400).json({ message: "Enter a valid WhatsApp number or email." });
  await q("INSERT INTO subscribers (contact, source) VALUES ($1, $2) ON CONFLICT (contact) DO NOTHING",
    [contact.toLowerCase(), String(req.body?.source || "site").slice(0, 30)]);
  const settings = await getSettings();
  res.json({ code: settings.welcomeOn ? settings.welcomeCode : "" });
});

store.post("/contact", writeLimit, async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(80), contact: z.string().trim().min(5).max(120), message: z.string().trim().min(3).max(2000),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ message: "Please fill in your name, contact and message." });
  await q("INSERT INTO messages (name, contact, message) VALUES ($1,$2,$3)", [body.data.name, body.data.contact, body.data.message]);
  res.json({ message: "Message sent. We will get back to you soon." });
});
