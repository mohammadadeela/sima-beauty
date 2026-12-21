import type { Express } from "express";
import { randomBytes } from "crypto";
import { pool, q } from "./db";
import { loadBundles } from "./bundles";
import { listProducts } from "./catalog";
import { price, storeFacts } from "./facts";
import { AREAS, HUB, areaPath } from "@shared/areas";

/**
 * How search engines and AI assistants find the store:
 *   /robots.txt     who may read what (everyone, including the AI crawlers)
 *   /sitemap.xml    every public page, with its last change and product photos
 *   /llms.txt       a short guide to the store for AI assistants (llmstxt.org)
 *   /llms-full.txt  the same guide with the whole catalogue, prices and policies
 *   IndexNow        tells Bing (which feeds ChatGPT search and Copilot) and
 *                   other engines the moment a page is new or changed
 */

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Search and AI crawlers, named so there is no doubt they are welcome.
const BOTS = [
  "Googlebot", "Google-Extended", "Bingbot", "DuckDuckBot", "Applebot", "Applebot-Extended",
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "meta-externalagent", "Amazonbot", "CCBot", "MistralAI-User", "DuckAssistBot", "YouBot",
];

async function allPages(site: string) {
  const [products, categories, brands, bundles] = await Promise.all([
    q<{ slug: string; updatedAt: string; images: string[]; name: string }>("SELECT slug, updated_at, images, name FROM products WHERE is_active ORDER BY id"),
    q<{ slug: string }>("SELECT slug FROM categories WHERE is_active"),
    q<{ slug: string }>("SELECT b.slug FROM brands b WHERE b.is_active AND EXISTS (SELECT 1 FROM products p WHERE p.brand_id = b.id AND p.is_active)"),
    q<{ slug: string }>("SELECT slug FROM bundles WHERE is_active"),
  ]);
  const abs = (url: string) => (/^https?:/i.test(url) ? url : site + url);
  const pages: { path: string; priority: string; freq: string; lastmod?: string; images?: string[]; alternates?: [string, string][] }[] = [
    { path: "/", priority: "1.0", freq: "daily" },
    { path: "/shop", priority: "0.9", freq: "daily" },
    { path: "/offers", priority: "0.7", freq: "daily" },
    { path: "/brands", priority: "0.6", freq: "weekly" },
    ...(bundles.length ? [{ path: "/bundles", priority: "0.6", freq: "weekly" }] : []),
    ...[HUB, ...AREAS].flatMap((a) => (["en", "ar"] as const).map((lang) => ({
      path: areaPath(a, lang), priority: a === HUB ? "0.9" : "0.8", freq: "weekly",
      alternates: [["en", areaPath(a)], ["ar", areaPath(a, "ar")], ["x-default", areaPath(a)]] as [string, string][],
    }))),
    ...categories.map((c) => ({ path: `/shop?category=${c.slug}`, priority: "0.7", freq: "daily" })),
    ...brands.map((b) => ({ path: `/shop?brand=${b.slug}`, priority: "0.6", freq: "daily" })),
    ...products.map((p) => ({
      path: `/product/${p.slug}`, priority: "0.8", freq: "weekly",
      lastmod: new Date(p.updatedAt).toISOString().slice(0, 10), images: (p.images || []).slice(0, 5).map(abs),
    })),
    ...bundles.map((b) => ({ path: `/bundle/${b.slug}`, priority: "0.6", freq: "weekly" })),
    { path: "/help/delivery", priority: "0.5", freq: "monthly" },
    { path: "/help/faq", priority: "0.5", freq: "monthly" },
    { path: "/help/contact", priority: "0.3", freq: "monthly" },
  ];
  return pages;
}

async function llms(site: string, full: boolean): Promise<string> {
  const f = await storeFacts();
  const s = f.s;
  const link = (label: string, path: string, note = "") => `- [${label}](${site}${path})${note ? `: ${note}` : ""}`;
  const out: string[] = [
    `# ${f.name}`,
    "",
    `> ${f.summary}`,
    "",
    `Arabic / بالعربية: ${f.summaryAr}`,
    "",
    "## Key facts",
    "",
    `- Website: ${site}`,
    "- Type: online store (orders are placed on the website and delivered to the customer's door)",
    "- Country: Palestine",
    `- Sells: 100% original makeup and beauty products${f.categories.length ? ` (${f.categories.map((c) => c.name).join(", ")})` : ""}`,
    ...(f.brands.length ? [`- Brands in stock: ${f.brands.map((b) => b.name).join(", ")}`] : []),
    "- Payment: cash on delivery (no card needed)",
    `- Prices: in Israeli New Shekel (${f.cur}, ILS)`,
    ...(f.noReturns ? ["- Returns: all sales are final, no returns or exchanges"] : []),
    ...(s.hours ? [`- Hours: ${s.hours}`] : []),
    ...(/^https?:/i.test(s.instagram) ? [`- Instagram: ${s.instagram}`] : []),
    "- Languages: English and Arabic",
    "",
    "## Delivery",
    "",
    ...f.delivery.map((d) => `- ${d.label}: ${d.price}, ${d.eta.charAt(0).toLowerCase()}${d.eta.slice(1)}${d.offer ? ` (${d.offer})` : ""}`),
    `- Cities served include ${AREAS.map((a) => a.name).join(", ")}, and every town and village around them.`,
    "",
    "## Main pages",
    "",
    link("Shop all products", "/shop"),
    link("Brands", "/brands"),
    link("Offers and sale", "/offers"),
    link("Delivery and returns policy", "/help/delivery"),
    link("Questions and answers", "/help/faq"),
    link("Contact", "/help/contact"),
    link("Makeup delivery in Palestine", areaPath(HUB), "every area and city, with prices and times"),
    link("مكياج أصلي في فلسطين", areaPath(HUB, "ar"), "the same page in Arabic"),
    "",
    "## Delivery by city",
    "",
    ...AREAS.map((a) => `- [Makeup in ${a.name}](${site}${areaPath(a)}) · [مكياج في ${a.ar}](${site}${areaPath(a, "ar")})`),
    "",
    "## Categories",
    "",
    ...f.categories.map((c) => link(c.name, `/shop?category=${c.slug}`)),
    "",
    "## Questions and answers",
    "",
    ...s.faqs.flatMap((x) => [`**${x.q}**`, x.a, ""]),
  ];
  if (!full) {
    out.push("## More", "", link("Full catalogue with prices", "/llms-full.txt", "every product, its brand, price and availability"), "");
    return out.join("\n");
  }
  const [products, bundles] = await Promise.all([listProducts({ sort: "popular", limit: 500 }), loadBundles("WHERE bu.is_active", [])]);
  out.push("## Catalogue", "", `${products.length} products, most popular first. Prices are in ${f.cur} (ILS) and change with offers; the product page always shows the current price.`, "");
  for (const p of products) {
    const cost = p.salePrice != null && p.salePrice < p.price ? p.salePrice : p.price;
    const stock = p.shades.some((sh) => sh.stock > 0);
    const shades = p.shades.filter((sh) => sh.name).map((sh) => sh.name);
    out.push(`- [${p.brandName ? `${p.brandName} ` : ""}${p.name}](${site}/product/${p.slug}): ${price(cost, f.cur)}${cost < p.price ? ` (was ${price(p.price, f.cur)})` : ""}, ${stock ? "in stock" : "sold out"}${p.categoryName ? `, ${p.categoryName}` : ""}${shades.length > 1 ? `, shades: ${shades.slice(0, 12).join(", ")}${shades.length > 12 ? "…" : ""}` : ""}`);
  }
  if (bundles.length) {
    out.push("", "## Sets and bundles", "");
    for (const b of bundles) out.push(`- [${b.name}](${site}/bundle/${b.slug}): ${price(b.price, f.cur)}${b.saving > 0 ? ` (save ${price(b.saving, f.cur)})` : ""}`);
  }
  out.push("", "## Delivery and returns policy", "", ...s.shippingPolicy.map((l) => `- ${l}`), ...s.exchangePolicy.map((l) => `- ${l}`), "");
  return out.join("\n");
}

// ── IndexNow ───────────────────────────────────────────────────────────────────
let indexKey: string | null = null;
async function indexNowKey(): Promise<string> {
  if (indexKey) return indexKey;
  const row = await pool.query("SELECT value FROM settings WHERE key = '_indexNowKey'");
  let key: string = row.rows[0]?.value || "";
  if (!/^[a-f0-9]{32}$/.test(key)) {
    key = randomBytes(16).toString("hex");
    await pool.query(`INSERT INTO settings (key, value) VALUES ('_indexNowKey', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(key)]);
  }
  indexKey = key;
  return key;
}

const siteUrl = () => (process.env.SITE_URL || "").replace(/\/$/, "");
/** Only a real public https address is announced (never a test address or a bare IP). */
const announceable = (site: string) => process.env.NODE_ENV === "production" && /^https:\/\/(?!\d+\.\d+\.\d+\.\d+)[^/]+\.[a-z]{2,}$/i.test(site);

/** Tell the search engines these addresses are new or changed. Never throws. */
export async function announce(paths: string[]): Promise<void> {
  const site = siteUrl();
  if (!announceable(site) || !paths.length) return;
  try {
    const key = await indexNowKey();
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${key}.txt`, urlList: paths.slice(0, 5000).map((p) => site + p) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok && res.status !== 202) console.warn(`[indexnow] ${res.status} ${res.statusText}`);
  } catch (err: any) {
    console.warn("[indexnow]", err?.message || err);
  }
}

/** Announce one product's page (called when the admin saves it). */
export function announceProduct(slug: string | undefined | null): void {
  if (slug) void announce([`/product/${slug}`]);
}

/** After a deploy, announce every page, at most once a week. */
export async function announceAll(): Promise<void> {
  const site = siteUrl();
  if (!announceable(site)) return;
  try {
    const row = await pool.query("SELECT value FROM settings WHERE key = '_indexNowLast'");
    const last = Date.parse(row.rows[0]?.value || "");
    if (Number.isFinite(last) && Date.now() - last < 7 * 24 * 60 * 60 * 1000) return;
    await pool.query(`INSERT INTO settings (key, value) VALUES ('_indexNowLast', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(new Date().toISOString())]);
    await announce((await allPages(site)).map((p) => p.path));
  } catch (err: any) {
    console.warn("[indexnow]", err?.message || err);
  }
}

export function setupDiscovery(app: Express, site: string) {
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(
      `# Search engines and AI assistants are welcome to read this store.\n` +
      `User-agent: *\n${BOTS.map((b) => `User-agent: ${b}`).join("\n")}\n` +
      `Allow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /checkout\nDisallow: /account\nDisallow: /order/\n\n` +
      `# A guide to the store for AI assistants: ${site}/llms.txt\n` +
      `Sitemap: ${site}/sitemap.xml\n`,
    );
  });

  app.get("/sitemap.xml", async (_req, res) => {
    const pages = await allPages(site);
    res.type("application/xml").setHeader("Cache-Control", "public, max-age=600");
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
      pages.map((p) =>
        `  <url><loc>${xml(site + p.path)}</loc>` +
        (p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : "") +
        `<changefreq>${p.freq}</changefreq><priority>${p.priority}</priority>` +
        (p.alternates || []).map(([lang, path]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${xml(site + path)}" />`).join("") +
        (p.images || []).map((img) => `<image:image><image:loc>${xml(img)}</image:loc></image:image>`).join("") +
        `</url>`).join("\n") + `\n</urlset>\n`,
    );
  });

  for (const [route, full] of [["/llms.txt", false], ["/llms-full.txt", true]] as const) {
    app.get(route, async (_req, res) => {
      res.type("text/markdown; charset=utf-8").setHeader("Cache-Control", "public, max-age=600");
      res.send(await llms(site, full));
    });
  }

  // The proof file IndexNow asks for: /<key>.txt holding the key.
  app.get(/^\/([a-f0-9]{32})\.txt$/, async (req, res, next) => {
    const key = await indexNowKey();
    if (req.path !== `/${key}.txt`) return next();
    res.type("text/plain").send(key);
  });
}
