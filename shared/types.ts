// Types shared by the server and the browser.

export type ArtKind =
  | "lipstick" | "gloss" | "liner" | "mascara" | "palette"
  | "foundation" | "compact" | "polish" | "brush" | "perfume" | "lotion";

export const ART_KINDS: ArtKind[] = [
  "lipstick", "gloss", "liner", "mascara", "palette", "foundation", "compact", "polish", "brush", "perfume", "lotion",
];

/**
 * Colour families for shades of any product: lip and cheek colours, skin tones
 * for foundation and concealer, eye and nail colours, metallics, and "clear".
 */
export const SHADE_FAMILIES = [
  "nude", "pink", "red", "berry", "coral", "peach", "orange", "brown", "purple",
  "fair", "light", "medium", "tan", "deep",
  "gold", "bronze", "silver", "black", "white", "blue", "green", "clear",
] as const;
export type ShadeFamily = (typeof SHADE_FAMILIES)[number];

/** The swatch shown for each family in filters and pickers. */
export const SHADE_FAMILY_HEX: Record<ShadeFamily, string> = {
  nude: "#C98B7B", pink: "#EC5C93", red: "#C2183F", berry: "#6E1238", coral: "#F0624D", peach: "#F5A88E",
  orange: "#E8732C", brown: "#8A5346", purple: "#7B3FA0", fair: "#F3D9C6", light: "#E6BFA0", medium: "#C99872",
  tan: "#A8714C", deep: "#6B4029", gold: "#D4AF37", bronze: "#A8693A", silver: "#C0C4CC", black: "#1E1A1D",
  white: "#F7F4F2", blue: "#3D6FD1", green: "#3F8F5B", clear: "#EEF1F4",
};

export interface Category {
  id: number; name: string; slug: string; image: string | null;
  color: string; art: ArtKind; sortOrder: number; isActive: boolean;
  /** set on a subcategory: the category it sits in */
  parentId: number | null;
  productCount?: number;
}

export interface Brand {
  id: number; name: string; slug: string; logo: string | null;
  description: string; isFeatured: boolean; sortOrder: number; isActive: boolean;
  productCount?: number;
}

export interface Shade {
  id: number; productId: number; name: string; hex: string;
  family: string; stock: number; image: string | null; sortOrder: number;
}

export interface Product {
  id: number; name: string; slug: string;
  brandId: number | null; categoryId: number | null;
  /** every category and subcategory the product is in; categoryId is the main one */
  categoryIds: number[];
  brandName?: string | null; brandSlug?: string | null;
  categoryName?: string | null; categorySlug?: string | null;
  description: string; howToUse: string; ingredients: string;
  price: number; salePrice: number | null;
  images: string[]; videos: string[]; art: ArtKind; finish: string;
  isActive: boolean; isFeatured: boolean; isNew: boolean; isDeal: boolean; isLimited: boolean;
  /** a value set: one box with several pieces inside */
  isSet: boolean; setItems: string[];
  /** what the pieces would cost one by one, when known */
  setValue: number | null;
  soldCount: number; createdAt: string;
  shades: Shade[];
  rating: number; reviewCount: number;
}

/** What the AI (and then the admin) fills in for one bulk-upload product. */
export interface BulkData {
  name: string; brand: string; category: string; categoryIds: number[];
  description: string; howToUse: string; ingredients: string; finish: string;
  price: number | null; salePrice: number | null; stock: number;
  shades: { name: string; hex: string; family: string; stock: number }[];
  isNew: boolean; isLimited: boolean; isFeatured: boolean;
  isSet: boolean; setItems: string[];
}

export type BulkStatus = "new" | "queued" | "working" | "filled" | "error";

export interface BulkItem {
  id: number; images: string[]; status: BulkStatus;
  data: Partial<BulkData>; error: string; createdAt: string;
}

export interface BulkState {
  items: BulkItem[];
  /** an AI key is set on the server */
  aiReady: boolean;
  /** why the AI stopped the last run (no credit, wrong key...), shown until the next run */
  aiStopped: string;
  /** average seconds per product, for the time estimate */
  secondsEach: number;
}

export interface Review {
  id: number; productId: number; name: string; rating: number;
  comment: string; isApproved: boolean; createdAt: string; productName?: string;
}

export interface User {
  id: number; name: string; email: string; phone: string;
  role: "customer" | "admin"; isBlocked: boolean; createdAt: string;
  orderCount?: number; totalSpent?: number;
}

export const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderItem {
  id: number; orderId: number; productId: number | null; shadeId: number | null;
  name: string; brandName: string; shadeName: string; shadeHex: string;
  image: string; art: ArtKind; price: number; qty: number;
  /** set when the piece came as part of a saving bundle */
  bundleName: string;
}

export interface Order {
  id: number; orderNumber: string; userId: number | null;
  customerName: string; phone: string; email: string;
  city: string; address: string; notes: string;
  zoneName: string;
  subtotal: number; bundleDiscount: number; codeDiscount: number;
  discountCode: string; shipping: number; shippingDiscount: number; total: number;
  gift: string; status: OrderStatus; adminNote: string; createdAt: string;
  items: OrderItem[];
}

export interface DiscountCode {
  id: number; code: string; type: "percent" | "fixed"; value: number;
  minSubtotal: number; maxUses: number | null; usedCount: number;
  expiresAt: string | null; isActive: boolean;
}

export type ZoneOfferKind = "free" | "off" | "none";
/** offer: what this area gets once the delivery offer is unlocked (missing = free, or ₪30 off for the Interior). */
export interface Zone { id: string; name: string; price: number; eta: string; offer?: ZoneOfferKind; offerOff?: number }
export interface Faq { q: string; a: string }
export interface Banner { title: string; text: string; cta: string; link: string; image: string; tone: "pink" | "ink" | "blush" | "gold" }
export interface HeroShade { name: string; hex: string }

/** Everything the admin can edit about the storefront, as one typed object. */
export interface Settings {
  storeName: string;
  currency: string;
  // search engines
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  googleVerification: string;
  // announcement bar
  announcementOn: boolean;
  announcements: string[];
  // landing hero
  heroTitle: string;
  heroText: string;
  heroCta: string;
  heroLink: string;
  heroShades: HeroShade[];
  // home blocks
  banners: Banner[];
  shadeMatchOn: boolean;
  brandsOn: boolean;
  /** the Victoria's Secret block on the home page */
  vsOn?: boolean;
  /** the fragrance block on the home page */
  fragranceOn?: boolean;
  lashOn: boolean;
  lashTitle: string;
  lashText: string;
  lashCta: string;
  lashLink: string;
  perks: string[];
  // offers
  dealOn: boolean;
  dealTitle: string;
  dealEndsAt: string;
  welcomeOn: boolean;
  welcomeTitle: string;
  welcomeText: string;
  welcomeCode: string;
  freeShippingOn: boolean;
  freeShippingOver: number;
  giftOn: boolean;
  giftOver: number;
  giftText: string;
  bundleOn: boolean;
  bundleQty: number;
  bundlePercent: number;
  lowStockOn: boolean;
  lowStockAt: number;
  // checkout
  zones: Zone[];
  guestCheckout: boolean;
  // contact
  whatsapp: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  // content pages
  about: string;
  shippingPolicy: string[];
  exchangePolicy: string[];
  policyNote: string;
  privacyPolicy: string[];
  terms: string[];
  faqs: Faq[];
}

export interface CartLine { shadeId: number; qty: number }
export interface BundleLine { bundleId: number; qty: number }

/** One piece inside a saving bundle: a product in one shade, n times. */
export interface BundleItem {
  shadeId: number; qty: number; productId: number; slug: string; name: string; brandName: string;
  shadeName: string; shadeHex: string; hasShades: boolean; image: string; art: ArtKind; price: number; stock: number; active: boolean;
}

/** A saving bundle: several products at one price. */
export interface Bundle {
  id: number; name: string; slug: string; description: string; image: string | null;
  price: number; tag: string; isActive: boolean; isFeatured: boolean; sortOrder: number; soldCount: number;
  items: BundleItem[];
  /** what the pieces cost one by one */
  value: number;
  saving: number;
  /** how many whole bundles can be sold right now */
  available: number;
}

export interface Quote {
  bundles: {
    bundleId: number; slug: string; name: string; image: string; price: number; value: number; qty: number; available: number;
    items: { name: string; brandName: string; shadeName: string; image: string; art: ArtKind; qty: number }[];
  }[];
  lines: {
    shadeId: number; productId: number; slug: string; name: string; brandName: string;
    shadeName: string; shadeHex: string; image: string; art: ArtKind;
    price: number; compareAt: number | null; qty: number; stock: number; hasShades: boolean;
  }[];
  itemCount: number;
  subtotal: number;
  bundleDiscount: number;
  codeDiscount: number;
  discountCode: string;
  codeError: string;
  shipping: number;
  /** Normal delivery price of the chosen area, before the offer. */
  shippingFull: number;
  /** What the delivery offer took off. */
  shippingDiscount: number;
  /** The spend reached the delivery offer. */
  deliveryUnlocked: boolean;
  /** Delivery ended up free because of the offer. */
  freeShipping: boolean;
  toFreeShipping: number;
  gift: string;
  toGift: number;
  toBundle: number;
  /** Every offer that is switched on, with how close the bag is to it. Only ONE is applied. */
  offers: OfferState[];
  appliedOffer: OfferId | null;
  total: number;
  removed: number;
}

export type OfferId = "delivery" | "gift" | "bundle";

/** Why a product is suggested in the bag, strongest first. */
export type SuggestReason = "wishlist" | "delivery" | "together" | "completes" | "viewed" | "popular" | "sale" | "new";
export interface BagSuggestion { product: Product; reasons: SuggestReason[] }
export interface OfferState {
  id: OfferId;
  unlocked: boolean;
  /** 0..1 toward unlocking */
  progress: number;
  /** money still to spend (delivery, gift) or pieces still to add (bundle) */
  remaining: number;
  /** what it takes off the order (0 for the gift) */
  saving: number;
}

export interface DashboardStats {
  today: { orders: number; revenue: number };
  week: { orders: number; revenue: number };
  month: { orders: number; revenue: number };
  pending: number;
  customers: number;
  products: number;
  daily: { day: string; revenue: number; orders: number }[];
  topProducts: { name: string; qty: number; revenue: number }[];
  lowStock: { productId: number; name: string; shadeName: string; stock: number }[];
  recentOrders: Order[];
  unreadMessages: number;
  pendingReviews: number;
}

/** The admin's Visitors page: real shoppers and where they came from. */
export interface VisitorsReport {
  range: string;
  totals: { visits: number; visitors: number; newVisitors: number; returningVisitors: number; pageviews: number; productVisits: number; orders: number };
  previous: { visits: number; visitors: number };
  sources: { source: string; visits: number; visitors: number; paidVisits: number; productVisits: number; orders: number }[];
  aiEngines: { name: string; visits: number; orders: number }[];
  referrers: { name: string; source: string; visits: number }[];
  daily: { day: string; total: number; bySource: Record<string, number> }[];
  landings: { path: string; visits: number }[];
  devices: { device: string; visits: number }[];
  countries: { country: string; visits: number }[];
  recent: { at: string; source: string; detail: string; paid: boolean; landing: string; device: string; country: string; pageviews: number; isNew: boolean; ordered: boolean }[];
}

/** One visitor of the period: who (when the shop knows), where she entered from, and her visits, oldest first. */
export interface VisitorPerson {
  code: string;
  /** the customer's name, from her account or her order; empty for someone the shop does not know */
  name: string;
  orderId: number | null;
  orderNumber: string;
  visits: number;
  pageviews: number;
  lastAt: string;
  isNew: boolean;
  device: string;
  country: string;
  trail: { at: string; source: string; detail: string; paid: boolean; landing: string; pageviews: number; ordered: boolean }[];
}
export interface VisitorPeople { total: number; nextOffset: number | null; people: VisitorPerson[] }
