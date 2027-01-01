import type { Receipt, Reconciliation } from './contracts';
import { LIMITS } from './contracts';
import { emptyState, reconcile } from './snapshot';
import { runSynthetic, syntheticPolicy, syntheticSnapshot, syntheticSource } from './syntheticAdapter';
import { projectAdmin } from './adminProjection';

const now = Date.parse('2027-01-01T00:00:00.000Z');
const first = () => runSynthetic(emptyState, 'initial', now);
test('initial acceptance reports actual observations/counts, not fabricated import times/history', () => {
  const result = first();
  const view = projectAdmin(result.state, now, { previousState: emptyState, result });
  expect(view.status).toBe('accepted-data');
  expect(view.sources[0]).toMatchObject({ state: 'loaded', classification: 'offline-synthetic-contract', freshness: 'current', lastAcceptedRevision: 1,
    sourceObservedAt: syntheticSnapshot(now).observedAt, lastSuccessfulImportAt: null, lastImportOutcome: null });
  expect(view.sources[0].counts).toEqual({ sellers: 1, products: 1, offers: 1, available: 1, unavailable: 0, expired: 0, stale: 0, future: 0 });
  expect(view.latestAttempt).toMatchObject({ diagnostic: { status: 'accepted', code: 'ACCEPTED' }, sourceId: null, sourceBinding: 'not-in-app07b-receipt', recordedAt: null });
  expect(view.legacyAdmin.reasons).toContain('ADMIN_EUR_STOREFRONT_GBP');
});
test('never-loaded, valid empty and unavailable are distinct without invented zeros', () => {
  const never = projectAdmin(emptyState, now, undefined, [syntheticSource]);
  expect(never.status).toBe('never-loaded'); expect(never.sources[0].state).toBe('never-loaded'); expect(never.sources[0].counts).toBeNull();
  const unavailable = runSynthetic(emptyState, 'unavailable', now);
  const failed = projectAdmin(unavailable.state, now, { previousState: emptyState, result: unavailable }, [syntheticSource]);
  expect(failed.status).toBe('unavailable');
  expect(failed.sources[0].state).toBe('never-loaded');
  expect(failed.sources[0].lastImportOutcome).toBeNull(); // Receipt cannot bind this outcome to a source.
  const empty = runSynthetic(emptyState, 'empty', now);
  const valid = projectAdmin(empty.state, now, { previousState: emptyState, result: empty });
  expect(valid.sources[0].state).toBe('valid-empty'); expect(valid.sources[0].counts?.offers).toBe(0);
});
test.each([
  ['replay', 'REPLAY', false], ['conflict', 'REVISION_CONFLICT', true], ['stale', 'STALE_REVISION', true],
  ['malformed', 'INVALID_INPUT', true], ['cancelled', 'CANCELLED', true], ['unavailable', 'UNAVAILABLE', true],
] as const)('%s reports safe outcome %s and retained previous state %s', (scenario, code, retainedPreviousState) => {
  const previous = first().state, result = runSynthetic(previous, scenario, now);
  const before = JSON.stringify(previous), view = projectAdmin(result.state, now, { previousState: previous, result });
  expect(view.latestAttempt?.diagnostic.code).toBe(code);
  expect(view.latestAttempt?.retainedPreviousState).toBe(retainedPreviousState);
  expect(view.sources[0].counts?.offers).toBe(1);
  expect(JSON.stringify(previous)).toBe(before);
  expect(JSON.stringify(view)).not.toContain('https:');
});
test('updated data and offer/source freshness have separate truthful observations', () => {
  const previous = first().state;
  const raw = syntheticSnapshot(now);
  const partial = { ...raw, complete: false, revision: 2, observedAt: new Date(now + LIMITS.freshnessMs).toISOString(), sellers: [], products: [], offers: [] };
  const result = reconcile(previous, partial, syntheticPolicy, now + LIMITS.freshnessMs);
  const view = projectAdmin(result.state, now + LIMITS.freshnessMs, { previousState: previous, result });
  expect(view.sources[0].freshness).toBe('current');
  expect(view.sources[0].lastAcceptedRevision).toBe(2);
  expect(view.sources[0].counts?.expired).toBe(1);
  const stale = projectAdmin(previous, now + LIMITS.freshnessMs);
  expect(stale.sources[0].freshness).toBe('stale'); expect(stale.status).toBe('stale-data-present');
  expect(projectAdmin(previous, now - 1).sources[0].counts?.future).toBe(1);
});
test('counts cover all offer statuses without classifying removed records as excluded', () => {
  const raw = syntheticSnapshot(now);
  const state = reconcile(emptyState, { ...raw, offers: [
    raw.offers[0], { ...raw.offers[0], externalId: 'disabled', available: false },
    { ...raw.offers[0], externalId: 'expired', validUntil: raw.observedAt },
  ] }, syntheticPolicy, now).state;
  expect(projectAdmin(state, now).sources[0].counts).toMatchObject({ offers: 3, available: 1, unavailable: 1, expired: 1, stale: 0 });
  const removed = runSynthetic(first().state, 'removal', now);
  expect(projectAdmin(removed.state, now).sources[0].counts).toMatchObject({ offers: 0, available: 0, expired: 0 });
  const noLimit = reconcile(emptyState, { ...raw, offers: [{ ...raw.offers[0], validUntil: null }] }, syntheticPolicy, now).state;
  expect(projectAdmin(noLimit, now + LIMITS.freshnessMs).sources[0].counts?.stale).toBe(1);
});
test('multiple source observations remain isolated; global failure is never assigned to either source', () => {
  const previous = first().state, origin = { namespace: 'synthetic', partnerId: 'beta' };
  const state = reconcile(previous, { ...syntheticSnapshot(now), source: origin }, { ...syntheticPolicy, source: origin }, now).state;
  const result = runSynthetic(state, 'malformed', now);
  const view = projectAdmin(state, now, { previousState: state, result });
  expect(view.sources).toHaveLength(2);
  expect(view.sources.map(row => row.counts?.offers)).toEqual([1, 1]);
  expect(view.sources.every(row => row.lastImportOutcome === null)).toBe(true);
  expect(view.latestAttempt?.sourceId).toBeNull();
});
test('diagnostic redaction rejects extra raw payload, arbitrary exceptions and getters', () => {
  const previous = first().state;
  const result = runSynthetic(previous, 'malformed', now);
  const extra = { ...result, receipt: { ...result.receipt, rawPayload: 'SECRET' } };
  expect(() => projectAdmin(previous, now, { previousState: previous, result: extra })).toThrow('ADMIN_PROJECTION_RECEIPT_INVALID');
  const wrong = { ...result, receipt: { ...result.receipt, code: 'SECRET_EXCEPTION' as Receipt['code'] } };
  expect(() => projectAdmin(previous, now, { previousState: previous, result: wrong })).toThrow('ADMIN_PROJECTION_RECEIPT_INVALID');
  const getter = jest.fn();
  const accessor = Object.defineProperty({ ...result.receipt }, 'code', { get: getter });
  expect(() => projectAdmin(previous, now, { previousState: previous, result: { ...result, receipt: accessor } })).toThrow();
  expect(getter).not.toHaveBeenCalled();
  const safe = projectAdmin(previous, now, { previousState: previous, result });
  expect(Object.keys(safe.latestAttempt!.diagnostic).sort()).toEqual(['code', 'offers', 'products', 'sellers', 'status']);
});
test('mismatched observations, forged states and invalid counts fail closed', () => {
  const result = first();
  expect(() => projectAdmin(emptyState, now, { previousState: emptyState, result })).toThrow('ATTEMPT_MISMATCH');
  const forged: Reconciliation = { state: result.state, receipt: { ...result.receipt, status: 'rejected', code: 'INVALID_INPUT' } };
  expect(() => projectAdmin(result.state, now, { previousState: emptyState, result: forged })).toThrow('ATTEMPT_MISMATCH');
  expect(() => projectAdmin({ sources: [] }, now)).toThrow();
  const broken = { ...result, receipt: { ...result.receipt, offers: NaN } };
  expect(() => projectAdmin(result.state, now, { previousState: emptyState, result: broken })).toThrow('RECEIPT_INVALID');
});
test('deterministic immutable projections leave caller-owned source requests and receipt unchanged', () => {
  const result = first(), expected = [{ namespace: 'synthetic', partnerId: 'never' }];
  const before = JSON.stringify({ result, expected });
  const view = projectAdmin(result.state, now, { previousState: emptyState, result }, expected);
  expect(projectAdmin(result.state, now, { previousState: emptyState, result }, [...expected].reverse())).toEqual(view);
  expect(JSON.stringify({ result, expected })).toBe(before);
  expect(Object.isFrozen(view.sources[0].counts)).toBe(true);
  expect(Object.isFrozen(view.latestAttempt?.diagnostic)).toBe(true);
  expect(view.sources.find(row => row.source.partnerId === 'never')?.counts).toBeNull();
  expect(() => projectAdmin(result.state, now, undefined, Array.from({ length: 5 }, (_, i) => ({ namespace: 'synthetic', partnerId: 'p' + i })))).toThrow();
});
