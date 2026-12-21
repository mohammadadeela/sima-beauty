import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { BadgePercent, Check, Eye, Flame, Gift, Heart, Layers, Plus, Sparkles, Trash2, Truck, Users, X } from "lucide-react";
import type { BagSuggestion, OfferState, Quote, Settings, SuggestReason, Zone } from "@shared/types";
import { deliverySaving, offerPrice, offerSummary } from "@shared/delivery";
import { ProductVisual } from "@/components/product/ProductCard";
import { Drawer, Empty, Qty } from "@/components/ui/basics";
import { cx, finalPrice, firstAvailable, money } from "@/lib/format";
import { lastZoneId, markSuggestionsSeen, useBagSuggestions, useQuote, useSettings } from "@/lib/queries";
import { useBag, useUi } from "@/lib/store";

/** The offers: how close the bag is to each one, and — because an order gets ONE offer —
 *  a way to pick between the ones already unlocked. Used in the bag and at checkout.
 *  zone: the delivery area she picked, so the delivery row says exactly what she gets there. */
export function Rewards({ quote, settings, compact, zone }: { quote: Quote; settings: Settings; compact?: boolean; zone?: Zone | null }) {
  const setOffer = useBag((s) => s.setOffer);
  const cur = settings.currency;
  const offers = quote.offers || [];
  const open = offers.filter((o) => o.unlocked);
  const choose = open.length > 1;
  const sum = offerSummary(settings);
  const prizeOf = (z: Zone) => (offerPrice(z) === 0 ? "free delivery" : `${money(deliverySaving(z), cur)} off delivery`);
  const prize = zone ? prizeOf(zone) : sum.free.length ? "free delivery" : sum.off[0] ? prizeOf(sum.off[0]) : "free delivery";
  const gift = settings.giftText;

  const text = (o: OfferState): string => {
    if (o.id === "delivery") return o.unlocked ? `${prize[0].toUpperCase()}${prize.slice(1)}` : `Add ${money(o.remaining, cur)} more for ${prize}`;
    if (o.id === "gift") return o.unlocked ? `${gift} with your order` : `Add ${money(o.remaining, cur)} more to get a ${gift.toLowerCase()}`;
    return o.unlocked ? `${settings.bundlePercent}% off your items\u00a0(−\u2060${money(o.saving, cur)})` : `Add ${o.remaining} more ${o.remaining === 1 ? "item" : "items"} to save ${settings.bundlePercent}%`;
  };
  // before an area is picked, the free-delivery row says which areas get money off instead
  const note = !zone && sum.free.length && sum.off.length ? sum.off.map((z) => `${z.name}: ${money(deliverySaving(z), cur)} off delivery`).join(" · ") : "";
  const Icon = { delivery: Truck, gift: Gift, bundle: Layers } as const;

  // a short burst of confetti the moment an offer is reached (not when the bag opens with it reached)
  const reached = open.map((o) => o.id).join(",");
  const before = useRef<string | null>(null);
  const [party, setParty] = useState(0);
  useEffect(() => {
    const had = before.current;
    before.current = reached;
    if (had !== null && reached.split(",").some((id) => id && !had.split(",").includes(id))) setParty((n) => n + 1);
  }, [reached]);
  useEffect(() => { if (!party) return; const t = setTimeout(() => setParty(0), 2200); return () => clearTimeout(t); }, [party]);

  if (!offers.length) return null;
  return (
    <div className={cx("relative rounded-3xl bg-blush-soft", compact ? "p-2.5" : "p-3.5")}>
      {party > 0 && (
        <div key={party} className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
          {Array.from({ length: 22 }).map((_, i) => (
            <span key={i} className="offer-confetti" style={{
              left: `${6 + ((i * 41) % 88)}%`, background: ["#E8257D", "#FFB703", "#2D0F24", "#7BD0C0", "#FF8FB8", "#C9A6D8"][i % 6],
              animationDelay: `${(i % 7) * 45}ms`, ["--dx" as any]: `${((i * 37) % 90) - 45}px`, ["--rot" as any]: `${(i * 67) % 360}deg`, borderRadius: i % 3 === 0 ? "50%" : "2px",
            }} />
          ))}
        </div>
      )}
      {choose && <p className="mb-1.5 px-1.5 text-[12px] font-semibold text-ink-soft">One offer per order. Pick yours:</p>}
      <div className="grid gap-1">
        {offers.map((o) => {
          const I = Icon[o.id];
          const applied = quote.appliedOffer === o.id;
          const pick = o.unlocked && choose;
          const body = (
            <>
              <p className={cx("flex items-start gap-2 text-[13px] leading-snug", o.unlocked ? "font-semibold text-ink" : "font-medium text-ink-soft")}>
                <I size={15} className={cx("mt-px shrink-0", o.unlocked && "text-pink-deep")} />
                <span className="min-w-0 flex-1">
                  {text(o)}
                  {o.id === "delivery" && note && <span className="mt-0.5 block text-[11.5px] font-medium text-ink-mute">{note}</span>}
                </span>
                {pick && (applied
                  ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pink px-2 py-0.5 text-[10.5px] font-bold text-white"><Check size={11} strokeWidth={3} />Applied</span>
                  : <span className="shrink-0 text-[11.5px] font-semibold text-pink underline underline-offset-2">Use this</span>)}
              </p>
              {!(o.unlocked && !applied && choose) && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
                  <motion.div className={cx("h-full rounded-full", o.unlocked ? "bg-pink" : "bg-gradient-to-r from-blush-deep to-pink-glow")}
                    initial={false} animate={{ width: `${Math.min(Math.max(o.progress, 0.04), 1) * 100}%` }} transition={{ duration: 0.5 }} />
                </div>
              )}
            </>
          );
          return pick ? (
            <button key={o.id} type="button" onClick={() => setOffer(o.id)} aria-pressed={applied}
              className={cx("block w-full rounded-2xl px-2 py-2 text-left transition", applied ? "bg-white shadow-sm" : "hover:bg-white/60")}>{body}</button>
          ) : <div key={o.id} className="px-2 py-1.5">{body}</div>;
        })}
      </div>
    </div>
  );
}

export function BagLines({ quote, currency }: { quote: Quote; currency: string }) {
  const setQty = useBag((s) => s.setQty);
  const remove = useBag((s) => s.remove);
  const setBundleQty = useBag((s) => s.setBundleQty);
  return (
    <ul className="divide-y divide-ink/10">
      <AnimatePresence initial={false}>
        {(quote.bundles || []).map((b) => (
          <motion.li key={`b${b.bundleId}`} layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="flex gap-3.5 py-4">
            <Link href={`/bundle/${b.slug}`} className="grid h-[92px] w-[76px] shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-2xl bg-blush-soft p-0.5">
              {b.image ? <img src={b.image} alt="" className="col-span-2 row-span-2 h-full w-full rounded-[0.9rem] object-cover" />
                : b.items.slice(0, 4).map((it, i) => <ProductVisual key={i} image={it.image} art={it.art} className={cx("h-full w-full rounded-[0.7rem]", b.items.length === 1 && "col-span-2 row-span-2")} />)}
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#B3125C]">Bundle · {b.items.length} pieces</p>
              <Link href={`/bundle/${b.slug}`} className="truncate text-[14.5px] font-medium">{b.name}</Link>
              <p className="mt-0.5 line-clamp-1 text-[12.5px] text-ink-mute">{b.items.map((i) => i.name).join(" + ")}</p>
              <div className="mt-auto flex items-center justify-between pt-1.5">
                <Qty small value={b.qty} max={Math.max(1, Math.min(b.available, 10))} onChange={(n) => setBundleQty(b.bundleId, n)} />
                <p className="price text-[15px]">
                  {money(b.price * b.qty, currency)}
                  {b.value > b.price && <s className="ml-1.5 text-[12px] font-normal text-ink-mute">{money(b.value * b.qty, currency)}</s>}
                </p>
              </div>
            </div>
            <button onClick={() => setBundleQty(b.bundleId, 0)} className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-full text-ink-mute hover:bg-blush hover:text-pink" aria-label={`Remove ${b.name}`}>
              <Trash2 size={15} />
            </button>
          </motion.li>
        ))}
        {quote.lines.map((l) => (
          <motion.li key={l.shadeId} layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="flex gap-3.5 py-4">
            <Link href={`/product/${l.slug}?shade=${l.shadeId}`}>
              <ProductVisual image={l.image} art={l.art} color={l.shadeHex} className="h-[92px] w-[76px] shrink-0 rounded-2xl" />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-[12px] font-semibold text-pink">{l.brandName}</p>
              <Link href={`/product/${l.slug}?shade=${l.shadeId}`} className="truncate text-[14.5px] font-medium">{l.name}</Link>
              {l.hasShades && (
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-mute">
                  {l.shadeHex && <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: l.shadeHex }} />}{l.shadeName}
                </p>
              )}
              <div className="mt-auto flex items-center justify-between pt-1.5">
                <Qty small value={l.qty} max={Math.min(l.stock, 20)} onChange={(n) => setQty(l.shadeId, n)} />
                <p className="price text-[15px]">
                  {money(l.price * l.qty, currency)}
                  {l.compareAt && <s className="ml-1.5 text-[12px] font-normal text-ink-mute">{money(l.compareAt * l.qty, currency)}</s>}
                </p>
              </div>
            </div>
            <button onClick={() => remove(l.shadeId)} className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-full text-ink-mute hover:bg-blush hover:text-pink" aria-label={`Remove ${l.name}`}>
              <Trash2 size={15} />
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

/** Why a product is suggested, in a few words (the server lists the reasons strongest first). */
const REASONS: Record<Exclude<SuggestReason, "delivery">, { text: string; icon: typeof Heart }> = {
  wishlist: { text: "Your favourite", icon: Heart },
  together: { text: "Bought together", icon: Users },
  completes: { text: "Pairs well", icon: Sparkles },
  viewed: { text: "You viewed it", icon: Eye },
  popular: { text: "Best seller", icon: Flame },
  sale: { text: "On sale", icon: BadgePercent },
  new: { text: "Just landed", icon: Sparkles },
};

/** One suggested product. The plus adds it right here; with several shades they are picked in the card. */
function SuggestCard({ s, cur, deliveryText }: { s: BagSuggestion; cur: string; deliveryText: string }) {
  const add = useBag((st) => st.add);
  const [picking, setPicking] = useState(false);
  const [added, setAdded] = useState(false);
  const p = s.product;
  const shades = p.shades.filter((x) => x.stock > 0);
  const first = shades[0] || firstAvailable(p);
  const reason = s.reasons[0];
  const r = reason === "delivery" ? { text: deliveryText, icon: Truck } : reason ? REASONS[reason] : null;
  const put = (shadeId: number) => {
    add(shadeId);
    setPicking(false);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };
  return (
    <div className="w-[138px] shrink-0 snap-start">
      <div className="relative">
        <Link href={`/product/${p.slug}`}>
          <ProductVisual image={p.images[0]} art={p.art} color={first?.hex} className="aspect-[4/5] w-full rounded-2xl" />
        </Link>
        {r && (
          <span className={cx("absolute left-1.5 top-1.5 inline-flex max-w-[calc(100%-12px)] items-center gap-1 rounded-full px-2 py-[3px] text-[10.5px] font-bold leading-none shadow-sm",
            reason === "delivery" || reason === "wishlist" ? "bg-pink text-white" : "bg-white/95 text-pink-deep")}>
            <r.icon size={11} strokeWidth={2.4} className="shrink-0" /><span className="truncate">{r.text}</span>
          </span>
        )}
        <AnimatePresence>
          {picking && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              className="absolute inset-x-1.5 bottom-1.5 rounded-2xl bg-white/95 p-1.5 shadow-lift">
              <p className="mb-1 px-0.5 text-[10.5px] font-semibold text-ink-mute">Pick a shade</p>
              <div className="flex flex-wrap gap-1">
                {shades.slice(0, 7).map((x) => (
                  <button key={x.id} type="button" onClick={() => put(x.id)} title={x.name} aria-label={`Add ${p.name}, ${x.name}`}
                    className="h-6 w-6 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(40,10,30,.15)] transition hover:scale-110" style={{ background: x.hex || "#f3d6e0" }} />
                ))}
                {shades.length > 7 && <Link href={`/product/${p.slug}`} className="flex h-6 items-center px-1 text-[11px] font-semibold text-pink">+{shades.length - 7}</Link>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="mt-1.5 flex items-start gap-1.5 px-0.5">
        <Link href={`/product/${p.slug}`} className="min-w-0 flex-1">
          {p.brandName && <p className="truncate text-[11px] font-semibold text-pink">{p.brandName}</p>}
          <p className="line-clamp-2 text-[12.5px] font-medium leading-tight">{p.name}</p>
          <p className="price mt-0.5 text-[13px]">
            {money(finalPrice(p), cur)}
            {p.salePrice != null && p.salePrice < p.price && <s className="ml-1 text-[11px] font-normal text-ink-mute">{money(p.price, cur)}</s>}
          </p>
        </Link>
        <button type="button" onClick={() => (shades.length > 1 ? setPicking((v) => !v) : first && put(first.id))}
          className={cx("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition", added ? "bg-pink text-white" : picking ? "bg-pink-deep text-white" : "bg-ink text-milk hover:bg-pink")}
          aria-label={shades.length > 1 ? `Choose a shade of ${p.name}` : `Add ${p.name} to bag`}>
          {added ? <Check size={16} strokeWidth={3} /> : picking ? <X size={15} /> : <Plus size={17} />}
        </button>
      </div>
    </div>
  );
}

export function BagDrawer() {
  const open = useUi((s) => s.bagOpen);
  const setBag = useUi((s) => s.setBag);
  const settings = useSettings();
  // the area she picked at her last checkout, so the offers speak of her own delivery
  const zoneId = useMemo(() => (open ? lastZoneId() : undefined), [open]);
  const { data: quote, isPlaceholderData, isError, refetch } = useQuote(zoneId);
  const lines = useBag((s) => s.lines);
  const bagBundles = useBag((s) => s.bundles) || [];
  const setQty = useBag((s) => s.setQty);
  const setBundleQty = useBag((s) => s.setBundleQty);
  const [location] = useLocation();
  const { data: suggestions } = useBagSuggestions(open, zoneId);
  useEffect(() => setBag(false), [location, setBag]);

  // If something sold out since it was added, quietly sync the bag with real stock.
  useEffect(() => {
    if (!quote || isPlaceholderData) return; // only trust a quote made for the current bag
    for (const line of lines) {
      const real = quote.lines.find((l) => l.shadeId === line.shadeId);
      if (!real) setQty(line.shadeId, 0);
      else if (real.qty !== line.qty) setQty(line.shadeId, real.qty);
    }
    for (const line of bagBundles) {
      const real = (quote.bundles || []).find((b) => b.bundleId === line.bundleId);
      if (!real) setBundleQty(line.bundleId, 0);
      else if (real.qty !== line.qty) setBundleQty(line.bundleId, real.qty);
    }
  }, [quote, isPlaceholderData]); // eslint-disable-line react-hooks/exhaustive-deps

  // what was shown counts once per opening, so the list rotates between visits
  const shown = useRef<string>("");
  useEffect(() => {
    if (!open) { shown.current = ""; return; }
    const ids = (suggestions || []).map((x) => x.product.id);
    if (ids.length && !shown.current) { shown.current = ids.join(","); markSuggestionsSeen(ids); }
  }, [open, suggestions]);

  const cur = settings?.currency || "₪";
  const zone = settings?.zones.find((z) => z.id === zoneId) || null;
  const sum = settings ? offerSummary(settings) : null;
  const deliveryPrize = zone ? (offerPrice(zone) === 0 ? "free delivery" : `${money(deliverySaving(zone), cur)} off delivery`)
    : sum && !sum.free.length && sum.off[0] ? `${money(deliverySaving(sum.off[0]), cur)} off delivery` : "free delivery";
  const inBag = new Set(quote?.lines.map((l) => l.productId));
  const picks = (suggestions || []).filter((x) => !inBag.has(x.product.id));
  const applied = quote?.appliedOffer;

  return (
    <Drawer open={open} onClose={() => setBag(false)} title={<>Your bag {quote?.itemCount ? <span className="font-sans text-[15px] font-medium text-ink-mute">({quote.itemCount})</span> : null}</>}>
      {!quote || !settings ? (
        <div className="p-5 text-center text-[15px] text-ink-soft">
          {isError ? <>We couldn't load your bag. <button onClick={() => refetch()} className="font-semibold text-pink underline">Try again</button></> : "Loading your bag…"}
        </div>
      ) : !quote.lines.length && !quote.bundles?.length ? (
        <div className="p-5">
          <Empty title="Your bag is empty" text="Find a shade you love and it will show up here.">
            <Link href="/shop" className="btn-pink">Start shopping</Link>
          </Empty>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5">
            <div className="pt-3 sm:pt-4"><Rewards quote={quote} settings={settings} compact zone={zone} /></div>
            <BagLines quote={quote} currency={cur} />
            {picks.length > 0 && (
              <section className="-mx-4 mt-1 border-t border-ink/10 pt-4 sm:-mx-5">
                <h3 className="mb-2.5 px-4 font-display text-[1.3rem] font-semibold leading-none sm:px-5">You may also like</h3>
                <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1 [scrollbar-width:none] sm:scroll-px-5 sm:px-5 [&::-webkit-scrollbar]:hidden">
                  {picks.map((x) => <SuggestCard key={x.product.id} s={x} cur={cur} deliveryText={deliveryPrize[0].toUpperCase() + deliveryPrize.slice(1)} />)}
                </div>
              </section>
            )}
          </div>
          <footer className="shrink-0 border-t border-ink/10 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5 sm:px-5 sm:pt-4">
            {quote.bundleDiscount > 0 && (
              <p className="mb-1 flex justify-between text-[14px] text-pink-deep"><span>Multi-buy discount ({settings.bundlePercent}%)</span><span className="price">−{money(quote.bundleDiscount, cur)}</span></p>
            )}
            {quote.codeDiscount > 0 && (
              <p className="mb-1 flex justify-between text-[14px] text-pink-deep"><span>Code {quote.discountCode}</span><span className="price">−{money(quote.codeDiscount, cur)}</span></p>
            )}
            {quote.gift && (
              <p className="mb-1 flex items-center justify-between text-[14px] text-pink-deep"><span className="flex items-center gap-1.5"><Gift size={14} />{quote.gift}</span><span>Free</span></p>
            )}
            <p className="flex items-baseline justify-between">
              <span className="text-[15px] font-medium">Subtotal</span>
              <span className="price text-xl">{money(quote.subtotal - quote.bundleDiscount - quote.codeDiscount, cur)}</span>
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-mute">
              {applied === "delivery" ? `${deliveryPrize[0].toUpperCase()}${deliveryPrize.slice(1)} at checkout. Pay cash on delivery.` : "Delivery is calculated at checkout. Pay cash on delivery."}
            </p>
            <Link href="/checkout" className="btn-pink mt-3 w-full">Checkout</Link>
          </footer>
        </>
      )}
    </Drawer>
  );
}
