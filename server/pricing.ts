import type { BundleLine, CartLine, DiscountCode, OfferId, OfferState, Quote, Settings } from "@shared/types";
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
  input: { lines: CartLine[]; bundles?: BundleLine[]; code?: string; zoneId?: string; offer?: OfferId | string | null },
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

  const anything = lines.length > 0 || bundles.length > 0;

  // Discount code, on the bag before any offer
  let codeDiscount = 0, discountCode = "", codeError = "";
  let codeRow: DiscountCode | null = null;
  const rawCode = (input.code || "").trim().toUpperCase();
  if (rawCode && anything) {
    const code = await one<DiscountCode>("SELECT * FROM discount_codes WHERE UPPER(code) = $1", [rawCode], runner);
    if (!code || !code.isActive) codeError = "This code is not valid.";
    else if (code.expiresAt && new Date(code.expiresAt) < new Date()) codeError = "This code has expired.";
    else if (code.maxUses != null && code.usedCount >= code.maxUses) codeError = "This code has been fully used.";
    else if (subtotal < code.minSubtotal) codeError = `Spend ${settings.currency}${code.minSubtotal} or more to use this code.`;
    else codeRow = code;
  }
  const codeOn = (base: number) => (codeRow ? round(Math.min(codeRow.type === "percent" ? base * codeRow.value / 100 : codeRow.value, base)) : 0);
  if (codeRow) { discountCode = codeRow.code; codeDiscount = codeOn(subtotal); }

  // ── Offers: ONE per order ───────────────────────────────────────────────────
  // delivery (free or cheaper delivery), gift, bundle ("buy N, save X%"). The shopper's own pick
  // wins when it is unlocked; otherwise she gets the one that saves her the most money, and the
  // gift when no money offer is unlocked. Spend is the bag after the code.
  const spend = round(subtotal - codeDiscount);
  const zone = settings.zones.find((z) => z.id === input.zoneId);
  const offers: OfferState[] = [];
  const progress = (have: number, need: number) => Math.min(1, Math.max(0, need > 0 ? have / need : 0));

  const savingZones = settings.zones.filter((z) => deliverySaving(z) > 0);
  const deliveryActive = deliveryOfferOn(settings) && savingZones.length > 0 && !(zone && deliverySaving(zone) === 0);
  if (deliveryActive) {
    const unlocked = anything && spend >= settings.freeShippingOver;
    // before an area is picked, count the smallest saving any area gets
    const saving = zone ? deliverySaving(zone) : Math.min(...savingZones.map(deliverySaving));
    offers.push({ id: "delivery", unlocked, progress: progress(spend, settings.freeShippingOver), remaining: Math.max(round(settings.freeShippingOver - spend), 0), saving: unlocked ? round(saving) : 0 });
  }
  const giftActive = settings.giftOn && settings.giftOver > 0 && !!settings.giftText;
  if (giftActive) {
    const unlocked = anything && spend >= settings.giftOver;
    offers.push({ id: "gift", unlocked, progress: progress(spend, settings.giftOver), remaining: Math.max(round(settings.giftOver - spend), 0), saving: 0 });
  }
  const bundleActive = settings.bundleOn && settings.bundleQty > 1 && settings.bundlePercent > 0;
  if (bundleActive) {
    // on single pieces only: a saving bundle already has its saving
    const unlocked = pieces >= settings.bundleQty;
    offers.push({ id: "bundle", unlocked, progress: progress(pieces, settings.bundleQty), remaining: Math.max(settings.bundleQty - pieces, 0), saving: unlocked ? round(piecesTotal * settings.bundlePercent / 100) : 0 });
  }
  const open = offers.filter((o) => o.unlocked);
  const picked = open.find((o) => o.id === input.offer);
  const best = [...open].sort((a, b) => b.saving - a.saving)[0];
  const applied = picked || best || null;

  const bundleDiscount = applied?.id === "bundle" ? applied.saving : 0;
  // a percent code counts on what is left after the multi-buy discount
  if (codeRow && bundleDiscount > 0) codeDiscount = codeOn(subtotal - bundleDiscount);
  const afterDiscounts = round(subtotal - bundleDiscount - codeDiscount);

  const deliveryOffer = offers.find((o) => o.id === "delivery");
  const deliveryUnlocked = !!deliveryOffer?.unlocked;
  const toFreeShipping = deliveryOffer && anything ? deliveryOffer.remaining : 0;
  const shippingFull = zone ? round(zone.price) : 0;
  const shippingDiscount = zone && applied?.id === "delivery" ? round(deliverySaving(zone)) : 0;
  const shipping = round(Math.max(shippingFull - shippingDiscount, 0));
  const freeShipping = !!zone && shippingDiscount > 0 && shipping === 0;

  const giftOffer = offers.find((o) => o.id === "gift");
  const gift = applied?.id === "gift" ? settings.giftText : "";
  const toGift = giftOffer && anything ? giftOffer.remaining : 0;
  const bundleOffer = offers.find((o) => o.id === "bundle");
  const toBundle = bundleOffer && pieces > 0 ? bundleOffer.remaining : 0;

  return {
    bundles, lines, itemCount, subtotal, bundleDiscount, codeDiscount, discountCode, codeError,
    shipping, shippingFull, shippingDiscount, deliveryUnlocked, freeShipping, toFreeShipping, gift, toGift, toBundle,
    offers, appliedOffer: applied ? applied.id : null,
    total: round(afterDiscounts + shipping), removed,
  };
}
