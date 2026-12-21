import { useState } from "react";
import { Link } from "wouter";
import { Check, Plus, X } from "lucide-react";
import type { Product } from "@shared/types";
import { ProductVisual, WishButton } from "@/components/product/ProductCard";
import { burstHearts } from "@/components/ui/HeartBurst";
import { cx, finalPrice, firstAvailable, money, totalStock } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { toast, useBag, useUi } from "@/lib/store";

/** What a set saves against its pieces bought one by one (0 when unknown). */
export const setSaving = (p: Product) => (p.setValue && p.setValue > finalPrice(p) ? Math.round(p.setValue - finalPrice(p)) : 0);

/**
 * A value set as a gift box: the photo is the box; on hover (or a tap on a phone)
 * the lid lifts and the list of pieces inside rises over it. Below, the price
 * against what the pieces are worth.
 */
export function SetCard({ product, className }: { product: Product; className?: string }) {
  const cur = useSettings()?.currency || "₪";
  const add = useBag((s) => s.add);
  const openBag = useUi((s) => s.setBag);
  const shade = firstAvailable(product) || product.shades[0];
  const soldOut = totalStock(product) <= 0;
  const saving = setSaving(product);
  const items = product.setItems || [];
  const href = `/product/${product.slug}`;
  // phones have no hover: a tap on "See inside" opens the list instead
  const [open, setOpen] = useState(false);

  const quickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!shade || shade.stock <= 0) return toast("This set is sold out.", "error");
    burstHearts(e);
    add(shade.id);
    setTimeout(() => openBag(true), 350);
  };

  return (
    <article className={cx("group relative flex h-full flex-col", className)}>
      <Link href={href} className="relative block overflow-hidden rounded-[1.8rem] bg-white shadow-[0_18px_40px_-28px_rgba(45,15,36,.5)]">
        <ProductVisual image={shade?.image || product.images[0]} art={product.art} color={shade?.hex || undefined}
          className={cx("aspect-[4/5] w-full transition-transform duration-700 group-hover:scale-[1.04]", soldOut && "opacity-45")} />

        {/* the ribbon of the box */}
        <span className={cx("absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-[#B3125C]/90 to-[#B3125C]/0 px-3.5 pb-8 pt-3 text-white transition duration-500 group-hover:-translate-y-full", open && "-translate-y-full")}>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em]">{items.length > 1 ? `${items.length} pieces inside` : "Value set"}</span>
        </span>

        {/* what's inside, rising over the photo */}
        {items.length > 0 && (
          <span className={cx("absolute inset-x-0 bottom-0 flex max-h-[78%] flex-col gap-1.5 overflow-hidden bg-gradient-to-t from-[#2D0F24]/95 via-[#2D0F24]/80 to-[#2D0F24]/0 px-4 pb-14 pt-10 text-white transition-transform [@media(hover:hover)]:pb-4 duration-500 ease-out group-hover:translate-y-0", open ? "translate-y-0" : "translate-y-full")}>
            <span className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#FFB8D2]">Inside the box</span>
            {items.slice(0, 6).map((it, i) => (
              <span key={i} className="flex items-start gap-2 text-[12.5px] leading-snug" style={{ transitionDelay: `${i * 40}ms` }}>
                <Check size={13} className="mt-0.5 shrink-0 text-[#FFB8D2]" />{it}
              </span>
            ))}
            {items.length > 6 && <span className="text-[12px] text-white/70">+{items.length - 6} more</span>}
          </span>
        )}

        {items.length > 0 && (
          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }} aria-expanded={open}
            className="absolute bottom-3 right-3 z-[1] flex h-8 items-center gap-1 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-[#B3125C] shadow-soft backdrop-blur [@media(hover:hover)]:hidden">
            {open ? <><X size={13} />Close</> : "See inside"}
          </button>
        )}
        {saving > 0 && !soldOut && (
          <span className={cx("absolute bottom-3 left-3 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-[#B3125C] shadow-soft transition duration-300 group-hover:opacity-0", open && "opacity-0")}>Save {money(saving, cur)}</span>
        )}
        {soldOut && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-milk">Sold out</span>}
      </Link>
      <WishButton id={product.id} className="absolute right-3 top-3 z-10" />

      <div className="flex flex-1 flex-col px-1 pt-3">
        {product.brandName && <p className="text-[12px] font-semibold text-pink">{product.brandName}</p>}
        <Link href={href} className="mt-0.5 line-clamp-2 text-[14.5px] font-medium leading-snug text-ink hover:text-pink">{product.name}</Link>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <p className="price text-[15.5px]">
            {money(finalPrice(product), cur)}
            {saving > 0 && <s className="ml-1.5 text-[13px] font-normal text-ink-mute">{money(product.setValue!, cur)}</s>}
          </p>
          {!soldOut && (
            <button type="button" onClick={quickAdd} aria-label={`Add ${product.name} to bag`}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-milk transition hover:bg-pink"><Plus size={17} /></button>
          )}
        </div>
      </div>
    </article>
  );
}
