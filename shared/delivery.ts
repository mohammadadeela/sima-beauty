import type { Settings, Zone, ZoneOfferKind } from "./types";

// ── Delivery offer ─────────────────────────────────────────────────────────────
// Spend enough and delivery gets cheaper. What each area gets is the admin's choice:
//   free  delivery costs nothing
//   off   a fixed amount comes off the delivery price (the Interior: ₪30 off by default)
//   none  the area pays the normal price
// The same rules run on the server (the real price) and in the browser (what the
// shopper sees), so the two never disagree.

/** The Interior (48) pays for delivery even with the offer, unless the admin says otherwise. */
export function isInteriorZone(z: Pick<Zone, "id" | "name">): boolean {
  return /interior|inside|48|الداخل/i.test(`${z.id} ${z.name}`);
}

export const DEFAULT_INTERIOR_OFF = 30;

export function zoneOffer(z: Zone): { kind: ZoneOfferKind; off: number } {
  const kind: ZoneOfferKind = z.offer === "free" || z.offer === "off" || z.offer === "none" ? z.offer : isInteriorZone(z) ? "off" : "free";
  const n = Number(z.offerOff);
  const off = Number.isFinite(n) && n >= 0 ? n : DEFAULT_INTERIOR_OFF;
  return { kind, off };
}

export function deliveryOfferOn(s: Pick<Settings, "freeShippingOn" | "freeShippingOver">): boolean {
  return !!s.freeShippingOn && s.freeShippingOver > 0;
}

/** How much the offer takes off this area's delivery once it is unlocked. */
export function deliverySaving(z: Zone): number {
  const price = Math.max(0, Number(z.price) || 0);
  const o = zoneOffer(z);
  if (o.kind === "free") return price;
  if (o.kind === "off") return Math.min(o.off, price);
  return 0;
}

/** Delivery for this area once the offer is unlocked. */
export function offerPrice(z: Zone): number {
  return Math.max(0, Math.round((Number(z.price) - deliverySaving(z)) * 100) / 100);
}

/** Areas that get something from the offer, grouped for short shopper-facing text. */
export function offerSummary(s: Pick<Settings, "zones">) {
  const withSaving = s.zones.filter((z) => deliverySaving(z) > 0);
  const free = withSaving.filter((z) => offerPrice(z) === 0);
  const off = withSaving.filter((z) => offerPrice(z) > 0);
  return { free, off, any: withSaving.length > 0, allFree: free.length === s.zones.length };
}
