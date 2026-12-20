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
  "Yves Saint Laurent",
];

const BRANDS_MARK = "_defaultBrands";
const BRANDS_VERSION = "v1";

export async function applyDefaultBrands(): Promise<void> {
  const done = await pool.query("SELECT value FROM settings WHERE key = $1", [BRANDS_MARK]);
  if (done.rows[0]?.value === BRANDS_VERSION) return;

  const { rows } = await pool.query<{ name: string; slug: string }>("SELECT name, slug FROM brands");
  const names = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  const slugs = new Set(rows.map((r) => r.slug));
  const top = await pool.query<{ max: number }>("SELECT COALESCE(MAX(sort_order), -1)::int AS max FROM brands");
  let order = Number(top.rows[0].max) + 1;

  for (const name of DEFAULT_BRANDS) {
    const slug = slugify(name);
    if (names.has(name.toLowerCase()) || slugs.has(slug)) continue;
    await pool.query(
      "INSERT INTO brands (name, slug, sort_order) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING",
      [name, slug, order++],
    );
  }

  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [BRANDS_MARK, JSON.stringify(BRANDS_VERSION)],
  );
}
