import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Category, Product } from "@shared/types";
import { ProductArt } from "@/components/brand/ProductArt";
import { ProductCard } from "@/components/product/ProductCard";
import { RowBar } from "@/components/ui/RowBar";
import { cx } from "@/lib/format";
import { useProducts } from "@/lib/queries";

/** The scents the bottle cycles through: its juice and glow take each colour in turn. */
const NOTES = [
  { name: "Rose", hex: "#E8257D" },
  { name: "Berry", hex: "#9E1550" },
  { name: "Orchid", hex: "#B0339F" },
  { name: "Cherry", hex: "#C8102E" },
  { name: "Plum", hex: "#5E2A84" },
  { name: "Oud", hex: "#6E1A33" },
];
/** where each note floats around the bottle (percent of the stage) */
const SPOTS = [
  { l: "6%", t: "18%" }, { l: "70%", t: "10%" }, { l: "78%", t: "46%" },
  { l: "2%", t: "58%" }, { l: "66%", t: "78%" }, { l: "12%", t: "84%" },
];

/** One of the shop's real scents shown on the stage: a product photo (or one shade's photo). */
interface StageScent { key: string; src: string; href: string; title: string; brand: string; hex: string | null }

/** The shop's scents with a photo, one per shade when the shades have their own photos. */
function scentsOf(products: Product[]): StageScent[] {
  const out: StageScent[] = [];
  for (const p of products) {
    const shaded = (p.shades || []).filter((s) => s.image);
    if (shaded.length) {
      for (const s of shaded) out.push({ key: `${p.id}-${s.id}`, src: s.image!, href: `/product/${p.slug}?shade=${s.id}`, title: s.name || p.name, brand: p.brandName || "", hex: s.hex || null });
    } else if (p.images?.[0]) {
      out.push({ key: `${p.id}`, src: p.images[0], href: `/product/${p.slug}`, title: p.name, brand: p.brandName || "", hex: null });
    }
  }
  return out.slice(0, 14);
}

/**
 * Keeps the photos shot on a white background (a packshot): on the stage they are
 * multiplied onto the glow, so the white disappears and the bottle stands on the
 * stage like a cut-out. Lifestyle photos would show as a box, so they are left out.
 */
function usePackshots(scents: StageScent[]) {
  const [ok, setOk] = useState<Record<string, boolean>>({});
  const key = scents.map((s) => s.src).join("|");
  useEffect(() => {
    let alive = true;
    for (const s of scents) {
      if (ok[s.src] !== undefined) continue;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        let white = false;
        try {
          const c = document.createElement("canvas");
          c.width = c.height = 24;
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0, 24, 24);
          const px = (x: number, y: number) => g.getImageData(x, y, 1, 1).data;
          const corners = [px(1, 1), px(22, 1), px(1, 22), px(22, 22), px(12, 1), px(1, 12), px(22, 12)];
          white = corners.every((d) => Math.min(d[0], d[1], d[2]) >= 236);
        } catch {}
        if (alive) setOk((m) => ({ ...m, [s.src]: white }));
      };
      img.onerror = () => { if (alive) setOk((m) => ({ ...m, [s.src]: false })); };
      img.src = s.src;
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const checked = scents.every((s) => ok[s.src] !== undefined);
  return { list: scents.filter((s) => ok[s.src]), checked };
}

/**
 * The fragrance corner of the home page, a little scent studio: the shop's own
 * perfumes and mists take turns on a glowing stage (the glow takes the scent's
 * colour, a second bottle waits behind, the notes float around), and next to it
 * the shop's perfumes and body mists. Without packshot photos it falls back to
 * the drawn bottle.
 */
export function FragranceBlock({ category, subs }: { category: Category; subs: Category[] }) {
  const { data: products = [] } = useProducts({ category: category.slug, limit: 12 });
  const [n, setN] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const note = NOTES[n % NOTES.length];
  const scents = useMemo(() => scentsOf(products), [products]);
  const { list: shots, checked } = usePackshots(scents);
  const live = shots.length > 0;
  const cur = live ? shots[n % shots.length] : null;
  const behind = live && shots.length > 1 ? shots[(n + 1) % shots.length] : null;
  const glow = cur?.hex || note.hex;
  useEffect(() => {
    const id = setInterval(() => setN((v) => v + 1), 3200);
    return () => clearInterval(id);
  }, []);
  const slide = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.85, behavior: "smooth" });
  const shop = `/shop?category=${category.slug}`;

  return (
    <section className="wrap" aria-label="Fragrance">
      <motion.div
        initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}
        className="relative isolate overflow-hidden rounded-[2.2rem] bg-[linear-gradient(150deg,#FFF6FA_0%,#FDE6EF_55%,#FBD6E5_100%)] ring-1 ring-pink/10 sm:rounded-[2.8rem]"
      >
        <div className="grid grid-cols-[minmax(0,1fr)] items-center lg:grid-cols-[minmax(320px,42%)_minmax(0,1fr)]">
          {/* the stage */}
          <div className="relative h-[310px] sm:h-[380px] lg:h-full lg:min-h-[540px]">
            <div className="absolute left-1/2 top-1/2 h-[230px] w-[230px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl transition-colors duration-1000 sm:h-[300px] sm:w-[300px]"
              style={{ background: `radial-gradient(circle, ${glow}88 0%, ${glow}2A 55%, transparent 72%)` }} />
            <div className="absolute left-1/2 top-1/2 h-[250px] w-[250px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-pink/15 sm:h-[330px] sm:w-[330px]" />
            <div className="absolute left-1/2 top-1/2 h-[190px] w-[190px] -translate-x-1/2 -translate-y-1/2 sm:h-[250px] sm:w-[250px]">
              <div className="h-full w-full animate-[spin_40s_linear_infinite] rounded-full border border-dashed border-pink/25" />
            </div>

            {/* the notes floating around, the current one lit */}
            {NOTES.map((x, i) => (
              <span key={x.name} className="absolute z-10 animate-floaty" style={{ left: SPOTS[i].l, top: SPOTS[i].t, animationDelay: `${i * 0.7}s` }}>
                <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold shadow-soft transition-all duration-500 sm:text-[13px]",
                  x.name === note.name ? "scale-110 bg-ink text-milk" : "bg-white/80 text-ink-soft backdrop-blur")}>
                  <span className="h-2 w-2 rounded-full" style={{ background: x.hex }} />{x.name}
                </span>
              </span>
            ))}

            {live ? (
              <>
                {/* the next scent waiting behind, as in a brand's campaign shot */}
                {behind && (
                  <div className="pointer-events-none absolute left-1/2 top-1/2 h-[175px] w-[140px] -translate-x-[118%] -translate-y-[44%] -rotate-6 mix-blend-multiply sm:h-[220px] sm:w-[176px]">
                    <AnimatePresence>
                      <motion.img
                        key={behind.key}
                        src={behind.src}
                        alt=""
                        draggable={false}
                        initial={{ opacity: 0, x: -10 }} animate={{ opacity: 0.85, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    </AnimatePresence>
                  </div>
                )}
                {/* the soft shadow the bottle stands on */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 h-6 w-36 -translate-x-1/2 translate-y-[118px] rounded-[50%] bg-[radial-gradient(closest-side,rgba(45,15,36,.28),transparent)] sm:w-44 sm:translate-y-[148px]" />
                {/* the scent on stage: tap it to open the product (the whole link is multiplied onto the
                    stage, so the photo's white background disappears; a blend on the photo itself would
                    stay inside the floating wrapper and show the white) */}
                <Link href={cur!.href} className="absolute left-1/2 top-1/2 block h-[245px] w-[200px] -translate-x-1/2 -translate-y-1/2 mix-blend-multiply sm:h-[305px] sm:w-[250px]" aria-label={`${cur!.brand} ${cur!.title}`}>
                  <span className="block h-full w-full animate-floaty">
                    <AnimatePresence mode="popLayout">
                      <motion.img
                        key={cur!.key}
                        src={cur!.src}
                        alt=""
                        draggable={false}
                        initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.98 }}
                        transition={{ duration: 0.55, ease: [0.2, 0.7, 0.2, 1] }}
                        className="h-full w-full object-contain"
                      />
                    </AnimatePresence>
                  </span>
                </Link>
              </>
            ) : checked ? (
              <>
                {/* no packshot photos yet: the drawn bottle and lotion */}
                <div className="absolute left-1/2 top-1/2 hidden h-[170px] -translate-x-[115%] -translate-y-[38%] opacity-95 sm:block sm:h-[215px]">
                  <ProductArt kind="lotion" color={NOTES[(n + 1) % NOTES.length].hex} className="h-full -rotate-6 drop-shadow-[0_20px_24px_rgba(45,15,36,.18)]" />
                </div>
                <div className="absolute left-1/2 top-1/2 h-[230px] -translate-x-1/2 -translate-y-1/2 sm:h-[290px]">
                  <ProductArt kind="perfume" color={note.hex} className="h-full animate-floaty drop-shadow-[0_30px_30px_rgba(45,15,36,.22)]" />
                </div>
              </>
            ) : null}

            <div className="absolute inset-x-0 bottom-6 hidden text-center sm:block">
              <AnimatePresence mode="wait">
                {cur ? (
                  <motion.p key={cur.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}
                    className="font-display text-[1.15rem] italic text-ink-soft">{cur.brand && <span className="not-italic text-[12px] font-sans font-semibold uppercase tracking-[0.2em] text-ink-mute">{cur.brand} · </span>}<span className="font-semibold text-pink-deep">{cur.title}</span></motion.p>
                ) : (
                  <motion.p key={note.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}
                    className="font-display text-[1.15rem] italic text-ink-soft">Notes of <span className="font-semibold text-pink-deep">{note.name.toLowerCase()}</span></motion.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* the words and the shelf */}
          <div className="min-w-0 px-4 pb-5 sm:px-8 sm:pb-8 lg:py-10 lg:pl-2 lg:pr-10">
            <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-pink-deep">Fragrance</p>
            <h2 className="mt-1.5 text-[2rem] font-semibold leading-[1.02] sm:text-[2.75rem]">Find your signature scent</h2>
            <p className="mt-2.5 max-w-md text-[14.5px] text-ink-soft">Perfumes and body mists from the brands you love. 100% original, paid in cash when they arrive.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={shop} className="rounded-full bg-ink px-4 py-2 text-[13.5px] font-semibold text-milk transition hover:bg-pink">All fragrance</Link>
              {subs.map((c) => (
                <Link key={c.id} href={`/shop?category=${c.slug}`} className="rounded-full bg-white px-4 py-2 text-[13.5px] font-semibold text-ink ring-1 ring-ink/10 transition hover:text-pink hover:ring-pink/40">{c.name}</Link>
              ))}
            </div>

            {products.length > 0 ? (
              <div className="mt-6 rounded-[1.8rem] bg-white/70 p-3 ring-1 ring-white backdrop-blur sm:p-4">
                <div className="mb-3 flex items-center justify-between px-1">
                  <p className="text-[13px] font-semibold text-ink-mute">{products.length} {products.length === 1 ? "scent" : "scents"} to try</p>
                  <div className="flex items-center gap-2">
                    <Link href={shop} className="px-1 py-2 text-[13.5px] font-semibold text-pink-deep">See all</Link>
                    {products.length > 2 && <>
                      <button className="hidden h-9 w-9 items-center justify-center rounded-full bg-blush text-pink-deep transition hover:bg-pink hover:text-white sm:flex" onClick={() => slide(-1)} aria-label="Previous"><ArrowLeft size={16} /></button>
                      <button className="hidden h-9 w-9 items-center justify-center rounded-full bg-blush text-pink-deep transition hover:bg-pink hover:text-white sm:flex" onClick={() => slide(1)} aria-label="Next"><ArrowRight size={16} /></button>
                    </>}
                  </div>
                </div>
                <div ref={row} className="no-scrollbar flex snap-x snap-mandatory overflow-y-hidden gap-3 overflow-x-auto scroll-smooth pb-1">
                  {products.map((p) => (
                    <div key={p.id} className="w-[44%] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/3)]"><ProductCard product={p} /></div>
                  ))}
                </div>
                <RowBar row={row} className="mt-3" />
              </div>
            ) : (
              <div className="mt-6 rounded-[1.8rem] bg-white/70 px-5 py-7 text-center ring-1 ring-white">
                <p className="font-display text-[1.5rem] font-semibold italic">New scents are on their way</p>
                <p className="mt-1 text-[14px] text-ink-soft">Perfumes and body mists are coming to the shop soon.</p>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </section>
  );
}
