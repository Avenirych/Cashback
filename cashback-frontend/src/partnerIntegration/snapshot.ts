import { AcceptedSource, AcceptedState, Cancellation, Kind, LIMITS, Money, Offer, Receipt, Reconciliation, SnapshotInput, Source, UrlPolicy } from './contracts';

const invalid = (): never => { throw new Error('INVALID_SYNTHETIC_SNAPSHOT'); };
const identifier = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)) return invalid();
  return value;
};
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
  const names = Reflect.ownKeys(value);
  if (names.length !== keys.length || names.some(key => typeof key !== 'string' || !keys.includes(key))) return invalid();
  const result: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor)) return invalid();
    result[key] = descriptor.value;
  }
  return result;
}
function array(value: unknown, maximum: number): unknown[] {
  if (!Array.isArray(value) || value.length > maximum || Reflect.ownKeys(value).length !== value.length + 1) return invalid();
  return Array.from({ length: value.length }, (_, i) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !('value' in descriptor)) return invalid();
    return descriptor.value;
  });
}
function text(value: unknown): string {
  if (typeof value !== 'string' || value.length > LIMITS.text || !value.trim() ||
      Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return invalid();
  return value.trim();
}
function integer(value: unknown, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || Object.is(value, -0) || value < 0 || value > maximum) return invalid();
  return value;
}
function instant(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) return invalid();
  return value;
}
function source(value: unknown): Source {
  const row = object(value, ['namespace', 'partnerId']);
  const namespace = identifier(row.namespace);
  if (namespace.length > LIMITS.namespace) return invalid();
  return Object.freeze({ namespace, partnerId: identifier(row.partnerId) });
}
/** JSON tuples avoid separator ambiguity; names and array positions never define identity. */
export function sourceIdentity(value: Source): string {
  const checked = source(value);
  return JSON.stringify([checked.namespace, checked.partnerId]);
}
export function externalIdentity(value: Source, kind: Kind, externalId: string): string {
  if (!['seller', 'product', 'offer'].includes(kind)) return invalid();
  const checked = source(value);
  return JSON.stringify([checked.namespace, checked.partnerId, kind, identifier(externalId)]);
}
function hosts(value: unknown): readonly string[] {
  const rows = array(value, LIMITS.hosts);
  if (!rows.length || rows.some(host => typeof host !== 'string' || host.length > 120 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+invalid$/.test(host) || host.includes('xn--'))) return invalid();
  if (new Set(rows).size !== rows.length) return invalid();
  return Object.freeze((rows as string[]).slice().sort());
}
function policy(value: unknown): UrlPolicy {
  const row = object(value, ['source', 'linkHosts', 'imageHosts']);
  return Object.freeze({ source: source(row.source), linkHosts: hosts(row.linkHosts), imageHosts: hosts(row.imageHosts) });
}
/** Deliberately narrow synthetic grammar: canonical ASCII host, no ports, queries,
 * fragments, escapes, credentials or dot-segments. No URL/browser/network APIs.
 * This is not live DNS, redirect, SSRF or remote-image qualification. */
export function validateSyntheticUrl(value: unknown, allowedHosts: readonly string[]): string {
  const allowed = hosts(allowedHosts);
  if (typeof value !== 'string' || value.length > LIMITS.url) return invalid();
  const match = /^https:\/\/([a-z0-9.-]+)(\/[A-Za-z0-9/_.-]*)?$/.exec(value);
  if (!match || !allowed.includes(match[1]) || (match[2] || '').includes('//') ||
      (match[2] || '').split('/').some(segment => segment === '.' || segment === '..')) return invalid();
  return 'https://' + match[1] + (match[2] || '/');
}
function money(value: unknown): Money {
  const row = object(value, ['currency', 'minorUnits']);
  if (row.currency !== 'GBP' && row.currency !== 'EUR') return invalid();
  return Object.freeze({ currency: row.currency, minorUnits: integer(row.minorUnits, LIMITS.minorUnits) });
}
function unique<T extends { readonly externalId: string }>(rows: T[]): readonly T[] {
  if (new Set(rows.map(row => row.externalId)).size !== rows.length) return invalid();
  return Object.freeze(rows.sort((a, b) => a.externalId < b.externalId ? -1 : a.externalId > b.externalId ? 1 : 0));
}
/** Input must be bounded JSON-like data; hostile JS Proxy traps cannot be preempted. */
export function normalizeSnapshot(input: unknown, urlPolicy: UrlPolicy): SnapshotInput {
  const rules = policy(urlPolicy);
  const row = object(input, ['version', 'source', 'revision', 'observedAt', 'complete', 'sellers', 'products', 'offers', 'removals']);
  if (row.version !== 1 || typeof row.complete !== 'boolean') return invalid();
  const origin = source(row.source);
  if (sourceIdentity(origin) !== sourceIdentity(rules.source)) return invalid();
  const observedAt = instant(row.observedAt);
  const sellers = unique(array(row.sellers, LIMITS.sellers).map(value => {
    const item = object(value, ['externalId', 'name']);
    return Object.freeze({ externalId: identifier(item.externalId), name: text(item.name) });
  }));
  const products = unique(array(row.products, LIMITS.products).map(value => {
    const item = object(value, ['externalId', 'sellerId', 'name', 'imageUrl']);
    return Object.freeze({ externalId: identifier(item.externalId), sellerId: identifier(item.sellerId), name: text(item.name), imageUrl: validateSyntheticUrl(item.imageUrl, rules.imageHosts) });
  }));
  const offers = unique(array(row.offers, LIMITS.offers).map(value => {
    const item = object(value, ['externalId', 'sellerId', 'productId', 'price', 'cashbackBps', 'available', 'validUntil', 'productUrl']);
    if (typeof item.available !== 'boolean') return invalid();
    const validUntil = item.validUntil === null ? null : instant(item.validUntil);
    return Object.freeze({ externalId: identifier(item.externalId), sellerId: identifier(item.sellerId), productId: identifier(item.productId),
      price: money(item.price), cashbackBps: integer(item.cashbackBps, 10000), available: item.available,
      validUntil, productUrl: validateSyntheticUrl(item.productUrl, rules.linkHosts) });
  }));
  const removals = array(row.removals, LIMITS.removals).map(value => {
    const item = object(value, ['kind', 'externalId']);
    if (item.kind !== 'seller' && item.kind !== 'product' && item.kind !== 'offer') return invalid();
    const externalId = identifier(item.externalId);
    const additions = item.kind === 'seller' ? sellers : item.kind === 'product' ? products : offers;
    if (additions.some(record => record.externalId === externalId)) return invalid();
    return Object.freeze({ kind: item.kind, externalId });
  }).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0);
  if (new Set(removals.map(item => JSON.stringify(item))).size !== removals.length) return invalid();
  return Object.freeze({ version: 1, source: origin, revision: integer(row.revision, Number.MAX_SAFE_INTEGER), observedAt,
    complete: row.complete, sellers, products, offers, removals: Object.freeze(removals) });
}

const issued = new WeakSet<AcceptedState>();
const histories = new WeakMap<AcceptedSource, string>();
const policies = new WeakMap<AcceptedSource, string>();
function state(sources: readonly AcceptedSource[]): AcceptedState {
  const result = Object.freeze({ sources: Object.freeze([...sources].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) });
  issued.add(result); return result;
}
export const emptyState: AcceptedState = state([]);
function receipt(status: Receipt['status'], code: Receipt['code'], current?: AcceptedSource): Receipt {
  return Object.freeze({ status, code, sellers: current?.sellers.length ?? 0, products: current?.products.length ?? 0, offers: current?.offers.length ?? 0 });
}
export function unchanged(state: AcceptedState, code: 'UNAVAILABLE' | 'CANCELLED'): Reconciliation {
  if (!issued.has(state)) return Object.freeze({ state, receipt: receipt('rejected', 'INVALID_STATE') });
  return Object.freeze({ state, receipt: receipt(code === 'CANCELLED' ? 'cancelled' : 'rejected', code) });
}
function merge<T extends { readonly externalId: string }>(before: readonly T[], incoming: readonly T[], removed: readonly string[], maximum: number): readonly T[] {
  const map = new Map(before.map(item => [item.externalId, item]));
  for (const id of removed) map.delete(id);
  for (const item of incoming) map.set(item.externalId, item);
  if (map.size > maximum) return invalid();
  return unique([...map.values()]);
}
/** Fresh at ages [0, freshnessMs); expired exactly at validUntil. No wall clock. */
export function offerStatus(offer: Offer, referenceTime: number): 'future' | 'stale' | 'expired' | 'unavailable' | 'available' {
  if (!Number.isSafeInteger(referenceTime) || referenceTime < 0) return invalid();
  const observed = Date.parse(offer.observedAt);
  if (referenceTime < observed) return 'future';
  if (offer.validUntil !== null && referenceTime >= Date.parse(offer.validUntil)) return 'expired';
  if (referenceTime - observed >= LIMITS.freshnessMs) return 'stale';
  return offer.available ? 'available' : 'unavailable';
}
export function reconcile(previous: AcceptedState, input: unknown, rules: UrlPolicy, referenceTime: number, cancel?: Cancellation): Reconciliation {
  if (!issued.has(previous)) return Object.freeze({ state: previous, receipt: receipt('rejected', 'INVALID_STATE') });
  const keep = (status: Receipt['status'], code: Receipt['code'], current?: AcceptedSource): Reconciliation => Object.freeze({ state: previous, receipt: receipt(status, code, current) });
  try {
    if (cancel?.isCancelled()) return keep('cancelled', 'CANCELLED');
    if (!Number.isSafeInteger(referenceTime) || referenceTime < 0) return invalid();
    const next = normalizeSnapshot(input, rules), id = sourceIdentity(next.source);
    const old = previous.sources.find(item => item.id === id);
    const policyIdentity = JSON.stringify(policy(rules));
    // A source cannot silently change its URL trust policy within an accepted state.
    if (old && policies.get(old) !== policyIdentity) return invalid();
    const canonical = JSON.stringify(next);
    if (Date.parse(next.observedAt) > referenceTime) return invalid();
    if (old && next.revision < old.revision) return keep('rejected', 'STALE_REVISION', old);
    if (old && next.revision === old.revision) {
      if (cancel?.isCancelled()) return keep('cancelled', 'CANCELLED', old);
      return histories.get(old) === canonical ? keep('no-change', 'REPLAY', old) : keep('conflict', 'REVISION_CONFLICT', old);
    }
    if (old && Date.parse(next.observedAt) < Date.parse(old.observedAt)) return invalid();
    const removed = (kind: Kind) => next.removals.filter(item => item.kind === kind).map(item => item.externalId);
    const sellers = merge(next.complete ? [] : old?.sellers ?? [], next.sellers.map(item => Object.freeze({ ...item, id: externalIdentity(next.source, 'seller', item.externalId) })), removed('seller'), LIMITS.sellers);
    const products = merge(next.complete ? [] : old?.products ?? [], next.products.map(item => Object.freeze({ ...item, id: externalIdentity(next.source, 'product', item.externalId), sellerIdentity: externalIdentity(next.source, 'seller', item.sellerId) })), removed('product'), LIMITS.products);
    const offers = merge(next.complete ? [] : old?.offers ?? [], next.offers.map(item => Object.freeze({ ...item, id: externalIdentity(next.source, 'offer', item.externalId), sellerIdentity: externalIdentity(next.source, 'seller', item.sellerId), productIdentity: externalIdentity(next.source, 'product', item.productId), observedAt: next.observedAt })), removed('offer'), LIMITS.offers);
    const sellerIds = new Set(sellers.map(item => item.externalId)), productMap = new Map(products.map(item => [item.externalId, item]));
    if (products.some(item => !sellerIds.has(item.sellerId)) || offers.some(item => !sellerIds.has(item.sellerId) || productMap.get(item.productId)?.sellerId !== item.sellerId)) return invalid();
    const accepted = Object.freeze({ source: next.source, id, revision: next.revision, observedAt: next.observedAt, sellers, products, offers });
    const sources = [...previous.sources.filter(item => item.id !== id), accepted];
    if (sources.length > LIMITS.sources) return invalid();
    if (cancel?.isCancelled()) return keep('cancelled', 'CANCELLED', old);
    histories.set(accepted, canonical);
    policies.set(accepted, policyIdentity);
    return Object.freeze({ state: state(sources), receipt: receipt('accepted', 'ACCEPTED', accepted) });
  } catch { return keep('rejected', 'INVALID_INPUT'); }
}
