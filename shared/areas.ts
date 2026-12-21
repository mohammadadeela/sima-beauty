import type { Settings, Zone } from "./types";
import { deliveryOfferOn, deliverySaving, offerPrice } from "./delivery";

// ── Delivery area pages ────────────────────────────────────────────────────────
// One page per city the shop delivers to, in English (/makeup/ramallah) and in
// Arabic (/ar/makeup/ramallah). They answer the question people type into Google
// or ask an AI assistant: "where can I buy original makeup in Ramallah?".
// The words here are used twice: the server writes them into the page for search
// engines and AI crawlers, and the browser shows the very same words to shoppers.
// Prices and delivery times always come from the admin's delivery settings.

export type Lang = "en" | "ar";
export type AreaZone = "westBank" | "jerusalem" | "interior";
export interface Area { slug: string; name: string; ar: string; zone: AreaZone | null; near?: string; nearAr?: string }

/** The country page: lists every area and city. */
export const HUB: Area = { slug: "palestine", name: "Palestine", ar: "فلسطين", zone: null };

export const AREAS: Area[] = [
  { slug: "ramallah", name: "Ramallah", ar: "رام الله", zone: "westBank", near: "Al-Bireh, Beitunia, Birzeit", nearAr: "البيرة، بيتونيا، بيرزيت" },
  { slug: "al-bireh", name: "Al-Bireh", ar: "البيرة", zone: "westBank", near: "Ramallah, Beitin, Kafr Aqab", nearAr: "رام الله، بيتين، كفر عقب" },
  { slug: "nablus", name: "Nablus", ar: "نابلس", zone: "westBank", near: "Huwara, Beita, Asira", nearAr: "حوارة، بيتا، عصيرة" },
  { slug: "hebron", name: "Hebron", ar: "الخليل", zone: "westBank", near: "Halhul, Dura, Yatta", nearAr: "حلحول، دورا، يطا" },
  { slug: "bethlehem", name: "Bethlehem", ar: "بيت لحم", zone: "westBank", near: "Beit Jala, Beit Sahour", nearAr: "بيت جالا، بيت ساحور" },
  { slug: "jenin", name: "Jenin", ar: "جنين", zone: "westBank", near: "Qabatiya, Ya'bad, Arraba", nearAr: "قباطية، يعبد، عرابة" },
  { slug: "tulkarm", name: "Tulkarm", ar: "طولكرم", zone: "westBank", near: "Anabta, Attil, Bal'a", nearAr: "عنبتا، عتيل، بلعا" },
  { slug: "qalqilya", name: "Qalqilya", ar: "قلقيلية", zone: "westBank", near: "Azzun, Habla", nearAr: "عزون، حبلة" },
  { slug: "jericho", name: "Jericho", ar: "أريحا", zone: "westBank" },
  { slug: "salfit", name: "Salfit", ar: "سلفيت", zone: "westBank" },
  { slug: "tubas", name: "Tubas", ar: "طوباس", zone: "westBank" },
  { slug: "jerusalem", name: "Jerusalem", ar: "القدس", zone: "jerusalem", near: "Beit Hanina, Shuafat, Silwan", nearAr: "بيت حنينا، شعفاط، سلوان" },
  { slug: "nazareth", name: "Nazareth", ar: "الناصرة", zone: "interior" },
  { slug: "haifa", name: "Haifa", ar: "حيفا", zone: "interior" },
  { slug: "umm-al-fahm", name: "Umm al-Fahm", ar: "أم الفحم", zone: "interior" },
  { slug: "acre", name: "Acre", ar: "عكا", zone: "interior" },
  { slug: "jaffa", name: "Jaffa", ar: "يافا", zone: "interior" },
];

export const ZONE_LABEL: Record<AreaZone, { en: string; ar: string }> = {
  westBank: { en: "West Bank", ar: "الضفة الغربية" },
  jerusalem: { en: "Jerusalem", ar: "القدس" },
  interior: { en: "The Interior", ar: "الداخل" },
};

export const areaPath = (a: Area, lang: Lang = "en") => `${lang === "ar" ? "/ar" : ""}/makeup/${a.slug}`;
export function findArea(slug: string): Area | undefined {
  const s = slug.toLowerCase();
  return s === HUB.slug ? HUB : AREAS.find((a) => a.slug === s);
}
/** "/makeup/ramallah" or "/ar/makeup/ramallah" → the area and its language. */
export function matchAreaPath(path: string): { area: Area | undefined; lang: Lang } | null {
  const m = /^(\/ar)?\/makeup\/([^/]+)\/?$/i.exec(path);
  if (!m) return null;
  let slug = m[2];
  try { slug = decodeURIComponent(slug); } catch { /* keep as typed */ }
  return { area: findArea(slug), lang: m[1] ? "ar" : "en" };
}

/** The admin's delivery zone behind one of our three areas (by id first, then by name). */
export function zoneFor(s: Pick<Settings, "zones">, zone: AreaZone): Zone | undefined {
  const byName: Record<AreaZone, RegExp> = { westBank: /west\s*bank|الضفة/i, jerusalem: /jerusalem|القدس/i, interior: /interior|inside|48|الداخل/i };
  return s.zones.find((z) => z.id === zone) || s.zones.find((z) => byName[zone].test(`${z.id} ${z.name}`));
}

/** "Within 24 hours" → "خلال 24 ساعة"; "1–3 days" → "خلال 1–3 أيام". Anything else stays as the admin typed it. */
export function etaText(eta: string, lang: Lang): string {
  if (lang === "en" || !eta) return eta;
  const hours = /(\d+)\s*hours?/i.exec(eta);
  if (hours) return `خلال ${hours[1]} ساعة`;
  const range = /(\d+)\s*[–-]\s*(\d+)\s*days?/i.exec(eta);
  if (range) return `خلال ${range[1]}–${range[2]} أيام`;
  const days = /(\d+)\s*days?/i.exec(eta);
  if (days) return Number(days[1]) === 1 ? "خلال يوم واحد" : Number(days[1]) === 2 ? "خلال يومين" : `خلال ${days[1]} أيام`;
  return eta;
}
/** Starts a sentence part: "Within 24 hours" → "within 24 hours", "1–3 days" → "in 1–3 days". */
const etaInline = (eta: string) => (/^\d/.test(eta) ? `in ${eta}` : eta.charAt(0).toLowerCase() + eta.slice(1));

const amount = (n: number, cur: string) => `${cur}${Number(n).toFixed(2).replace(/\.00$/, "")}`;

export interface AreaFaq { q: string; a: string }
export interface AreaZoneFact { zone: AreaZone; label: string; price: string; eta: string; offer: string }
export interface AreaCopy {
  lang: Lang; dir: "ltr" | "rtl";
  title: string; description: string;
  eyebrow: string; h1: string; sub: string; cta: string;
  chips: string[];
  /** delivery price, time and offer for each area (one entry on a city page, three on the country page) */
  zones: AreaZoneFact[];
  productsTitle: string; allProducts: string;
  stepsTitle: string; steps: { title: string; text: string }[];
  faqTitle: string; faqs: AreaFaq[];
  citiesTitle: string; otherLang: string;
  breadcrumb: string;
}

/** Every word on an area page, built from the live delivery settings. */
export function areaCopy(area: Area, s: Pick<Settings, "storeName" | "currency" | "zones" | "freeShippingOn" | "freeShippingOver">, lang: Lang): AreaCopy {
  const ar = lang === "ar";
  const cur = s.currency;
  const store = s.storeName;
  const place = ar ? area.ar : area.name;
  const hub = area.zone === null;
  const offerOn = deliveryOfferOn(s);

  const fact = (zone: AreaZone): AreaZoneFact | null => {
    const z = zoneFor(s, zone);
    if (!z) return null;
    const saving = offerOn ? deliverySaving(z) : 0;
    const over = amount(s.freeShippingOver, cur);
    const offer = saving <= 0 ? ""
      : offerPrice(z) === 0 ? (ar ? `توصيل مجاني للطلبات فوق ${over}` : `Free delivery on orders over ${over}`)
      : (ar ? `خصم ${amount(saving, cur)} على التوصيل للطلبات فوق ${over}` : `${amount(saving, cur)} off delivery on orders over ${over}`);
    return { zone, label: ZONE_LABEL[zone][lang], price: amount(z.price, cur), eta: etaText(z.eta, lang), offer };
  };
  const zones = (hub ? (["westBank", "jerusalem", "interior"] as AreaZone[]) : [area.zone as AreaZone]).map(fact).filter(Boolean) as AreaZoneFact[];
  const z = zones[0];
  const near = ar ? area.nearAr : area.near;

  if (ar) {
    const storeAr = /sima/i.test(store) ? "سيما بيوتي" : store;
    const where = hub ? "في فلسطين" : `في ${place}`;
    const chips = hub
      ? ["توصيل لكل المدن والقرى", "الدفع عند الاستلام", "أصلي 100%"]
      : [z?.eta && `التوصيل ${z.eta}`, z && `التوصيل ${z.price}`, "الدفع عند الاستلام", "أصلي 100%"].filter(Boolean) as string[];
    const faqs: AreaFaq[] = hub
      ? [
          { q: "من وين أشتري مكياج أصلي في فلسطين؟", a: `${storeAr} متجر إلكتروني للمكياج الأصلي في فلسطين. تطلبين من الموقع ويوصلك الطلب لباب البيت، والدفع نقداً عند الاستلام.` },
          { q: "لأي مناطق بتوصلوا؟", a: `نوصل لكل مدن وقرى الضفة الغربية، والقدس، والداخل. ${zones.map((f) => `${f.label}: ${f.price}، ${f.eta}`).join(". ")}.` },
        ]
      : [
          { q: `بتوصلوا مكياج على ${place}؟`, a: `نعم. ${storeAr} يوصل إلى ${place}${near ? ` والمناطق القريبة مثل ${near}` : ""}${z ? ` ${z.eta}. سعر التوصيل ${z.price}` : ""}، والدفع نقداً عند الاستلام.` },
          { q: `من وين أشتري مكياج أصلي ${where}؟`, a: `من ${storeAr}: متجر إلكتروني للمكياج الأصلي يوصل إلى ${place}. تختارين المنتج واللون من الموقع ويوصلك لباب البيت.` },
        ];
    faqs.push(
      { q: "هل المنتجات أصلية؟", a: "نعم، كل منتجاتنا أصلية 100%." },
      { q: "كيف أدفع؟", a: "الدفع نقداً عند استلام الطلب. لا حاجة لبطاقة." },
    );
    const offers = zones.filter((f) => f.offer);
    if (offers.length) faqs.push({ q: hub ? "هل في توصيل مجاني؟" : `هل في توصيل مجاني إلى ${place}؟`, a: hub ? `${offers.map((f) => `${f.label}: ${f.offer}`).join(". ")}.` : `${offers[0].offer}.` });
    return {
      lang, dir: "rtl",
      title: hub ? `مكياج أصلي في فلسطين | توصيل لكل المدن | ${storeAr}` : `مكياج أصلي في ${place} | توصيل ${z?.eta || "لباب البيت"} | ${storeAr}`,
      description: hub
        ? `${storeAr}: متجر مكياج أصلي 100% في فلسطين. أحمر شفاه، ماسكارا، كريم أساس، عناية بالبشرة وعطور من ماركات عالمية. توصيل لرام الله، نابلس، الخليل، القدس والداخل، والدفع عند الاستلام.`
        : `اطلبي مكياج أصلي 100% في ${place} من ${storeAr}: أحمر شفاه، ماسكارا، كريم أساس وعطور من ماركات عالمية.${z ? ` التوصيل ${z.eta} بسعر ${z.price}،` : ""} والدفع عند الاستلام.`,
      eyebrow: hub ? "متجر مكياج أونلاين" : `نوصل إلى ${place}`,
      h1: hub ? "مكياج أصلي في فلسطين، لباب بيتك." : `مكياج أصلي في ${place}، لباب بيتك.`,
      sub: "ماركات عالمية أصلية 100%، والدفع عند الاستلام.",
      cta: "تسوّقي الآن",
      chips, zones,
      productsTitle: hub ? "الأكثر طلباً" : `الأكثر طلباً في ${place}`, allProducts: "كل المنتجات",
      stepsTitle: "كيف تطلبين؟",
      steps: [
        { title: "اختاري", text: "المنتج واللون اللي بيناسبك." },
        { title: "اطلبي", text: "بدقيقة، وبدون بطاقة." },
        { title: "استلمي", text: hub ? "لباب البيت وادفعي نقداً." : `${z?.eta ? `${z.eta} ` : ""}وادفعي نقداً.`.trim() },
      ],
      faqTitle: "أسئلة سريعة", faqs,
      citiesTitle: hub ? "نوصل إلى" : "نوصل كمان إلى", otherLang: "English",
      breadcrumb: hub ? "مكياج في فلسطين" : `مكياج في ${place}`,
    };
  }

  const chips = hub
    ? ["Every city and village", "Cash on delivery", "100% original"]
    : [z?.eta, z && `${z.price} delivery`, "Cash on delivery", "100% original"].filter(Boolean) as string[];
  const faqs: AreaFaq[] = hub
    ? [
        { q: "Where can I buy original makeup in Palestine?", a: `${store} is an online makeup store in Palestine. You order on the website, it is delivered to your door, and you pay in cash when it arrives.` },
        { q: "Where do you deliver?", a: `To every city and village in the West Bank, to Jerusalem and to the Interior. ${zones.map((f) => `${f.label}: ${f.price}, ${etaInline(f.eta)}`).join(". ")}.` },
      ]
    : [
        { q: `Do you deliver makeup to ${place}?`, a: `Yes. ${store} delivers to ${place}${near ? ` and nearby places such as ${near}` : ""}${z ? ` ${etaInline(z.eta)}. Delivery costs ${z.price}` : ""}, and you pay in cash when your order arrives.` },
        { q: `Where can I buy original makeup in ${place}?`, a: `At ${store}, an online store for original makeup that delivers to ${place}. Pick your product and shade on the website and it comes to your door.` },
      ];
  faqs.push(
    { q: "Are the products original?", a: "Yes. Every product we sell is 100% original." },
    { q: "How do I pay?", a: "In cash when your order arrives. No card needed." },
  );
  const offers = zones.filter((f) => f.offer);
  if (offers.length) faqs.push({ q: hub ? "Is there free delivery?" : `Is there free delivery to ${place}?`, a: hub ? `${offers.map((f) => `${f.label}: ${f.offer.charAt(0).toLowerCase()}${f.offer.slice(1)}`).join(". ")}.` : `${offers[0].offer}.` });
  return {
    lang, dir: "ltr",
    title: hub ? `Original makeup in Palestine | Delivery to every city | ${store}` : `Original makeup in ${place} | Delivered ${z ? etaInline(z.eta) : "to your door"} | ${store}`,
    description: hub
      ? `${store} is an online makeup store in Palestine: 100% original lipstick, mascara, foundation, skincare and perfume from top brands. Delivery to Ramallah, Nablus, Hebron, Jerusalem and the Interior. Cash on delivery.`
      : `Order 100% original makeup in ${place} from ${store}: lipstick, mascara, foundation and perfume from top brands.${z ? ` Delivered ${etaInline(z.eta)} for ${z.price}.` : ""} Cash on delivery.`,
    eyebrow: hub ? "Online makeup store" : `We deliver to ${place}`,
    h1: hub ? "Original makeup in Palestine, at your door." : `Original makeup in ${place}, at your door.`,
    sub: "The brands you love, 100% original. Pay when it arrives.",
    cta: "Shop now",
    chips, zones,
    productsTitle: hub ? "Most loved" : `Most loved in ${place}`, allProducts: "See everything",
    stepsTitle: "How it works",
    steps: [
      { title: "Pick", text: "Your product and your shade." },
      { title: "Order", text: "In a minute. No card needed." },
      { title: "Receive", text: hub ? "At your door. Pay in cash." : `${z?.eta ? `${z.eta}. ` : ""}Pay in cash.` },
    ],
    faqTitle: "Quick answers", faqs,
    citiesTitle: hub ? "We deliver to" : "We also deliver to", otherLang: "العربية",
    breadcrumb: hub ? "Makeup in Palestine" : `Makeup in ${place}`,
  };
}
