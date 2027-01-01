import { LIMITS } from './contracts';
import { emptyState, externalIdentity, normalizeSnapshot, offerStatus, reconcile, sourceIdentity, validateSyntheticUrl } from './snapshot';
import { syntheticPolicy as policy, syntheticSnapshot } from './syntheticAdapter';

const now = Date.parse('2027-01-01T00:00:00.000Z');
const input = () => syntheticSnapshot(now);
const accept = () => reconcile(emptyState, input(), policy, now);
const reject = (value: unknown) => expect(reconcile(emptyState, value, policy, now).receipt.code).toBe('INVALID_INPUT');

test('stable namespaced IDs survive renaming/reorder; source and kind are part of identity', () => {
  const initial = accept();
  const next = reconcile(initial.state, { ...input(), revision: 2, sellers: [{ externalId: 'seller-1', name: 'Renamed' }] }, policy, now);
  expect(next.receipt.status).toBe('accepted');
  expect(next.state.sources[0].sellers[0].id).toBe(initial.state.sources[0].sellers[0].id);
  expect(externalIdentity(policy.source, 'seller', 'same')).not.toBe(externalIdentity(policy.source, 'product', 'same'));
  expect(sourceIdentity({ namespace: 'a.b', partnerId: 'c' })).not.toBe(sourceIdentity({ namespace: 'a', partnerId: 'b.c' }));
  expect(externalIdentity(policy.source, 'offer', 'same')).not.toBe(externalIdentity({ ...policy.source, partnerId: 'beta' }, 'offer', 'same'));
});

test('reordering and property ordering replay without changing state or receipt', () => {
  const raw = input();
  const expanded = { ...raw, sellers: [...raw.sellers, { externalId: 'seller-2', name: 'Second' }] };
  const initial = reconcile(emptyState, expanded, policy, now);
  const reversed = { ...expanded, sellers: [...expanded.sellers].reverse() };
  const one = reconcile(initial.state, reversed, policy, now);
  const two = reconcile(initial.state, JSON.parse(JSON.stringify(expanded)), policy, now);
  expect(one.receipt).toEqual(two.receipt);
  expect(one.receipt.code).toBe('REPLAY');
  expect(one.state).toBe(initial.state);
});

test.each(['sellers', 'products', 'offers'] as const)('duplicate/conflicting %s reject', key => {
  const raw = input();
  reject({ ...raw, [key]: [...raw[key], raw[key][0]] });
  reject({ ...raw, [key]: [...raw[key], { ...raw[key][0], name: 'Conflict' }] });
});

test.each([
  { products: [{ ...input().products[0], sellerId: 'missing' }] },
  { offers: [{ ...input().offers[0], productId: 'missing' }] },
  { offers: [{ ...input().offers[0], sellerId: 'missing' }] },
  { sellers: [...input().sellers, { externalId: 'other', name: 'Other' }], offers: [{ ...input().offers[0], sellerId: 'other' }] },
])('orphan or contradictory relationship rejects %#', change => reject({ ...input(), ...change }));

test.each([-1, -0, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 1.5, '100', LIMITS.minorUnits + 1])('invalid minor-unit value %s rejects', value => {
  const raw = input(); reject({ ...raw, offers: [{ ...raw.offers[0], price: { currency: 'GBP', minorUnits: value } }] });
});
test.each([0, LIMITS.minorUnits])('exact allowed money bound %s accepts without conversion', minorUnits => {
  const raw = input();
  const result = reconcile(emptyState, { ...raw, offers: [
    { ...raw.offers[0], price: { currency: 'GBP', minorUnits } },
    { ...raw.offers[0], externalId: 'eur', price: { currency: 'EUR', minorUnits } },
  ] }, policy, now);
  expect(result.receipt.status).toBe('accepted');
  expect(result.state.sources[0].offers.map(item => item.price.currency).sort()).toEqual(['EUR', 'GBP']);
  expect(result.state.sources[0].offers.every(item => item.price.minorUnits === minorUnits)).toBe(true);
});
test.each(['USD', 'gbp', '', undefined])('unsupported/ambiguous currency %s rejects', currency => {
  const raw = input(); reject({ ...raw, offers: [{ ...raw.offers[0], price: { currency, minorUnits: 10 } }] });
});
test.each([-1, -0, 10001, 0.5, NaN, Infinity, '500'])('invalid cashback basis points %s reject', cashbackBps => {
  const raw = input(); reject({ ...raw, offers: [{ ...raw.offers[0], cashbackBps }] });
});
test.each([0, 10000])('exact cashback bound %s accepted', cashbackBps => {
  expect(reconcile(emptyState, { ...input(), offers: [{ ...input().offers[0], cashbackBps }] }, policy, now).receipt.status).toBe('accepted');
});

test('availability, exclusive expiry and exact freshness boundaries use supplied time', () => {
  const offer = accept().state.sources[0].offers[0];
  expect(offerStatus(offer, now - 1)).toBe('future');
  expect(offerStatus(offer, now)).toBe('available');
  expect(offerStatus({ ...offer, available: false }, now)).toBe('unavailable');
  expect(offerStatus(offer, now + 3600000 - 1)).toBe('available');
  expect(offerStatus(offer, now + 3600000)).toBe('expired');
  expect(offerStatus({ ...offer, validUntil: null }, now + LIMITS.freshnessMs - 1)).toBe('available');
  expect(offerStatus({ ...offer, validUntil: null }, now + LIMITS.freshnessMs)).toBe('stale');
  expect(() => offerStatus(offer, NaN)).toThrow();
});

test.each([
  'http://shop.alpha.invalid/a', 'https://shop.alpha.invalid.evil.invalid/a', 'https://evil.invalid/a',
  'https://user:secret@shop.alpha.invalid/a', 'https://shop.alpha.invalid:443/a', 'https://shop.alpha.invalid:8443/a',
  'https://SHOP.alpha.invalid/a', 'https://shop.alpha.invalid./a', 'https://shop.alpha.invalid\\evil/a',
  'https://shop.alpha.invalid/a?secret=x', 'https://shop.alpha.invalid/a#x', 'https://shop.alpha.invalid/%2e%2e/a',
  'https://shop.alpha.invalid/../a', 'https://shop.alpha.invalid//a', 'https://127.0.0.1/a',
  'https://shop.аlpha.invalid/a', ['javascript', 'alert(1)'].join(':'), ' https://shop.alpha.invalid/a',
])('URL bypass rejected %s', value => expect(() => validateSyntheticUrl(value, policy.linkHosts)).toThrow());
test('URL policy is source specific and synthetic-only; canonical root normalization', () => {
  expect(validateSyntheticUrl('https://shop.alpha.invalid', policy.linkHosts)).toBe('https://shop.alpha.invalid/');
  expect(() => validateSyntheticUrl('https://shop.alpha.invalid/a', ['shop.real.com'])).toThrow();
  expect(() => validateSyntheticUrl('https://shop.alpha.invalid/a', ['shop.alpha.invalid', 'shop.alpha.invalid'])).toThrow();
  expect(reconcile(accept().state, { ...input(), revision: 2 }, { ...policy, imageHosts: ['new.alpha.invalid'] }, now).receipt.code).toBe('INVALID_INPUT');
});

test.each(['sellers', 'products', 'offers', 'removals'] as const)('%s collection exact bound validates; plus one rejects', key => {
  const maximum = LIMITS[key];
  const raw = input();
  const make = (i: number) => key === 'removals' ? { kind: 'offer', externalId: 'remove-' + i } : { ...raw[key][0], externalId: i === 0 ? raw[key][0].externalId : 'record-' + i };
  expect(reconcile(emptyState, { ...raw, [key]: Array.from({ length: maximum }, (_, i) => make(i)) }, policy, now).receipt.status).toBe('accepted');
  reject({ ...raw, [key]: Array.from({ length: maximum + 1 }, (_, i) => make(i)) });
});
test('identifier, text and URL length boundaries', () => {
  const raw = input();
  expect(() => externalIdentity(raw.source, 'offer', 'x'.repeat(64))).not.toThrow();
  expect(() => externalIdentity(raw.source, 'offer', 'x'.repeat(65))).toThrow();
  expect(() => externalIdentity({ namespace: 'x'.repeat(41), partnerId: 'a' }, 'offer', 'a')).toThrow();
  expect(normalizeSnapshot({ ...raw, sellers: [{ ...raw.sellers[0], name: 'x'.repeat(160) }] }, policy).sellers[0].name).toHaveLength(160);
  reject({ ...raw, sellers: [{ ...raw.sellers[0], name: 'x'.repeat(161) }] });
  const prefix = 'https://shop.alpha.invalid/';
  expect(validateSyntheticUrl(prefix + 'x'.repeat(256 - prefix.length), policy.linkHosts)).toHaveLength(256);
  expect(() => validateSyntheticUrl(prefix + 'x'.repeat(257 - prefix.length), policy.linkHosts)).toThrow();
});
test.each([null, [], undefined, { ...input(), version: 2 }, { ...input(), revision: -1 }, { ...input(), revision: 1.5 },
  { ...input(), unexpected: true }, { ...input(), complete: 'yes' }, { ...input(), observedAt: '2027-01-01' },
  { ...input(), observedAt: '2027-02-30T00:00:00.000Z' }, { ...input(), observedAt: '2027-01-02T00:00:00.000Z' },
  { ...input(), offers: [{ ...input().offers[0], available: 1 }] },
])('malformed input rejected %#', value => reject(value));
test('accessors, sparse arrays, symbols and prototypes reject without invoking getters', () => {
  const getter = jest.fn(); const raw = input();
  const unsafe = Object.defineProperty({ ...raw }, 'revision', { get: getter });
  reject(unsafe); expect(getter).not.toHaveBeenCalled();
  reject({ ...raw, sellers: new Array(2) });
  reject({ ...raw, [Symbol('secret')]: 'private' });
  reject(Object.assign(Object.create({ inherited: true }), raw));
});

test('revision conflicts/staleness and rejection preserve previous state exactly', () => {
  const prior = accept().state, saved = JSON.stringify(prior);
  const bad = [
    { ...input(), sellers: [{ externalId: 'seller-1', name: 'Changed' }] },
    { ...input(), revision: 0 }, { ...input(), version: 2 },
  ];
  expect(bad.map(value => reconcile(prior, value, policy, now).receipt.code)).toEqual(['REVISION_CONFLICT', 'STALE_REVISION', 'INVALID_INPUT']);
  for (const value of bad) expect(reconcile(prior, value, policy, now).state).toBe(prior);
  expect(JSON.stringify(prior)).toBe(saved);
  const accepted = reconcile(prior, { ...input(), revision: Number.MAX_SAFE_INTEGER }, policy, now);
  expect(accepted.receipt.status).toBe('accepted');
  reject({ ...input(), revision: Number.MAX_SAFE_INTEGER + 1 });
});

test('partial omission retains records and their original observation; complete omission removes them', () => {
  const prior = accept().state;
  const partial = { ...input(), revision: 2, observedAt: new Date(now + 1000).toISOString(), complete: false, sellers: [], products: [], offers: [] };
  const kept = reconcile(prior, partial, policy, now + 1000);
  expect(kept.state.sources[0].offers).toEqual(prior.sources[0].offers);
  expect(kept.state.sources[0].offers[0].observedAt).toBe(input().observedAt);
  expect(reconcile(prior, { ...partial, complete: true }, policy, now + 1000).state.sources[0].offers).toEqual([]);
  expect(reconcile(kept.state, { ...input(), revision: 3 }, policy, now + 1000).receipt.code).toBe('INVALID_INPUT');
});
test('explicit removal is source scoped, idempotent, and never cascades orphan relationships', () => {
  const prior = accept().state;
  const beta = { namespace: 'synthetic', partnerId: 'beta' };
  const rules = { ...policy, source: beta };
  const both = reconcile(prior, { ...input(), source: beta }, rules, now).state;
  expect(both.sources[0].offers[0].id).not.toBe(both.sources[1].offers[0].id);
  const removal = { ...input(), complete: false, revision: 2, sellers: [], products: [], offers: [], removals: [{ kind: 'offer', externalId: 'offer-1' }] };
  const removed = reconcile(both, removal, policy, now);
  expect(removed.receipt.status).toBe('accepted');
  expect(removed.state.sources.find(item => item.source.partnerId === 'beta')).toBe(both.sources.find(item => item.source.partnerId === 'beta'));
  expect(removed.state.sources.find(item => item.source.partnerId === 'alpha')?.offers).toEqual([]);
  expect(reconcile(removed.state, removal, policy, now).receipt.code).toBe('REPLAY');
  expect(reconcile(prior, { ...removal, removals: [{ kind: 'seller', externalId: 'seller-1' }] }, policy, now).state).toBe(prior);
  expect(reconcile(prior, { ...removal, removals: [...removal.removals, ...removal.removals] }, policy, now).receipt.code).toBe('INVALID_INPUT');
  expect(reconcile(prior, { ...removal, offers: input().offers }, policy, now).receipt.code).toBe('INVALID_INPUT');
});
test('partial merged totals and aggregate source count remain bounded', () => {
  const raw = input();
  const first = reconcile(emptyState, { ...raw, sellers: Array.from({ length: LIMITS.sellers }, (_, i) => ({ externalId: 's' + i, name: 'Seller' })), products: [], offers: [] }, policy, now);
  const over = reconcile(first.state, { ...raw, revision: 2, complete: false, products: [], offers: [] }, policy, now);
  expect(over.receipt.code).toBe('INVALID_INPUT'); expect(over.state).toBe(first.state);
  let current = emptyState;
  for (let i = 0; i < LIMITS.sources; i++) { const origin = { namespace: 'synthetic', partnerId: 'p' + i }; current = reconcile(current, { ...raw, source: origin }, { ...policy, source: origin }, now).state; }
  const extra = { namespace: 'synthetic', partnerId: 'extra' };
  expect(reconcile(current, { ...raw, source: extra }, { ...policy, source: extra }, now).receipt.code).toBe('INVALID_INPUT');
});
test('caller input and accepted state are immutable, receipts bounded and sanitized', () => {
  const raw = input(); const before = JSON.stringify(raw);
  const result = reconcile(emptyState, raw, policy, now);
  expect(JSON.stringify(raw)).toBe(before);
  expect(Object.isFrozen(result.state.sources[0].offers[0].price)).toBe(true);
  expect(Object.isFrozen(result.state.sources[0].source)).toBe(true);
  expect(Object.isFrozen(result.state.sources)).toBe(true);
  expect(Object.keys(result.receipt).sort()).toEqual(['code', 'offers', 'products', 'sellers', 'status']);
  expect(JSON.stringify(result.receipt).length).toBeLessThan(160);
  const polluted = { ...raw, credentials: 'do-not-leak' };
  expect(JSON.stringify(reconcile(emptyState, polluted, policy, now).receipt)).not.toContain('do-not-leak');
  expect(reconcile({ sources: [] }, raw, policy, now).receipt.code).toBe('INVALID_STATE');
});
test('cancellation before validation and immediately before acceptance preserves state', () => {
  const prior = accept().state;
  const one = reconcile(prior, { ...input(), revision: 2 }, policy, now, { isCancelled: () => true });
  expect(one.receipt.code).toBe('CANCELLED'); expect(one.state).toBe(prior);
  let calls = 0;
  const two = reconcile(prior, { ...input(), revision: 2 }, policy, now, { isCancelled: () => ++calls === 2 });
  expect(two.receipt.code).toBe('CANCELLED'); expect(two.state).toBe(prior); expect(calls).toBe(2);
});
