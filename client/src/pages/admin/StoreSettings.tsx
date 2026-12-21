import { Plus, Trash2 } from "lucide-react";
import type { Faq, Zone } from "@shared/types";
import { Card, Field, IconBtn, ListEditor, NumberInput, PageHead, Toggle, useSettingsForm } from "./ui";
import { useT } from "./i18n";

/** Delivery, contact details and the text of the help pages. */
export default function StoreSettings() {
  const t = useT();
  const { s, set, bar } = useSettingsForm();
  if (!s) return null;
  const setZone = (i: number, patch: Partial<Zone>) => set("zones", s.zones.map((z, n) => (n === i ? { ...z, ...patch } : z)));
  const setFaq = (i: number, patch: Partial<Faq>) => set("faqs", s.faqs.map((f, n) => (n === i ? { ...f, ...patch } : f)));
  const text = (key: "whatsapp" | "phone" | "email" | "address" | "hours" | "instagram" | "facebook" | "tiktok", placeholder?: string, ltr?: boolean) => (
    <input className="field" dir={ltr ? "ltr" : undefined} value={s[key]} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} />
  );

  return (
    <>
      <PageHead title={t("Store settings")} hint={t("Delivery prices, your contact details, and the store policies.")} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={t("Delivery areas and prices")} hint={t("Shoppers pick one of these at checkout.")}
          action={<button onClick={() => set("zones", [...s.zones, { id: `zone${Date.now()}`, name: "New area", price: 20, eta: "" }])} className="btn-pink btn-sm shrink-0 whitespace-nowrap"><Plus size={15} />{t("Add area")}</button>}>
          <div className="grid gap-2">
            <div className="hidden grid-cols-[1fr_96px_1fr_36px] gap-2 text-[12px] font-semibold text-ink-mute sm:grid"><span>{t("Area")}</span><span>{t("Price ({currency})", { currency: s.currency })}</span><span>{t("Delivery time")}</span><span /></div>
            {s.zones.map((z, i) => (
              /* phone: the area name on its own line, price and time under it */
              <div key={z.id} className="grid grid-cols-[84px_minmax(0,1fr)_36px] items-center gap-2 rounded-2xl bg-blush-soft/60 p-2 sm:grid-cols-[1fr_96px_1fr_36px] sm:rounded-none sm:bg-transparent sm:p-0 [&>input:first-child]:col-span-3 sm:[&>input:first-child]:col-span-1">
                <input className="field h-11 px-3" value={z.name} onChange={(e) => setZone(i, { name: e.target.value })} aria-label={t("Area name")} />
                <input type="number" min={0} className="field h-11 px-3" value={z.price} onChange={(e) => setZone(i, { price: Number(e.target.value) })} aria-label={t("Price")} />
                <input className="field h-11 px-3" value={z.eta} onChange={(e) => setZone(i, { eta: e.target.value })} placeholder="1–3 business days" aria-label={t("Delivery time")} />
                <IconBtn label={t("Remove area")} danger disabled={s.zones.length === 1} onClick={() => set("zones", s.zones.filter((_, n) => n !== i))}><Trash2 size={15} /></IconBtn>
              </div>
            ))}
          </div>
          <div className="mt-5 border-t border-ink/10 pt-4">
            <Toggle on={s.guestCheckout} onChange={(v) => set("guestCheckout", v)} label={t("Let people order without an account")} hint={t("Recommended. Fewer steps means more orders.")} />
          </div>
        </Card>

        <Card title={t("Contact details")} hint={t("Shown in the footer, the Contact page and the WhatsApp button. Empty fields stay hidden.")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("WhatsApp number")} hint={t("With country code, for example 970590000000")}>{text("whatsapp", undefined, true)}</Field>
            <Field label={t("Phone")}>{text("phone", undefined, true)}</Field>
            <Field label={t("Email")}>{text("email", undefined, true)}</Field>
            <Field label={t("Opening hours")}>{text("hours")}</Field>
            <Field label={t("Address")} className="sm:col-span-2">{text("address")}</Field>
            <Field label={t("Instagram link")}>{text("instagram", "https://instagram.com/…", true)}</Field>
            <Field label={t("Facebook link")}>{text("facebook", "https://facebook.com/…", true)}</Field>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-ink/10 pt-4">
            <Field label={t("Store name")}><input className="field" value={s.storeName} onChange={(e) => set("storeName", e.target.value)} /></Field>
            <Field label={t("Currency symbol")}><input className="field" value={s.currency} onChange={(e) => set("currency", e.target.value)} maxLength={4} /></Field>
          </div>
        </Card>

        <Card title={t("Google and link previews (SEO)")} hint={t("What people see when the store shows up on Google or when a link is shared on WhatsApp or Instagram.")} className="xl:col-span-2">
          <div className="grid gap-3 lg:grid-cols-2">
            <Field label={t("Page title on Google")} hint={t("Up to about 60 characters. Put the main search words first.")}><input className="field" value={s.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} /></Field>
            <Field label={t("Search words")} hint={t("Words customers type into Google, separated by commas.")}><input className="field" value={s.seoKeywords} onChange={(e) => set("seoKeywords", e.target.value)} /></Field>
            <Field label={t("Description under the title")} hint={t("One or two sentences, up to about 160 characters.")} className="lg:col-span-2"><textarea className="field" value={s.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} /></Field>
            <Field label={t("Google Search Console code")} hint={t("In Search Console choose \"HTML tag\" and paste only the code inside content=\"…\".")} className="lg:col-span-2"><input className="field" dir="ltr" value={s.googleVerification} onChange={(e) => set("googleVerification", e.target.value.trim())} /></Field>
          </div>
        </Card>

        <Card title={t("Delivery policy")} hint={t("One point per line. Shown on the Delivery page.")}><ListEditor multiline items={s.shippingPolicy} onChange={(v) => set("shippingPolicy", v)} addLabel={t("Add point")} /></Card>
        <Card title={t("No returns or exchanges")} hint={t("The shop takes no returns or exchanges. These lines show on the Delivery page and on every product page.")}>
          <ListEditor multiline items={s.exchangePolicy} onChange={(v) => set("exchangePolicy", v)} addLabel={t("Add point")} />
          <Field label={t("Note at the bottom")} className="mt-4"><input className="field" value={s.policyNote} onChange={(e) => set("policyNote", e.target.value)} /></Field>
        </Card>

        <Card title={t("Questions and answers")} className="xl:col-span-2" action={<button onClick={() => set("faqs", [...s.faqs, { q: "", a: "" }])} className="btn-pink btn-sm"><Plus size={15} />{t("Add question")}</button>}>
          <div className="grid gap-3 lg:grid-cols-2">
            {s.faqs.map((f, i) => (
              <div key={i} className="grid gap-2 rounded-3xl bg-blush-soft p-3">
                <div className="flex gap-1.5">
                  <input className="field h-11 font-semibold" value={f.q} onChange={(e) => setFaq(i, { q: e.target.value })} placeholder={t("Question")} aria-label={t("Question")} />
                  <IconBtn label={t("Remove question")} danger onClick={() => set("faqs", s.faqs.filter((_, n) => n !== i))}><Trash2 size={15} /></IconBtn>
                </div>
                <textarea className="field min-h-[70px]" value={f.a} onChange={(e) => setFaq(i, { a: e.target.value })} placeholder={t("Answer")} aria-label={t("Answer")} />
              </div>
            ))}
          </div>
        </Card>

        <Card title={t("Privacy policy")}><ListEditor multiline items={s.privacyPolicy} onChange={(v) => set("privacyPolicy", v)} addLabel={t("Add point")} /></Card>
        <Card title={t("Terms")} className="xl:col-span-2"><ListEditor multiline items={s.terms} onChange={(v) => set("terms", v)} addLabel={t("Add point")} /></Card>
      </div>
      {bar}
    </>
  );
}
