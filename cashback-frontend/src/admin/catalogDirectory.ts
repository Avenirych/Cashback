import { CatalogOffer, CatalogProvider, CATEGORY_OPTIONS, computeOffer, demoCatalogProvider, PRODUCT_IMAGE } from '../catalog';

/** Local observation metadata, not a partner inventory receipt or a new product store.
 * EUR follows the existing shared demo storefront convention; offers have no currency field.
 */
export interface CatalogObservation {
  readonly source: 'demoCatalogProvider'; readonly currency: 'EUR'; readonly observedAt: string;
  readonly items: readonly CatalogOffer[];
}
export type CatalogRead = { readonly status: 'ready'; readonly data: CatalogObservation } | { readonly status: 'unavailable' };
function invalid(): never { throw new Error('ADMIN_CATALOG_INVALID'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k) || !('value' in descriptors[k]))) return invalid();
  return value as Record<string, unknown>;
}
export function catalogObservation(value: unknown): CatalogObservation {
  const data = object(value, ['source', 'currency', 'observedAt', 'items']);
  if (data.source !== 'demoCatalogProvider' || data.currency !== 'EUR' || typeof data.observedAt !== 'string' || data.observedAt.length !== 24 ||
      !Number.isFinite(Date.parse(data.observedAt)) || new Date(data.observedAt).toISOString() !== data.observedAt) return invalid();
  if (!Array.isArray(data.items) || data.items.length > 1000) return invalid();
  const ids = new Set<number>();
  const items = Array.from(data.items, value => {
    const row = object(value, ['id', 'title', 'category', 'seller', 'basePrice', 'discountPercent', 'cashbackPercent', 'qualityScore', 'popularityScore', 'deliveryScore', 'image']);
    if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id)) return invalid();
    ids.add(row.id);
    for (const key of ['title', 'seller'] as const) if (typeof row[key] !== 'string' || !(row[key] as string).trim() || (row[key] as string).length > 256) return invalid();
    if (typeof row.category !== 'string' || !(CATEGORY_OPTIONS as readonly string[]).includes(row.category) || row.image !== PRODUCT_IMAGE) return invalid();
    if (typeof row.basePrice !== 'number' || !Number.isFinite(row.basePrice) || row.basePrice < 0) return invalid();
    for (const key of ['discountPercent', 'cashbackPercent', 'qualityScore', 'popularityScore', 'deliveryScore'] as const) {
      if (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || (row[key] as number) < 0 || (row[key] as number) > 100) return invalid();
    }
    // Explicit projection: never forward provider objects or arbitrary metadata.
    const item: CatalogOffer = { id: row.id, title: row.title as string, category: row.category, seller: row.seller as string, basePrice: row.basePrice,
      discountPercent: row.discountPercent as number, cashbackPercent: row.cashbackPercent as number, qualityScore: row.qualityScore as number,
      popularityScore: row.popularityScore as number, deliveryScore: row.deliveryScore as number, image: PRODUCT_IMAGE };
    if (Object.values(computeOffer(item)).some(value => typeof value === 'number' && !Number.isFinite(value))) return invalid();
    return Object.freeze(item);
  });
  return Object.freeze({ source: 'demoCatalogProvider', currency: 'EUR', observedAt: data.observedAt, items: Object.freeze(items) });
}
export async function readAdminCatalog(provider: CatalogProvider, signal: AbortSignal): Promise<CatalogRead> {
  // No unverified source is relabelled as demo or silently connected to a real API.
  if (provider !== demoCatalogProvider) return { status: 'unavailable' };
  const items = await provider.load(signal);
  if (signal.aborted) throw new Error('ADMIN_CATALOG_CANCELLED');
  return { status: 'ready', data: catalogObservation({ source: 'demoCatalogProvider', currency: 'EUR', observedAt: new Date().toISOString(), items }) };
}
