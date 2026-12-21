import "dotenv/config";
import { pool } from "./db";
import { sendTestEmail } from "./mail";

// Sends one test email with the mailbox settings in .env:
//
//   npm run mail-test

sendTestEmail()
  .then((to) => console.log(`[mail] Test email sent to ${to}. Check the inbox (and Spam the first time).`))
  .catch((err) => {
    const msg = String(err?.message || err);
    console.error("[mail] The test email was NOT sent.");
    if (/Invalid login|Username and Password not accepted|535/i.test(msg)) {
      console.error("[mail] Gmail refused the sign-in. SMTP_PASS must be a 16-letter APP PASSWORD (Google Account > Security > 2-Step Verification > App passwords), not the normal Gmail password.");
    } else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|timeout/i.test(msg)) {
      console.error("[mail] The server could not reach the mail service. Check SMTP_HOST / SMTP_PORT, or ask the VPS provider whether outgoing mail ports (465/587) are open.");
    }
    console.error(`[mail] Reason: ${msg}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
