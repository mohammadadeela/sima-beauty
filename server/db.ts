import "dotenv/config";
import pg from "pg";

// Postgres returns NUMERIC and BIGINT as strings; the app works in plain numbers.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
}

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

const toCamel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/** Turn snake_case column names into camelCase (also inside json_agg results). */
export function camel<T = any>(value: any): T {
  if (Array.isArray(value)) return value.map(camel) as any;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: any = {};
    for (const k of Object.keys(value)) out[toCamel(k)] = camel(value[k]);
    return out;
  }
  return value;
}

type Runner = { query: (text: string, params?: any[]) => Promise<pg.QueryResult<any>> };

/** Run a query and get camelCased rows back. */
export async function q<T = any>(text: string, params: any[] = [], runner: Runner = pool): Promise<T[]> {
  const res = await runner.query(text, params);
  return camel<T[]>(res.rows);
}

export async function one<T = any>(text: string, params: any[] = [], runner: Runner = pool): Promise<T | null> {
  const rows = await q<T>(text, params, runner);
  return rows[0] ?? null;
}

/** Run several statements as one all-or-nothing transaction. */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// The whole database, created automatically on first start. Every statement
// is safe to re-run, so deploying a new version never needs a manual step.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  image TEXT,
  color TEXT NOT NULL DEFAULT '#FFD0E2',
  art TEXT NOT NULL DEFAULT 'lipstick',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS brands (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo TEXT,
  description TEXT NOT NULL DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  brand_id INT REFERENCES brands(id) ON DELETE SET NULL,
  category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  how_to_use TEXT NOT NULL DEFAULT '',
  ingredients TEXT NOT NULL DEFAULT '',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  sale_price NUMERIC(10,2),
  images JSONB NOT NULL DEFAULT '[]',
  art TEXT NOT NULL DEFAULT 'lipstick',
  finish TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_new BOOLEAN NOT NULL DEFAULT FALSE,
  is_deal BOOLEAN NOT NULL DEFAULT FALSE,
  sold_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS products_brand_idx ON products(brand_id);

CREATE TABLE IF NOT EXISTS shades (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  hex TEXT NOT NULL DEFAULT '',
  family TEXT NOT NULL DEFAULT '',
  stock INT NOT NULL DEFAULT 0,
  image TEXT,
  sort_order INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS shades_product_idx ON shades(product_id);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  zone_name TEXT NOT NULL DEFAULT '',
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  bundle_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
  code_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
  discount_code TEXT NOT NULL DEFAULT '',
  shipping NUMERIC(10,2) NOT NULL DEFAULT 0,
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  gift TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders(created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  shade_id INT REFERENCES shades(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  brand_name TEXT NOT NULL DEFAULT '',
  shade_name TEXT NOT NULL DEFAULT '',
  shade_hex TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  art TEXT NOT NULL DEFAULT 'lipstick',
  price NUMERIC(10,2) NOT NULL,
  qty INT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

CREATE TABLE IF NOT EXISTS discount_codes (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'percent',
  value NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_uses INT,
  used_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  rating INT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscribers (
  id SERIAL PRIMARY KEY,
  contact TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

-- Added after launch: limited edition products and product videos.
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_limited BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS videos JSONB NOT NULL DEFAULT '[]';

-- Subcategories (a category with a parent) and products in several categories.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id INT REFERENCES categories(id) ON DELETE CASCADE;
CREATE TABLE IF NOT EXISTS product_categories (
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);
CREATE INDEX IF NOT EXISTS product_categories_cat_idx ON product_categories(category_id);
-- every product keeps the category it had before
INSERT INTO product_categories (product_id, category_id)
  SELECT id, category_id FROM products WHERE category_id IS NOT NULL ON CONFLICT DO NOTHING;

-- Value sets: a product that is a box of several pieces (a brand's set or kit).
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_set BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS set_items JSONB NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN IF NOT EXISTS set_value NUMERIC(10,2);

-- Saving bundles: several products (each in one shade) sold together at one price.
CREATE TABLE IF NOT EXISTS bundles (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image TEXT,
  price NUMERIC(10,2) NOT NULL,
  tag TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  sold_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bundle_items (
  id SERIAL PRIMARY KEY,
  bundle_id INT NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
  shade_id INT NOT NULL REFERENCES shades(id) ON DELETE CASCADE,
  qty INT NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS bundle_items_bundle_idx ON bundle_items(bundle_id);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS bundle_name TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_discount NUMERIC(10,2) NOT NULL DEFAULT 0;
-- when a product last changed, so search engines know what to read again
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Bulk upload: photos waiting to become products. Kept on the server, so leaving
-- the page (or the phone browser) never loses an upload or a paid AI answer.
CREATE TABLE IF NOT EXISTS bulk_items (
  id SERIAL PRIMARY KEY,
  images JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new',
  data JSONB NOT NULL DEFAULT '{}',
  error TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Visitors page: one row is one visit by a real shopper and where it came from.
-- No IP address and no name; visitor_id is a random value made in the browser.
CREATE TABLE IF NOT EXISTS site_visits (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_detail TEXT NOT NULL DEFAULT '',
  paid BOOLEAN NOT NULL DEFAULT FALSE,
  referrer_host TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  landing_path TEXT NOT NULL DEFAULT '/',
  device TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  is_new BOOLEAN NOT NULL DEFAULT TRUE,
  pageviews INT NOT NULL DEFAULT 1,
  viewed_product BOOLEAN NOT NULL DEFAULT FALSE,
  ordered BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_visits_created_idx ON site_visits(created_at);
CREATE INDEX IF NOT EXISTS site_visits_visitor_idx ON site_visits(visitor_id, last_seen_at);
-- who it was, when the shop knows: the signed-in customer, and the order the visit ended with
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS order_number TEXT;
`;

export async function migrate() {
  await pool.query(SCHEMA);
}
