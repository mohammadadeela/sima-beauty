import nodemailer, { type Transporter } from "nodemailer";
import type { Order } from "@shared/types";
import { getSettings } from "./settings";

/**
 * Order emails for the shop owner. Every new order is sent to the shop's inbox
 * the moment it is placed, so nobody has to keep the admin page open.
 *
 * Set in .env (see .env.example):
 *   SMTP_USER           the mailbox that sends, e.g. the shop's Gmail
 *   SMTP_PASS           its app password (never the normal Gmail password)
 *   ORDER_NOTIFY_EMAIL  where new orders go (default: SMTP_USER); several
 *                       addresses can be separated with commas
 *   SMTP_HOST/SMTP_PORT only for a mailbox that is not Gmail
 *
 * When SMTP_USER or SMTP_PASS is missing the store works as before and simply
 * sends nothing.
 */

const env = (key: string) => (process.env[key] || "").trim();
/** Google shows app passwords in groups of four; the spaces are not part of it. */
const smtpPass = () => env("SMTP_PASS").replace(/\s+/g, "");

export function mailConfigured(): boolean {
  return !!env("SMTP_USER") && !!smtpPass();
}
export function notifyAddress(): string {
  return env("ORDER_NOTIFY_EMAIL") || env("SMTP_USER");
}

let transporter: Transporter | null = null;
function transport(): Transporter {
  if (transporter) return transporter;
  const port = Number(env("SMTP_PORT") || 465);
  transporter = nodemailer.createTransport({
    host: env("SMTP_HOST") || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: env("SMTP_USER"), pass: smtpPass() },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return transporter;
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const siteUrl = () => env("SITE_URL").replace(/\/$/, "");
const money = (currency: string, n: number) => `${currency}${Number(n).toFixed(2).replace(/\.00$/, "")}`;

const PINK = "#E8457F";
const INK = "#2B1820";
const SOFT = "#FFF3F7";
const LINE = "#F6D5E1";
const MUTED = "#8A6B77";

/** The email the shop receives for a new order. Tables and inline styles only, so it looks right in Gmail on a phone. */
export function orderEmail(order: Order, currency: string, storeName: string): { subject: string; html: string; text: string } {
  const site = siteUrl();
  const abs = (url: string) => (!url ? "" : /^https?:/i.test(url) ? url : site + url);
  const pieces = order.items.reduce((n, i) => n + i.qty, 0);
  const adminLink = `${site}/admin/orders?open=${order.id}`;
  const phoneLink = order.phone.replace(/[^\d+]/g, "");

  const item = (i: Order["items"][number]) => {
    const img = abs(i.image);
    const thumb = img
      ? `<img src="${esc(img)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border-radius:14px;object-fit:cover;background:${SOFT}" />`
      : `<div style="width:56px;height:56px;border-radius:14px;background:${i.shadeHex ? esc(i.shadeHex) : SOFT}"></div>`;
    const details = [
      i.brandName,
      i.shadeName && `Shade: ${i.shadeName}`,
      i.bundleName && `Set: ${i.bundleName}`,
    ].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");
    return `<tr>
      <td style="padding:10px 0;border-bottom:1px solid ${LINE};width:56px" valign="top">${thumb}</td>
      <td style="padding:10px 12px;border-bottom:1px solid ${LINE}" valign="top">
        <div style="font-size:15px;font-weight:700;color:${INK};line-height:1.35">${esc(i.name)}</div>
        ${details ? `<div style="font-size:13px;color:${MUTED};padding-top:3px">${details}</div>` : ""}
      </td>
      <td style="padding:10px 0;border-bottom:1px solid ${LINE};white-space:nowrap;text-align:right" valign="top">
        <div style="font-size:15px;font-weight:700;color:${INK}">${money(currency, i.price * i.qty)}</div>
        <div style="font-size:13px;color:${MUTED};padding-top:3px">${i.qty} × ${money(currency, i.price)}</div>
      </td>
    </tr>`;
  };

  const sum = (label: string, value: string, strong = false) => `<tr>
      <td style="padding:${strong ? "12px 0 0" : "4px 0"};font-size:${strong ? 17 : 14}px;color:${strong ? INK : MUTED};font-weight:${strong ? 800 : 400}">${label}</td>
      <td style="padding:${strong ? "12px 0 0" : "4px 0"};font-size:${strong ? 20 : 14}px;color:${strong ? PINK : INK};font-weight:${strong ? 800 : 600};text-align:right">${value}</td>
    </tr>`;
  const discounts = [
    order.bundleDiscount > 0 && sum("Multi-buy discount", `− ${money(currency, order.bundleDiscount)}`),
    order.codeDiscount > 0 && sum(`Code ${esc(order.discountCode)}`, `− ${money(currency, order.codeDiscount)}`),
  ].filter(Boolean).join("");
  const shipping = order.shippingDiscount > 0
    ? `${money(currency, order.shipping)} <span style="color:${MUTED};font-weight:400">(${money(currency, order.shippingDiscount)} off)</span>`
    : order.shipping > 0 ? money(currency, order.shipping) : "Free";

  const row = (label: string, value: string) => value ? `<tr>
      <td style="padding:5px 0;font-size:13px;color:${MUTED};width:86px" valign="top">${label}</td>
      <td style="padding:5px 0;font-size:15px;color:${INK};font-weight:600" valign="top">${value}</td>
    </tr>` : "";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${esc(order.orderNumber)}</title></head>
<body style="margin:0;padding:0;background:${SOFT};font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(order.customerName)} · ${esc(order.city)} · ${pieces} ${pieces === 1 ? "piece" : "pieces"} · ${money(currency, order.total)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid ${LINE}">
    <tr><td style="background:${PINK};background-image:linear-gradient(135deg,#F0669A,${PINK} 55%,#C9296A);padding:26px 28px">
      <div style="font-size:12px;letter-spacing:2.5px;text-transform:uppercase;color:#FFE1EC;font-weight:700">${esc(storeName)} · New order</div>
      <div style="font-size:30px;font-weight:800;color:#ffffff;padding-top:6px;line-height:1.15">${money(currency, order.total)}</div>
      <div style="font-size:15px;color:#FFE1EC;padding-top:4px">${esc(order.orderNumber)} &nbsp;·&nbsp; ${pieces} ${pieces === 1 ? "piece" : "pieces"} &nbsp;·&nbsp; cash on delivery</div>
    </td></tr>
    <tr><td style="padding:22px 28px 6px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row("Customer", esc(order.customerName))}
        ${row("Phone", `<a href="tel:${esc(phoneLink)}" style="color:${PINK};text-decoration:none">${esc(order.phone)}</a>`)}
        ${row("Area", esc(order.zoneName))}
        ${row("City", esc(order.city))}
        ${row("Address", esc(order.address))}
        ${row("Email", order.email ? `<a href="mailto:${esc(order.email)}" style="color:${PINK};text-decoration:none">${esc(order.email)}</a>` : "")}
      </table>
      ${order.notes ? `<div style="margin-top:12px;padding:12px 14px;border-radius:14px;background:${SOFT};font-size:14px;line-height:1.5;color:${INK}"><b>Note from the customer:</b> ${esc(order.notes)}</div>` : ""}
      ${order.gift ? `<div style="margin-top:12px;padding:12px 14px;border-radius:14px;background:#FFF8E6;font-size:14px;line-height:1.5;color:${INK}"><b>Add the gift:</b> ${esc(order.gift)}</div>` : ""}
    </td></tr>
    <tr><td style="padding:14px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE}">${order.items.map(item).join("")}</table>
    </td></tr>
    <tr><td style="padding:14px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${sum("Products", money(currency, order.subtotal))}
        ${discounts}
        ${sum(`Delivery${order.zoneName ? ` (${esc(order.zoneName)})` : ""}`, shipping)}
        ${sum("To collect", money(currency, order.total), true)}
      </table>
    </td></tr>
    <tr><td align="center" style="padding:26px 28px 28px">
      <a href="${esc(adminLink)}" style="display:inline-block;background:${PINK};color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:14px 34px;border-radius:999px">Open the order</a>
    </td></tr>
  </table>
  <div style="font-size:12px;color:${MUTED};padding-top:14px">Sent by your ${esc(storeName)} website when the order was placed.</div>
</td></tr></table>
</body></html>`;

  const text = [
    `New order ${order.orderNumber}: ${money(currency, order.total)} (cash on delivery)`,
    "",
    `Customer: ${order.customerName}`,
    `Phone: ${order.phone}`,
    `Area: ${order.zoneName}`,
    `City: ${order.city}`,
    `Address: ${order.address}`,
    order.email ? `Email: ${order.email}` : null,
    order.notes ? `Note: ${order.notes}` : null,
    order.gift ? `Gift: ${order.gift}` : null,
    "",
    ...order.items.map((i) => `${i.qty} x ${[i.brandName, i.name].filter(Boolean).join(" ")}${i.shadeName ? ` (${i.shadeName})` : ""}${i.bundleName ? ` [${i.bundleName}]` : ""}: ${money(currency, i.price * i.qty)}`),
    "",
    `Products: ${money(currency, order.subtotal)}`,
    order.bundleDiscount > 0 ? `Multi-buy discount: -${money(currency, order.bundleDiscount)}` : null,
    order.codeDiscount > 0 ? `Code ${order.discountCode}: -${money(currency, order.codeDiscount)}` : null,
    `Delivery: ${order.shipping > 0 ? money(currency, order.shipping) : "Free"}`,
    `To collect: ${money(currency, order.total)}`,
    "",
    `Open the order: ${adminLink}`,
  ].filter((l) => l !== null).join("\n");

  return { subject: `New order ${order.orderNumber} · ${money(currency, order.total)} · ${order.customerName} (${order.city})`, html, text };
}

/** Send the shop its copy of a new order. Never throws: a mail problem must not break checkout. */
export async function sendOrderEmail(order: Order): Promise<void> {
  if (!mailConfigured()) return;
  try {
    const s = await getSettings();
    const mail = orderEmail(order, s.currency, s.storeName);
    await transport().sendMail({
      from: { name: s.storeName, address: env("SMTP_USER") },
      to: notifyAddress(),
      // answering the email writes straight to the customer when she left an address
      ...(order.email ? { replyTo: order.email } : {}),
      subject: mail.subject, html: mail.html, text: mail.text,
    });
  } catch (err: any) {
    console.error(`[mail] Could not send the email for ${order.orderNumber}:`, err?.message || err);
  }
}

/** Used by "npm run mail-test": proves the mailbox settings work. Throws with the reason when they do not. */
export async function sendTestEmail(): Promise<string> {
  if (!mailConfigured()) throw new Error("SMTP_USER and SMTP_PASS are not set in .env yet.");
  const s = await getSettings();
  await transport().verify();
  await transport().sendMail({
    from: { name: s.storeName, address: env("SMTP_USER") },
    to: notifyAddress(),
    subject: `${s.storeName}: order emails are working`,
    text: `This is a test from your ${s.storeName} website. Every new order will arrive in this inbox.`,
    html: `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;background:${SOFT};padding:28px"><div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid ${LINE};border-radius:24px;padding:28px;text-align:center"><div style="font-size:12px;letter-spacing:2.5px;text-transform:uppercase;color:${PINK};font-weight:700">${esc(s.storeName)}</div><div style="font-size:24px;font-weight:800;color:${INK};padding-top:8px">Order emails are working</div><div style="font-size:15px;color:${MUTED};padding-top:8px;line-height:1.5">Every new order on the website will arrive in this inbox.</div></div></div>`,
  });
  return notifyAddress();
}
