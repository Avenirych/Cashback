import { directoryId, directoryUser, idFilter, readResult, unavailableUserDirectory, userPage, userQuery } from './userDirectory';
// Synthetic contract fixtures only; never a default application data source.
const syntheticUser = { id: 7, emailVerified: true, accountStatus: 'active' as const };
test.each([1, 2147483647])('supported ID %s', id => expect(directoryId(id)).toBe(id));
test.each([0, -1, 2147483648, 1.5, NaN, Infinity, '7', null, true])('invalid ID %s', id => expect(() => directoryId(id)).toThrow());
test.each(['0', '01', '-1', '1e2', ' 7', '7 ', '2147483648', '1.5'])('invalid ID filter %s', value => expect(() => idFilter(value)).toThrow());
test('filter parsing is explicit and canonical', () => { expect(idFilter('')).toBeUndefined(); expect(idFilter('2147483647')).toBe(2147483647); });
test.each(['active', 'suspended'])('allowed account status %s', accountStatus => expect(directoryUser({ ...syntheticUser, accountStatus }, 7).accountStatus).toBe(accountStatus));
test.each([{ id: '7' }, { emailVerified: 'true' }, { accountStatus: 'unknown' }, { accountStatus: null }, { email: 'private@example.invalid' }, { roles: ['administrator'] }])('invalid projection %j', delta => expect(() => directoryUser({ ...syntheticUser, ...delta })).toThrow());
test.each([null, [], {}, { id: 7 }, Object.create(syntheticUser)])('invalid user structure', value => expect(() => directoryUser(value)).toThrow());
test('rejects accessors without evaluating them and rejects detail identity substitution', () => {
  const get = jest.fn(); expect(() => directoryUser({ ...syntheticUser, get email() { return get(); } })).toThrow(); expect(get).not.toHaveBeenCalled();
  expect(() => directoryUser(syntheticUser, 8)).toThrow();
});
test.each([1, 25, 100])('supported limit %s', limit => expect(userQuery({ limit }).limit).toBe(limit));
test.each([0, 101, '25', 1.5, null])('invalid limit %s', limit => expect(() => userQuery({ limit })).toThrow());
test.each(['0', '01', '2147483648', '-2', '1e2', 7, null])('invalid cursor %s', cursor => expect(() => userQuery({ limit: 25, cursor })).toThrow());
test('canonical query and exact page projection', () => {
  const query = userQuery({ limit: 1, cursor: '2147483647', id: 7, emailVerified: true });
  expect(userPage({ items: [syntheticUser], nextCursor: '7' }, query)).toEqual({ items: [syntheticUser], nextCursor: '7' });
  expect(userPage({ items: [], nextCursor: null }, { limit: 25 })).toEqual({ items: [], nextCursor: null });
  expect(Object.isFrozen(directoryUser(syntheticUser))).toBe(true);
});
test.each([
  { items: [syntheticUser], nextCursor: 7 }, { items: [], nextCursor: '7' },
  { items: [syntheticUser], nextCursor: '6' }, { items: [syntheticUser], nextCursor: '7' },
  { items: [syntheticUser, syntheticUser], nextCursor: null },
  { items: [syntheticUser, { ...syntheticUser, id: 8 }], nextCursor: null },
  { items: [syntheticUser], nextCursor: null, password: 'not-for-ui' }, { items: [] }, [], null,
])('invalid pagination or structure %j', value => expect(() => userPage(value, { limit: 25 })).toThrow());
test('rejects rows contradicting requested filters or cursor and excessive page length', () => {
  for (const query of [{ limit: 25, id: 8 }, { limit: 25, emailVerified: false }, { limit: 25, cursor: '7' }]) expect(() => userPage({ items: [syntheticUser], nextCursor: null }, query)).toThrow();
  expect(() => userPage({ items: [syntheticUser, { ...syntheticUser, id: 6 }], nextCursor: null }, { limit: 1 })).toThrow();
});
test('provider result union is strict', () => {
  expect(readResult({ status: 'ready', data: syntheticUser }, directoryUser)).toEqual({ status: 'ready', data: syntheticUser });
  expect(readResult({ status: 'denied' }, directoryUser)).toEqual({ status: 'denied' });
  for (const value of [{ status: 'ready' }, { status: 'denied', data: syntheticUser }, { status: 'success' }, { status: 'unavailable', secret: 'hidden' }]) expect(() => readResult(value, directoryUser)).toThrow();
});
test('default source is unavailable and performs no network calls', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch'); const signal = new AbortController().signal;
  expect(unavailableUserDirectory.source).toBe('unavailable');
  expect(await unavailableUserDirectory.list({ limit: 25 }, signal)).toEqual({ status: 'unavailable' });
  expect(await unavailableUserDirectory.detail(7, signal)).toEqual({ status: 'unavailable' });
  expect(fetchSpy).not.toHaveBeenCalled(); fetchSpy.mockRestore();
});
