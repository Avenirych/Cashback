import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminUsersPanel from './AdminUsersPanel';
import { adminMessages } from '../../admin/adminMessages';
import { DirectoryUser, ReadResult, UserDirectoryProvider, UserPage } from '../../admin/userDirectory';
// All users below are synthetic test fixtures, injected explicitly.
const syntheticUser: DirectoryUser = { id: 7, emailVerified: true, accountStatus: 'active' };
const page = (items: DirectoryUser[] = [syntheticUser], nextCursor: string | null = null): ReadResult<UserPage> => ({ status: 'ready', data: { items, nextCursor } });
const pending = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
function provider(): UserDirectoryProvider { return { source: 'mock', list: jest.fn().mockResolvedValue(page()), detail: jest.fn().mockResolvedValue({ status: 'ready', data: syntheticUser }) }; }
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); jest.useRealTimers(); });
test.each(['ru', 'en', 'de', 'fr'])('localized unavailable source and complete message keys (%s)', async lang => {
  const t = adminMessages(lang); render(<AdminUsersPanel lang={lang} />);
  expect(await screen.findByText(t.unavailable)).toBeVisible(); expect(screen.getByText(t.users.unavailableSource)).toBeVisible();
  expect(screen.getByLabelText(t.users.idFilter)).toBeVisible(); expect(screen.getByLabelText(t.users.verificationFilter)).toBeVisible();
  expect(Object.keys(t.users).sort()).toEqual(Object.keys(adminMessages('en').users).sort());
  expect(Object.values(t.users).every(value => value.length > 0)).toBe(true); expect(screen.queryByRole('table')).toBeNull();
});
test('loading, ready, allowlisted table, detail focus and close focus return', async () => {
  const p = provider(), request = pending<ReadResult<UserPage>>(); (p.list as jest.Mock).mockReturnValue(request.promise);
  render(<AdminUsersPanel provider={p} lang="en" />); expect(screen.getByRole('status')).toHaveTextContent('Loading');
  await act(async () => request.resolve(page())); expect(screen.getByRole('table')).toHaveAccessibleName('User directory');
  expect(screen.getByText(adminMessages('en').users.mockSource)).toBeVisible();
  const button = screen.getByRole('button', { name: 'User details 7' }); fireEvent.click(button);
  const detail = await screen.findByRole('region', { name: 'User details 7' });
  await waitFor(() => expect(within(detail).getByText('Active')).toBeVisible()); expect(within(detail).getByRole('heading')).toHaveFocus();
  fireEvent.click(within(detail).getByRole('button', { name: 'Close details' })); expect(button).toHaveFocus();
  expect(Object.keys(p).sort()).toEqual(['detail', 'list', 'source']);
  expect(screen.queryByRole('button', { name: /suspend|reactivate|delete|export|grant|create/i })).toBeNull();
});
test.each(['denied', 'unavailable', 'empty', 'error'])('distinct %s state, safe errors and retry', async status => {
  const p = provider();
  if (status === 'error') (p.list as jest.Mock).mockRejectedValue(Error('private stack credential'));
  else (p.list as jest.Mock).mockResolvedValue(status === 'empty' ? page([]) : { status });
  const { container } = render(<AdminUsersPanel provider={p} lang="en" />);
  const t = adminMessages('en'); expect(await screen.findByText(status === 'empty' ? t.users.empty : status === 'error' ? t.error : t[status as 'denied' | 'unavailable'])).toBeVisible();
  expect(container).not.toHaveTextContent('private stack credential'); expect(screen.queryByRole('table')).toBeNull();
  if (status === 'error') { (p.list as jest.Mock).mockResolvedValue(page()); fireEvent.click(screen.getByRole('button', { name: 'Retry' })); }
  await waitFor(() => expect(screen.queryByRole('table') !== null).toBe(status === 'error'));
});
test('filters, keyset pagination, previous page and filter reset', async () => {
  const p = provider(); const first = Array.from({ length: 25 }, (_, i) => ({ ...syntheticUser, id: 100 - i }));
  (p.list as jest.Mock).mockImplementation(query => Promise.resolve(query.cursor ? page([{ ...syntheticUser, id: 75 }]) : query.id ? page([{ ...syntheticUser, id: query.id, emailVerified: query.emailVerified ?? true }]) : page(first, '76')));
  render(<AdminUsersPanel provider={p} lang="en" />); await screen.findByRole('table');
  expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); await screen.findByRole('button', { name: 'User details 75' });
  expect(p.list).toHaveBeenLastCalledWith({ limit: 25, cursor: '76' }, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole('button', { name: 'Previous page' })); await screen.findByRole('button', { name: 'User details 100' });
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); await screen.findByRole('button', { name: 'User details 75' });
  fireEvent.change(screen.getByLabelText('Filter by user ID'), { target: { value: '7' } }); await screen.findByRole('button', { name: 'User details 7' });
  expect(p.list).toHaveBeenLastCalledWith({ limit: 25, id: 7 }, expect.any(AbortSignal)); expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Email verification filter'), { target: { value: 'false' } });
  await waitFor(() => expect(p.list).toHaveBeenLastCalledWith({ limit: 25, id: 7, emailVerified: false }, expect.any(AbortSignal)));
  fireEvent.change(screen.getByLabelText('Users per page'), { target: { value: '100' } });
  await waitFor(() => expect(p.list).toHaveBeenLastCalledWith({ limit: 100, id: 7, emailVerified: false }, expect.any(AbortSignal)));
});
test('invalid filter clears data and does not dispatch another read', async () => {
  const p = provider(); render(<AdminUsersPanel provider={p} lang="en" />); await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Filter by user ID'), { target: { value: '01' } });
  expect(screen.getByRole('alert')).toHaveTextContent('valid user ID'); expect(screen.queryByRole('table')).toBeNull(); expect(p.list).toHaveBeenCalledTimes(1);
});
test('unexpected PII and detail mismatch fail closed without exposure', async () => {
  const p = provider(); (p.list as jest.Mock).mockResolvedValueOnce(page([{ ...syntheticUser, email: 'hidden@example.invalid' } as DirectoryUser]));
  const { container } = render(<AdminUsersPanel provider={p} lang="en" />); await screen.findByRole('alert'); expect(container).not.toHaveTextContent('hidden@example.invalid');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' })); await screen.findByRole('table');
  (p.detail as jest.Mock).mockResolvedValue({ status: 'ready', data: { ...syntheticUser, id: 8 } }); fireEvent.click(screen.getByRole('button', { name: 'User details 7' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(adminMessages('en').error);
});
test('filter change aborts old read and ignores provider that ignores AbortSignal', async () => {
  const p = provider(), old = pending<ReadResult<UserPage>>(); (p.list as jest.Mock).mockReturnValueOnce(old.promise).mockResolvedValue(page([{ ...syntheticUser, id: 8 }]));
  render(<AdminUsersPanel provider={p} lang="en" />); await waitFor(() => expect(p.list).toHaveBeenCalledTimes(1)); const signal = (p.list as jest.Mock).mock.calls[0][1];
  fireEvent.change(screen.getByLabelText('Filter by user ID'), { target: { value: '8' } }); await screen.findByRole('button', { name: 'User details 8' }); expect(signal.aborted).toBe(true);
  await act(async () => old.resolve(page())); expect(screen.queryByRole('button', { name: 'User details 7' })).toBeNull();
});
test('late page response cannot replace a filter result', async () => {
  const p = provider(), late = pending<ReadResult<UserPage>>(); const first = Array.from({ length: 25 }, (_, i) => ({ ...syntheticUser, id: 100 - i }));
  (p.list as jest.Mock).mockResolvedValueOnce(page(first, '76')).mockReturnValueOnce(late.promise).mockResolvedValue(page([{ ...syntheticUser, id: 9 }]));
  render(<AdminUsersPanel provider={p} lang="en" />); await screen.findByRole('table'); fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  await waitFor(() => expect(p.list).toHaveBeenCalledTimes(2)); const signal = (p.list as jest.Mock).mock.calls[1][1];
  fireEvent.change(screen.getByLabelText('Filter by user ID'), { target: { value: '9' } }); await screen.findByRole('button', { name: 'User details 9' });
  await act(async () => late.resolve(page([{ ...syntheticUser, id: 75 }]))); expect(signal.aborted).toBe(true); expect(screen.queryByRole('button', { name: 'User details 75' })).toBeNull();
});
test('detail selection isolates late results and unmount cancels the current request', async () => {
  const p = provider(), old = pending<ReadResult<DirectoryUser>>(), next = pending<ReadResult<DirectoryUser>>();
  (p.list as jest.Mock).mockResolvedValue(page([{ ...syntheticUser, id: 8 }, syntheticUser])); (p.detail as jest.Mock).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
  const view = render(<AdminUsersPanel provider={p} lang="en" />); await screen.findByRole('table'); fireEvent.click(screen.getByRole('button', { name: 'User details 8' }));
  await waitFor(() => expect(p.detail).toHaveBeenCalledTimes(1)); const oldSignal = (p.detail as jest.Mock).mock.calls[0][1]; fireEvent.click(screen.getByRole('button', { name: 'User details 7' }));
  await waitFor(() => expect(p.detail).toHaveBeenCalledTimes(2)); expect(oldSignal.aborted).toBe(true); await act(async () => old.resolve({ status: 'ready', data: { ...syntheticUser, id: 8 } }));
  expect(screen.queryByRole('region', { name: 'User details 8' })).toBeNull(); const signal = (p.detail as jest.Mock).mock.calls[1][1]; view.unmount(); expect(signal.aborted).toBe(true);
  await act(async () => next.resolve({ status: 'ready', data: syntheticUser }));
});
test('timeout has safe error state and ignores late completion', async () => {
  jest.useFakeTimers(); const p = provider(), late = pending<ReadResult<UserPage>>(); (p.list as jest.Mock).mockReturnValue(late.promise);
  render(<AdminUsersPanel provider={p} lang="en" />); await waitFor(() => expect(p.list).toHaveBeenCalledTimes(1)); act(() => jest.advanceTimersByTime(8000));
  expect(screen.getByRole('alert')).toHaveTextContent(adminMessages('en').error); expect((p.list as jest.Mock).mock.calls[0][1].aborted).toBe(true);
  await act(async () => late.resolve(page())); expect(screen.queryByRole('table')).toBeNull();
});

test.each(['ru', 'en', 'de', 'fr'])('localized ready and safe error labels (%s)', async lang => {
  const p = provider(), t = adminMessages(lang); (p.list as jest.Mock).mockRejectedValueOnce(Error('SECRET_DIAGNOSTIC'));
  const { container } = render(<AdminUsersPanel provider={p} lang={lang} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(t.error); expect(container).not.toHaveTextContent('SECRET_DIAGNOSTIC');
  fireEvent.click(screen.getByRole('button', { name: t.retry }));
  const table = await screen.findByRole('table', { name: t.users.table });
  expect(within(table).getByText(t.users.active)).toBeVisible(); expect(within(table).getByText(t.users.verified)).toBeVisible();
});
