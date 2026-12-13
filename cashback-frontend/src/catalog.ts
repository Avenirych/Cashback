/** UI contract. A future API adapter must map its own money/rate units into this model. */
export interface CatalogOffer {
  id: number;
  title: string;
  category: string;
  seller: string;
  basePrice: number;
  discountPercent: number;
  cashbackPercent: number;
  qualityScore: number;
  popularityScore: number;
  deliveryScore: number;
  image: string;
}
export type SortMode = "bestPrice" | "bestDiscount" | "bestCashback" | "bestDeal";
export interface ComputedOffer extends CatalogOffer {
  discounted: number;
  cashbackAmount: number;
  appliedBonus: number;
  effectivePrice: number;
  dealScore: number;
}
export interface CatalogProvider {
  load(signal: AbortSignal): Promise<readonly CatalogOffer[]>;
}
export const PRODUCT_IMAGE = "/assets/product-sample.png";
export const DEMO_BONUS_BALANCE = 240;
export const CATEGORY_OPTIONS = [
  "Books", "Films, TV, Music & Games", "Electronics & Computers",
  "Home, Garden & DIY", "Toys, Children & Baby", "Clothes, Shoes & Watches",
  "Sports & Outdoors", "Food & Grocery", "Health & Beauty", "Car & Motorbike",
  "Business, Industry & Science",
] as const;
export const round2 = (value: number) => Math.round(value * 100) / 100;

// One deterministic dataset for both catalogue views; no API, account balance or writes.
function createDemoOffers(): readonly CatalogOffer[] {
  let state = 20261009 >>> 0;
  const integer = (min: number, max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor((state / 4294967296) * (max - min + 1));
  };
  return Object.freeze(Array.from({ length: 100 }, (_, i) => Object.freeze({
    id: i + 1, title: `Sample Product #${i + 1}`,
    category: CATEGORY_OPTIONS[integer(0, CATEGORY_OPTIONS.length - 1)],
    seller: ["A", "B", "C", "D", "E"][i % 5],
    basePrice: integer(100, 200), discountPercent: integer(3, 20),
    cashbackPercent: integer(5, 15), qualityScore: integer(50, 100),
    popularityScore: integer(35, 100), deliveryScore: integer(40, 100), image: PRODUCT_IMAGE,
  })));
}
const demoOffers = createDemoOffers();
export const demoCatalogProvider: CatalogProvider = {
  async load(signal) {
    if (signal.aborted) throw new Error("CATALOG_CANCELLED");
    return demoOffers;
  },
};

export function computeOffer(item: CatalogOffer, selectedBonus = 0): ComputedOffer {
  const discounted = round2(item.basePrice * (1 - item.discountPercent / 100));
  const cashbackAmount = round2(discounted * item.cashbackPercent / 100);
  const appliedBonus = Math.min(Math.max(0, selectedBonus), DEMO_BONUS_BALANCE, Math.max(0, Math.floor(discounted - cashbackAmount)));
  const effectivePrice = round2(discounted - cashbackAmount - appliedBonus);
  return { ...item, discounted, cashbackAmount, appliedBonus, effectivePrice,
    dealScore: effectivePrice - item.discountPercent * 0.6 - item.cashbackPercent * 0.8 };
}
export function filterCatalog(items: readonly CatalogOffer[], category: string | null, query: string, text: (item: CatalogOffer) => string = item => `${item.title} ${item.category} ${item.seller}`) {
  const q = query.trim().toLowerCase();
  return items.filter(item => (!category || item.category === category) && text(item).toLowerCase().includes(q));
}
export function sortCatalog(items: readonly ComputedOffer[], mode: SortMode) {
  return [...items].sort((a, b) => mode === "bestPrice" ? a.effectivePrice - b.effectivePrice
    : mode === "bestDiscount" ? b.discountPercent - a.discountPercent
    : mode === "bestCashback" ? b.cashbackPercent - a.cashbackPercent : a.dealScore - b.dealScore);
}
