import { useEffect, useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { animate, AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import {
  ArrowDownRight, ArrowUpRight, Bot, ChevronDown, Eye, Facebook, Ghost, Globe, Instagram, Link2, MessageCircle, Monitor, Music2,
  RefreshCw, Repeat2, Search, Share2, ShoppingBag, Smartphone, Tablet, type LucideIcon,
} from "lucide-react";
import type { VisitorPeople, VisitorPerson, VisitorsReport } from "@shared/types";
import { api } from "@/lib/api";
import { cx } from "@/lib/format";
import { Spinner } from "@/components/ui/basics";
import { Badge, Card, PageHead } from "./ui";
import { useT, type T } from "./i18n";

// Real shoppers and where they came from (see server/visitors.ts).

/** Each place a visit can come from. The five with a colour are drawn on their own in the charts, always in this order; the rest share grey. */
const SOURCES: Record<string, { label: string; icon: LucideIcon; color?: string; darkIcon?: boolean }> = {
  instagram: { label: "Instagram", icon: Instagram, color: "#E8257D" },
  direct: { label: "Direct", icon: Link2, color: "#F2A600", darkIcon: true },
  ai: { label: "AI assistants", icon: Bot, color: "#6A4CE2" },
  google: { label: "Google", icon: Search, color: "#00B894", darkIcon: true },
  facebook: { label: "Facebook", icon: Facebook, color: "#257DE0" },
  tiktok: { label: "TikTok", icon: Music2 },
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  snapchat: { label: "Snapchat", icon: Ghost },
  search: { label: "Other search engines", icon: Search },
  social: { label: "Other social apps", icon: Share2 },
  referral: { label: "Other websites", icon: Globe },
};
const CHART_ORDER = ["instagram", "direct", "ai", "google", "facebook"] as const;
const OTHER_COLOR = "#A69CA2";
const colorOf = (source: string) => SOURCES[source]?.color || OTHER_COLOR;

const RANGES = [
  { value: "today", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];
const DEVICES: Record<string, { label: string; icon: LucideIcon }> = {
  mobile: { label: "Phone", icon: Smartphone },
  tablet: { label: "Tablet", icon: Tablet },
  desktop: { label: "Computer", icon: Monitor },
};

const num = (n: number) => n.toLocaleString("en-US");
const share = (part: number, whole: number) => {
  if (whole <= 0 || part <= 0) return "0%";
  const p = (part / whole) * 100;
  return p < 1 ? "<1%" : `${Math.round(p)}%`;
};
const ease = [0.2, 0.7, 0.2, 1] as const;

export default function Visitors() {
  const t = useT();
  const [range, setRange] = useState("7");
  const { data, isError, isFetching, refetch } = useQuery<VisitorsReport>({
    queryKey: [`/api/admin/visitors?range=${range}`],
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: 120_000,
  });

  const head = (
    <PageHead title={t("Visitors")} hint={t("Real shoppers, and where they came from.")}>
      <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto" role="group" aria-label={t("Period")}>
        {RANGES.map((r) => (
          <button key={r.value} type="button" onClick={() => setRange(r.value)} aria-pressed={range === r.value} className={cx("chip shrink-0", range === r.value && "chip-on")}>
            {t(r.label)}
          </button>
        ))}
        <button type="button" onClick={() => refetch()} disabled={isFetching} aria-label={t("Refresh")} title={t("Refresh")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/15 bg-white text-ink-soft transition hover:border-pink hover:text-pink disabled:opacity-60">
          <RefreshCw size={15} className={cx(isFetching && "animate-spin")} />
        </button>
      </div>
    </PageHead>
  );

  if (!data) {
    return (
      <>
        {head}
        {isError ? (
          <Card className="text-center">
            <p className="text-[15px] font-semibold">{t("The visitors could not be loaded.")}</p>
            <button type="button" onClick={() => refetch()} className="btn-pink btn-sm mt-4">{t("Try again")}</button>
          </Card>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
            <div className="skeleton h-64 rounded-3xl" />
            <div className="grid gap-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-[76px] rounded-3xl" />)}</div>
          </div>
        )}
      </>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {head}
      <Report key={data.range} data={data} t={t} />
    </MotionConfig>
  );
}

function Report({ data, t }: { data: VisitorsReport; t: T }) {
  const { totals } = data;
  const days = data.daily.length;
  const before = data.previous.visitors;
  const change = before > 0 ? Math.round(((totals.visitors - before) / before) * 100) : null;
  const sourceName = (key: string) => t(SOURCES[key]?.label || key);

  // The five named sources in their fixed order, then everything else as one grey part.
  const parts = useMemo(() => {
    const named = CHART_ORDER.map((key) => ({ key: key as string, visits: data.sources.find((s) => s.source === key)?.visits || 0 }));
    const other = totals.visits - named.reduce((sum, p) => sum + p.visits, 0);
    return [...named, { key: "other", visits: Math.max(0, other) }].filter((p) => p.visits > 0);
  }, [data.sources, totals.visits]);
  const partName = (key: string) => (key === "other" ? t("Other") : sourceName(key));

  const ai = data.sources.find((s) => s.source === "ai");
  const topSource = Math.max(1, ...data.sources.map((s) => s.visits));
  const regions = useMemo(() => { try { return new Intl.DisplayNames([t.lang], { type: "region" }); } catch { return null; } }, [t.lang]);
  // The 48 area is "the Interior" everywhere on the site.
  const countryName = (code: string) => (code === "IL" ? t("Interior") : code === "PS" ? t("Palestine") : regions?.of(code) || code);
  const locale = t.lang === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const pageName = (path: string) => {
    if (path === "/") return t("Home page");
    try { return decodeURIComponent(path); } catch { return path; }
  };

  // "23 Dec, 02:19"; in Arabic "23/12 · 02:19", because the long month names crowd a phone row.
  const when = (iso: string) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return t.rtl ? `${d.getDate()}/${d.getMonth() + 1} · ${time}` : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
  };

  const stats = [
    { icon: Eye, label: t("Visits"), note: t("Pages viewed: {n}", { n: num(totals.pageviews) }), value: num(totals.visits) },
    { icon: Repeat2, label: t("New visitors"), note: t("Returning visitors: {n}", { n: num(totals.returningVisitors) }), value: num(totals.newVisitors) },
    { icon: ShoppingBag, label: t("Visits that ordered"), note: t("{p} of visits", { p: share(totals.orders, totals.visits) }), value: num(totals.orders) },
  ];

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
        {/* The headline: how many real people, and the mix of where they came from */}
        <Rise className="relative overflow-hidden rounded-3xl bg-ink p-6 text-milk shadow-lift sm:p-8">
          <div className="pointer-events-none absolute -end-20 -top-28 h-72 w-72 rounded-full bg-pink/45 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-32 start-10 h-56 w-56 rounded-full bg-pink-deep/40 blur-3xl" aria-hidden />
          <div className="relative">
            <p className="text-[13.5px] font-semibold text-milk/65">{t("Real visitors")}</p>
            <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-3">
              <p className="font-display text-[4.6rem] leading-[0.8] sm:text-[6rem]" data-testid="stat-visitors"><CountUp value={totals.visitors} /></p>
              {change != null && (
                <p className="mb-1 flex items-center gap-1.5 text-[13px] text-milk/70">
                  <span className={cx("flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-bold", change >= 0 ? "bg-emerald-400/20 text-emerald-200" : "bg-white/15 text-milk")} dir="ltr">
                    {change >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{change >= 0 ? "+" : ""}{change}%
                  </span>
                  {days === 1 ? t("vs yesterday") : t("vs the {n} days before", { n: days })}
                </p>
              )}
            </div>

            <div className="mt-8 flex h-3.5 gap-[2px] overflow-hidden rounded-full bg-white/10" role="img"
              aria-label={parts.map((p) => `${partName(p.key)} ${share(p.visits, totals.visits)}`).join(", ") || t("No visits in this period yet")}>
              {parts.map((p, i) => (
                <motion.span key={p.key} className="h-full origin-left rtl:origin-right" style={{ width: `${(p.visits / totals.visits) * 100}%`, background: colorOf(p.key) }}
                  initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.15 + i * 0.07, ease }} />
              ))}
            </div>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
              {parts.slice().sort((a, b) => b.visits - a.visits).slice(0, 4).map((p) => (
                <li key={p.key} className="flex items-center gap-2 text-milk/80">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(p.key) }} />
                  {partName(p.key)}<b className="price text-milk" dir="ltr">{share(p.visits, totals.visits)}</b>
                </li>
              ))}
              {!parts.length && <li className="text-milk/60">{t("No visits in this period yet")}</li>}
            </ul>
          </div>
        </Rise>

        <div className="grid gap-3">
          {stats.map((s, i) => (
            <Rise key={s.label} delay={0.08 + i * 0.06} className="flex items-center gap-3.5 rounded-3xl bg-white px-5 py-4 shadow-soft">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blush-soft text-pink-deep"><s.icon size={19} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold">{s.label}</span>
                <span className="block truncate text-[12.5px] text-ink-mute">{s.note}</span>
              </span>
              <span className="price text-[1.85rem] leading-none">{s.value}</span>
            </Rise>
          ))}
        </div>
      </div>

      {totals.visits === 0 ? (
        <Rise delay={0.2} className="mt-4 rounded-3xl bg-white px-6 py-12 text-center shadow-soft" data-testid="visitors-empty">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blush-soft text-pink"><Eye size={24} /></span>
          <p className="mt-4 text-[16px] font-bold">{t("No visits in this period yet")}</p>
          <p className="mx-auto mt-1 max-w-sm text-[13.5px] text-ink-mute">{t("Counting started when this page went live. Numbers appear with the first shoppers.")}</p>
        </Rise>
      ) : (
        <>
          <div className="mt-4 grid gap-4 xl:grid-cols-[1.45fr_1fr]">
            <Rise delay={0.2}>
              <Card title={t("Where they came from")} className="h-full">
                <ul className="divide-y divide-ink/[0.07]">
                  {data.sources.map((s) => {
                    const meta = SOURCES[s.source];
                    const Icon = meta?.icon || Globe;
                    return (
                      <li key={s.source} className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0" data-testid={`source-${s.source}`}>
                        <span className={cx("mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full", meta?.darkIcon ? "text-ink" : "text-white")} style={{ background: colorOf(s.source) }}><Icon size={18} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-2 text-[14.5px] font-semibold">
                              <span className="truncate">{sourceName(s.source)}</span>
                              {s.paidVisits > 0 && <Badge tone="grey">{t("Ads: {n}", { n: num(s.paidVisits) })}</Badge>}
                            </span>
                            <Count n={s.visits} of={totals.visits} className="text-[15.5px]" />
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blush-soft">
                            <motion.div className="h-full rounded-full" style={{ background: colorOf(s.source) }}
                              initial={{ width: 0 }} animate={{ width: `${Math.max(2, (s.visits / topSource) * 100)}%` }} transition={{ duration: 0.7, delay: 0.25, ease }} />
                          </div>
                          <p className="mt-2 text-[12.5px] text-ink-mute">
                            {t.n(s.visitors, "{n} visitor", "{n} visitors", { n: num(s.visitors) })} · {t("{p} opened a product", { p: share(s.productVisits, s.visits) })} · {t.n(s.orders, "{n} order", "{n} orders")}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </Rise>

            <div className="grid content-start gap-4">
              <Rise delay={0.26} data-testid="ai-card">
                <Card>
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full text-white" style={{ background: colorOf("ai") }}><Bot size={19} /></span>
                    <h2 className="font-sans text-[16.5px] font-bold tracking-normal">{t("From AI assistants")}</h2>
                  </div>
                  <p className="mt-4 font-display text-[3.4rem] leading-[0.85]">{num(ai?.visits || 0)}</p>
                  <p className="mt-2 text-[13px] text-ink-mute">{t("{p} of visits", { p: share(ai?.visits || 0, totals.visits) })}</p>
                  {data.aiEngines.length > 0 ? (
                    <ul className="mt-4 divide-y divide-ink/[0.07] border-t border-ink/[0.07]">
                      {data.aiEngines.map((engine) => (
                        <li key={engine.name} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                          <span className="truncate font-medium" dir="ltr">{engine.name}</span>
                          <span className="flex shrink-0 items-center gap-2">
                            {engine.orders > 0 && <Badge tone="green">{t.n(engine.orders, "{n} order", "{n} orders")}</Badge>}
                            <b className="price">{num(engine.visits)}</b>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 rounded-2xl bg-blush-soft px-4 py-3 text-[13px] text-ink-soft">{t("Nobody came from ChatGPT, Gemini or Perplexity in this period.")}</p>
                  )}
                  <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">{t("Google's AI answers count under Google: Google does not separate them.")}</p>
                </Card>
              </Rise>
              <Rise delay={0.3}>
                <Card title={data.countries.length ? t("Device and area") : t("Device")} >
                  <ul className="grid gap-3.5">
                    {data.devices.map((d) => {
                      const meta = DEVICES[d.device] || DEVICES.desktop;
                      return (
                        <li key={d.device}>
                          <div className="flex items-center justify-between gap-3 text-[14px]">
                            <span className="flex items-center gap-2 font-medium"><meta.icon size={16} className="text-ink-mute" />{t(meta.label)}</span>
                            <Count n={d.visits} of={totals.visits} />
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-blush-soft">
                            <motion.div className="h-full rounded-full bg-pink" initial={{ width: 0 }} animate={{ width: `${Math.max(2, (d.visits / totals.visits) * 100)}%` }} transition={{ duration: 0.7, delay: 0.45, ease }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {data.countries.length > 0 && (
                    <ul className="mt-4 divide-y divide-ink/[0.07] border-t border-ink/[0.07]">
                      {data.countries.map((c) => (
                        <li key={c.country} className="flex items-center justify-between gap-3 py-2.5 text-[14px] last:pb-0">
                          <span className="min-w-0 truncate">{countryName(c.country)}</span>
                          <Count n={c.visits} of={totals.visits} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </Rise>
            </div>
          </div>

          {days > 1 && (
            <Rise delay={0.34} className="mt-4">
              <Card title={t("Visits day by day")}>
                <DayChart data={data} t={t} locale={locale} partName={partName} />
              </Card>
            </Rise>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Rise delay={0.38}>
              <Card title={t("First page they opened")} className="h-full">
                <ul className="divide-y divide-ink/[0.07]">
                  {data.landings.map((l) => (
                    <li key={l.path} className="flex items-center justify-between gap-3 py-2.5 text-[14px] first:pt-0 last:pb-0">
                      <a href={l.path} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:text-pink" dir={l.path === "/" ? undefined : "ltr"}>{pageName(l.path)}</a>
                      <b className="price shrink-0">{num(l.visits)}</b>
                    </li>
                  ))}
                </ul>
              </Card>
            </Rise>
            <Rise delay={0.42}>
              <Card title={t("Other sites and apps")} className="h-full">
                {data.referrers.length > 0 ? (
                  <ul className="divide-y divide-ink/[0.07]">
                    {data.referrers.map((r) => (
                      <li key={`${r.source}-${r.name}`} className="flex items-center justify-between gap-3 py-2.5 text-[14px] first:pt-0 last:pb-0">
                        <span className="min-w-0 truncate" dir="ltr">{r.name}</span>
                        <b className="price shrink-0">{num(r.visits)}</b>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13.5px] text-ink-mute">{t("No visits from other websites in this period.")}</p>}
              </Card>
            </Rise>
          </div>

          <Rise delay={0.46} className="mt-4">
            <People range={data.range} sources={data.sources.map((x) => x.source)} t={t} sourceName={sourceName} pageName={pageName} countryName={countryName} when={when} />
          </Rise>
        </>
      )}

      <p className="mt-5 text-[12.5px] leading-relaxed text-ink-mute">{t("Only shoppers are counted: no bots, no admin panel, and no browser this admin panel was opened in.")}</p>
    </>
  );
}

interface Names {
  t: T;
  sourceName: (key: string) => string;
  pageName: (path: string) => string;
  countryName: (code: string) => string;
  when: (iso: string) => string;
}

/** Every visitor of the period, one by one: who she is when the shop knows, and where she entered from. */
function People({ range, sources, ...names }: { range: string; sources: string[] } & Names) {
  const { t, sourceName } = names;
  const [source, setSource] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = useInfiniteQuery<VisitorPeople>({
    queryKey: ["/api/admin/visitors/people", range, source],
    queryFn: ({ pageParam }) => api(`/api/admin/visitors/people?range=${range}&source=${source}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const people = list.data?.pages.flatMap((page) => page.people) || [];
  const total = list.data?.pages[0]?.total ?? 0;

  return (
    <Card title={t("Every visitor")} hint={t("Who came, and where each one entered from.")}
      action={list.data && <span className="price shrink-0 rounded-full bg-blush-soft px-3 py-1 text-[13px] text-pink-deep">{num(total)}</span>}>
      {sources.length > 1 && (
        <div className="no-scrollbar -mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5" role="group" aria-label={t("Where they came from")}>
          {["", ...sources].map((key) => (
            <button key={key || "all"} type="button" onClick={() => { setSource(key); setOpen(null); }} aria-pressed={source === key} className={cx("chip shrink-0", source === key && "chip-on")}>
              {key && <span className="h-2 w-2 rounded-full" style={{ background: colorOf(key) }} />}
              {key ? sourceName(key) : t("All")}
            </button>
          ))}
        </div>
      )}
      {!list.data ? (
        list.isError
          ? <p className="py-6 text-center text-[13.5px] text-ink-mute">{t("The visitors could not be loaded.")}</p>
          : <div className="grid gap-2.5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12" />)}</div>
      ) : (
        <ul className={cx("divide-y divide-ink/[0.07] transition-opacity", list.isPlaceholderData && "opacity-50")}>
          {people.map((p, i) => {
            const id = `${p.code}-${p.lastAt}-${i}`;
            return <PersonRow key={id} person={p} open={open === id} onToggle={() => setOpen(open === id ? null : id)} {...names} />;
          })}
        </ul>
      )}
      {list.hasNextPage && (
        <div className="mt-4 text-center">
          <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className="btn-line btn-sm">
            {list.isFetchingNextPage ? <Spinner className="h-4 w-4" /> : t("Show more")}
          </button>
        </div>
      )}
    </Card>
  );
}

function PersonRow({ person: p, open, onToggle, t, sourceName, pageName, countryName, when }: { person: VisitorPerson; open: boolean; onToggle: () => void } & Names) {
  const entry = p.trail[0];
  const meta = SOURCES[entry?.source];
  const Icon = meta?.icon || Globe;
  const device = DEVICES[p.device] || DEVICES.desktop;
  const exactName = (v: VisitorPerson["trail"][number]) =>
    ((v.source === "ai" || v.source === "referral" || v.source === "social" || v.source === "search") && v.detail) || sourceName(v.source);
  const ordered = p.trail.some((v) => v.ordered);
  const paid = !!entry?.paid;
  const more = p.visits > 1 || !!p.orderId;

  const summary = (
    <>
      <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", meta?.darkIcon ? "text-ink" : "text-white")} style={{ background: colorOf(entry?.source || "") }}><Icon size={16} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-semibold">
          <bdi>{p.name || t("Visitor {code}", { code: p.code })}</bdi>
          {ordered && <Badge tone="green">{t("Ordered")}</Badge>}
          {paid && <Badge tone="grey">{t("Ad")}</Badge>}
          {!p.isNew && <Badge>{t("Returning")}</Badge>}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-ink-mute">
          {entry && <><span className="font-medium text-ink-soft">{exactName(entry)}</span> · <bdi>{pageName(entry.landing)}</bdi></>}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <span className="block text-[12.5px] tabular-nums text-ink-soft" dir="ltr">{when(p.lastAt)}</span>
        <span className="mt-0.5 flex items-center justify-end gap-1.5 text-[12.5px] text-ink-mute">
          <device.icon size={13} aria-label={t(device.label)} />
          {p.country && <span>{countryName(p.country)} ·</span>}
          {p.visits > 1 ? t.n(p.visits, "{n} visit", "{n} visits") : t.n(p.pageviews, "{n} page", "{n} pages")}
        </span>
      </span>
    </>
  );

  return (
    <li data-testid="visitor-row">
      {more ? (
        <button type="button" onClick={onToggle} aria-expanded={open} className={cx("-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3 text-start transition hover:bg-blush-soft/60", open && "bg-blush-soft/60")}>
          {summary}
          <ChevronDown size={16} className={cx("shrink-0 text-ink-mute transition-transform", open && "rotate-180")} />
        </button>
      ) : (
        <div className="flex items-center gap-3 py-3 pe-7">{summary}</div>
      )}
      <AnimatePresence initial={false}>
        {open && more && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }} className="overflow-hidden">
            <ol className="mb-3 ms-[18px] grid gap-2.5 border-s-2 border-blush ps-6 pt-1">
              {p.trail.map((v, n) => (
                <li key={`${v.at}-${n}`} className="relative flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[13px]">
                  <span className="absolute -start-[31px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ background: colorOf(v.source) }} />
                  <span className="tabular-nums text-ink-mute" dir="ltr">{when(v.at)}</span>
                  <span className="font-semibold">{exactName(v)}</span>
                  {v.paid && <Badge tone="grey">{t("Ad")}</Badge>}
                  <bdi className="min-w-0 truncate text-ink-soft">{pageName(v.landing)}</bdi>
                  <span className="text-ink-mute">{t.n(v.pageviews, "{n} page", "{n} pages")}</span>
                  {v.ordered && <Badge tone="green">{t("Ordered")}</Badge>}
                </li>
              ))}
            </ol>
            {p.orderId && (
              <Link href={`/admin/orders?open=${p.orderId}`} className="mb-3 ms-[18px] inline-flex items-center gap-1.5 text-[13px] font-semibold text-pink hover:text-pink-deep">
                {t("Order {number}", { number: p.orderNumber })}<ArrowUpRight size={14} className="rtl:-scale-x-100" />
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** Visits per day, stacked by source. Hover, tap or tab to a day to read it. */
function DayChart({ data, t, locale, partName }: { data: VisitorsReport; t: T; locale: string; partName: (key: string) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const days = useMemo(() => data.daily.map((d) => {
    const named = CHART_ORDER.map((key) => ({ key: key as string, visits: d.bySource[key] || 0 }));
    const other = Math.max(0, d.total - named.reduce((sum, p) => sum + p.visits, 0));
    return { day: d.day, total: d.total, parts: [...named, { key: "other", visits: other }].filter((p) => p.visits > 0) };
  }), [data.daily]);
  const top = niceTop(Math.max(1, ...days.map((d) => d.total)));
  const dayLabel = (day: string, long = false) => {
    const date = new Date(`${day}T12:00:00`);
    if (Number.isNaN(date.getTime())) return day;
    if (long) return date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
    // Arabic month names are long ("كانون الأول"): under the bars the day is written 23/12.
    return t.rtl ? `${date.getDate()}/${date.getMonth() + 1}` : date.toLocaleDateString(locale, { day: "numeric", month: "short" });
  };
  const every = Math.ceil(days.length / 7);
  const gap = days.length > 45 ? "gap-px" : days.length > 14 ? "gap-[3px]" : "gap-2";
  const last = days.length - 1;
  const shown = active != null ? days[active] : null;
  const at = active != null ? ((active + 0.5) / days.length) * 100 : 0;
  const keys = [...CHART_ORDER.filter((key) => days.some((d) => d.parts.some((p) => p.key === key))), ...(days.some((d) => d.parts.some((p) => p.key === "other")) ? ["other"] : [])];

  return (
    <div>
      <ul className="mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink-soft">
        {keys.map((key) => (
          <li key={key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: colorOf(key) }} />{partName(key)}</li>
        ))}
      </ul>
      <div dir="ltr" className="ps-8" onMouseLeave={() => setActive(null)}>
        <div className={cx("relative flex h-52 items-end", gap)}>
          {/* quiet guide lines: top, half, zero */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden>
            {[top, top / 2, 0].map((value) => (
              <div key={value} className="relative border-t border-dashed border-ink/10 last:border-solid last:border-ink/15">
                <span className="absolute -left-8 -top-2 w-6 text-right text-[10.5px] tabular-nums text-ink-mute">{num(value)}</span>
              </div>
            ))}
          </div>
          {days.map((d, i) => (
            <button key={d.day} type="button" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}
              aria-label={`${dayLabel(d.day, true)}: ${num(d.total)}`}
              className={cx("relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center rounded-t-md outline-none transition-colors focus-visible:bg-blush-soft", active === i && "bg-blush-soft")}>
              <motion.span className={cx("flex w-full max-w-[38px] origin-bottom flex-col-reverse overflow-hidden rounded-t-[4px]", days.length > 14 ? "gap-px" : "gap-[2px]")} style={{ height: `${(d.total / top) * 100}%` }}
                initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.55, delay: 0.35 + Math.min(i * 0.015, 0.5), ease }}>
                {d.parts.map((p) => <span key={p.key} className="w-full" style={{ flex: `${p.visits} 1 0`, background: colorOf(p.key) }} />)}
              </motion.span>
            </button>
          ))}
          {shown && (
            <div className="pointer-events-none absolute bottom-full z-10 mb-1 min-w-[150px] rounded-2xl bg-ink px-3.5 py-2.5 text-milk shadow-lift" dir={t.rtl ? "rtl" : "ltr"}
              style={{ left: `${at}%`, transform: `translateX(-${at}%)` }} role="status">
              <p className="flex items-baseline justify-between gap-4 text-[12.5px] font-semibold"><span>{dayLabel(shown.day, true)}</span><b className="price text-[14px]">{num(shown.total)}</b></p>
              {shown.parts.length > 0 && (
                <ul className="mt-1.5 grid gap-1 border-t border-white/15 pt-1.5 text-[12px]">
                  {shown.parts.map((p) => (
                    <li key={p.key} className="flex items-center gap-2 text-milk/85"><span className="h-2 w-2 rounded-[2px]" style={{ background: colorOf(p.key) }} /><span className="flex-1">{partName(p.key)}</span><b className="price">{num(p.visits)}</b></li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <div className={cx("mt-2 flex", gap)} aria-hidden>
          {days.map((d, i) => (
            <span key={d.day} className="relative h-4 min-w-0 flex-1">
              {(last - i) % every === 0 && (
                <span className={cx("absolute whitespace-nowrap text-[10.5px] text-ink-mute", i === last && days.length > 14 ? "right-0" : "left-1/2 -translate-x-1/2", ((last - i) / every) % 2 === 1 && "hidden sm:inline")}>{dayLabel(d.day)}</span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A round, even number at or above the tallest day, so the top and half guide lines read cleanly (4, 8, 20, 60, 200…). */
function niceTop(max: number): number {
  if (max <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 4, 6, 8, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/** A number with its share of the whole beside it: "250 54%", the same way round in English and Arabic. */
function Count({ n, of, className }: { n: number; of: number; className?: string }) {
  return (
    <span dir="ltr" className={cx("price flex shrink-0 items-baseline gap-1.5", className)}>
      {num(n)}<span className="text-[13px] font-medium text-ink-mute">{share(n, of)}</span>
    </span>
  );
}

/** A section that rises softly into place when the report opens. */
function Rise({ children, delay = 0, className, ...rest }: { children: ReactNode; delay?: number; className?: string; "data-testid"?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay, ease }} {...rest}>
      {children}
    </motion.div>
  );
}

/** Counts up to the number once, when the report opens. */
function CountUp({ value }: { value: number }) {
  const still = useReducedMotion();
  const [shown, setShown] = useState(still ? value : 0);
  useEffect(() => {
    if (still) { setShown(value); return; }
    const run = animate(0, value, { duration: 0.9, ease: [0.2, 0.7, 0.2, 1], onUpdate: (v) => setShown(Math.round(v)) });
    return () => run.stop();
  }, [value, still]);
  return <>{num(shown)}</>;
}
