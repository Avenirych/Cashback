import { emptyState, reconcile } from './snapshot';
import { LIMITS } from './contracts';
import { runSynthetic, syntheticPolicy, syntheticSnapshot } from './syntheticAdapter';
import { projectCatalog } from './catalogProjection';

const now = Date.parse('2027-01-01T00:00:00.000Z');
const initial = () => runSynthetic(emptyState, 'initial', now).state;
test('initial and updated snapshots retain stable IDs and explicit source relationships', () => {
  const state = initial(), first = projectCatalog(state, now);
  const updated = projectCatalog(runSynthetic(state, 'updated', now).state, now);
  expect(updated.offers[0].sellerName).toBe('Renamed synthetic seller');
  expect(updated.offers[0].offerId).toBe(first.offers[0].offerId);
  expect(updated.offers[0].sellerId).toBe(first.offers[0].sellerId);
  expect(updated.offers[0].productId).toBe(first.offers[0].productId);
  expect(first.offers[0].partnerId).toBe(state.sources[0].id);
  expect(first.offers[0].provenance).toEqual({ sourceRevision: 1, sourceObservedAt: syntheticSnapshot(now).observedAt,
    offerObservedAt: syntheticSnapshot(now).observedAt, offerRevision: null, validUntil: new Date(now + 3600000).toISOString() });
});
test('reordering records gives identical deterministic projection', () => {
  const raw = syntheticSnapshot(now);
  const extended = { ...raw, sellers: [...raw.sellers, { externalId: 'extra', name: 'Other' }], offers: [...raw.offers, { ...raw.offers[0], externalId: 'another' }] };
  const one = reconcile(emptyState, extended, syntheticPolicy, now).state;
  const two = reconcile(emptyState, { ...extended, sellers: [...extended.sellers].reverse(), offers: [...extended.offers].reverse() }, syntheticPolicy, now).state;
  expect(projectCatalog(one, now)).toEqual(projectCatalog(two, now));
});
test('partial omission preserves offer provenance; explicit removal is not exclusion', () => {
  const previous = initial();
  const partial = { ...syntheticSnapshot(now), revision: 2, complete: false, observedAt: new Date(now + 1000).toISOString(), offers: [], products: [], sellers: [] };
  const state = reconcile(previous, partial, syntheticPolicy, now + 1000).state;
  const view = projectCatalog(state, now + 1000);
  expect(view.offers[0].provenance.sourceRevision).toBe(2);
  expect(view.offers[0].provenance.offerObservedAt).toBe(syntheticSnapshot(now).observedAt);
  const removed = projectCatalog(runSynthetic(previous, 'removal', now).state, now);
  expect(removed.offers).toEqual([]); expect(removed.excluded).toEqual([]); expect(removed.removalHistory).toBeNull();
  expect(projectCatalog(previous, now + 3600000).excluded).toEqual([{ offerId: previous.sources[0].offers[0].id, reason: 'expired' }]);
});
test('identical local IDs from different sources do not merge', () => {
  const first = initial(), source = { namespace: 'synthetic', partnerId: 'beta' };
  const second = reconcile(first, { ...syntheticSnapshot(now), source }, { ...syntheticPolicy, source }, now).state;
  const view = projectCatalog(second, now);
  expect(view.offers).toHaveLength(2);
  for (const key of ['sourceId', 'partnerId', 'sellerId', 'productId', 'offerId'] as const) {
    expect(new Set(view.offers.map(row => row[key])).size).toBe(2);
  }
});
test('exact prices, currencies and basis points survive without conversion or aggregation', () => {
  const raw = syntheticSnapshot(now);
  const state = reconcile(emptyState, { ...raw, offers: [
    { ...raw.offers[0], externalId: 'gbp', price: { currency: 'GBP', minorUnits: LIMITS.minorUnits }, cashbackBps: 10000 },
    { ...raw.offers[0], externalId: 'eur', price: { currency: 'EUR', minorUnits: 1 }, cashbackBps: 1 },
  ] }, syntheticPolicy, now).state;
  const view = projectCatalog(state, now);
  expect(view.offers.map(item => item.price)).toEqual([{ currency: 'EUR', minorUnits: 1 }, { currency: 'GBP', minorUnits: LIMITS.minorUnits }]);
  expect(view.offers.map(item => item.advertisedCashback)).toEqual([{ basisPoints: 1, meaning: 'advertised-only' }, { basisPoints: 10000, meaning: 'advertised-only' }]);
  expect(view.currencyGroups.map(group => [group.currency, group.offerIds.length])).toEqual([['EUR', 1], ['GBP', 1]]);
  expect(view.legacyCatalog.reasons).toContain('MIXED_CURRENCIES');
  expect(view).not.toHaveProperty('total'); expect(view.offers[0]).not.toHaveProperty('earnedCashback');
});
test.each([
  [0, 'available'], [3599999, 'available'], [3600000, 'expired'],
] as const)('exact expiry at offset %s: %s', (offset, status) => {
  const view = projectCatalog(initial(), now + offset);
  expect(view.offers[0].status).toBe(status);
  expect(view.offers[0].eligible).toBe(status === 'available');
  expect(view.offers[0].actionable).toBe(false);
});
test('freshness and unavailable are evaluated through APP07B semantics', () => {
  const raw = syntheticSnapshot(now);
  const state = reconcile(emptyState, { ...raw, offers: [{ ...raw.offers[0], validUntil: null, available: false }] }, syntheticPolicy, now).state;
  expect(projectCatalog(state, now).offers[0].status).toBe('unavailable');
  expect(projectCatalog(state, now + LIMITS.freshnessMs - 1).offers[0].status).toBe('unavailable');
  expect(projectCatalog(state, now + LIMITS.freshnessMs).offers[0].status).toBe('stale');
  expect(projectCatalog(state, now - 1).offers[0].status).toBe('future');
  expect(projectCatalog(state, now + LIMITS.freshnessMs).offers[0].eligible).toBe(false);
});
test('synthetic URLs never become href/src or actionable; incompatible legacy contracts explicit', () => {
  const view = projectCatalog(initial(), now);
  expect(JSON.stringify(view)).not.toContain('https:');
  expect(view.offers[0].links).toBe('synthetic-not-exposed');
  expect(view.legacyCatalog.status).toBe('incompatible');
  expect(view.legacyCatalog.reasons).toEqual(expect.arrayContaining(['NUMERIC_ID_MAPPING_REQUIRED', 'EXPLICIT_CURRENCY_REQUIRED', 'FRESHNESS_PROVENANCE_REQUIRED', 'ADVERTISED_RATE_UNITS_REQUIRED']));
  expect(view.legacyPartnerDirectory.reasons).toEqual(['LEGACY_PARTNER_ID_FORMAT']);
  expect(projectCatalog(emptyState, now).legacyPartnerDirectory.status).toBe('incompatible');
});
test('projection is immutable, leaves state unchanged and rejects fabricated accepted state', () => {
  const state = initial(), before = JSON.stringify(state), view = projectCatalog(state, now);
  expect(JSON.stringify(state)).toBe(before);
  expect(projectCatalog(state, now)).toEqual(view);
  expect(Object.isFrozen(view.offers[0].price)).toBe(true);
  expect(Object.isFrozen(view.offers[0].provenance)).toBe(true);
  expect(Object.isFrozen(view.currencyGroups[0].offerIds)).toBe(true);
  expect(() => projectCatalog({ sources: [] }, now)).toThrow('PARTNER_PROJECTION_INVALID');
  expect(() => projectCatalog(state, NaN)).toThrow();
  expect(() => projectCatalog(state, Number.MAX_SAFE_INTEGER)).toThrow();
});
