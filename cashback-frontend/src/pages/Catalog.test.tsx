import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import Shop from './Shop';
import ProductOffers from './ProductOffers';
import { CatalogOffer, CatalogProvider } from '../catalog';
import { LanguageProvider } from '../context/LanguageContext';
import { getCatalogMessages } from '../catalogMessages';

let mockAuth: any;
jest.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
const item: CatalogOffer = { id: 1, title: 'Sample Product #1', category: 'Books', seller: 'A', basePrice: 125, discountPercent: 12, cashbackPercent: 7.5, qualityScore: 80, popularityScore: 80, deliveryScore: 80, image: '/assets/product-sample.png' };
const items = [item, { ...item, id: 2, title: 'Sample Product #2', category: 'Health & Beauty', seller: 'B', basePrice: 100 }];
const provider: CatalogProvider = { load: async () => items };
function Location() { const location = useLocation(); return <output data-testid="route">{location.pathname + location.search}</output>; }
function tree(page: 'shop' | 'offers', source: CatalogProvider, lang = 'en') {
  return <MemoryRouter initialEntries={['/catalog-fixture']}><LanguageProvider>
    {page === 'shop' ? <Shop lang={lang} provider={source} /> : <ProductOffers provider={source} />}
    <Location />
  </LanguageProvider></MemoryRouter>;
}
function deferred() { let resolve!: (items: readonly CatalogOffer[]) => void; const promise = new Promise<readonly CatalogOffer[]>(done => { resolve = done; }); return { promise, resolve }; }
beforeEach(() => {
  localStorage.clear(); localStorage.setItem('lang', 'en');
  mockAuth = { user: null, token: null, loading: false };
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected API use'));
});
afterEach(() => { expect(global.fetch).not.toHaveBeenCalled(); jest.restoreAllMocks(); });

test.each(['shop', 'offers'] as const)('%s supports loading, safe error, retry and empty provider states', async page => {
  const pending = deferred();
  const load = jest.fn().mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('private backend diagnostics')).mockResolvedValueOnce([]);
  const view = render(tree(page, { load }));
  expect(screen.getByText('Loading demo catalog…')).toHaveAttribute('role', 'status');
  await act(async () => pending.resolve([]));
  expect(await screen.findByText('No offers are available yet.')).toBeVisible();
  // Changing the adapter starts a new read; failures cannot display old offers.
  const source = { load };
  view.rerender(tree(page, source));
  expect(await screen.findByRole('alert')).toHaveTextContent('The catalog could not be loaded');
  expect(screen.queryByText('private backend diagnostics')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No offers are available yet.')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(3);
});
test.each(['shop', 'offers'] as const)('%s retries successfully without changing UI or adapter contract', async page => {
  const load = jest.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce([item]);
  render(tree(page, { load }));
  await screen.findByRole('alert'); fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('Sample Product #1');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument(); expect(load).toHaveBeenCalledTimes(2);
});
test.each(['shop', 'offers'] as const)('%s aborts on unmount and ignores late provider completion', async page => {
  const pending = deferred(); let signal!: AbortSignal;
  const view = render(tree(page, { load: incoming => { signal = incoming; return pending.promise; } }));
  await waitFor(() => expect(signal).toBeDefined());
  view.unmount(); expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve([item]));
  expect(screen.queryByText('Sample Product #1')).not.toBeInTheDocument();
});
test('both views show exactly the same offer and monetary calculations', async () => {
  const source = { load: async () => [item] };
  const shop = render(tree('shop', source));
  await screen.findByText('Sample Product #1');
  const card = screen.getByRole('article');
  for (const value of ['125', '12%', '7.5%', '8.25', '101.75']) expect(within(card).getByText(value)).toBeVisible();
  expect(screen.getByText(/Demonstration only/)).toBeVisible(); shop.unmount();
  render(tree('offers', source)); await screen.findByRole('table');
  const row = screen.getAllByRole('row')[1];
  for (const value of ['Sample Product #1', 'Seller A', '125', '12%', '7.5%', '110', '8.25', '101.75']) expect(within(row).getByRole('cell', { name: value })).toBeVisible();
  expect(screen.getByText(/Demonstration only/)).toBeVisible();
});
test('shop category, search, sorting and detail comparison remain functional', async () => {
  render(tree('shop', provider)); await screen.findByText('Sample Product #1');
  const cards = () => screen.getAllByRole('article');
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'bestPrice' } });
  expect(within(cards()[0]).getByRole('heading')).toHaveTextContent('Sample Product #2');
  fireEvent.change(screen.getByRole('combobox', { name: 'Categories' }), { target: { value: 'Books' } });
  expect(cards()).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
  expect(screen.getByRole('button', { name: 'Hide details' })).toBeVisible();
  expect(screen.getByText(/Best cashback:.*%/)).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'not present' } });
  expect(screen.getByText('No results')).toBeVisible();
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
});
test.each([
  ['en', 'Shop (Demo)', 'Demo product offers', 'Books'],
  ['ru', 'Магазин (Демо)', 'Демонстрационные предложения товаров', 'Книги'],
  ['de', 'Shop (Demo)', 'Demo-Produktangebote', 'Bücher'],
  ['fr', 'Boutique (Démo)', 'Offres de produits de démonstration', 'Livres'],
])('%s localizes both views, demo notice and category search', async (lang, shopTitle, offersTitle, category) => {
  localStorage.setItem('lang', lang);
  const t = getCatalogMessages(lang), view = render(tree('shop', provider, lang));
  expect(screen.getByRole('heading', { name: shopTitle })).toBeVisible();
  expect(await screen.findAllByRole('article')).toHaveLength(2);
  expect(screen.getByText(t.demo)).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: t.search }), { target: { value: category } });
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('option', { name: category })).toHaveValue('Books');
  view.unmount(); render(tree('offers', provider, lang));
  expect(screen.getByRole('heading', { name: offersTitle })).toBeVisible();
  expect(await screen.findByRole('table', { name: offersTitle })).toBeVisible();
  expect(screen.getByText(t.demo)).toBeVisible();
});
test.each([
  [null, null], [{ email_verified: true }, null], [{ email_verified: false }, 'synthetic-session'],
])('purchase action preserves registration guard: %j / %s', async (user, token) => {
  mockAuth = { user, token, loading: false }; render(tree('shop', { load: async () => [item] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Buy' }));
  expect(screen.getByTestId('route')).toHaveTextContent('/register?next=%2Fshop%3Fproduct%3D1');
});
test('verified demo purchase only navigates to partner-not-connected; it does not write or debit', async () => {
  mockAuth = { user: { email_verified: true, balance: 999 }, token: 'synthetic-session', loading: false };
  render(tree('shop', { load: async () => [item] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Buy' }));
  expect(screen.getByTestId('route')).toHaveTextContent('/partner-not-connected');
  expect(mockAuth.user.balance).toBe(999);
  expect(screen.getByText('Demo bonus balance:')).toBeVisible();
});
test('authentication loading disables purchase without navigation', async () => {
  mockAuth.loading = true; render(tree('shop', { load: async () => [item] }));
  const buy = await screen.findByRole('button', { name: 'Please wait...' });
  expect(buy).toBeDisabled(); fireEvent.click(buy);
  expect(screen.getByTestId('route')).toHaveTextContent('/catalog-fixture');
});
test('demo bonus selection changes only the displayed calculation, not account balance', async () => {
  jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 9, 9));
  try {
    mockAuth = { user: { email_verified: true, balance: 999 }, token: 'synthetic-session', loading: false };
    render(tree('shop', { load: async () => [item] }));
    await screen.findByText('Sample Product #1');
    fireEvent.click(screen.getByRole('button', { name: '0 GBP' }));
    const row = screen.getByText('AD-1001').closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Apply' }));
    expect(within(row).getByRole('button', { name: 'Apply' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const card = screen.getByRole('article');
    expect(within(card).getByText('18')).toBeVisible();
    expect(within(card).getByText('83.75')).toBeVisible();
    expect(within(card).getByText('8.25')).toBeVisible();
    expect(mockAuth.user.balance).toBe(999);
  } finally { jest.useRealTimers(); }
});
