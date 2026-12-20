import fs from "fs/promises";
import sharp from "sharp";
import { SHADE_FAMILIES, type BulkData } from "@shared/types";
import { uploadPath } from "./uploads";

/**
 * Gemini fills a product listing from its photos (bulk upload). The key is
 * GEMINI_API_KEY in the server's .env; the model can be changed with GEMINI_MODEL.
 */

const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";
export const aiKey = () => (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();

/** Thrown when the account cannot pay or the key is wrong: the whole run stops, nothing more is sent. */
export class AiStop extends Error {}

function stopReason(status: number, body: string): string | null {
  if (status === 402 || /prepayment credits|credits are depleted|billing (?:is )?(?:not enabled|disabled|account)|enable billing/i.test(body))
    return "Your Gemini balance is empty. Top it up in Google AI Studio, then press Fill with AI again. Nothing more was sent.";
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|permission denied/i.test(body))
    return "The Gemini key was refused. Check GEMINI_API_KEY in the server .env. Nothing more was sent.";
  if (status === 429 && /quota|exhausted|limit/i.test(body))
    return "Gemini says the usage limit is reached for now. Try again later. Nothing more was sent.";
  return null;
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");

/** categories as "Lips" or "Lips > Lipstick" for a subcategory */
export async function fillFromPhotos(images: string[], brands: string[], categories: string[]): Promise<Partial<BulkData> & { categoryNames?: string[] }> {
  const key = aiKey();
  if (!key) throw new AiStop("No AI key on the server yet (GEMINI_API_KEY).");

  const parts: any[] = [];
  for (const url of images.slice(0, 4)) {
    const file = uploadPath(url);
    if (!file) continue;
    const jpeg = await sharp(await fs.readFile(file)).resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 86 }).toBuffer();
    parts.push({ inline_data: { mime_type: "image/jpeg", data: jpeg.toString("base64") } });
  }
  if (!parts.length) throw new Error("The photos of this product could not be read.");

  const prompt = `You write product listings for Sima Beauty, an online shop in Palestine that sells 100% original makeup, skincare, hair care and fragrance from the brands sold at Sephora.
The ${parts.length} photo(s) show ONE product (its packaging and/or the product itself). Identify exactly which product it is, then write its listing in English.
Use only what you can see in the photos or know for certain about this exact product. Never invent a shade, a claim or an ingredient.

Return only JSON with these keys:
{
 "name": "the product's own name as the brand writes it, WITHOUT the brand name; add the size if it is printed (e.g. \\"Soft Pinch Liquid Blush\\" or \\"Lip Sleeping Mask 20 g\\")",
 "brand": "one of these exactly: ${brands.join(" | ")}. If the brand on the pack is not in that list, write it as printed. Empty if you cannot tell.",
 "categories": ["every category or subcategory from this list that fits, written exactly as listed (a subcategory as 'Category > Subcategory'): ${categories.join(" | ")}. Usually one or two; never invent new ones."],
 "finish": "one or two words such as Matte, Satin, Glossy, Shimmer, Dewy, Natural, Radiant; empty if it does not apply",
 "description": "2 or 3 short, warm sentences that make a young woman want it: what it is, the effect, why it is loved. No medical claims.",
 "howToUse": "1 or 2 short sentences; empty if not useful",
 "ingredients": "only if a full ingredient list is clearly readable in a photo, copied exactly; otherwise empty",
 "shades": [{"name": "shade name exactly as printed on this product", "hex": "#RRGGBB colour of the product itself (not the box)", "family": "one of ${SHADE_FAMILIES.join(", ")} or empty"}],
 "isLimited": true only if the pack or the product clearly says limited edition, holiday, or a seasonal collection; otherwise false,
 "isSet": true if this is one box or pack holding several separate pieces (a set, kit, duo, trio, gift set, vault); otherwise false,
 "setItems": ["for a set, every piece inside, as printed on the box, with its size and shade if shown, e.g. \"Pillow Talk Lip Cheat lip liner 0.8 g\""; [] if it is not a set]
}
"shades" lists only the shades shown in the photos, one entry each; use [] for products that do not come in shades (brushes, skincare, hair, perfume).`;

  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...parts] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error("Gemini did not answer in time. Try this one again.");
  }
  const body = await res.text();
  if (!res.ok) {
    const stop = stopReason(res.status, body);
    if (stop) throw new AiStop(stop);
    throw new Error(`Gemini error ${res.status}. Try this one again.`);
  }
  let data: any;
  try {
    const json = JSON.parse(body);
    const text = (json?.candidates?.[0]?.content?.parts || []).filter((p: any) => typeof p?.text === "string" && !p.thought).map((p: any) => p.text).join("");
    data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("The AI answer could not be read. Try this one again.");
  }

  const families = SHADE_FAMILIES as readonly string[];
  const shades = (Array.isArray(data.shades) ? data.shades : []).slice(0, 40).map((s: any) => ({
    name: clean(s?.name, 60),
    hex: /^#[0-9a-f]{6}$/i.test(String(s?.hex || "")) ? String(s.hex).toUpperCase() : "",
    family: families.includes(String(s?.family || "")) ? String(s.family) : "",
    stock: 5,
  })).filter((s: { name: string }) => s.name);

  return {
    name: clean(data.name, 140),
    brand: clean(data.brand, 60),
    categoryNames: (Array.isArray(data.categories) ? data.categories : [data.category]).map((c: unknown) => clean(c, 120)).filter(Boolean).slice(0, 6),
    finish: clean(data.finish, 40),
    description: clean(data.description, 4000),
    howToUse: clean(data.howToUse, 4000),
    ingredients: clean(data.ingredients, 6000),
    shades,
    isLimited: data.isLimited === true,
    isSet: data.isSet === true,
    setItems: data.isSet === true && Array.isArray(data.setItems) ? data.setItems.map((x: unknown) => clean(x, 160)).filter(Boolean).slice(0, 30) : [],
  };
}

/** For a set already on the store: list what is inside its box from its photos. */
export async function setItemsFromPhotos(images: string[]): Promise<string[]> {
  const key = aiKey();
  if (!key) throw new AiStop("No AI key on the server yet (GEMINI_API_KEY).");
  const parts: any[] = [];
  for (const url of images.slice(0, 4)) {
    const file = uploadPath(url);
    if (!file) continue;
    const jpeg = await sharp(await fs.readFile(file)).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 86 }).toBuffer();
    parts.push({ inline_data: { mime_type: "image/jpeg", data: jpeg.toString("base64") } });
  }
  if (!parts.length) throw new Error("This product has no photos to read.");
  const prompt = `The photo(s) show ONE beauty set or kit (a box with several pieces). List every piece inside, as printed on the box, with its size and shade if shown. Never invent a piece. Return only JSON: {"items": ["...", "..."]}`;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...parts] }], generationConfig: { temperature: 0.1, responseMimeType: "application/json" } }),
    signal: AbortSignal.timeout(90_000),
  }).catch(() => null);
  if (!res) throw new Error("Gemini did not answer in time. Try this one again.");
  const body = await res.text();
  if (!res.ok) throw new AiStop(stopReason(res.status, body) || `Gemini error ${res.status}. Try this one again.`);
  try {
    const json = JSON.parse(body);
    const text = (json?.candidates?.[0]?.content?.parts || []).filter((p: any) => typeof p?.text === "string" && !p.thought).map((p: any) => p.text).join("");
    const data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    return (Array.isArray(data.items) ? data.items : []).map((x: unknown) => clean(x, 160)).filter(Boolean).slice(0, 30);
  } catch {
    throw new Error("The AI answer could not be read. Try this one again.");
  }
}
