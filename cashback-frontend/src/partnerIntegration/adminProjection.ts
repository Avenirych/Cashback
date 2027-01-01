import type { AcceptedState, Receipt, Reconciliation, Source } from './contracts';
import { LIMITS } from './contracts';
import { sourceIdentity } from './snapshot';
import { assertAcceptedState, assertReferenceTime, compatibility, projectCatalog, projectedSource } from './catalogProjection';
import { assertImportScope, ImportScope } from './importReceipt';

export interface AttemptObservation {
  readonly previousState: AcceptedState;
  readonly result: Reconciliation;
}
/** A supplied observation of one receipt; not a fabricated history or durable import receipt. */
function safeAttempt(state: AcceptedState, input: AttemptObservation | undefined) {
  if (!input) return null;
  assertAcceptedState(input.previousState);
  if (input.result.state !== state) throw new Error('ADMIN_PROJECTION_ATTEMPT_MISMATCH');
  const raw = input.result.receipt;
  const keys = ['status', 'code', 'sellers', 'products', 'offers'];
  if (!raw || Reflect.ownKeys(raw).length !== keys.length || keys.some(key => {
    const descriptor = Object.getOwnPropertyDescriptor(raw, key); return !descriptor || !('value' in descriptor);
  })) throw new Error('ADMIN_PROJECTION_RECEIPT_INVALID');
  const combinations: Readonly<Record<string, readonly string[]>> = {
    accepted: ['ACCEPTED'], 'no-change': ['REPLAY'], conflict: ['REVISION_CONFLICT'],
    rejected: ['STALE_REVISION', 'INVALID_INPUT', 'INVALID_STATE', 'UNAVAILABLE'], cancelled: ['CANCELLED'],
  };
  if (typeof raw.status !== 'string' || typeof raw.code !== 'string' || !Object.prototype.hasOwnProperty.call(combinations, raw.status) || !combinations[raw.status].includes(raw.code) ||
      !(['sellers', 'products', 'offers'] as const).every(key => Number.isSafeInteger(raw[key]) && raw[key] >= 0 && raw[key] <= LIMITS[key])) {
    throw new Error('ADMIN_PROJECTION_RECEIPT_INVALID');
  }
  const retained = input.previousState === state;
  if ((raw.status === 'accepted') === retained) throw new Error('ADMIN_PROJECTION_ATTEMPT_MISMATCH');
  // Explicit whitelist projection: no raw errors, payload, URLs, successful-import time or source guess.
  const diagnostic: Receipt = Object.freeze({ status: raw.status, code: raw.code, sellers: raw.sellers, products: raw.products, offers: raw.offers });
  return Object.freeze({ diagnostic, sourceId: null, sourceBinding: 'not-in-app07b-receipt' as const,
    retainedPreviousState: retained && ['conflict', 'rejected', 'cancelled'].includes(raw.status), recordedAt: null });
}
/** Pure read view only. Sources not observed in accepted state have null, not invented zero, counts.
 * APP-07B receipts do not bind a source/invocation; outcomes remain global observations. */
export function projectAdmin(accepted: AcceptedState, referenceTime: number, attempt?: AttemptObservation, expectedSources: readonly Source[] = []) {
  assertAcceptedState(accepted); assertReferenceTime(referenceTime);
  if (!Array.isArray(expectedSources) || expectedSources.length > LIMITS.sources) throw new Error('ADMIN_PROJECTION_SOURCES_INVALID');
  const catalog = projectCatalog(accepted, referenceTime), latest = safeAttempt(accepted, attempt);
  const identities = new Map(accepted.sources.map(origin => [origin.id, origin.source]));
  for (const expected of expectedSources) {
    const safe = projectedSource(expected); identities.set(sourceIdentity(safe), safe);
  }
  if (identities.size > LIMITS.sources) throw new Error('ADMIN_PROJECTION_SOURCES_INVALID');
  const rows = [...identities].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([id, origin]) => {
    const data = accepted.sources.find(item => item.id === id);
    const offers = catalog.offers.filter(item => item.sourceId === id);
    const observed = data ? Date.parse(data.observedAt) : null;
    const freshness = observed === null ? 'unknown' as const : referenceTime < observed ? 'future' as const : referenceTime - observed >= LIMITS.freshnessMs ? 'stale' as const : 'current' as const;
    const counts = data ? Object.freeze({ sellers: data.sellers.length, products: data.products.length, offers: data.offers.length,
      available: offers.filter(item => item.status === 'available').length, unavailable: offers.filter(item => item.status === 'unavailable').length,
      expired: offers.filter(item => item.status === 'expired').length, stale: offers.filter(item => item.status === 'stale').length,
      future: offers.filter(item => item.status === 'future').length }) : null;
    return Object.freeze({ sourceId: id, source: projectedSource(origin), classification: 'offline-synthetic-contract' as const,
      state: !data ? 'never-loaded' as const : data.sellers.length + data.products.length + data.offers.length === 0 ? 'valid-empty' as const : 'loaded' as const,
      lastAcceptedRevision: data?.revision ?? null, sourceObservedAt: data?.observedAt ?? null,
      lastSuccessfulImportAt: null, freshness, counts,
      lastImportOutcome: null, outcomeBinding: 'not-in-app07b-receipt' as const });
  });
  const status = latest?.diagnostic.code === 'UNAVAILABLE' ? 'unavailable' as const : latest?.retainedPreviousState ? 'retained-after-failed-import' as const :
    accepted.sources.length === 0 ? 'never-loaded' as const : rows.some(row => row.freshness === 'stale') ? 'stale-data-present' as const : 'accepted-data' as const;
  return Object.freeze({ referenceTime, status, sources: Object.freeze(rows), latestAttempt: latest,
    legacyAdmin: compatibility(['DEMO_PROVIDER_IDENTITY_ONLY', 'ADMIN_EUR_STOREFRONT_GBP', 'FRESHNESS_PROVENANCE_REQUIRED', 'EXPLICIT_CURRENCY_REQUIRED']) });
}

/** Source attribution comes only from the issued orchestration scope, never rejected payloads. */
export function projectBoundAdmin(scope: ImportScope, referenceTime: number) {
  assertImportScope(scope);
  const base = projectAdmin(scope.state, referenceTime, undefined, scope.imports.map(item => item.source));
  return Object.freeze({ ...base, unknownAttribution: scope.unknownReceipt,
    sources: Object.freeze(base.sources.map(row => {
      const attempt = scope.imports.find(item => item.sourceId === row.sourceId), latest = attempt?.receipt ?? null;
      const failed = latest && ['rejected', 'conflict', 'cancelled'].includes(latest.outcome);
      return Object.freeze({ ...row, latestInvocationId: attempt?.invocationId ?? null, latestInvocationOrder: attempt?.order ?? null,
        latestAttemptReferenceTime: attempt?.referenceTime ?? null, latestAttemptedRevision: latest?.attemptedRevision ?? null,
        lastImportOutcome: latest, outcomeBinding: 'expected-source' as const,
        importState: attempt?.phase === 'loading' ? 'loading' as const : !latest ? 'not-observed' as const :
          failed && row.counts !== null ? 'failure-with-retained-data' as const : latest.code === 'UNAVAILABLE' ? 'unavailable-without-data' as const :
            failed ? 'failed-without-data' as const : 'successful' as const });
    })) });
}
