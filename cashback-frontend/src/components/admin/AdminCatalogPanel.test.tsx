import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import AdminCatalogPanel from './AdminCatalogPanel';
import { adminMessages } from '../../admin/adminMessages';
import { catalogTitle, getCatalogMessages } from '../../catalogMessages';
import { CatalogOffer, computeOffer, demoCatalogProvider, sortCatalog } from '../../catalog';
import { syntheticAdminFixture, SyntheticAdminSource } from '../../admin/catalogDirectory';
import { syntheticAdminMessages } from '../../admin/adminMessages';
import { createImportScope, finishImport, startImport } from '../../partnerIntegration/importReceipt';
import { createSyntheticReadProvider } from '../../partnerIntegration/providerContracts';
import { syntheticPolicy, syntheticSnapshot, syntheticSource } from '../../partnerIntegration/syntheticAdapter';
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
const ref=Date.UTC(2027,0,1,12);
function syntheticCatalog(value:unknown=syntheticSnapshot(ref),referenceTime=ref):SyntheticAdminSource {
 const pending=startImport(createImportScope('catalog-ui'),syntheticSource,{id:'one',order:1,referenceTime:ref});
 const done=finishImport(pending.scope,pending.ticket!,{kind:'snapshot',value,policy:syntheticPolicy});
 return {provider:createSyntheticReadProvider(done.scope),referenceTime};
}
test.each(['ru','en','de','fr'])('synthetic localization, exact money/rate and accessible non-actionable rows (%s)',async lang=>{
 const s=syntheticAdminMessages(lang),source=syntheticAdminFixture(ref);render(<AdminCatalogPanel lang={lang} synthetic={source}/>);
 const table=await screen.findByRole('table',{name:s.catalog});expect(screen.getByText(s.synthetic)).toBeVisible();
 expect(table.textContent).toContain(new Intl.NumberFormat(lang,{style:'currency',currency:'GBP'}).format(123.45));
 expect(table.textContent).toContain(new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:2}).format(.05));
 expect(table).toHaveTextContent(source.provider.read(ref).catalog.offers[0].offerId);expect(screen.getByLabelText(s.currency)).toBeVisible();
 expect(screen.getByRole('region',{name:s.catalog})).toHaveAttribute('tabindex','0');expect(screen.queryByRole('link')).toBeNull();expect(screen.queryByRole('img')).toBeNull();
 expect(Object.keys(s.state)).toEqual(Object.keys(syntheticAdminMessages('en').state));
});
test('currency filtering gates price sorting; search and pages reset without provider reload',async()=>{
 const raw=syntheticSnapshot(ref),source=syntheticCatalog({...raw,offers:Array.from({length:30},(_,i)=>({...raw.offers[0],externalId:`offer-${String(i).padStart(2,'0')}`,price:{currency:i<15?'GBP':'EUR',minorUnits:100+i}}))});
 const read=jest.fn(source.provider.read);render(<AdminCatalogPanel lang="en" synthetic={{...source,provider:{kind:'synthetic-snapshot',read}}}/>);
 await screen.findByRole('table');expect(screen.getAllByRole('row')).toHaveLength(26);
 expect(screen.getByRole('option',{name:'Price (select one currency)'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Next page'}));expect(screen.getByText('Page: 2 / 2')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Currency'),{target:{value:'EUR'}});fireEvent.change(screen.getByLabelText('Sort by'),{target:{value:'price'}});
 expect(screen.getByText('Page: 1 / 1')).toBeVisible();expect(screen.getAllByRole('row')).toHaveLength(16);expect(screen.getByRole('table')).not.toHaveTextContent('(GBP)');
 fireEvent.change(screen.getByLabelText('Search identities or names'),{target:{value:'offer-29'}});expect(screen.getAllByRole('row')).toHaveLength(2);expect(read).toHaveBeenCalledTimes(1);
});
test.each([['current',ref,'Available'],['expired',ref+3600000,'Expired'],['stale',ref+86400000,'Stale'],['future',ref-1,'Future observation']])('synthetic %s is rendered from supplied time',async(_name,time,label)=>{
 const raw=syntheticSnapshot(ref),source=syntheticCatalog({...raw,offers:[{...raw.offers[0],validUntil:label==='Stale'?null:raw.offers[0].validUntil}]},time as number);
 render(<AdminCatalogPanel lang="en" synthetic={source}/>);expect(await screen.findByRole('table')).toHaveTextContent(label);
});
test('unavailable offers and empty snapshots stay synthetic; read failures never become DEMO',async()=>{
 const raw=syntheticSnapshot(ref),view=render(<AdminCatalogPanel lang="en" synthetic={syntheticCatalog({...raw,offers:[{...raw.offers[0],available:false}]})}/>);
 expect(await screen.findByRole('table')).toHaveTextContent('Unavailable');
 view.rerender(<AdminCatalogPanel lang="en" synthetic={syntheticCatalog({...raw,sellers:[],products:[],offers:[]})}/>);expect(await screen.findByText('Valid empty')).toBeVisible();expect(screen.queryByRole('table')).toBeNull();
 view.rerender(<AdminCatalogPanel lang="en" synthetic={{referenceTime:ref,provider:{kind:'synthetic-snapshot',read:()=>{throw Error('PRIVATE');}}}}/>);
 expect(await screen.findByRole('alert')).not.toHaveTextContent('PRIVATE');expect(screen.queryByText(adminMessages('en').catalog.source)).toBeNull();
});
test('synthetic provider replacement, unmount and deadline reject late responses',async()=>{
 jest.useFakeTimers();const original=syntheticAdminFixture(ref);let resolve!:(v:unknown)=>void;
 const pending={referenceTime:ref,provider:{kind:'synthetic-snapshot' as const,read:jest.fn(()=>new Promise(r=>{resolve=r;}))}} as unknown as SyntheticAdminSource;
 const view=render(<AdminCatalogPanel lang="en" synthetic={pending}/>);await act(async()=>{jest.advanceTimersByTime(8000);});expect(screen.getByRole('alert')).toBeVisible();
 await act(async()=>resolve(original.provider.read(ref)));expect(screen.queryByRole('table')).toBeNull();
 view.rerender(<AdminCatalogPanel lang="en" synthetic={original}/>);await waitFor(()=>expect(screen.getByRole('table')).toBeVisible());
 view.rerender(<AdminCatalogPanel lang="en" synthetic={pending}/>);view.unmount();await act(async()=>resolve(original.provider.read(ref)));expect(screen.queryByRole('table')).toBeNull();
});
