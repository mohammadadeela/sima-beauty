import { useEffect } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowRight, BadgeCheck, Banknote, Clock, Gift, Languages, MapPin, Truck } from "lucide-react";
import { ProductGrid } from "@/components/product/ProductCard";
import { Accordion, Reveal } from "@/components/ui/basics";
import { cx } from "@/lib/format";
import { useProducts, useSettings } from "@/lib/queries";
import { AREAS, HUB, ZONE_LABEL, areaCopy, areaPath, findArea, zoneFor, type AreaZone, type Lang } from "@shared/areas";
import { NotFound } from "./Browse";

const ZONES: AreaZone[] = ["westBank", "jerusalem", "interior"];
const rise = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] as const } } };

/**
 * A city's own page ("Original makeup in Ramallah") and the country page that
 * lists them all, in English and Arabic. Every word and number comes from
 * areaCopy(), the same text the server gives to search engines.
 */
export default function AreaPage({ slug, lang }: { slug: string; lang: Lang }) {
  const s = useSettings();
  const area = findArea(slug);
  const products = useProducts({ sort: "popular", limit: 8 }, !!area);
  const copy = area && s ? areaCopy(area, s, lang) : null;

  useEffect(() => {
    if (!copy) return;
    document.title = copy.title;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = "en"; };
  }, [copy?.title, lang]);

  if (!area) return <NotFound />;
  if (!s || !copy) return <div className="min-h-[70vh]" />;

  const hub = area.zone === null;
  const ar = lang === "ar";
  const chipIcons = hub ? [MapPin, Banknote, BadgeCheck] : [Clock, Truck, Banknote, BadgeCheck];
  const groups = ZONES.map((zone) => ({ zone, cities: AREAS.filter((a) => a.zone === zone && a.slug !== area.slug) })).filter((g) => g.cities.length && zoneFor(s, g.zone));
  const offer = !hub && copy.zones[0]?.offer;

  return (
    <div dir={copy.dir} lang={lang} className={cx("pb-16", ar && "font-[Tajawal,Figtree,system-ui,sans-serif]")}>
      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-pink-glow via-pink to-pink-deep text-white">
        <div className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-white/20 blur-3xl motion-safe:animate-[drift_14s_ease-in-out_infinite]" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 right-[-6rem] h-96 w-96 rounded-full bg-pink-deep/60 blur-3xl motion-safe:animate-[drift_18s_ease-in-out_infinite_reverse]" aria-hidden />
        <motion.div initial="hidden" animate="show" transition={{ staggerChildren: 0.09 }} className="wrap relative py-10 sm:py-16 lg:py-20">
          <motion.div variants={rise} className="flex items-center justify-between gap-3">
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-4 text-[13px] font-semibold backdrop-blur"><MapPin size={15} />{copy.eyebrow}</span>
            <Link href={areaPath(area, ar ? "en" : "ar")} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/35 px-4 text-[13px] font-semibold transition hover:bg-white hover:text-pink-deep" lang={ar ? "en" : "ar"}>
              <Languages size={15} />{copy.otherLang}
            </Link>
          </motion.div>
          <motion.h1 variants={rise} className={cx("mt-6 max-w-[16ch] font-semibold leading-[1.02] text-[2.7rem] min-[400px]:text-[3.1rem] sm:text-[4.4rem] lg:text-[5.4rem]", ar ? "leading-[1.2]" : "italic")}>{copy.h1}</motion.h1>
          <motion.p variants={rise} className="mt-4 max-w-md text-[16px] text-white/90 sm:text-[18px]">{copy.sub}</motion.p>
          <motion.ul variants={rise} className="mt-6 flex flex-wrap gap-2">
            {copy.chips.map((chip, i) => {
              const Icon = chipIcons[i] || BadgeCheck;
              return <li key={chip} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/15 px-4 text-[14px] font-semibold backdrop-blur"><Icon size={16} />{chip}</li>;
            })}
          </motion.ul>
          {offer && <motion.p variants={rise} className="mt-3 inline-flex items-center gap-2 text-[14.5px] font-medium text-white/95"><Gift size={16} />{offer}</motion.p>}
          <motion.div variants={rise} className="mt-8">
            <Link href="/shop" className="btn-light min-w-[170px] shadow-lift">{copy.cta}<ArrowRight size={18} /></Link>
          </motion.div>

          {hub && (
            <motion.div variants={rise} className="mt-10 grid gap-2.5 sm:grid-cols-3">
              {copy.zones.map((z) => (
                <div key={z.zone} className="rounded-3xl bg-white/15 p-5 backdrop-blur">
                  <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/80">{z.label}</p>
                  <p className="mt-2 font-display text-[2.4rem] font-semibold leading-none">{z.price}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-[14.5px] font-medium"><Clock size={15} />{z.eta}</p>
                  {z.offer && <p className="mt-1.5 flex items-start gap-1.5 text-[13.5px] text-white/85"><Gift size={15} className="mt-0.5 shrink-0" />{z.offer}</p>}
                </div>
              ))}
            </motion.div>
          )}
        </motion.div>
      </section>

      {/* ── Products ── */}
      <section className="wrap mt-10 sm:mt-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-[1.75rem] font-semibold leading-none min-[400px]:text-[2rem] sm:text-[2.75rem]">{copy.productsTitle}</h2>
          <Link href="/shop" className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap py-1 text-[13.5px] font-semibold text-pink sm:text-[14px]">{copy.allProducts}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:-scale-x-100" /></Link>
        </div>
        {/* product cards keep the store's own (English) layout */}
        <div dir="ltr" className="mt-6"><ProductGrid products={products.data} loading={products.isLoading} count={8} /></div>
      </section>

      {/* ── How it works ── */}
      <section className="wrap mt-12 sm:mt-16">
        <h2 className="text-[1.75rem] font-semibold leading-none min-[400px]:text-[2rem] sm:text-[2.75rem]">{copy.stepsTitle}</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3 sm:gap-5">
          {copy.steps.map((st, i) => (
            <Reveal key={st.title} delay={i * 0.08}>
              <div className="group relative h-full overflow-hidden rounded-blob bg-white p-6 shadow-soft transition-transform duration-300 hover:-translate-y-1.5">
                <span className="pointer-events-none absolute -top-3 font-display text-[6.5rem] font-semibold italic leading-none text-blush transition-colors duration-300 group-hover:text-blush-deep ltr:right-4 rtl:left-4" aria-hidden>{i + 1}</span>
                <p className="relative mt-12 font-display text-[1.9rem] font-semibold leading-none">{st.title}</p>
                <p className="relative mt-2 text-[15px] text-ink-soft">{st.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Questions + cities ── */}
      <section className="wrap mt-12 grid gap-10 sm:mt-16 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 className="text-[1.75rem] font-semibold leading-none min-[400px]:text-[2rem] sm:text-[2.75rem]">{copy.faqTitle}</h2>
          <div className="mt-4 [&_button]:text-start">
            {copy.faqs.map((f, i) => <Accordion key={f.q} title={f.q} defaultOpen={i === 0}>{f.a}</Accordion>)}
          </div>
        </div>
        <div>
          <h2 className="text-[1.75rem] font-semibold leading-none min-[400px]:text-[2rem] sm:text-[2.75rem]">{copy.citiesTitle}</h2>
          <div className="mt-5 space-y-5">
            {groups.map((g) => (
              <div key={g.zone}>
                <p className="mb-2.5 text-[12.5px] font-semibold uppercase tracking-[0.14em] text-ink-mute">{ZONE_LABEL[g.zone][lang]}</p>
                <div className="flex flex-wrap gap-2">
                  {g.cities.map((c) => <Link key={c.slug} href={areaPath(c, lang)} className="chip h-10 px-4 text-[14px] hover:-translate-y-0.5 hover:bg-pink hover:text-white">{ar ? c.ar : c.name}</Link>)}
                </div>
              </div>
            ))}
            {!hub && (
              <Link href={areaPath(HUB, lang)} className="group inline-flex items-center gap-1.5 text-[14px] font-semibold text-pink">
                {areaCopy(HUB, s, lang).breadcrumb}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:-scale-x-100" />
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
