import { useRef, useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import type { ArtKind, Banner, Brand, Bundle, Product, Settings } from "@shared/types";
import { ProductArt } from "@/components/brand/ProductArt";
import { Lipstick3D } from "@/components/three/Lipstick3D";
import { Compact } from "@/components/home/Compact";
import { LashShowcase } from "@/components/home/LashShowcase";
import { ProductCard, ProductVisual, Rail } from "@/components/product/ProductCard";
import { Marquee, Reveal, useCountdown } from "@/components/ui/basics";
import { usePageTitle } from "@/components/layout/StoreLayout";
import { cx, finalPrice, firstAvailable, money } from "@/lib/format";
import { useBootstrap, useBundles, useProducts } from "@/lib/queries";
import { BundleCard } from "@/components/product/BundleCard";
import { SetCard } from "@/components/product/SetCard";
import { VictoriasSecret } from "@/components/home/VictoriasSecret";
import { FragranceBlock } from "@/components/home/FragranceBlock";
import { RowBar } from "@/components/ui/RowBar";
import { AREAS, HUB, areaPath } from "@shared/areas";

export default function Home() {
  usePageTitle();
  const { data } = useBootstrap();
  const featured = useProducts({ featured: true, limit: 12 });
  const fresh = useProducts({ new: true, sort: "new", limit: 12 });
  const deals = useProducts({ deal: true, limit: 3 });
  const limited = useProducts({ limited: true, limit: 12 });
  const sets = useProducts({ set: true, limit: 12 });
  const bundles = useBundles();
  const any = useProducts({ limit: 1 }); // an empty store (just launched) hides the sections that need products
  const catRow = useRef<HTMLDivElement>(null);
  if (!data) return <div className="-mt-16 h-screen bg-ink lg:-mt-[72px]" />;
  const { settings, categories, brands } = data;
  const featuredBrands = brands.filter((b) => b.isFeatured);
  const mains = categories.filter((c) => !c.parentId);
  const vs = brands.find((b) => b.isActive !== false && /victoria/i.test(b.name));
  const fragrance = categories.find((c) => !c.parentId && (c.art === "perfume" || /fragran|perfum|parfum|عطر|عطور/i.test(c.name)));
  const hasProducts = !!any.data?.length;

  return (
    <div className="space-y-14 pb-16 sm:space-y-20">
      <Hero settings={settings} brands={featuredBrands.map((b) => b.name)} />

      <Rail title="Just landed" products={fresh.data} action={<Link href="/shop?new=1" className="btn-line btn-sm hidden sm:inline-flex">See all new</Link>} />


      {/* Categories */}
      <section className="wrap">
        <SectionHead title="Shop by category" href="/shop" action="See everything" />
        {/* rows always come out full on a computer: 10 categories as 5 + 5, 8 as 4 + 4 */}
        {/* phone: the same tiles as on a computer, in one row to swipe through (2½ in view) */}
        <div ref={catRow} className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto overflow-y-hidden scroll-smooth px-4 scroll-px-4 sm:hidden">
          {mains.map((c) => (
            <Link key={c.id} href={`/shop?category=${c.slug}`} className="group relative block aspect-[3/4] w-[38%] shrink-0 snap-start overflow-hidden rounded-[1.4rem]" style={{ background: c.color }}>
              {c.image
                ? <img src={c.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                : <ProductArt kind={c.art} className="!block mx-auto mt-[5%] h-[70%] drop-shadow-[0_14px_16px_rgba(38,16,28,.2)]" />}
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1.5 p-3">
                <span className={cx("min-w-0 truncate font-display font-semibold leading-[1.1]", c.name.length >= 9 ? "text-[1.02rem]" : "text-[1.2rem]")}>{c.name}</span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-milk"><ArrowUpRight size={14} /></span>
              </span>
            </Link>
          ))}
        </div>
        <RowBar row={catRow} className="sm:hidden" />
        <div className="mt-6 hidden grid-cols-3 gap-2.5 sm:grid sm:gap-4 lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))]" style={{ ["--cols" as any]: tileCols(mains.length) }}>
          {mains.map((c, i) => {
            // on 3 across: a lone last tile becomes a wide one, a pair shares the row 1 : 2
            const left = mains.length % 3, last = i === mains.length - 1;
            const span = last && left === 1 ? "max-lg:col-span-3" : last && left === 2 ? "max-lg:col-span-2" : "";
            const shape = last && left === 1 ? "max-lg:aspect-[16/7]" : last && left === 2 ? "max-lg:aspect-auto max-lg:h-full" : "";
            return (
            <Reveal key={c.id} delay={i * 0.05} className={span}>
              <Link href={`/shop?category=${c.slug}`} className={cx("group relative block aspect-[3/4] overflow-hidden rounded-[1.6rem] sm:rounded-blob", shape)} style={{ background: c.color }}>
                {c.image ? (
                  <img src={c.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
                ) : (
                  <ProductArt kind={c.art} className={cx("!block mx-auto mt-[4%] h-[72%] drop-shadow-[0_16px_18px_rgba(38,16,28,.2)] transition-transform duration-500 group-hover:-translate-y-2 group-hover:rotate-[-8deg] group-hover:scale-110",
                    last && left === 1 && "max-lg:ml-auto max-lg:mr-[10%] max-lg:mt-[3%] max-lg:h-[86%]")} />
                )}
                <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 sm:p-4">
                  <span className={cx("min-w-0 truncate whitespace-nowrap font-display font-semibold leading-[1.1]", c.name.length >= 9 ? "text-[1.05rem] sm:text-[1.35rem]" : "text-xl sm:text-[1.6rem]")}>{c.name}</span>
                  <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-milk transition-transform duration-300 group-hover:rotate-45 sm:flex"><ArrowUpRight size={17} /></span>
                </span>
              </Link>
            </Reveal>
            );
          })}
        </div>
      </section>

      {settings.brandsOn !== false && featuredBrands.length > 0 && <BrandWall brands={featuredBrands} />}

      {settings.vsOn !== false && vs && <VictoriasSecret brand={vs} />}

      {settings.dealOn && deals.data && deals.data.length > 0 && <Deal settings={settings} products={deals.data} />}

      <Rail title="Bestsellers" products={featured.data} action={<Link href="/shop?sort=popular" className="btn-line btn-sm hidden sm:inline-flex">Shop all</Link>} />

      {limited.data && limited.data.length > 0 && <LimitedEdition products={limited.data} />}

      {sets.data && sets.data.length > 0 && <ValueSets products={sets.data} />}

      {settings.fragranceOn !== false && fragrance && <FragranceBlock category={fragrance} subs={categories.filter((c) => c.parentId === fragrance.id)} />}

      {bundles.data && bundles.data.some((b) => b.isFeatured) && <BundleRow bundles={bundles.data.filter((b) => b.isFeatured)} />}

      {settings.shadeMatchOn && hasProducts && <ShadeMatch />}

      {settings.lashOn && <LashShowcase settings={settings} />}

      {settings.banners.length > 0 && (
        <section className="wrap grid gap-3 sm:gap-5 md:grid-cols-2">
          {settings.banners.slice(0, 4).map((b, i) => <BannerCard key={i} banner={b} flip={i % 2 === 1} />)}
        </section>
      )}

      <DeliveryRibbon />

    </div>
  );
}

/**
 * The brands the admin switched on, as two slow rows drifting in opposite
 * directions (they pause under the finger or the mouse). A short list sits still.
 */
/** How many category tiles a row holds on a computer, so the last row is never half empty. */
function tileCols(n: number) {
  if (n <= 6) return Math.max(n, 3);
  for (const c of [6, 5, 4]) if (n % c === 0) return c;
  return n % 6 >= 4 ? 6 : n % 5 >= 3 ? 5 : 6;
}

function BrandWall({ brands }: { brands: Brand[] }) {
  const tile = (b: Brand) => (
    <Link key={b.id} href={`/shop?brand=${b.slug}`}
      className="group mx-1.5 flex h-16 shrink-0 items-center justify-center rounded-full border border-ink/[.07] bg-white px-7 shadow-[0_6px_20px_-12px_rgba(45,15,36,.35)] transition duration-300 hover:-translate-y-0.5 hover:border-pink hover:bg-pink sm:mx-2 sm:h-20 sm:px-9">
      {b.logo
        ? <img src={b.logo} alt={b.name} className="max-h-8 max-w-[150px] object-contain transition group-hover:brightness-0 group-hover:invert sm:max-h-10" />
        : <span className="whitespace-nowrap font-display text-[1.2rem] font-semibold italic text-ink transition-colors group-hover:text-white sm:text-[1.45rem]">{b.name}</span>}
    </Link>
  );
  const still = brands.length <= 6;
  const half = Math.ceil(brands.length / 2);
  return (
    <section>
      <div className="wrap"><SectionHead title="Shop by brand" href="/brands" action="All brands" /></div>
      {still ? (
        <div className="wrap mt-6 flex flex-wrap justify-center gap-y-3">{brands.map(tile)}</div>
      ) : (
        <div className="relative mt-6 space-y-3 sm:space-y-4">
          <Marquee pace={30}>{brands.slice(0, half).map(tile)}</Marquee>
          <Marquee pace={26} reverse>{brands.slice(half).map(tile)}</Marquee>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-milk sm:w-24" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-milk sm:w-24" />
        </div>
      )}
    </section>
  );
}

/**
 * Value sets: the brands' own boxes of several pieces. A soft band with a slow
 * ribbon of the word "sets" behind; each card lifts its lid to show what is inside.
 */
function ValueSets({ products }: { products: Product[] }) {
  const row = useRef<HTMLDivElement>(null);
  const slide = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className="relative overflow-hidden bg-[linear-gradient(180deg,#FFF6FA_0%,#FCE3EE_50%,#FFF6FA_100%)] py-10 sm:py-14">
      <Marquee pace={22} className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 select-none opacity-[.07] max-sm:hidden">
        {["Value sets", "More in one box", "Value sets", "Pay less"].map((w, i) => (
          <span key={i} className="whitespace-nowrap pr-12 font-display text-[7rem] font-semibold italic leading-none text-[#B3125C] sm:text-[11rem]">{w}</span>
        ))}
      </Marquee>
      <div className="relative">
        <div className="wrap flex items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-[#B3125C]">More in one box</p>
            <h2 className="mt-1.5 text-[2rem] font-semibold leading-none sm:text-[2.75rem]">Value sets</h2>
            <p className="mt-2 hidden text-[14.5px] text-ink-soft sm:block">Sets and kits from the brands, for less than the pieces one by one. Hover a box to see what's inside.</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/shop?set=1" className="btn-line btn-sm hidden bg-white/70 sm:inline-flex">See all sets</Link>
            <button className="hidden h-11 w-11 items-center justify-center rounded-full border border-ink/15 bg-white/70 transition hover:bg-ink hover:text-milk sm:flex" onClick={() => slide(-1)} aria-label="Previous"><ArrowLeft size={18} /></button>
            <button className="hidden h-11 w-11 items-center justify-center rounded-full border border-ink/15 bg-white/70 transition hover:bg-ink hover:text-milk sm:flex" onClick={() => slide(1)} aria-label="Next"><ArrowRight size={18} /></button>
          </div>
        </div>
        <div ref={row} className="no-scrollbar mt-6 flex snap-x snap-mandatory overflow-y-hidden gap-3 overflow-x-auto scroll-smooth px-4 pb-2 scroll-px-4 sm:gap-5 sm:px-6 sm:scroll-px-6 lg:mx-[max(2rem,calc((100vw-1320px)/2+2rem))] lg:px-0 lg:scroll-px-0">
          {products.map((p, i) => (
            <Reveal key={p.id} delay={Math.min(i, 5) * 0.06} className="w-[62%] shrink-0 snap-start sm:w-[34%] lg:w-[calc((100%-3.75rem)/4)]">
              <SetCard product={p} />
            </Reveal>
          ))}
        </div>
        <RowBar row={row} />
        <div className="mt-4 text-center sm:hidden"><Link href="/shop?set=1" className="btn-line btn-sm bg-white/70">See all sets</Link></div>
      </div>
    </section>
  );
}

/** Saving bundles: cards whose pieces fan open; scrolls sideways on a phone. */
function BundleRow({ bundles }: { bundles: Bundle[] }) {
  const row = useRef<HTMLDivElement>(null);
  return (
    <section>
      <div className="wrap flex items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-[#B3125C]">Bundle and save</p>
          <h2 className="mt-1.5 text-[2rem] font-semibold leading-none sm:text-[2.75rem]">Saving bundles</h2>
        </div>
        <Link href="/bundles" className="group flex items-center gap-1.5 text-[14px] font-semibold text-pink">All bundles<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></Link>
      </div>
      <div ref={row} className="no-scrollbar mt-6 flex snap-x snap-mandatory overflow-y-hidden gap-3 overflow-x-auto px-4 pb-2 scroll-px-4 sm:gap-5 sm:px-6 sm:scroll-px-6 lg:mx-[max(2rem,calc((100vw-1320px)/2+2rem))] lg:px-0 lg:scroll-px-0">
        {bundles.slice(0, 8).map((b, i) => (
          <Reveal key={b.id} delay={Math.min(i, 4) * 0.06} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[calc((100%-2.5rem)/3)]">
            <BundleCard bundle={b} />
          </Reveal>
        ))}
      </div>
      <RowBar row={row} />
    </section>
  );
}

/**
 * Limited edition: one big pink card. The title writes itself in, two hand-drawn
 * arrows draw on and keep pointing down at the pieces, which rise in one by one.
 */
function LimitedEdition({ products }: { products: Product[] }) {
  const row = useRef<HTMLDivElement>(null);
  const many = products.length > 5;
  const slide = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: "smooth" });
  const title = "Limited edition";
  return (
    <section className="wrap">
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.98 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}
        className="relative overflow-hidden rounded-[2rem] bg-[radial-gradient(ellipse_at_50%_0%,#5A1E45_0%,#3A1230_45%,#2D0F24_100%)] px-3.5 pb-6 pt-7 shadow-[0_40px_70px_-45px_rgba(45,15,36,.9)] sm:rounded-[2.4rem] sm:px-7 sm:pb-8 sm:pt-9 lg:px-9"
      >
        {/* soft light drifting behind the products */}
        <span className="pointer-events-none absolute -left-24 top-1/3 h-80 w-80 animate-[drift_14s_ease-in-out_infinite] rounded-full bg-pink/30 blur-3xl" />
        <span className="pointer-events-none absolute -right-20 -top-16 h-72 w-72 animate-[drift_18s_ease-in-out_infinite_reverse] rounded-full bg-[#FF8FBE]/25 blur-3xl" />
        {/* a fine gold line framing the card, like a jewellery box */}
        <span className="pointer-events-none absolute inset-2.5 rounded-[1.7rem] border border-[#E9C48A]/25 sm:inset-3 sm:rounded-[2.1rem]" />

        <div className="relative flex items-center justify-center gap-2 sm:gap-6">
          <Arrow />
          <h2 className="whitespace-nowrap text-center font-display text-[1.3rem] font-medium uppercase leading-none tracking-[0.12em] text-[#FFB8D6] min-[400px]:text-[1.45rem] sm:text-[1.9rem] sm:tracking-[0.18em] lg:text-[2.15rem]" aria-label={title}>
            {title.split("").map((ch, i) => (
              <motion.span key={i} aria-hidden className="inline-block" initial={{ opacity: 0, y: 18, filter: "blur(6px)" }} whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                viewport={{ once: true }} transition={{ duration: 0.5, delay: 0.25 + i * 0.045 }}>
                {ch === " " ? "\u00A0" : ch}
              </motion.span>
            ))}
          </h2>
          <Arrow flip />
        </div>
        <motion.p initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 1.1, duration: 0.6 }}
          className="relative mt-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.3em] text-[#E9C48A] sm:text-[12px]">
          Only while stocks last
        </motion.p>

        <div className="relative mt-5 sm:mt-7">
          {/* the row scrolls inside the card's own padding, so cards line up with the
              title and none is ever cut by the rounded edge: 2, 3 or 4 whole cards in view */}
          <div ref={row} className={cx(many
            ? "no-scrollbar flex snap-x snap-mandatory overflow-y-hidden gap-3 overflow-x-auto scroll-smooth pb-2 pt-1 sm:gap-4"
            : "grid grid-cols-2 justify-center gap-3 sm:gap-4 md:grid-cols-[repeat(auto-fit,minmax(180px,215px))]")}>
            {products.map((p, i) => (
              <motion.div key={p.id} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                transition={{ duration: 0.55, delay: 0.5 + Math.min(i, 6) * 0.09 }}
                className={cx(many && "w-[44%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-4rem)/5)]")}>
                {/* each piece on its own milk-white plate, so names and prices read clearly on the dark card */}
                <div className="h-full rounded-[1.4rem] bg-milk p-1.5 pb-2.5 shadow-[0_18px_40px_-26px_rgba(0,0,0,.8)] sm:p-2 sm:pb-3"><ProductCard product={p} hideLimited /></div>
              </motion.div>
            ))}
          </div>
          {many && <RowBar row={row} dark />}
          {many && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white transition hover:border-pink hover:bg-pink" onClick={() => slide(-1)} aria-label="Previous"><ArrowLeft size={17} /></button>
              <Link href="/shop?limited=1" className="flex h-10 items-center rounded-full bg-pink px-6 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_-12px_rgba(232,37,125,.9)] transition hover:bg-pink-deep">See all</Link>
              <button className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white transition hover:border-pink hover:bg-pink" onClick={() => slide(1)} aria-label="Next"><ArrowRight size={17} /></button>
            </div>
          )}
        </div>
      </motion.div>
    </section>
  );
}

/** A hand-drawn arrow curling down towards the products; it draws itself in, then sways. */
function Arrow({ flip }: { flip?: boolean }) {
  // as on Lucerne: the line draws itself, the arrow dips towards the products, fades, and again
  return (
    <svg viewBox="0 0 64 48" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      className="h-6 w-8 shrink-0 text-pink sm:h-10 sm:w-14" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <g className="curve-arrow">
        <path pathLength={100} d="M58 8 C 34 2, 12 10, 10 38" />
        <path pathLength={100} d="M2 29 L10 40 L19 31" />
      </g>
    </svg>
  );
}

/** Every city we deliver to, drifting past. Each name opens that city's own page. */
function DeliveryRibbon() {
  return (
    <section aria-label="Where we deliver" className="relative">
      <div className="wrap mb-4 flex items-center justify-between gap-4">
        <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-ink-mute"><MapPin size={15} className="text-pink" />We deliver to</p>
        <Link href={areaPath(HUB)} className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap py-1 text-[13.5px] font-semibold text-pink sm:text-[14px]">Prices and times<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></Link>
      </div>
      <Marquee pace={38} className="border-y border-ink/10 bg-white py-4 sm:py-5">
        {AREAS.map((c) => (
          <Link key={c.slug} href={areaPath(c)} className="group flex items-center gap-6 pr-6 font-display text-[1.7rem] font-semibold italic leading-none text-ink transition-colors hover:text-pink sm:gap-8 sm:pr-8 sm:text-[2.4rem]">
            {c.name}<span className="h-2 w-2 shrink-0 rotate-45 bg-pink transition-transform duration-300 group-hover:rotate-[225deg]" />
          </Link>
        ))}
      </Marquee>
    </section>
  );
}

function SectionHead({ title, href, action }: { title: string; href: string; action: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 className="text-[1.75rem] font-semibold leading-none min-[400px]:text-[2rem] sm:text-[2.75rem]">{title}</h2>
      <Link href={href} className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap py-1 text-[13.5px] font-semibold text-pink sm:text-[14px]">{action}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></Link>
    </div>
  );
}

// ───────────────────────────── Hero ─────────────────────────────

function Hero({ settings, brands }: { settings: Settings; brands: string[] }) {
  const shades = settings.heroShades.length ? settings.heroShades : [{ name: "Pink", hex: "#EC5C93" }];
  const [active, setActive] = useState(0);
  const shade = shades[active % shades.length];
  const words = settings.heroTitle.split(" ");

  return (
    <section className="hero-stage relative -mt-16 overflow-hidden text-milk lg:-mt-[72px]" style={{ ["--shade" as any]: shade.hex }}>
      <div className="wrap relative grid items-center pb-20 pt-24 lg:min-h-[620px] lg:grid-cols-[1.05fr_0.95fr] lg:pb-24 lg:pt-28">
        <div className="relative z-10">
          <h1 className="font-display text-[2.9rem] font-semibold italic leading-[0.98] sm:text-[3.8rem] lg:text-[clamp(3.6rem,5.2vw,5.2rem)]">
            {words.map((w, i) => (
              <span key={i} className="inline-block overflow-hidden pb-[0.14em] align-bottom">
                <motion.span className="inline-block pr-[0.22em]" initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease: [0.2, 0.8, 0.2, 1] }}>{w}</motion.span>
              </span>
            ))}
          </h1>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.7 }}>
            <p className="mt-3 max-w-md text-[16px] leading-relaxed text-milk/90 sm:text-[17.5px]" dir="auto">{settings.heroText}</p>

            {/* shade picker */}
            <div className="mt-6 inline-block rounded-3xl bg-black/20 p-3 pr-4 backdrop-blur-md">
              <p className="px-1 text-[13px] text-milk/85">Try a shade on the lipstick: <span className="font-semibold text-white">{shade.name}</span></p>
              <div className="mt-2 flex flex-wrap gap-2">
                {shades.map((s, i) => (
                  <button key={s.name + i} onClick={() => setActive(i)} aria-label={`Shade ${s.name}`} aria-pressed={i === active}
                    className={cx("h-10 w-10 rounded-full border-2 transition-transform duration-300 hover:scale-110", i === active ? "scale-110 border-white shadow-[0_0_0_3px_rgba(255,255,255,.3)]" : "border-white/50")}
                    style={{ background: s.hex }} />
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={settings.heroLink || "/shop"} className="btn-light min-w-[150px] shadow-lift">{settings.heroCta}<ArrowRight size={18} /></Link>
              {settings.shadeMatchOn && <a href="#shade-match" className="btn min-w-[150px] border-2 border-white/90 bg-ink/55 text-white backdrop-blur-md hover:bg-white hover:text-ink">Find my shade</a>}
            </div>
          </motion.div>
        </div>

        {/* the 3D lipstick */}
        <div className="relative mt-4 h-[42svh] min-h-[280px] lg:mt-0 lg:h-[500px]">
          <Lipstick3D color={shade.hex} className="absolute inset-0 h-full w-full" />
        </div>
      </div>

      {brands.length > 0 && (
        <Marquee pace={34} className="absolute inset-x-0 bottom-0 border-t border-milk/15 bg-black/30 py-3 sm:bg-black/25 sm:backdrop-blur-md">
          {brands.map((b) => (
            <span key={b} className="flex items-center gap-10 pr-10 font-display text-lg italic text-milk/90">{b}<span className="h-1.5 w-1.5 rotate-45 bg-gold-light" /></span>
          ))}
        </Marquee>
      )}
    </section>
  );
}

// ───────────────────────────── Deal of the day ─────────────────────────────

function Deal({ settings, products }: { settings: Settings; products: Product[] }) {
  const left = useCountdown(settings.dealEndsAt);
  if (settings.dealEndsAt && !left) return null; // the offer has ended
  const units: [string, number][] = left ? [["days", left.days], ["hours", left.hours], ["min", left.minutes], ["sec", left.seconds]] : [];
  return (
    <section className="wrap">
      <div className="relative grid gap-6 overflow-hidden rounded-blob bg-gradient-to-br from-pink to-pink-deep p-6 text-white sm:p-9 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
        <span className="ghost-type pointer-events-none absolute -bottom-10 -left-4 select-none font-display text-[11rem] font-bold italic leading-none sm:text-[15rem]" aria-hidden>deal</span>
        <div className="relative">
          <h2 className="text-[2.6rem] font-semibold leading-[0.95] sm:text-[3.6rem]">{settings.dealTitle}</h2>
          {left && (
            <div className="mt-5 flex gap-2" role="timer" aria-label="Time left">
              {units.map(([label, n]) => (
                <div key={label} className="w-[62px] rounded-2xl bg-white/15 py-2.5 text-center backdrop-blur sm:w-[72px]">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={n} className="price block text-2xl sm:text-3xl" initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ duration: 0.25 }}>
                      {String(n).padStart(2, "0")}
                    </motion.span>
                  </AnimatePresence>
                  <span className="text-[11px] text-white/75">{label}</span>
                </div>
              ))}
            </div>
          )}
          <Link href="/offers" className="btn-light mt-6">See all offers<ArrowRight size={18} /></Link>
        </div>
        <div className={cx("relative grid gap-2.5", ["", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3"][products.length])}>
          {products.map((p) => {
            const shade = firstAvailable(p);
            return (
              <Link key={p.id} href={`/product/${p.slug}`} className="group flex items-center gap-3 rounded-3xl bg-white p-2.5 text-ink transition hover:-translate-y-1 sm:block sm:p-3">
                <ProductVisual image={p.images[0]} art={p.art} color={shade?.hex} className="h-24 w-20 shrink-0 rounded-2xl sm:aspect-square sm:h-auto sm:w-full" artClass="transition-transform duration-500 group-hover:rotate-[-6deg] group-hover:scale-110" />
                <div className="min-w-0 sm:mt-3">
                  <p className="text-[12px] font-semibold text-pink">{p.brandName}</p>
                  <p className="line-clamp-2 text-[14.5px] font-medium leading-snug">{p.name}</p>
                  <p className="price mt-1 text-[17px] text-pink-deep">
                    {money(finalPrice(p), settings.currency)}
                    {finalPrice(p) < p.price && <s className="ml-1.5 text-[13px] font-normal text-ink-mute">{money(p.price, settings.currency)}</s>}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────────── Shade match ─────────────────────────────

const FAMILIES = [
  { id: "nude", name: "Nude", hex: "#C98B7B" }, { id: "pink", name: "Pink", hex: "#EC5C93" }, { id: "red", name: "Red", hex: "#C2183F" },
  { id: "berry", name: "Berry", hex: "#6E1238" }, { id: "coral", name: "Coral", hex: "#F0624D" }, { id: "brown", name: "Brown", hex: "#8A5346" },
];

function ShadeMatch() {
  const [family, setFamily] = useState("pink");
  const { data, isPlaceholderData } = useProducts({ family, limit: 4 });
  const current = FAMILIES.find((f) => f.id === family)!;
  return (
    <section id="shade-match" className="scroll-mt-24 overflow-hidden bg-ink py-12 text-milk sm:py-16">
      <div className="wrap grid items-center gap-8 lg:grid-cols-[400px_1fr] lg:gap-12">
        <div className="text-center lg:text-left">
          <h2 className="text-[2.6rem] font-semibold italic leading-none sm:text-[3.6rem]">Find your shade</h2>
          <p className="mt-3 text-[15.5px] text-milk/75">The compact opens for you. Tap the colour you feel like wearing today.</p>
          <div className="mt-2"><Compact shades={FAMILIES} active={family} onPick={setFamily} /></div>
        </div>
        <div>
          <div className={cx("rounded-blob bg-milk p-3 text-ink transition-opacity sm:p-5", isPlaceholderData && "opacity-60")}>
            {data && data.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                {data.map((p) => <ProductCard key={`${family}-${p.id}`} product={pinFamily(p, family)} />)}
              </div>
            ) : (
              <p className="py-10 text-center text-ink-soft">No {current.name.toLowerCase()} shades in stock right now. Try another colour.</p>
            )}
          </div>
          <div className="mt-5 text-center lg:text-left">
            <Link href={`/shop?family=${family}`} className="btn border border-milk/40 text-milk hover:bg-milk hover:text-ink">See every {current.name.toLowerCase()} shade<ArrowRight size={18} /></Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Put shades of the chosen colour family first, so the card opens on them. */
function pinFamily(p: Product, family: string): Product {
  return { ...p, shades: [...p.shades].sort((a, b) => Number(b.family === family && b.stock > 0) - Number(a.family === family && a.stock > 0)) };
}

// ───────────────────────────── Banners ─────────────────────────────

const TONES: Record<Banner["tone"], { box: string; art: string; btn: string }> = {
  pink: { box: "bg-pink text-white", art: "#FFD0E2", btn: "btn-light" },
  ink: { box: "bg-ink text-milk", art: "#C9A56B", btn: "btn-light" },
  blush: { box: "bg-blush text-ink", art: "#E8257D", btn: "btn-ink" },
  gold: { box: "bg-gold-light text-ink", art: "#B3125C", btn: "btn-ink" },
};

/** Which 3D products float in a banner, picked from where it leads. */
function bannerArt(link: string, flip: boolean): ArtKind[] {
  const l = link.toLowerCase();
  if (/lip/.test(l)) return ["gloss", "lipstick", "lipstick"];
  if (/eye|lash|mascara/.test(l)) return ["mascara", "palette", "mascara"];
  if (/face|skin|foundation/.test(l)) return ["foundation", "compact", "brush"];
  if (/nail/.test(l)) return ["polish", "polish", "brush"];
  if (/cheek|blush/.test(l)) return ["compact", "brush", "gloss"];
  return flip ? ["mascara", "palette", "gloss"] : ["gloss", "lipstick", "compact"];
}

/**
 * A promo banner. With no photo, three real 3D product renders float in it at
 * different depths; they tilt with the mouse (and sway on their own on a phone),
 * so the card feels like a small studio set rather than a flat block.
 */
function BannerCard({ banner, flip }: { banner: Banner; flip: boolean }) {
  const tone = TONES[banner.tone] || TONES.pink;
  const box = useRef<HTMLAnchorElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const kinds = bannerArt(banner.link || "", flip);
  // the shop's own products from the banner's link (its category or brand), shown as photos
  const query = new URLSearchParams((banner.link || "").split("?")[1] || "");
  const filter = { category: query.get("category"), brand: query.get("brand"), limit: 8 };
  const { data: picks } = useProducts(filter, !banner.image && !!(filter.category || filter.brand));
  const photos = (picks || []).filter((p) => p.images?.length).slice(0, 3);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setTilt({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
  };
  // three renders standing in a loose group inside the card (none lies across it or runs off the edge)
  const layers = [
    { kind: kinds[0], depth: 1, cls: "right-[30%] top-[10%] h-[78%] rotate-[4deg]", delay: "0s" },
    { kind: kinds[1], depth: 0.6, cls: "right-[58%] top-[30%] h-[58%] -rotate-[10deg] hidden sm:block", delay: "-1.6s" },
    { kind: kinds[2], depth: 1.4, cls: "right-[6%] top-[26%] h-[62%] rotate-[12deg]", delay: "-3.1s" },
  ];
  // the photo cards fan out like prints laid on a table
  const fan = [
    "left-[2%] top-[20%] w-[44%] -rotate-[9deg]",
    "left-[28%] top-[8%] z-10 w-[50%] rotate-[2deg]",
    "left-[54%] top-[24%] w-[44%] rotate-[10deg]",
  ];
  return (
    <Reveal>
      <Link ref={box} href={banner.link || "/shop"} onPointerMove={move} onPointerLeave={() => setTilt({ x: 0, y: 0 })}
        className={cx("group relative flex min-h-[250px] items-end overflow-hidden rounded-blob p-6 sm:min-h-[320px] sm:p-9", tone.box)}
        style={{ perspective: "900px" }}>
        {banner.image ? (
          <>
            <img src={banner.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
            <span className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent" />
          </>
        ) : photos.length >= 2 ? (
          <>
            <span className="pointer-events-none absolute -right-10 -top-16 h-80 w-80 rounded-full bg-white/25 blur-3xl" />
            <span className="pointer-events-none absolute inset-y-0 right-0 w-[54%] sm:right-[2%] sm:w-[46%]"
              style={{ transform: `rotateY(${tilt.x * 10}deg) rotateX(${-tilt.y * 8}deg)`, transition: "transform .35s cubic-bezier(.2,.7,.2,1)" }}>
              {photos.map((p, i) => (
                <span key={p.id} className={cx("absolute", photos.length === 2 ? fan[i * 2] : fan[i])}>
                  <span className="block animate-floaty" style={{ animationDelay: `${-i * 1.4}s`, animationDuration: `${5 + i}s` }}>
                    <span className="block aspect-[4/5] overflow-hidden rounded-[1.1rem] bg-white p-1.5 shadow-[0_18px_34px_-14px_rgba(38,16,28,.45)] transition-transform duration-500 group-hover:scale-[1.04] sm:rounded-[1.4rem] sm:p-2">
                      <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full rounded-[0.8rem] object-contain" />
                    </span>
                  </span>
                </span>
              ))}
            </span>
          </>
        ) : (
          <>
            {/* studio light and a soft floor reflection */}
            <span className="pointer-events-none absolute -right-10 -top-16 h-80 w-80 rounded-full bg-white/25 blur-3xl" />
            <span className="pointer-events-none absolute bottom-6 right-[12%] h-8 w-[46%] rounded-[50%] bg-black/20 blur-xl" />
            <span className="pointer-events-none absolute inset-y-0 right-0 w-[50%] sm:w-[46%]"
              style={{ transformStyle: "preserve-3d", transform: `rotateY(${tilt.x * 16}deg) rotateX(${-tilt.y * 12}deg)`, transition: "transform .35s cubic-bezier(.2,.7,.2,1)" }}>
              {layers.map((l, i) => (
                <span key={i} className={cx("absolute", l.cls)}
                  style={{ transform: `translate3d(${tilt.x * 26 * l.depth}px, ${tilt.y * 18 * l.depth}px, ${l.depth * 40}px)`, transition: "transform .35s cubic-bezier(.2,.7,.2,1)" }}>
                  <span className="block h-full animate-floaty" style={{ animationDelay: l.delay, animationDuration: `${5 + i}s` }}>
                    <ProductArt kind={l.kind} color={tone.art} className="h-full drop-shadow-[0_22px_24px_rgba(38,16,28,.35)] transition-transform duration-700 group-hover:scale-[1.06]" />
                  </span>
                </span>
              ))}
            </span>
          </>
        )}
        <div className={cx("relative max-w-[48%] sm:max-w-[52%]", banner.image && "max-w-[70%] text-white")}>
          <h3 className="text-[1.75rem] font-semibold leading-[0.98] sm:text-[2.5rem] xl:text-[2.8rem]">{banner.title}</h3>
          {banner.text && <p className="mt-2 text-[14.5px] opacity-85">{banner.text}</p>}
          {banner.cta && <span className={cx(tone.btn, "btn-sm mt-4")}>{banner.cta}<ArrowRight size={15} /></span>}
        </div>
      </Link>
    </Reveal>
  );
}
