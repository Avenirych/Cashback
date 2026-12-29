/** Read contracts mirror AdminReadService. Provider metadata never grants permissions. */
export interface DirectoryUser { readonly id: number; readonly emailVerified: boolean; readonly accountStatus: 'active' | 'suspended' }
export interface UserPage { readonly items: readonly DirectoryUser[]; readonly nextCursor: string | null }
export interface UserQuery { readonly limit: number; readonly cursor?: string; readonly id?: number; readonly emailVerified?: boolean }
export type ReadResult<T> = { readonly status: 'ready'; readonly data: T } | { readonly status: 'denied' | 'unavailable' };
export interface UserDirectoryProvider {
  readonly source: 'unavailable' | 'mock' | 'protected';
  list(query: UserQuery, signal: AbortSignal): Promise<ReadResult<UserPage>>;
  detail(id: number, signal: AbortSignal): Promise<ReadResult<DirectoryUser>>;
}
export const unavailableUserDirectory: UserDirectoryProvider = Object.freeze({
  source: 'unavailable',
  list: async () => ({ status: 'unavailable' as const }),
  detail: async () => ({ status: 'unavailable' as const }),
});
function invalid(): never { throw new Error('USER_DIRECTORY_INVALID'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k) || !('value' in descriptors[k]))) return invalid();
  return value as Record<string, unknown>;
}
export function directoryId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) return invalid();
  return value;
}
function cursor(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,9}$/.test(value) || Number(value) > 2147483647) return invalid();
  return value;
}
export function userQuery(value: unknown): UserQuery {
  const q = object(value, ['limit', 'cursor', 'id', 'emailVerified']);
  if (typeof q.limit !== 'number' || !Number.isInteger(q.limit) || q.limit < 1 || q.limit > 100) return invalid();
  if (q.emailVerified !== undefined && typeof q.emailVerified !== 'boolean') return invalid();
  return Object.freeze({ limit: q.limit, ...(q.cursor === undefined ? {} : { cursor: cursor(q.cursor) }),
    ...(q.id === undefined ? {} : { id: directoryId(q.id) }),
    ...(typeof q.emailVerified === 'boolean' ? { emailVerified: q.emailVerified } : {}) });
}
export function idFilter(text: string): number | undefined {
  if (text === '') return undefined;
  if (!/^[1-9][0-9]{0,9}$/.test(text)) return invalid();
  return directoryId(Number(text));
}
export function directoryUser(value: unknown, requestedId?: number): DirectoryUser {
  const row = object(value, ['id', 'emailVerified', 'accountStatus']);
  const id = directoryId(row.id);
  if (requestedId !== undefined && id !== directoryId(requestedId)) return invalid();
  if (typeof row.emailVerified !== 'boolean' || (row.accountStatus !== 'active' && row.accountStatus !== 'suspended')) return invalid();
  return Object.freeze({ id, emailVerified: row.emailVerified, accountStatus: row.accountStatus });
}
export function userPage(value: unknown, request: UserQuery): UserPage {
  const q = userQuery(request), page = object(value, ['items', 'nextCursor']);
  if (!Array.isArray(page.items) || page.items.length > q.limit) return invalid();
  const items = page.items.map(row => directoryUser(row));
  if (items.some((row, i) => (i > 0 && row.id >= items[i - 1].id) ||
      (q.cursor !== undefined && row.id >= Number(q.cursor)) || (q.id !== undefined && row.id !== q.id) ||
      (q.emailVerified !== undefined && row.emailVerified !== q.emailVerified))) return invalid();
  const nextCursor = page.nextCursor === null ? null : cursor(page.nextCursor);
  if (nextCursor !== null && (items.length !== q.limit || nextCursor !== String(items[items.length - 1]?.id))) return invalid();
  return Object.freeze({ items: Object.freeze(items), nextCursor });
}
export function readResult<T>(value: unknown, validate: (data: unknown) => T): ReadResult<T> {
  const row = object(value, ['status', 'data']);
  if (row.status === 'ready' && Object.hasOwnProperty.call(row, 'data')) return Object.freeze({ status: 'ready', data: validate(row.data) });
  if ((row.status === 'unavailable' || row.status === 'denied') && !Object.hasOwnProperty.call(row, 'data')) return Object.freeze({ status: row.status });
  return invalid();
}
