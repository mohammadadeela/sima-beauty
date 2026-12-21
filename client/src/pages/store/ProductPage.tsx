import { useEffect, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { motion } from "framer-motion";
import { Check, ChevronRight, ShoppingBag, X } from "lucide-react";
import type { Bundle, Product, Review } from "@shared/types";
import { BundleCard } from "@/components/product/BundleCard";
import { ProductArt } from "@/components/brand/ProductArt";
import { TrustRow } from "@/components/product/TrustRow";
import { ProductVisual, Rail, WishButton } from "@/components/product/ProductCard";
import { Accordion, Empty, Qty, Rating, Spinner } from "@/components/ui/basics";
import { usePageTitle } from "@/components/layout/StoreLayout";
import { api } from "@/lib/api";
import { cx, dateOnly, finalPrice, firstAvailable, hasShades, money, onSale } from "@/lib/format";
import { useMe, useProduct, useProducts, useSettings } from "@/lib/queries";
import { toast, useBag, usePrefs, useUi } from "@/lib/store";
import { burstHearts } from "@/components/ui/HeartBurst";
import { AutoplayVideo } from "@/components/ui/AutoplayVideo";

const posterOf = (url: string) => url.replace(/\.\w+$/, ".jpg");

export default function ProductPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { data, isLoading, isError } = useProduct(slug);
  usePageTitle(data ? `${data.product.name}${data.product.brandName ? ` by ${data.product.brandName}` : ""}` : undefined);

  if (isLoading) {
    return (
      <div className="wrap grid gap-8 py-8 lg:grid-cols-2">
        <div className="skeleton aspect-square" />
        <div className="grid content-start gap-4"><div className="skeleton h-8 w-1/3" /><div className="skeleton h-14 w-3/4" /><div className="skeleton h-40" /></div>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="wrap py-14">
        <Empty title="This product is no longer available" text="It may have sold out or been removed."><Link href="/shop" className="btn-pink">Browse all makeup</Link></Empty>
      </div>
    );
  }
  return <Details key={data.product.id} product={data.product} reviews={data.reviews} related={data.related} bundles={data.bundles || []} />;
}

function Details({ product, reviews, related, bundles }: { product: Product; reviews: Review[]; related: Product[]; bundles: Bundle[] }) {
  const settings = useSettings();
  const cur = settings?.currency || "₪";
  const wantedShade = Number(new URLSearchParams(useSearch()).get("shade"));
  // null: the shopper cleared the shade (the ⊗ on the chosen tile) and must pick one again
  const [shadeId, setShadeId] = useState<number | null | undefined>(() => product.shades.find((s) => s.id === wantedShade)?.id ?? firstAvailable(product)?.id);
  const [photo, setPhoto] = useState(0);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const add = useBag((s) => s.add);
  const openBag = useUi((s) => s.setBag);
  const pushRecent = usePrefs((s) => s.pushRecent);
  const recentIds = usePrefs((s) => s.recent).filter((id) => id !== product.id);
  const recent = useProducts({ ids: recentIds.join(",") }, recentIds.length > 0);

  useEffect(() => { pushRecent(product.id); }, [product.id, pushRecent]);

  const shaded = hasShades(product);
  const shade = shaded ? (shadeId === null ? undefined : product.shades.find((s) => s.id === shadeId) || product.shades[0]) : product.shades[0];
  const needShade = shaded && !shade;
  const stock = shade?.stock ?? 0;
  const soldOut = !needShade && stock <= 0;
  const low = !!shade && settings?.lowStockOn && !soldOut && stock <= settings.lowStockAt;
  const photos = [...(shade?.image ? [shade.image] : []), ...product.images];
  // the videos come right after the first photo, so they are seen without scrolling the thumbnails
  const media: { src: string; video: boolean }[] = [
    ...photos.slice(0, 1).map((src) => ({ src, video: false })),
    ...(product.videos || []).map((src) => ({ src, video: true })),
    ...photos.slice(1).map((src) => ({ src, video: false })),
  ];
  const current = media[Math.min(photo, media.length - 1)];
  const mainPhoto = current && !current.video ? current.src : current ? undefined : photos[0];

  const addToBag = (e: React.MouseEvent) => {
    if (needShade) {
      toast("Pick a shade first");
      document.getElementById("shade-picker")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!shade || soldOut) return;
    burstHearts(e, shade.hex || undefined);
    add(shade.id, Math.min(qty, stock));
    setAdded(true);
    setTimeout(() => { openBag(true); setAdded(false); }, 650);
  };

  const buyLabel = needShade ? "Pick a shade" : soldOut ? "Sold out" : added ? (
    <span className="flex animate-pop items-center gap-2"><Check size={19} />Added to bag</span>
  ) : (
    <><ShoppingBag size={19} className="shrink-0 max-[379px]:hidden" /><span className="whitespace-nowrap">Add to bag</span><span className="price ml-1 shrink-0 whitespace-nowrap rounded-full bg-white/20 px-2.5 py-0.5 text-[14px]">{money(finalPrice(product) * qty, cur)}</span></>
  );


  return (
    <div className="pb-28 lg:pb-16">
      <nav className="wrap flex items-center gap-1 overflow-hidden whitespace-nowrap py-4 text-[13px] text-ink-mute" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:text-pink">Shop</Link>
        {product.categoryName && <><ChevronRight size={13} /><Link href={`/shop?category=${product.categorySlug}`} className="hover:text-pink">{product.categoryName}</Link></>}
        <ChevronRight size={13} /><span className="truncate text-ink-soft">{product.name}</span>
      </nav>

      <div className="wrap grid gap-7 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
        {/* Gallery */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <motion.div key={current?.src || shade?.hex} initial={{ opacity: 0.4, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }} className="relative">
            {current?.video ? (
              <div className="relative aspect-square w-full overflow-hidden rounded-blob bg-blush-soft sm:aspect-[5/4] lg:aspect-square">
                <AutoplayVideo src={current.src} poster={posterOf(current.src)} className="pointer-events-none h-full w-full object-cover" />
              </div>
            ) : (
              <ProductVisual image={mainPhoto} art={product.art} color={shade?.hex || undefined} className="aspect-square w-full rounded-blob sm:aspect-[5/4] lg:aspect-square" artClass="animate-floaty !h-[78%]" />
            )}
            <div className="absolute left-4 top-4 flex flex-col items-start gap-1.5">
              {product.isLimited && <span className="tag-limited">Limited edition</span>}
              <div className="flex gap-1.5">
                {onSale(product) && <span className="tag bg-pink text-white">Sale</span>}
                {product.isNew && <span className="tag bg-ink text-milk">New</span>}
              </div>
            </div>
            <WishButton id={product.id} className="absolute right-4 top-4 !h-11 !w-11" />
          </motion.div>
          {media.length > 1 && (
            <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto">
              {media.map((m, i) => (
                <button key={m.src} onClick={() => setPhoto(i)} className={cx("h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 bg-blush-soft transition", i === photo ? "border-pink" : "border-transparent opacity-70 hover:opacity-100")} aria-label={m.video ? `Video ${i + 1}` : `Photo ${i + 1}`}>
                  {m.video
                    ? <AutoplayVideo src={m.src} poster={posterOf(m.src)} className="pointer-events-none h-full w-full object-cover" />
                    : <img src={m.src} alt="" className="h-full w-full object-cover" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Buy box */}
        <div>
          {product.brandName && <Link href={`/shop?brand=${product.brandSlug}`} className="text-[14px] font-semibold text-pink hover:underline">{product.brandName}</Link>}
          <h1 className="mt-1 text-[2.3rem] font-semibold leading-[1.02] sm:text-[3.1rem]">{product.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Rating value={product.rating} count={product.reviewCount} size={14} />
            {product.finish && <span className="tag bg-blush text-ink-soft">{product.finish}</span>}
          </div>
          <p className="price mt-4 text-[2rem] leading-none">
            {money(finalPrice(product), cur)}
            {onSale(product) ? <s className="ml-2.5 text-lg font-normal text-ink-mute">{money(product.price, cur)}</s>
              : product.isSet && product.setValue && product.setValue > finalPrice(product) ? <s className="ml-2.5 text-lg font-normal text-ink-mute">{money(product.setValue, cur)}</s> : null}
          </p>

          {product.isLimited && (
            <div className="mt-5 flex items-center gap-3 rounded-2xl bg-[linear-gradient(110deg,#FCE1ED,#FFF3F8)] px-4 py-3 ring-1 ring-[#B3125C]/15">
              <span className="tag-limited shrink-0">Limited edition</span>
              <p className="text-[13.5px] leading-snug text-ink-soft">A limited run. Once it sells out, it won't be back.</p>
            </div>
          )}

          {product.isSet && (
            <div className="mt-5 rounded-3xl bg-white p-4 ring-1 ring-[#B3125C]/10 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-xl font-semibold">What's inside</p>
                <span className="rounded-full bg-[#B3125C]/10 px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#B3125C]">{product.setItems?.length ? `${product.setItems.length} pieces in one box` : "Value set"}</span>
              </div>
              {!!product.setItems?.length && (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {product.setItems.map((it, i) => (
                    <motion.li key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }}
                      className="flex items-start gap-2.5 rounded-2xl bg-blush-soft px-3 py-2.5 text-[13.5px] leading-snug">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#B3125C] text-[10.5px] font-bold text-white">{i + 1}</span>{it}
                    </motion.li>
                  ))}
                </ul>
              )}
              {product.setValue != null && product.setValue > finalPrice(product) && (
                <div className="mt-4">
                  <div className="flex h-2 overflow-hidden rounded-full bg-[#B3125C]/15"><span className="h-full rounded-full bg-gradient-to-r from-pink to-[#B3125C]" style={{ width: `${Math.round((finalPrice(product) / product.setValue) * 100)}%` }} /></div>
                  <p className="mt-1.5 flex justify-between text-[12.5px] font-semibold text-ink-mute">
                    <span>Worth {money(product.setValue, cur)} one by one</span><span className="text-[#B3125C]">You save {money(product.setValue - finalPrice(product), cur)}</span>
                  </p>
                </div>
              )}
            </div>
          )}

          {shaded && (
            <div id="shade-picker" className="mt-6 scroll-mt-28">
              <p className="flex items-baseline gap-1.5 text-[15px] text-ink-mute">
                Shade:<span className="text-[17px] text-ink-soft">{shade?.name || "pick one"}</span>
                {shade && soldOut && <span className="ml-1 text-[13px] font-semibold text-pink-deep">Sold out</span>}
                <span className="ml-auto text-[12.5px]">{product.shades.length} shades</span>
              </p>
              <div className="no-scrollbar -mx-4 mt-3 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                {product.shades.map((s) => {
                  const on = s.id === shade?.id, out = s.stock <= 0;
                  return (
                    <div key={s.id} className="relative w-[29%] shrink-0 snap-start sm:w-[122px]">
                      <button
                        type="button" onClick={() => { setShadeId(s.id); setPhoto(0); setQty(1); }}
                        aria-label={`${s.name}${out ? ", sold out" : ""}`} aria-pressed={on}
                        className={cx("block w-full rounded-[14px] border-2 bg-white p-1.5 text-center transition",
                          on ? "border-ink shadow-[0_10px_24px_-16px_rgba(45,15,36,.7)]" : "border-transparent hover:border-ink/20")}
                      >
                        <span className={cx("relative block aspect-square overflow-hidden rounded-[10px] bg-blush-soft", out && "opacity-40")}>
                          {s.image ? <img src={s.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                            : <span className="flex h-full w-full items-center justify-center" style={{ background: `linear-gradient(160deg, #fff 0%, ${s.hex || "#f3d6e1"}33 100%)` }}>
                                <ProductArt kind={product.art} color={s.hex || undefined} className="h-[88%]" />
                              </span>}
                          {/* sold out: struck through corner to corner */}
                          {out && <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><line x1="100" y1="0" x2="0" y2="100" stroke="#2D0F24" strokeOpacity=".55" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></svg>}
                        </span>
                        <span className={cx("mt-1.5 block truncate px-0.5 pb-0.5 text-[13.5px]", on ? "font-bold text-ink" : out ? "text-ink-mute/70" : "text-ink-soft")}>{s.name}</span>
                      </button>
                      {on && (
                        <button type="button" onClick={() => setShadeId(null)} aria-label="Clear the shade"
                          className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-ink shadow-[0_2px_8px_rgba(45,15,36,.25)] ring-1 ring-ink/70">
                          <X size={14} strokeWidth={2.6} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {low && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-[13px] font-semibold text-pink-deep"><span className="h-2 w-2 animate-pulse rounded-full bg-pink" />Only {stock} left in this shade</p>}

          <div className="mt-6 hidden gap-3 lg:flex">
            <Qty value={qty} max={Math.min(stock, 20) || 1} onChange={(n) => setQty(Math.max(1, n))} />
            <button onClick={addToBag} disabled={soldOut} className="btn-pink flex-1 text-[16px]">{buyLabel}</button>
          </div>

          {settings?.bundleOn && settings.bundleQty > 1 && (
            <p className="mt-4 rounded-2xl border border-dashed border-pink/40 bg-blush-soft px-4 py-3 text-[14px] text-ink-soft">
              Buy any <b className="text-ink">{settings.bundleQty} products</b> and save <b className="text-pink-deep">{settings.bundlePercent}%</b> on your whole bag.
            </p>
          )}

          <TrustRow className="mt-5" />

          <div className="mt-6 border-t border-ink/10">
            {product.description && <Accordion title="About this product" defaultOpen>{product.description}</Accordion>}
            {product.howToUse && <Accordion title="How to use">{product.howToUse}</Accordion>}
            {product.ingredients && <Accordion title="Ingredients">{product.ingredients}</Accordion>}
            <Accordion title="Delivery">
              {[...(settings?.shippingPolicy.slice(0, 2) || []), ...(settings?.exchangePolicy.slice(0, 2) || [])].join("\n")}
            </Accordion>
          </div>
        </div>
      </div>

      {bundles.length > 0 && (
        <section className="wrap mt-14">
          <div className="rounded-blob bg-[linear-gradient(165deg,#FAD3E4_0%,#FCE4EE_60%,#FFF1F7_100%)] p-4 sm:p-7">
            <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-[#B3125C]">Pay less for more</p>
            <h2 className="mt-1.5 text-[1.9rem] font-semibold leading-none sm:text-[2.4rem]">Get it in a bundle</h2>
            <div className="no-scrollbar -mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:px-0 lg:grid-cols-3">
              {bundles.slice(0, 3).map((b) => <div key={b.id} className="w-[80%] shrink-0 snap-start sm:w-auto"><BundleCard bundle={b} /></div>)}
            </div>
          </div>
        </section>
      )}

      <Reviews product={product} reviews={reviews} />

      <div className="mt-14 space-y-14">
        <Rail title="You may also love" products={related} />
        {recent.data && recent.data.length > 0 && <Rail title="Recently viewed" products={recent.data} />}
      </div>

      {/* Mobile buy bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2.5 border-t border-ink/10 bg-milk/95 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 sm:gap-3 sm:backdrop-blur-xl lg:hidden">
        <Qty value={qty} max={Math.min(stock, 20) || 1} onChange={(n) => setQty(Math.max(1, n))} />
        <button onClick={addToBag} disabled={soldOut} className="btn-pink min-w-0 flex-1 gap-1.5 whitespace-nowrap px-3.5">{buyLabel}</button>
      </div>
    </div>
  );
}

function Reviews({ product, reviews }: { product: Product; reviews: Review[] }) {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [name, setName] = useState(me?.name || "");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/products/${product.id}/reviews`, { body: { name, rating, comment } });
      setSent(true); setOpen(false);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="wrap mt-14">
      <div className="rounded-blob bg-blush-soft p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[2rem] font-semibold leading-none sm:text-[2.5rem]">Reviews</h2>
            <div className="mt-2">{product.reviewCount ? <Rating value={product.rating} count={product.reviewCount} size={15} /> : <p className="text-[14.5px] text-ink-soft">No reviews yet. Tried it? Tell others what you think.</p>}</div>
          </div>
          {sent ? <p className="flex items-center gap-2 text-[14px] font-semibold text-pink-deep"><Check size={16} />Thank you. Your review will appear once approved.</p>
            : !open && <button onClick={() => setOpen(true)} className="btn-ink btn-sm">Write a review</button>}
        </div>
        {open && (
          <form onSubmit={submit} className="mt-5 grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-2 sm:p-5">
            <div>
              <span className="label">Your rating</span>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} out of 5`} className={cx("flex h-10 w-10 items-center justify-center rounded-full text-[15px] font-bold transition", n <= rating ? "bg-pink text-white" : "bg-blush text-ink-mute")}>{n}</button>
                ))}
              </div>
            </div>
            <div><label className="label" htmlFor="rv-name">Your name</label><input id="rv-name" className="field" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="rv-text">Your review</label><textarea id="rv-text" className="field" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={800} placeholder="How did it feel? How long did it last?" /></div>
            <div className="flex gap-2 sm:col-span-2"><button className="btn-pink btn-sm" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Send review"}</button><button type="button" onClick={() => setOpen(false)} className="btn-line btn-sm">Cancel</button></div>
          </form>
        )}
        {reviews.length > 0 && (
          <ul className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {reviews.map((r) => (
              <li key={r.id} className="rounded-3xl bg-white p-5">
                <Rating value={r.rating} />
                {r.comment && <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">{r.comment}</p>}
                <p className="mt-3 text-[13px] font-semibold">{r.name} <span className="ml-1 font-normal text-ink-mute">{dateOnly(r.createdAt)}</span></p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
