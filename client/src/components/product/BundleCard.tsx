import { Link } from "wouter";
import { Plus } from "lucide-react";
import type { Bundle, BundleItem } from "@shared/types";
import { ProductVisual } from "@/components/product/ProductCard";
import { burstHearts } from "@/components/ui/HeartBurst";
import { cx, money } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { toast, useBag, useUi } from "@/lib/store";

/**
 * The pieces of a bundle laid out like a hand of cards. They fan open on hover
 * (and on the bundle page), so the shopper sees at a glance everything inside.
 */
export function BundleFan({ items, image, big, className }: { items: BundleItem[]; image?: string | null; big?: boolean; className?: string }) {
  if (image) return <img src={image} alt="" className={cx("h-full w-full object-cover", className)} />;
  const shown = items.slice(0, 4);
  const n = shown.length;
  return (
    <div className={cx("relative h-full w-full", className)}>
      {shown.map((it, i) => {
        const mid = (n - 1) / 2;
        const off = i - mid;
        return (
          <div key={`${it.shadeId}-${i}`}
            className={cx("absolute left-1/2 top-1/2 overflow-hidden rounded-[1.1rem] bg-white shadow-[0_14px_30px_-14px_rgba(45,15,36,.45)] ring-1 ring-black/5 transition-transform duration-500 ease-out",
              big ? "h-[62%] w-[38%]" : "h-[64%] w-[40%]")}
            style={{
              zIndex: 10 - Math.abs(Math.round(off * 2)),
              transform: `translate(-50%, -50%) translateX(calc(${off} * var(--fan-x, 26%))) translateY(${Math.abs(off) * 6}%) rotate(calc(${off} * var(--fan-r, 7deg)))`,
            }}>
            <ProductVisual image={it.image} art={it.art} color={it.shadeHex || undefined} className="h-full w-full" />
            {it.qty > 1 && <span className="absolute bottom-1.5 right-1.5 rounded-full bg-ink px-1.5 text-[10.5px] font-bold text-milk">×{it.qty}</span>}
          </div>
        );
      })}
      {items.length > 4 && <span className="absolute bottom-3 right-3 z-20 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-ink shadow-soft">+{items.length - 4}</span>}
    </div>
  );
}

/** "You pay 75%, save 25%" drawn as a bar, so the saving is felt, not read. */
export function SavingBar({ bundle, currency }: { bundle: Bundle; currency: string }) {
  if (!bundle.value || bundle.saving <= 0) return null;
  const pay = Math.min(100, Math.round((bundle.price / bundle.value) * 100));
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-[#B3125C]/15">
        <span className="h-full rounded-full bg-gradient-to-r from-pink to-[#B3125C]" style={{ width: `${pay}%` }} />
      </div>
      <p className="mt-1.5 flex justify-between text-[11.5px] font-semibold text-ink-mute">
        <span>You pay {pay}%</span><span className="text-[#B3125C]">Save {money(bundle.saving, currency)}</span>
      </p>
    </div>
  );
}

export function useAddBundle() {
  const addBundle = useBag((s) => s.addBundle);
  const openBag = useUi((s) => s.setBag);
  return (bundle: Bundle, e?: React.MouseEvent) => {
    if (bundle.available <= 0) return toast("This bundle is sold out for now.", "error");
    if (e) burstHearts(e);
    addBundle(bundle.id);
    setTimeout(() => openBag(true), 350);
  };
}

export function BundleCard({ bundle, className }: { bundle: Bundle; className?: string }) {
  const cur = useSettings()?.currency || "₪";
  const add = useAddBundle();
  const soldOut = bundle.available <= 0;
  const pct = bundle.value ? Math.round((bundle.saving / bundle.value) * 100) : 0;
  const href = `/bundle/${bundle.slug}`;
  return (
    <article className={cx("group flex h-full flex-col overflow-hidden rounded-[1.8rem] bg-white shadow-[0_18px_40px_-28px_rgba(45,15,36,.45)] ring-1 ring-ink/[.05]", className)}>
      <Link href={href} className="relative block aspect-[5/4] overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#FFFFFF_0%,#FDE4EE_55%,#F8CCDF_100%)] [--fan-r:6deg] [--fan-x:22%] group-hover:[--fan-r:10deg] group-hover:[--fan-x:30%]">
        <BundleFan items={bundle.items} image={bundle.image} className={cx(soldOut && "opacity-50")} />
        {bundle.saving > 0 && (
          <span className="absolute left-3 top-3 z-20 rounded-full bg-[#B3125C] px-3 py-1 text-[12px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(168,51,106,.8)]">
            Save {money(bundle.saving, cur)}{pct >= 5 && <span className="ml-1 font-semibold opacity-80">· {pct}%</span>}
          </span>
        )}
        {bundle.tag && <span className="absolute right-3 top-3 z-20 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-semibold text-ink-soft backdrop-blur">{bundle.tag}</span>}
        {soldOut && <span className="absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-milk">Sold out</span>}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-pink">{bundle.items.length} pieces in one</p>
          <Link href={href} className="mt-1 line-clamp-1 font-display text-[1.35rem] font-semibold leading-tight text-ink hover:text-pink">{bundle.name}</Link>
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-ink-mute">{bundle.items.map((i) => i.name).join(" + ")}</p>
        </div>
        <SavingBar bundle={bundle} currency={cur} />
        <div className="mt-auto flex items-center justify-between gap-2">
          <p className="price text-[1.35rem] leading-none">
            {money(bundle.price, cur)}
            {bundle.value > bundle.price && <s className="ml-1.5 text-[13px] font-normal text-ink-mute">{money(bundle.value, cur)}</s>}
          </p>
          <button type="button" onClick={(e) => add(bundle, e)} disabled={soldOut}
            className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-milk transition hover:bg-pink disabled:opacity-40">
            <Plus size={16} />Add
          </button>
        </div>
      </div>
    </article>
  );
}
