// ── Who really visits the store, and where they came from ────────────────────
// The browser reports each page a shopper opens (client/src/lib/visits.ts).
// One row in site_visits is one visit: a shopper arriving from somewhere and browsing;
// pages opened within 30 minutes of the last one belong to the same visit.
//
// Counted: real people only. Not counted: anything that does not run the store's
// JavaScript (most crawlers), anything that names itself a bot, the admin panel, and
// signed-in admins.
//
// No IP address is kept. The visitor id is a random value made in the browser, used to
// tell a new visitor from a returning one. A visit is tied to a person only through the
// shop's own records: the account she was signed in to, or the order she placed.

import type { Request, RequestHandler } from "express";
import { createHash } from "crypto";
import type { VisitorPeople, VisitorsReport } from "@shared/types";
import { one, q } from "./db";

export type SourceKey =
  | "ai" | "instagram" | "facebook" | "tiktok" | "whatsapp" | "snapchat"
  | "google" | "search" | "social" | "referral" | "direct";

export interface VisitSource {
  source: SourceKey;
  /** The exact place: "ChatGPT", "Perplexity", "Bing", a website's host… */
  detail: string;
  paid: boolean;
  referrerHost: string;
}

const AI_ENGINES: [RegExp, string][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/(^|\.)(gemini\.google\.com|bard\.google\.com|aistudio\.google\.com)$/, "Gemini"],
  [/(^|\.)(copilot\.microsoft\.com|copilot\.com)$/, "Copilot"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)meta\.ai$/, "Meta AI"],
  [/(^|\.)(grok\.com|x\.ai)$/, "Grok"],
  [/(^|\.)deepseek\.com$/, "DeepSeek"],
  [/(^|\.)mistral\.ai$/, "Le Chat"],
  [/(^|\.)you\.com$/, "You.com"],
  [/(^|\.)phind\.com$/, "Phind"],
  [/(^|\.)poe\.com$/, "Poe"],
];
const AI_UTM: [RegExp, string][] = [
  [/chatgpt|openai/, "ChatGPT"], [/perplexity/, "Perplexity"], [/gemini|bard/, "Gemini"], [/copilot/, "Copilot"],
  [/claude/, "Claude"], [/meta\.?ai/, "Meta AI"], [/grok/, "Grok"], [/deepseek/, "DeepSeek"],
];
const SEARCH_ENGINES: [RegExp, string][] = [
  [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)yahoo\.[a-z.]+$/, "Yahoo"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)yandex\.[a-z.]+$/, "Yandex"], [/(^|\.)ecosia\.org$/, "Ecosia"], [/(^|\.)search\.brave\.com$/, "Brave"],
  [/(^|\.)baidu\.com$/, "Baidu"], [/(^|\.)startpage\.com$/, "Startpage"],
];
const OTHER_SOCIAL: [RegExp, string][] = [
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$/, "Telegram"], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"], [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, "Pinterest"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"], [/(^|\.)threads\.(net|com)$/, "Threads"], [/(^|\.)reddit\.com$/, "Reddit"],
];

const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp\/|telegrambot|gptbot|chatgpt-user|perplexity|claude|anthropic|bytespider|python|curl|wget|axios|node-fetch|go-http|java\/|scrapy|monitor|uptime|pingdom|phantom|selenium|puppeteer|playwright/i;

function hostOf(url: string): string {
  if (!url) return "";
  const app = url.match(/^android-app:\/\/([a-z0-9._]+)/i);
  if (app) {
    const pkg = app[1].toLowerCase();
    if (pkg.includes("instagram")) return "instagram.com";
    if (pkg.includes("facebook")) return "facebook.com";
    if (pkg.includes("googlequicksearchbox") || pkg === "com.google.android.gm") return "google.com";
    if (pkg.includes("whatsapp")) return "whatsapp.com";
    if (pkg.includes("telegram")) return "t.me";
    if (pkg.includes("zhiliaoapp") || pkg.includes("ss.android.ugc")) return "tiktok.com";
    return pkg;
  }
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export interface VisitHit {
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  /** Click ids found in the landing address: fbclid, gclid, ttclid, igshid… */
  clickIds?: string[];
  userAgent?: string;
  ownHost?: string;
}

/** Where a visit came from, worked out from the referrer, campaign tags, click ids and the app that opened the link. */
export function classifySource(hit: VisitHit): VisitSource {
  const host = hostOf(String(hit.referrer || ""));
  const own = String(hit.ownHost || "").toLowerCase().replace(/^www\./, "");
  const external = host && host !== own && !host.endsWith(`.${own}`) ? host : "";
  const utm = String(hit.utmSource || "").toLowerCase().trim().slice(0, 60);
  const medium = String(hit.utmMedium || "").toLowerCase().trim();
  const ids = new Set((hit.clickIds || []).map((id) => String(id).toLowerCase()));
  const ua = String(hit.userAgent || "");
  const paid = /^(cpc|ppc|paid|paidsocial|paid_social|paid-social|ads?|display|cpm)$/.test(medium) || ids.has("gclid") || ids.has("gbraid") || ids.has("wbraid");
  const is = (source: SourceKey, detail: string): VisitSource => ({ source, detail, paid, referrerHost: external });

  for (const [pattern, name] of AI_ENGINES) if (external && pattern.test(external)) return is("ai", name);
  for (const [pattern, name] of AI_UTM) if (utm && pattern.test(utm)) return is("ai", name);

  const inInstagram = /Instagram/i.test(ua);
  const inFacebook = /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
  if (/(^|\.)instagram\.com$/.test(external) || /^(ig|instagram)$/.test(utm) || ids.has("igshid") || inInstagram) return is("instagram", "Instagram");
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(external) || /^(fb|facebook|meta|messenger)$/.test(utm) || inFacebook || ids.has("fbclid")) return is("facebook", "Facebook");
  if (/(^|\.)tiktok\.com$/.test(external) || /tiktok/.test(utm) || ids.has("ttclid") || /musical_ly|BytedanceWebview|TikTok/i.test(ua)) return is("tiktok", "TikTok");
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(external) || /whatsapp|^wa$/.test(utm)) return is("whatsapp", "WhatsApp");
  if (/(^|\.)snapchat\.com$/.test(external) || /snapchat|^snap$/.test(utm) || /Snapchat/i.test(ua) || ids.has("sccid")) return is("snapchat", "Snapchat");
  for (const [pattern, name] of OTHER_SOCIAL) if (external && pattern.test(external)) return is("social", name);

  if (/(^|\.)google\.[a-z.]+$/.test(external) || /^google$/.test(utm) || ids.has("gclid") || ids.has("gbraid") || ids.has("wbraid")) return is("google", "Google");
  for (const [pattern, name] of SEARCH_ENGINES) if (external && pattern.test(external)) return is("search", name);

  if (external) return is("referral", external);
  if (utm) return is("referral", utm);
  return is("direct", "");
}

function deviceOf(ua: string): string {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return "mobile";
  return "desktop";
}

// ── Storage (the site_visits table is created in db.ts) ──────────────────────

const VISIT_GAP_MINUTES = 30;
const TIME_ZONE = "Asia/Hebron";

async function recordHit(req: Request): Promise<void> {
  const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, any>;
  const visitorId = String(body.vid || "");
  const path = String(body.path || "").split("?")[0].slice(0, 300);
  const ua = String(req.get("user-agent") || "");
  if (!/^[A-Za-z0-9-]{8,64}$/.test(visitorId) || !path.startsWith("/")) return;
  if (path.startsWith("/admin") || !ua || BOT_UA.test(ua) || req.user?.role === "admin") return;

  const viewedProduct = /^\/(product|bundle)\//.test(path);
  // The "order confirmed" page counts only for an order that was really just placed,
  // not for someone opening an old link or typing a number.
  const orderPage = /^\/order\/([A-Za-z0-9-]{3,30})$/.exec(path);
  const placed = orderPage
    ? await one<{ orderNumber: string }>("SELECT order_number FROM orders WHERE UPPER(order_number) = UPPER($1) AND created_at > now() - interval '60 minutes'", [orderPage[1]])
    : null;
  const ordered = !!placed;
  const orderNumber = placed?.orderNumber ?? null;
  const userId = req.user?.id ?? null;
  const clickIds: string[] = Array.isArray(body.clickIds) ? body.clickIds.slice(0, 10).map(String) : [];

  const where = classifySource({
    referrer: String(body.ref || "").slice(0, 500),
    utmSource: body.utmSource,
    utmMedium: body.utmMedium,
    clickIds,
    userAgent: ua,
    ownHost: req.hostname,
  });
  // Only the first page of a page-load can say where the shopper came from.
  const arrival = body.first === true;
  const cameFromOutside = arrival && (where.referrerHost !== "" || !!body.utmSource || clickIds.length > 0);

  const open = await one<{ id: number; source: string; sourceDetail: string }>(
    `SELECT id, source, source_detail FROM site_visits
     WHERE visitor_id = $1 AND last_seen_at > now() - make_interval(mins => $2::int)
     ORDER BY last_seen_at DESC LIMIT 1`, [visitorId, VISIT_GAP_MINUTES]);

  // Same visit: another page, or a reload. Arriving again from a different place starts a new visit.
  if (open && (!cameFromOutside || (open.source === where.source && open.sourceDetail === where.detail))) {
    await q(
      `UPDATE site_visits SET pageviews = pageviews + 1, last_seen_at = now(),
         viewed_product = viewed_product OR $2, ordered = ordered OR $3,
         user_id = COALESCE($4::int, user_id), order_number = COALESCE($5::text, order_number)
       WHERE id = $1`, [open.id, viewedProduct, ordered, userId, orderNumber]);
    return;
  }

  const seenBefore = !!(await one("SELECT 1 AS yes FROM site_visits WHERE visitor_id = $1 LIMIT 1", [visitorId]));
  const country = String(req.get("cf-ipcountry") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
  await q(
    `INSERT INTO site_visits (visitor_id, source, source_detail, paid, referrer_host, campaign, landing_path, device, country, is_new, viewed_product, ordered, user_id, order_number)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [visitorId, where.source, where.detail, where.paid, where.referrerHost, String(body.utmCampaign || "").slice(0, 80), path,
      deviceOf(ua), country === "XX" || country === "T1" ? "" : country, !seenBefore, viewedProduct, ordered, userId, orderNumber]);
}

const inLine = new Map<string, Promise<void>>();

/** POST /api/visit, sent by the store pages. Always answers at once; a failure here must never touch the shopper. */
export const visitHit: RequestHandler = (req, res) => {
  res.status(204).end();
  // One visitor's pages are written one after the other, in the order they were opened:
  // the second page must find the visit the first one started.
  const key = String(req.body?.vid || "").slice(0, 64);
  const previous = inLine.get(key) || Promise.resolve();
  const mine = previous
    .then(() => recordHit(req))
    .catch((err: any) => console.error("[visitors] hit not recorded:", err?.message || err))
    .finally(() => { if (inLine.get(key) === mine) inLine.delete(key); });
  inLine.set(key, mine);
};

// ── The admin's report ───────────────────────────────────────────────────────

const RANGES: Record<string, number> = { today: 1, "7": 7, "30": 30, "90": 90 };

// Whole local days: "7" is today and the six days before it. $1 is the number of days.
const DAY_START = `date_trunc('day', now() AT TIME ZONE '${TIME_ZONE}')`;
const SINCE = `((${DAY_START} - make_interval(days => $1::int - 1)) AT TIME ZONE '${TIME_ZONE}')`;
const PEOPLE_PER_PAGE = 25;

/** Every visitor of the period, one by one: where she entered from and each visit she made. Newest first. */
export async function visitorsPeople(rangeKey: string, source: string, offset: number): Promise<VisitorPeople> {
  const days = RANGES[rangeKey] ?? 7;
  const from = Number.isInteger(offset) && offset > 0 ? offset : 0;
  const rows = await q<any>(
    `SELECT g.*, u.name AS user_name, o.id AS order_id, o.customer_name
     FROM (
       SELECT visitor_id, count(*) AS visits, sum(pageviews) AS pageviews, max(last_seen_at) AS last_at,
         bool_or(is_new) AS is_new, max(user_id) AS user_id, max(order_number) AS order_number,
         (array_agg(device ORDER BY created_at DESC))[1] AS device,
         (array_agg(country ORDER BY created_at DESC) FILTER (WHERE country <> ''))[1] AS country,
         json_agg(json_build_object('at', created_at, 'source', source, 'detail', source_detail, 'paid', paid,
           'landing', landing_path, 'pageviews', pageviews, 'ordered', ordered) ORDER BY created_at) AS trail,
         count(*) OVER () AS total
       FROM site_visits WHERE created_at >= ${SINCE}
       GROUP BY visitor_id
       HAVING ($2 = '' OR bool_or(source = $2))
       ORDER BY max(last_seen_at) DESC LIMIT ${PEOPLE_PER_PAGE} OFFSET $3
     ) g
     LEFT JOIN users u ON u.id = g.user_id
     LEFT JOIN orders o ON o.order_number = g.order_number
     ORDER BY g.last_at DESC`, [days, source.slice(0, 20), from]);
  const total = Number(rows[0]?.total) || 0;
  return {
    total,
    nextOffset: from + rows.length < total ? from + rows.length : null,
    people: rows.map((r) => {
      const trail: any[] = Array.isArray(r.trail) ? r.trail : [];
      return {
        // a short tag to tell visitors apart on screen; the browser's own id stays on the server
        code: createHash("sha1").update(String(r.visitorId)).digest("hex").slice(0, 4).toUpperCase(),
        name: String(r.customerName || r.userName || ""),
        orderId: r.orderId ?? null,
        orderNumber: r.orderId ? String(r.orderNumber) : "",
        visits: Number(r.visits) || 0,
        pageviews: Number(r.pageviews) || 0,
        lastAt: new Date(r.lastAt).toISOString(),
        isNew: !!r.isNew,
        device: String(r.device || ""),
        country: String(r.country || ""),
        // the newest 20 visits are enough to read anyone's story
        trail: trail.slice(-20).map((v) => ({
          at: new Date(v.at).toISOString(), source: String(v.source), detail: String(v.detail || ""), paid: !!v.paid,
          landing: String(v.landing), pageviews: Number(v.pageviews) || 0, ordered: !!v.ordered,
        })),
      };
    }),
  };
}

export async function visitorsReport(rangeKey: string): Promise<VisitorsReport> {
  const range = RANGES[rangeKey] ? rangeKey : "7";
  const days = RANGES[range];
  const dayStart = DAY_START;
  const since = SINCE;
  const before = `((${dayStart} - make_interval(days => $1::int * 2 - 1)) AT TIME ZONE '${TIME_ZONE}')`;
  const p = [days];

  const [total, prev, sources, aiEngines, referrers, daily, landings, devices, countries, recent] = await Promise.all([
    one<any>(`SELECT count(*) AS visits, count(DISTINCT visitor_id) AS visitors,
        count(DISTINCT visitor_id) FILTER (WHERE is_new) AS new_visitors,
        coalesce(sum(pageviews), 0) AS pageviews,
        count(*) FILTER (WHERE viewed_product) AS product_visits,
        count(*) FILTER (WHERE ordered) AS orders
      FROM site_visits WHERE created_at >= ${since}`, p),
    one<any>(`SELECT count(*) AS visits, count(DISTINCT visitor_id) AS visitors
      FROM site_visits WHERE created_at >= ${before} AND created_at < ${since}`, p),
    q<any>(`SELECT source, count(*) AS visits, count(DISTINCT visitor_id) AS visitors,
        count(*) FILTER (WHERE paid) AS paid_visits,
        count(*) FILTER (WHERE viewed_product) AS product_visits,
        count(*) FILTER (WHERE ordered) AS orders
      FROM site_visits WHERE created_at >= ${since}
      GROUP BY source ORDER BY visits DESC`, p),
    q<any>(`SELECT source_detail AS name, count(*) AS visits, count(*) FILTER (WHERE ordered) AS orders
      FROM site_visits WHERE created_at >= ${since} AND source = 'ai'
      GROUP BY source_detail ORDER BY visits DESC LIMIT 12`, p),
    q<any>(`SELECT source_detail AS name, source, count(*) AS visits
      FROM site_visits WHERE created_at >= ${since} AND source IN ('referral', 'social', 'search') AND source_detail <> ''
      GROUP BY source_detail, source ORDER BY visits DESC LIMIT 15`, p),
    q<any>(`SELECT to_char(date_trunc('day', created_at AT TIME ZONE '${TIME_ZONE}'), 'YYYY-MM-DD') AS day, source, count(*) AS visits
      FROM site_visits WHERE created_at >= ${since}
      GROUP BY 1, 2 ORDER BY 1`, p),
    q<any>(`SELECT landing_path AS path, count(*) AS visits
      FROM site_visits WHERE created_at >= ${since}
      GROUP BY landing_path ORDER BY visits DESC LIMIT 8`, p),
    q<any>(`SELECT device, count(*) AS visits FROM site_visits WHERE created_at >= ${since}
      GROUP BY device ORDER BY visits DESC`, p),
    q<any>(`SELECT country, count(*) AS visits FROM site_visits WHERE created_at >= ${since} AND country <> ''
      GROUP BY country ORDER BY visits DESC LIMIT 6`, p),
    q<any>(`SELECT created_at, source, source_detail, paid, landing_path, device, country, pageviews, is_new, ordered
      FROM site_visits WHERE created_at >= ${since}
      ORDER BY created_at DESC LIMIT 12`, p),
  ]);
  const n = (value: any): number => Number(value) || 0;

  // Every day of the range, also the days nobody came.
  const byDay = new Map<string, Record<string, number>>();
  const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
  for (let i = days - 1; i >= 0; i--) byDay.set(dayFormat.format(new Date(Date.now() - i * 86_400_000)), {});
  for (const row of daily) {
    const day = byDay.get(String(row.day)) || {};
    day[String(row.source)] = n(row.visits);
    byDay.set(String(row.day), day);
  }

  return {
    range,
    totals: {
      visits: n(total?.visits),
      visitors: n(total?.visitors),
      newVisitors: n(total?.newVisitors),
      returningVisitors: Math.max(0, n(total?.visitors) - n(total?.newVisitors)),
      pageviews: n(total?.pageviews),
      productVisits: n(total?.productVisits),
      orders: n(total?.orders),
    },
    previous: { visits: n(prev?.visits), visitors: n(prev?.visitors) },
    sources: sources.map((r) => ({ source: String(r.source), visits: n(r.visits), visitors: n(r.visitors), paidVisits: n(r.paidVisits), productVisits: n(r.productVisits), orders: n(r.orders) })),
    aiEngines: aiEngines.map((r) => ({ name: String(r.name || "AI"), visits: n(r.visits), orders: n(r.orders) })),
    referrers: referrers.map((r) => ({ name: String(r.name), source: String(r.source), visits: n(r.visits) })),
    daily: Array.from(byDay.entries()).sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, bySource]) => ({ day, bySource, total: Object.values(bySource).reduce((sum, v) => sum + v, 0) })),
    landings: landings.map((r) => ({ path: String(r.path), visits: n(r.visits) })),
    devices: devices.map((r) => ({ device: String(r.device || "desktop"), visits: n(r.visits) })),
    countries: countries.map((r) => ({ country: String(r.country), visits: n(r.visits) })),
    recent: recent.map((r) => ({
      at: new Date(r.createdAt).toISOString(), source: String(r.source), detail: String(r.sourceDetail || ""), paid: !!r.paid,
      landing: String(r.landingPath), device: String(r.device || ""), country: String(r.country || ""), pageviews: n(r.pageviews), isNew: !!r.isNew, ordered: !!r.ordered,
    })),
  };
}
