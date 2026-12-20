import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CloudUpload, Download, Film, ImagePlus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ART_KINDS, SHADE_FAMILIES, SHADE_FAMILY_HEX, type ArtKind, type Brand, type Category, type Product } from "@shared/types";
import { ProductArt } from "@/components/brand/ProductArt";
import { ProductVisual } from "@/components/product/ProductCard";
import { Drawer, Spinner } from "@/components/ui/basics";
import { api } from "@/lib/api";
import { cx, finalPrice, hasShades, money, onSale, totalStock } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { toast } from "@/lib/store";
import { Badge, confirmDelete, Field, IconBtn, NumberInput, PageHead, run, Table, Toggle, uploadImages, uploadVideo } from "./ui";
import { tr, useT } from "./i18n";
import { CategoryPicker } from "./CategoryPicker";

interface ShadeDraft { id?: number; name: string; hex: string; family: string; stock: number; image: string | null }
interface Draft {
  id?: number; name: string; brandId: number | null; categoryId: number | null; categoryIds: number[];
  description: string; howToUse: string; ingredients: string;
  price: number; salePrice: number | null; images: string[]; videos: string[]; art: ArtKind; finish: string;
  isActive: boolean; isFeatured: boolean; isNew: boolean; isDeal: boolean; isLimited: boolean;
  isSet: boolean; setItems: string[]; setValue: number | null;
  shades: ShadeDraft[]; withShades: boolean;
}

const blank = (): Draft => ({
  name: "", brandId: null, categoryId: null, categoryIds: [], description: "", howToUse: "", ingredients: "",
  price: 0, salePrice: null, images: [], videos: [], art: "lipstick", finish: "",
  isActive: true, isFeatured: false, isNew: true, isDeal: false, isLimited: false,
  isSet: false, setItems: [], setValue: null,
  shades: [{ name: "", hex: "", family: "", stock: 10, image: null }], withShades: false,
});

const fromProduct = (p: Product): Draft => ({
  id: p.id, name: p.name, brandId: p.brandId, categoryId: p.categoryId, categoryIds: p.categoryIds?.length ? p.categoryIds : p.categoryId ? [p.categoryId] : [], description: p.description, howToUse: p.howToUse, ingredients: p.ingredients,
  price: p.price, salePrice: p.salePrice, images: p.images, videos: p.videos || [], art: p.art, finish: p.finish,
  isActive: p.isActive, isFeatured: p.isFeatured, isNew: p.isNew, isDeal: p.isDeal, isLimited: !!p.isLimited,
  isSet: !!p.isSet, setItems: p.setItems || [], setValue: p.setValue ?? null,
  shades: p.shades.map((s) => ({ id: s.id, name: s.name, hex: s.hex, family: s.family, stock: s.stock, image: s.image })),
  withShades: hasShades(p),
});

export default function Products() {
  const t = useT();
  const cur = useSettings()?.currency || "₪";
  const { data: products } = useQuery<Product[]>({ queryKey: ["/api/admin/products"] });
  const { data: categories = [] } = useQuery<Category[]>({ queryKey: ["/api/admin/categories"] });
  const { data: brands = [] } = useQuery<Brand[]>({ queryKey: ["/api/admin/brands"] });
  const [text, setText] = useState("");
  const [cat, setCat] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const term = text.trim().toLowerCase();
  const inCat = (p: Product, id: number) => { const ids = p.categoryIds?.length ? p.categoryIds : [p.categoryId]; return ids.some((x) => x === id || categories.find((c) => c.id === x)?.parentId === id); };
  const shown = products?.filter((p) => (!cat || inCat(p, cat)) && (!term || `${p.name} ${p.brandName}`.toLowerCase().includes(term)));
  const flip = (p: Product, key: "isActive" | "isFeatured" | "isNew" | "isDeal" | "isLimited" | "isSet") =>
    run(() => api(`/api/admin/products/${p.id}`, { method: "PATCH", body: { [key]: !p[key] } }), "Updated");

  return (
    <>
      <PageHead title={t("Products")} hint={products ? `${t.n(products.length, "{n} product", "{n} products")}. ${t("Click the pencil to edit.")}` : undefined}>
        <Link href="/admin/bulk" className="btn-line bg-white"><CloudUpload size={18} />{t("Bulk upload")}</Link>
        <button onClick={() => setDraft(blank())} className="btn-pink"><Plus size={18} />{t("Add product")}</button>
      </PageHead>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => setCat(null)} className={cx("chip", !cat && "chip-on")}>{t("All")}</button>
        {categories.filter((c) => !c.parentId).map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={cx("chip", cat === c.id && "chip-on")}>{c.name}</button>)}
        <div className="relative ms-auto w-full sm:w-64">
          <Search size={16} className="absolute start-4 top-1/2 -translate-y-1/2 text-ink-mute" />
          <input className="field h-10 ps-10" placeholder={t("Search products")} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("Search products")} />
        </div>
      </div>
      <Table head={["Product", "Price", "Stock", "On store", "Bestseller", "New", "Limited", "Set", "Deal", ""].map((h) => (h ? t(h) : ""))} empty={shown && !shown.length}>
        {shown?.map((p) => {
          const stock = totalStock(p);
          return (
            <tr key={p.id}>
              <td>
                <button onClick={() => setDraft(fromProduct(p))} className="flex items-center gap-3 text-start">
                  <ProductVisual image={p.images[0]} art={p.art} color={p.shades[0]?.hex} className="h-14 w-12 shrink-0 rounded-xl" />
                  <span><span className="block font-semibold">{p.name}</span><span className="text-[12.5px] text-ink-mute">{[p.brandName, p.categoryName].filter(Boolean).join(", ")}</span>{p.isLimited && <span className="tag-limited ms-0 mt-1 !flex w-max">{t("Limited edition")}</span>}</span>
                </button>
              </td>
              <td className="price whitespace-nowrap">{money(finalPrice(p), cur)}{onSale(p) && <s className="ms-1.5 text-[12.5px] font-normal text-ink-mute">{money(p.price, cur)}</s>}</td>
              <td><Badge tone={stock === 0 ? "grey" : stock <= 5 ? "amber" : "green"}>{stock === 0 ? t("Sold out") : stock}</Badge>{hasShades(p) && <span className="ms-2 text-[12.5px] text-ink-mute">{t.n(p.shades.length, "{n} shade", "{n} shades")}</span>}</td>
              <td><Toggle on={p.isActive} onChange={() => flip(p, "isActive")} /></td>
              <td><Toggle on={p.isFeatured} onChange={() => flip(p, "isFeatured")} /></td>
              <td><Toggle on={p.isNew} onChange={() => flip(p, "isNew")} /></td>
              <td><Toggle on={!!p.isLimited} onChange={() => flip(p, "isLimited")} /></td>
              <td><Toggle on={!!p.isSet} onChange={() => flip(p, "isSet")} /></td>
              <td><Toggle on={p.isDeal} onChange={() => flip(p, "isDeal")} /></td>
              <td>
                <div className="flex justify-end">
                  <IconBtn label={t("Edit")} onClick={() => setDraft(fromProduct(p))}><Pencil size={16} /></IconBtn>
                  <IconBtn label={t("Delete")} danger onClick={() => confirmDelete(t("\"{name}\"", { name: p.name })) && run(() => api(`/api/admin/products/${p.id}`, { method: "DELETE" }), "Product deleted")}><Trash2 size={16} /></IconBtn>
                </div>
              </td>
            </tr>
          );
        })}
      </Table>
      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit product") : t("Add product")} side={t.rtl ? "left" : "right"} wide>
        {draft && <ProductForm key={draft.id ?? "new"} initial={draft} categories={categories} brands={brands} currency={cur} onDone={() => setDraft(null)} />}
      </Drawer>
    </>
  );
}

function ProductForm({ initial, categories, brands, currency, onDone }: { initial: Draft; categories: Category[]; brands: Brand[]; currency: string; onDone: () => void }) {
  const t = useT();
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setShade = (i: number, patch: Partial<ShadeDraft>) => set("shades", d.shades.map((s, n) => (n === i ? { ...s, ...patch } : s)));

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try { const urls = await uploadImages(files); setD((x) => ({ ...x, images: [...x.images, ...urls] })); }
    catch (err: any) { toast(tr(err.message), "error"); }
    finally { setUploading(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) return toast(t("Give the product a name."), "error");
    if (!(d.price > 0)) return toast(t("Set a price above zero."), "error");
    if (d.withShades && d.shades.some((s) => !s.name.trim())) return toast(t("Every shade needs a name."), "error");
    const { withShades, id, ...raw } = d;
    const body = { ...raw, setItems: d.setItems.map((x) => x.trim()).filter(Boolean) };
    const shades = withShades ? d.shades : [{ ...d.shades[0], name: "", hex: "", family: "" }];
    setBusy(true);
    const ok = await run(() => api(id ? `/api/admin/products/${id}` : "/api/admin/products", { method: id ? "PUT" : "POST", body: { ...body, shades } }), id ? "Product saved" : "Product added");
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
      <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5">
        <Field label={t("Product name")}><input className="field" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Velvet Matte Lipstick" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Brand")} className="col-span-2">
            <select className="field" value={d.brandId ?? ""} onChange={(e) => set("brandId", e.target.value ? Number(e.target.value) : null)}>
              <option value="">{t("No brand")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label={t("Price")}><NumberInput value={d.price} onChange={(n) => set("price", n)} prefix={currency} step={0.5} /></Field>
          <Field label={t("Sale price")} hint={t("Leave empty when not on sale.")}>
            <div className="relative">
              <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-mute">{currency}</span>
              <input type="number" className="field ps-9" min={0} step={0.5} value={d.salePrice ?? ""} onChange={(e) => set("salePrice", e.target.value === "" ? null : Number(e.target.value))} />
            </div>
          </Field>
        </div>

        <div>
          <span className="label">{t("Categories")}</span>
          <CategoryPicker categories={categories} value={d.categoryIds} onChange={(ids) => setD((x) => {
            const firstMain = categories.find((c) => c.id === ids.find((id) => !categories.find((k) => k.id === id)?.parentId));
            return { ...x, categoryIds: ids, art: !x.id && firstMain ? firstMain.art : x.art };
          })} />
          <p className="mt-1.5 text-[12px] text-ink-mute">{t("Pick as many as fit. A product in a subcategory also shows in the category above it.")}</p>
        </div>

        <div>
          <span className="label">{t("Photos")}</span>
          <div className="flex flex-wrap gap-2.5">
            {d.images.map((src, i) => (
              <div key={src} className="relative h-24 w-24 overflow-hidden rounded-2xl">
                <img src={src} alt="" className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-0.5 text-center text-[10.5px] font-semibold text-white">{t("Main")}</span>}
                <button type="button" onClick={() => set("images", d.images.filter((x) => x !== src))} className="absolute end-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white" aria-label={t("Remove photo")}><X size={13} /></button>
                {i > 0 && <button type="button" onClick={() => set("images", [src, ...d.images.filter((x) => x !== src)])} className="absolute start-1 top-1 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold">{t("Make main")}</button>}
              </div>
            ))}
            <button type="button" onClick={() => file.current?.click()} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-ink/20 bg-blush-soft text-[12px] font-medium text-ink-soft hover:border-pink">
              {uploading ? <Spinner className="text-pink" /> : <><ImagePlus size={20} />{t("Add photos")}</>}
            </button>
            <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
          </div>
          {d.images.length === 0 && (
            <div className="mt-3">
              <p className="mb-2 text-[12.5px] text-ink-mute">{t("No photo yet? The store shows this illustration instead, in the shade colour:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {ART_KINDS.map((k) => (
                  <button key={k} type="button" onClick={() => set("art", k)} title={t(k)} aria-label={t("Illustration {kind}", { kind: t(k) })} aria-pressed={d.art === k}
                    className={cx("rounded-xl border-2 bg-blush-soft p-1 transition", d.art === k ? "border-pink" : "border-transparent hover:border-ink/20")}>
                    <ProductArt kind={k} color={d.shades[0]?.hex || undefined} className="h-12 w-10" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <VideoField videos={d.videos} onChange={(v) => set("videos", v)} />

        {/* Shades and stock */}
        <div className="rounded-3xl bg-blush-soft p-4">
          <Toggle on={d.withShades} onChange={(v) => set("withShades", v)} label={t("This product comes in shades")} hint={t("Any product can have them: lipstick colours, foundation tones, palette colours, nail colours. Turn off for a single version.")} />
          {!d.withShades ? (
            <Field label={t("Pieces in stock")} className="mt-4 max-w-[160px]"><NumberInput value={d.shades[0].stock} onChange={(n) => setShade(0, { stock: Math.round(n) })} /></Field>
          ) : (
            <div className="mt-4 grid gap-2">
              <div className="grid grid-cols-[44px_44px_1fr_112px_70px_36px] gap-2 px-0.5 text-[12px] font-semibold text-ink-mute"><span>{t("Colour")}</span><span>{t("Photo")}</span><span>{t("Shade name")}</span><span>{t("Colour family")}</span><span>{t("Stock")}</span><span /></div>
              {d.shades.map((s, i) => (
                <div key={s.id ?? `n${i}`} className="grid grid-cols-[44px_44px_1fr_112px_70px_36px] items-center gap-2">
                  <input type="color" value={s.hex || "#E8257D"} onChange={(e) => setShade(i, { hex: e.target.value.toUpperCase() })} className="h-11 w-11 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-2 [&::-webkit-color-swatch]:border-white" aria-label={t("Shade colour")} />
                  <ShadePhoto value={s.image} onChange={(image) => setShade(i, { image })} />
                  <input className="field h-11 px-3" value={s.name} onChange={(e) => setShade(i, { name: e.target.value })} placeholder="Cherry Bomb" aria-label={t("Shade name")} />
                  <select className="field h-11 px-2 capitalize" style={s.family ? { boxShadow: `inset 4px 0 0 ${SHADE_FAMILY_HEX[s.family as keyof typeof SHADE_FAMILY_HEX] || "transparent"}` } : undefined} value={s.family} onChange={(e) => setShade(i, { family: e.target.value })} aria-label={t("Colour family")}>
                    <option value="">{t("None")}</option>{SHADE_FAMILIES.map((f) => <option key={f} value={f}>{t(f)}</option>)}
                  </select>
                  <input type="number" min={0} className="field h-11 px-3" value={s.stock} onChange={(e) => setShade(i, { stock: Math.max(0, Math.round(Number(e.target.value))) })} aria-label={t("Stock")} />
                  <IconBtn label={t("Remove shade")} danger disabled={d.shades.length === 1} onClick={() => set("shades", d.shades.filter((_, n) => n !== i))}><Trash2 size={15} /></IconBtn>
                </div>
              ))}
              <button type="button" onClick={() => set("shades", [...d.shades, { name: "", hex: "#E8257D", family: "", stock: 10, image: null }])} className="btn-line btn-sm mt-1 justify-self-start bg-white"><Plus size={15} />{t("Add shade")}</button>
              <p className="text-[12.5px] text-ink-mute">{t("A shade's photo shows when a shopper picks it. The colour family powers the shade filter in the shop and the \"Find your shade\" picker.")}</p>
            </div>
          )}
        </div>

        <SetField d={d} setD={setD} currency={currency} />

        <Field label={t("Finish")} hint={t("Shown as a small tag, for example Matte or Glossy.")}><input className="field" value={d.finish} onChange={(e) => set("finish", e.target.value)} /></Field>
        <Field label={t("Description")}><textarea className="field" rows={3} value={d.description} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label={t("How to use")}><textarea className="field" rows={2} value={d.howToUse} onChange={(e) => set("howToUse", e.target.value)} /></Field>
        <Field label={t("Ingredients")}><textarea className="field" rows={2} value={d.ingredients} onChange={(e) => set("ingredients", e.target.value)} /></Field>

        <div className="grid gap-3.5 rounded-3xl bg-blush-soft p-4 sm:grid-cols-2">
          <Toggle on={d.isActive} onChange={(v) => set("isActive", v)} label={t("Show on the store")} />
          <Toggle on={d.isFeatured} onChange={(v) => set("isFeatured", v)} label={t("Bestseller")} hint={t("Appears in the Bestsellers row.")} />
          <Toggle on={d.isNew} onChange={(v) => set("isNew", v)} label={t("New")} hint={t("Gets a New tag and joins Just landed.")} />
          <Toggle on={d.isLimited} onChange={(v) => set("isLimited", v)} label={t("Limited edition")} hint={t("Gets a gold Limited edition tag and joins the Limited edition row.")} />
          <Toggle on={d.isDeal} onChange={(v) => set("isDeal", v)} label={t("Deal of the day")} hint={t("Shown in the deal banner. Set a sale price too.")} />
        </div>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-ink/10 bg-white p-4">
        <button className="btn-pink flex-1" disabled={busy}>{busy ? <Spinner /> : d.id ? t("Save product") : t("Add product")}</button>
        <button type="button" onClick={onDone} className="btn-line">{t("Cancel")}</button>
      </div>
    </form>
  );
}

/**
 * Product videos. The file keeps its sound (for Instagram and TikTok, use the
 * download button), but the store always plays it muted, looping, with no icons.
 */
function VideoField({ videos, onChange }: { videos: string[]; onChange: (v: string[]) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const latest = useRef(videos);
  latest.current = videos;

  const pick = async (files: FileList | null) => {
    const list = Array.from(files || []).slice(0, Math.max(0, 6 - videos.length));
    for (const file of list) {
      setProgress(0);
      try {
        const { url } = await uploadVideo(file, setProgress);
        onChange([...latest.current, url]);
      } catch (err: any) { toast(tr(err.message), "error"); }
    }
    setProgress(null);
  };

  return (
    <div>
      <span className="label">{t("Videos")}</span>
      <div className="flex flex-wrap gap-2.5">
        {videos.map((src) => (
          <VideoTile key={src} src={src} onRemove={() => onChange(videos.filter((x) => x !== src))} />
        ))}
        {videos.length < 6 && (
          <button type="button" disabled={progress !== null} onClick={() => input.current?.click()} className="flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-ink/20 bg-blush-soft px-2 text-center text-[12px] font-medium text-ink-soft hover:border-pink">
            {progress !== null ? (
              <>
                <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-white"><span className="absolute inset-y-0 start-0 rounded-full bg-pink transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></span>
                <span className="text-pink">{Math.round(progress * 100)}%</span>
              </>
            ) : <><Film size={20} />{t("Add video")}</>}
          </button>
        )}
        <input ref={input} type="file" accept="video/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      </div>
      <p className="mt-2 text-[12.5px] text-ink-mute">{t("Up to 120 MB each. The sound is kept in the file but the store always plays it silent, on repeat, with no icons.")}</p>
    </div>
  );
}

function VideoTile({ src, onRemove }: { src: string; onRemove: () => void }) {
  const t = useT();
  const [status, setStatus] = useState("ready");
  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/api/admin/video-status?url=${encodeURIComponent(src)}`, { credentials: "same-origin" }).then((x) => x.json());
        if (stop) return;
        setStatus(r.status);
        if (r.status === "working") setTimeout(check, 3000);
      } catch { if (!stop) setTimeout(check, 5000); }
    };
    check();
    return () => { stop = true; };
  }, [src]);

  return (
    <div className="relative h-32 w-24 overflow-hidden rounded-2xl bg-ink/5">
      {status === "ready" ? (
        <video src={src} muted loop autoPlay playsInline className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-[11px] font-medium text-ink-soft">
          {status === "working" ? <><Spinner className="h-5 w-5 text-pink" />{t("Preparing video")}</> : <span className="text-pink-deep">{t("This video could not be read. Remove it and try another file.")}</span>}
        </span>
      )}
      <button type="button" onClick={onRemove} className="absolute end-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white" aria-label={t("Remove video")}><X size={13} /></button>
      {status === "ready" && (
        <a href={src} download className="absolute bottom-1 end-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-ink" title={t("Download with sound")} aria-label={t("Download with sound")}><Download size={13} /></a>
      )}
    </div>
  );
}

/** A small square: tap to give one shade its own photo, tap again to change it. */
function ShadePhoto({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try { const [url] = await uploadImages([files[0]]); onChange(url); } catch (err: any) { toast(tr(err.message), "error"); } finally { setBusy(false); }
  };
  return (
    <div className="relative h-11 w-11">
      <button type="button" onClick={() => input.current?.click()} className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-ink/15 bg-white text-ink-mute hover:border-pink" aria-label={t("Shade photo")}>
        {busy ? <Spinner className="h-4 w-4 text-pink" /> : value ? <img src={value} alt="" className="h-full w-full object-cover" /> : <ImagePlus size={16} />}
      </button>
      {value && !busy && <button type="button" onClick={() => onChange(null)} className="absolute -end-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-white" aria-label={t("Remove photo")}><X size={11} /></button>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

/**
 * A value set: one box with several pieces. What's inside is listed on the store
 * (the AI can read it from the photos), and the "worth" price shows the saving.
 */
function SetField({ d, setD, currency }: { d: Draft; setD: React.Dispatch<React.SetStateAction<Draft>>; currency: string }) {
  const t = useT();
  const [reading, setReading] = useState(false);
  const items = d.setItems.length ? d.setItems : [""];
  const setItems = (list: string[]) => setD((x) => ({ ...x, setItems: list }));
  const readAi = async () => {
    if (!d.images.length) return toast(t("Add the set's photos first."), "error");
    setReading(true);
    try {
      const { items: found } = await api<{ items: string[] }>("/api/admin/set-items", { body: { images: d.images } });
      if (found.length) setItems(found); else toast(t("The AI could not see the pieces. Type them in."), "error");
    } catch (err: any) { toast(tr(err.message), "error"); } finally { setReading(false); }
  };
  return (
    <div className="rounded-3xl bg-blush-soft p-4">
      <Toggle on={d.isSet} onChange={(v) => setD((x) => ({ ...x, isSet: v }))} label={t("Value set")} hint={t("One box with several pieces, like a gift set, kit, duo or trio.")} />
      {d.isSet && (
        <div className="mt-4 grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="label !mb-0">{t("What's inside")}</span>
            <button type="button" onClick={readAi} disabled={reading} className="btn-line btn-sm bg-white">{reading ? <Spinner className="h-4 w-4" /> : t("Read from photos with AI")}</button>
          </div>
          <div className="grid gap-1.5">
            {items.map((it, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-5 text-center text-[12px] font-semibold text-ink-mute">{i + 1}</span>
                <input className="field h-10 flex-1 bg-white text-[13.5px]" value={it} placeholder="Lip liner 0.8 g"
                  onChange={(e) => setItems(items.map((x, n) => (n === i ? e.target.value : x)))} />
                <button type="button" onClick={() => setItems(items.filter((_, n) => n !== i))} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-mute hover:bg-white hover:text-pink" aria-label={t("Remove")}><X size={14} /></button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setItems([...items, ""])} className="flex items-center gap-1 justify-self-start text-[13px] font-semibold text-pink"><Plus size={15} />{t("Add a piece")}</button>
          <Field label={t("Worth if bought one by one (optional)")} hint={t("Shows the shopper how much the set saves.")}>
            <div className="relative max-w-[200px]">
              <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-mute">{currency}</span>
              <input type="number" min={0} step={1} className="field bg-white ps-9" value={d.setValue ?? ""} onChange={(e) => setD((x) => ({ ...x, setValue: e.target.value === "" ? null : Number(e.target.value) }))} />
            </div>
          </Field>
        </div>
      )}
    </div>
  );
}
