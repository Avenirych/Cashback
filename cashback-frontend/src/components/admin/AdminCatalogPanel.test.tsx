import { act, fireEvent, render, screen, within } from '@testing-library/react';
import AdminCatalogPanel from './AdminCatalogPanel';
import { adminMessages } from '../../admin/adminMessages';
import { catalogTitle, getCatalogMessages } from '../../catalogMessages';
import { CatalogOffer, computeOffer, demoCatalogProvider, sortCatalog } from '../../catalog';
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); jest.restoreAllMocks(); jest.useRealTimers(); });
test.each(['en', 'ru', 'de', 'fr'])('localized shared demo and accessible controls (%s)', async lang => {
  const t = adminMessages(lang), c = getCatalogMessages(lang); render(<AdminCatalogPanel lang={lang} />);
  const table = await screen.findByRole('table', { name: t.catalog.table }); expect(within(table).getAllByRole('row')).toHaveLength(26);
  expect(screen.getByText(t.catalog.demo)).toBeVisible(); expect(screen.getByText(t.catalog.source)).toBeVisible();
  expect(Object.keys(t.catalog).sort()).toEqual(Object.keys(adminMessages('en').catalog).sort());
  expect(screen.getByLabelText(c.search)).toBeVisible(); expect(screen.getByRole('region', { name: t.catalog.table })).toHaveAttribute('tabindex', '0');
  expect(screen.queryByRole('img')).toBeNull(); expect(screen.queryByRole('link')).toBeNull(); expect(screen.getAllByRole('button')).toHaveLength(2);
});
test('shared calculations, sorting, local pagination and filters do not reload', async () => {
  const source = await demoCatalogProvider.load(new AbortController().signal), spy = jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue(source);
  render(<AdminCatalogPanel lang="en" />); await screen.findByRole('table');
  const first = () => within(screen.getAllByRole('row')[1]).getAllByRole('cell');
  expect(first()[0]).toHaveTextContent(String(sortCatalog(source.map(item => computeOffer(item)), 'bestPrice')[0].id));
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); expect(screen.getByText('Page: 2 / 4')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'bestCashback' } }); expect(first()[0]).toHaveTextContent(String(sortCatalog(source.map(item => computeOffer(item)), 'bestCashback')[0].id));
  fireEvent.change(screen.getByLabelText('Seller'), { target: { value: source[0].seller } }); expect(screen.getByText(`Matching offers: ${source.filter(x => x.seller === source[0].seller).length}`)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Categories'), { target: { value: source[0].category } });
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: catalogTitle(source[0], 'en') } }); expect(screen.getByText(catalogTitle(source[0], 'en'))).toBeVisible();
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'no matching offer' } }); expect(screen.getByText('No results')).toBeVisible(); expect(spy).toHaveBeenCalledTimes(1);
});
test('empty, unavailable and safe retry after invalid payload', async () => {
  const spy = jest.spyOn(demoCatalogProvider, 'load').mockRejectedValueOnce(Error('SECRET_ERROR')).mockResolvedValue([]);
  const view = render(<AdminCatalogPanel lang="en" />); expect(await screen.findByRole('alert')).toHaveTextContent(adminMessages('en').error); expect(screen.queryByText(/SECRET_ERROR/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' })); expect(await screen.findByText(adminMessages('en').empty)).toBeVisible();
  const unknown = { load: jest.fn() }; view.rerender(<AdminCatalogPanel lang="en" provider={unknown} />); expect(await screen.findByText(adminMessages('en').unavailable)).toBeVisible(); expect(unknown.load).not.toHaveBeenCalled(); expect(spy).toHaveBeenCalledTimes(2);
});
test('provider replacement and unmount abort and ignore stale completion', async () => {
  let resolve!: (items: readonly CatalogOffer[]) => void;
  const spy = jest.spyOn(demoCatalogProvider, 'load').mockReturnValue(new Promise(r => { resolve = r; }));
  const view = render(<AdminCatalogPanel lang="en" />), signal = spy.mock.calls[0][0];
  view.rerender(<AdminCatalogPanel lang="en" provider={{ load: jest.fn() }} />); await screen.findByText(adminMessages('en').unavailable); expect(signal.aborted).toBe(true);
  await act(async () => resolve([])); expect(screen.queryByText(adminMessages('en').empty)).toBeNull();
  view.rerender(<AdminCatalogPanel lang="en" />); const latest = spy.mock.calls[1][0]; view.unmount(); expect(latest.aborted).toBe(true);
});
test('timeout rejects late successful completion', async () => {
  jest.useFakeTimers(); let resolve!: (items: readonly CatalogOffer[]) => void; const spy = jest.spyOn(demoCatalogProvider, 'load').mockReturnValue(new Promise(r => { resolve = r; }));
  render(<AdminCatalogPanel lang="en" />); act(() => jest.advanceTimersByTime(8000)); expect(screen.getByRole('alert')).toHaveTextContent(adminMessages('en').error); expect(spy.mock.calls[0][0].aborted).toBe(true);
  await act(async () => resolve([])); expect(screen.queryByText(adminMessages('en').empty)).toBeNull();
});
test('invalid records fail closed and valid zeros remain visible after retry', async () => {
  const source = await demoCatalogProvider.load(new AbortController().signal);
  jest.spyOn(demoCatalogProvider, 'load').mockResolvedValueOnce([{ ...source[0], basePrice: -1 }]).mockResolvedValueOnce([{ ...source[0], basePrice: 0, discountPercent: 0, cashbackPercent: 0 }]);
  render(<AdminCatalogPanel lang="en" />); await screen.findByRole('alert'); expect(screen.queryByRole('table')).toBeNull();
  const retry = screen.getByRole('button', { name: 'Retry' }); retry.focus(); expect(retry).toHaveFocus(); fireEvent.click(retry);
  const table = await screen.findByRole('table'); expect(within(table).getAllByText('€0.00')).toHaveLength(2); expect(within(table).getAllByText('0%')).toHaveLength(2);
  const search = screen.getByLabelText('Search'); search.focus(); expect(search).toHaveFocus();
});
