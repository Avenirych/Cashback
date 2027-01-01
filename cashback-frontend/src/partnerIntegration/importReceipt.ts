import type { AcceptedState, Cancellation, Receipt, Source, UrlPolicy } from './contracts';
import { LIMITS } from './contracts';
import { emptyState, normalizeSnapshot, reconcile, sourceIdentity } from './snapshot';
import { assertAcceptedState, assertReferenceTime, projectedSource } from './catalogProjection';

export type ImportCode = Receipt['code'] | 'UNKNOWN_SOURCE' | 'SOURCE_MISMATCH' | 'POLICY_MISMATCH' |
  'STALE_INVOCATION' | 'DUPLICATE_INVOCATION' | 'UNRELATED_INVOCATION' | 'SCOPE_CAPACITY';
export interface BoundImportReceipt {
  readonly scopeId: string; readonly source: Source | null; readonly sourceId: string | null;
  readonly attribution: 'expected-source' | 'unknown'; readonly invocationId: string | null;
  readonly order: number | null; readonly referenceTime: number | null;
  readonly attemptedRevision: number | null; readonly acceptedRevision: number | null;
  readonly outcome: Receipt['status']; readonly code: ImportCode;
  readonly stateDisposition: 'retained' | 'replaced';
}
export interface ImportTicket { readonly invocationId: string; readonly sourceId: string }
export interface SourceImport {
  readonly source: Source; readonly sourceId: string; readonly invocationId: string;
  readonly order: number; readonly referenceTime: number; readonly phase: 'loading' | 'settled';
  readonly receipt: BoundImportReceipt | null;
}
export interface ImportScope {
  readonly id: string; readonly state: AcceptedState; readonly imports: readonly SourceImport[];
  readonly seenIds: readonly string[]; readonly unknownReceipt: BoundImportReceipt | null;
}
interface Metadata { readonly source: Source; readonly sourceId: string; readonly invocationId: string; readonly order: number; readonly referenceTime: number; readonly lineage: object }
export const MAX_IMPORT_INVOCATIONS = 64;
const scopes = new WeakMap<ImportScope, object>(), tickets = new WeakMap<ImportTicket, Metadata>();
const latestScopes = new WeakMap<object, ImportScope>();
const id = (value: string) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)) throw new Error('IMPORT_ID_INVALID');
  return value;
};
export function assertImportScope(scope: ImportScope): void {
  if (!scopes.has(scope)) throw new Error('IMPORT_SCOPE_INVALID');
}
function issue(value: ImportScope, lineage: object): ImportScope {
  const result = Object.freeze({ ...value, imports: Object.freeze([...value.imports].sort((a, b) => a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0)), seenIds: Object.freeze([...value.seenIds]) });
  scopes.set(result, lineage); latestScopes.set(lineage, result); return result;
}
/** Process-local linear owner with immutable read snapshots. Old scope versions cannot fork
 * its invocation ledger. No distributed/persistent exactly-once or rollback guarantee. */
export function createImportScope(scopeId: string, initial: AcceptedState = emptyState): ImportScope {
  assertAcceptedState(initial);
  return issue({ id: id(scopeId), state: initial, imports: [], seenIds: [], unknownReceipt: null }, {});
}
function receipt(scope: ImportScope, meta: Omit<Metadata, 'lineage'> | null, outcome: Receipt['status'], code: ImportCode,
  state = scope.state, attemptedRevision: number | null = null): BoundImportReceipt {
  return Object.freeze({ scopeId: scope.id, source: meta?.source ?? null, sourceId: meta?.sourceId ?? null,
    attribution: meta ? 'expected-source' : 'unknown', invocationId: meta?.invocationId ?? null,
    order: meta?.order ?? null, referenceTime: meta?.referenceTime ?? null, attemptedRevision,
    acceptedRevision: meta ? state.sources.find(item => item.id === meta.sourceId)?.revision ?? null : null,
    outcome, code, stateDisposition: state === scope.state ? 'retained' : 'replaced' });
}
export function startImport(scope: ImportScope, expectedSource: Source | null, invocation: { readonly id: string; readonly order: number; readonly referenceTime: number }) {
  assertImportScope(scope); id(invocation.id); assertReferenceTime(invocation.referenceTime);
  if (!Number.isSafeInteger(invocation.order) || invocation.order < 0) throw new Error('IMPORT_ORDER_INVALID');
  let expected: Source | null = null;
  try { if (expectedSource !== null) expected = projectedSource(expectedSource); } catch { /* Unknown attribution, never copied from a payload. */ }
  const meta = expected ? { source: expected, sourceId: sourceIdentity(expected), invocationId: invocation.id, order: invocation.order, referenceTime: invocation.referenceTime } : null;
  const live = latestScopes.get(scopes.get(scope)!)!;
  if (live !== scope) return Object.freeze({ scope: live, ticket: null,
    receipt: receipt(live, meta, 'rejected', live.seenIds.includes(invocation.id) ? 'DUPLICATE_INVOCATION' : 'STALE_INVOCATION') });
  const refuse = (code: ImportCode) => Object.freeze({ scope, ticket: null, receipt: receipt(scope, meta, 'rejected', code) });
  if (scope.seenIds.includes(invocation.id)) return refuse('DUPLICATE_INVOCATION');
  if (scope.seenIds.length >= MAX_IMPORT_INVOCATIONS) return refuse('SCOPE_CAPACITY');
  const lineage = scopes.get(scope)!;
  if (!meta) {
    const unknown = Object.freeze({ ...receipt(scope, null, 'rejected', 'UNKNOWN_SOURCE'), invocationId: invocation.id, order: invocation.order, referenceTime: invocation.referenceTime });
    const latest = !scope.unknownReceipt || invocation.order > scope.unknownReceipt.order! ? unknown : scope.unknownReceipt;
    return Object.freeze({ scope: issue({ ...scope, seenIds: [...scope.seenIds, invocation.id], unknownReceipt: latest }, lineage), ticket: null, receipt: unknown });
  }
  const previous = scope.imports.find(item => item.sourceId === meta.sourceId);
  if (previous && (meta.order <= previous.order || meta.referenceTime < previous.referenceTime)) return refuse('STALE_INVOCATION');
  const sources = new Set([...scope.state.sources.map(item => item.id), ...scope.imports.map(item => item.sourceId), meta.sourceId]);
  if (sources.size > LIMITS.sources) return refuse('SCOPE_CAPACITY');
  const ticket = Object.freeze({ invocationId: meta.invocationId, sourceId: meta.sourceId });
  tickets.set(ticket, { ...meta, lineage });
  const pending = Object.freeze({ ...meta, phase: 'loading' as const, receipt: null });
  return Object.freeze({ scope: issue({ ...scope, seenIds: [...scope.seenIds, invocation.id], imports: [...scope.imports.filter(item => item.sourceId !== meta.sourceId), pending] }, lineage), ticket, receipt: null });
}
export type Delivery = { readonly kind: 'snapshot'; readonly value: unknown; readonly policy: UrlPolicy } | { readonly kind: 'unavailable' };
/** Duplicate completion returns the original receipt without processing new input. New attempt => new ID and greater source order. */
export function finishImport(scope: ImportScope, ticket: ImportTicket, delivery: Delivery, cancel?: Cancellation) {
  assertImportScope(scope);
  const owner = scopes.get(scope)!;
  const live = latestScopes.get(owner)!;
  const meta = tickets.get(ticket);
  if (!meta || meta.lineage !== owner) return Object.freeze({ scope: live, receipt: receipt(live, null, 'rejected', 'UNRELATED_INVOCATION') });
  if (live !== scope) {
    const done = live.imports.find(item => item.sourceId === meta.sourceId && item.invocationId === meta.invocationId && item.phase === 'settled');
    return Object.freeze({ scope: live, receipt: done?.receipt ?? receipt(live, meta, 'rejected', 'STALE_INVOCATION') });
  }
  const current = scope.imports.find(item => item.sourceId === meta.sourceId);
  if (!current || current.invocationId !== meta.invocationId) return Object.freeze({ scope, receipt: receipt(scope, meta, 'rejected', 'STALE_INVOCATION') });
  if (current.phase === 'settled') return Object.freeze({ scope, receipt: current.receipt! });
  let state = scope.state, attempted: number | null = null, outcome: Receipt['status'] = 'rejected', code: ImportCode = 'INVALID_INPUT';
  try {
    if (cancel?.isCancelled()) { outcome = 'cancelled'; code = 'CANCELLED'; }
    else if (delivery.kind === 'unavailable') code = 'UNAVAILABLE';
    else if (delivery.kind === 'snapshot') {
      if (sourceIdentity(delivery.policy.source) !== meta.sourceId) code = 'POLICY_MISMATCH';
      else {
        // Inspect only a data descriptor; no payload-source getter is evaluated.
        const descriptor = delivery.value && typeof delivery.value === 'object' ? Object.getOwnPropertyDescriptor(delivery.value, 'source') : undefined;
        let payloadSource: string | null = null;
        if (descriptor && 'value' in descriptor) { try { payloadSource = sourceIdentity(descriptor.value); } catch { /* Malformed payload source. */ } }
        if (payloadSource !== null && payloadSource !== meta.sourceId) code = 'SOURCE_MISMATCH';
        else {
          const normalized = normalizeSnapshot(delivery.value, delivery.policy);
          attempted = normalized.revision;
          const result = reconcile(scope.state, normalized, delivery.policy, meta.referenceTime, cancel);
          state = result.state; outcome = result.receipt.status; code = result.receipt.code;
        }
      }
    }
  } catch { code = 'INVALID_INPUT'; outcome = 'rejected'; state = scope.state; }
  const result = receipt(scope, meta, outcome, code, state, attempted);
  const settled = Object.freeze({ ...current, phase: 'settled' as const, receipt: result });
  return Object.freeze({ scope: issue({ ...scope, state, imports: scope.imports.map(item => item.sourceId === meta.sourceId ? settled : item) }, meta.lineage), receipt: result });
}
