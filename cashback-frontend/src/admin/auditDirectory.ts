import { directoryId, ReadResult } from './userDirectory';

// Mirrors the dormant AdminReadService.events projection, not a live API adapter.
export const auditActions = ['authorization:check', 'users:update', 'content:update', 'partners:update', 'role:grant', 'role:revoke'] as const;
export const auditTargets = ['user', 'content', 'partner', 'admin-role'] as const;
export const auditReasons = ['policy_violation', 'data_correction', 'review_required', 'access_review'] as const;
export const auditResults = ['success', 'denied', 'failed'] as const;
export interface AuditEvent {
  readonly id: string; readonly actorId: number; readonly action: typeof auditActions[number];
  readonly target: typeof auditTargets[number]; readonly targetId: number; readonly reason: typeof auditReasons[number];
  readonly result: typeof auditResults[number]; readonly time: string; readonly requestId: string;
}
export interface AuditQuery {
  readonly limit: number; readonly cursor?: string; readonly actorId?: number; readonly targetId?: number;
  readonly action?: AuditEvent['action']; readonly target?: AuditEvent['target']; readonly result?: AuditEvent['result'];
}
export interface AuditPage { readonly items: readonly AuditEvent[]; readonly nextCursor: string | null }
export interface AuditDirectoryProvider {
  readonly source: 'unavailable' | 'mock' | 'protected';
  list(query: AuditQuery, signal: AbortSignal): Promise<ReadResult<AuditPage>>;
}
export const unavailableAuditDirectory: AuditDirectoryProvider = Object.freeze({ source: 'unavailable', list: async () => ({ status: 'unavailable' as const }) });
function invalid(): never { throw new Error('AUDIT_DIRECTORY_INVALID'); }
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || !allowed.includes(key) || !('value' in descriptors[key]))) return invalid();
  return value as Record<string, unknown>;
}
export function auditId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) return invalid();
  return value;
}
function member<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) return invalid();
  return value as T;
}
export function auditQuery(value: unknown): AuditQuery {
  const q = object(value, ['limit', 'cursor', 'actorId', 'targetId', 'action', 'target', 'result']);
  if (typeof q.limit !== 'number' || !Number.isInteger(q.limit) || q.limit < 1 || q.limit > 100) return invalid();
  return Object.freeze({ limit: q.limit, ...(q.cursor === undefined ? {} : { cursor: auditId(q.cursor) }),
    ...(q.actorId === undefined ? {} : { actorId: directoryId(q.actorId) }), ...(q.targetId === undefined ? {} : { targetId: directoryId(q.targetId) }),
    ...(q.action === undefined ? {} : { action: member(q.action, auditActions) }), ...(q.target === undefined ? {} : { target: member(q.target, auditTargets) }),
    ...(q.result === undefined ? {} : { result: member(q.result, auditResults) }) });
}
export function auditEvent(value: unknown): AuditEvent {
  const row = object(value, ['id', 'actorId', 'action', 'target', 'targetId', 'reason', 'result', 'time', 'requestId']);
  if (typeof row.time !== 'string' || row.time.length > 27 || !Number.isFinite(Date.parse(row.time)) || new Date(row.time).toISOString() !== row.time) return invalid();
  if (typeof row.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(row.requestId)) return invalid();
  return Object.freeze({ id: auditId(row.id), actorId: directoryId(row.actorId), action: member(row.action, auditActions), target: member(row.target, auditTargets),
    targetId: directoryId(row.targetId), reason: member(row.reason, auditReasons), result: member(row.result, auditResults), time: row.time, requestId: row.requestId });
}
export function auditPage(value: unknown, request: AuditQuery): AuditPage {
  const q = auditQuery(request), page = object(value, ['items', 'nextCursor']);
  if (!Array.isArray(page.items) || page.items.length > q.limit) return invalid();
  const items = Array.from(page.items, item => auditEvent(item));
  if (items.some((item, i) => (i > 0 && BigInt(item.id) >= BigInt(items[i - 1].id)) || (q.cursor !== undefined && BigInt(item.id) >= BigInt(q.cursor)) ||
      (['actorId', 'targetId', 'action', 'target', 'result'] as const).some(key => q[key] !== undefined && q[key] !== item[key]))) return invalid();
  const nextCursor = page.nextCursor === null ? null : auditId(page.nextCursor);
  if (nextCursor !== null && (items.length !== q.limit || nextCursor !== items[items.length - 1]?.id)) return invalid();
  return Object.freeze({ items: Object.freeze(items), nextCursor });
}
