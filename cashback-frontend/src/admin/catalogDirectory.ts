import { CatalogOffer, CatalogProvider, CATEGORY_OPTIONS, computeOffer, demoCatalogProvider, PRODUCT_IMAGE } from '../catalog';
import { useEffect, useState } from 'react';
import { createSyntheticReadProvider, SyntheticReadProvider, SyntheticView } from '../partnerIntegration/providerContracts';
import { createImportScope, finishImport, startImport } from '../partnerIntegration/importReceipt';
import { syntheticPolicy, syntheticSnapshot, syntheticSource } from '../partnerIntegration/syntheticAdapter';
import { ProjectedOffer } from '../partnerIntegration/catalogProjection';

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

export function syntheticCatalogRows(offers: readonly ProjectedOffer[], filters: { search: string; seller: string; currency: string; sort: 'identity' | 'price' }) {
  const rows = offers.filter(row => (!filters.currency || row.price.currency === filters.currency) && (!filters.seller || row.sellerId === filters.seller) &&
    [row.offerId, row.sourceId, row.productId, row.sellerId, row.title, row.sellerName].some(value => value.toLowerCase().includes(filters.search.trim().toLowerCase())));
  if (filters.sort === 'price' && !['EUR', 'GBP'].includes(filters.currency)) throw new Error('CURRENCY_REQUIRED');
  return rows.sort((a, b) => (filters.sort === 'price' ? a.price.minorUnits - b.price.minorUnits : 0) || (a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0));
}

/** Explicit fixture clock, never the operational clock or a live ingestion trigger. */
export interface SyntheticAdminSource { readonly provider: SyntheticReadProvider; readonly referenceTime: number }
export function syntheticAdminFixture(referenceTime: number): SyntheticAdminSource {
  const started = startImport(createImportScope('admin-synthetic'), syntheticSource, { id: 'fixture-1', order: 1, referenceTime });
  if (!started.ticket) throw new Error('SYNTHETIC_FIXTURE');
  const result = finishImport(started.scope, started.ticket, { kind: 'snapshot', value: syntheticSnapshot(referenceTime), policy: syntheticPolicy });
  return Object.freeze({ provider: createSyntheticReadProvider(result.scope), referenceTime });
}
/** Separate branch: tuple identities never pass through the legacy DEMO validator. */
export async function readSyntheticAdmin(source: SyntheticAdminSource, signal: AbortSignal): Promise<SyntheticView> {
  if (signal.aborted) throw new Error('CANCELLED');
  if (source.provider.kind !== 'synthetic-snapshot') throw new Error('SYNTHETIC_PROVIDER');
  const view = await source.provider.read(source.referenceTime);
  if (signal.aborted) throw new Error('CANCELLED');
  if (view.source.kind !== 'synthetic-snapshot' || view.source.live !== false || view.catalog.referenceTime !== source.referenceTime) throw new Error('SYNTHETIC_SOURCE');
  return view;
}
export function useSyntheticAdmin(source: SyntheticAdminSource) {
  const [saved, setSaved] = useState<{ source: SyntheticAdminSource; view: SyntheticView | null; failed: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let alive = true;
    const timer = setTimeout(() => { controller.abort(); if (alive) setSaved({ source, view: null, failed: true }); }, 8000);
    void readSyntheticAdmin(source, controller.signal).then(view => { if (alive && !controller.signal.aborted) setSaved({ source, view, failed: false }); })
      .catch(() => { if (alive && !controller.signal.aborted) setSaved({ source, view: null, failed: true }); }).finally(() => clearTimeout(timer));
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [source]);
  return saved?.source === source ? saved : null;
}
