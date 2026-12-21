import type { BagSuggestion, Product, SuggestReason } from "@shared/types";

// ── "Goes well with your bag" ─────────────────────────────────────────────────
// A short list chosen for THIS shopper and THIS bag, not the same best sellers for everyone.
// The route gathers the signals (her wishlist and recently viewed, what was bought together,
// what sells) and calls rankBagSuggestions; nothing here touches the database.
//
// What a product earns points for, strongest first:
//   wishlist   she saved it
//   delivery   it carries the bag past the delivery-offer amount (the closer the better)
//   together   customers really bought it with the products in this bag
//   completes  its kind finishes the look the bag started (lipstick → blush, foundation → brush)
//   viewed     she looked at it lately
//   plus a smaller push for: an easy add-on price, what sells, new and sale products.
// What costs points: a kind the bag already has twice, having shown it several times without
// it being added. A small steady shuffle per shopper and day keeps the list from going stale.
// The list is picked one at a time, so it is never three of the same kind.

/** Top-level category slug → the kinds that finish a look started with it, best first. */
const COMPLETES: Record<string, string[]> = {
  lips: ["cheeks", "face", "eyes", "brushes"],
  face: ["brushes", "cheeks", "tools", "lips"],
  eyes: ["face", "lips", "brushes"],
  cheeks: ["brushes", "lips", "face"],
  nails: ["lips", "fragrance", "body-care"],
  fragrance: ["body-care", "lips"],
  "body-care": ["fragrance", "skincare"],
  skincare: ["face", "body-care", "tools"],
  brushes: ["face", "cheeks", "tools"],
  tools: ["face", "brushes"],
};

const REASON_ORDER: SuggestReason[] = ["wishlist", "delivery", "together", "completes", "viewed", "popular", "sale", "new"];

/** 0..1, always the same for the same text. */
function unit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

const priceOf = (p: Product) => (p.salePrice != null && p.salePrice < p.price ? p.salePrice : p.price);
const inStock = (p: Product) => p.shades.some((s) => s.stock > 0);

export interface BagSuggestInput {
  products: Product[];
  /** product id → top-level category slug */
  kindOf: (p: Product) => string;
  bagProductIds: number[];
  /** what the bag already costs (for "an easy add-on" and the delivery offer) */
  spend: number;
  /** money still missing for the delivery offer, 0 when it is reached or not on */
  deliveryRemaining: number;
  wishlist: number[];
  /** most recent first */
  viewed: number[];
  /** product id → orders that held it together with something in this bag */
  together: Record<number, number>;
  /** product id → how many times it was shown in the bag without being added */
  seen: Record<number, number>;
  seed: string;
  limit: number;
}

export function rankBagSuggestions(input: BagSuggestInput): BagSuggestion[] {
  const inBag = new Set(input.bagProductIds);
  const bagProducts = input.products.filter((p) => inBag.has(p.id));
  const bagKinds = new Map<string, number>();
  for (const p of bagProducts) bagKinds.set(input.kindOf(p), (bagKinds.get(input.kindOf(p)) || 0) + 1);
  const wanted = new Map<string, number>();
  bagKinds.forEach((_, k) => (COMPLETES[k] || []).forEach((w, i) => wanted.set(w, Math.min(wanted.get(w) ?? 99, i))));
  const avgBag = bagProducts.length ? bagProducts.reduce((n, p) => n + priceOf(p), 0) / bagProducts.length : 0;
  const wish = new Set(input.wishlist);
  const viewedRank = new Map(input.viewed.map((id, i) => [id, i]));
  const remaining = input.deliveryRemaining;
  const reach = Math.max(40, remaining * 0.6);
  const maxSold = Math.max(1, ...input.products.map((p) => p.soldCount || 0));

  type Scored = { p: Product; kind: string; score: number; parts: Partial<Record<SuggestReason, number>> };
  const pool: Scored[] = [];
  for (const p of input.products) {
    if (inBag.has(p.id) || !inStock(p)) continue;
    const price = priceOf(p);
    if (!(price > 0)) continue;
    const kind = input.kindOf(p);
    const parts: Partial<Record<SuggestReason, number>> = {};
    let score = 0;
    const give = (key: SuggestReason | null, pts: number) => { score += pts; if (key && pts > 0) parts[key] = (parts[key] || 0) + pts; };

    // the look
    const idx = wanted.get(kind);
    if (idx !== undefined && !bagKinds.has(kind)) give("completes", 40 - idx * 8);
    else if ((bagKinds.get(kind) || 0) >= 2) give(null, -14);

    // hers
    if (wish.has(p.id)) give("wishlist", 40);
    const v = viewedRank.get(p.id);
    if (v !== undefined) give("viewed", 22 * Math.max(0.3, 1 - v / 12));

    // bought with this bag
    const t = input.together[p.id] || 0;
    if (t > 0) give(t >= 2 ? "together" : null, Math.min(34, 13 * Math.log(1 + t)));

    // the delivery offer: the product that gets her there without a big overshoot
    if (remaining > 0) {
      if (price >= remaining) {
        const over = price - remaining;
        give("delivery", over <= reach ? 32 - 14 * (over / reach) : 6);
      } else if (price >= remaining * 0.6) give(null, 6);
    }

    // price next to the bag: an easy add-on sells best
    if (avgBag > 0) {
      const r = price / avgBag;
      give(null, r >= 0.25 && r <= 1 ? 10 : r <= 1.5 ? 5 : r < 0.25 ? 2 : r <= 2.2 ? 1 : -6);
    }

    // the shop
    const sold = p.soldCount || 0;
    if (sold > 0) give(sold >= 5 ? "popular" : null, 14 * Math.log(1 + sold) / Math.log(1 + maxSold));
    if (p.isNew) give("new", 5);
    if (p.salePrice != null && p.salePrice < p.price) give("sale", 6);

    // shown before, not added
    const seen = input.seen[p.id] || 0;
    if (seen > 0) give(null, -9 * Math.min(3, seen));

    // steady shuffle, small next to a real signal
    give(null, unit(`${input.seed}:${p.id}`) * 8);
    pool.push({ p, kind, score, parts });
  }

  const picked: Scored[] = [];
  const left = [...pool];
  while (picked.length < input.limit && left.length) {
    let bi = 0, bv = -Infinity;
    for (let i = 0; i < left.length; i++) {
      const c = left[i];
      const same = picked.filter((x) => x.kind === c.kind).length;
      const sameBrand = picked.filter((x) => x.p.brandId != null && x.p.brandId === c.p.brandId).length;
      const val = c.score - same * 16 - sameBrand * 4;
      if (val > bv) { bv = val; bi = i; }
    }
    picked.push(left.splice(bi, 1)[0]);
  }

  return picked.map((c) => {
    const reasons = (Object.entries(c.parts) as [SuggestReason, number][])
      .filter(([k, pts]) => pts >= (k === "new" || k === "sale" ? 5 : 8))
      .sort((a, b) => REASON_ORDER.indexOf(a[0]) - REASON_ORDER.indexOf(b[0]))
      .map(([k]) => k);
    return { product: c.p, reasons };
  });
}
