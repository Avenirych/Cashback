import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminAuditPanel from './AdminAuditPanel';
import { adminMessages } from '../../admin/adminMessages';
import { AuditDirectoryProvider, AuditEvent, AuditPage } from '../../admin/auditDirectory';
import { ReadResult } from '../../admin/userDirectory';
// Synthetic audit fixtures exist only in tests and are explicitly injected.
const event: AuditEvent = { id: '9007199254740993', actorId: 7, action: 'users:update', target: 'user', targetId: 8, reason: 'access_review', result: 'denied', time: '2026-12-28T13:00:00.000Z', requestId: '12345678-1234-4123-8123-123456789abc' };
const page = (items: AuditEvent[] = [event], nextCursor: string | null = null): ReadResult<AuditPage> => ({ status: 'ready', data: { items, nextCursor } });
function provider(): AuditDirectoryProvider { return { source: 'mock', list: jest.fn().mockResolvedValue(page()) }; }
const pending = () => { let resolve!: (value: ReadResult<AuditPage>) => void; const promise = new Promise<ReadResult<AuditPage>>(r => { resolve = r; }); return { promise, resolve }; };
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); jest.useRealTimers(); });
test.each(['ru', 'en', 'de', 'fr'])('localized default unavailable, no invented activity (%s)', async lang => {
  const t = adminMessages(lang); render(<AdminAuditPanel lang={lang} />); expect(await screen.findByText(t.unavailable)).toBeVisible();
  expect(screen.getByText(t.audit.unavailableSource)).toBeVisible(); expect(screen.queryByRole('table')).toBeNull();
  expect(Object.keys(t.audit).sort()).toEqual(Object.keys(adminMessages('en').audit).sort());
  expect(t.audit.actions).toHaveLength(6); expect(t.audit.targets).toHaveLength(4); expect(t.audit.reasons).toHaveLength(4); expect(t.audit.results).toHaveLength(3);
});
test.each(['ru', 'en', 'de', 'fr'])('localized error, read-only retry and event rendering (%s)', async lang => {
  const p = provider(), t = adminMessages(lang); (p.list as jest.Mock).mockRejectedValueOnce(Error('PRIVATE_STACK_TOKEN'));
  const { container } = render(<AdminAuditPanel provider={p} lang={lang} />); expect(await screen.findByRole('alert')).toHaveTextContent(t.error); expect(container).not.toHaveTextContent('PRIVATE_STACK_TOKEN');
  fireEvent.click(screen.getByRole('button', { name: t.retry })); const table = await screen.findByRole('table', { name: t.audit.table });
  expect(within(table).getByText(t.audit.actions[1])).toBeVisible(); expect(within(table).getByText(t.audit.results[1])).toBeVisible();
  expect(within(table).getByText(event.id)).toBeVisible(); expect(within(table).getByText(event.requestId)).toBeVisible();
  expect(within(table).getByText(/UTC$/)).toHaveAttribute('datetime', event.time);
  expect(screen.getByText(t.audit.mockSource)).toBeVisible(); expect(screen.queryByRole('button', { name: /export|delete|detail|grant/i })).toBeNull();
});
test.each(['denied', 'empty'])('distinct %s state', async status => {
  const p = provider(); (p.list as jest.Mock).mockResolvedValue(status === 'empty' ? page([]) : { status: 'denied' });
  render(<AdminAuditPanel provider={p} lang="en" />); expect(await screen.findByText(status === 'empty' ? adminMessages('en').audit.empty : adminMessages('en').denied)).toBeVisible(); expect(screen.queryByRole('table')).toBeNull();
});
test('loading, bigint pagination, previous page and filters reset cursor', async () => {
  const p = provider(), first = Array.from({ length: 25 }, (_, i) => ({ ...event, id: String(9007199254740993n - BigInt(i)) }));
  (p.list as jest.Mock).mockImplementation(q => Promise.resolve(q.cursor ? page([{ ...event, id: '9007199254740968' }]) : q.actorId || q.targetId || q.action || q.target || q.result ? page([]) : page(first, first[24].id)));
  render(<AdminAuditPanel provider={p} lang="en" />); expect(screen.getByRole('status')).toHaveTextContent('Loading'); await screen.findByRole('table');
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); await screen.findByText('9007199254740968'); expect(p.list).toHaveBeenLastCalledWith({ limit: 25, cursor: first[24].id }, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole('button', { name: 'Previous page' })); await screen.findByText(event.id);
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); await screen.findByText('9007199254740968');
  fireEvent.change(screen.getByLabelText('Filter by actor ID'), { target: { value: '7' } }); await screen.findByText(adminMessages('en').audit.empty);
  expect(p.list).toHaveBeenLastCalledWith({ limit: 25, actorId: 7 }, expect.any(AbortSignal)); expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  for (const [label, value] of [['Filter by target ID', '8'], ['Action', 'users:update'], ['Target type', 'user'], ['Result', 'denied'], ['Events per page', '100']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await waitFor(() => expect(p.list).toHaveBeenLastCalledWith({ limit: 100, actorId: 7, targetId: 8, action: 'users:update', target: 'user', result: 'denied' }, expect.any(AbortSignal)));
});
test('invalid filter and unexpected sensitive fields cannot retain or expose records', async () => {
  const p = provider(); (p.list as jest.Mock).mockResolvedValueOnce(page([{ ...event, metadata: 'SECRET_METADATA' } as AuditEvent]));
  const { container } = render(<AdminAuditPanel provider={p} lang="en" />); await screen.findByRole('alert'); expect(container).not.toHaveTextContent('SECRET_METADATA');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' })); await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Filter by actor ID'), { target: { value: '01' } }); expect(screen.getByRole('alert')).toHaveTextContent('valid ID'); expect(screen.queryByRole('table')).toBeNull(); expect(p.list).toHaveBeenCalledTimes(2);
});
test('filter change aborts request and ignores late provider completion', async () => {
  const p = provider(), old = pending(); (p.list as jest.Mock).mockReturnValueOnce(old.promise).mockResolvedValue(page([]));
  render(<AdminAuditPanel provider={p} lang="en" />); await waitFor(() => expect(p.list).toHaveBeenCalledTimes(1)); const signal = (p.list as jest.Mock).mock.calls[0][1];
  fireEvent.change(screen.getByLabelText('Filter by actor ID'), { target: { value: '8' } }); await screen.findByText(adminMessages('en').audit.empty); expect(signal.aborted).toBe(true);
  await act(async () => old.resolve(page())); expect(screen.queryByRole('table')).toBeNull();
});
test('late page cannot overwrite filters and unmount aborts a pending read', async () => {
  const p = provider(), late = pending(), newest = pending(), first = Array.from({ length: 25 }, (_, i) => ({ ...event, id: String(100 - i) }));
  (p.list as jest.Mock).mockResolvedValueOnce(page(first, '76')).mockReturnValueOnce(late.promise).mockReturnValueOnce(newest.promise);
  const view = render(<AdminAuditPanel provider={p} lang="en" />); await screen.findByRole('table'); fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  await waitFor(() => expect(p.list).toHaveBeenCalledTimes(2)); const oldSignal = (p.list as jest.Mock).mock.calls[1][1];
  fireEvent.change(screen.getByLabelText('Filter by actor ID'), { target: { value: '8' } }); await waitFor(() => expect(p.list).toHaveBeenCalledTimes(3));
  await act(async () => late.resolve(page([{ ...event, id: '75' }]))); expect(oldSignal.aborted).toBe(true); expect(screen.queryByRole('table')).toBeNull();
  const signal = (p.list as jest.Mock).mock.calls[2][1]; view.unmount(); expect(signal.aborted).toBe(true); await act(async () => newest.resolve(page([])));
});
test('timeout and late response remain fail closed', async () => {
  jest.useFakeTimers(); const p = provider(), late = pending(); (p.list as jest.Mock).mockReturnValue(late.promise);
  render(<AdminAuditPanel provider={p} lang="en" />); await waitFor(() => expect(p.list).toHaveBeenCalledTimes(1)); act(() => jest.advanceTimersByTime(8000));
  expect(screen.getByRole('alert')).toHaveTextContent(adminMessages('en').error); await act(async () => late.resolve(page())); expect(screen.queryByRole('table')).toBeNull();
});
