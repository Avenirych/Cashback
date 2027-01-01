import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProfileEditor, {profileEditingText, SyntheticProfileProvider} from './ProfileEditor';
import copy from '../content/profileEditing.json';

const t = copy.en;
function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;}); return {promise, resolve, reject}; }
function provider(): SyntheticProfileProvider { return {kind: 'synthetic', saveName: jest.fn(async (id, name) => ({id, name})), saveAvatar: jest.fn(async id => ({user_id: id, avatar_url: '/avatars/' + id + '-123.png'}))}; }
const props = {userId: 1, token: 'synthetic-session', name: 'Original Name', lang: 'en'};
function edit(value: string) { fireEvent.click(screen.getByRole('button', {name: t.edit})); const input = screen.getByLabelText(t.displayName); fireEvent.change(input, {target: {value}}); return input; }
const image = (type = 'image/png', size = 8) => new File([new Uint8Array(size)], 'synthetic.png', {type});
function choose(file: File, label = t.choose) { fireEvent.change(screen.getByLabelText(label), {target: {files: [file]}}); }
beforeEach(() => {
  global.fetch = jest.fn();
  Object.defineProperty(URL, 'createObjectURL', {configurable: true, writable: true, value: jest.fn(() => 'blob:synthetic-preview')});
  Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, writable: true, value: jest.fn()});
});
afterEach(() => { expect(global.fetch).not.toHaveBeenCalled(); jest.useRealTimers(); jest.restoreAllMocks(); });

test.each(['ru', 'en', 'de', 'fr'] as const)('%s labels, read-only and unavailable contracts are explicit', lang => {
  const m = profileEditingText(lang); render(<ProfileEditor {...props} lang={lang}/>);
  expect(screen.getByText(m.readonly)).toBeInTheDocument(); expect(screen.getByText(m.unavailable)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: m.edit})); expect(screen.getByLabelText(m.displayName)).toHaveValue(props.name);
  expect(screen.getByLabelText(m.displayName)).toHaveFocus();
  fireEvent.change(screen.getByLabelText(m.displayName), {target: {value: 'Changed'}});
  expect(screen.getByRole('button', {name: m.save})).toBeDisabled();
  expect(screen.getByText(m.avatarUnavailable)).toBeInTheDocument(); expect(screen.queryByText(m.saved)).toBeNull();
  choose(image(), m.choose); expect(screen.getByAltText(m.preview)).toBeInTheDocument(); expect(screen.getByRole('button', {name: m.saveAvatar})).toBeDisabled();
  fireEvent.click(screen.getByRole('button', {name: m.cancelAvatar})); expect(screen.queryByAltText(m.preview)).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: m.cancel})); expect(screen.getByRole('button', {name: m.edit})).toHaveFocus();
});
test('initialization, keyboard order and explicit cancel preserve the source value', () => {
  const p = provider(); const view = render(<ProfileEditor {...props} provider={p}/>); const input = edit('Draft'); expect(input).toHaveFocus();
  userEvent.tab(); expect(screen.getByRole('button', {name: t.save})).toHaveFocus(); userEvent.tab(); expect(screen.getByRole('button', {name: t.cancel})).toHaveFocus();
  fireEvent.click(screen.getByRole('button', {name: t.cancel})); edit(''); expect(p.saveName).not.toHaveBeenCalled();
  view.rerender(<ProfileEditor {...props} provider={p} userId={2} token="replacement" name="Next Account"/>);
  fireEvent.click(screen.getByRole('button', {name: t.edit})); expect(screen.getByLabelText(t.displayName)).toHaveValue('Next Account');
});
test.each([' ', 'x', 'x'.repeat(101)])('name validation matches the published trim/2..100 contract', value => {
  const p = provider(); render(<ProfileEditor {...props} provider={p}/>); edit(value); fireEvent.submit(screen.getByRole('form', {name: t.title}));
  expect(screen.getByRole('alert')).toHaveTextContent(t.invalidName); expect(screen.getByLabelText(t.displayName)).toHaveAttribute('aria-invalid', 'true'); expect(p.saveName).not.toHaveBeenCalled();
});
test.each(['AB', 'x'.repeat(100)])('name boundaries save only after a confirmed matching receipt', async value => {
  const p = provider(), done = deferred<{id: number; name: string}>(), saved = jest.fn(); (p.saveName as jest.Mock).mockReturnValue(done.promise);
  render(<ProfileEditor {...props} provider={p} onNameSaved={saved}/>); edit(' ' + value + ' ');
  const form = screen.getByRole('form', {name: t.title}); fireEvent.submit(form); fireEvent.submit(form);
  expect(p.saveName).toHaveBeenCalledTimes(1); expect(p.saveName).toHaveBeenCalledWith(1, value, expect.any(AbortSignal)); expect(saved).not.toHaveBeenCalled(); expect(screen.queryByText(t.saved)).toBeNull();
  await act(async () => done.resolve({id: 1, name: value})); expect(saved).toHaveBeenCalledWith(value); expect(screen.getByText(t.saved)).toBeInTheDocument(); expect(screen.getByRole('button', {name: t.edit})).toHaveFocus();
});
test('recoverable failure keeps the entered value and never exposes arbitrary errors', async () => {
  const p = provider(); (p.saveName as jest.Mock).mockRejectedValue(Error('synthetic secret/server internals'));
  render(<ProfileEditor {...props} provider={p}/>); edit('Retained Draft'); fireEvent.click(screen.getByRole('button', {name: t.save}));
  expect(await screen.findByRole('alert')).toHaveTextContent(t.failure); expect(screen.getByLabelText(t.displayName)).toHaveValue('Retained Draft'); expect(screen.queryByText(/server internals/)).toBeNull(); expect(screen.queryByText(t.saved)).toBeNull();
});
test.each([{id: 2, name: 'New Name'}, {id: 1, name: 'Unrelated Name'}])('mismatched name receipts cannot publish success', async receipt => {
  const p = provider(), saved = jest.fn(); (p.saveName as jest.Mock).mockResolvedValue(receipt);
  render(<ProfileEditor {...props} provider={p} onNameSaved={saved}/>); edit('New Name'); fireEvent.click(screen.getByRole('button', {name: t.save}));
  expect(await screen.findByRole('alert')).toHaveTextContent(t.failure); expect(saved).not.toHaveBeenCalled(); expect(screen.queryByText(t.saved)).toBeNull();
});
test.each(['cancel', 'account', 'token', 'unmount'] as const)('%s invalidates in-flight name completion', async action => {
  const p = provider(), done = deferred<{id: number; name: string}>(), saved = jest.fn(); (p.saveName as jest.Mock).mockReturnValue(done.promise);
  const view = render(<ProfileEditor {...props} provider={p} onNameSaved={saved}/>); edit('Old Session'); fireEvent.click(screen.getByRole('button', {name: t.save}));
  const signal = (p.saveName as jest.Mock).mock.calls[0][2];
  if (action === 'cancel') fireEvent.click(screen.getByRole('button', {name: t.cancel}));
  else if (action === 'unmount') view.unmount();
  else view.rerender(<ProfileEditor {...props} userId={action === 'account' ? 2 : 1} token="new-session" provider={p} onNameSaved={saved}/>);
  expect(signal.aborted).toBe(true); await act(async () => done.resolve({id: 1, name: 'Old Session'})); expect(saved).not.toHaveBeenCalled(); expect(screen.queryByText(t.saved)).toBeNull();
});
test('10-second ceiling cancels an incomplete save without retry or late success', async () => {
  jest.useFakeTimers(); const p = provider(), done = deferred<{id: number; name: string}>(), saved = jest.fn(); (p.saveName as jest.Mock).mockReturnValue(done.promise);
  render(<ProfileEditor {...props} provider={p} onNameSaved={saved}/>); edit('Timeout Draft'); fireEvent.click(screen.getByRole('button', {name: t.save}));
  act(() => jest.advanceTimersByTime(10000)); expect((p.saveName as jest.Mock).mock.calls[0][2].aborted).toBe(true);
  expect(screen.getByRole('alert')).toHaveTextContent(t.failure); expect(screen.getByLabelText(t.displayName)).toHaveValue('Timeout Draft');
  await act(async () => done.resolve({id: 1, name: 'Timeout Draft'})); expect(saved).not.toHaveBeenCalled(); expect(p.saveName).toHaveBeenCalledTimes(1);
});
test('dirty state warns on unload and permits cancelling a link transition; listeners are removed', () => {
  const p = provider(), confirm = jest.spyOn(window, 'confirm').mockReturnValue(false); const view = render(<><ProfileEditor {...props} provider={p}/><a href="/elsewhere">Elsewhere</a></>); edit('Draft');
  const event = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
  expect(fireEvent.click(screen.getByText('Elsewhere'))).toBe(false); expect(confirm).toHaveBeenCalledWith(t.discard);
  view.unmount(); const clean = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(clean); expect(clean.defaultPrevented).toBe(false);
});
test('opening another tab preserves this draft without a discard prompt', () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(<><ProfileEditor {...props}/><a href="/elsewhere" target="_blank" rel="noreferrer">Another tab</a></>); edit('Draft');
  fireEvent.click(screen.getByText('Another tab')); expect(confirm).not.toHaveBeenCalled(); expect(screen.getByLabelText(t.displayName)).toHaveValue('Draft');
});
test.each([['image/png', 512000], ['image/jpeg', 1], ['image/webp', 1]] as const)('valid %s selection creates and cancels a local preview', (type, size) => {
  render(<ProfileEditor {...props}/>); choose(image(type, size)); expect(screen.getByAltText(t.preview)).toHaveAttribute('src', 'blob:synthetic-preview'); expect(screen.getByText(t.preview)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: t.cancelAvatar})); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic-preview'); expect(screen.getByLabelText(t.choose)).toHaveFocus(); expect(screen.queryByText(t.saved)).toBeNull();
});
test.each([['image/png', 512001], ['image/png', 0], ['image/gif', 8], ['image/svg+xml', 8], ['', 8]] as const)('invalid avatar %s/%s allocates no preview or mutation', (type, size) => {
  const p = provider(); render(<ProfileEditor {...props} provider={p}/>); choose(image(type, size)); expect(screen.getByRole('alert')).toHaveTextContent(t.invalidAvatar); expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(p.saveAvatar).not.toHaveBeenCalled();
});
test('replacement and unmount release every created preview resource', () => {
  const view = render(<ProfileEditor {...props}/>); choose(image()); choose(image('image/webp')); expect(URL.createObjectURL).toHaveBeenCalledTimes(2); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1); view.unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});
test('preview allocation failure remains unavailable without mutation', () => {
  (URL.createObjectURL as jest.Mock).mockImplementation(() => {throw Error('synthetic allocation failure');});
  render(<ProfileEditor {...props}/>); choose(image()); expect(screen.getByRole('alert')).toHaveTextContent(t.previewFailure); expect(screen.queryByAltText(t.preview)).toBeNull();
});
test('avatar is not optimistically persisted; confirmed shared forum identity is required', async () => {
  const p = provider(), done = deferred<{user_id: number; avatar_url: string}>(); (p.saveAvatar as jest.Mock).mockReturnValue(done.promise);
  render(<ProfileEditor {...props} provider={p} avatar="/avatars/1-100.png"/>); choose(image());
  const form = screen.getByRole('form', {name: t.avatar}); fireEvent.submit(form); fireEvent.submit(form); expect(p.saveAvatar).toHaveBeenCalledTimes(1); expect(screen.queryByText(t.saved)).toBeNull();
  await act(async () => done.resolve({user_id: 1, avatar_url: '/avatars/1-123.png'})); expect(screen.getByAltText(t.currentAvatar)).toHaveAttribute('src', expect.stringContaining('/avatars/1-123.png')); expect(screen.queryByAltText(t.preview)).toBeNull(); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
});
test.each([{user_id: 2, avatar_url: '/avatars/2-123.png'}, {user_id: 1, avatar_url: 'https://outside.invalid/avatar.png'}, {user_id: 1, avatar_url: '/avatars/2-123.png'}])('rejects unowned or unsafe avatar receipt', async receipt => {
  const p = provider(); (p.saveAvatar as jest.Mock).mockResolvedValue(receipt); render(<ProfileEditor {...props} provider={p}/>); choose(image()); fireEvent.submit(screen.getByRole('form', {name: t.avatar}));
  expect(await screen.findByRole('alert')).toHaveTextContent(t.failure); expect(screen.getByAltText(t.preview)).toBeInTheDocument(); expect(screen.queryByText(t.saved)).toBeNull();
});
test('avatar cancel aborts in-flight upload and ignores late completion', async () => {
  const p = provider(), done = deferred<{user_id: number; avatar_url: string}>(); (p.saveAvatar as jest.Mock).mockReturnValue(done.promise); render(<ProfileEditor {...props} provider={p}/>); choose(image()); fireEvent.submit(screen.getByRole('form', {name: t.avatar}));
  const signal = (p.saveAvatar as jest.Mock).mock.calls[0][2]; fireEvent.click(screen.getByRole('button', {name: t.cancelAvatar})); expect(signal.aborted).toBe(true);
  await act(async () => done.resolve({user_id: 1, avatar_url: '/avatars/1-123.png'})); expect(screen.queryByText(t.saved)).toBeNull(); expect(screen.queryByAltText(t.preview)).toBeNull();
});
test('all localization keys are complete and unknown languages fall back to English', () => {
  for (const m of Object.values(copy)) { expect(Object.keys(m).sort()).toEqual(Object.keys(copy.en).sort()); for (const value of Object.values(m)) expect(value.trim().length).toBeGreaterThan(0); }
  expect(profileEditingText('unknown')).toEqual(copy.en);
});
