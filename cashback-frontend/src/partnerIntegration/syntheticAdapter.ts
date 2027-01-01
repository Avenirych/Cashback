import { AcceptedState, Cancellation, Reconciliation, SnapshotInput, Source, UrlPolicy } from './contracts';
import { reconcile, unchanged } from './snapshot';

export const syntheticSource: Source = Object.freeze({ namespace: 'synthetic', partnerId: 'alpha' });
export const syntheticPolicy: UrlPolicy = Object.freeze({ source: syntheticSource,
  linkHosts: Object.freeze(['shop.alpha.invalid']), imageHosts: Object.freeze(['img.alpha.invalid']) });
export type Scenario = 'initial' | 'updated' | 'replay' | 'conflict' | 'stale' | 'removal' | 'empty' |
  'malformed' | 'relationship' | 'unsafe-url' | 'unavailable' | 'cancelled';
/** Fresh object each call, deterministic supplied instant; no I/O, timers or environment. */
export function syntheticSnapshot(referenceTime: number): SnapshotInput {
  if (!Number.isSafeInteger(referenceTime) || referenceTime < 0 || referenceTime > 253402214399999) throw new Error('INVALID_SYNTHETIC_TIME');
  return {
    version: 1, source: { ...syntheticSource }, revision: 1, observedAt: new Date(referenceTime).toISOString(), complete: true,
    sellers: [{ externalId: 'seller-1', name: 'Synthetic seller' }],
    products: [{ externalId: 'product-1', sellerId: 'seller-1', name: 'Synthetic product', imageUrl: 'https://img.alpha.invalid/product-1.png' }],
    offers: [{ externalId: 'offer-1', sellerId: 'seller-1', productId: 'product-1', price: { currency: 'GBP', minorUnits: 12345 },
      cashbackBps: 500, available: true, validUntil: new Date(referenceTime + 3600000).toISOString(), productUrl: 'https://shop.alpha.invalid/product-1' }], removals: [],
  };
}
/** replay/conflict/stale follow initial; updated/removal/empty demonstrate subsequent revisions. */
export function syntheticCandidate(scenario: Exclude<Scenario, 'unavailable' | 'cancelled'>, referenceTime: number): unknown {
  const snapshot = syntheticSnapshot(referenceTime);
  switch (scenario) {
    case 'initial': case 'replay': return snapshot;
    case 'updated': return { ...snapshot, revision: 2, sellers: [{ externalId: 'seller-1', name: 'Renamed synthetic seller' }] };
    case 'conflict': return { ...snapshot, sellers: [{ externalId: 'seller-1', name: 'Conflicting synthetic seller' }] };
    case 'stale': return { ...snapshot, revision: 0 };
    case 'removal': return { ...snapshot, revision: 2, complete: false, sellers: [], products: [], offers: [], removals: [{ kind: 'offer', externalId: 'offer-1' }] };
    case 'empty': return { ...snapshot, revision: 3, sellers: [], products: [], offers: [] };
    case 'malformed': return { ...snapshot, version: 2 };
    case 'relationship': return { ...snapshot, revision: 2, offers: [{ ...snapshot.offers[0], productId: 'missing' }] };
    case 'unsafe-url': return { ...snapshot, offers: [{ ...snapshot.offers[0], productUrl: 'https://shop.alpha.invalid.attacker.invalid/product' }] };
    default: throw new Error('UNKNOWN_SYNTHETIC_SCENARIO');
  }
}
export function runSynthetic(previous: AcceptedState, scenario: Scenario, referenceTime: number, cancel?: Cancellation): Reconciliation {
  if (scenario === 'cancelled' || cancel?.isCancelled()) return unchanged(previous, 'CANCELLED');
  if (scenario === 'unavailable') return unchanged(previous, 'UNAVAILABLE');
  return reconcile(previous, syntheticCandidate(scenario, referenceTime), syntheticPolicy, referenceTime, cancel);
}
