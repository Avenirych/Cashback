import { emptyState } from './snapshot';
import { syntheticPolicy, syntheticSnapshot, syntheticSource } from './syntheticAdapter';
import { createImportScope, finishImport, MAX_IMPORT_INVOCATIONS, startImport } from './importReceipt';
import { projectBoundAdmin } from './adminProjection';

const now = Date.parse('2027-01-01T00:00:00.000Z');
const invocation = (id = 'one', order = 1, referenceTime = now) => ({ id, order, referenceTime });
const delivery = (revision = 1) => ({ kind: 'snapshot' as const, value: { ...syntheticSnapshot(now), revision }, policy: syntheticPolicy });
function initial() {
  const start = startImport(createImportScope('test'), syntheticSource, invocation());
  return finishImport(start.scope, start.ticket!, delivery());
}
test('trusted source and invocation precede payload processing; receipt binds accepted revision', () => {
  const begin = startImport(createImportScope('test'), syntheticSource, invocation());
  expect(begin.scope.state).toBe(emptyState); expect(begin.scope.imports[0].phase).toBe('loading');
  const result = finishImport(begin.scope, begin.ticket!, delivery());
  expect(result.receipt).toEqual({ scopeId: 'test', source: syntheticSource, sourceId: JSON.stringify(['synthetic', 'alpha']),
    attribution: 'expected-source', invocationId: 'one', order: 1, referenceTime: now,
    attemptedRevision: 1, acceptedRevision: 1, outcome: 'accepted', code: 'ACCEPTED', stateDisposition: 'replaced' });
});
test('mismatched payload source cannot contaminate trusted attribution', () => {
  const start = startImport(createImportScope('test'), syntheticSource, invocation());
  const result = finishImport(start.scope, start.ticket!, { ...delivery(), value: { ...syntheticSnapshot(now), source: { namespace: 'synthetic', partnerId: 'attacker' } } });
  expect(result.receipt.code).toBe('SOURCE_MISMATCH'); expect(result.receipt.source).toEqual(syntheticSource);
  expect(result.receipt.attemptedRevision).toBeNull(); expect(result.scope.state).toBe(emptyState);
});
test.each(['malformed', 'unavailable', 'cancelled', 'policy-mismatch'] as const)('%s retains previous state with known source attribution', mode => {
  const prior = initial(), start = startImport(prior.scope, syntheticSource, invocation('two', 2));
  const body = mode === 'unavailable' ? { kind: 'unavailable' as const } : mode === 'malformed' ? { ...delivery(), value: { secret: 'DO_NOT_LEAK' } } :
    mode === 'policy-mismatch' ? { ...delivery(), policy: { ...syntheticPolicy, source: { namespace: 'synthetic', partnerId: 'wrong' } } } : delivery();
  const result = finishImport(start.scope, start.ticket!, body, mode === 'cancelled' ? { isCancelled: () => true } : undefined);
  expect(result.scope.state).toBe(prior.scope.state); expect(result.receipt.stateDisposition).toBe('retained');
  expect(result.receipt.attribution).toBe('expected-source'); expect(result.receipt.acceptedRevision).toBe(1);
  expect(result.receipt.code).toBe({ malformed: 'INVALID_INPUT', unavailable: 'UNAVAILABLE', cancelled: 'CANCELLED', 'policy-mismatch': 'POLICY_MISMATCH' }[mode]);
  expect(JSON.stringify(result.receipt)).not.toContain('DO_NOT_LEAK');
});
test('unknown attribution is explicit, has supplied attempt metadata, and cannot affect a source row', () => {
  const known = initial();
  const unknown = startImport(known.scope, null, invocation('unknown', 8));
  expect(unknown.ticket).toBeNull(); expect(unknown.receipt).toMatchObject({ source: null, sourceId: null, attribution: 'unknown', invocationId: 'unknown', referenceTime: now, code: 'UNKNOWN_SOURCE' });
  expect(unknown.scope.imports).toEqual(known.scope.imports); expect(unknown.scope.state).toBe(known.scope.state);
  expect(projectBoundAdmin(unknown.scope, now).unknownAttribution?.code).toBe('UNKNOWN_SOURCE');
  const older = startImport(unknown.scope, null, invocation('older-unknown', 7));
  expect(older.scope.unknownReceipt).toBe(unknown.receipt);
});
test('duplicate start refuses without replacing diagnostics; duplicate completion ignores changed payload', () => {
  const done = initial();
  const duplicate = startImport(done.scope, syntheticSource, invocation());
  expect(duplicate.receipt?.code).toBe('DUPLICATE_INVOCATION'); expect(duplicate.scope).toBe(done.scope);
  const original = startImport(createImportScope('separate'), syntheticSource, invocation());
  const result = finishImport(original.scope, original.ticket!, delivery());
  const repeated = finishImport(result.scope, original.ticket!, { ...delivery(999), value: null });
  expect(repeated.scope).toBe(result.scope); expect(repeated.receipt).toBe(result.receipt);
});
test('new invocations distinguish revision replay, conflict and stale revision', () => {
  let current = initial().scope;
  for (const [id, order, body, expected] of [
    ['replay', 2, delivery(), 'REPLAY'],
    ['conflict', 3, { ...delivery(), value: { ...syntheticSnapshot(now), sellers: [{ externalId: 'seller-1', name: 'Different' }] } }, 'REVISION_CONFLICT'],
    ['stale', 4, delivery(0), 'STALE_REVISION'],
  ] as const) {
    const start = startImport(current, syntheticSource, invocation(id, order));
    const result = finishImport(start.scope, start.ticket!, body);
    expect(result.receipt.code).toBe(expected); expect(result.receipt.acceptedRevision).toBe(1);
    expect(result.scope.state).toBe(current.state); current = result.scope;
  }
});
test('older in-flight result cannot replace a newer result or accepted snapshot', () => {
  const old = startImport(createImportScope('test'), syntheticSource, invocation('old', 1));
  const fresh = startImport(old.scope, syntheticSource, invocation('fresh', 2));
  const accepted = finishImport(fresh.scope, fresh.ticket!, delivery(2));
  const late = finishImport(accepted.scope, old.ticket!, delivery(3));
  expect(late.receipt.code).toBe('STALE_INVOCATION'); expect(late.scope).toBe(accepted.scope);
  expect(late.scope.imports[0].receipt).toBe(accepted.receipt);
  expect(startImport(accepted.scope, syntheticSource, invocation('stale-order', 1)).receipt?.code).toBe('STALE_INVOCATION');
  expect(startImport(accepted.scope, syntheticSource, invocation('stale-time', 3, now - 1)).receipt?.code).toBe('STALE_INVOCATION');
});
test('unrelated and forged tickets fail closed without exposing the foreign source', () => {
  const foreign = startImport(createImportScope('foreign'), syntheticSource, invocation());
  const local = createImportScope('local');
  const result = finishImport(local, foreign.ticket!, delivery());
  expect(result.scope).toBe(local); expect(result.receipt.code).toBe('UNRELATED_INVOCATION'); expect(result.receipt.source).toBeNull();
  expect(finishImport(local, { invocationId: 'forged', sourceId: 'forged' }, delivery()).receipt.code).toBe('UNRELATED_INVOCATION');
});
test('source diagnostics and state remain isolated despite completion order', () => {
  const first = initial(); const beta = { namespace: 'synthetic', partnerId: 'beta' };
  const start = startImport(first.scope, beta, invocation('beta', 1));
  const result = finishImport(start.scope, start.ticket!, { kind: 'unavailable' });
  const view = projectBoundAdmin(result.scope, now);
  expect(view.sources.find(row => row.source.partnerId === 'alpha')?.lastImportOutcome?.code).toBe('ACCEPTED');
  expect(view.sources.find(row => row.source.partnerId === 'beta')).toMatchObject({ state: 'never-loaded', latestAttemptedRevision: null, importState: 'unavailable-without-data' });
  expect(result.scope.state).toBe(first.scope.state);
});
test('source-bound admin keeps accepted revision/observation separate from failed attempt', () => {
  const previous = initial();
  const start = startImport(previous.scope, syntheticSource, invocation('attempt', 2, now + 1000));
  const invalidRelation = { ...syntheticSnapshot(now), revision: 9, offers: [{ ...syntheticSnapshot(now).offers[0], productId: 'missing' }] };
  const result = finishImport(start.scope, start.ticket!, { ...delivery(), value: invalidRelation });
  const row = projectBoundAdmin(result.scope, now + 1000).sources[0];
  expect(row).toMatchObject({ lastAcceptedRevision: 1, latestAttemptedRevision: 9, latestAttemptReferenceTime: now + 1000,
    sourceObservedAt: syntheticSnapshot(now).observedAt, lastSuccessfulImportAt: null, importState: 'failure-with-retained-data', outcomeBinding: 'expected-source' });
});
test('cancellation after validation cannot accept or mutate state', () => {
  const start = startImport(createImportScope('test'), syntheticSource, invocation()); let checks = 0;
  const result = finishImport(start.scope, start.ticket!, delivery(), { isCancelled: () => ++checks >= 3 });
  expect(result.receipt.code).toBe('CANCELLED'); expect(result.scope.state).toBe(emptyState);
});
test('bounded invocation ledger, receipt immutability and no raw diagnostic leakage', () => {
  let scope = createImportScope('bounded');
  for (let i = 0; i < MAX_IMPORT_INVOCATIONS; i++) scope = startImport(scope, null, invocation('id-' + i, i)).scope;
  expect(scope.seenIds).toHaveLength(MAX_IMPORT_INVOCATIONS);
  expect(startImport(scope, null, invocation('overflow', 100)).receipt?.code).toBe('SCOPE_CAPACITY');
  expect(Object.isFrozen(scope)).toBe(true); expect(Object.isFrozen(scope.seenIds)).toBe(true);
  const receipt = initial().receipt;
  expect(Object.isFrozen(receipt.source)).toBe(true); expect(Object.isFrozen(receipt)).toBe(true);
  expect(JSON.stringify(receipt).length).toBeLessThan(1000);
  expect(() => createImportScope('bad id')).toThrow();
  expect(() => startImport(createImportScope('valid'), syntheticSource, invocation('bad id'))).toThrow();
});
test('retained old scope cannot fork the invocation ledger or replace current diagnostics', () => {
  const root = createImportScope('linear');
  const begun = startImport(root, syntheticSource, invocation());
  expect(startImport(root, syntheticSource, invocation()).receipt?.code).toBe('DUPLICATE_INVOCATION');
  const fork = startImport(root, syntheticSource, invocation('fork', 2));
  expect(fork.receipt?.code).toBe('STALE_INVOCATION'); expect(fork.scope).toBe(begun.scope);
  const accepted = finishImport(begun.scope, begun.ticket!, delivery());
  const late = finishImport(begun.scope, begun.ticket!, delivery(5));
  expect(late.scope).toBe(accepted.scope); expect(late.receipt).toBe(accepted.receipt);
  expect(accepted.scope.state.sources[0].revision).toBe(1);
  const foreign = startImport(createImportScope('other'), syntheticSource, invocation('foreign', 1));
  const unrelated = finishImport(root, foreign.ticket!, delivery());
  expect(unrelated.scope).toBe(accepted.scope); expect(unrelated.receipt.code).toBe('UNRELATED_INVOCATION');
  expect(unrelated.scope.imports[0].receipt).toBe(accepted.receipt);
});
