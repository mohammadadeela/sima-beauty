import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Category } from "@shared/types";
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
/** a softer tint of a note, for the lotion beside the flacon (so its dark print still reads) */
const soft = (hex: string, k = 0.5) => {
  const n = parseInt(hex.slice(1), 16), mix = (c: number) => Math.round(c + (255 - c) * k);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
};
/** where each note floats around the bottle (percent of the stage) */
const SPOTS = [
  { l: "6%", t: "18%" }, { l: "70%", t: "10%" }, { l: "78%", t: "46%" },
  { l: "2%", t: "58%" }, { l: "66%", t: "78%" }, { l: "12%", t: "84%" },
];

/**
 * The fragrance corner of the home page, a little scent studio: one bottle on a
 * glowing stage that changes scent every few seconds (its colour, its glow and
 * the note lit up around it), mist rising from the cap, and next to it the
 * shop's perfumes and body mists.
 */
export function FragranceBlock({ category, subs }: { category: Category; subs: Category[] }) {
  const { data: products = [] } = useProducts({ category: category.slug, limit: 12 });
  const [n, setN] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const note = NOTES[n % NOTES.length];
  useEffect(() => {
    const id = setInterval(() => setN((v) => v + 1), 2600);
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
              style={{ background: `radial-gradient(circle, ${note.hex}88 0%, ${note.hex}2A 55%, transparent 72%)` }} />
            <div className="absolute left-1/2 top-1/2 h-[250px] w-[250px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-pink/15 sm:h-[330px] sm:w-[330px]" />
            <div className="absolute left-1/2 top-1/2 h-[190px] w-[190px] -translate-x-1/2 -translate-y-1/2 sm:h-[250px] sm:w-[250px]">
              <div className="h-full w-full animate-[spin_40s_linear_infinite] rounded-full border border-dashed border-pink/25" />
            </div>

            {/* the notes floating around, the current one lit */}
            {NOTES.map((x, i) => (
              <span key={x.name} className="absolute animate-floaty" style={{ left: SPOTS[i].l, top: SPOTS[i].t, animationDelay: `${i * 0.7}s` }}>
                <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold shadow-soft transition-all duration-500 sm:text-[13px]",
                  x.name === note.name ? "scale-110 bg-ink text-milk" : "bg-white/80 text-ink-soft backdrop-blur")}>
                  <span className="h-2 w-2 rounded-full" style={{ background: x.hex }} />{x.name}
                </span>
              </span>
            ))}

            {/* a body lotion of the same scent standing behind, as in a brand's campaign shot */}
            <div className="absolute left-1/2 top-1/2 hidden h-[170px] -translate-x-[115%] -translate-y-[38%] opacity-95 sm:block sm:h-[215px]">
              <ProductArt kind="lotion" color={soft(NOTES[(n + 1) % NOTES.length].hex)} className="h-full -rotate-6 drop-shadow-[0_20px_24px_rgba(45,15,36,.18)]" />
            </div>

            {/* the bottle, with mist rising from its cap */}
            <div className="absolute left-1/2 top-1/2 h-[230px] -translate-x-1/2 -translate-y-1/2 sm:h-[290px]">
              <div className="pointer-events-none absolute inset-x-[25%] -top-6 h-24" aria-hidden>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="vs-mist absolute bottom-0 rounded-full bg-white blur-[1px]"
                    style={{ left: `${15 + i * 17}%`, width: 5 + (i % 3) * 2, height: 5 + (i % 3) * 2, animationDelay: `${i * 1.3}s`, animationDuration: `${5.5 + (i % 2)}s` }} />
                ))}
              </div>
              <ProductArt kind="perfume" color={note.hex} className="h-full animate-floaty drop-shadow-[0_30px_30px_rgba(45,15,36,.22)]" />
            </div>

            <div className="absolute inset-x-0 bottom-6 hidden text-center sm:block">
              <AnimatePresence mode="wait">
                <motion.p key={note.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}
                  className="font-display text-[1.15rem] italic text-ink-soft">Notes of <span className="font-semibold text-pink-deep">{note.name.toLowerCase()}</span></motion.p>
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
