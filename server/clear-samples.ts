import { migrate, pool, tx } from "./db";
import { markSamples } from "./seed";

// Clears the sample data so the store can launch with its own products.
//
//   npm run clear-samples -- --yes
//
// Deletes: every product (with its shades and reviews), every brand, every
// order, every customer account (admins stay), every subscriber and contact
// message. Keeps: the admin accounts, the categories (with their photos),
// the discount codes (usage reset to 0) and all store settings.
// The sample catalogue never comes back afterwards, not even after an update.

const TABLES = ["order_items", "orders", "reviews", "shades", "products", "brands", "users", "subscribers", "messages", "discount_codes", "categories"];

async function counts() {
  const out: Record<string, number> = {};
  for (const t of ["products", "brands", "orders", "users", "reviews", "subscribers", "messages", "categories", "discount_codes"]) {
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
    out[t] = rows[0].n;
  }
  return out;
}

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This deletes all products, brands, orders, customers, reviews, subscribers and messages.");
    console.log("Admins, categories, discount codes and settings stay. Run again with --yes to go ahead.");
    process.exit(1);
  }
  await migrate();
  console.log("[clear] before:", await counts());
  await tx(async (c) => {
    await c.query("DELETE FROM order_items");
    await c.query("DELETE FROM orders");
    await c.query("DELETE FROM reviews");
    await c.query("DELETE FROM products"); // shades go with them
    await c.query("DELETE FROM brands");
    await c.query("DELETE FROM users WHERE role <> 'admin'");
    await c.query("DELETE FROM subscribers");
    await c.query("DELETE FROM messages");
    await c.query("UPDATE discount_codes SET used_count = 0");
    // Start numbering again after what is left, so the first real order is SB-10001.
    for (const t of TABLES) {
      await c.query(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 0) + 1, false)`);
    }
  });
  await markSamples("cleared");
  console.log("[clear] after:", await counts());
  console.log("[clear] Done. The store is empty and ready for your own products.");
}

main()
  .catch((err) => { console.error("[clear] failed:", err.message); process.exitCode = 1; })
  .finally(() => pool.end());
