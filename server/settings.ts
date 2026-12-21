import { z } from "zod";
import type { Settings } from "@shared/types";
import { pool } from "./db";

/**
 * Default storefront content. Anything the admin saves in the dashboard
 * overrides the matching key here.
 */
const DELIVERY_TIMES_ANSWER = "Within 24 hours in the West Bank, 1–2 days in Jerusalem and 1–3 days in the Interior.";

const WHERE_FAQ = { q: "Where do you deliver?", a: "To every city and village in the West Bank (Ramallah, Nablus, Hebron, Bethlehem, Jenin, Tulkarm, Qalqilya, Jericho and more), to Jerusalem and to the Interior." };
const OLD_SEO: Record<string, string> = {
  seoTitle: "Sima Beauty | Original makeup from the brands you love",
  seoDescription: "Shop 100% original makeup at Sima Beauty: lipstick, mascara, foundation, blush and more from top brands. Delivered to your door, pay cash on delivery.",
  seoKeywords: "makeup, original makeup, lipstick, mascara, foundation, blush, nail polish, makeup store, Sima Beauty",
};

export const DEFAULT_SETTINGS: Settings = {
  storeName: "Sima Beauty",
  currency: "₪",

  // Search engines (Google) and link previews (WhatsApp, Instagram, Facebook)
  seoTitle: "Sima Beauty | Original makeup in Palestine, delivered to your door",
  seoDescription: "Sima Beauty is an online makeup store in Palestine: 100% original lipstick, mascara, foundation, skincare and perfume from top brands. Delivery to Ramallah, Nablus, Hebron, Jerusalem and the Interior. Cash on delivery.",
  seoKeywords: "makeup Palestine, original makeup Palestine, makeup Ramallah, makeup Nablus, makeup Hebron, makeup Jerusalem, online makeup store, lipstick, mascara, foundation, perfume, Sima Beauty, مكياج, مكياج أصلي, مكياج فلسطين, مكياج رام الله, مكياج نابلس, مكياج الخليل, مكياج القدس, متجر مكياج, سيما بيوتي",
  googleVerification: "",

  announcementOn: true,
  announcements: [
    "Free delivery on orders over ₪300",
    "100% original brands",
    "Pay cash when your order arrives",
  ],

  heroTitle: "Wear your shade.",
  heroText: "Original makeup from the brands you love, delivered to your door.",
  heroCta: "Shop now",
  heroLink: "/shop",
  heroShades: [
    { name: "Pink Pop", hex: "#EC5C93" },
    { name: "Cherry Bomb", hex: "#C2183F" },
    { name: "Rosewood", hex: "#B5536C" },
    { name: "Nude Silk", hex: "#C98B7B" },
    { name: "Coral Crush", hex: "#F0624D" },
    { name: "Berry Noir", hex: "#8E1B55" },
  ],

  banners: [
    { title: "The lip edit", text: "Mattes, glosses and liners in every shade.", cta: "Shop lips", link: "/shop?category=lips", image: "", tone: "pink" },
    { title: "Eyes that speak", text: "Mascara, liner and palettes.", cta: "Shop eyes", link: "/shop?category=eyes", image: "", tone: "blush" },
  ],
  shadeMatchOn: true,
  brandsOn: true,
  vsOn: true,
  fragranceOn: true,
  lashOn: true,
  lashTitle: "Lashes, lifted.",
  lashText: "One stroke for length, two for drama.",
  lashCta: "Shop mascara",
  lashLink: "/shop?category=eyes",
  perks: ["Original brands only", "Cash on delivery", "Delivery across the West Bank, Jerusalem and the Interior", "Fast delivery to your door"],

  dealOn: true,
  dealTitle: "Deal of the day",
  dealEndsAt: "",
  welcomeOn: true,
  welcomeTitle: "10% off your first order",
  welcomeText: "Leave your email or phone number and unlock your code.",
  welcomeCode: "WELCOME10",
  freeShippingOn: true,
  freeShippingOver: 300,
  giftOn: true,
  giftOver: 200,
  giftText: "Free mini gift",
  bundleOn: true,
  bundleQty: 3,
  bundlePercent: 10,
  lowStockOn: true,
  lowStockAt: 3,

  zones: [
    { id: "westBank", name: "West Bank", price: 20, eta: "Within 24 hours" },
    { id: "jerusalem", name: "Jerusalem", price: 30, eta: "1–2 days" },
    { id: "interior", name: "Interior", price: 75, eta: "1–3 days", offer: "off", offerOff: 30 },
  ],
  guestCheckout: true,

  whatsapp: "",
  phone: "",
  email: "",
  address: "",
  hours: "Saturday – Thursday, 10:00 – 20:00",
  instagram: "https://www.instagram.com/sima.beauty4/",
  facebook: "",
  tiktok: "",

  about: "",
  shippingPolicy: [
    "We deliver to all areas of the West Bank, Jerusalem and the Interior.",
    "Delivery cost is calculated at checkout based on your area.",
    "Orders are prepared within one business day and handed to the courier.",
    "You pay in cash when the order arrives.",
  ],
  exchangePolicy: [
    "All sales are final: we do not accept returns or exchanges.",
    "For hygiene reasons, makeup and beauty products cannot be returned or exchanged once they are delivered.",
    "Not sure about a shade? Message us on Instagram before you order and we will help you pick.",
  ],
  policyNote: "For any question about your order, message us on Instagram or through the Contact page.",
  privacyPolicy: [
    "We collect the information you give us when you place an order or create an account: your name, phone number, email and delivery address.",
    "We use it to process and deliver your orders, send order updates, and answer your questions.",
    "We send offers and discounts only if you asked to receive them.",
    "We never sell, rent or trade your personal information. It is shared only with the courier delivering your order.",
    "We use cookies to remember your bag and keep you signed in. You can block cookies in your browser, but some features may stop working.",
    "For any question about your data, contact us and we will be glad to help.",
  ],
  terms: [
    "By using this website you agree to these terms. If you do not agree, please stop using the site.",
    "You must be at least 18 years old to place an order.",
    "All prices are in Israeli New Shekel (₪) and include applicable taxes unless stated otherwise.",
    "We may refuse or cancel an order if there is a pricing error or the product is out of stock.",
    "All sales are final. Products cannot be returned or exchanged.",
    "Product colours may look slightly different on your screen because of display settings.",
    "All content on this site belongs to Sima Beauty or the brands shown and may not be copied without written permission.",
    "Sima Beauty is not liable for indirect or incidental damages arising from use of the site or its products. Always check the ingredient list if you have allergies.",
  ],
  faqs: [
    { q: "Are your products original?", a: "Yes. Everything we sell is 100% original and sourced from authorised distributors." },
    { q: "How can I pay?", a: "You pay in cash when your order arrives." },
    WHERE_FAQ,
    { q: "How long does delivery take?", a: DELIVERY_TIMES_ANSWER },
    { q: "Can I return or exchange a product?", a: "No. All sales are final, so please choose carefully. If you are not sure about a shade, message us on Instagram and we will help you pick." },
    { q: "How can I track my order?", a: "Open the Track order page and enter your order number and phone number." },
    { q: "How do I choose the right shade?", a: "Use the shade match on the home page, or message us on Instagram and we will help you pick." },
  ],
};

const text = (max: number) => z.string().max(max);
const amount = z.number().min(0).max(1_000_000);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** Links may only point inside the store ("/shop") or to a normal web address. */
const link = z.string().max(300).refine((v) => v === "" || /^\/(?!\/)/.test(v) || /^https?:\/\//i.test(v), "Links must start with / or https://");
const webLink = z.string().max(300).refine((v) => v === "" || /^https?:\/\//i.test(v), "Use a full address starting with https://");
const image = z.string().max(300).refine((v) => v === "" || v.startsWith("/uploads/") || /^https:\/\//i.test(v), "Upload the image instead of pasting it.");

/** The exact shape every setting must have. Anything else is rejected. */
const settingsSchema = z.object({
  storeName: text(60).min(1), currency: text(4).min(1),
  seoTitle: text(90), seoDescription: text(320), seoKeywords: text(400), googleVerification: text(120).regex(/^[\w-]*$/, "Paste only the code, not the whole tag"),
  announcementOn: z.boolean(), announcements: z.array(text(140)).max(8),
  heroTitle: text(80), heroText: text(220), heroCta: text(40), heroLink: link,
  heroShades: z.array(z.object({ name: text(40), hex })).min(1).max(8),
  banners: z.array(z.object({ title: text(60), text: text(160), cta: text(40), link, image, tone: z.enum(["pink", "ink", "blush", "gold"]) })).max(4),
  shadeMatchOn: z.boolean(), brandsOn: z.boolean(), vsOn: z.boolean().optional(), fragranceOn: z.boolean().optional(), lashOn: z.boolean(), lashTitle: text(60), lashText: text(160), lashCta: text(40), lashLink: link,
  perks: z.array(text(120)).max(10),
  dealOn: z.boolean(), dealTitle: text(60), dealEndsAt: z.string().max(40).refine((v) => v === "" || !isNaN(Date.parse(v)), "Invalid date"),
  welcomeOn: z.boolean(), welcomeTitle: text(80), welcomeText: text(200), welcomeCode: text(24),
  freeShippingOn: z.boolean(), freeShippingOver: amount,
  giftOn: z.boolean(), giftOver: amount, giftText: text(60),
  bundleOn: z.boolean(), bundleQty: z.number().int().min(2).max(50), bundlePercent: z.number().min(0).max(90),
  lowStockOn: z.boolean(), lowStockAt: z.number().int().min(1).max(1000),
  zones: z.array(z.object({ id: z.string().min(1).max(40), name: text(60).min(1), price: amount, eta: text(60), offer: z.enum(["free", "off", "none"]).optional(), offerOff: z.number().min(0).max(100_000).optional() })).min(1).max(20),
  guestCheckout: z.boolean(),
  whatsapp: text(24), phone: text(24), email: z.union([z.string().email().max(120), z.literal("")]), address: text(200), hours: text(120),
  instagram: webLink, facebook: webLink, tiktok: webLink,
  about: text(4000),
  shippingPolicy: z.array(text(600)).max(30), exchangePolicy: z.array(text(600)).max(30), policyNote: text(400),
  privacyPolicy: z.array(text(800)).max(40), terms: z.array(text(800)).max(40),
  faqs: z.array(z.object({ q: text(200), a: text(1200) })).max(60),
});

let cache: Settings | null = null;

export async function getSettings(): Promise<Settings> {
  if (cache) return cache;
  const { rows } = await pool.query("SELECT key, value FROM settings");
  const stored: Record<string, unknown> = {};
  for (const r of rows) {
    // A value that no longer fits the expected shape falls back to its default.
    const shape = (settingsSchema.shape as Record<string, z.ZodTypeAny>)[r.key];
    if (shape && shape.safeParse(r.value).success) stored[r.key] = r.value;
  }
  cache = { ...DEFAULT_SETTINGS, ...stored } as Settings;
  return cache;
}

/** Save only the keys that were sent. Unknown keys are dropped; wrong shapes are refused. */
export async function saveSettings(input: unknown): Promise<Settings> {
  const patch = settingsSchema.partial().parse(input);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, JSON.stringify(value)],
    );
  }
  cache = null;
  return getSettings();
}

/**
 * One-time fixes to a store that is already live, by version, each run once at
 * start-up (a marker remembers the last one done):
 *  v1 put the shop's Instagram in when the field was empty;
 *  v2 takes the WhatsApp and phone numbers off the site (the owner asked), and
 *     points the default texts that said "message us on WhatsApp" to Instagram
 *     and the Contact page instead. Texts the admin wrote are left alone.
 *  v3 the welcome offer's default text no longer asks for a WhatsApp number.
 * Anything the admin types later stays as typed.
 */
const CONTACT_MARK = "_contactDefaults";
const TEXT_FIXES: [string, string][] = [
  ['If your product arrives damaged or defective, send us a photo on WhatsApp the same day and we will replace it.', 'If your product arrives damaged or defective, send us a photo on Instagram or through the Contact page the same day and we will replace it.'],
  ['For any question about your order or to request an exchange, message us on WhatsApp.', 'For any question about your order or to request an exchange, message us on Instagram or through the Contact page.'],
  ['Use the shade match on the home page, or message us on WhatsApp and we will help you pick.', 'Use the shade match on the home page, or message us on Instagram and we will help you pick.'],
];
export async function applyContactDefaults(): Promise<void> {
  const mark = await pool.query("SELECT value FROM settings WHERE key = $1", [CONTACT_MARK]);
  const done: string = mark.rows[0]?.value || "";
  if (done === "v3") return;
  if (done !== "v2") await contactV2(done);
  await pool.query(`UPDATE settings SET value = $2::jsonb WHERE key = 'welcomeText' AND value = $1::jsonb`,
    [JSON.stringify("Leave your WhatsApp number or email and unlock your code."), JSON.stringify(DEFAULT_SETTINGS.welcomeText)]);
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, '"v3"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [CONTACT_MARK],
  );
  cache = null;
}

async function contactV2(done: string): Promise<void> {
  if (!done) {
    await pool.query(`UPDATE settings SET value = $2::jsonb WHERE key = $1 AND value = '""'::jsonb`, ["instagram", JSON.stringify(DEFAULT_SETTINGS.instagram)]);
  }
  await pool.query(`UPDATE settings SET value = '""'::jsonb WHERE key IN ('whatsapp', 'phone')`);
  const fix = (v: string) => TEXT_FIXES.find(([from]) => from === v)?.[1] ?? v;
  const rows = await pool.query("SELECT key, value FROM settings WHERE key IN ('exchangePolicy', 'policyNote', 'faqs')");
  for (const { key, value } of rows.rows) {
    const next = key === "policyNote" ? fix(value)
      : key === "faqs" ? (Array.isArray(value) ? value.map((f: any) => ({ ...f, a: fix(f?.a) })) : value)
      : Array.isArray(value) ? value.map(fix) : value;
    await pool.query("UPDATE settings SET value = $2::jsonb WHERE key = $1", [key, JSON.stringify(next)]);
  }
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, '"v2"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [CONTACT_MARK],
  );
  cache = null;
}

/**
 * The shop takes no returns and no exchanges (the owner's rule). Once, on
 * start-up, this takes every mention of returns or exchanges out of the saved
 * texts: the return policy becomes the new default, and lines elsewhere that
 * promise an exchange are replaced or dropped. Texts written later stay as typed.
 */
const NO_RETURNS_MARK = "_noReturns";
const RETURNS = /exchang|return|refund|replace it|تبديل|استبدال|ترجيع|إرجاع|ارجاع|استرجاع/i;
export async function applyNoReturns(): Promise<void> {
  const mark = await pool.query("SELECT value FROM settings WHERE key = $1", [NO_RETURNS_MARK]);
  if (mark.rows[0]?.value === "v1") return;
  const { rows } = await pool.query<{ key: string; value: any }>(
    "SELECT key, value FROM settings WHERE key IN ('exchangePolicy', 'policyNote', 'terms', 'faqs', 'perks', 'announcements', 'shippingPolicy')",
  );
  const saved = new Map(rows.map((r) => [r.key, r.value]));
  const put = (key: string, value: unknown) =>
    pool.query(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
  const list = (key: string): string[] => (Array.isArray(saved.get(key)) ? saved.get(key) : []);

  await put("exchangePolicy", DEFAULT_SETTINGS.exchangePolicy);
  const note = saved.get("policyNote");
  if (typeof note === "string" && RETURNS.test(note)) await put("policyNote", DEFAULT_SETTINGS.policyNote);

  if (saved.has("terms")) {
    const finalSale = DEFAULT_SETTINGS.terms.find((t) => t.startsWith("All sales are final"))!;
    const terms = list("terms").map((t) => (RETURNS.test(t) ? finalSale : t));
    await put("terms", terms.filter((t, i) => t !== finalSale || terms.indexOf(t) === i));
  }
  if (saved.has("faqs")) {
    const faqs: { q: string; a: string }[] = list("faqs") as any;
    const at = faqs.findIndex((f) => RETURNS.test(`${f?.q} ${f?.a}`));
    if (at >= 0) {
      const kept = faqs.filter((f) => !RETURNS.test(`${f?.q} ${f?.a}`));
      kept.splice(Math.min(at, kept.length), 0, DEFAULT_SETTINGS.faqs.find((f) => /return or exchange/i.test(f.q))!);
      await put("faqs", kept);
    }
  }
  if (saved.has("perks")) await put("perks", list("perks").map((p) => (RETURNS.test(p) ? "Fast delivery to your door" : p)));
  if (saved.has("announcements")) await put("announcements", list("announcements").filter((a) => !RETURNS.test(a)));
  if (saved.has("shippingPolicy")) await put("shippingPolicy", list("shippingPolicy").filter((a) => !RETURNS.test(a)));

  await put(NO_RETURNS_MARK, "v1");
  cache = null;
}

/**
 * The delivery times the owner set (Dec 2026): the West Bank within 24 hours, Jerusalem in
 * 1–2 days, the Interior in 1–3 days. Once, on start-up, saved areas get these times and the
 * delivery-time answer in the FAQ is updated if it is still the old default text.
 */
const DELIVERY_TIMES_MARK = "_deliveryTimes";
const OLD_DELIVERY_ANSWER = "Usually 1–3 business days in the West Bank, 2–4 in Jerusalem and 3–5 in the Interior.";
export async function applyDeliveryTimes(): Promise<void> {
  const mark = await pool.query("SELECT value FROM settings WHERE key = $1", [DELIVERY_TIMES_MARK]);
  if (mark.rows[0]?.value === "v1") return;
  const { rows } = await pool.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key IN ('zones', 'faqs')");
  const saved = new Map(rows.map((r) => [r.key, r.value]));
  const put = (key: string, value: unknown) =>
    pool.query(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
  const zones = saved.get("zones");
  if (Array.isArray(zones)) {
    const eta = (z: any) => {
      const t = `${z?.id} ${z?.name}`;
      if (/west ?bank|ضفة|الضفة/i.test(t)) return "Within 24 hours";
      if (/jerusalem|quds|القدس/i.test(t)) return "1–2 days";
      if (/interior|inside|48|الداخل/i.test(t)) return "1–3 days";
      return z?.eta;
    };
    await put("zones", zones.map((z: any) => ({ ...z, eta: eta(z) })));
  }
  const faqs = saved.get("faqs");
  if (Array.isArray(faqs)) await put("faqs", faqs.map((f: any) => (f?.a === OLD_DELIVERY_ANSWER ? { ...f, a: DELIVERY_TIMES_ANSWER } : f)));
  await put(DELIVERY_TIMES_MARK, "v1");
  cache = null;
}

/**
 * Search wording for a store that is already live, once:
 *  - the title, description and keywords move to the new defaults (which name
 *    Palestine and its cities) when they still hold the old default or are empty.
 *    Anything the admin wrote is left as typed;
 *  - the question "Where do you deliver?" is added to the saved questions when
 *    there is no question about it yet.
 */
const SEO_MARK = "_seoDefaults";
export async function applySeoDefaults(): Promise<void> {
  const mark = await pool.query("SELECT value FROM settings WHERE key = $1", [SEO_MARK]);
  if (mark.rows[0]?.value === "v1") return;
  for (const [key, old] of Object.entries(OLD_SEO)) {
    await pool.query(`DELETE FROM settings WHERE key = $1 AND (value = $2::jsonb OR value = '""'::jsonb)`, [key, JSON.stringify(old)]);
  }
  const { rows } = await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'faqs'");
  const faqs = rows[0]?.value;
  if (Array.isArray(faqs) && !faqs.some((f: any) => /where.*deliver|deliver.*where|which (areas|cities)|وين.*توصل|مناطق التوصيل/i.test(String(f?.q || "")))) {
    const at = faqs.findIndex((f: any) => /how long.*deliver/i.test(String(f?.q || "")));
    const next = [...faqs];
    next.splice(at < 0 ? next.length : at, 0, WHERE_FAQ);
    await pool.query("UPDATE settings SET value = $1::jsonb WHERE key = 'faqs'", [JSON.stringify(next)]);
  }
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, '"v1"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [SEO_MARK],
  );
  cache = null;
}
