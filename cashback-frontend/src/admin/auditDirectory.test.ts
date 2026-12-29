import { auditActions, auditEvent, auditId, auditPage, auditQuery, auditReasons, auditResults, auditTargets, unavailableAuditDirectory } from './auditDirectory';
// Synthetic offline fixture; never a default audit record.
const event = { id: '9007199254740993', actorId: 7, action: 'users:update', target: 'user', targetId: 8, reason: 'access_review', result: 'denied', time: '2026-12-28T13:00:00.000Z', requestId: '12345678-1234-4123-8123-123456789abc' };
test.each(['1', '9223372036854775807'])('canonical bigint ID %s', id => expect(auditId(id)).toBe(id));
test.each([1, '', '0', '01', '-1', '1e2', '9223372036854775808', null])('invalid audit ID %s', value => expect(() => auditId(value)).toThrow());
test('exact projection, enums and canonical timestamp', () => {
  expect(auditEvent(event)).toEqual(event); expect(Object.isFrozen(auditEvent(event))).toBe(true);
  for (const action of auditActions) expect(auditEvent({ ...event, action }).action).toBe(action);
  for (const target of auditTargets) expect(auditEvent({ ...event, target }).target).toBe(target);
  for (const reason of auditReasons) expect(auditEvent({ ...event, reason }).reason).toBe(reason);
  for (const result of auditResults) expect(auditEvent({ ...event, result }).result).toBe(result);
});
test.each([
  { actorId: '7' }, { targetId: 0 }, { action: 'purchase' }, { target: 'database' }, { reason: 'free text' }, { result: 'ok' },
  { time: '2026-02-30T00:00:00.000Z' }, { time: '2026-12-28' }, { time: '2026-12-28T13:00:00+00:00' }, { time: 'invalid' }, { time: 1 },
  { requestId: 'token' }, { requestId: '12345678-1234-1123-8123-123456789abc' },
  { email: 'secret@example.invalid' }, { metadata: { token: 'secret' } }, { body: '<script>secret</script>' },
])('rejects unsupported audit field %j', delta => expect(() => auditEvent({ ...event, ...delta })).toThrow());
test.each([null, [], {}, Object.create(event)])('rejects malformed record', value => expect(() => auditEvent(value)).toThrow());
test('accessors are rejected without execution', () => { const getter = jest.fn(); expect(() => auditEvent({ ...event, get secret() { return getter(); } })).toThrow(); expect(getter).not.toHaveBeenCalled(); });
test('query matches supported backend filters and limit boundaries', () => {
  expect(auditQuery({ limit: 1, cursor: '9223372036854775807', actorId: 7, targetId: 8, action: 'users:update', target: 'user', result: 'denied' })).toEqual({ limit: 1, cursor: '9223372036854775807', actorId: 7, targetId: 8, action: 'users:update', target: 'user', result: 'denied' });
  expect(auditQuery({ limit: 100 }).limit).toBe(100);
});
test.each([{ limit: 0 }, { limit: 101 }, { limit: '25' }, { limit: 1.5 }, { actorId: 2147483648 }, { targetId: '8' }, { action: 'delete' }, { target: 'unknown' }, { result: 'ok' }, { cursor: '01' }, { email: 'private' }, { reason: 'access_review' }, { startTime: '2026-12-28' }])('rejects invalid or unsupported query %j', delta => expect(() => auditQuery({ limit: 25, ...delta })).toThrow());
test('keyset pagination preserves bigint precision', () => {
  const older = { ...event, id: '9007199254740992' };
  expect(auditPage({ items: [event, older], nextCursor: older.id }, { limit: 2, cursor: '9007199254740994' })).toEqual({ items: [event, older], nextCursor: older.id });
  expect(auditPage({ items: [], nextCursor: null }, { limit: 25 })).toEqual({ items: [], nextCursor: null });
});
test.each([
  { items: [event, event], nextCursor: null }, { items: [{ ...event, id: '8' }, event], nextCursor: null },
  { items: [], nextCursor: '7' }, { items: [event], nextCursor: event.id }, { items: [event], nextCursor: 7 },
  { items: [event], nextCursor: '01' }, { items: [event] }, { items: [], nextCursor: null, token: 'secret' },
  { items: new Array(1), nextCursor: null }, null, [],
])('rejects malformed pages %j', value => expect(() => auditPage(value, { limit: 25 })).toThrow());
test('rejects contradictory filters, cursor and page limits', () => {
  for (const query of [{ actorId: 8 }, { targetId: 7 }, { action: 'role:grant' }, { target: 'partner' }, { result: 'success' }, { cursor: event.id }]) expect(() => auditPage({ items: [event], nextCursor: null }, { limit: 25, ...query } as any)).toThrow();
  expect(() => auditPage({ items: [event, { ...event, id: '1' }], nextCursor: null }, { limit: 1 })).toThrow();
});
test('default unavailable provider has no network side effects', async () => {
  const fetch = jest.spyOn(global, 'fetch'); expect(await unavailableAuditDirectory.list({ limit: 25 }, new AbortController().signal)).toEqual({ status: 'unavailable' });
  expect(fetch).not.toHaveBeenCalled(); fetch.mockRestore();
});
