import type { BundleLine, CartLine, DiscountCode, Quote, Settings } from "@shared/types";
import { q, one } from "./db";
import { loadBundles } from "./bundles";
import { deliveryOfferOn, deliverySaving } from "@shared/delivery";

const round = (n: number) => Math.round(n * 100) / 100;

type Runner = Parameters<typeof q>[2];

/**
 * The single place where an order total is calculated. The bag, the checkout
 * page and the final order all call this, so the customer never sees one
 * price and gets charged another.
 */
export async function buildQuote(
  input: { lines: CartLine[]; bundles?: BundleLine[]; code?: string; zoneId?: string },
  settings: Settings,
  runner?: Runner,
  lock = false,
): Promise<Quote> {
  const wanted = new Map<number, number>();
  for (const l of input.lines || []) {
    const id = Number(l.shadeId);
    const qty = Math.floor(Number(l.qty));
    if (!Number.isInteger(id) || !(qty > 0)) continue;
    wanted.set(id, Math.min((wanted.get(id) || 0) + qty, 20));
  }

  const ids = [...wanted.keys()];
  const rows = ids.length
    ? await q<any>(
        `SELECT s.id AS shade_id, s.name AS shade_name, s.hex AS shade_hex, s.stock, s.image AS shade_image,
                p.id AS product_id, p.slug, p.name, p.price, p.sale_price, p.images, p.art,
                COALESCE(b.name, '') AS brand_name,
                (SELECT COUNT(*) FROM shades x WHERE x.product_id = p.id) AS shade_count
         FROM shades s
         JOIN products p ON p.id = s.product_id AND p.is_active
         LEFT JOIN brands b ON b.id = p.brand_id
         WHERE s.id = ANY($1::int[])
         ORDER BY s.id ${lock ? "FOR UPDATE OF s" : ""}`,
        [ids],
        runner,
      )
    : [];

  let removed = ids.length - rows.length;
  const lines: Quote["lines"] = [];
  for (const r of rows) {
    const qty = Math.min(wanted.get(r.shadeId) || 0, r.stock);
    if (qty <= 0) { removed++; continue; }
    const onSale = r.salePrice != null && r.salePrice < r.price;
    lines.push({
      shadeId: r.shadeId, productId: r.productId, slug: r.slug, name: r.name, brandName: r.brandName,
      shadeName: r.shadeName, shadeHex: r.shadeHex,
      image: r.shadeImage || r.images?.[0] || "", art: r.art,
      price: onSale ? r.salePrice : r.price, compareAt: onSale ? r.price : null,
      qty, stock: r.stock, hasShades: r.shadeCount > 1 || !!r.shadeHex,
    });
  }

  // Saving bundles: they use the stock that single pieces did not already take.
  const wantedBundles = new Map<number, number>();
  for (const b of input.bundles || []) {
    const id = Number(b.bundleId), qty = Math.floor(Number(b.qty));
    if (Number.isInteger(id) && qty > 0) wantedBundles.set(id, Math.min((wantedBundles.get(id) || 0) + qty, 10));
  }
  const bundles: Quote["bundles"] = [];
  if (wantedBundles.size) {
    const found = await loadBundles("WHERE bu.is_active AND bu.id = ANY($1::int[])", [[...wantedBundles.keys()]]);
    if (lock) {
      const shadeIds = found.flatMap((b) => b.items.map((i) => i.shadeId));
      const locked = shadeIds.length ? await q<{ id: number; stock: number }>("SELECT id, stock FROM shades WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE", [shadeIds], runner) : [];
      for (const b of found) for (const i of b.items) i.stock = Number(locked.find((r) => r.id === i.shadeId)?.stock ?? 0);
    }
    const used = new Map<number, number>();
    for (const l of lines) used.set(l.shadeId, (used.get(l.shadeId) || 0) + l.qty);
    removed += wantedBundles.size - found.length;
    for (const b of found) {
      const asked = wantedBundles.get(b.id) || 0;
      const fits = b.items.every((i) => i.active) && b.items.length > 0
        ? Math.min(...b.items.map((i) => Math.floor((i.stock - (used.get(i.shadeId) || 0)) / Math.max(1, i.qty)))) : 0;
      const qty = Math.max(0, Math.min(asked, fits));
      if (qty < asked) removed++;
      if (qty <= 0) continue;
      for (const i of b.items) used.set(i.shadeId, (used.get(i.shadeId) || 0) + i.qty * qty);
      bundles.push({
        bundleId: b.id, slug: b.slug, name: b.name, image: b.image || "", price: b.price, value: b.value, qty, available: Math.max(0, fits),
        items: b.items.map((i) => ({ name: i.name, brandName: i.brandName, shadeName: i.hasShades ? i.shadeName : "", image: i.image, art: i.art, qty: i.qty })),
      });
    }
  }

  const pieces = lines.reduce((n, l) => n + l.qty, 0);
  const itemCount = pieces + bundles.reduce((n, b) => n + b.qty, 0);
  const piecesTotal = round(lines.reduce((n, l) => n + l.price * l.qty, 0));
  const subtotal = round(piecesTotal + bundles.reduce((n, b) => n + b.price * b.qty, 0));

  // "Buy any N, save X%": on single pieces only (a bundle already has its saving)
  const bundleActive = settings.bundleOn && settings.bundleQty > 1 && settings.bundlePercent > 0;
  const bundleDiscount = bundleActive && pieces >= settings.bundleQty ? round(piecesTotal * settings.bundlePercent / 100) : 0;
  const toBundle = bundleActive && pieces > 0 ? Math.max(settings.bundleQty - pieces, 0) : 0;

  // Discount code
  let codeDiscount = 0, discountCode = "", codeError = "";
  const rawCode = (input.code || "").trim().toUpperCase();
  const anything = lines.length > 0 || bundles.length > 0;
  if (rawCode && anything) {
    const code = await one<DiscountCode>("SELECT * FROM discount_codes WHERE UPPER(code) = $1", [rawCode], runner);
    const base = subtotal - bundleDiscount;
    if (!code || !code.isActive) codeError = "This code is not valid.";
    else if (code.expiresAt && new Date(code.expiresAt) < new Date()) codeError = "This code has expired.";
    else if (code.maxUses != null && code.usedCount >= code.maxUses) codeError = "This code has been fully used.";
    else if (subtotal < code.minSubtotal) codeError = `Spend ${settings.currency}${code.minSubtotal} or more to use this code.`;
    else {
      discountCode = code.code;
      codeDiscount = round(Math.min(code.type === "percent" ? base * code.value / 100 : code.value, base));
    }
  }

  const afterDiscounts = round(subtotal - bundleDiscount - codeDiscount);

  // Delivery
  // Delivery: over the offer amount each area gets what the admin set (free, an amount off, or nothing)
  const zone = settings.zones.find((z) => z.id === input.zoneId);
  const freeActive = deliveryOfferOn(settings);
  const deliveryUnlocked = freeActive && anything && afterDiscounts >= settings.freeShippingOver;
  const toFreeShipping = freeActive && anything ? Math.max(round(settings.freeShippingOver - afterDiscounts), 0) : 0;
  const shippingFull = zone ? round(zone.price) : 0;
  const shippingDiscount = zone && deliveryUnlocked ? round(deliverySaving(zone)) : 0;
  const shipping = round(Math.max(shippingFull - shippingDiscount, 0));
  const freeShipping = !!zone && shippingDiscount > 0 && shipping === 0;

  // Free gift
  const giftActive = settings.giftOn && settings.giftOver > 0 && !!settings.giftText;
  const gift = giftActive && anything && afterDiscounts >= settings.giftOver ? settings.giftText : "";
  const toGift = giftActive && anything ? Math.max(round(settings.giftOver - afterDiscounts), 0) : 0;

  return {
    bundles, lines, itemCount, subtotal, bundleDiscount, codeDiscount, discountCode, codeError,
    shipping, shippingFull, shippingDiscount, deliveryUnlocked, freeShipping, toFreeShipping, gift, toGift, toBundle,
    total: round(afterDiscounts + shipping), removed,
  };
}
