import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import type { BagSuggestion, Brand, Bundle, Category, Product, Quote, Review, Settings, User } from "@shared/types";
import { useEffect, useMemo, useState } from "react";
import { api, queryClient } from "./api";
import { useBag, usePrefs } from "./store";

interface Bootstrap { settings: Settings; categories: Category[]; brands: Brand[]; limitedCount: number; setCount: number; bundleCount: number; shadeFamilies: string[] }

/** Store settings, categories and brands. Loaded once and shared by every page. */
export function useBootstrap() {
  return useQuery<Bootstrap>({ queryKey: ["/api/bootstrap"], staleTime: 5 * 60_000 });
}
export function useSettings(): Settings | undefined {
  return useBootstrap().data?.settings;
}

export function useProducts(params: Record<string, string | number | boolean | undefined | null>, enabled = true) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    qs.set(k, v === true ? "1" : String(v));
  }
  return useQuery<Product[]>({ queryKey: [`/api/products?${qs}`], enabled, placeholderData: keepPreviousData });
}

export function useProduct(slug: string) {
  return useQuery<{ product: Product; reviews: Review[]; related: Product[]; bundles: Bundle[] }>({ queryKey: [`/api/products/${slug}`], retry: false });
}

/** The delivery area picked at the last checkout on this device, so the bag can speak of it. */
export function lastZoneId(): string | undefined {
  try { return JSON.parse(localStorage.getItem("sima-checkout") || "{}").zoneId || undefined; } catch { return undefined; }
}

// How often a product was already shown in the bag without being added, so the same three
// do not sit under every visit. Forgotten after two weeks.
const SEEN_KEY = "sima-bag-seen";
const SEEN_FOR = 14 * 24 * 60 * 60 * 1000;
function readSeen(): Record<number, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, { n: number; at: number }>;
    const out: Record<number, number> = {};
    for (const [id, v] of Object.entries(raw)) if (v && Date.now() - v.at < SEEN_FOR) out[Number(id)] = v.n;
    return out;
  } catch { return {}; }
}
export function markSuggestionsSeen(ids: number[]) {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, { n: number; at: number }>;
    const now = Date.now();
    for (const id of ids) { const prev = raw[id]; raw[id] = { n: Math.min(10, (prev && now - prev.at < SEEN_FOR ? prev.n : 0) + 1), at: now }; }
    for (const [id, v] of Object.entries(raw)) if (now - (v?.at || 0) >= SEEN_FOR) delete raw[id];
    localStorage.setItem(SEEN_KEY, JSON.stringify(raw));
  } catch { /* storage blocked: the list simply does not rotate */ }
}
function shopperSeed(): string {
  try {
    let id = localStorage.getItem("sima-shopper");
    if (!id) { id = Math.random().toString(36).slice(2, 12); localStorage.setItem("sima-shopper", id); }
    return id;
  } catch { return "guest"; }
}

/** "Goes well with your bag": picked on the server for this bag and this shopper. */
export function useBagSuggestions(enabled: boolean, zoneId?: string) {
  const lines = useBag((s) => s.lines);
  const bundles = useBag((s) => s.bundles) || [];
  const code = useBag((s) => s.code);
  const offer = useBag((s) => s.offer);
  const wishlist = usePrefs((s) => s.wishlist);
  const viewed = usePrefs((s) => s.recent);
  // what was already shown is read once per opening, so the list does not reshuffle while she shops
  const seen = useMemo(() => (enabled ? readSeen() : {}), [enabled]);
  const key = JSON.stringify([lines, bundles, code, offer, zoneId || ""]);
  const [settled, setSettled] = useState(key);
  useEffect(() => { const t = setTimeout(() => setSettled(key), 350); return () => clearTimeout(t); }, [key]);
  return useQuery<BagSuggestion[]>({
    queryKey: ["bag-suggestions", settled, wishlist.join(","), viewed.slice(0, 8).join(",")],
    queryFn: () => api("/api/bag/suggestions", {
      body: { lines, bundles, code, offer, zoneId, wishlist: wishlist.slice(0, 40), viewed: viewed.slice(0, 12), seen, seed: shopperSeed(), limit: 6 },
    }),
    enabled: enabled && (lines.length > 0 || bundles.length > 0),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Live prices, stock and offers for whatever is in the bag. */
export function useQuote(zoneId?: string) {
  const lines = useBag((s) => s.lines);
  const bundles = useBag((s) => s.bundles) || [];
  const code = useBag((s) => s.code);
  const offer = useBag((s) => s.offer);
  return useQuery<Quote>({
    queryKey: ["quote", lines, bundles, code, zoneId || "", offer || ""],
    queryFn: () => api("/api/quote", { body: { lines, bundles, code, zoneId, offer } }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useMe() {
  return useQuery<User | null>({ queryKey: ["/api/auth/me"], staleTime: 5 * 60_000 });
}

export function useLogout() {
  return useMutation({
    mutationFn: () => api("/api/auth/logout", { method: "POST" }),
    onSuccess: () => {
      // Drop everything private from memory the moment someone signs out.
      queryClient.removeQueries({ predicate: (q) => /^\/api\/(admin|auth\/orders)/.test(String(q.queryKey[0])) });
      queryClient.setQueryData(["/api/auth/me"], null);
    },
  });
}

export function useBundles(enabled = true) {
  return useQuery<Bundle[]>({ queryKey: ["/api/bundles"], enabled, staleTime: 60_000 });
}
