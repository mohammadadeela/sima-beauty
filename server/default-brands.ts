import { pool } from "./db";
import { slugify } from "./catalog";

/**
 * The brands Sima Beauty carries, A to Z. They are added to the store once, at
 * start-up, so they are ready to pick when products are uploaded. A brand that
 * is already there (same name, any letter case, or same address) is left as it
 * is. A marker then stops this from running again, so a brand the admin edits,
 * hides or deletes later stays that way.
 *
 * To add more brands later: add them here and change BRANDS_VERSION. Only the
 * names that are not in the store yet are added.
 */
export const DEFAULT_BRANDS = [
  "Anastasia Beverly Hills",
  "Beauty of Joseon",
  "Benefit Cosmetics",
  "Charlotte Tilbury",
  "DIOR",
  "Fenty Beauty",
  "HUDA BEAUTY",
  "K18",
  "Kaja",
  "KAYALI",
  "Kérastase",
  "Kosas",
  "L'Occitane",
  "Lancôme",
  "LANEIGE",
  "MAC Cosmetics",
  "MAKE UP FOR EVER",
  "MAKEUP BY MARIO",
  "Natasha Denona",
  "ONE/SIZE",
  "PATRICK TA",
  "Rare Beauty",
  "Rhode",
  "Saie",
  "SEPHORA COLLECTION",
  "Sol de Janeiro",
  "tarte",
  "The Ordinary",
  "Too Faced",
  "Victoria's Secret",
  "Yves Saint Laurent",
];

const BRANDS_MARK = "_defaultBrands";
const BRANDS_VERSION = "v2"; // v2: Victoria's Secret

export async function applyDefaultBrands(): Promise<void> {
  const done = await pool.query("SELECT value FROM settings WHERE key = $1", [BRANDS_MARK]);
  if (done.rows[0]?.value === BRANDS_VERSION) return;

  const { rows } = await pool.query<{ name: string; slug: string; sort_order: number }>("SELECT name, slug, sort_order FROM brands");
  const names = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  const slugs = new Set(rows.map((r) => r.slug));
  const orderOf = new Map(rows.map((r) => [r.slug, Number(r.sort_order)]));
  const top = await pool.query<{ max: number }>("SELECT COALESCE(MAX(sort_order), -1)::int AS max FROM brands");
  let order = Number(top.rows[0].max) + 1;

  for (const [i, name] of DEFAULT_BRANDS.entries()) {
    const slug = slugify(name);
    if (names.has(name.toLowerCase()) || slugs.has(slug)) continue;
    // A brand added later takes the place of the one before it in A to Z (same
    // number, then sorted by name), so the list stays in order.
    const before = DEFAULT_BRANDS.slice(0, i).reverse().map((n) => orderOf.get(slugify(n))).find((n) => n != null);
    const sortOrder = rows.length && before != null ? before : order++;
    await pool.query(
      "INSERT INTO brands (name, slug, sort_order) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING",
      [name, slug, sortOrder],
    );
  }

  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [BRANDS_MARK, JSON.stringify(BRANDS_VERSION)],
  );
}
