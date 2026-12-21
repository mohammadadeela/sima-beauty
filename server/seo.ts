import type { Request } from "express";
import type { Product, Settings } from "@shared/types";
import { one, q } from "./db";
import { getSettings } from "./settings";
import { loadBundles } from "./bundles";
import { deliveryOfferOn, deliverySaving, offerSummary } from "@shared/delivery";
import { AREAS, HUB, ZONE_LABEL, areaCopy, areaPath, matchAreaPath, zoneFor, type AreaZone, type Lang } from "@shared/areas";
import { listProducts, PRODUCT_SELECT } from "./catalog";
import { price as money, storeFacts, type StoreFacts } from "./facts";

/**
 * Everything search engines and AI assistants read, written into the page on
 * the server before any JavaScript runs:
 *
 *  1. the tags in <head>: title, description, link preview and structured data
 *     (price, stock, rating, delivery cost and time, the no-returns rule);
 *  2. the page's real content as plain HTML inside the page. Google runs the
 *     JavaScript and sees the full store, but most AI crawlers (ChatGPT, Claude,
 *     Perplexity) do not: without this they would see an empty page. The plain
 *     version says exactly what the store shows, and the store replaces it the
 *     moment it starts.
 */

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

interface Head {
  title: string; description: string; path: string; image?: string; noindex?: boolean; status?: number; data?: unknown[];
  /** the page's content as plain HTML */
  body?: string;
  lang?: Lang;
  /** the same page in other languages */
  alternates?: { lang: string; path: string }[];
  /** the city a page is about */
  place?: string;
}

const PRIVATE = /^\/(admin|checkout|account|order|wishlist|track)(\/|$)/;
const HELP: Record<string, string> = { delivery: "Delivery", faq: "Questions", contact: "Contact us", policies: "Privacy and terms" };

// ── small HTML builders for the plain version ──────────────────────────────────
const a = (href: string, label: string) => `<a href="${esc(href)}">${esc(label)}</a>`;
const ul = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const p = (text: string) => (text ? `<p>${esc(text)}</p>` : "");
const finalPrice = (x: Pick<Product, "price" | "salePrice">) => (x.salePrice != null && x.salePrice < x.price ? x.salePrice : x.price);
const inStock = (x: Pick<Product, "shades">) => x.shades.some((sh) => sh.stock > 0);
const productLine = (x: Product, cur: string) =>
  `${a(`/product/${x.slug}`, `${x.brandName ? `${x.brandName} ` : ""}${x.name}`)}: ${esc(money(finalPrice(x), cur))}${x.salePrice != null && x.salePrice < x.price ? ` (was ${esc(money(x.price, cur))})` : ""}${inStock(x) ? "" : ", sold out"}`;

/** Who the shop is, what delivery costs and how to pay: the block every page ends with. */
function aboutBlock(f: StoreFacts): string {
  const s = f.s;
  return `<section><h2>About ${esc(f.name)}</h2>${p(f.summary)}<p lang="ar" dir="rtl">${esc(f.summaryAr)}</p>
<h3>Delivery areas, prices and times</h3>${ul(f.delivery.map((d) => esc(`${d.label}: ${d.price}, ${d.eta}${d.offer ? ` (${d.offer})` : ""}`)))}
<p>Payment: cash on delivery. ${f.noReturns ? "All sales are final: no returns or exchanges." : ""}</p>
${/^https?:/i.test(s.instagram) ? `<p>Instagram: ${a(s.instagram, s.instagram)}</p>` : ""}</section>
<nav aria-label="Store">${ul([a("/", "Home"), a("/shop", "All makeup"), a("/brands", "Brands"), a("/offers", "Offers"), a("/bundles", "Sets and bundles"), a("/help/delivery", "Delivery"), a("/help/faq", "Questions"), a("/help/contact", "Contact us"), a(areaPath(HUB), "Makeup delivery in Palestine"), a(areaPath(HUB, "ar"), "مكياج أصلي في فلسطين")])}</nav>`;
}

/** Delivery time in whole days, for the structured data. "Within 24 hours" → 0 to 1. */
function etaDays(eta: string): [number, number] {
  const hours = /(\d+)\s*hours?/i.exec(eta);
  if (hours) return [0, Math.max(1, Math.ceil(Number(hours[1]) / 24))];
  const range = /(\d+)\s*[–-]\s*(\d+)\s*days?/i.exec(eta);
  if (range) return [Number(range[1]), Number(range[2])];
  const days = /(\d+)\s*days?/i.exec(eta);
  if (days) return [Number(days[1]), Number(days[1])];
  return [1, 3];
}

/** What delivery costs and how long it takes, in the form Google reads for product results. */
function shippingDetails(s: Settings): unknown[] {
  const out: unknown[] = [];
  const add = (zone: AreaZone, country: string) => {
    const z = zoneFor(s, zone);
    if (!z) return;
    const [min, max] = etaDays(z.eta);
    out.push({
      "@type": "OfferShippingDetails",
      shippingRate: { "@type": "MonetaryAmount", value: Number(z.price).toFixed(2), currency: "ILS" },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: country },
      deliveryTime: {
        "@type": "ShippingDeliveryTime",
        handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
        transitTime: { "@type": "QuantitativeValue", minValue: min, maxValue: max, unitCode: "DAY" },
      },
    });
  };
  add("westBank", "PS");
  add("interior", "IL");
  return out;
}

const returnPolicy = (f: StoreFacts) => (f.noReturns
  ? { hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: ["PS", "IL"], returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" } }
  : {});

async function headFor(req: Request, site: string): Promise<Head> {
  const f = await storeFacts();
  const s = f.s;
  const cur = s.currency;
  const path = req.path.replace(/\/+$/, "") || "/";
  const name = s.storeName;
  const abs = (url: string) => (/^https?:/i.test(url) ? url : site + url);
  const storeId = `${site}/#store`;
  const crumbs = (items: [string, string][]) => ({
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map(([label, url], i) => ({ "@type": "ListItem", position: i + 1, name: label, item: site + url })),
  });
  const shipping = shippingDetails(s);
  const offer = (x: Product) => ({
    "@type": "Offer", url: `${site}/product/${x.slug}`, priceCurrency: "ILS", price: finalPrice(x).toFixed(2), itemCondition: "https://schema.org/NewCondition",
    availability: inStock(x) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: { "@type": "Organization", "@id": storeId, name },
    ...(shipping.length ? { shippingDetails: shipping } : {}), ...returnPolicy(f),
  });
  const faqData = (faqs: { q: string; a: string }[], lang: Lang = "en") => ({
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang,
    mainEntity: faqs.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
  });
  const faqHtml = (faqs: { q: string; a: string }[]) => faqs.map((x) => `<h3>${esc(x.q)}</h3>${p(x.a)}`).join("");

  if (PRIVATE.test(path)) return { title: name, description: s.seoDescription, path, noindex: true };

  if (path === "/") {
    const social = [s.instagram, s.facebook, s.tiktok].filter(Boolean);
    const [fresh, loved] = await Promise.all([listProducts({ sort: "new", limit: 12 }), listProducts({ sort: "popular", limit: 12 })]);
    return {
      title: s.seoTitle || name, description: s.seoDescription, path,
      data: [
        { "@context": "https://schema.org", "@type": "OnlineStore", "@id": storeId, name, url: site,
          ...(/sima/i.test(name) ? { alternateName: ["سيما بيوتي", "Sima Beauty Palestine"] } : {}),
          logo: `${site}/brand/logo.webp`, image: `${site}/og.png`, description: f.summary, slogan: s.heroTitle || undefined,
          ...(social.length ? { sameAs: social } : {}), ...(s.phone || s.whatsapp ? { telephone: s.phone || s.whatsapp } : {}),
          ...(s.email ? { email: s.email } : {}),
          ...(s.address ? { address: { "@type": "PostalAddress", streetAddress: s.address, addressCountry: "PS" } } : {}),
          areaServed: [{ "@type": "Country", name: "Palestine" }, ...AREAS.map((c) => ({ "@type": "City", name: c.name }))],
          knowsLanguage: ["en", "ar"], currenciesAccepted: "ILS", paymentAccepted: "Cash on delivery",
          ...(f.brands.length ? { brand: f.brands.slice(0, 20).map((b) => ({ "@type": "Brand", name: b.name })) } : {}),
          ...returnPolicy(f) },
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${site}/#website`, name, url: site, inLanguage: "en", publisher: { "@id": storeId },
          potentialAction: { "@type": "SearchAction", target: `${site}/shop?q={search_term_string}`, "query-input": "required name=search_term_string" } },
      ],
      body: `<h1>${esc(name)}: original makeup in Palestine, delivered to your door</h1>${p(s.heroText)}
${f.categories.length ? `<section><h2>Shop by category</h2>${ul(f.categories.map((c) => a(`/shop?category=${c.slug}`, c.name)))}</section>` : ""}
${f.brands.length ? `<section><h2>Brands</h2>${ul(f.brands.slice(0, 30).map((b) => a(`/shop?brand=${b.slug}`, b.name)))}</section>` : ""}
${fresh.length ? `<section><h2>Just landed</h2>${ul(fresh.map((x) => productLine(x, cur)))}</section>` : ""}
${loved.length ? `<section><h2>Most loved</h2>${ul(loved.map((x) => productLine(x, cur)))}</section>` : ""}
<section><h2>We deliver to</h2>${ul(AREAS.map((c) => `${a(areaPath(c), `Makeup in ${c.name}`)} (${a(areaPath(c, "ar"), `مكياج في ${c.ar}`)})`))}</section>
<section><h2>Questions</h2>${faqHtml(s.faqs)}</section>`,
    };
  }

  // A city or the country page: /makeup/ramallah, /ar/makeup/ramallah, /makeup/palestine
  const areaMatch = matchAreaPath(path);
  if (areaMatch) {
    const { area, lang } = areaMatch;
    if (!area) return { title: `Page not found | ${name}`, description: s.seoDescription, path, noindex: true, status: 404 };
    const c = areaCopy(area, s, lang);
    const here = areaPath(area, lang);
    const products = await listProducts({ sort: "popular", limit: 12 });
    const hub = area.zone === null;
    const groups = (["westBank", "jerusalem", "interior"] as AreaZone[])
      .map((zone) => ({ zone, cities: AREAS.filter((x) => x.zone === zone && x.slug !== area.slug) }))
      .filter((g) => g.cities.length && zoneFor(s, g.zone));
    const cityLabel = (x: (typeof AREAS)[number]) => (lang === "ar" ? `مكياج في ${x.ar}` : `Makeup in ${x.name}`);
    return {
      title: c.title, description: c.description, path: here, lang, place: hub ? undefined : area.name,
      alternates: [{ lang: "en", path: areaPath(area) }, { lang: "ar", path: areaPath(area, "ar") }, { lang: "x-default", path: areaPath(area) }],
      data: [
        { "@context": "https://schema.org", "@type": "WebPage", name: c.title, description: c.description, url: site + here, inLanguage: lang,
          about: { "@type": "OnlineStore", "@id": storeId, name, url: site,
            areaServed: hub ? { "@type": "Country", name: "Palestine" } : { "@type": "City", name: area.name, alternateName: area.ar } } },
        faqData(c.faqs, lang),
        { "@context": "https://schema.org", "@type": "ItemList", name: c.productsTitle, itemListElement: products.map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${site}/product/${x.slug}`, name: `${x.brandName ? `${x.brandName} ` : ""}${x.name}` })) },
        crumbs(hub ? [[c.breadcrumb, here]] : [[areaCopy(HUB, s, lang).breadcrumb, areaPath(HUB, lang)], [c.breadcrumb, here]]),
      ],
      body: `<div lang="${lang}" dir="${c.dir}"><p>${esc(c.eyebrow)}</p><h1>${esc(c.h1)}</h1>${p(c.sub)}${ul(c.chips.map(esc))}
${ul(c.zones.map((z) => esc(`${z.label}: ${z.price} · ${z.eta}${z.offer ? ` · ${z.offer}` : ""}`)))}
<p>${a("/shop", c.cta)} · ${a(areaPath(area, lang === "ar" ? "en" : "ar"), c.otherLang)}</p>
<section><h2>${esc(c.productsTitle)}</h2>${ul(products.map((x) => productLine(x, cur)))}<p>${a("/shop", c.allProducts)}</p></section>
<section><h2>${esc(c.stepsTitle)}</h2>${ul(c.steps.map((st) => `<b>${esc(st.title)}</b> ${esc(st.text)}`))}</section>
<section><h2>${esc(c.faqTitle)}</h2>${faqHtml(c.faqs)}</section>
<section><h2>${esc(c.citiesTitle)}</h2>${groups.map((g) => `<h3>${esc(ZONE_LABEL[g.zone][lang])}</h3>${ul(g.cities.map((x) => a(areaPath(x, lang), cityLabel(x))))}`).join("")}${hub ? "" : `<p>${a(areaPath(HUB, lang), areaCopy(HUB, s, lang).breadcrumb)}</p>`}</section></div>`,
    };
  }

  const product = /^\/product\/([^/]+)$/.exec(path);
  if (product) {
    let slug = product[1];
    try { slug = decodeURIComponent(slug); } catch { /* keep as typed */ }
    const x = await one<Product>(`${PRODUCT_SELECT} WHERE p.slug = $1 AND p.is_active`, [slug]);
    if (!x) return { title: `Product not available | ${name}`, description: s.seoDescription, path, noindex: true, status: 404 };
    const brand = x.brandName ? `${x.brandName} ` : "";
    const cost = finalPrice(x);
    const image = x.images[0] || x.shades.find((sh) => sh.image)?.image || "/og.png";
    const description = clip(x.description || `${brand}${x.name}, 100% original, ${cur}${cost}. Delivery to your door and cash on delivery from ${name}.`, 300);
    const shades = x.shades.filter((sh) => sh.name);
    const related = x.categorySlug ? (await listProducts({ category: x.categorySlug, limit: 9 })).filter((r) => r.id !== x.id).slice(0, 8) : [];
    return {
      title: `${brand}${x.name} | ${name}`, description, path, image,
      data: [
        { "@context": "https://schema.org", "@type": "Product", name: `${brand}${x.name}`, description, image: [abs(image), ...x.images.slice(1, 4).map(abs)], sku: String(x.id),
          ...(x.brandName ? { brand: { "@type": "Brand", name: x.brandName } } : {}), ...(x.categoryName ? { category: x.categoryName } : {}),
          ...(shades.length > 1 ? { color: shades.map((sh) => sh.name).join(", ") } : {}),
          offers: offer(x),
          ...(x.reviewCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: x.rating, reviewCount: x.reviewCount } } : {}) },
        crumbs([["Shop", "/shop"], ...(x.categoryName ? [[x.categoryName, `/shop?category=${x.categorySlug}`] as [string, string]] : []), [x.name, `/product/${x.slug}`]]),
      ],
      body: `<article><h1>${esc(`${brand}${x.name}`)}</h1>
${ul([
        `Price: ${esc(money(cost, cur))}${x.salePrice != null && x.salePrice < x.price ? ` (was ${esc(money(x.price, cur))})` : ""}`,
        `Availability: ${inStock(x) ? "in stock" : "sold out"}`,
        x.brandName && x.brandSlug ? `Brand: ${a(`/shop?brand=${x.brandSlug}`, x.brandName)}` : "",
        x.categoryName && x.categorySlug ? `Category: ${a(`/shop?category=${x.categorySlug}`, x.categoryName)}` : "",
        x.finish ? `Finish: ${esc(x.finish)}` : "",
        shades.length > 1 ? `Shades: ${esc(shades.map((sh) => `${sh.name}${sh.stock > 0 ? "" : " (sold out)"}`).join(", "))}` : "",
        x.isSet && x.setItems?.length ? `In the box: ${esc(x.setItems.join(", "))}` : "",
        x.reviewCount > 0 ? `Rating: ${x.rating} out of 5 (${x.reviewCount} ${x.reviewCount === 1 ? "review" : "reviews"})` : "",
        "100% original",
      ].filter(Boolean))}
${p(x.description)}${x.howToUse ? `<h2>How to use</h2>${p(x.howToUse)}` : ""}${x.ingredients ? `<h2>Ingredients</h2>${p(x.ingredients)}` : ""}</article>
${related.length ? `<section><h2>You may also like</h2>${ul(related.map((r) => productLine(r, cur)))}</section>` : ""}`,
    };
  }

  if (path === "/shop") {
    const cat = typeof req.query.category === "string" ? await one<{ name: string; slug: string }>("SELECT name, slug FROM categories WHERE slug = $1 AND is_active", [req.query.category]) : null;
    const brand = typeof req.query.brand === "string" ? await one<{ name: string; slug: string; description: string }>("SELECT name, slug, description FROM brands WHERE slug = $1 AND is_active", [req.query.brand]) : null;
    const label = [brand?.name, cat?.name].filter(Boolean).join(" ") || "All makeup";
    const qs = [cat && `category=${cat.slug}`, brand && `brand=${brand.slug}`].filter(Boolean).join("&");
    const products = await listProducts({ category: cat?.slug, brand: brand?.slug, limit: 60 });
    const description = clip(brand?.description || `Shop 100% original ${label} at ${name}: ${products.slice(0, 4).map((x) => x.name).join(", ")} and more. Fast delivery, cash on delivery.`, 300);
    return {
      title: `${label} | Original makeup | ${name}`,
      description,
      path: qs ? `/shop?${qs}` : "/shop",
      // filtered or searched lists are for shoppers, not for the index
      noindex: ["q", "family", "max", "sale", "new", "sort"].some((k) => k in req.query),
      data: [
        { "@context": "https://schema.org", "@type": "ItemList", name: label, itemListElement: products.slice(0, 24).map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${site}/product/${x.slug}`, name: x.name })) },
        crumbs([["Shop", "/shop"], ...(qs ? [[label, `/shop?${qs}`] as [string, string]] : [])]),
      ],
      body: `<h1>${esc(label)}</h1>${p(description)}${products.length ? ul(products.map((x) => productLine(x, cur))) : p("New products are on their way.")}
${f.categories.length ? `<section><h2>Categories</h2>${ul(f.categories.map((c) => a(`/shop?category=${c.slug}`, c.name)))}</section>` : ""}`,
    };
  }

  if (path === "/brands") {
    const brands = await q<{ name: string; slug: string }>("SELECT name, slug FROM brands WHERE is_active ORDER BY sort_order, name LIMIT 120");
    return {
      title: `Brands | ${name}`, description: clip(`Every original brand at ${name}: ${brands.slice(0, 30).map((b) => b.name).join(", ")}.`, 300), path,
      body: `<h1>Brands</h1>${p("Every product is 100% original.")}${ul(brands.map((b) => a(`/shop?brand=${b.slug}`, b.name)))}`,
    };
  }
  if (path === "/bundles") {
    const bundles = await loadBundles("WHERE bu.is_active", []);
    return {
      title: `Saving bundles | ${name}`, description: `Original makeup and skincare sets at one lower price, put together by ${name}. Cash on delivery.`, path,
      body: `<h1>Saving bundles</h1>${ul(bundles.map((b) => `${a(`/bundle/${b.slug}`, b.name)}: ${esc(money(b.price, cur))}${b.saving > 0 ? ` (save ${esc(money(b.saving, cur))})` : ""}`))}`,
    };
  }
  const bundle = /^\/bundle\/([^/]+)$/.exec(path);
  if (bundle) {
    let slug = bundle[1];
    try { slug = decodeURIComponent(slug); } catch { /* keep as typed */ }
    const [b] = await loadBundles("WHERE bu.is_active AND bu.slug = $1", [slug]);
    if (!b) return { title: `Bundle not available | ${name}`, description: s.seoDescription, path, noindex: true, status: 404 };
    const description = clip(b.description || `${b.items.map((i) => `${i.brandName} ${i.name}`.trim()).join(" + ")}. ${cur}${b.price} instead of ${cur}${b.value}.`, 300);
    return {
      title: `${b.name}: save ${cur}${b.saving} | ${name}`, description, path, image: b.image || b.items[0]?.image || undefined,
      body: `<article><h1>${esc(b.name)}</h1>${p(description)}${ul([`Price: ${esc(money(b.price, cur))} instead of ${esc(money(b.value, cur))}`, ...b.items.map((i) => `${i.qty} × ${a(`/product/${i.slug}`, `${i.brandName} ${i.name}`.trim())}${i.shadeName ? ` (${esc(i.shadeName)})` : ""}`)])}</article>`,
    };
  }
  if (path === "/offers") {
    const sum = offerSummary(s);
    const description = `The latest offers on original makeup at ${name}.${deliveryOfferOn(s) && sum.free.length ? ` Free delivery on orders over ${cur}${s.freeShippingOver}${sum.off.length ? `, ${sum.off.map((z) => `${z.name} ${cur}${deliverySaving(z)} off`).join(", ")}` : ""}.` : ""}`;
    const sale = await listProducts({ sale: true, limit: 40 });
    return {
      title: `Offers and sale | ${name}`, description, path,
      body: `<h1>Offers</h1>${p(description)}${ul([
        s.bundleOn && s.bundleQty > 1 ? esc(`Buy ${s.bundleQty}, save ${s.bundlePercent}%`) : "",
        s.giftOn && s.giftText ? esc(`${s.giftText} on orders over ${money(s.giftOver, cur)}`) : "",
        s.welcomeOn && s.welcomeCode ? esc(`${s.welcomeTitle}: code ${s.welcomeCode}`) : "",
      ].filter(Boolean))}${sale.length ? `<section><h2>On sale now</h2>${ul(sale.map((x) => productLine(x, cur)))}</section>` : ""}`,
    };
  }
  const help = /^\/help(?:\/(\w+))?$/.exec(path);
  if (help) {
    const tab = help[1] && HELP[help[1]] ? help[1] : "delivery";
    const body = tab === "faq" ? `<h1>Questions</h1>${faqHtml(s.faqs)}`
      : tab === "delivery" ? `<h1>Delivery</h1>${ul(s.shippingPolicy.map(esc))}<h2>Returns and exchanges</h2>${ul(s.exchangePolicy.map(esc))}${p(s.policyNote)}`
      : tab === "policies" ? `<h1>Privacy and terms</h1><h2>Privacy</h2>${ul(s.privacyPolicy.map(esc))}<h2>Terms</h2>${ul(s.terms.map(esc))}`
      : `<h1>Contact us</h1>${ul([s.hours ? `Hours: ${esc(s.hours)}` : "", /^https?:/i.test(s.instagram) ? `Instagram: ${a(s.instagram, s.instagram)}` : "", s.email ? `Email: ${esc(s.email)}` : ""].filter(Boolean))}`;
    return {
      title: `${HELP[tab]} | ${name}`, description: clip(tab === "delivery" ? [...s.shippingPolicy, ...s.exchangePolicy].join(" ") : s.seoDescription, 300), path: `/help/${tab}`,
      data: tab === "faq" ? [faqData(s.faqs)] : undefined,
      body,
    };
  }
  return { title: `Page not found | ${name}`, description: s.seoDescription, path, noindex: true, status: 404 };
}

/** Fill the page template with the right tags and content for this address. */
export async function renderPage(template: string, req: Request, site: string): Promise<{ html: string; status: number }> {
  const s = await getSettings();
  let head: Head;
  try {
    head = await headFor(req, site);
  } catch (err) {
    console.error("[seo]", err);
    head = { title: s.storeName, description: s.seoDescription, path: req.path };
  }
  const url = site + head.path;
  const image = /^https?:/i.test(head.image || "") ? head.image! : site + (head.image || "/og.png");
  const ar = head.lang === "ar";
  const tags = [
    `<title>${esc(head.title)}</title>`,
    `<meta name="description" content="${esc(head.description)}" />`,
    s.seoKeywords && `<meta name="keywords" content="${esc(s.seoKeywords)}" />`,
    `<meta name="robots" content="${head.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}" />`,
    !head.noindex && `<link rel="canonical" href="${esc(url)}" />`,
    ...(head.noindex ? [] : (head.alternates || []).map((alt) => `<link rel="alternate" hreflang="${alt.lang}" href="${esc(site + alt.path)}" />`)),
    s.googleVerification && `<meta name="google-site-verification" content="${esc(s.googleVerification)}" />`,
    process.env.BING_VERIFICATION && `<meta name="msvalidate.01" content="${esc(process.env.BING_VERIFICATION)}" />`,
    `<meta name="geo.region" content="PS" />`,
    head.place && `<meta name="geo.placename" content="${esc(head.place)}" />`,
    `<meta property="og:site_name" content="${esc(s.storeName)}" />`,
    `<meta property="og:type" content="${head.path.startsWith("/product/") ? "product" : "website"}" />`,
    `<meta property="og:title" content="${esc(head.title)}" />`,
    `<meta property="og:description" content="${esc(head.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:locale" content="${ar ? "ar_AR" : "en_US"}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(head.title)}" />`,
    `<meta name="twitter:description" content="${esc(head.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    !head.noindex && `<link rel="alternate" type="text/markdown" href="${esc(site)}/llms.txt" title="About this store, for AI assistants" />`,
    ...(head.data || []).map(ld),
  ].filter(Boolean).join("\n    ");

  // The page's content in plain HTML, for readers that do not run JavaScript.
  let plain = "";
  if (!head.noindex && head.body) {
    try {
      plain = `<main class="ssr">${head.body}\n${aboutBlock(await storeFacts())}</main>`;
    } catch (err) {
      console.error("[seo]", err);
    }
  }
  // (function replacers: product text may contain "$", which a plain string replacement would misread)
  let html = template.replace("<!--seo-->", () => tags).replace("<!--ssr-->", () => plain);
  if (ar) html = html.replace('<html lang="en">', '<html lang="ar">');
  return { html, status: head.status || 200 };
}
