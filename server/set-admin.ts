import "dotenv/config";
import { migrate, pool, tx } from "./db";
import { hashPassword } from "./auth";

// Makes ADMIN_EMAIL (from .env) the store's admin and removes every other admin account.
//
//   npm run set-admin -- --yes
//
// The password comes from ADMIN_PASSWORD in .env (8+ characters). If the email
// already has an account it is promoted and given this password. Orders and
// reviews made by a removed admin stay; they just lose the link to the account.
// Everyone who was signed in as a removed admin is signed out.

async function main() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("ADMIN_EMAIL in .env is not a valid email.");
  if (password.length < 8) throw new Error("ADMIN_PASSWORD in .env must be at least 8 characters.");
  if (!process.argv.includes("--yes")) {
    console.log(`This makes ${email} the admin and deletes every other admin account. Run again with --yes to go ahead.`);
    process.exit(1);
  }
  await migrate();
  const hash = await hashPassword(password);
  const removed = await tx(async (c) => {
    const { rows } = await c.query<{ id: number }>(
      `INSERT INTO users (name, email, password_hash, role) VALUES ('Sima Beauty', $1, $2, 'admin')
       ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash, is_blocked = FALSE
       RETURNING id`,
      [email, hash],
    );
    const keep = rows[0].id;
    const old = await c.query<{ id: number; email: string }>("DELETE FROM users WHERE role = 'admin' AND id <> $1 RETURNING id, email", [keep]);
    // Sign out the removed admins, and any old session of the new one.
    const ids = [keep, ...old.rows.map((r) => r.id)].map(String);
    const hasSessions = await c.query("SELECT to_regclass('public.session') AS t");
    if (hasSessions.rows[0]?.t) await c.query("DELETE FROM session WHERE sess->>'userId' = ANY($1::text[])", [ids]);
    return old.rows.map((r) => r.email);
  });
  console.log(`[admin] ${email} is now the admin.`);
  console.log(removed.length ? `[admin] Removed old admin account(s): ${removed.join(", ")}` : "[admin] There was no other admin account to remove.");
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error("[admin] Failed:", err?.message || err);
    await pool.end().catch(() => {});
    process.exit(1);
  });
