import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Partners from './Partners';
import PartnerNotConnected from './PartnerNotConnected';
import { LanguageProvider } from '../context/LanguageContext';
import { PartnerDirectory, PartnerProvider } from '../partnerDirectory';
import { getPartnerMessages } from '../partnerMessages';
import { getResearchMessages } from '../researchData';

const fixture: PartnerDirectory = {
  partners: [
    { id: 'fixture:one', name: 'Synthetic A', status: 'not-connected' },
    { id: 'fixture:two', name: 'Synthetic B', status: 'active' },
  ], sellers: [{ id: 'fixture:seller', partnerId: 'fixture:one', name: 'Synthetic seller', catalogSellerKey: 'A' }],
};
const tree = (provider: PartnerProvider) => <LanguageProvider><Partners provider={provider} /></LanguageProvider>;
beforeEach(() => { localStorage.clear(); localStorage.setItem('lang', 'en'); jest.spyOn(global, 'fetch').mockRejectedValue(Error('Unexpected API use')); });
afterEach(() => { try { expect(global.fetch).not.toHaveBeenCalled(); } finally { jest.restoreAllMocks(); } });

test('loading, safe failure and successful retry use only the replaceable provider', async () => {
  let reject!: (error: Error) => void;
  const pending = new Promise<PartnerDirectory>((_, no) => { reject = no; });
  const load = jest.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(fixture);
  render(tree({ load }));
  expect(screen.getByRole('status')).toHaveTextContent('Loading partner information');
  await act(async () => reject(Error('sensitive raw diagnostics')));
  expect(screen.getByRole('alert')).toHaveTextContent('Partner information could not be loaded');
  expect(screen.queryByText(/sensitive raw/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Partner Synthetic A')).toBeVisible();
  expect(screen.getByText('Not connected', { exact: false })).toBeVisible();
  expect(screen.getByText('Active record — purchases remain unavailable', { exact: false })).toBeVisible();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});
test('empty directory has an explicit state', async () => {
  render(tree({ load: async () => ({ partners: [], sellers: [] }) }));
  expect(await screen.findByText('No partner information is available.')).toHaveAttribute('role', 'status');
});
test('invalid provider data is rejected without exposing private diagnostics', async () => {
  render(tree({ load: async () => ({ partners: [{ id: 'x', name: 'x', status: 'unknown' }], sellers: [] }) as any }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Partner information could not be loaded');
  expect(screen.queryByText('PARTNER_DIRECTORY_INVALID')).not.toBeInTheDocument();
});
test.each(['replacement', 'unmount'])('%s aborts the old read and late data cannot appear', async mode => {
  let resolve!: (value: PartnerDirectory) => void, signal!: AbortSignal;
  const pending = new Promise<PartnerDirectory>(done => { resolve = done; });
  const view = render(tree({ load: incoming => { signal = incoming; return pending; } }));
  await waitFor(() => expect(signal).toBeDefined());
  if (mode === 'unmount') view.unmount(); else view.rerender(tree({ load: async () => ({ partners: [], sellers: [] }) }));
  expect(signal.aborted).toBe(true);
  await act(async () => resolve(fixture));
  expect(screen.queryByText('Partner Synthetic A')).not.toBeInTheDocument();
});
test.each(['en', 'ru', 'de', 'fr'])('%s explains the unavailable purchase and returns to catalog without commercial operations', async lang => {
  localStorage.setItem('lang', lang);
  const t = getPartnerMessages(lang), research = getResearchMessages(lang);
  render(<MemoryRouter initialEntries={['/partner-not-connected']}><LanguageProvider><Routes>
    <Route path="/partner-not-connected" element={<PartnerNotConnected />} />
    <Route path="/shop" element={<h1>Catalog destination fixture</h1>} />
  </Routes></LanguageProvider></MemoryRouter>);
  expect(screen.getByRole('heading', { level: 1, name: research.partnerNotConnected })).toBeVisible();
  expect(screen.getByRole('img')).toHaveAttribute('alt', research.partnerNotConnected);
  expect(screen.getByText(t.explanation)).toBeVisible();
  await screen.findByText(`${t.partner} A`);
  expect(within(screen.getByRole('region', { name: t.title })).getAllByText(new RegExp(t.demo))).toHaveLength(5);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(1);
  const back = screen.getByRole('link', { name: t.home }); expect(back).toHaveAttribute('href', '/shop');
  fireEvent.click(back);
  expect(screen.getByRole('heading', { name: 'Catalog destination fixture' })).toBeVisible();
});
