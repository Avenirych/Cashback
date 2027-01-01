import { catalogObservation, readAdminCatalog } from './catalogDirectory';
import { CATEGORY_OPTIONS, demoCatalogProvider, PRODUCT_IMAGE } from '../catalog';
import { readSyntheticAdmin, syntheticAdminFixture, syntheticCatalogRows } from './catalogDirectory';
const item = { id: 1, title: 'Test', seller: 'Seller', category: CATEGORY_OPTIONS[0], image: PRODUCT_IMAGE, basePrice: 0, discountPercent: 0, cashbackPercent: 0, qualityScore: 0, popularityScore: 0, deliveryScore: 0 };
const observation = () => ({ source: 'demoCatalogProvider', currency: 'EUR', observedAt: '2026-12-28T12:00:00.000Z', items: [item] });
afterEach(() => jest.restoreAllMocks());
test('shared source identities, immutable projection and valid zero values', async () => {
  const signal = new AbortController().signal, source = await demoCatalogProvider.load(signal), read = await readAdminCatalog(demoCatalogProvider, signal);
  expect(read.status).toBe('ready');
  expect(read).toEqual({ status: 'ready', data: expect.objectContaining({ items: source, source: 'demoCatalogProvider', currency: 'EUR' }) });
  const data = catalogObservation(observation()); expect(data.items[0].basePrice).toBe(0); expect(Object.isFrozen(data.items[0])).toBe(true);
});
test.each(['source', 'currency', 'observedAt', 'items'])('missing %s rejects', key => { const data: Record<string, unknown> = observation(); delete data[key]; expect(() => catalogObservation(data)).toThrow('ADMIN_CATALOG_INVALID'); });
test.each([{ source: 'live' }, { currency: 'USD' }, { observedAt: 'today' }, { items: [item, item] }, { items: Array(1) }, { secret: 'private' }])('contradictory metadata or collection rejects %j', patch => { expect(() => catalogObservation({ ...observation(), ...patch })).toThrow(); });
test.each([{ id: 0 }, { title: '' }, { seller: '' }, { category: 'unknown' }, { image: 'https://example.com/a' }, { basePrice: -1 }, { basePrice: Infinity }, { discountPercent: 101 }, { cashbackPercent: NaN }, { qualityScore: -1 }, { deliveryScore: '0' }, { secret: 'private' }])('malformed item rejects %j', patch => { expect(() => catalogObservation({ ...observation(), items: [{ ...item, ...patch }] })).toThrow(); });
test('accessors are rejected without evaluation', () => { const getter = jest.fn(); const data = Object.defineProperty(observation(), 'currency', { get: getter }); expect(() => catalogObservation(data)).toThrow(); expect(getter).not.toHaveBeenCalled(); });
test('unknown provider unavailable without invocation; cancelled result rejected', async () => {
  const unknown = { load: jest.fn() }; expect(await readAdminCatalog(unknown, new AbortController().signal)).toEqual({ status: 'unavailable' }); expect(unknown.load).not.toHaveBeenCalled();
  jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([item]); const controller = new AbortController(); controller.abort(); await expect(readAdminCatalog(demoCatalogProvider, controller.signal)).rejects.toThrow('ADMIN_CATALOG_CANCELLED');
});
const syntheticNow=Date.UTC(2027,0,1,12);
test('synthetic branch preserves tuple relationships, exact units and deterministic supplied clock',async()=>{
 const source=syntheticAdminFixture(syntheticNow),view=await readSyntheticAdmin(source,new AbortController().signal),row=view.catalog.offers[0];
 expect(row.price).toEqual({currency:'GBP',minorUnits:12345});expect(row.advertisedCashback.basisPoints).toBe(500);
 expect(JSON.parse(row.offerId)).toEqual(['synthetic','alpha','offer','offer-1']);expect(JSON.parse(row.productId)).toEqual(['synthetic','alpha','product','product-1']);
 expect(view).toEqual(source.provider.read(syntheticNow));expect(JSON.stringify(view)).not.toContain('https:');
});
test('synthetic cancellation and contradictory classification fail closed',async()=>{
 const source=syntheticAdminFixture(syntheticNow),c=new AbortController();c.abort();
 await expect(readSyntheticAdmin(source,c.signal)).rejects.toThrow('CANCELLED');
 await expect(readSyntheticAdmin({...source,referenceTime:NaN},new AbortController().signal)).rejects.toThrow();
 await expect(readSyntheticAdmin({...source,provider:{kind:'synthetic-snapshot',read:()=>({...source.provider.read(syntheticNow),source:{kind:'synthetic-snapshot',scopeId:'x',live:true as false}})}},new AbortController().signal)).rejects.toThrow('SYNTHETIC_SOURCE');
});
test('cancellation after provider read but before async publication rejects the view',async()=>{
 const c=new AbortController(),pending=readSyntheticAdmin(syntheticAdminFixture(syntheticNow),c.signal);c.abort();await expect(pending).rejects.toThrow('CANCELLED');
});
test('price order requires explicit currency, filters before comparison and identity tie breaks',()=>{
 const row=syntheticAdminFixture(syntheticNow).provider.read(syntheticNow).catalog.offers[0];
 const rows=[{...row,offerId:'z',price:{currency:'GBP' as const,minorUnits:1}},{...row,offerId:'a',price:{currency:'EUR' as const,minorUnits:999}}];
 expect(()=>syntheticCatalogRows(rows,{search:'',seller:'',currency:'',sort:'price'})).toThrow('CURRENCY_REQUIRED');
 expect(syntheticCatalogRows(rows,{search:'',seller:'',currency:'',sort:'identity'}).map(r=>r.offerId)).toEqual(['a','z']);
 expect(syntheticCatalogRows(rows,{search:'',seller:'',currency:'EUR',sort:'price'}).map(r=>r.offerId)).toEqual(['a']);
 expect(syntheticCatalogRows(rows,{search:'missing',seller:'',currency:'',sort:'identity'})).toEqual([]);
});
