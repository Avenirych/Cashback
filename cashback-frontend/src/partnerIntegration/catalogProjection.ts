import type { CatalogOffer } from '../catalog';
import type { AcceptedState, Currency, Money, Source } from './contracts';
import { offerStatus, sourceIdentity, unchanged } from './snapshot';

export type CompatibilityReason = 'NUMERIC_ID_MAPPING_REQUIRED' | 'EXPLICIT_CURRENCY_REQUIRED' |
  'FRESHNESS_PROVENANCE_REQUIRED' | 'ADVERTISED_RATE_UNITS_REQUIRED' | 'LEGACY_DEMO_FIELDS_MISSING' |
  'MIXED_CURRENCIES' | 'LEGACY_PARTNER_ID_FORMAT' | 'DEMO_PROVIDER_IDENTITY_ONLY' | 'ADMIN_EUR_STOREFRONT_GBP';
export interface Compatibility {
  readonly status: 'incompatible'; readonly reasons: readonly CompatibilityReason[];
}
/** Ephemeral read view of one accepted offer, not another catalog store or provider. */
export interface ProjectedOffer {
  readonly sourceId: string; readonly partnerId: string; readonly sellerId: string;
  readonly productId: string; readonly offerId: string;
  readonly title: CatalogOffer['title']; readonly sellerName: CatalogOffer['seller'];
  readonly price: Money;
  readonly advertisedCashback: Readonly<{ basisPoints: number; meaning: 'advertised-only' }>;
  readonly status: ReturnType<typeof offerStatus>; readonly eligible: boolean;
  readonly actionable: false; readonly links: 'synthetic-not-exposed';
  readonly provenance: Readonly<{
    sourceRevision: number; sourceObservedAt: string; offerObservedAt: string;
    /** APP-07B does not retain the revision that last changed an individual offer. */
    offerRevision: null; validUntil: string | null;
  }>;
}
export interface CatalogProjection {
  readonly referenceTime: number; readonly classification: 'offline-synthetic-contract';
  readonly offers: readonly ProjectedOffer[];
  /** Removed records are absent; APP-07B accepted state does not retain removal history. */
  readonly removalHistory: null;
  readonly excluded: readonly Readonly<{ offerId: string; reason: Exclude<ReturnType<typeof offerStatus>, 'available'> }>[];
  /** No cross-currency sorting, sums, conversion, computedOffer or settlement. */
  readonly currencyGroups: readonly Readonly<{ currency: Currency; offerIds: readonly string[] }>[];
  readonly legacyCatalog: Compatibility; readonly legacyPartnerDirectory: Compatibility;
}
const fail = (): never => { throw new Error('PARTNER_PROJECTION_INVALID'); };
export function assertAcceptedState(value: AcceptedState): void {
  // Reuse APP-07B's state provenance gate; no forged state or second validator.
  if (unchanged(value, 'CANCELLED').receipt.code !== 'CANCELLED') fail();
}
export function assertReferenceTime(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || !Number.isFinite(new Date(value).getTime())) fail();
}
export function compatibility(reasons: readonly CompatibilityReason[]): Compatibility {
  return Object.freeze({ status: 'incompatible', reasons: Object.freeze([...reasons]) });
}
/** CatalogOffer cannot losslessly carry APP-07B identity, money or observation semantics. */
export function projectCatalog(accepted: AcceptedState, referenceTime: number): CatalogProjection {
  assertAcceptedState(accepted); assertReferenceTime(referenceTime);
  const offers: ProjectedOffer[] = [];
  for (const origin of accepted.sources) {
    const sellers = new Map(origin.sellers.map(item => [item.id, item]));
    const products = new Map(origin.products.map(item => [item.id, item]));
    for (const offer of origin.offers) {
      const seller = sellers.get(offer.sellerIdentity), product = products.get(offer.productIdentity);
      if (!seller || !product) fail(); // Defensive assertion; reconciliation already enforces it.
      const status = offerStatus(offer, referenceTime);
      offers.push(Object.freeze({ sourceId: origin.id, partnerId: origin.id, sellerId: seller.id,
        productId: product.id, offerId: offer.id, title: product.name, sellerName: seller.name,
        price: Object.freeze({ ...offer.price }), advertisedCashback: Object.freeze({ basisPoints: offer.cashbackBps, meaning: 'advertised-only' as const }),
        status, eligible: status === 'available', actionable: false, links: 'synthetic-not-exposed',
        provenance: Object.freeze({ sourceRevision: origin.revision, sourceObservedAt: origin.observedAt,
          offerObservedAt: offer.observedAt, offerRevision: null, validUntil: offer.validUntil }) }));
    }
  }
  offers.sort((a, b) => a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0);
  const currencies = (['EUR', 'GBP'] as const).filter(currency => offers.some(item => item.price.currency === currency));
  const excluded: { offerId: string; reason: Exclude<ReturnType<typeof offerStatus>, 'available'> }[] = [];
  for (const item of offers) if (item.status !== 'available') excluded.push(Object.freeze({ offerId: item.offerId, reason: item.status }));
  // Tuple identity is intentionally not submitted to the incompatible legacy ID validator.
  // A future explicitly approved view contract must preserve all components without coercion.
  return Object.freeze({ referenceTime, classification: 'offline-synthetic-contract', offers: Object.freeze(offers), removalHistory: null, excluded: Object.freeze(excluded),
    currencyGroups: Object.freeze(currencies.map(currency => Object.freeze({ currency, offerIds: Object.freeze(offers.filter(item => item.price.currency === currency).map(item => item.offerId)) }))),
    legacyCatalog: compatibility(['NUMERIC_ID_MAPPING_REQUIRED', 'EXPLICIT_CURRENCY_REQUIRED', 'FRESHNESS_PROVENANCE_REQUIRED', 'ADVERTISED_RATE_UNITS_REQUIRED', 'LEGACY_DEMO_FIELDS_MISSING', ...(currencies.length > 1 ? ['MIXED_CURRENCIES' as const] : [])]),
    legacyPartnerDirectory: compatibility(['LEGACY_PARTNER_ID_FORMAT']) });
}

/** Validate a requested source without accepting untrusted fields into a projection. */
export function projectedSource(value: Source): Source {
  sourceIdentity(value);
  return Object.freeze({ namespace: value.namespace, partnerId: value.partnerId });
}
