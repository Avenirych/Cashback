import { act, fireEvent, render, screen, within } from '@testing-library/react';
import AdminPartnersPanel from './AdminPartnersPanel';
import { adminMessages } from '../../admin/adminMessages';
import { getPartnerMessages } from '../../partnerMessages';
import { demoPartnerProvider, PartnerDirectory } from '../../partnerDirectory';
import { CatalogOffer, demoCatalogProvider } from '../../catalog';
import { syntheticAdminMessages } from '../../admin/adminMessages';
import { SyntheticAdminSource, syntheticAdminFixture } from '../../admin/catalogDirectory';
import { createImportScope, finishImport, startImport } from '../../partnerIntegration/importReceipt';
import { createSyntheticReadProvider } from '../../partnerIntegration/providerContracts';
import { syntheticSource, syntheticPolicy, syntheticSnapshot } from '../../partnerIntegration/syntheticAdapter';
const directory = (count = 1): PartnerDirectory => ({ partners: Array.from({ length: count }, (_, i) => ({ id: `test:p:${i}`, name: `Test partner ${i}`, status: 'demo' })), sellers: Array.from({ length: count }, (_, i) => ({ id: `test:s:${i}`, partnerId: `test:p:${i}`, name: `Test seller ${i}`, catalogSellerKey: `Seller ${i}` })) });
const pending = () => { let resolve!: (value: PartnerDirectory) => void; const promise = new Promise<PartnerDirectory>(r => { resolve = r; }); return { promise, resolve }; };
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); jest.restoreAllMocks(); jest.useRealTimers(); });
test.each(['en', 'ru', 'de', 'fr'])('localized shared demo mapping, safe source labels and accessible controls (%s)', async lang => {
  const t = adminMessages(lang), p = getPartnerMessages(lang); render(<AdminPartnersPanel lang={lang} />);
  const table = await screen.findByRole('table', { name: t.partners.table }); expect(within(table).getAllByRole('row')).toHaveLength(6);
  const source = await demoPartnerProvider.load(new AbortController().signal);
  for (const seller of source.sellers) { expect(within(table).getByText(seller.id)).toBeVisible(); expect(within(table).getByText(seller.partnerId)).toBeVisible(); }
  expect(screen.getByText(p.notice)).toBeVisible(); expect(screen.getByText(t.partners.source)).toBeVisible(); expect(screen.getByText(t.partners.readOnly)).toBeVisible();
  expect(Object.keys(t.partners).sort()).toEqual(Object.keys(adminMessages('en').partners).sort()); expect(Object.values(t.partners).every(value => value.length > 0)).toBe(true);
  const search = screen.getByLabelText(t.partners.search); search.focus(); expect(search).toHaveFocus();
  expect(screen.getByRole('region', { name: t.partners.table })).toHaveAttribute('tabindex', '0'); expect(screen.queryByRole('img')).toBeNull(); expect(screen.queryByRole('link')).toBeNull(); expect(screen.getAllByRole('button')).toHaveLength(2);
});
test('local pagination, ID/name search and partner filter reuse loaded directory', async () => {
  const spy = jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory(30)); jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  render(<AdminPartnersPanel lang="en" />); await screen.findByRole('table'); expect(screen.getAllByRole('row')).toHaveLength(26);
  fireEvent.click(screen.getByRole('button', { name: 'Next page' })); expect(screen.getByText('Page: 2 / 2')).toBeVisible(); expect(screen.getAllByRole('row')).toHaveLength(6);
  fireEvent.change(screen.getByLabelText('Filter by partner'), { target: { value: 'test:p:29' } }); expect(screen.getByText('Page: 1 / 1')).toBeVisible(); expect(screen.getByText('Test seller 29')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Search partner or seller'), { target: { value: 'TEST:S:29' } }); expect(screen.getByText('Matching directory rows: 1')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Search partner or seller'), { target: { value: 'no match' } }); expect(screen.getByText('No matching directory relationships.')).toBeVisible(); expect(screen.queryByRole('table')).toBeNull(); expect(spy).toHaveBeenCalledTimes(1);
});
test('zero, unavailable counts and unmatched catalog relationships remain distinct', async () => {
  jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory()); const catalog = jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  const view = render(<AdminPartnersPanel lang="en" />); const table = await screen.findByRole('table'); expect(within(table).getByText('0')).toBeVisible();
  const unknown = { load: jest.fn() }; view.rerender(<AdminPartnersPanel lang="en" catalogProvider={unknown} />);
  expect(await screen.findByText(adminMessages('en').partners.catalogUnavailable)).toBeVisible(); expect(within(screen.getByRole('table')).getByText('Unavailable')).toBeVisible(); expect(unknown.load).not.toHaveBeenCalled(); expect(catalog).toHaveBeenCalledTimes(1);
});
test('no sellers and empty directory do not invent records', async () => {
  const spy = jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue({ partners: directory().partners, sellers: [] }); jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  const view = render(<AdminPartnersPanel lang="en" />); await screen.findByRole('table'); expect(screen.getByText(adminMessages('en').partners.noSellers)).toBeVisible();
  view.unmount(); spy.mockResolvedValue({ partners: [], sellers: [] }); render(<AdminPartnersPanel lang="en" />); expect(await screen.findByText(getPartnerMessages('en').empty)).toBeVisible(); expect(screen.queryByRole('table')).toBeNull();
});
test.each(['en', 'ru', 'de', 'fr'])('safe localized error and read-only retry (%s)', async lang => {
  jest.spyOn(demoPartnerProvider, 'load').mockRejectedValueOnce(Error('SECRET_RAW_ERROR')).mockResolvedValue(directory()); jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  render(<AdminPartnersPanel lang={lang} />); expect(await screen.findByRole('alert')).toHaveTextContent(getPartnerMessages(lang).error); expect(screen.queryByText(/SECRET_RAW_ERROR/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: getPartnerMessages(lang).retry })); await screen.findByRole('table');
});
test('malformed directory fails closed and unknown provider is unavailable without invocation', async () => {
  jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue({ ...directory(), sellers: [{ ...directory().sellers[0], partnerId: 'missing' }] });
  const view = render(<AdminPartnersPanel lang="en" />); await screen.findByRole('alert'); expect(screen.queryByRole('table')).toBeNull();
  const unknown = { load: jest.fn() }; view.rerender(<AdminPartnersPanel lang="en" provider={unknown} />); expect(await screen.findByText(adminMessages('en').unavailable)).toBeVisible(); expect(unknown.load).not.toHaveBeenCalled();
});
test('provider replacement clears old records; stale response ignoring abort cannot repopulate', async () => {
  const old = pending(), spy = jest.spyOn(demoPartnerProvider, 'load').mockReturnValue(old.promise);
  const view = render(<AdminPartnersPanel lang="en" />), signal = spy.mock.calls[0][0]; expect(screen.getByRole('status')).toHaveTextContent(getPartnerMessages('en').loading);
  view.rerender(<AdminPartnersPanel lang="en" provider={{ load: jest.fn() }} />); await screen.findByText(adminMessages('en').unavailable); expect(signal.aborted).toBe(true);
  await act(async () => old.resolve(directory())); expect(screen.queryByRole('table')).toBeNull();
});
test('timeout and unmount cancel pending work and ignore late success', async () => {
  jest.useFakeTimers(); const old = pending(), spy = jest.spyOn(demoPartnerProvider, 'load').mockReturnValue(old.promise);
  const view = render(<AdminPartnersPanel lang="en" />); act(() => jest.advanceTimersByTime(8000)); expect(screen.getByRole('alert')).toBeVisible(); expect(spy.mock.calls[0][0].aborted).toBe(true);
  await act(async () => old.resolve(directory())); expect(screen.queryByRole('table')).toBeNull();
  const latest = pending(); spy.mockReturnValue(latest.promise); fireEvent.click(screen.getByRole('button', { name: 'Retry' })); const signal = spy.mock.calls[1][0]; view.unmount(); expect(signal.aborted).toBe(true); await act(async () => latest.resolve(directory()));
});
test('display names render as text, never markup or links', async () => {
  const data = directory(); jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue({ ...data, partners: [{ ...data.partners[0], name: '<img src=x onerror=secret>' }] }); jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  render(<AdminPartnersPanel lang="en" />); await screen.findByRole('table'); expect(within(screen.getByRole('table')).getByText('<img src=x onerror=secret>')).toBeVisible(); expect(screen.queryByRole('img')).toBeNull(); expect(screen.queryByRole('link')).toBeNull();
});
test('ready data disappears immediately on source replacement', async () => {
  jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory()); jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([]);
  const view = render(<AdminPartnersPanel lang="en" />); await screen.findByRole('table');
  view.rerender(<AdminPartnersPanel lang="en" provider={{ load: jest.fn() }} />); expect(screen.queryByRole('table')).toBeNull(); await screen.findByText(adminMessages('en').unavailable);
});
test('catalog-stage timeout preserves fail-closed lifecycle and rejects late projection', async () => {
  jest.useFakeTimers(); jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory());
  let resolve!: (items: readonly CatalogOffer[]) => void; const spy = jest.spyOn(demoCatalogProvider, 'load').mockReturnValue(new Promise(r => { resolve = r; }));
  render(<AdminPartnersPanel lang="en" />); await act(async () => { await Promise.resolve(); }); expect(spy).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(8000)); expect(spy.mock.calls[0][0].aborted).toBe(true); expect(screen.getByRole('alert')).toBeVisible();
  await act(async () => resolve([])); expect(screen.queryByRole('table')).toBeNull();
});
const syntheticRef=Date.UTC(2027,0,1,12);
function diagnosticSource(mode:'empty'|'unavailable'|'retained'|'unknown'|'loading'|'never'|'failed'|'stale'):SyntheticAdminSource {
 let scope=createImportScope('diagnostic-ui');
 if(mode==='never')return {provider:createSyntheticReadProvider(scope),referenceTime:syntheticRef};
 const pending=startImport(scope,mode==='unknown'?null:syntheticSource,{id:'one',order:1,referenceTime:syntheticRef});scope=pending.scope;
 if(mode!=='unknown'&&mode!=='loading'){
  const raw=syntheticSnapshot(syntheticRef);
  scope=finishImport(scope,pending.ticket!,mode==='unavailable'?{kind:'unavailable'}:{kind:'snapshot',value:mode==='failed'?{}:mode==='empty'?{...raw,sellers:[],products:[],offers:[]}:raw,policy:syntheticPolicy}).scope;
  if(mode==='retained'){const next=startImport(scope,syntheticSource,{id:'two',order:2,referenceTime:syntheticRef});scope=finishImport(next.scope,next.ticket!,{kind:'snapshot',value:{...raw,revision:0},policy:syntheticPolicy}).scope;}
 }
 return {provider:createSyntheticReadProvider(scope),referenceTime:syntheticRef+(mode==='stale'?86400000:0)};
}
test.each(['ru','en','de','fr'])('localized synthetic diagnostics preserve exact source, revision and unknown history (%s)',async lang=>{
 const s=syntheticAdminMessages(lang),source=syntheticAdminFixture(syntheticRef);render(<AdminPartnersPanel lang={lang} synthetic={source}/>);
 const table=await screen.findByRole('table',{name:s.partners});expect(table).toHaveTextContent(source.provider.read(syntheticRef).admin.sources[0].sourceId);
 expect(screen.getByText(s.synthetic)).toBeVisible();expect(screen.getByLabelText(s.search)).toBeVisible();expect(screen.getByRole('region',{name:s.partners})).toHaveAttribute('tabindex','0');
 expect(screen.queryByRole('link')).toBeNull();expect(screen.queryByRole('img')).toBeNull();expect(table).toHaveTextContent(s.state.accepted);
});
test.each(['empty','unavailable','retained','loading','failed','stale'] as const)('diagnostic %s preserves source-bound semantics and null counts',async mode=>{
 const source=diagnosticSource(mode),data=source.provider.read(source.referenceTime),s=syntheticAdminMessages('en');render(<AdminPartnersPanel lang="en" synthetic={source}/>);
 const table=await screen.findByRole('table');expect(table).toHaveTextContent(s.state[data.admin.sources[0].state]);expect(table).toHaveTextContent(s.state[data.admin.sources[0].importState]);
 expect(table).toHaveTextContent(data.admin.sources[0].counts===null?s.unknown:mode==='empty'?'0 / 0 / 0':'1 / 1 / 1');
 expect(table).toHaveTextContent(s.state[data.admin.sources[0].freshness]);
});
test('retained rejection exposes accepted and attempted revisions independently',async()=>{
 const source=diagnosticSource('retained'),data=source.provider.read(source.referenceTime);render(<AdminPartnersPanel lang="en" synthetic={source}/>);
 expect(await screen.findByRole('table')).toHaveTextContent('Retained accepted data');expect(data.admin.sources[0].latestAttemptedRevision).toBe(0);expect(data.admin.sources[0].lastAcceptedRevision).toBe(1);
});
test.each(['unknown','never'] as const)('%s attribution is never fabricated as a source row',async mode=>{
 render(<AdminPartnersPanel lang="en" synthetic={diagnosticSource(mode)}/>);
 await screen.findByText(mode==='unknown'?'Unknown source attribution':'Unavailable');expect(screen.queryByRole('table')).toBeNull();expect(screen.queryByText('0 / 0 / 0')).toBeNull();
});
test('diagnostic search and source filter never mix unrelated outcomes',async()=>{
 render(<AdminPartnersPanel lang="en" synthetic={syntheticAdminFixture(syntheticRef)}/>);await screen.findByRole('table');
 fireEvent.change(screen.getByLabelText('Search identities or names'),{target:{value:'not-alpha'}});expect(screen.queryByRole('table')).toBeNull();
 fireEvent.change(screen.getByLabelText('Search identities or names'),{target:{value:'alpha'}});expect(screen.getByRole('table')).toBeVisible();
});
test('two sources keep accepted data and unavailable diagnostics in their own rows',async()=>{
 const alpha=startImport(createImportScope('two-source-ui'),syntheticSource,{id:'alpha',order:1,referenceTime:syntheticRef});
 const accepted=finishImport(alpha.scope,alpha.ticket!,{kind:'snapshot',value:syntheticSnapshot(syntheticRef),policy:syntheticPolicy});
 const betaSource={namespace:'synthetic',partnerId:'beta'},beta=startImport(accepted.scope,betaSource,{id:'beta',order:1,referenceTime:syntheticRef});
 const done=finishImport(beta.scope,beta.ticket!,{kind:'unavailable'});
 render(<AdminPartnersPanel lang="en" synthetic={{provider:createSyntheticReadProvider(done.scope),referenceTime:syntheticRef}}/>);
 const table=await screen.findByRole('table'),rows=within(table).getAllByRole('row');
 expect(rows[1]).toHaveTextContent('alpha');expect(rows[1]).toHaveTextContent('Accepted');expect(rows[1]).toHaveTextContent('1 / 1 / 1');expect(rows[1]).not.toHaveTextContent('Unavailable without accepted data');
 expect(rows[2]).toHaveTextContent('beta');expect(rows[2]).toHaveTextContent('Unavailable without accepted data');expect(rows[2]).toHaveTextContent('Unknown');
});
