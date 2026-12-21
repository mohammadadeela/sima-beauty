import { useRef } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Brand } from "@shared/types";
import { ProductArt } from "@/components/brand/ProductArt";
import { ProductCard } from "@/components/product/ProductCard";
import { RowBar } from "@/components/ui/RowBar";
import { useProducts } from "@/lib/queries";

const MONO = "/brand/vs-monogram.webp";
const WORD = "/brand/vs-wordmark.webp";

/** A few specks of mist that rise slowly around the monogram, like a spritz of body mist. */
const MIST = [
  { x: "12%", s: 6, d: 0, t: 7 }, { x: "26%", s: 4, d: 2.2, t: 8 }, { x: "41%", s: 7, d: 4.1, t: 6.5 },
  { x: "58%", s: 5, d: 1.1, t: 7.5 }, { x: "72%", s: 4, d: 3.3, t: 8.5 }, { x: "86%", s: 6, d: 5.2, t: 7 },
];

/**
 * The Victoria's Secret corner of the home page: the brand's pink candy stripes
 * sliding slowly behind, the VS monogram with a gloss of light passing over it
 * and mist rising around it, and the brand's products on a frosted shelf. With
 * no products yet it says they are coming.
 */
export function VictoriasSecret({ brand }: { brand: Brand }) {
  const { data: products = [] } = useProducts({ brand: brand.slug, limit: 12 });
  const row = useRef<HTMLDivElement>(null);
  const slide = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.85, behavior: "smooth" });
  const shop = `/shop?brand=${brand.slug}`;

  return (
    <section className="wrap" aria-label="Victoria's Secret">
      <motion.div
        initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}
        className="relative isolate overflow-hidden rounded-[2.2rem] shadow-[0_30px_60px_-40px_rgba(168,51,106,.7)] sm:rounded-[2.8rem]"
      >
        <div className="vs-stripes absolute inset-0 -z-10" />
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_22%_42%,rgba(255,255,255,.6),rgba(255,255,255,0)_58%)]" />

        {/* minmax(0, 1fr): the product row inside must never widen the column (it scrolls instead) */}
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 p-4 pt-8 sm:p-8 lg:grid-cols-[minmax(260px,330px)_minmax(0,1fr)] lg:gap-10 lg:p-10">
          {/* the brand */}
          <div className="relative flex flex-col items-center text-center">
            <div className="pointer-events-none absolute inset-x-0 bottom-1/3 top-0 overflow-hidden" aria-hidden>
              {MIST.map((m, i) => (
                <span key={i} className="vs-mist absolute bottom-0 rounded-full bg-white/90 blur-[1px]"
                  style={{ left: m.x, width: m.s, height: m.s, animationDelay: `${m.d}s`, animationDuration: `${m.t}s` }} />
              ))}
            </div>
            <motion.div className="relative w-[44%] max-w-[190px] lg:w-[72%] lg:max-w-[220px]"
              initial={{ opacity: 0, scale: 0.85, rotate: -4 }} whileInView={{ opacity: 1, scale: 1, rotate: 0 }} viewport={{ once: true }}
              transition={{ duration: 0.9, delay: 0.2, ease: [0.2, 0.7, 0.2, 1] }}>
              <img src={MONO} alt="" className="block w-full drop-shadow-[0_10px_18px_rgba(45,15,36,.18)]" draggable={false} />
              {/* a band of light gliding over the black monogram */}
              <span className="vs-gloss absolute inset-0" style={{ WebkitMaskImage: `url(${MONO})`, maskImage: `url(${MONO})` }} aria-hidden />
            </motion.div>
            <img src={WORD} alt="Victoria's Secret" className="mt-4 w-[54%] max-w-[230px] lg:w-[80%] lg:max-w-[260px]" draggable={false} />
            <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.3em] text-[#8F0E49] sm:text-[11.5px]">Body mists · Lotions · Gift sets</p>
            <p className="mt-2 max-w-[19rem] text-[14px] leading-relaxed text-ink-soft sm:text-[14.5px]">100% original Victoria's Secret, delivered to your door. Cash on delivery.</p>
            <Link href={shop} className="group mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-[#141012] px-7 text-[14.5px] font-semibold text-white shadow-[0_14px_30px_-14px_rgba(20,16,18,.8)] transition hover:bg-[#B3125C]">
              Shop Victoria's Secret<ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </div>

          {/* the shelf */}
          <div className="min-w-0 rounded-[1.8rem] bg-white/75 p-3 shadow-[0_20px_50px_-36px_rgba(45,15,36,.6)] ring-1 ring-white/70 backdrop-blur-md sm:p-5">
            {products.length > 0 ? (
              <>
                <div className="mb-3 flex items-center justify-between gap-3 px-1 sm:mb-4">
                  <p className="font-display text-[1.35rem] font-semibold italic text-ink sm:text-[1.6rem]">The VS edit</p>
                  <div className="flex items-center gap-2">
                    <Link href={shop} className="px-1 py-2 text-[13.5px] font-semibold text-[#B3125C]">See all</Link>
                    {products.length > 2 && <>
                      <button className="hidden h-10 w-10 items-center justify-center rounded-full bg-[#FCE4EE] text-[#B3125C] transition hover:bg-[#B3125C] hover:text-white sm:flex" onClick={() => slide(-1)} aria-label="Previous"><ArrowLeft size={17} /></button>
                      <button className="hidden h-10 w-10 items-center justify-center rounded-full bg-[#FCE4EE] text-[#B3125C] transition hover:bg-[#B3125C] hover:text-white sm:flex" onClick={() => slide(1)} aria-label="Next"><ArrowRight size={17} /></button>
                    </>}
                  </div>
                </div>
                <div ref={row} className="no-scrollbar flex snap-x snap-mandatory overflow-y-hidden gap-3 overflow-x-auto scroll-smooth pb-1 sm:gap-4">
                  {products.map((p, i) => (
                    <motion.div key={p.id} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                      transition={{ duration: 0.5, delay: 0.3 + Math.min(i, 5) * 0.08 }}
                      className="w-[44%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)]">
                      <ProductCard product={p} />
                    </motion.div>
                  ))}
                </div>
                <RowBar row={row} className="mt-3" />
              </>
            ) : (
              <div className="flex flex-col items-center px-4 py-8 text-center sm:py-12">
                <div className="flex items-end justify-center gap-1">
                  {["#F6B8CF", "#E8257D", "#F9D3E1"].map((c, i) => (
                    <ProductArt key={c} kind="perfume" color={c} className={i === 1 ? "h-36 animate-floaty sm:h-44" : "h-24 opacity-90 sm:h-32"} />
                  ))}
                </div>
                <p className="mt-5 font-display text-[1.6rem] font-semibold italic text-ink">Coming soon</p>
                <p className="mt-1 max-w-xs text-[14px] text-ink-soft">Victoria's Secret mists, lotions and gift sets are on their way to the shop.</p>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </section>
  );
}
