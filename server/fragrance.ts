import { pool } from "./db";
import { slugify } from "./catalog";

const MARK = "_fragranceCategory";
const VERSION = "v1";

/**
 * Adds a Fragrance category (with Perfume and Body mist under it) once, unless
 * the shop already has a category for perfume. The owner can rename, hide or
 * delete it afterwards and it will not come back.
 */
export async function applyFragranceCategory(): Promise<void> {
  const done = await pool.query("SELECT value FROM settings WHERE key = $1", [MARK]);
  if (done.rows[0]?.value === VERSION) return;

  const has = await pool.query(
    `SELECT 1 FROM categories
      WHERE parent_id IS NULL AND (name ~* '(fragran|perfum|parfum|cologne|عطر|عطور|ريحة)' OR slug ~* '(fragran|perfum)') LIMIT 1`,
  );
  if (!has.rowCount) {
    const top = await pool.query<{ max: number }>("SELECT COALESCE(MAX(sort_order), -1)::int AS max FROM categories WHERE parent_id IS NULL");
    const slug = await free(slugify("Fragrance"));
    const { rows } = await pool.query<{ id: number }>(
      "INSERT INTO categories (name, slug, color, art, sort_order) VALUES ($1, $2, $3, 'perfume', $4) RETURNING id",
      ["Fragrance", slug, "#F6D4E3", Number(top.rows[0].max) + 1],
    );
    for (const [i, name] of ["Perfume", "Body mist"].entries()) {
      await pool.query(
        "INSERT INTO categories (name, slug, color, art, sort_order, parent_id) VALUES ($1, $2, $3, 'perfume', $4, $5)",
        [name, await free(slugify(name)), "#F6D4E3", i, rows[0].id],
      );
    }
  }

  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [MARK, JSON.stringify(VERSION)],
  );
}

/** A category slug nobody uses yet. */
async function free(base: string): Promise<string> {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const { rowCount } = await pool.query("SELECT 1 FROM categories WHERE slug = $1", [slug]);
    if (!rowCount) return slug;
  }
}
