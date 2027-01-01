import type { CatalogProvider } from '../catalog';
import type { ProjectedOffer } from './catalogProjection';
import { assertReferenceTime } from './catalogProjection';
import type { SyntheticReadProvider, SyntheticView } from './providerContracts';

export interface SyntheticStorefrontSource {
  readonly kind: 'synthetic-snapshot';
  readonly provider: SyntheticReadProvider;
  readonly referenceTime: number;
}
export type StorefrontSource = Readonly<{ kind: 'demo'; provider?: CatalogProvider }> | SyntheticStorefrontSource;
export interface SyntheticStorefrontRead {
  readonly status: SyntheticView['status'];
  readonly view: SyntheticView | null;
}
const issued = new WeakSet<object>();
/** Explicit process-local test/development injection, not a user preference or authorization grant.
 * No route wires this factory into the application. Production refuses even previously issued sources. */
export function createSyntheticStorefrontSource(provider: SyntheticReadProvider, referenceTime: number): SyntheticStorefrontSource {
  if (process.env.NODE_ENV === 'production') throw new Error('SYNTHETIC_STOREFRONT_DENIED');
  assertReferenceTime(referenceTime);
  if (provider.kind !== 'synthetic-snapshot' || typeof provider.read !== 'function') throw new Error('SYNTHETIC_STOREFRONT_PROVIDER');
  const source = Object.freeze({ kind: 'synthetic-snapshot' as const, provider, referenceTime });
  issued.add(source);
  return source;
}
export async function readSyntheticStorefront(source: SyntheticStorefrontSource, signal: AbortSignal): Promise<SyntheticStorefrontRead> {
  if (signal.aborted) throw new Error('CANCELLED');
  if (process.env.NODE_ENV === 'production' || !issued.has(source)) return { status: 'unavailable', view: null };
  const view = await source.provider.read(source.referenceTime);
  if (signal.aborted) throw new Error('CANCELLED');
  if (view.source.kind !== 'synthetic-snapshot' || view.source.live !== false ||
    view.catalog.classification !== 'offline-synthetic-contract' || view.catalog.referenceTime !== source.referenceTime || view.admin.referenceTime !== source.referenceTime) {
    throw new Error('SYNTHETIC_STOREFRONT_VIEW');
  }
  return { status: view.status, view };
}
export interface SyntheticFilters {
  readonly search: string; readonly seller: string; readonly currency: string;
  readonly availability: string; readonly sort: 'identity' | 'price' | 'cashback';
}
/** Only a view ordering: no computedOffer, conversion, mixed-currency comparison or settlement. */
export function storefrontRows(offers: readonly ProjectedOffer[], filters: SyntheticFilters): ProjectedOffer[] {
  if (filters.sort === 'price' && !['GBP', 'EUR'].includes(filters.currency)) throw new Error('CURRENCY_REQUIRED');
  const query = filters.search.trim().toLowerCase();
  return offers.filter(row => (!filters.currency || row.price.currency === filters.currency) &&
    (!filters.seller || row.sellerId === filters.seller) && (!filters.availability || row.status === filters.availability) &&
    [row.offerId, row.productId, row.sellerId, row.sourceId, row.title, row.sellerName].some(value => value.toLowerCase().includes(query)))
    .sort((a, b) => (filters.sort === 'price' ? a.price.minorUnits - b.price.minorUnits : filters.sort === 'cashback' ? b.advertisedCashback.basisPoints - a.advertisedCashback.basisPoints : 0) ||
      (a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0));
}
