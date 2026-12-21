import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { Bundle, Product } from "@shared/types";
import { BundleFan } from "@/components/product/BundleCard";
import { ProductVisual } from "@/components/product/ProductCard";
import { Drawer, Spinner } from "@/components/ui/basics";
import { api } from "@/lib/api";
import { cx, finalPrice, hasShades, money } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { toast } from "@/lib/store";
import { Badge, confirmDelete, Field, IconBtn, ImageInput, PageHead, run, Toggle } from "./ui";
import { useT } from "./i18n";

interface Draft {
  id?: number; name: string; description: string; image: string | null; price: number; tag: string;
  isActive: boolean; isFeatured: boolean; sortOrder: number;
  items: { shadeId: number; qty: number }[];
}
const TAGS = ["Makeup", "Skincare", "Makeup + Skincare", "Lips", "Eyes", "Hair", "Fragrance", "Gift set"];

/** Saving bundles: several products at one lower price. */
export default function Bundles() {
  const t = useT();
  const cur = useSettings()?.currency || "₪";
  const { data: bundles } = useQuery<Bundle[]>({ queryKey: ["/api/admin/bundles"] });
  const { data: products = [] } = useQuery<Product[]>({ queryKey: ["/api/admin/products"] });
  const [draft, setDraft] = useState<Draft | null>(null);
  const flip = (b: Bundle, key: "isActive" | "isFeatured") => run(() => api(`/api/admin/bundles/${b.id}`, { method: "PATCH", body: { [key]: !b[key] } }), "Updated");

  return (
    <>
      <PageHead title={t("Saving bundles")} hint={t("Put a few products together at one lower price. They show on the home page, the offers page, their own page and on each product inside.")}>
        <button onClick={() => setDraft({ name: "", description: "", image: null, price: 0, tag: "", isActive: true, isFeatured: true, sortOrder: bundles?.length || 0, items: [] })} className="btn-pink"><Plus size={18} />{t("New bundle")}</button>
      </PageHead>

      {!bundles ? <div className="py-10 text-center text-pink"><Spinner /></div> : !bundles.length ? (
        <div className="rounded-blob bg-white p-8 text-center">
          <p className="font-display text-2xl font-semibold">{t("No bundles yet")}</p>
          <p className="mt-2 text-[14px] text-ink-mute">{t("Ideas: a full lip look (liner, lipstick, gloss), a skincare routine, a makeup and skincare gift set.")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {bundles.map((b) => (
            <article key={b.id} className="flex min-w-0 gap-3 rounded-3xl bg-white p-3 shadow-soft sm:gap-4">
              <div className="relative h-28 w-24 shrink-0 sm:h-32 sm:w-28 overflow-hidden rounded-2xl bg-blush-soft [--fan-r:7deg] [--fan-x:24%]"><BundleFan items={b.items} image={b.image} /></div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 truncate font-semibold">{b.name}</p>
                  <IconBtn label={t("Edit")} onClick={() => setDraft({ id: b.id, name: b.name, description: b.description, image: b.image, price: b.price, tag: b.tag, isActive: b.isActive, isFeatured: b.isFeatured, sortOrder: b.sortOrder, items: b.items.map((i) => ({ shadeId: i.shadeId, qty: i.qty })) })}><Pencil size={15} /></IconBtn>
                  <IconBtn label={t("Delete")} danger onClick={() => confirmDelete(t("\"{name}\"", { name: b.name })) && run(() => api(`/api/admin/bundles/${b.id}`, { method: "DELETE" }), "Deleted")}><Trash2 size={15} /></IconBtn>
                </div>
                <p className="text-[12.5px] text-ink-mute">{[b.tag, t.n(b.items.length, "{n} piece", "{n} pieces")].filter(Boolean).join(" · ")}</p>
                <p className="price mt-1">{money(b.price, cur)} <s className="text-[12.5px] font-normal text-ink-mute">{money(b.value, cur)}</s></p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {b.saving > 0 ? <Badge tone="green">{t("Saves {amount}", { amount: money(b.saving, cur) })}</Badge> : <Badge tone="amber">{t("No saving")}</Badge>}
                  <Badge tone={b.available ? "grey" : "amber"}>{b.available ? t("{n} can be sold", { n: b.available }) : t("Sold out")}</Badge>
                </div>
                <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-[12.5px]">
                  <Toggle on={b.isActive} onChange={() => flip(b, "isActive")} label={t("On the store")} />
                  <Toggle on={b.isFeatured} onChange={() => flip(b, "isFeatured")} label={t("Home page")} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit bundle") : t("New bundle")} side={t.rtl ? "left" : "right"} wide>
        {draft && <Editor key={draft.id ?? "new"} initial={draft} products={products} currency={cur} onDone={() => setDraft(null)} />}
      </Drawer>
    </>
  );
}

function Editor({ initial, products, currency, onDone }: { initial: Draft; products: Product[]; currency: string; onDone: () => void }) {
  const t = useT();
  const [d, setD] = useState(initial);
  const [find, setFind] = useState("");
  const [picking, setPicking] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const shadeInfo = (shadeId: number) => {
    for (const p of products) { const s = p.shades.find((x) => x.id === shadeId); if (s) return { p, s }; }
    return null;
  };
  const value = d.items.reduce((n, i) => { const info = shadeInfo(i.shadeId); return n + (info ? finalPrice(info.p) * i.qty : 0); }, 0);
  const saving = Math.max(0, value - d.price);
  const term = find.trim().toLowerCase();
  const results = term ? products.filter((p) => `${p.name} ${p.brandName || ""}`.toLowerCase().includes(term)).slice(0, 8) : [];

  const addShade = (shadeId: number) => {
    setD((x) => {
      const found = x.items.find((i) => i.shadeId === shadeId);
      return { ...x, items: found ? x.items.map((i) => (i.shadeId === shadeId ? { ...i, qty: Math.min(i.qty + 1, 20) } : i)) : [...x.items, { shadeId, qty: 1 }] };
    });
    setPicking(null); setFind("");
  };
  const choose = (p: Product) => (hasShades(p) ? setPicking(p) : addShade(p.shades[0].id));
  const priceAt = (off: number) => set("price", Math.max(1, Math.round(value * (1 - off))));

  const save = async () => {
    if (d.name.trim().length < 2) return toast(t("Give the bundle a name."), "error");
    if (d.items.length < 2) return toast(t("A bundle needs at least two products."), "error");
    if (!(d.price > 0)) return toast(t("Set the bundle price."), "error");
    const { id, ...body } = d;
    setBusy(true);
    const ok = await run(() => api(id ? `/api/admin/bundles/${id}` : "/api/admin/bundles", { method: id ? "PUT" : "POST", body }), id ? "Bundle saved" : "Bundle added");
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5">
        <Field label={t("Bundle name")}><input className="field" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="The perfect pout" /></Field>
        <div>
          <span className="label">{t("Kind")}</span>
          <div className="flex flex-wrap gap-1.5">
            {TAGS.map((tag) => <button key={tag} type="button" onClick={() => set("tag", d.tag === tag ? "" : tag)} className={cx("chip", d.tag === tag && "chip-on")}>{tag}</button>)}
          </div>
          <input className="field mt-2 h-10" value={d.tag} onChange={(e) => set("tag", e.target.value)} placeholder={t("Or type your own")} />
        </div>

        {/* pieces */}
        <div className="rounded-3xl bg-blush-soft p-4">
          <span className="label">{t("What's inside")}</span>
          <div className="relative">
            <Search size={16} className="absolute start-4 top-1/2 -translate-y-1/2 text-ink-mute" />
            <input className="field h-11 bg-white ps-10" value={find} onChange={(e) => { setFind(e.target.value); setPicking(null); }} placeholder={t("Search a product to add")} />
          </div>
          {results.length > 0 && !picking && (
            <ul className="mt-2 grid gap-1 rounded-2xl bg-white p-1.5">
              {results.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => choose(p)} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-start hover:bg-blush-soft">
                    <ProductVisual image={p.images[0]} art={p.art} color={p.shades[0]?.hex} className="h-11 w-10 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{p.name}</span><span className="text-[12px] text-ink-mute">{p.brandName}{hasShades(p) && ` · ${t.n(p.shades.length, "{n} shade", "{n} shades")}`}</span></span>
                    <span className="price text-[13px]">{money(finalPrice(p), currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {picking && (
            <div className="mt-2 rounded-2xl bg-white p-3">
              <p className="mb-2 text-[13px] font-semibold">{t("Which shade of {name}?", { name: picking.name })}</p>
              <div className="flex flex-wrap gap-1.5">
                {picking.shades.map((s) => (
                  <button key={s.id} type="button" onClick={() => addShade(s.id)} className="flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-2.5 py-1.5 text-[12.5px] hover:border-pink">
                    <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: s.hex || "#eee" }} />{s.name || t("Default")}<span className="text-ink-mute">({s.stock})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul className="mt-3 grid gap-2">
            {d.items.map((it) => {
              const info = shadeInfo(it.shadeId);
              return (
                <li key={it.shadeId} className="flex items-center gap-3 rounded-2xl bg-white p-2">
                  <ProductVisual image={info?.s.image || info?.p.images[0]} art={info?.p.art || "lipstick"} color={info?.s.hex} className="h-12 w-11 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{info?.p.name || t("Removed product")}</span>
                    <span className="text-[12px] text-ink-mute">{[info?.s.name, info && money(finalPrice(info.p), currency), info && t("{n} in stock", { n: info.s.stock })].filter(Boolean).join(" · ")}</span>
                  </span>
                  <input type="number" min={1} max={20} value={it.qty} onChange={(e) => set("items", d.items.map((x) => (x.shadeId === it.shadeId ? { ...x, qty: Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || 1)) } : x)))} className="field h-9 w-16 px-2 text-center" aria-label={t("How many")} />
                  <button type="button" onClick={() => set("items", d.items.filter((x) => x.shadeId !== it.shadeId))} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-mute hover:bg-blush hover:text-pink" aria-label={t("Remove")}><X size={15} /></button>
                </li>
              );
            })}
          </ul>
          {d.items.length < 2 && <p className="mt-2 text-[12.5px] text-ink-mute">{t("Add at least two products.")}</p>}
        </div>

        {/* price and saving */}
        <div className="rounded-3xl bg-white p-4 ring-1 ring-ink/[.06]">
          <div className="flex items-baseline justify-between text-[13.5px]"><span className="text-ink-mute">{t("Bought one by one")}</span><span className="price">{money(value, currency)}</span></div>
          <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-3">
            <Field label={t("Bundle price")}>
              <div className="relative">
                <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-mute">{currency}</span>
                <input type="number" min={0} step={1} className="field ps-9" value={d.price || ""} onChange={(e) => set("price", Number(e.target.value))} />
              </div>
            </Field>
            <div className="flex gap-1 pb-1">
              {[0.1, 0.15, 0.2, 0.25].map((off) => <button key={off} type="button" disabled={!value} onClick={() => priceAt(off)} className="chip h-9 bg-white px-2.5">−{off * 100}%</button>)}
            </div>
          </div>
          <p className={cx("mt-2 text-[13.5px] font-semibold", saving > 0 ? "text-emerald-700" : "text-amber-700")}>
            {saving > 0 ? t("Shoppers save {amount} ({p}%)", { amount: money(saving, currency), p: value ? Math.round((saving / value) * 100) : 0 }) : t("Set a price lower than the pieces cost one by one.")}
          </p>
        </div>

        <Field label={t("Description (optional)")}><textarea className="field" rows={3} value={d.description} onChange={(e) => set("description", e.target.value)} placeholder={t("Why these go together, who it is for.")} /></Field>
        <ImageInput label={t("Cover photo (optional)")} value={d.image} onChange={(image) => set("image", image)} wide />
        <p className="-mt-3 text-[12.5px] text-ink-mute">{t("Without a cover photo, the pieces' own photos are fanned out like cards.")}</p>
        <div className="grid gap-3 rounded-3xl bg-blush-soft p-4 sm:grid-cols-2">
          <Toggle on={d.isActive} onChange={(v) => set("isActive", v)} label={t("Show on the store")} />
          <Toggle on={d.isFeatured} onChange={(v) => set("isFeatured", v)} label={t("Show on the home page")} />
        </div>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-ink/10 bg-white p-4">
        <button onClick={save} className="btn-pink flex-1" disabled={busy}>{busy ? <Spinner /> : d.id ? t("Save bundle") : t("Add bundle")}</button>
        <button type="button" onClick={onDone} className="btn-line">{t("Cancel")}</button>
      </div>
    </div>
  );
}

