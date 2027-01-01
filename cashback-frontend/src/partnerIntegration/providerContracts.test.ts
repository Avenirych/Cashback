import { emptyState } from './snapshot';
import { LIMITS } from './contracts';
import { syntheticPolicy, syntheticSnapshot, syntheticSource } from './syntheticAdapter';
import { createImportScope, finishImport, startImport } from './importReceipt';
import { createSyntheticReadProvider, providerCompatibility } from './providerContracts';

const now = Date.parse('2027-01-01T00:00:00.000Z');
function start() { return startImport(createImportScope('provider'), syntheticSource, { id: 'one', order: 1, referenceTime: now }); }
function successful(value: unknown = syntheticSnapshot(now)) { const pending = start(); return finishImport(pending.scope, pending.ticket!, { kind: 'snapshot', value, policy: syntheticPolicy }).scope; }
test('provider distinguishes synthetic source, never-loaded, loading and successful read', () => {
  expect(createSyntheticReadProvider(createImportScope('empty')).read(now).status).toBe('unavailable');
  expect(createSyntheticReadProvider(start().scope).read(now).status).toBe('loading');
  const view = createSyntheticReadProvider(successful()).read(now);
  expect(view.status).toBe('ready'); expect(view.source).toEqual({ kind: 'synthetic-snapshot', scopeId: 'provider', live: false });
  expect(view.catalog.offers[0].actionable).toBe(false); expect(JSON.stringify(view)).not.toContain('https:');
});
test('typed unavailable, empty and failed with retained data are distinct', () => {
  const pending = start(); const unavailable = finishImport(pending.scope, pending.ticket!, { kind: 'unavailable' });
  expect(createSyntheticReadProvider(unavailable.scope).read(now).status).toBe('unavailable');
  const empty = successful({ ...syntheticSnapshot(now), sellers: [], products: [], offers: [] });
  expect(createSyntheticReadProvider(empty).read(now).status).toBe('empty');
  const current = successful(); const next = startImport(current, syntheticSource, { id: 'two', order: 2, referenceTime: now });
  const failed = finishImport(next.scope, next.ticket!, { kind: 'unavailable' });
  const view = createSyntheticReadProvider(failed.scope).read(now);
  expect(view.status).toBe('failed'); expect(view.catalog.offers).toHaveLength(1);
  expect(view.admin.sources[0].importState).toBe('failure-with-retained-data');
});
test('unknown attribution is failed, never relabelled as a source or legacy demo', () => {
  const unknown = startImport(createImportScope('unknown'), null, { id: 'u', order: 0, referenceTime: now });
  const view = createSyntheticReadProvider(unknown.scope).read(now);
  expect(view.status).toBe('failed'); expect(view.admin.sources).toEqual([]);
  expect(view.admin.unknownAttribution?.attribution).toBe('unknown');
  expect(view.source.kind).not.toBe('legacy-demo');
});
test('view retains exact minor units/basis points and separates currencies without sums', () => {
  const raw = syntheticSnapshot(now);
  const scope = successful({ ...raw, offers: [raw.offers[0], { ...raw.offers[0], externalId: 'eur', price: { currency: 'EUR', minorUnits: LIMITS.minorUnits }, cashbackBps: 1 }] });
  const view = createSyntheticReadProvider(scope).read(now);
  expect(view.catalog.currencyGroups.map(group => group.currency)).toEqual(['EUR', 'GBP']);
  const eur = view.catalog.offers.find(item => item.price.currency === 'EUR')!;
  expect(eur.price.minorUnits).toBe(LIMITS.minorUnits); expect(eur.advertisedCashback).toEqual({ basisPoints: 1, meaning: 'advertised-only' });
  expect(view.catalog).not.toHaveProperty('total');
});
test('availability/freshness/expiration preserve APP07B evaluation and synthetic non-actionability', () => {
  const raw = syntheticSnapshot(now);
  const scope = successful({ ...raw, offers: [raw.offers[0], { ...raw.offers[0], externalId: 'no-limit', validUntil: null }] });
  const provider = createSyntheticReadProvider(scope);
  expect(provider.read(now + 3600000).catalog.offers.find(row => row.offerId.includes('offer-1'))?.status).toBe('expired');
  expect(provider.read(now + LIMITS.freshnessMs).catalog.offers.find(row => row.offerId.includes('no-limit'))?.status).toBe('stale');
  expect(provider.read(now + LIMITS.freshnessMs).catalog.offers.every(row => !row.eligible && !row.actionable)).toBe(true);
});
test('read-only provider is deterministic, immutable and cannot manufacture legacy compatibility', () => {
  const scope = successful(), before = JSON.stringify(scope), provider = createSyntheticReadProvider(scope);
  expect(provider.read(now)).toEqual(provider.read(now)); expect(JSON.stringify(scope)).toBe(before);
  expect(Object.isFrozen(provider)).toBe(true); expect(Object.isFrozen(provider.read(now).source)).toBe(true);
  expect(providerCompatibility.legacyCatalog.status).toBe('incompatible');
  expect(providerCompatibility.legacyPartnerDirectory.status).toBe('incompatible');
  expect(providerCompatibility.legacyAdmin.status).toBe('incompatible');
  expect(providerCompatibility.futureSynthetic.status).toBe('compatible');
  expect(() => createSyntheticReadProvider({ id: 'forged', state: emptyState, imports: [], seenIds: [], unknownReceipt: null })).toThrow();
});
