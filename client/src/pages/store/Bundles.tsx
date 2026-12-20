import { useState } from "react";
import { Link, useParams } from "wouter";
import { motion } from "framer-motion";
import { BadgeCheck, Banknote, ChevronRight, RefreshCw, ShoppingBag } from "lucide-react";
import type { Bundle } from "@shared/types";
import { BundleCard, BundleFan, SavingBar, useAddBundle } from "@/components/product/BundleCard";
import { ProductVisual } from "@/components/product/ProductCard";
import { Empty, Spinner } from "@/components/ui/basics";
import { usePageTitle } from "@/components/layout/StoreLayout";
import { cx, money } from "@/lib/format";
import { useBundles, useSettings } from "@/lib/queries";
import { useQuery } from "@tanstack/react-query";

/** Every saving bundle, with a row of chips to narrow by kind (Makeup, Skincare...). */
export function Bundles() {
  usePageTitle("Saving bundles");
  const { data, isLoading } = useBundles();
  const [tag, setTag] = useState("");
  const tags = [...new Set((data || []).map((b) => b.tag).filter(Boolean))];
  const shown = (data || []).filter((b) => !tag || b.tag === tag);
  return (
    <div className="pb-16">
      <div className="relative overflow-hidden bg-[linear-gradient(165deg,#FAD3E4_0%,#FCE4EE_60%,#FFF6FA_100%)]">
        <div className="wrap py-9 sm:py-14">
          <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-[#A8336A]">Bundle and save</p>
          <h1 className="mt-2 text-[2.6rem] font-semibold leading-none sm:text-[4rem]">Saving bundles</h1>
          <p className="mt-3 max-w-xl text-[15px] text-ink-soft">Sets we put together from the pieces you love, at one price that costs less than buying them one by one.</p>
          {tags.length > 1 && (
            <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <button onClick={() => setTag("")} className={cx("chip", !tag && "chip-on")}>All</button>
              {tags.map((t) => <button key={t} onClick={() => setTag(t)} className={cx("chip", tag === t && "chip-on")}>{t}</button>)}
            </div>
          )}
        </div>
      </div>
      <div className="wrap mt-7">
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton aspect-[4/5]" />)}</div>
        ) : !shown.length ? (
          <Empty title="New bundles are on their way" text="We are putting new sets together. Check back very soon."><Link href="/shop" className="btn-pink">Shop all makeup</Link></Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {shown.map((b, i) => (
              <motion.div key={b.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: Math.min(i, 6) * 0.06 }}>
                <BundleCard bundle={b} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One bundle: the pieces fanned open, what is inside, and the saving. */
export function BundlePage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { data: b, isLoading, isError } = useQuery<Bundle>({ queryKey: [`/api/bundles/${slug}`], retry: false });
  usePageTitle(b?.name);
  const cur = useSettings()?.currency || "₪";
  const add = useAddBundle();
  const [added, setAdded] = useState(false);

  if (isLoading) return <div className="wrap py-20 text-center"><Spinner className="text-pink" /></div>;
  if (isError || !b) {
    return <div className="wrap py-14"><Empty title="This bundle is no longer available" text="It may have sold out. See our other sets."><Link href="/bundles" className="btn-pink">See all bundles</Link></Empty></div>;
  }
  const soldOut = b.available <= 0;
  const pct = b.value ? Math.round((b.saving / b.value) * 100) : 0;
  const buy = (e: React.MouseEvent) => { if (soldOut) return; add(b, e); setAdded(true); setTimeout(() => setAdded(false), 1400); };
  const perks = [
    { icon: BadgeCheck, text: "100% original" },
    { icon: Banknote, text: "Cash on delivery" },
    { icon: RefreshCw, text: "Exchange within one day" },
  ];

  return (
    <div className="pb-28 lg:pb-16">
      <nav className="wrap flex items-center gap-1 overflow-hidden whitespace-nowrap py-4 text-[13px] text-ink-mute" aria-label="Breadcrumb">
        <Link href="/bundles" className="hover:text-pink">Bundles</Link><ChevronRight size={13} /><span className="truncate text-ink-soft">{b.name}</span>
      </nav>
      <div className="wrap grid gap-7 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}
            className="relative aspect-square overflow-hidden rounded-blob bg-[radial-gradient(circle_at_50%_40%,#FFFFFF_0%,#FDE4EE_55%,#F6C3D9_100%)] [--fan-r:9deg] [--fan-x:30%]">
            <BundleFan items={b.items} image={b.image} big />
            {b.saving > 0 && <span className="absolute left-4 top-4 z-20 rounded-full bg-[#A8336A] px-3.5 py-1.5 text-[13px] font-bold text-white">Save {money(b.saving, cur)} · {pct}%</span>}
          </motion.div>
        </div>

        <div>
          {b.tag && <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-pink">{b.tag}</p>}
          <h1 className="mt-1 text-[2.3rem] font-semibold leading-[1.02] sm:text-[3.1rem]">{b.name}</h1>
          <p className="price mt-4 text-[2rem] leading-none">
            {money(b.price, cur)}
            {b.value > b.price && <s className="ml-2.5 text-lg font-normal text-ink-mute">{money(b.value, cur)}</s>}
          </p>
          <div className="mt-4 max-w-md"><SavingBar bundle={b} currency={cur} /></div>
          {b.description && <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{b.description}</p>}

          <div className="mt-6 rounded-3xl bg-white p-4 sm:p-5">
            <p className="mb-3 font-display text-xl font-semibold">What's inside</p>
            <ul className="grid gap-3">
              {b.items.map((it, i) => (
                <motion.li key={`${it.shadeId}-${i}`} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.07 }}>
                  <Link href={`/product/${it.slug}${it.hasShades ? `?shade=${it.shadeId}` : ""}`} className="flex items-center gap-3 rounded-2xl p-1.5 transition hover:bg-blush-soft">
                    <ProductVisual image={it.image} art={it.art} color={it.shadeHex || undefined} className="h-16 w-14 shrink-0 rounded-xl" />
                    <span className="min-w-0 flex-1">
                      {it.brandName && <span className="block text-[12px] font-semibold text-pink">{it.brandName}</span>}
                      <span className="block truncate text-[14.5px] font-medium">{it.name}</span>
                      {it.hasShades && it.shadeName && (
                        <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-ink-mute">
                          {it.shadeHex && <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: it.shadeHex }} />}{it.shadeName}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-end text-[13px] text-ink-mute">{it.qty > 1 && <b className="me-1 text-ink">×{it.qty}</b>}<s>{money(it.price * it.qty, cur)}</s></span>
                  </Link>
                </motion.li>
              ))}
            </ul>
          </div>

          <button onClick={buy} disabled={soldOut} className="btn-pink mt-6 hidden w-full text-[16px] lg:flex">
            {soldOut ? "Sold out" : added ? "Added to bag" : <><ShoppingBag size={19} />Add the bundle<span className="price ml-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[14px]">{money(b.price, cur)}</span></>}
          </button>
          {!soldOut && b.available <= 3 && <p className="mt-3 text-[13px] font-semibold text-pink-deep">Only {b.available} left</p>}
          <ul className="mt-5 grid grid-cols-3 gap-2">
            {perks.map((p) => <li key={p.text} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white px-2 py-3 text-center text-[12.5px] font-medium text-ink-soft"><p.icon size={18} className="text-pink" />{p.text}</li>)}
          </ul>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-ink/10 bg-milk/95 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl lg:hidden">
        <p className="price shrink-0 text-[1.2rem] leading-none">{money(b.price, cur)}{b.value > b.price && <s className="mt-0.5 block text-[12px] font-normal text-ink-mute">{money(b.value, cur)}</s>}</p>
        <button onClick={buy} disabled={soldOut} className="btn-pink flex-1 px-4">{soldOut ? "Sold out" : added ? "Added to bag" : <><ShoppingBag size={18} />Add the bundle</>}</button>
      </div>
    </div>
  );
}
