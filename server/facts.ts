import type { Settings } from "@shared/types";
import { q } from "./db";
import { getSettings } from "./settings";
import { deliveryOfferOn, deliverySaving, offerPrice } from "@shared/delivery";
import { ZONE_LABEL, zoneFor, type AreaZone } from "@shared/areas";

/**
 * The plain facts about the shop, always read from the live settings and
 * catalogue: who it is, what it sells, where it delivers, what delivery costs.
 * Search engines and AI assistants get these same facts in three places (inside
 * every page, in /llms.txt and in the structured data), so they never disagree.
 */
export interface StoreFacts {
  s: Settings;
  name: string;
  cur: string;
  categories: { name: string; slug: string }[];
  /** brands that have products on sale right now, biggest first */
  brands: { name: string; slug: string }[];
  productCount: number;
  delivery: { label: string; price: string; eta: string; offer: string }[];
  /** the regions the shop delivers to, in each language */
  regions: { en: string; ar: string };
  noReturns: boolean;
  summary: string;
  summaryAr: string;
}

export const price = (n: number, cur: string) => `${cur}${Number(n).toFixed(2).replace(/\.00$/, "")}`;
const list = (items: string[], and: string) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`);

let cache: { at: number; facts: StoreFacts } | null = null;

export async function storeFacts(): Promise<StoreFacts> {
  if (cache && Date.now() - cache.at < 60_000) return cache.facts;
  const s = await getSettings();
  const [categories, brands, count] = await Promise.all([
    q<{ name: string; slug: string }>("SELECT name, slug FROM categories WHERE is_active AND parent_id IS NULL ORDER BY sort_order, name"),
    q<{ name: string; slug: string }>(
      `SELECT b.name, b.slug FROM brands b JOIN products p ON p.brand_id = b.id AND p.is_active
       WHERE b.is_active GROUP BY b.id ORDER BY COUNT(*) DESC, b.name LIMIT 40`),
    q<{ n: number }>("SELECT COUNT(*)::int AS n FROM products WHERE is_active"),
  ]);
  const cur = s.currency;
  const offerOn = deliveryOfferOn(s);
  const delivery = s.zones.map((z) => {
    const saving = offerOn ? deliverySaving(z) : 0;
    const over = price(s.freeShippingOver, cur);
    return {
      label: z.name, price: price(z.price, cur), eta: z.eta,
      offer: saving <= 0 ? "" : offerPrice(z) === 0 ? `free delivery on orders over ${over}` : `${price(saving, cur)} off delivery on orders over ${over}`,
    };
  });
  const zones = (["westBank", "jerusalem", "interior"] as AreaZone[]).filter((z) => zoneFor(s, z));
  const regions = {
    en: list(zones.map((z) => (z === "westBank" ? "every city and village in the West Bank" : z === "jerusalem" ? "Jerusalem" : "the Interior")), "and"),
    ar: zones.map((z) => (z === "westBank" ? "كل مدن وقرى الضفة الغربية" : ZONE_LABEL[z].ar)).join(" و"),
  };
  const top = brands.slice(0, 10).map((b) => b.name);
  const name = s.storeName;
  const facts: StoreFacts = {
    s, name, cur, categories, brands, productCount: count[0]?.n || 0, delivery, regions,
    noReturns: /final|no returns|not accept returns|cannot be returned/i.test(s.exchangePolicy.join(" ")),
    summary: `${name} is an online makeup and beauty store in Palestine. It sells 100% original makeup and beauty products${top.length ? ` from brands including ${list(top, "and")}` : ""}${regions.en ? `, delivers to ${regions.en}` : ""}, and takes payment in cash on delivery.`,
    summaryAr: `${name} (سيما بيوتي) متجر إلكتروني للمكياج ومنتجات التجميل الأصلية 100% في فلسطين${top.length ? `، من ماركات مثل ${top.join("، ")}` : ""}.${regions.ar ? ` يوصل إلى ${regions.ar}،` : ""} والدفع نقداً عند الاستلام.`,
  };
  cache = { at: Date.now(), facts };
  return facts;
}
