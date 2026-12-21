import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, CircleStop, CloudUpload, Combine, Plus, RotateCcw, Send, Split, Trash2, WandSparkles, X } from "lucide-react";
import type { Brand, BulkData, BulkItem, BulkState, Category } from "@shared/types";
import { Spinner } from "@/components/ui/basics";
import { api, queryClient } from "@/lib/api";
import { cx } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { toast } from "@/lib/store";
import { confirmDelete, PageHead, Toggle } from "./ui";
import { tr, useT } from "./i18n";
import { CategoryPicker } from "./CategoryPicker";

const KEY = ["/api/admin/bulk"];
const RUN_KEY = "sima-bulk-run";
const setState = (s: BulkState) => queryClient.setQueryData(KEY, s);
const busy = (i: BulkItem) => i.status === "queued" || i.status === "working";
const ready = (i: BulkItem) => !busy(i) && (i.data.name || "").trim().length >= 2 && Number(i.data.price) > 0;

/**
 * Bulk upload, like Lucerne's: drop all the photos, put the photos of each product
 * together, the AI fills every listing, check them, publish. Everything is saved
 * on the server as it happens, and the AI keeps working there, so leaving the page
 * or locking the phone loses nothing.
 */
export default function Bulk() {
  const t = useT();
  const cur = useSettings()?.currency || "₪";
  const { data } = useQuery<BulkState>({
    queryKey: KEY,
    refetchInterval: (q) => (q.state.data?.items.some(busy) ? 2000 : false),
  });
  const { data: brands = [] } = useQuery<Brand[]>({ queryKey: ["/api/admin/brands"] });
  const { data: categories = [] } = useQuery<Category[]>({ queryKey: ["/api/admin/categories"] });
  const [selected, setSelected] = useState<number[]>([]);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [working, setWorking] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const items = data?.items || [];
  useEffect(() => { setSelected((s) => s.filter((id) => items.some((i) => i.id === id))); }, [items]);
  const pick = (ids: number[]) => (selected.length ? selected.filter((id) => ids.includes(id)) : ids);

  const call = async (url: string, body: unknown, done?: string) => {
    setWorking(true);
    try {
      const res = await api<BulkState & { published?: number; failed?: { id: number; message: string }[] }>(url, { body });
      setState(res);
      if (done) toast(tr(done));
      return res;
    } catch (err: any) {
      toast(tr(err.message), "error");
      return null;
    } finally {
      setWorking(false);
    }
  };

  // ── photos in, in small groups so a big pile never hits the size limit ──
  const addPhotos = async (files: FileList | File[] | null) => {
    const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setUpload({ done: 0, total: list.length });
    for (let i = 0; i < list.length; i += 5) {
      const form = new FormData();
      list.slice(i, i + 5).forEach((f) => form.append("files", f));
      try {
        setState(await api<BulkState>("/api/admin/bulk/photos", { form }));
      } catch (err: any) {
        toast(tr(err.message), "error");
      }
      setUpload({ done: Math.min(i + 5, list.length), total: list.length });
    }
    setUpload(null);
  };

  // ── the AI run ──
  const waiting = items.filter((i) => i.status === "new" || i.status === "error");
  const inRun = items.filter(busy);
  const startAi = async (ids: number[], redo = false) => {
    const res = await call("/api/admin/bulk/ai", { ids, redo });
    const queued = res?.items.filter(busy).length || 0;
    if (queued) try { localStorage.setItem(RUN_KEY, JSON.stringify({ total: queued })); } catch { /* private mode */ }
  };
  const runTotal = useMemo(() => {
    try { return Math.max(JSON.parse(localStorage.getItem(RUN_KEY) || "{}").total || 0, inRun.length); } catch { return inRun.length; }
  }, [inRun.length]);
  const doneInRun = Math.max(0, runTotal - inRun.length);
  const share = runTotal ? doneInRun / runTotal : 0;
  const etaMin = Math.ceil(((data?.secondsEach || 9) * inRun.length) / 60);

  const filledReady = items.filter(ready);
  const toPublish = pick(filledReady.map((i) => i.id));
  const publish = async () => {
    const res = await call("/api/admin/bulk/publish", { ids: toPublish });
    if (!res) return;
    if (res.published) toast(tr("{n} products are now on the store.", { n: res.published }));
    if (res.failed?.length) toast(tr("{n} could not be published: {why}", { n: res.failed.length, why: tr(res.failed[0].message) }), "error");
    queryClient.invalidateQueries({ queryKey: ["/api/admin/products"] });
  };

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allOn = items.length > 0 && selected.length === items.length;

  return (
    <>
      <PageHead title={t("Bulk upload")} hint={t("Drop all the photos, put each product's photos together, let the AI fill the details, check, publish.")} />

      {/* the three steps */}
      <ol className="mb-5 grid grid-cols-3 gap-2 text-center text-[12.5px] font-semibold sm:gap-3 sm:text-[13.5px]">
        {[
          { n: 1, label: t("Photos"), on: items.length > 0 },
          { n: 2, label: t("AI fills"), on: items.some((i) => i.status === "filled") },
          { n: 3, label: t("Check and publish"), short: t("Publish"), on: filledReady.length > 0 },
        ].map((s) => (
          <li key={s.n} className={cx("flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2.5 leading-tight transition sm:gap-2", s.on ? "bg-pink text-white" : "bg-white text-ink-mute")}>
            <span className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px]", s.on ? "bg-white text-pink" : "bg-blush text-ink-soft")}>{s.on ? <Check size={12} strokeWidth={3} /> : s.n}</span>{"short" in s && s.short ? <><span className="sm:hidden">{s.short}</span><span className="hidden sm:inline">{s.label}</span></> : s.label}
          </li>
        ))}
      </ol>

      {data && !data.aiReady && (
        <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900 ring-1 ring-amber-200">{t("The AI is not switched on yet: GEMINI_API_KEY is missing in the server settings. You can still upload, group and fill the details by hand.")}</p>
      )}
      {data?.aiStopped && <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900 ring-1 ring-amber-200">{tr(data.aiStopped)}</p>}

      {/* drop zone */}
      <DropZone onFiles={addPhotos} busy={!!upload} inputRef={fileInput}>
        {upload ? (
          <div className="w-full max-w-xs">
            <p className="mb-2 font-semibold">{t("Uploading {done} of {total}", { done: upload.done, total: upload.total })}</p>
            <span className="relative block h-2 overflow-hidden rounded-full bg-white"><span className="absolute inset-y-0 start-0 rounded-full bg-pink transition-[width] duration-500" style={{ width: `${(upload.done / upload.total) * 100}%` }} /></span>
          </div>
        ) : (
          <>
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-pink shadow-soft"><CloudUpload size={26} /></span>
            <p className="font-display text-xl font-semibold">{t("Drop the product photos here")}</p>
            <p className="text-[13px] text-ink-mute">{t("or tap to choose them. Every photo starts as its own product.")}</p>
          </>
        )}
      </DropZone>

      {/* AI progress */}
      {inRun.length > 0 && (
        <div className="mt-5 rounded-3xl bg-white p-4 shadow-soft sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-semibold"><Spinner className="h-4 w-4 text-pink" />{t("The AI is filling {done} of {total}", { done: Math.min(doneInRun + 1, runTotal), total: runTotal })}</p>
            <div className="flex items-center gap-3">
              <span className="text-[13px] text-ink-mute">{t("{p}% · about {m} min left", { p: Math.round(share * 100), m: etaMin })}</span>
              <button onClick={() => call("/api/admin/bulk/ai/stop", {}, "Stopped. Nothing more is sent to the AI.")} className="btn-line btn-sm"><CircleStop size={15} />{t("Stop")}</button>
            </div>
          </div>
          <span className="relative mt-3 block h-2 overflow-hidden rounded-full bg-blush-soft"><span className="absolute inset-y-0 start-0 rounded-full bg-gradient-to-r from-pink to-pink-glow transition-[width] duration-700" style={{ width: `${Math.max(4, share * 100)}%` }} /></span>
          <p className="mt-2 text-[12.5px] text-ink-mute">{t("You can leave this page or lock the phone: the AI keeps working and every answer is saved.")}</p>
        </div>
      )}

      {items.length > 0 && (
        <>
          {/* toolbar */}
          <div className="sticky top-0 z-20 -mx-4 mt-5 border-b border-ink/10 bg-[#FBF1F5]/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-3xl sm:border-0 sm:bg-white sm:shadow-soft">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setSelected(allOn ? [] : items.map((i) => i.id))} className="chip bg-white">
                <span className={cx("flex h-4 w-4 items-center justify-center rounded border", allOn ? "border-pink bg-pink text-white" : "border-ink/30")}>{allOn && <Check size={11} strokeWidth={3} />}</span>
                {selected.length ? t("{n} chosen", { n: selected.length }) : t("Choose all")}
              </button>
              <button disabled={working || selected.length < 2} onClick={() => call("/api/admin/bulk/merge", { ids: selected }, "Put together as one product").then(() => setSelected([]))} className="btn-line btn-sm bg-white"><Combine size={15} />{t("Same product")}</button>
              <button disabled={working || !data?.aiReady || !pick(waiting.map((i) => i.id)).length} onClick={() => startAi(pick(waiting.map((i) => i.id)))} className="btn-ink btn-sm">
                <WandSparkles size={15} />{t("Fill with AI")}{pick(waiting.map((i) => i.id)).length > 0 && <span className="rounded-full bg-white/20 px-1.5 text-[11px]">{pick(waiting.map((i) => i.id)).length}</span>}
              </button>
              <button disabled={working || !toPublish.length} onClick={publish} className="btn-pink btn-sm">
                <Send size={15} />{t("Publish")}{toPublish.length > 0 && <span className="rounded-full bg-white/25 px-1.5 text-[11px]">{toPublish.length}</span>}
              </button>
              {selected.length > 0 && (
                <button disabled={working} onClick={() => confirmDelete(t("{n} chosen", { n: selected.length })) && call("/api/admin/bulk/remove", { ids: selected }, "Removed").then(() => setSelected([]))} className="ms-auto flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-pink-deep hover:bg-blush"><Trash2 size={15} />{t("Remove")}</button>
              )}
            </div>
            {selected.length > 0 && <ApplyBar ids={selected} currency={cur} onApply={(d) => call("/api/admin/bulk/apply", { ids: selected, data: d }, "Saved")} />}
          </div>

          <p className="mt-4 text-[12.5px] text-ink-mute">{t("Tip: tap the photos of one product to choose them, then press Same product. The AI looks at all of them together.")}</p>

          <div className="mt-3 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((item) => (
              <ItemCard key={`${item.id}-${item.status}-${item.images.length}`} item={item} chosen={selected.includes(item.id)} onChoose={() => toggle(item.id)}
                categories={categories} currency={cur} aiReady={!!data?.aiReady}
                onSplit={() => call(`/api/admin/bulk/${item.id}/split`, {})}
                onRedo={() => startAi([item.id], item.status === "filled")}
                onRemove={() => confirmDelete(item.data.name || t("this product")) && call("/api/admin/bulk/remove", { ids: [item.id] }, "Removed")}
                onPublish={() => call("/api/admin/bulk/publish", { ids: [item.id] }).then((res) => {
                  if (res?.published) { toast(tr("Published")); queryClient.invalidateQueries({ queryKey: ["/api/admin/products"] }); }
                  else if (res?.failed?.length) toast(tr(res.failed[0].message), "error");
                })}
              />
            ))}
          </div>
        </>
      )}
      <datalist id="bulk-brands">{brands.map((b) => <option key={b.id} value={b.name} />)}</datalist>
      <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
    </>
  );
}

function DropZone({ onFiles, busy, inputRef, children }: { onFiles: (f: FileList) => void; busy: boolean; inputRef: React.RefObject<HTMLInputElement>; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button" disabled={busy} onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}
      className={cx("flex w-full flex-col items-center justify-center gap-2 rounded-blob border-2 border-dashed px-5 py-9 text-center transition",
        over ? "scale-[1.01] border-pink bg-blush" : "border-pink/30 bg-[radial-gradient(circle_at_30%_20%,#FFE3EE,transparent_55%),radial-gradient(circle_at_80%_90%,#FFD0E2,transparent_50%)] bg-blush-soft hover:border-pink")}
    >
      {children}
    </button>
  );
}

/** One change for every chosen product: price, stock, New, Limited edition. */
function ApplyBar({ ids, currency, onApply }: { ids: number[]; currency: string; onApply: (d: Partial<BulkData>) => void }) {
  const t = useT();
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 text-[13px]">
      <span className="font-semibold text-ink-soft">{t("For the {n} chosen:", { n: ids.length })}</span>
      <label className="relative">
        <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-mute">{currency}</span>
        <input type="number" min={0} step={0.5} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={t("Price")} className="field h-9 w-28 ps-8 text-[13px]" />
      </label>
      <input type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} placeholder={t("Stock")} className="field h-9 w-24 text-[13px]" />
      <button disabled={!price && !stock} onClick={() => { onApply({ ...(price ? { price: Number(price) } : {}), ...(stock ? { stock: Math.round(Number(stock)) } : {}) }); setPrice(""); setStock(""); }} className="btn-ink btn-sm">{t("Apply")}</button>
      <span className="mx-1 h-5 w-px bg-ink/10" />
      <button onClick={() => onApply({ isNew: true })} className="chip bg-white">{t("Mark New")}</button>
      <button onClick={() => onApply({ isLimited: true })} className="chip bg-white">{t("Mark Limited edition")}</button>
    </div>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  new: { label: "Waiting for the AI", className: "bg-ink/5 text-ink-soft" },
  queued: { label: "In the queue", className: "bg-blush text-pink-deep" },
  working: { label: "The AI is reading the photos", className: "bg-blush text-pink-deep" },
  filled: { label: "Filled by AI, check it", className: "bg-emerald-50 text-emerald-700" },
  error: { label: "The AI could not fill it", className: "bg-red-50 text-red-700" },
};

function ItemCard({ item, chosen, onChoose, categories, currency, aiReady, onSplit, onRedo, onRemove, onPublish }: {
  item: BulkItem; chosen: boolean; onChoose: () => void; categories: Category[]; currency: string; aiReady: boolean;
  onSplit: () => void; onRedo: () => void; onRemove: () => void; onPublish: () => void;
}) {
  const t = useT();
  const [d, setD] = useState<Partial<BulkData>>(item.data);
  const current = useRef(d);
  const [more, setMore] = useState(false);
  const timer = useRef<number>();
  const locked = busy(item);
  const isReady = !locked && (d.name || "").trim().length >= 2 && Number(d.price) > 0;

  // every change is saved on the server half a second after typing stops
  const save = () => {
    const next = current.current;
    return api("/api/admin/bulk/" + item.id, { method: "PATCH", body: { data: next } })
      .then(() => queryClient.setQueryData<BulkState>(KEY, (s) => s && { ...s, items: s.items.map((i) => (i.id === item.id ? { ...i, data: next } : i)) }))
      .catch((err) => toast(tr(err.message), "error"));
  };
  const change = (patch: Partial<BulkData>) => {
    current.current = { ...current.current, ...patch };
    setD(current.current);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; save(); }, 500);
  };
  // leaving with a change not sent yet: send it now
  useEffect(() => () => { if (timer.current) { window.clearTimeout(timer.current); save(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shades = d.shades || [];
  const setShade = (i: number, patch: Partial<BulkData["shades"][number]>) => change({ shades: shades.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const status = STATUS[item.status];

  return (
    <article className={cx("flex flex-col overflow-hidden rounded-3xl bg-white shadow-soft ring-2 transition", chosen ? "ring-pink" : "ring-transparent")}>
      {/* photos: tap to choose */}
      <button type="button" onClick={onChoose} className="relative flex h-44 gap-1 overflow-hidden bg-blush-soft p-1 text-start" aria-pressed={chosen} aria-label={t("Choose")}>
        {item.images.slice(0, 4).map((src, i) => (
          <img key={src} src={src} alt="" className={cx("h-full min-w-0 rounded-[1.1rem]", item.images.length === 1 ? "flex-1 bg-white object-contain" : "object-cover", item.images.length > 1 && (i === 0 ? "flex-[2]" : "flex-1"))} />
        ))}
        <span className={cx("absolute start-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow", chosen ? "border-pink bg-pink text-white" : "border-white bg-white/70")}>{chosen && <Check size={13} strokeWidth={3} />}</span>
        {item.images.length > 1 && <span className="absolute bottom-3 start-3 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-semibold text-white">{t("{n} photos", { n: item.images.length })}</span>}
        {d.isLimited && <span className="tag-limited absolute end-3 top-3">{t("Limited edition")}</span>}
      </button>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold", status.className)}>
            {item.status === "working" && <Spinner className="h-3 w-3" />}{t(status.label)}
          </span>
          {isReady && <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700"><Check size={14} />{t("Ready")}</span>}
        </div>
        {item.status === "error" && item.error && <p className="-mt-1 text-[12.5px] text-red-700">{tr(item.error)}</p>}

        <fieldset disabled={locked} className={cx("grid gap-2.5 transition", locked && "opacity-50")}>
          <input className="field h-11 font-semibold" value={d.name || ""} onChange={(e) => change({ name: e.target.value })} placeholder={t("Product name")} aria-label={t("Product name")} />
          <div className="grid grid-cols-2 gap-2">
            <input className="field col-span-2 h-10 text-[13.5px]" list="bulk-brands" value={d.brand || ""} onChange={(e) => change({ brand: e.target.value })} placeholder={t("Brand")} aria-label={t("Brand")} />
            <label className="relative">
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-mute">{currency}</span>
              <input type="number" min={0} step={0.5} className={cx("field h-10 ps-8 text-[13.5px]", !(Number(d.price) > 0) && "ring-1 ring-pink/40")} value={d.price ?? ""} onChange={(e) => change({ price: e.target.value === "" ? null : Number(e.target.value) })} placeholder={t("Price")} aria-label={t("Price")} />
            </label>
            <label className="relative">
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-mute">{currency}</span>
              <input type="number" min={0} step={0.5} className="field h-10 ps-8 text-[13.5px]" value={d.salePrice ?? ""} onChange={(e) => change({ salePrice: e.target.value === "" ? null : Number(e.target.value) })} placeholder={t("Sale price")} aria-label={t("Sale price")} />
            </label>
          </div>

          <div className="rounded-2xl bg-blush-soft/60 p-2.5">
            <p className="mb-1.5 px-0.5 text-[12px] font-semibold text-ink-mute">{t("Categories")}</p>
            <CategoryPicker compact categories={categories} value={d.categoryIds || []} onChange={(ids) => change({ categoryIds: ids })} />
          </div>

          {shades.length > 0 ? (
            <div className="rounded-2xl bg-blush-soft p-2.5">
              <p className="mb-1.5 px-0.5 text-[12px] font-semibold text-ink-mute">{t("Shades and stock")}</p>
              <div className="grid gap-1.5">
                {shades.map((s, i) => (
                  <div key={i} className="grid grid-cols-[32px_1fr_64px_28px] items-center gap-1.5">
                    <input type="color" value={s.hex || "#E8257D"} onChange={(e) => setShade(i, { hex: e.target.value.toUpperCase() })} className="h-8 w-8 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-2 [&::-webkit-color-swatch]:border-white" aria-label={t("Shade colour")} />
                    <input className="field h-8 px-2.5 text-[13px]" value={s.name} onChange={(e) => setShade(i, { name: e.target.value })} aria-label={t("Shade name")} />
                    <input type="number" min={0} className="field h-8 px-2 text-[13px]" value={s.stock} onChange={(e) => setShade(i, { stock: Math.max(0, Math.round(Number(e.target.value))) })} aria-label={t("Stock")} />
                    <button type="button" onClick={() => change({ shades: shades.filter((_, n) => n !== i) })} className="flex h-7 w-7 items-center justify-center rounded-full text-ink-mute hover:bg-white hover:text-pink-deep" aria-label={t("Remove shade")}><X size={14} /></button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => change({ shades: [...shades, { name: "", hex: "#E8257D", family: "", stock: 5 }] })} className="mt-1.5 flex items-center gap-1 px-0.5 text-[12.5px] font-semibold text-pink"><Plus size={14} />{t("Add shade")}</button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <label className="text-[12.5px] font-semibold text-ink-mute" htmlFor={`stock-${item.id}`}>{t("Pieces in stock")}</label>
              <input id={`stock-${item.id}`} type="number" min={0} className="field h-9 w-24 text-[13.5px]" value={d.stock ?? 5} onChange={(e) => change({ stock: Math.max(0, Math.round(Number(e.target.value))) })} />
              <button type="button" onClick={() => change({ shades: [{ name: "", hex: "#E8257D", family: "", stock: d.stock ?? 5 }] })} className="ms-auto text-[12.5px] font-semibold text-pink">{t("Add shades")}</button>
            </div>
          )}

          <textarea className="field min-h-[76px] text-[13.5px]" value={d.description || ""} onChange={(e) => change({ description: e.target.value })} placeholder={t("Description")} aria-label={t("Description")} />

          <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-1 text-[12.5px] font-semibold text-ink-soft">
            <ChevronDown size={15} className={cx("transition", more && "rotate-180")} />{t("Finish, how to use, ingredients")}
          </button>
          {more && (
            <div className="grid gap-2">
              <input className="field h-10 text-[13.5px]" value={d.finish || ""} onChange={(e) => change({ finish: e.target.value })} placeholder={t("Finish")} aria-label={t("Finish")} />
              <textarea className="field min-h-[64px] text-[13.5px]" value={d.howToUse || ""} onChange={(e) => change({ howToUse: e.target.value })} placeholder={t("How to use")} aria-label={t("How to use")} />
              <textarea className="field min-h-[64px] text-[13.5px]" value={d.ingredients || ""} onChange={(e) => change({ ingredients: e.target.value })} placeholder={t("Ingredients")} aria-label={t("Ingredients")} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-blush-soft p-3">
            <Toggle on={d.isNew !== false} onChange={(v) => change({ isNew: v })} label={t("New")} />
            <Toggle on={!!d.isLimited} onChange={(v) => change({ isLimited: v })} label={t("Limited edition")} />
            <Toggle on={!!d.isFeatured} onChange={(v) => change({ isFeatured: v })} label={t("Bestseller")} />
            <Toggle on={!!d.isSet} onChange={(v) => change({ isSet: v })} label={t("Value set")} />
          </div>
          {d.isSet && (
            <label className="grid gap-1">
              <span className="px-0.5 text-[12px] font-semibold text-ink-mute">{t("What's inside (one piece per line)")}</span>
              <textarea className="field min-h-[84px] text-[13px]" value={(d.setItems || []).join("\n")} onChange={(e) => change({ setItems: e.target.value.split("\n") })} />
            </label>
          )}
        </fieldset>

        <div className="mt-auto flex items-center gap-1 border-t border-ink/10 pt-3">
          {item.images.length > 1 && <button type="button" disabled={locked} onClick={onSplit} className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-ink-soft hover:bg-blush-soft" title={t("Split into single photos")}><Split size={15} /><span className="hidden sm:inline">{t("Split")}</span></button>}
          {aiReady && <button type="button" disabled={locked} onClick={onRedo} className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-ink-soft hover:bg-blush-soft" title={item.status === "filled" ? t("Ask the AI again (costs one more request)") : t("Fill with AI")}>
            {item.status === "filled" ? <RotateCcw size={15} /> : <WandSparkles size={15} />}<span className="hidden sm:inline">{item.status === "filled" ? t("Again") : t("AI")}</span>
          </button>}
          <button type="button" disabled={locked} onClick={onRemove} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-mute hover:bg-red-50 hover:text-red-700" aria-label={t("Remove")}><Trash2 size={15} /></button>
          <button type="button" disabled={!isReady} onClick={async () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = undefined; await save(); } onPublish(); }} className="btn-pink btn-sm ms-auto"><Send size={14} />{t("Publish")}</button>
        </div>
      </div>
    </article>
  );
}
