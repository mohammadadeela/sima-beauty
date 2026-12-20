import { pool } from "./db";
import { slugify } from "./catalog";

interface DefaultCategory {
  /** remembers that this category was added once, so a deleted one never comes back */
  mark: string;
  /** a main category that already covers it (any language) */
  match: RegExp;
  name: string;
  color: string;
  art: string;
  subs: string[];
}

const DEFAULTS: DefaultCategory[] = [
  { mark: "_fragranceCategory", match: /fragran|perfum|parfum|cologne|عطر|عطور|ريحة/i, name: "Fragrance", color: "#F6D4E3", art: "perfume", subs: ["Perfume", "Body mist"] },
  { mark: "_bodyCareCategory", match: /body ?care|bath|body|العناية بالجسم|جسم|بادي/i, name: "Body care", color: "#FCE3D9", art: "lotion", subs: ["Body lotion", "Body wash", "Body scrub", "Hand cream"] },
];

/**
 * Adds the shop's newer main categories once each (with their subcategories),
 * unless the shop already has one like it. The owner can rename, hide or delete
 * them afterwards and they will not come back.
 */
export async function applyDefaultCategories(): Promise<void> {
  for (const d of DEFAULTS) {
    const done = await pool.query("SELECT value FROM settings WHERE key = $1", [d.mark]);
    if (done.rows[0]?.value === "v1") continue;

    const { rows: mains } = await pool.query<{ name: string; slug: string }>("SELECT name, slug FROM categories WHERE parent_id IS NULL");
    if (!mains.some((c) => d.match.test(c.name) || d.match.test(c.slug.replace(/-/g, " ")))) {
      const top = await pool.query<{ max: number }>("SELECT COALESCE(MAX(sort_order), -1)::int AS max FROM categories WHERE parent_id IS NULL");
      const { rows } = await pool.query<{ id: number }>(
        "INSERT INTO categories (name, slug, color, art, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [d.name, await free(slugify(d.name)), d.color, d.art, Number(top.rows[0].max) + 1],
      );
      for (const [i, name] of d.subs.entries()) {
        await pool.query(
          "INSERT INTO categories (name, slug, color, art, sort_order, parent_id) VALUES ($1, $2, $3, $4, $5, $6)",
          [name, await free(slugify(name)), d.color, d.art, i, rows[0].id],
        );
      }
    }
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ($1, '"v1"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [d.mark],
    );
  }
}

/** A category slug nobody uses yet. */
async function free(base: string): Promise<string> {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const { rowCount } = await pool.query("SELECT 1 FROM categories WHERE slug = $1", [slug]);
    if (!rowCount) return slug;
  }
}
